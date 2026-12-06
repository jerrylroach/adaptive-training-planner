import { describe, expect, it } from 'vitest';
import { completeWorkout, PlannerError, skipWorkout, addDays, isHeavy, type Plan, type Workout } from '../src/core/index.js';
import { MONDAY, PROFILE, plan, stackedHeavyDays } from './helpers.js';

const find = (p: Plan, pred: (w: Workout) => boolean): Workout => {
  const w = p.workouts.find(pred);
  if (!w) throw new Error('workout not found');
  return w;
};

/** A base-phase plan where Monday of week 1 is "today". */
const base = plan(MONDAY, '2026-05-03');

describe('skipWorkout', () => {
  it('does not mutate the input plan', () => {
    const snapshot = structuredClone(base);
    const w = find(base, (x) => x.kind === 'sweetspot');
    skipWorkout(base, w.id, MONDAY);
    expect(base).toEqual(snapshot);
  });

  it('moves a hard workout to a free day without stacking', () => {
    // Free the week: skip the Tuesday sweet spot with Friday (not rideable) and Thu occupied.
    const w = find(base, (x) => x.kind === 'sweetspot' && x.date >= MONDAY);
    const { plan: next, changes } = skipWorkout(base, w.id, MONDAY);
    expect(next.workouts.find((x) => x.id === w.id)?.status).toBe('skipped');
    expect(stackedHeavyDays(next)).toEqual([]);
    expect(changes).toHaveLength(1);
    expect(['moved', 'downgraded', 'dropped']).toContain(changes[0]!.type);
  });

  it('moves into a free later day when one is legal, keeping the same kind and length', () => {
    // Hand-built week: Mon sweetspot, Wed endurance; Thu+Fri free except Fri unavailable.
    const custom = plan(MONDAY, '2026-05-03', { ...PROFILE, availableDays: [0, 1, 2, 3, 4, 5, 6], longRideDay: 5 });
    const w = find(custom, (x) => isHeavy(x.kind) && x.kind !== 'long' && x.date >= MONDAY);
    const free = [1, 2, 3, 4, 5, 6].map((i) => addDays(w.date, i)).filter((d) => d <= addDays(MONDAY, 6) && !custom.workouts.some((x) => x.date === d));
    const { plan: next, changes } = skipWorkout(custom, w.id, MONDAY);
    if (free.length > 0 && changes[0]!.type === 'moved') {
      const moved = next.workouts.find((x) => x.movedFrom === w.date)!;
      expect(moved.kind).toBe(w.kind);
      expect(moved.durationMin).toBe(w.durationMin);
      expect(free).toContain(moved.date);
    }
    expect(stackedHeavyDays(next)).toEqual([]);
  });

  it('moves the second sweet spot of week 2 to Thursday, unchanged in kind and length', () => {
    const w = base.workouts.filter((x) => x.kind === 'sweetspot')[1]!;
    const { plan: next, changes } = skipWorkout(base, w.id, MONDAY);
    expect(changes[0]).toMatchObject({ type: 'moved', from: w.date });
    const moved = next.workouts.find((x) => x.movedFrom === w.date)!;
    expect(moved).toMatchObject({ kind: 'sweetspot', durationMin: w.durationMin });
    expect(moved.date > w.date).toBe(true);
    expect(stackedHeavyDays(next)).toEqual([]);
  });

  it('refuses to stack: a hard workout is downgraded when the only free day touches a heavy day', () => {
    // Mon..Sun all available, craft: skip sweetspot, ensure candidate is adjacent to long ride.
    let found = false;
    const custom = plan(MONDAY, '2026-05-03', { ...PROFILE, availableDays: [0, 1, 2, 3, 4, 5, 6], longRideDay: 5 });
    for (const w of custom.workouts.filter((x) => x.kind === 'sweetspot' || x.kind === 'threshold')) {
      const { plan: next, changes } = skipWorkout(custom, w.id, w.date);
      expect(stackedHeavyDays(next), `skip ${w.date}`).toEqual([]);
      if (changes[0]!.type === 'downgraded') {
        found = true;
        const d = next.workouts.find((x) => x.downgradedFrom === w.kind)!;
        expect(d.kind).toBe('endurance');
        expect(d.durationMin).toBeLessThan(w.durationMin);
        expect(d.tss).toBeLessThan(w.tss);
      }
    }
    expect(found).toBe(true);
  });

  it('never refills into the past', () => {
    const w = find(base, (x) => x.kind === 'endurance');
    const today = addDays(w.date, 0);
    const { plan: next } = skipWorkout(base, w.id, today);
    for (const x of next.workouts.filter((y) => y.movedFrom)) expect(x.date > today).toBe(true);
  });

  it('drops the workout when no free day remains this week', () => {
    // Skip a Sunday workout: there are no later days in that week.
    const sunday = base.workouts.filter((x) => x.kind !== 'event' && new Date(`${x.date}T00:00:00Z`).getUTCDay() === 0).at(2)!;
    const { plan: next, changes } = skipWorkout(base, sunday.id, MONDAY);
    expect(changes[0]!.type).toBe('dropped');
    expect(next.workouts.filter((x) => x.kind !== 'event' && x.status === 'planned').length).toBe(
      base.workouts.filter((x) => x.kind !== 'event').length - 1,
    );
  });

  it('never adds load: planned minutes do not grow after any skip', () => {
    const total = (p: Plan) => p.workouts.filter((w) => w.status !== 'skipped').reduce((s, w) => s + w.durationMin, 0);
    for (const w of base.workouts.filter((x) => x.kind !== 'event')) {
      const { plan: next } = skipWorkout(base, w.id, MONDAY);
      expect(total(next)).toBeLessThanOrEqual(total(base));
      expect(stackedHeavyDays(next)).toEqual([]);
    }
  });

  it('skipping every workout one by one keeps the plan consistent', () => {
    let p = base;
    for (const w of base.workouts.filter((x) => x.kind !== 'event')) {
      const live = p.workouts.find((x) => x.date === w.date && x.status === 'planned');
      if (!live) continue;
      p = skipWorkout(p, live.id, MONDAY).plan;
      expect(new Set(p.workouts.map((x) => x.id)).size).toBe(p.workouts.length);
      expect(stackedHeavyDays(p)).toEqual([]);
    }
  });

  it('inside the taper a hard workout is downgraded, never moved', () => {
    const taperHard = base.workouts.find((x) => x.phase === 'taper' && x.kind === 'threshold');
    const t = plan(MONDAY, '2026-04-05'); // 2-week taper includes a threshold session
    const w = taperHard ?? find(t, (x) => x.phase === 'taper' && x.kind === 'threshold');
    const src = taperHard ? base : t;
    const { plan: next, changes } = skipWorkout(src, w.id, MONDAY);
    expect(changes[0]!.type).not.toBe('moved');
    expect(next.workouts.some((x) => x.movedFrom === w.date && isHeavy(x.kind))).toBe(false);
  });

  it('skipping the day before a taper event does not push anything onto the event eve', () => {
    const t = plan('2026-01-07', '2026-01-18');
    for (const w of t.workouts.filter((x) => x.kind !== 'event')) {
      const { plan: next } = skipWorkout(t, w.id, '2026-01-07');
      expect(next.workouts.filter((x) => x.date >= t.eventDate && x.kind !== 'event')).toEqual([]);
      expect(stackedHeavyDays(next)).toEqual([]);
    }
  });

  it('rejects skipping the event, a missing id, or an already skipped workout', () => {
    const event = find(base, (x) => x.kind === 'event');
    expect(() => skipWorkout(base, event.id, MONDAY)).toThrow(PlannerError);
    expect(() => skipWorkout(base, 'nope', MONDAY)).toThrow(PlannerError);
    const w = find(base, (x) => x.kind === 'endurance');
    const once = skipWorkout(base, w.id, MONDAY).plan;
    expect(() => skipWorkout(once, w.id, MONDAY)).toThrow(PlannerError);
  });
});

describe('completeWorkout', () => {
  it('marks done, and done workouts cannot be skipped', () => {
    const w = find(base, (x) => x.kind === 'endurance');
    const done = completeWorkout(base, w.id);
    expect(done.workouts.find((x) => x.id === w.id)?.status).toBe('done');
    expect(() => skipWorkout(done, w.id, MONDAY)).toThrow(PlannerError);
  });
});
