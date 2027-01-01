// The rules. Pure functions: no screen, no saving, no clock.
import { START, STEP_KEEP, CYCLE, CHECKLIST, WORKOUTS, EXERCISES, BONUS } from './data.js';

/* ---------- dates: always 'YYYY-MM-DD' in the phone's own time zone ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (d) => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Arithmetic is done in UTC so clock changes cannot skip or repeat a day.
const toUTC = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const isDateKey = (key) => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && !Number.isNaN(toUTC(key)) && fromUTC(toUTC(key)) === key;
export const addDays = (key, n) => fromUTC(toUTC(key) + n * 864e5);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export const weekday = (key) => (new Date(toUTC(key)).getUTCDay() + 6) % 7; // 0 = Monday
export const mondayOf = (key) => addDays(key, -weekday(key));
export const weekNumber = (key) => Math.floor(daysBetween(START, key) / 7) + 1;
export const formatDate = (key, opts = { weekday: 'long', month: 'long', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(new Date(toUTC(key)));

/* ---------- what a day asks for ---------- */
export const isTraining = (key) => [0, 1, 3, 4].includes(weekday(key));
export const itemsFor = (key) => {
  const kind = isTraining(key) ? 'train' : 'rest';
  return CHECKLIST.filter((i) => i[kind]).map((i) => ({ id: i.id, name: i[kind][0], amount: i[kind][1] }));
};
export const bonusFor = (key) => {
  const i = daysBetween(START, key);
  return BONUS[((i % BONUS.length) + BONUS.length) % BONUS.length];
};

/* ---------- what happened on a day ---------- */
const EMPTY = Object.freeze({ checks: Object.freeze({}), steps: null, bonus: false });
export const getDay = (state, key) => state.days[key] || EMPTY;
export const workoutOn = (state, key) => state.workouts.find((w) => w.date === key) || null;
export const itemDone = (state, key, id) => (id === 'workout' ? !!workoutOn(state, key) : !!getDay(state, key).checks[id]);
export const doneCount = (state, key) => itemsFor(key).filter((i) => itemDone(state, key, i.id)).length;
export const checklistDone = (state, key) => itemsFor(key).every((i) => itemDone(state, key, i.id));
export const stepsKept = (state, key) => (getDay(state, key).steps ?? 0) >= STEP_KEEP;

/* ---------- streaks ---------- */
// met(day): the day counts. open(day): the day is unmet but may only be unfinished.
// Today never breaks a streak. Yesterday gets until the end of today if it is still open.
export function streak(today, met, open) {
  if (today < START) return { count: 0, best: 0, held: false };
  let best = 0, run = 0;
  const runs = {};
  for (let d = START; d <= today; d = addDays(d, 1)) {
    run = met(d) ? run + 1 : 0;
    runs[d] = run;
    if (run > best) best = run;
  }
  const y = addDays(today, -1), before = addDays(today, -2);
  if (y >= START && !met(y) && open(y) && runs[before] > 0) return { count: runs[before], best, held: true };
  return { count: runs[today] || runs[y] || 0, best, held: false };
}
export const stepStreak = (state, today) =>
  streak(today, (d) => stepsKept(state, d), (d) => getDay(state, d).steps === null);
export const listStreak = (state, today) => {
  const trained = new Set(state.workouts.map((w) => w.date));
  const met = (d) => itemsFor(d).every((i) => (i.id === 'workout' ? trained.has(d) : getDay(state, d).checks[i.id]));
  return streak(today, met, () => true);
};

/* ---------- steps typing ---------- */
// Accepts "8500", "8,500", "8 500". Returns null for nothing usable.
export function parseSteps(text) {
  // Commas and spaces never matter. A dot only counts as a separator in front of exactly three digits.
  const t = String(text).trim().replace(/[,\s\u00a0\u202f']/g, '').replace(/\.(?=\d{3}(?!\d))/g, '');
  const m = /^\d+/.exec(t);
  return m ? Math.min(Number(m[0]), 200000) : null;
}

/* ---------- workouts ---------- */
export const modeFor = (key) => {
  const w = weekNumber(key);
  if (w <= 2) return 'intro';
  return w % 8 === 0 ? 'easy' : 'normal';
};
export const setsFor = (sets, mode) => (mode === 'intro' ? Math.min(2, sets) : mode === 'easy' ? Math.ceil(sets / 2) : sets);

// `workouts` is in the order they were finished, so the last one decides what is next.
export const nextLetter = (workouts) => {
  const last = workouts[workouts.length - 1];
  return last ? CYCLE[(CYCLE.indexOf(last.letter) + 1) % CYCLE.length] : CYCLE[0];
};

// Entries of one exercise, newest first, up to a date.
function history(workouts, ex, date, skipId) {
  return workouts
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => w.date <= date && w.id !== skipId)
    .sort((a, b) => (a.w.date < b.w.date ? 1 : a.w.date > b.w.date ? -1 : b.i - a.i))
    .flatMap(({ w }) => w.entries.filter((e) => e.ex === ex).map((e) => ({ ...e, date: w.date, mode: w.mode })));
}
const logged = (e) => e.sets.some((n) => n !== null);
// Last time's numbers. An easy week is skipped when there is a full session to beat.
export function lastTime(workouts, ex, date, skipId) {
  const h = history(workouts, ex, date, skipId).filter(logged);
  return h.find((e) => e.mode !== 'easy') || h[0] || null;
}
const lastNote = (workouts, ex, date, skipId) => (history(workouts, ex, date, skipId)[0] || {}).note || '';

export const isTopped = (sets, high) => sets.length > 0 && sets.every((n) => n !== null && n >= high);

export function makeEntry(workouts, item, ex, mode, date, skipId) {
  const last = lastTime(workouts, ex, date, skipId);
  const planned = setsFor(item.sets, mode), latest = last?.sets.findLast((n) => n !== null);
  return {
    ex, low: item.low, high: item.high, note: lastNote(workouts, ex, date, skipId),
    sets: Array.from({ length: planned }, (_, i) => ({ v: last?.sets[i] ?? latest ?? item.low, done: false })),
  };
}
export function makeDraft(state, date, id) {
  const letter = nextLetter(state.workouts), mode = modeFor(date);
  const entries = WORKOUTS[letter].items.map((item) => {
    // Pull-ups or negatives: start with whichever was used last.
    const used = item.options
      .map((ex) => ({ ex, last: lastTime(state.workouts, ex, date) }))
      .filter((o) => o.last).sort((a, b) => (a.last.date < b.last.date ? 1 : -1))[0];
    return makeEntry(state.workouts, item, used ? used.ex : item.options[0], mode, date);
  });
  return { id, date, letter, mode, entries };
}
export const draftTouched = (draft) => !!draft && draft.entries.some((e) => e.sets.some((s) => s.done));
export const finishDraft = (draft) => ({
  id: draft.id, date: draft.date, letter: draft.letter, mode: draft.mode,
  entries: draft.entries.map((e) => {
    const sets = e.sets.map((s) => (s.done ? s.v : null));
    return { ex: e.ex, low: e.low, high: e.high, note: e.note, sets, topped: draft.mode !== 'easy' && isTopped(sets, e.high) };
  }),
});
export const editDraft = (w) => ({
  id: w.id, date: w.date, letter: w.letter, mode: w.mode, editing: true,
  entries: w.entries.map((e) => ({ ex: e.ex, low: e.low, high: e.high, note: e.note, sets: e.sets.map((n) => ({ v: n ?? e.low, done: n !== null })) })),
});
// Adds a finished workout, or replaces the one being edited without changing the order.
export const putWorkout = (workouts, w) =>
  (workouts.some((o) => o.id === w.id) ? workouts.map((o) => (o.id === w.id ? w : o)) : [...workouts, w]);
// Sets that beat the same set last time.
export const beatenSets = (workouts, w) => w.entries.reduce((n, e) => {
  const last = lastTime(workouts, e.ex, w.date, w.id);
  return n + (last ? e.sets.filter((v, i) => v !== null && last.sets[i] != null && v > last.sets[i]).length : 0);
}, 0);

/* ---------- words ---------- */
export const unitWord = (ex) => (EXERCISES[ex].unit === 'sec' ? 'seconds' : 'reps');
export const targetText = (e) => {
  const d = EXERCISES[e.ex], n = e.sets.length;
  return `${n} ${n === 1 ? 'set' : 'sets'} of ${e.low} to ${e.high} ${unitWord(e.ex)}${d.side ? ` each ${d.side}` : ''}`;
};

/* ---------- a week at a glance ---------- */
export function weekSummary(state, monday, today) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(monday, i);
    return { key, steps: getDay(state, key).steps, done: doneCount(state, key), total: itemsFor(key).length, full: checklistDone(state, key), live: key >= START && key <= today };
  });
  const live = days.filter((d) => d.live), counted = live.filter((d) => d.steps !== null);
  return {
    days,
    workouts: state.workouts.filter((w) => w.date >= monday && w.date <= addDays(monday, 6)).length,
    fullLists: live.filter((d) => d.full).length,
    stepDays: live.filter((d) => stepsKept(state, d.key)).length,
    average: counted.length ? Math.round(counted.reduce((a, d) => a + d.steps, 0) / counted.length) : null,
  };
}
