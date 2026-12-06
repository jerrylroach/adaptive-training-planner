import { addDays, diffDays, startOfWeek, type ISODate } from './dates.js';
import { PlannerError } from './errors.js';
import type { Phase } from './types.js';

export interface WeekSkeleton {
  index: number;
  /** Monday of the week. */
  start: ISODate;
  phase: Phase;
  isRecovery: boolean;
  /** Multiplier on the athlete's typical weekly hours. */
  loadFactor: number;
}

/**
 * Splits `weeks` into base -> build -> peak -> taper.
 * The taper is 2 weeks for plans of 10+ weeks, otherwise 1; peak is 2 weeks at 12+, 1 at 6+.
 * The remainder is ~60% base / ~40% build (build only exists once there are 3+ weeks to share).
 */
export function allocatePhases(weeks: number): Phase[] {
  if (!Number.isInteger(weeks) || weeks < 1) throw new PlannerError('invalid_event', 'Need at least one week');
  const taper = Math.min(weeks, weeks >= 10 ? 2 : 1);
  const peak = weeks >= 12 ? 2 : weeks >= 6 ? 1 : 0;
  const rest = weeks - taper - peak;
  const build = rest >= 3 ? Math.round(rest * 0.4) : 0;
  const base = rest - build;
  return [
    ...Array<Phase>(base).fill('base'),
    ...Array<Phase>(build).fill('build'),
    ...Array<Phase>(peak).fill('peak'),
    ...Array<Phase>(taper).fill('taper'),
  ];
}

/** Load pattern for base/build: ramp, ramp, hold, recover. */
const CYCLE = [0.85, 0.92, 1.0, 0.65] as const;

function loadFor(phases: Phase[], i: number): { loadFactor: number; isRecovery: boolean } {
  const phase = phases[i];
  if (phase === 'peak') return { loadFactor: 0.9, isRecovery: false };
  if (phase === 'taper') {
    const taperWeeks = phases.filter((p) => p === 'taper').length;
    const isLast = i === phases.length - 1;
    if (taperWeeks === 1) return { loadFactor: 0.55, isRecovery: false };
    return { loadFactor: isLast ? 0.5 : 0.7, isRecovery: false };
  }
  const slot = i % 4;
  const next = phases[i + 1];
  const nextIsLoading = next === 'base' || next === 'build';
  // A recovery week right before peak/taper would just waste the fitness we built.
  if (slot === 3 && !nextIsLoading) return { loadFactor: 0.95, isRecovery: false };
  const factor = (CYCLE[slot] ?? 1) * (phase === 'build' ? 1.05 : 1);
  return { loadFactor: factor, isRecovery: slot === 3 };
}

/** One skeleton per Monday-start week from `startDate` through the week containing `eventDate`. */
export function buildWeeks(startDate: ISODate, eventDate: ISODate): WeekSkeleton[] {
  if (diffDays(startDate, eventDate) < 1) {
    throw new PlannerError('invalid_event', 'Event date must be after the plan start date');
  }
  const first = startOfWeek(startDate);
  const count = diffDays(first, startOfWeek(eventDate)) / 7 + 1;
  const phases = allocatePhases(count);
  return phases.map((phase, i) => ({
    index: i,
    start: addDays(first, i * 7),
    phase,
    ...loadFor(phases, i),
  }));
}
