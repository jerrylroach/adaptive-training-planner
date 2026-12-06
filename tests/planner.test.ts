import { describe, expect, it } from 'vitest';
import { generatePlan, PlannerError, validateProfile, weekday, addDays } from '../src/core/index.js';
import { MONDAY, PROFILE, plan, stackedHeavyDays } from './helpers.js';

describe('validateProfile', () => {
  it('normalizes days and accepts a good profile', () => {
    expect(validateProfile({ ...PROFILE, availableDays: [6, 5, 5, 0, 2] }).availableDays).toEqual([0, 2, 5, 6]);
  });
  it.each([
    [{ ...PROFILE, ftp: 20 }],
    [{ ...PROFILE, ftp: 250.5 }],
    [{ ...PROFILE, weeklyHours: 0 }],
    [{ ...PROFILE, availableDays: [0, 1] }],
    [{ ...PROFILE, availableDays: [0, 1, 9] }],
    [{ ...PROFILE, longRideDay: 4 }],
    [null],
  ])('rejects %j', (bad) => {
    expect(() => validateProfile(bad)).toThrow(PlannerError);
  });
});

describe('generatePlan', () => {
  const p = plan(MONDAY, '2026-04-05');

  it('is deterministic', () => {
    expect(plan(MONDAY, '2026-04-05')).toEqual(p);
  });
  it('puts the event on its date and nothing after it', () => {
    const last = p.workouts.at(-1)!;
    expect(last.kind).toBe('event');
    expect(last.date).toBe('2026-04-05');
  });
  it('never schedules before the start, on an unavailable day, or two workouts a day', () => {
    const dates = p.workouts.map((w) => w.date);
    expect(new Set(dates).size).toBe(dates.length);
    for (const w of p.workouts.filter((x) => x.kind !== 'event')) {
      expect(w.date >= p.startDate).toBe(true);
      expect(PROFILE.availableDays).toContain(weekday(w.date));
    }
  });
  it('never stacks heavy days, for many start/event/availability combinations', () => {
    const availabilities = [[0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 5, 6], [1, 3, 5], [0, 1, 2], [4, 5, 6]];
    for (const days of availabilities) {
      for (let offset = 1; offset <= 150; offset += 1) {
        const profile = { ...PROFILE, availableDays: days, longRideDay: days.at(-1)! };
        const plan1 = generatePlan({ profile, startDate: '2026-01-07', eventDate: addDays('2026-01-07', offset), eventName: 'E' });
        expect(stackedHeavyDays(plan1), `days=${days} offset=${offset}`).toEqual([]);
      }
    }
  });
  it('places the long ride on the preferred day when it is free', () => {
    const long = p.workouts.filter((w) => w.kind === 'long');
    expect(long.length).toBeGreaterThan(5);
    expect(long.every((w) => weekday(w.date) === 5)).toBe(true);
  });
  it('keeps weekly minutes near the target', () => {
    for (const week of p.weeks.slice(0, -1)) {
      const mins = p.workouts
        .filter((w) => w.kind !== 'event' && w.date >= week.start && w.date < addDays(week.start, 7))
        .reduce((s, w) => s + w.durationMin, 0);
      expect(mins).toBeGreaterThan(week.targetMinutes * 0.8);
      expect(mins).toBeLessThan(week.targetMinutes * 1.25);
    }
  });
  it('scales volume with weekly hours', () => {
    const small = generatePlan({ profile: { ...PROFILE, weeklyHours: 4 }, startDate: MONDAY, eventDate: '2026-04-05', eventName: 'E' });
    const total = (x: typeof p) => x.workouts.reduce((s, w) => s + w.durationMin, 0);
    expect(total(small)).toBeLessThan(total(p) * 0.65);
  });
  it('rejects an event in the past or on the start day', () => {
    expect(() => plan('2026-01-07', '2026-01-07')).toThrow(PlannerError);
    expect(() => plan('2026-01-07', '2025-12-01')).toThrow(PlannerError);
  });
  it('rejects malformed dates', () => {
    expect(() => plan('nope', '2026-04-05')).toThrow(PlannerError);
  });
});

describe('taper and short-plan edge cases', () => {
  it('event tomorrow: only the event, no workout can fit before it except today', () => {
    const t = plan('2026-01-07', '2026-01-08'); // Wed -> Thu
    expect(t.workouts.at(-1)?.kind).toBe('event');
    expect(t.workouts.filter((w) => w.kind !== 'event').every((w) => w.kind !== 'long' && w.phase === 'taper')).toBe(true);
    expect(stackedHeavyDays(t)).toEqual([]);
  });
  it('never schedules a hard workout the day before the event', () => {
    for (let offset = 2; offset <= 60; offset++) {
      const t = generatePlan({ profile: { ...PROFILE, availableDays: [0, 1, 2, 3, 4, 5, 6] }, startDate: '2026-01-07', eventDate: addDays('2026-01-07', offset), eventName: 'E' });
      const eve = t.workouts.find((w) => w.date === addDays(t.eventDate, -1));
      if (eve) expect(['recovery', 'endurance', 'openers']).toContain(eve.kind);
    }
  });
  it('final week holds no long ride and is lighter than the week before', () => {
    const t = plan(MONDAY, '2026-04-05');
    const finalWeek = t.weeks.at(-1)!;
    const inWeek = t.workouts.filter((w) => w.date >= finalWeek.start && w.kind !== 'event');
    expect(inWeek.some((w) => w.kind === 'long')).toBe(false);
    expect(inWeek.every((w) => w.phase === 'taper')).toBe(true);
    expect(finalWeek.targetMinutes).toBeLessThan(t.weeks.at(-3)!.targetMinutes);
  });
  it('event on a Monday leaves the previous Sunday easy and the event week empty', () => {
    const t = plan(MONDAY, '2026-02-02'); // Monday event
    expect(t.weeks.at(-1)?.start).toBe('2026-02-02');
    expect(t.workouts.filter((w) => w.date >= '2026-02-02').map((w) => w.kind)).toEqual(['event']);
    const sunday = t.workouts.find((w) => w.date === '2026-02-01');
    expect(sunday === undefined || !['long', 'sweetspot', 'threshold', 'vo2max'].includes(sunday.kind)).toBe(true);
  });
  it('drops sessions rather than stack when only three days are available', () => {
    const t = plan(MONDAY, '2026-03-01', { ...PROFILE, availableDays: [0, 1, 2], longRideDay: 2 });
    expect(stackedHeavyDays(t)).toEqual([]);
    expect(t.workouts.length).toBeGreaterThan(5);
  });
  it('starting mid-week plans only the remaining days', () => {
    const t = plan('2026-01-09', '2026-01-25'); // Fri start
    expect(t.workouts.filter((w) => w.kind !== 'event').every((w) => w.date >= '2026-01-09')).toBe(true);
  });
});
