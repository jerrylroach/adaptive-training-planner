import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, MemoryStore } from '../src/server/app.js';
import type { Plan } from '../src/core/index.js';

let server: Server;
let base = '';

beforeAll(async () => {
  const app = createApp({ store: new MemoryStore(), today: () => '2026-01-07' });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const json = async (path: string, init?: RequestInit) => {
  const res = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json' } });
  return { res, body: (await res.json()) as Record<string, unknown> };
};

describe('API', () => {
  it('seeds a default plan', async () => {
    const { body } = await json('/api/state');
    const plan = body.plan as Plan;
    expect(plan.workouts.length).toBeGreaterThan(20);
    expect(body.today).toBe('2026-01-07');
  });

  it('rejects invalid settings with 400', async () => {
    const { res } = await json('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ profile: { ftp: 5 }, eventDate: '2026-06-01', eventName: 'x' }),
    });
    expect(res.status).toBe(400);
    const past = await json('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ profile: { ftp: 250, weeklyHours: 6, availableDays: [0, 2, 4], longRideDay: 4 }, eventDate: '2025-01-01', eventName: 'x' }),
    });
    expect(past.res.status).toBe(400);
  });

  it('regenerates on settings change, skips with replanning, exports zwo', async () => {
    const put = await json('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ profile: { ftp: 280, weeklyHours: 9, availableDays: [0, 1, 2, 3, 5, 6], longRideDay: 5 }, eventDate: '2026-04-05', eventName: 'Spring Fondo' }),
    });
    expect(put.res.status).toBe(200);
    const plan = (put.body as unknown as { plan: Plan }).plan;
    expect(plan.eventName).toBe('Spring Fondo');

    const target = plan.workouts.find((w) => w.kind === 'sweetspot')!;
    const skip = await json(`/api/workouts/${target.id}/skip`, { method: 'POST' });
    expect(skip.res.status).toBe(200);
    expect((skip.body.changes as unknown[]).length).toBe(1);

    const again = await json(`/api/workouts/${target.id}/skip`, { method: 'POST' });
    expect(again.res.status).toBe(400);

    const other = plan.workouts.find((w) => w.kind === 'endurance')!;
    const zwo = await fetch(`${base}/api/workouts/${other.id}/zwo`);
    expect(zwo.headers.get('content-type')).toContain('xml');
    expect(zwo.headers.get('content-disposition')).toContain('.zwo');
    expect(await zwo.text()).toContain('<workout_file>');

    expect((await fetch(`${base}/api/workouts/missing/zwo`)).status).toBe(404);
  });
});
