import { addDays, startOfWeek, weekday, type ISODate } from './dates.js';
import { PlannerError } from './errors.js';
import { stacksHeavy } from './planner.js';
import { buildWorkout, isHeavy } from './workouts.js';
import type { Plan, ReplanChange, Workout } from './types.js';

export interface ReplanResult {
  plan: Plan;
  changes: ReplanChange[];
}

const DOWNGRADE_RATIO = 0.8;

function findWorkout(plan: Plan, id: string): Workout {
  const w = plan.workouts.find((x) => x.id === id);
  if (!w) throw new PlannerError('not_found', `No workout ${id}`);
  return w;
}

/** Marks a workout as done. */
export function completeWorkout(plan: Plan, id: string): Plan {
  const w = findWorkout(plan, id);
  if (w.kind === 'event') throw new PlannerError('invalid_action', 'The event cannot be marked done');
  if (w.status === 'skipped') throw new PlannerError('invalid_action', 'A skipped workout cannot be completed');
  return { ...plan, workouts: plan.workouts.map((x) => (x.id === id ? { ...x, status: 'done' as const } : x)) };
}

/**
 * Skips a workout and refills the rest of that week. Never mutates its input.
 *
 * Policy, in order:
 *  1. Try to move the workout to a later free, rideable day in the same week
 *     (never into the past, never on or after the event).
 *  2. A heavy workout (hard / long) may only move if that does not put two heavy days
 *     side by side. Inside the taper phase it is never moved: it is downgraded instead.
 *  3. Otherwise a heavy workout becomes an easy endurance ride at 80% of its length.
 *  4. If there is no free day, the workout is dropped. Missed work is never crammed into
 *     other days, so weekly load can only go down, not up.
 */
export function skipWorkout(plan: Plan, id: string, today: ISODate): ReplanResult {
  const skipped = findWorkout(plan, id);
  if (skipped.kind === 'event') throw new PlannerError('invalid_action', 'The event cannot be skipped');
  if (skipped.status !== 'planned') throw new PlannerError('invalid_action', `Workout is already ${skipped.status}`);

  const week = plan.weeks.find((w) => w.start === startOfWeek(skipped.date));
  const phase = week?.phase ?? skipped.phase;
  const weekEnd = addDays(startOfWeek(skipped.date), 6);
  const firstDay = addDays(skipped.date, 1) > today ? addDays(skipped.date, 1) : today;

  const occupied = new Set(plan.workouts.map((w) => w.date));
  const heavyDates = new Set(plan.workouts.filter((w) => w.status !== 'skipped' && isHeavy(w.kind)).map((w) => w.date));
  heavyDates.delete(skipped.date);

  const candidates: ISODate[] = [];
  for (let d = firstDay; d <= weekEnd && d < plan.eventDate; d = addDays(d, 1)) {
    if (!occupied.has(d) && plan.profile.availableDays.includes(weekday(d))) candidates.push(d);
  }

  const skippedRecord: Workout = { ...skipped, status: 'skipped' };
  const rest = plan.workouts.filter((w) => w.id !== id);
  let added: Workout | undefined;
  let change: ReplanChange;

  const heavy = isHeavy(skipped.kind);
  const target = heavy && phase === 'taper' ? undefined : candidates.find((d) => !stacksHeavy(heavyDates, d, skipped.kind));

  if (target) {
    added = { ...buildWorkout(skipped.kind, skipped.durationMin, target, skipped.phase), movedFrom: skipped.date };
    change = { type: 'moved', from: skipped.date, to: target, kind: skipped.kind, reason: 'Moved to the next free day with no back-to-back hard days.' };
  } else if (heavy && candidates.length > 0) {
    const to = candidates[0] as ISODate;
    added = {
      ...buildWorkout('endurance', skipped.durationMin * DOWNGRADE_RATIO, to, skipped.phase),
      movedFrom: skipped.date,
      downgradedFrom: skipped.kind,
    };
    change = {
      type: 'downgraded', from: skipped.date, to, kind: skipped.kind, newKind: 'endurance',
      reason: phase === 'taper'
        ? 'Taper weeks never add intensity back; replaced with an easy ride.'
        : 'No free day could take it without stacking hard days; replaced with an easy ride.',
    };
  } else {
    change = { type: 'dropped', from: skipped.date, kind: skipped.kind, reason: 'No free rideable day left this week; load is not crammed into other days.' };
  }

  const workouts = [...rest, skippedRecord, ...(added ? [added] : [])].sort((a, b) => a.date.localeCompare(b.date));
  return { plan: { ...plan, workouts }, changes: [change] };
}
