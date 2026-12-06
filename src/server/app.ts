import express, { type NextFunction, type Request, type Response } from 'express';
import {
  addDays, completeWorkout, generatePlan, isISODate, PlannerError, skipWorkout, toZwo, validateProfile,
  type AthleteProfile, type ISODate, type Plan,
} from '../core/index.js';

export interface AppState {
  profile: AthleteProfile;
  eventDate: ISODate;
  eventName: string;
  plan: Plan;
}

export interface Store {
  load(): AppState | undefined;
  save(state: AppState): void;
}

export class MemoryStore implements Store {
  private state: AppState | undefined;
  load(): AppState | undefined { return this.state; }
  save(state: AppState): void { this.state = state; }
}

export interface AppDeps {
  store: Store;
  /** Injected clock so tests and demos are deterministic. */
  today: () => ISODate;
  /** Directory with the built frontend, if it should be served. */
  webRoot?: string;
}

const DEFAULT_PROFILE: AthleteProfile = { ftp: 250, weeklyHours: 8, availableDays: [0, 1, 2, 3, 5, 6], longRideDay: 5 };

const STATUS: Record<PlannerError['code'], number> = {
  invalid_date: 400, invalid_profile: 400, invalid_event: 400, invalid_action: 400, not_found: 404,
};

export function createApp({ store, today, webRoot }: AppDeps): express.Express {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  function current(): AppState {
    const existing = store.load();
    if (existing) return existing;
    const eventDate = addDays(today(), 84);
    const eventName = 'Sample Gran Fondo';
    const state = {
      profile: DEFAULT_PROFILE, eventDate, eventName,
      plan: generatePlan({ profile: DEFAULT_PROFILE, startDate: today(), eventDate, eventName }),
    };
    store.save(state);
    return state;
  }

  const view = (state: AppState) => ({ today: today(), ...state });

  app.get('/api/state', (_req, res) => {
    res.json(view(current()));
  });

  app.put('/api/settings', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const profile = validateProfile(body.profile);
    if (!isISODate(body.eventDate)) throw new PlannerError('invalid_date', 'eventDate must be YYYY-MM-DD');
    const eventName = typeof body.eventName === 'string' ? body.eventName.trim().slice(0, 60) || 'Event' : 'Event';
    const plan = generatePlan({ profile, eventDate: body.eventDate, eventName, startDate: today() });
    const state = { profile, eventDate: body.eventDate, eventName, plan };
    store.save(state);
    res.json(view(state));
  });

  app.post('/api/workouts/:id/skip', (req, res) => {
    const state = current();
    const { plan, changes } = skipWorkout(state.plan, String(req.params.id), today());
    const next = { ...state, plan };
    store.save(next);
    res.json({ ...view(next), changes });
  });

  app.post('/api/workouts/:id/done', (req, res) => {
    const state = current();
    const next = { ...state, plan: completeWorkout(state.plan, String(req.params.id)) };
    store.save(next);
    res.json(view(next));
  });

  app.get('/api/workouts/:id/zwo', (req, res) => {
    const workout = current().plan.workouts.find((w) => w.id === req.params.id);
    if (!workout) throw new PlannerError('not_found', 'No such workout');
    res
      .type('application/xml')
      .set('Content-Disposition', `attachment; filename="${workout.date}-${workout.kind}.zwo"`)
      .send(toZwo(workout));
  });

  if (webRoot) app.use(express.static(webRoot));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err instanceof PlannerError) return res.status(STATUS[err.code]).json({ error: err.message, code: err.code });
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Malformed JSON body' });
    console.error(err);
    return res.status(500).json({ error: 'Internal error' });
  });

  return app;
}
