import type { AthleteProfile, PlanWeek, ReplanChange, Workout } from '../core/index.js';
import { addDays } from '../core/dates.js';
import { getState, markDone, saveSettings, skip, zwoUrl, type StateView } from './api.js';
import { powerChart, zoneColor } from './chart.js';
import { h } from './dom.js';
import { dayOfMonth, duration, KIND_CLASS, longDate, PHASE_LABEL, shortDate } from './format.js';

const WEEKS_PER_PAGE = 4;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

let state: StateView;
let selectedId: string | undefined;
let page = 0;
let changes: ReplanChange[] = [];
let message = '';

const root = document.getElementById('app') as HTMLElement;

function render(): void {
  root.replaceChildren(
    header(),
    h('main', { class: 'layout' },
      h('section', { class: 'left' }, phaseStrip(), calendar()),
      h('aside', { class: 'right' }, detailCard(), changesCard(), settingsCard()),
    ),
  );
}

async function act<T extends StateView>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    const next = await fn();
    state = next;
    message = '';
    return next;
  } catch (e) {
    message = e instanceof Error ? e.message : 'Something went wrong';
    return undefined;
  } finally {
    render();
  }
}

function header(): HTMLElement {
  const days = Math.round((Date.parse(state.eventDate) - Date.parse(state.today)) / 86_400_000);
  return h('header', { class: 'top' },
    h('div', {}, h('h1', {}, 'Adaptive Training Planner'), h('p', { class: 'sub' }, 'Weekly plan that re-plans when you skip.')),
    h('div', { class: 'event' },
      h('strong', {}, state.eventName),
      h('span', {}, `${shortDate(state.eventDate)} · ${days} days to go`)),
  );
}

function phaseStrip(): HTMLElement {
  const weeks = state.plan.weeks;
  const bar = h('div', { class: 'strip', role: 'list' });
  weeks.forEach((w, i) => {
    const active = Math.floor(i / WEEKS_PER_PAGE) === page;
    bar.append(h('button', {
      class: `strip-week ph-${w.phase}${active ? ' active' : ''}`, role: 'listitem',
      title: `Week ${i + 1}: ${PHASE_LABEL[w.phase]}${w.isRecovery ? ' (recovery)' : ''}`,
      'aria-label': `Week ${i + 1}, ${PHASE_LABEL[w.phase]}`,
      onclick: () => { page = Math.floor(i / WEEKS_PER_PAGE); render(); },
    }));
  });
  const legend = h('ul', { class: 'legend' },
    ...(['base', 'build', 'peak', 'taper'] as const).map((p) => h('li', {}, h('i', { class: `swatch ph-${p}` }), PHASE_LABEL[p])));
  return h('div', { class: 'card' }, h('h2', {}, 'Periodization'), bar, legend);
}

function calendar(): HTMLElement {
  const { plan, today } = state;
  const pages = Math.ceil(plan.weeks.length / WEEKS_PER_PAGE);
  const weeks = plan.weeks.slice(page * WEEKS_PER_PAGE, (page + 1) * WEEKS_PER_PAGE);
  const grid = h('div', { class: 'cal' },
    h('div', { class: 'cal-head' }, h('span', {}), ...DAY_NAMES.map((d) => h('span', {}, d))));
  for (const week of weeks) grid.append(weekRow(week, today));
  const nav = h('div', { class: 'pager' },
    h('button', { class: 'btn', disabled: page === 0, onclick: () => { page--; render(); } }, '‹ Earlier'),
    h('span', {}, `Weeks ${page * WEEKS_PER_PAGE + 1}–${page * WEEKS_PER_PAGE + weeks.length} of ${plan.weeks.length}`),
    h('button', { class: 'btn', disabled: page >= pages - 1, onclick: () => { page++; render(); } }, 'Later ›'),
  );
  return h('div', { class: 'card' }, h('h2', {}, 'Calendar'), grid, nav);
}

function weekRow(week: PlanWeek, today: string): HTMLElement {
  const inWeek = state.plan.workouts.filter((w) => w.date >= week.start && w.date < addDays(week.start, 7));
  const planned = inWeek.filter((w) => w.status !== 'skipped' && w.kind !== 'event').reduce((s, w) => s + w.durationMin, 0);
  const row = h('div', { class: 'cal-row' },
    h('div', { class: `week-label ph-${week.phase}` },
      h('b', {}, `Wk ${week.index + 1}`),
      h('span', {}, PHASE_LABEL[week.phase] + (week.isRecovery ? ' · rest' : '')),
      h('span', {}, duration(planned))));
  for (let i = 0; i < 7; i++) {
    const date = addDays(week.start, i);
    const w = inWeek.find((x) => x.date === date);
    const cell = h('div', { class: `day${date === today ? ' today' : ''}${date < today ? ' past' : ''}` },
      h('span', { class: 'dom' }, dayOfMonth(date)));
    if (w) cell.append(chip(w));
    row.append(cell);
  }
  return row;
}

function chip(w: Workout): HTMLElement {
  return h('button', {
    class: `chip ${KIND_CLASS(w.kind)} st-${w.status}${w.id === selectedId ? ' selected' : ''}`,
    onclick: () => { selectedId = w.id; render(); },
    'aria-label': `${w.title} on ${longDate(w.date)}, ${w.status}`,
  },
    h('span', { class: 'chip-title' }, w.title),
    h('span', { class: 'chip-meta' },
      w.kind === 'event' ? 'Race day' : duration(w.durationMin),
      w.status !== 'planned' ? ` · ${w.status}` : '',
      w.movedFrom ? ' · moved' : ''));
}

function detailCard(): HTMLElement {
  const w = state.plan.workouts.find((x) => x.id === selectedId);
  if (!w) return h('div', { class: 'card' }, h('h2', {}, 'Workout'), h('p', { class: 'muted' }, 'Select a workout in the calendar.'));
  const ftp = state.profile.ftp;
  const card = h('div', { class: 'card' }, h('h2', {}, 'Workout'), h('h3', {}, w.title), h('p', { class: 'muted' }, longDate(w.date)));
  if (w.kind === 'event') {
    card.append(h('p', {}, 'Event day. Rest up and fuel well.'));
    return card;
  }
  card.append(
    h('p', { class: 'facts' }, `${duration(w.durationMin)} · ~${w.tss} TSS · ${PHASE_LABEL[w.phase]} · ${w.status}`),
    powerChart(w.segments, ftp),
    steps(w, ftp),
  );
  if (w.downgradedFrom) card.append(h('p', { class: 'note' }, `Downgraded from ${w.downgradedFrom}.`));
  if (w.movedFrom) card.append(h('p', { class: 'note' }, `Moved from ${shortDate(w.movedFrom)}.`));
  const planned = w.status === 'planned';
  card.append(h('div', { class: 'actions' },
    h('button', { class: 'btn danger', disabled: !planned, onclick: () => void doSkip(w.id) }, 'Skip & re-plan'),
    h('button', { class: 'btn', disabled: !planned, onclick: () => void act(() => markDone(w.id)) }, 'Mark done'),
    h('a', { class: 'btn primary', href: zwoUrl(w.id), download: '' }, 'Export .zwo')));
  return card;
}

function steps(w: Workout, ftp: number): HTMLElement {
  const watts = (p: number) => `${Math.round(p * ftp)} W`;
  const list = h('ol', { class: 'steps' });
  for (const s of w.segments) {
    let text: string;
    if (s.type === 'intervals') text = `${s.repeat} × ${duration(s.onSec / 60)} at ${watts(s.onPower)}, ${duration(s.offSec / 60)} easy at ${watts(s.offPower)}`;
    else if (s.type === 'steady') text = `${duration(Math.round(s.durationSec / 60))} steady at ${watts(s.power)}`;
    else text = `${duration(Math.round(s.durationSec / 60))} ${s.type === 'warmup' ? 'warm-up' : 'cool-down'} ${watts(s.from)} → ${watts(s.to)}`;
    const p = s.type === 'intervals' ? s.onPower : s.type === 'steady' ? s.power : (s.from + s.to) / 2;
    list.append(h('li', {}, h('i', { class: 'dot', style: `background:${zoneColor(p)}` }), text));
  }
  return list;
}

async function doSkip(id: string): Promise<void> {
  const next = await act(() => skip(id));
  if (next) {
    changes = next.changes;
    const target = changes.flatMap((c) => (c.type === 'dropped' ? [] : [c.to]))[0];
    if (target) selectedId = `w-${target}`;
    render();
  }
}

function changesCard(): HTMLElement {
  if (message) return h('div', { class: 'card error', role: 'alert' }, message);
  if (changes.length === 0) return h('div', { class: 'card muted-card' }, h('h2', {}, 'Re-plan log'), h('p', { class: 'muted' }, 'Skip a workout and the rest of its week is refilled here.'));
  return h('div', { class: 'card' }, h('h2', {}, 'Re-plan log'),
    ...changes.map((c) => {
      const head = c.type === 'moved' ? `Moved ${shortDate(c.from)} → ${shortDate(c.to)}`
        : c.type === 'downgraded' ? `Downgraded to ${c.newKind}, ${shortDate(c.from)} → ${shortDate(c.to)}`
        : `Dropped ${c.kind} from ${shortDate(c.from)}`;
      return h('div', { class: 'change' }, h('b', {}, head), h('p', { class: 'muted' }, c.reason));
    }));
}

function settingsCard(): HTMLElement {
  const p = state.profile;
  const num = (name: string, value: number, attrs: Record<string, string | number> = {}) =>
    h('input', { name, type: 'number', value, required: true, ...attrs });
  const dayBoxes = DAY_NAMES.map((d, i) => h('label', { class: 'daybox' },
    h('input', { type: 'checkbox', name: 'day', value: i, checked: p.availableDays.includes(i) }), d));
  const longSel = h('select', { name: 'longRideDay' },
    ...DAY_NAMES.map((d, i) => h('option', { value: i, selected: i === p.longRideDay }, d)));
  const form = h('form', { class: 'form' },
    h('label', {}, 'Event name', h('input', { name: 'eventName', value: state.eventName, maxlength: 60 })),
    h('label', {}, 'Event date', h('input', { name: 'eventDate', type: 'date', value: state.eventDate, required: true })),
    h('div', { class: 'two' },
      h('label', {}, 'FTP (W)', num('ftp', p.ftp, { min: 80, max: 600 })),
      h('label', {}, 'Hours / week', num('weeklyHours', p.weeklyHours, { min: 2, max: 30, step: 0.5 }))),
    h('fieldset', {}, h('legend', {}, 'Days you can ride'), h('div', { class: 'days' }, ...dayBoxes)),
    h('label', {}, 'Long ride day', longSel),
    h('button', { class: 'btn primary', type: 'submit' }, 'Regenerate plan'),
    h('p', { class: 'muted small' }, 'Regenerating rebuilds the plan from today and clears skips.'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const profile: AthleteProfile = {
      ftp: Number(fd.get('ftp')),
      weeklyHours: Number(fd.get('weeklyHours')),
      availableDays: fd.getAll('day').map(Number),
      longRideDay: Number(fd.get('longRideDay')),
    };
    void act(() => saveSettings({ profile, eventDate: String(fd.get('eventDate')), eventName: String(fd.get('eventName')) })).then((next) => {
      if (next) { page = 0; selectedId = undefined; changes = []; render(); }
    });
  });
  return h('div', { class: 'card' }, h('h2', {}, 'Athlete & event'), form);
}

getState().then((s) => {
  state = s;
  // Open on the first upcoming workout so the detail panel is never empty.
  selectedId = s.plan.workouts.find((w) => w.date >= s.today && w.kind !== 'event')?.id;
  render();
}).catch((e: unknown) => {
  root.textContent = `Could not load plan: ${e instanceof Error ? e.message : String(e)}`;
});
