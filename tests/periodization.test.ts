import { describe, expect, it } from 'vitest';
import { allocatePhases, buildWeeks, PlannerError } from '../src/core/index.js';
import { MONDAY } from './helpers.js';

describe('allocatePhases', () => {
  it('always returns the requested length, in phase order, ending in taper', () => {
    const order = ['base', 'build', 'peak', 'taper'];
    for (let n = 1; n <= 52; n++) {
      const phases = allocatePhases(n);
      expect(phases).toHaveLength(n);
      expect(phases.at(-1)).toBe('taper');
      const idx = phases.map((p) => order.indexOf(p));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
    }
  });
  it('handles tiny plans', () => {
    expect(allocatePhases(1)).toEqual(['taper']);
    expect(allocatePhases(2)).toEqual(['base', 'taper']);
    expect(allocatePhases(4)).toEqual(['base', 'base', 'build', 'taper']);
  });
  it('uses a two-week taper and two-week peak for long plans', () => {
    const phases = allocatePhases(16);
    expect(phases.filter((p) => p === 'taper')).toHaveLength(2);
    expect(phases.filter((p) => p === 'peak')).toHaveLength(2);
    expect(phases.filter((p) => p === 'base').length).toBeGreaterThan(phases.filter((p) => p === 'build').length);
  });
  it('rejects non-positive week counts', () => {
    expect(() => allocatePhases(0)).toThrow(PlannerError);
  });
});

describe('buildWeeks', () => {
  it('starts on the Monday of the start date and ends with the event week', () => {
    const weeks = buildWeeks('2026-01-07', '2026-03-29'); // Wed start, Sunday event
    expect(weeks[0]?.start).toBe(MONDAY);
    expect(weeks.at(-1)?.start).toBe('2026-03-23');
    expect(weeks).toHaveLength(12);
  });
  it('puts an event on the very next day in a single taper week', () => {
    const weeks = buildWeeks('2026-01-07', '2026-01-08');
    expect(weeks.map((w) => w.phase)).toEqual(['taper']);
  });
  it('rejects an event that is not after the start', () => {
    expect(() => buildWeeks('2026-01-07', '2026-01-07')).toThrow(PlannerError);
    expect(() => buildWeeks('2026-01-07', '2026-01-01')).toThrow(PlannerError);
  });
  it('schedules a recovery week every fourth week, never right before peak or taper', () => {
    const weeks = buildWeeks(MONDAY, '2026-06-28');
    const recovery = weeks.filter((w) => w.isRecovery);
    expect(recovery.length).toBeGreaterThan(0);
    for (const r of recovery) {
      expect(r.index % 4).toBe(3);
      expect(['base', 'build']).toContain(weeks[r.index + 1]?.phase);
      expect(r.loadFactor).toBeLessThan(0.7);
    }
  });
  it('tapers volume down toward the event', () => {
    const weeks = buildWeeks(MONDAY, '2026-04-12');
    const taper = weeks.filter((w) => w.phase === 'taper');
    expect(taper.length).toBe(2);
    expect(taper[1]!.loadFactor).toBeLessThan(taper[0]!.loadFactor);
    expect(taper[0]!.loadFactor).toBeLessThan(weeks.find((w) => w.phase === 'peak')!.loadFactor);
  });
});
