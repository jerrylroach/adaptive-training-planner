import type { AthleteProfile, Plan, ReplanChange } from '../core/index.js';

export interface StateView {
  today: string;
  profile: AthleteProfile;
  eventDate: string;
  eventName: string;
  plan: Plan;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json' } });
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

export const getState = () => request<StateView>('/api/state');
export const saveSettings = (s: { profile: AthleteProfile; eventDate: string; eventName: string }) =>
  request<StateView>('/api/settings', { method: 'PUT', body: JSON.stringify(s) });
export const skip = (id: string) => request<StateView & { changes: ReplanChange[] }>(`/api/workouts/${id}/skip`, { method: 'POST' });
export const markDone = (id: string) => request<StateView>(`/api/workouts/${id}/done`, { method: 'POST' });
export const zwoUrl = (id: string) => `/api/workouts/${id}/zwo`;
