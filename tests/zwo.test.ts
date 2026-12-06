import { describe, expect, it } from 'vitest';
import { buildWorkout, PlannerError, segmentSeconds, toZwo, type WorkoutKind } from '../src/core/index.js';
import { MONDAY, plan } from './helpers.js';

interface El { name: string; attrs: Record<string, string>; children: El[] }

/** Tiny strict XML reader: enough to prove well-formedness without a dependency. */
function parseXml(xml: string): El {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const root: El = { name: '#root', attrs: {}, children: [] };
  const stack: El[] = [root];
  const re = /<(\/?)([A-Za-z_][\w-]*)((?:\s+[\w-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/g;
  let consumed = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    consumed += m[0].length;
    if (m[5] !== undefined) {
      if (/&(?!(amp|lt|gt|quot|apos);)/.test(m[5])) throw new Error('bad entity');
      continue;
    }
    const [, close, name, rawAttrs, selfClose] = m;
    if (close) {
      const top = stack.pop();
      if (top?.name !== name) throw new Error(`mismatched </${name}>`);
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (rawAttrs ?? '').matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]!] = a[2]!;
    const el: El = { name: name!, attrs, children: [] };
    stack.at(-1)!.children.push(el);
    if (!selfClose) stack.push(el);
  }
  if (consumed !== body.length) throw new Error('unparsed content');
  if (stack.length !== 1) throw new Error('unclosed tag');
  return root.children[0]!;
}

const KINDS: WorkoutKind[] = ['recovery', 'endurance', 'long', 'tempo', 'sweetspot', 'threshold', 'vo2max', 'openers'];

describe('toZwo', () => {
  it.each(KINDS)('produces a well-formed Zwift workout for %s', (kind) => {
    const w = buildWorkout(kind, 90, '2026-02-03', 'build');
    const doc = parseXml(toZwo(w));
    expect(doc.name).toBe('workout_file');
    const names = doc.children.map((c) => c.name);
    expect(names).toEqual(['author', 'name', 'description', 'sportType', 'tags', 'workout']);

    const steps = doc.children.find((c) => c.name === 'workout')!.children;
    expect(steps[0]!.name).toBe('Warmup');
    expect(steps.at(-1)!.name).toBe('Cooldown');
    let seconds = 0;
    for (const s of steps) {
      expect(['Warmup', 'Cooldown', 'SteadyState', 'IntervalsT']).toContain(s.name);
      for (const [key, value] of Object.entries(s.attrs)) {
        expect(Number.isFinite(Number(value)), `${s.name}.${key}`).toBe(true);
        expect(Number(value)).toBeGreaterThan(0);
        if (key.startsWith('Power') || key.endsWith('Power') || key === 'Power') expect(Number(value)).toBeLessThanOrEqual(2);
      }
      seconds += s.name === 'IntervalsT'
        ? Number(s.attrs.Repeat) * (Number(s.attrs.OnDuration) + Number(s.attrs.OffDuration))
        : Number(s.attrs.Duration);
    }
    expect(seconds).toBe(w.durationMin * 60);
    expect(seconds).toBe(w.segments.reduce((sum, s) => sum + segmentSeconds(s), 0));
  });

  it('writes IntervalsT with the Zwift attribute names', () => {
    const xml = toZwo(buildWorkout('vo2max', 75, '2026-02-03', 'peak'));
    expect(xml).toMatch(/<IntervalsT Repeat="\d+" OnDuration="180" OffDuration="180" OnPower="1.15" OffPower="0.50"\/>/);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  it('escapes XML special characters in names', () => {
    const w = { ...buildWorkout('endurance', 60, '2026-02-03', 'base'), title: `Tom & Jerry's <"ride">` };
    const xml = toZwo(w);
    expect(xml).toContain('Tom &amp; Jerry&apos;s &lt;&quot;ride&quot;&gt;');
    expect(() => parseXml(xml)).not.toThrow();
  });

  it('exports every workout in a generated plan', () => {
    for (const w of plan(MONDAY, '2026-04-05').workouts.filter((x) => x.kind !== 'event')) {
      expect(() => parseXml(toZwo(w))).not.toThrow();
    }
  });

  it('refuses to export the event day', () => {
    const event = plan(MONDAY, '2026-04-05').workouts.at(-1)!;
    expect(() => toZwo(event)).toThrow(PlannerError);
  });
});

describe('workout builder', () => {
  it('respects minimum and maximum lengths', () => {
    expect(buildWorkout('long', 10, '2026-02-03', 'base').durationMin).toBe(90);
    expect(buildWorkout('long', 9999, '2026-02-03', 'base').durationMin).toBe(300);
    expect(buildWorkout('vo2max', 20, '2026-02-03', 'peak').durationMin).toBeGreaterThanOrEqual(25);
  });
  it('estimates higher stress for harder work of equal length', () => {
    const tss = (k: WorkoutKind) => buildWorkout(k, 90, '2026-02-03', 'build').tss;
    expect(tss('recovery')).toBeLessThan(tss('endurance'));
    expect(tss('endurance')).toBeLessThan(tss('threshold'));
  });
});
