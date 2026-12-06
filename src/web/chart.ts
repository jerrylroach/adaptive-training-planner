import type { Segment } from '../core/index.js';
import { svg } from './dom.js';

interface Block { sec: number; from: number; to: number }

function expand(segments: Segment[]): Block[] {
  const out: Block[] = [];
  for (const s of segments) {
    if (s.type === 'intervals') {
      for (let i = 0; i < s.repeat; i++) {
        out.push({ sec: s.onSec, from: s.onPower, to: s.onPower }, { sec: s.offSec, from: s.offPower, to: s.offPower });
      }
    } else if (s.type === 'steady') out.push({ sec: s.durationSec, from: s.power, to: s.power });
    else out.push({ sec: s.durationSec, from: s.from, to: s.to });
  }
  return out;
}

/** Colour by %FTP zone; the legend and percentage labels carry the meaning too. */
export const zoneColor = (p: number): string =>
  p < 0.56 ? 'var(--z1)' : p < 0.76 ? 'var(--z2)' : p < 0.91 ? 'var(--z3)' : p < 1.06 ? 'var(--z4)' : 'var(--z5)';

export function powerChart(segments: Segment[], ftp: number): SVGElement {
  const W = 320, H = 110;
  const blocks = expand(segments);
  const total = blocks.reduce((s, b) => s + b.sec, 0) || 1;
  const maxP = 1.25;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Workout power profile', class: 'chart' });
  // FTP reference line
  const y100 = H - (1 / maxP) * (H - 14);
  root.append(svg('line', { x1: 0, x2: W, y1: y100, y2: y100, class: 'ftp-line' }));
  const label = svg('text', { x: 3, y: y100 - 3, class: 'chart-label' });
  label.textContent = `FTP ${ftp} W`;
  root.append(label);
  let x = 0;
  for (const b of blocks) {
    const w = (b.sec / total) * W;
    const hFrom = (b.from / maxP) * (H - 14);
    const hTo = (b.to / maxP) * (H - 14);
    const pts = `${x},${H} ${x},${H - hFrom} ${x + w},${H - hTo} ${x + w},${H}`;
    root.append(svg('polygon', { points: pts, fill: zoneColor((b.from + b.to) / 2), stroke: 'var(--surface)', 'stroke-width': 0.5 }));
    x += w;
  }
  return root;
}
