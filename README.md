# Adaptive Training Planner

A small full-stack TypeScript app that builds a weekly cycling plan toward an event date, and **re-plans the rest of the week when you skip a workout** without ever stacking hard days. Any workout exports to a Zwift `.zwo` file.

![Calendar, periodization strip and workout detail](docs/overview.png)

*Skipping the second sweet-spot session moves it to the next legal day and logs why:*

![After skipping a workout](docs/skip-replan.png)

All data in this repo and in the screenshots is synthetic.

## Features

- **Athlete profile**: FTP, typical weekly hours, which days you can ride, preferred long-ride day.
- **Periodization from the event date**: base, build, peak, taper, with 3-weeks-up/1-week-down recovery cycles.
- **Calendar view** with a phase strip, per-workout power profile and step list in watts.
- **Skip and re-plan**: skipped workouts are moved, downgraded or dropped by explicit rules (below).
- **`.zwo` export** for any workout (`GET /api/workouts/:id/zwo`).

## Quickstart (about 2 minutes)

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:3000
```

Production-style run: `npm run build && npm start`. Other scripts: `npm test`, `npm run typecheck`, `npm run lint`, `npm run check` (all of the above). State is a single-user JSON file at `data/state.json` (override with `DATA_FILE`); set `PLANNER_TODAY=YYYY-MM-DD` to pin the clock for demos.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["src/web<br/>plain TS + Vite<br/>calendar, chart, forms"]
  end
  subgraph Server["Express API (src/server)"]
    API["routes + validation<br/>error mapping"]
    Store[("JSON file store")]
  end
  subgraph Core["src/core (pure, no I/O)"]
    Periodize["periodization"]
    Planner["planner<br/>day placement"]
    Replan["replan<br/>skip / refill"]
    Zwo["zwo export"]
  end
  UI -- "fetch /api" --> API
  API --> Store
  API --> Planner
  API --> Replan
  API --> Zwo
  Planner --> Periodize
  UI -. "imports types only" .-> Core
```

The core takes plain data in and returns plain data out (`generatePlan`, `skipWorkout`, `toZwo`). The server is a thin shell that validates input, persists state and maps `PlannerError` codes to HTTP statuses. The frontend imports only types from the core.

## How planning works

1. **Weeks**: Monday-start weeks from the start date through the event week.
2. **Phases** (`allocatePhases`): taper is 2 weeks for plans of 10+ weeks, else 1; peak is 2 weeks at 12+, 1 at 6+; the rest splits about 60/40 base/build. Recovery weeks (65% load) land every 4th week, never directly before peak/taper.
3. **Sessions per week** come from a per-phase template in priority order (long ride, then intensity, then endurance, then recovery). Fewer available days means the tail is dropped first.
4. **Day placement** searches every legal arrangement and scores them: long ride on the preferred day, heavy days spread apart, easy days right after hard ones.
5. **Hard rule**: two *heavy* days (sweet spot, threshold, VO2max, long ride, the event itself) are never adjacent.

### What happens on skip

| Situation | Result |
|---|---|
| A later free, rideable day this week exists and moving there keeps heavy days apart | **Moved**, same kind and length |
| Heavy workout, but every free day would stack, or the week is in the taper | **Downgraded** to endurance at 80% length |
| No free day left this week | **Dropped** |

Skips never reschedule into the past, never touch the event, and never add load: planned minutes can only go down.

## Tests

`npm test` runs 67 vitest tests. Highlights: a sweep of 750 start/event/availability combinations asserting no stacked heavy days; taper edge cases (event tomorrow, event on a Monday, the eve of the event never hard, final week has no long ride); skip/refill for move, downgrade, drop, past dates, taper and chained skips; input immutability; `.zwo` well-formedness (checked with a tiny strict XML reader), duration totals matching the workout, escaping, and API round trips.

## Design decisions

- **Pure core, thin shell.** Planning has no I/O, clock or randomness (today is passed in), so it is deterministic and cheap to test exhaustively. The server and UI can change without touching it.
- **Rule-based, not optimization-based.** A few explainable rules beat an opaque solver for a coaching tool: every re-plan returns a human-readable reason that the UI shows.
- **Bounded exhaustive search for placement.** At most 7P5 arrangements per week, with early pruning on the hard rule. Simpler to reason about than a greedy heuristic and fast enough (about 20 ms for a 22-week plan).
- **Skips never add load.** Cramming missed work into other days is how athletes get hurt, so the planner prefers dropping to stacking.
- **One workout per day, id = date.** Keeps the model and the UI simple. Moves create a new record and leave a `skipped` one behind, so history stays visible.
- **Fractions of FTP everywhere.** `.zwo` stores relative power, so the same workout works at any FTP; watts are computed only for display.
- **Few dependencies.** Runtime: Express. Dev: TypeScript, Vite, Vitest, ESLint, tsx. The frontend is plain TS with a small DOM helper that uses `textContent`, so there is no HTML injection path. The XML test reader is about 30 lines instead of a library.
- **Single-user JSON store with atomic writes.** Enough for a demo; the `Store` interface is the seam for a real database.

## Limitations

- Regenerating the plan from settings rebuilds from today and clears skips and completions.
- TSS is an estimate from segment power; it ignores variability and real file data.
- No auth, single user. Not medical or coaching advice.

## Project layout

```
src/core     pure planning logic (dates, periodization, planner, replan, zwo)
src/server   Express app, file store, entry point
src/web      Vite frontend (plain TS)
tests        vitest suites (core, zwo, API)
scripts      screenshots.mjs (needs local Chrome + `npm i --no-save playwright-core`)
```

## License

MIT
