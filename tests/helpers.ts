import { generatePlan, isHeavy, type AthleteProfile, type Plan } from '../src/core/index.js';

export const PROFILE: AthleteProfile = { ftp: 250, weeklyHours: 8, availableDays: [0, 1, 2, 3, 5, 6], longRideDay: 5 };

/** 2026-01-05 is a Monday. */
export const MONDAY = '2026-01-05';

export function plan(startDate: string, eventDate: string, profile: AthleteProfile = PROFILE): Plan {
  return generatePlan({ profile, startDate, eventDate, eventName: 'Test Event' });
}

/** Dates of heavy, non-skipped workouts that sit next to another one. */
export function stackedHeavyDays(p: Plan): string[] {
  const heavy = p.workouts.filter((w) => w.status !== 'skipped' && isHeavy(w.kind)).map((w) => w.date);
  return heavy.filter((d) => heavy.some((e) => Math.abs(Date.parse(e) - Date.parse(d)) === 86_400_000));
}
