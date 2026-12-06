import type { ISODate } from './dates.js';
import type { Phase, Segment, Workout, WorkoutKind } from './types.js';

interface KindSpec {
  name: string;
  /** Hard = real intensity; used to limit hard days per week. */
  hard: boolean;
  /** Heavy = hard, long or the event: two heavy days must never be adjacent. */
  heavy: boolean;
  minMin: number;
  maxMin: number;
  /** Steady-state power for non-interval kinds. */
  power: number;
  interval?: { onSec: number; offSec: number; onPower: number; offPower: number; maxReps: number };
}

const SPEC: Record<WorkoutKind, KindSpec> = {
  recovery: { name: 'Recovery spin', hard: false, heavy: false, minMin: 30, maxMin: 60, power: 0.5 },
  endurance: { name: 'Endurance', hard: false, heavy: false, minMin: 45, maxMin: 150, power: 0.65 },
  long: { name: 'Long ride', hard: false, heavy: true, minMin: 90, maxMin: 300, power: 0.65 },
  tempo: {
    name: 'Tempo', hard: false, heavy: false, minMin: 60, maxMin: 120, power: 0.65,
    interval: { onSec: 1200, offSec: 300, onPower: 0.8, offPower: 0.55, maxReps: 3 },
  },
  sweetspot: {
    name: 'Sweet spot', hard: true, heavy: true, minMin: 60, maxMin: 120, power: 0.65,
    interval: { onSec: 900, offSec: 300, onPower: 0.9, offPower: 0.55, maxReps: 4 },
  },
  threshold: {
    name: 'Threshold', hard: true, heavy: true, minMin: 60, maxMin: 110, power: 0.65,
    interval: { onSec: 600, offSec: 300, onPower: 1.0, offPower: 0.55, maxReps: 4 },
  },
  vo2max: {
    name: 'VO2max', hard: true, heavy: true, minMin: 50, maxMin: 90, power: 0.65,
    interval: { onSec: 180, offSec: 180, onPower: 1.15, offPower: 0.5, maxReps: 8 },
  },
  openers: {
    name: 'Openers', hard: false, heavy: false, minMin: 30, maxMin: 60, power: 0.65,
    interval: { onSec: 60, offSec: 120, onPower: 1.1, offPower: 0.55, maxReps: 3 },
  },
  event: { name: 'Event day', hard: false, heavy: true, minMin: 0, maxMin: 0, power: 0 },
};

export const isHard = (kind: WorkoutKind): boolean => SPEC[kind].hard;
export const isHeavy = (kind: WorkoutKind): boolean => SPEC[kind].heavy;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const roundTo5 = (n: number): number => Math.round(n / 5) * 5;

export function buildSegments(kind: WorkoutKind, targetMin: number): Segment[] {
  if (kind === 'event') return [];
  const spec = SPEC[kind];
  const iv = spec.interval;
  const warmSec = targetMin >= 45 ? 600 : 300;
  let coolSec = 300;
  const minForIntervals = iv ? Math.ceil((warmSec + coolSec + iv.onSec + iv.offSec) / 300) * 5 : 0;
  const totalSec = clamp(roundTo5(targetMin), Math.max(spec.minMin, minForIntervals), spec.maxMin) * 60;
  const mainSec = totalSec - warmSec - coolSec;

  const segments: Segment[] = [{ type: 'warmup', durationSec: warmSec, from: 0.45, to: kind === 'recovery' ? 0.5 : 0.65 }];
  if (!iv) {
    segments.push({ type: 'steady', durationSec: mainSec, power: spec.power });
  } else {
    const unit = iv.onSec + iv.offSec;
    const repeat = clamp(Math.floor(mainSec / unit), 1, iv.maxReps);
    segments.push({ type: 'intervals', repeat, onSec: iv.onSec, offSec: iv.offSec, onPower: iv.onPower, offPower: iv.offPower });
    const rem = mainSec - repeat * unit;
    if (rem >= 300) segments.push({ type: 'steady', durationSec: rem, power: 0.62 });
    else coolSec += rem;
  }
  segments.push({ type: 'cooldown', durationSec: coolSec, from: 0.6, to: 0.4 });
  return segments;
}

export const segmentSeconds = (s: Segment): number =>
  s.type === 'intervals' ? s.repeat * (s.onSec + s.offSec) : s.durationSec;

/** Estimated TSS = sum(hours * IF^2 * 100), treating each segment's mean power as its IF. */
export function estimateTss(segments: Segment[]): number {
  let tss = 0;
  for (const s of segments) {
    if (s.type === 'intervals') {
      tss += ((s.repeat * s.onSec) / 3600) * s.onPower ** 2 * 100;
      tss += ((s.repeat * s.offSec) / 3600) * s.offPower ** 2 * 100;
    } else {
      const p = s.type === 'steady' ? s.power : (s.from + s.to) / 2;
      tss += (s.durationSec / 3600) * p ** 2 * 100;
    }
  }
  return Math.round(tss);
}

export function buildWorkout(kind: WorkoutKind, targetMin: number, date: ISODate, phase: Phase, eventName = 'Event'): Workout {
  const segments = buildSegments(kind, targetMin);
  const seconds = segments.reduce((sum, s) => sum + segmentSeconds(s), 0);
  const iv = segments.find((s) => s.type === 'intervals');
  let title = kind === 'event' ? eventName : SPEC[kind].name;
  if (iv?.type === 'intervals') title += ` ${iv.repeat}x${Math.round(iv.onSec / 60)}'`;
  return {
    id: `w-${date}`,
    date,
    kind,
    title,
    phase,
    status: 'planned',
    durationMin: Math.round(seconds / 60),
    tss: estimateTss(segments),
    segments,
  };
}
