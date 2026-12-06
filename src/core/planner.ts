import { addDays, dayNumber, fromDayNumber, isISODate, weekdayOfDayNumber, type ISODate } from './dates.js';
import { PlannerError } from './errors.js';
import { buildWeeks } from './periodization.js';
import { validateProfile } from './profile.js';
import { buildWorkout, isHeavy } from './workouts.js';
import type { PlanRequest, Plan, PlanWeek, Phase, WorkoutKind, Workout } from './types.js';

interface Slot {
  kind: WorkoutKind;
  /** Share of the week's minutes. */
  share: number;
}

/** Sessions per phase in priority order: when days run short, the tail is dropped first. */
function template(phase: Phase, isRecovery: boolean, isFinalWeek: boolean): Slot[] {
  if (isRecovery) {
    return [{ kind: 'endurance', share: 0.4 }, { kind: 'endurance', share: 0.35 }, { kind: 'recovery', share: 0.25 }];
  }
  switch (phase) {
    case 'base':
      return [
        { kind: 'long', share: 0.34 }, { kind: 'sweetspot', share: 0.24 },
        { kind: 'endurance', share: 0.26 }, { kind: 'recovery', share: 0.16 },
      ];
    case 'build':
      return [
        { kind: 'long', share: 0.3 }, { kind: 'threshold', share: 0.22 }, { kind: 'sweetspot', share: 0.18 },
        { kind: 'endurance', share: 0.2 }, { kind: 'recovery', share: 0.1 },
      ];
    case 'peak':
      return [
        { kind: 'long', share: 0.26 }, { kind: 'vo2max', share: 0.22 }, { kind: 'threshold', share: 0.2 },
        { kind: 'endurance', share: 0.22 }, { kind: 'recovery', share: 0.1 },
      ];
    case 'taper':
      return isFinalWeek
        ? [{ kind: 'endurance', share: 0.45 }, { kind: 'openers', share: 0.3 }, { kind: 'recovery', share: 0.25 }]
        : [
            { kind: 'endurance', share: 0.4 }, { kind: 'threshold', share: 0.25 },
            { kind: 'openers', share: 0.2 }, { kind: 'recovery', share: 0.15 },
          ];
  }
}

/** True if putting a `kind` workout on `date` would put two heavy days side by side. */
export function stacksHeavy(heavyDates: ReadonlySet<ISODate>, date: ISODate, kind: WorkoutKind): boolean {
  if (!isHeavy(kind)) return false;
  return heavyDates.has(addDays(date, -1)) || heavyDates.has(addDays(date, 1));
}

interface Placement {
  day: number; // dayNumber
  kind: WorkoutKind;
}

const stacks = (heavy: ReadonlySet<number>, day: number): boolean => heavy.has(day - 1) || heavy.has(day + 1);

/**
 * Chooses a day for each session. Hard rule: no two heavy days adjacent (including the
 * event itself and the previous week's last day). Soft goals: long ride on the preferred
 * day, heavy days spread apart, easy days right after heavy ones. Sessions are dropped from
 * the tail until a legal arrangement exists. Exhaustive search over integer day numbers is
 * fast enough: at most 7P5 arrangements per week.
 */
function place(kinds: WorkoutKind[], days: number[], longDay: number, outsideHeavy: ReadonlySet<number>): Placement[] {
  for (let count = Math.min(kinds.length, days.length); count > 0; count--) {
    const subset = kinds.slice(0, count);
    let best: Placement[] | undefined;
    let bestScore = -Infinity;
    const used = new Array<boolean>(days.length).fill(false);
    const chosen: Placement[] = [];
    const heavyNow = new Set<number>(outsideHeavy);

    const visit = (i: number): void => {
      if (i === subset.length) {
        const score = scoreArrangement(chosen, longDay, outsideHeavy);
        if (score > bestScore) {
          bestScore = score;
          best = chosen.map((c) => ({ ...c }));
        }
        return;
      }
      const kind = subset[i] as WorkoutKind;
      const heavy = isHeavy(kind);
      for (let d = 0; d < days.length; d++) {
        if (used[d]) continue;
        const day = days[d] as number;
        // Prune early: reject any partial arrangement that already stacks heavy days.
        if (heavy && stacks(heavyNow, day)) continue;
        used[d] = true;
        chosen.push({ day, kind });
        if (heavy) heavyNow.add(day);
        visit(i + 1);
        if (heavy) heavyNow.delete(day);
        chosen.pop();
        used[d] = false;
      }
    };
    visit(0);
    if (best) return best;
  }
  return [];
}

function scoreArrangement(arr: Placement[], longDay: number, outsideHeavy: ReadonlySet<number>): number {
  let score = 0;
  const heavy: number[] = [...outsideHeavy];
  for (const a of arr) {
    if (a.kind === 'long' && weekdayOfDayNumber(a.day) === longDay) score += 50;
    if (isHeavy(a.kind)) heavy.push(a.day);
  }
  heavy.sort((x, y) => x - y);
  let minGap = 4;
  for (let i = 1; i < heavy.length; i++) minGap = Math.min(minGap, (heavy[i] as number) - (heavy[i - 1] as number));
  score += 10 * minGap;

  const heavySet = new Set(heavy);
  for (const a of arr) {
    if (!isHeavy(a.kind) && heavySet.has(a.day - 1)) score += 3; // easy day after a hard one
  }
  return score;
}

/** Builds the full plan from `startDate` to the event. Pure and deterministic. */
export function generatePlan(request: PlanRequest): Plan {
  const profile = validateProfile(request.profile);
  const { startDate, eventDate } = request;
  if (!isISODate(startDate) || !isISODate(eventDate)) throw new PlannerError('invalid_date', 'Dates must be YYYY-MM-DD');
  const eventName = request.eventName.trim() || 'Event';
  const skeleton = buildWeeks(startDate, eventDate);

  const weeks: PlanWeek[] = [];
  const workouts: Workout[] = [];
  const heavy = new Set<number>([dayNumber(eventDate)]);
  const lastWeekIndex = skeleton.length - 1;

  for (const week of skeleton) {
    const targetMinutes = Math.round(profile.weeklyHours * 60 * week.loadFactor);
    weeks.push({ index: week.index, start: week.start, phase: week.phase, isRecovery: week.isRecovery, targetMinutes });

    const usable: number[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(week.start, d);
      if (date >= startDate && date < eventDate && profile.availableDays.includes(d)) usable.push(dayNumber(date));
    }
    if (usable.length === 0) continue;

    const slots = template(week.phase, week.isRecovery, week.index === lastWeekIndex);
    const placed = place(slots.map((s) => s.kind), usable, profile.longRideDay, heavy);
    const placedShare = slots.slice(0, placed.length).reduce((sum, s) => sum + s.share, 0);
    // Partial weeks (plan start or event mid-week) get a proportional share of the target.
    const weekMinutes = targetMinutes * Math.min(1, usable.length / profile.availableDays.length);

    // `place` returns sessions in slot order, so index i lines up with slots[i].
    placed.forEach((p, i) => {
      const slot = slots[i] as Slot;
      workouts.push(buildWorkout(p.kind, (weekMinutes * slot.share) / placedShare, fromDayNumber(p.day), week.phase));
      if (isHeavy(p.kind)) heavy.add(p.day);
    });
  }

  workouts.push(buildWorkout('event', 0, eventDate, 'taper', eventName));
  workouts.sort((a, b) => a.date.localeCompare(b.date));
  return { startDate, eventDate, eventName, profile, weeks, workouts };
}
