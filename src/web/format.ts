import type { ISODate, Phase, WorkoutKind } from '../core/index.js';

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts });
const long = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const short = fmt({ month: 'short', day: 'numeric' });

export const longDate = (d: ISODate): string => long.format(new Date(`${d}T00:00:00Z`));
export const shortDate = (d: ISODate): string => short.format(new Date(`${d}T00:00:00Z`));
export const dayOfMonth = (d: ISODate): string => String(Number(d.slice(8)));

export const duration = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
};

export const PHASE_LABEL: Record<Phase, string> = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper' };
export const KIND_CLASS = (k: WorkoutKind): string => `k-${k}`;
