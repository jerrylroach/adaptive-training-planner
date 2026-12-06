import { PlannerError } from './errors.js';
import type { Segment, Workout } from './types.js';

const xmlEscape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const pct = (n: number): string => n.toFixed(2);

function segmentXml(s: Segment): string {
  switch (s.type) {
    case 'warmup':
      return `    <Warmup Duration="${s.durationSec}" PowerLow="${pct(s.from)}" PowerHigh="${pct(s.to)}"/>`;
    case 'cooldown':
      return `    <Cooldown Duration="${s.durationSec}" PowerLow="${pct(s.from)}" PowerHigh="${pct(s.to)}"/>`;
    case 'steady':
      return `    <SteadyState Duration="${s.durationSec}" Power="${pct(s.power)}"/>`;
    case 'intervals':
      return `    <IntervalsT Repeat="${s.repeat}" OnDuration="${s.onSec}" OffDuration="${s.offSec}" OnPower="${pct(s.onPower)}" OffPower="${pct(s.offPower)}"/>`;
  }
}

/** Renders a workout as a Zwift `.zwo` document. Powers are FTP fractions, so no FTP is needed. */
export function toZwo(workout: Workout, author = 'Adaptive Training Planner'): string {
  if (workout.kind === 'event' || workout.segments.length === 0) {
    throw new PlannerError('invalid_action', 'This day has nothing to export');
  }
  const name = `${workout.title} (${workout.date})`;
  const description = `${workout.title}. ${workout.phase} phase, about ${workout.durationMin} min. Targets are percentages of FTP.`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<workout_file>',
    `  <author>${xmlEscape(author)}</author>`,
    `  <name>${xmlEscape(name)}</name>`,
    `  <description>${xmlEscape(description)}</description>`,
    '  <sportType>bike</sportType>',
    '  <tags>',
    `    <tag name="${xmlEscape(workout.kind)}"/>`,
    '  </tags>',
    '  <workout>',
    ...workout.segments.map(segmentXml),
    '  </workout>',
    '</workout_file>',
    '',
  ].join('\n');
}
