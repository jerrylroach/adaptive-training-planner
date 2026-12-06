import { PlannerError } from './errors.js';
import type { AthleteProfile } from './types.js';

function fail(message: string): never {
  throw new PlannerError('invalid_profile', message);
}

/** Validates untrusted input and returns a normalized profile. */
export function validateProfile(input: unknown): AthleteProfile {
  if (typeof input !== 'object' || input === null) fail('Profile must be an object');
  const p = input as Record<string, unknown>;

  const { ftp, weeklyHours, availableDays, longRideDay } = p;
  if (typeof ftp !== 'number' || !Number.isInteger(ftp) || ftp < 80 || ftp > 600) {
    fail('ftp must be an integer between 80 and 600 watts');
  }
  if (typeof weeklyHours !== 'number' || !(weeklyHours >= 2 && weeklyHours <= 30)) {
    fail('weeklyHours must be between 2 and 30');
  }
  if (!Array.isArray(availableDays) || !availableDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    fail('availableDays must be integers 0 (Mon) to 6 (Sun)');
  }
  const days = [...new Set(availableDays as number[])].sort((a, b) => a - b);
  if (days.length < 3) fail('Select at least 3 available days');
  if (typeof longRideDay !== 'number' || !days.includes(longRideDay)) {
    fail('longRideDay must be one of the available days');
  }
  return { ftp, weeklyHours, availableDays: days, longRideDay };
}
