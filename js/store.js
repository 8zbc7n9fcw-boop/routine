// Saving on the phone, and turning backups into files and back.
import { CHECKLIST, EXERCISES, WORKOUTS } from './data.js';
import { isDateKey, dateKey } from './logic.js';

export const KEY = 'daily-routine:data';
export const PREV = 'daily-routine:previous';
export const DAMAGED = 'daily-routine:damaged';
const APP = 'daily-routine';
const VERSION = 1;

export const emptyState = () => ({ version: VERSION, days: {}, workouts: [], draft: null, lastBackup: null });

/* ---------- checking anything that comes from outside ---------- */
const int = (n, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : null);
const text = (s) => (typeof s === 'string' ? s.slice(0, 200) : '');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

function cleanEntry(e, cleanSet) {
  if (!isObj(e) || typeof e.ex !== 'string' || !has(EXERCISES, e.ex) || !Array.isArray(e.sets)) return null;
  const low = int(e.low, 999), high = int(e.high, 999);
  if (low === null || high === null) return null;
  return { ex: e.ex, low, high, note: text(e.note), sets: e.sets.slice(0, 10).map(cleanSet) };
}
function cleanWorkout(w, cleanSet) {
  if (!isObj(w) || !isDateKey(w.date) || typeof w.letter !== 'string' || !has(WORKOUTS, w.letter) || !Array.isArray(w.entries)) return null;
  const entries = w.entries.map((e) => {
    const c = cleanEntry(e, cleanSet);
    return c && (typeof e.topped === 'boolean' ? { ...c, topped: e.topped } : c);
  }).filter(Boolean);
  return { id: text(w.id) || `${w.date}-${w.letter}`, date: w.date, letter: w.letter, mode: ['intro', 'easy'].includes(w.mode) ? w.mode : 'normal', entries };
}
// Returns a safe copy, or null if this is not our data at all.
export function clean(raw) {
  if (!isObj(raw) || !isObj(raw.days) || !Array.isArray(raw.workouts)) return null;
  const out = emptyState();
  for (const key of Object.keys(raw.days)) {
    const d = raw.days[key];
    if (!isDateKey(key) || !isObj(d)) continue;
    const checks = {};
    for (const { id } of CHECKLIST) if (isObj(d.checks) && d.checks[id] === true) checks[id] = true;
    out.days[key] = { checks, steps: int(d.steps, 200000), bonus: d.bonus === true };
  }
  const dates = new Set(), ids = new Set();
  for (const w of raw.workouts) {
    const c = cleanWorkout(w, (n) => int(n, 999));
    if (!c || dates.has(c.date) || ids.has(c.id)) continue;
    dates.add(c.date); ids.add(c.id);
    out.workouts.push(c);
  }
  const draft = raw.draft && cleanWorkout(raw.draft, (s) => ({ v: int(s?.v, 999) ?? 0, done: s?.done === true }));
  if (draft && draft.entries.length === WORKOUTS[draft.letter].items.length) {
    out.draft = draft;
    for (const flag of ['editing', 'typed']) if (raw.draft[flag] === true) out.draft[flag] = true;
  }
  out.lastBackup = isDateKey(raw.lastBackup) ? raw.lastBackup : null;
  return out;
}

/* ---------- saving ---------- */
const read = (storage, key) => {
  try { return clean(JSON.parse(storage.getItem(key))); } catch { return null; }
};
// { state, problem }: problem is null, 'recovered' or 'damaged'.
export function load(storage) {
  let raw = null;
  try { raw = storage.getItem(KEY); } catch { return { state: emptyState(), problem: 'damaged' }; }
  const prev = () => read(storage, PREV);
  if (raw === null) { const p = prev(); return p ? { state: p, problem: 'recovered' } : { state: emptyState(), problem: null }; }
  const state = read(storage, KEY);
  if (state) { try { storage.setItem(PREV, raw); } catch { /* the main copy matters more */ } return { state, problem: null }; }
  try { storage.setItem(DAMAGED, raw); } catch { /* nothing more to do */ }
  const p = prev();
  return p ? { state: p, problem: 'recovered' } : { state: emptyState(), problem: 'damaged' };
}
export function save(storage, state) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

/* ---------- backup files ---------- */
export const backupText = (state, now) => JSON.stringify({ app: APP, version: VERSION, exported: now, data: state }, null, 1);
export function readBackup(fileText) {
  let raw;
  try { raw = JSON.parse(fileText.replace(/^\uFEFF/, '')); } catch { return { error: 'That file is not a backup from this app. Choose the file named daily-routine-backup.' }; }
  if (!isObj(raw) || raw.app !== APP) return { error: 'That file is not a backup from this app. Choose the file named daily-routine-backup.' };
  if (!(raw.version <= VERSION)) return { error: 'That backup was made by a newer version of this app. Close the app, open it again while online, then try once more.' };
  const state = clean(raw.data);
  if (!state) return { error: 'That backup is damaged, so nothing was changed. Try an older backup file.' };
  return { state, exported: dateKey(new Date(raw.exported)) }; // the phone's own date, like the file name
}
export const countDays = (state) => Object.values(state.days).filter((d) => d.steps !== null || d.bonus || Object.keys(d.checks).length).length;
