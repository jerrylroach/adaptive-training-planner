import { PlannerError } from './errors.js';

/** Calendar date as `YYYY-MM-DD`. All date math is done in UTC so DST never matters. */
export type ISODate = string;

const DAY_MS = 86_400_000;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !ISO_RE.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function toMs(date: ISODate): number {
  if (!isISODate(date)) throw new PlannerError('invalid_date', `Invalid date: ${String(date)}`);
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: ISODate, days: number): ISODate {
  return new Date(toMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** Monday = 0 ... Sunday = 6. */
export function weekday(date: ISODate): number {
  return (new Date(toMs(date)).getUTCDay() + 6) % 7;
}

export function startOfWeek(date: ISODate): ISODate {
  return addDays(date, -weekday(date));
}

/** Local calendar date of `now`, as ISO. */
export function localToday(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Days since 1970-01-01. Cheap integer form for hot loops. */
export function dayNumber(date: ISODate): number {
  return toMs(date) / DAY_MS;
}

export function fromDayNumber(n: number): ISODate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** Monday = 0 weekday of a `dayNumber` (1970-01-01 was a Thursday). */
export function weekdayOfDayNumber(n: number): number {
  return (n + 3) % 7;
}
