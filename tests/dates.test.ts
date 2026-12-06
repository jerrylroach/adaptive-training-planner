import { describe, expect, it } from 'vitest';
import { addDays, diffDays, isISODate, localToday, startOfWeek, weekday } from '../src/core/index.js';

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isISODate('2026-02-28')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-2-3')).toBe(false);
    expect(isISODate(20260101)).toBe(false);
  });
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('is not affected by DST changes', () => {
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(diffDays('2026-11-01', '2026-11-02')).toBe(1);
  });
  it('treats Monday as the first weekday', () => {
    expect(weekday('2026-01-05')).toBe(0);
    expect(weekday('2026-01-11')).toBe(6);
    expect(startOfWeek('2026-01-11')).toBe('2026-01-05');
  });
  it('formats local today', () => {
    expect(localToday(new Date(2026, 0, 9, 23, 30))).toBe('2026-01-09');
  });
});
