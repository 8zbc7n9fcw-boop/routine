// Progress: a week at a glance, past workouts, and backup.
import { START, STEP_GOAL, STEP_KEEP, CHECKLIST, WORKOUTS } from './data.js';
import * as L from './logic.js';
import { backupText, readBackup, countDays } from './store.js';

const num = (n) => n.toLocaleString('en-US');
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.500 4 4 8-9"/></svg>';
let showAll = false, sharing = false;

export function render(ctx) {
  const now = ctx.started ? ctx.today : START, mon = ctx.ui.week || L.mondayOf(now), w = L.weekSummary(ctx.state, mon, ctx.today);
  const sun = L.addDays(mon, 6), live = w.days.filter((d) => d.live).length;
  const steps = L.stepStreak(ctx.state, ctx.today), list = L.listStreak(ctx.state, ctx.today);
  const md = { month: 'short', day: 'numeric' };
  return `<div class="page"><h1>Progress</h1>
    <div class="weeknav"><button class="round" data-a="prev" data-k="prev" aria-label="Previous week" ${mon <= START ? 'disabled' : ''}>&lsaquo;</button>
      <p><strong>Week ${L.weekNumber(mon)}</strong><span>${L.formatDate(mon, md)} to ${L.formatDate(sun, md)}</span></p>
      <button class="round" data-a="next" data-k="next" aria-label="Next week" ${L.addDays(mon, 7) > now ? 'disabled' : ''}>&rsaquo;</button></div>
    <dl class="facts">
      <div><dt>Workouts</dt><dd>${w.workouts} of 4</dd></div>
      <div><dt>Full checklists</dt><dd>${w.fullLists} of ${live || 7}</dd></div>
      <div><dt>Days with 7,000+ steps</dt><dd>${w.stepDays} of ${live || 7}</dd></div>
      <div><dt>Average steps</dt><dd>${w.average === null ? 'None yet' : num(w.average)}</dd></div>
    </dl>
    ${chart(w)}
    ${grid(ctx, w)}
    <section><h2>Streaks</h2><dl class="facts">
      <div><dt>Steps, 7,000 or more</dt><dd>${steps.count} now, best ${steps.best}</dd></div>
      <div><dt>Full checklist</dt><dd>${list.count} now, best ${list.best}</dd></div></dl></section>
    ${past(ctx)}
    <section class="backup"><h2>Backup</h2>
      <p>Your history lives only on this phone. Deleting the app icon deletes it too, so save a copy now and then.</p>
      <p class="hint">${ctx.state.lastBackup ? `Last backup: ${L.formatDate(ctx.state.lastBackup)}.` : 'No backup yet.'}</p>
      <button class="btn wide" data-a="backup" data-k="backup">Back up now</button>
      <label class="btn quiet wide file">Restore from a backup<input type="file" data-i="restore" accept=".json,.txt,application/json,text/plain"></label></section></div>`;
}

const TOP = 14000, y = (n) => 120 - (Math.min(n, TOP) / TOP) * 104;
function chart(w) {
  const bars = w.days.map((d, i) => {
    const x = 20 + i * 44, n = d.steps, h = n ? 120 - y(n) : 0, name = L.formatDate(d.key, { weekday: 'short' });
    const bar = h > 0 ? `<path class="bar ${n >= STEP_GOAL ? 'goal' : n >= STEP_KEEP ? 'keep' : 'low'}" d="M${x} 120V${120 - h + Math.min(4, h)}q0-${Math.min(4, h)} 4-${Math.min(4, h)}h16q4 0 4 ${Math.min(4, h)}V120Z"/><text class="val" x="${x + 12}" y="${120 - h - 5}">${n >= 1000 ? `${(Math.floor(n / 100) / 10).toFixed(1)}k` : n}</text>` : '';
    return `<g ${d.live ? `data-a="day" data-day="${d.key}"` : ''}><rect class="hit" x="${x - 10}" y="0" width="44" height="140"/>${bar}<text class="day" x="${x + 12}" y="136">${name}</text></g>`;
  }).join('');
  const line = (n, t) => `<line class="ref" x1="10" x2="322" y1="${y(n)}" y2="${y(n)}"/><text class="reft" x="326" y="${y(n) + 4}">${t}</text>`;
  const words = w.days.filter((d) => d.steps !== null).map((d) => `${L.formatDate(d.key, { weekday: 'long' })} ${num(d.steps)}`).join(', ');
  return `<section><h2>Steps</h2><svg class="chart" viewBox="0 0 350 142" role="img" aria-label="Steps by day. ${words || 'None entered yet.'}">${line(STEP_KEEP, '7k')}${line(STEP_GOAL, '10k')}${bars}</svg></section>`;
}
function grid(ctx, w) {
  const heads = w.days.map((d) => `<th scope="col"><button ${d.live ? `data-a="day" data-day="${d.key}"` : 'disabled'} aria-label="Open ${L.formatDate(d.key)}">${L.formatDate(d.key, { weekday: 'narrow' })}</button></th>`).join('');
  const rows = CHECKLIST.map((c) => `<tr><th scope="row">${{ walk: 'Morning walk', breakfast: 'Breakfast' }[c.id] || c.train[0]}</th>${w.days.map((d) => {
    if (!L.itemsFor(d.key).some((i) => i.id === c.id)) return '<td><span class="sr">Not planned</span></td>';
    const on = d.live && L.itemDone(ctx.state, d.key, c.id);
    return `<td><i class="${on ? 'on' : d.live ? 'off' : 'later'}">${on ? TICK : ''}</i><span class="sr">${on ? 'Done' : d.live ? 'Not done' : 'Not yet'}</span></td>`;
  }).join('')}</tr>`).join('');
  return `<section><h2>Checklist</h2><table class="grid"><thead><tr><td></td>${heads}</tr></thead><tbody>${rows}</tbody></table><p class="hint">Tap a day to open or correct it.</p></section>`;
}
function past(ctx) {
  const all = [...ctx.state.workouts].sort((a, b) => (a.date < b.date ? 1 : -1)), some = showAll ? all : all.slice(0, 6);
  return `<section><h2>Past workouts</h2>${all.length ? `<ul class="past">${some.map((w) => `<li><button data-a="workout" data-day="${w.date}"><strong>Workout ${w.letter}, ${WORKOUTS[w.letter].focus.toLowerCase()}</strong><span>${L.formatDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span></button></li>`).join('')}</ul>
    ${all.length > some.length ? `<button class="link" data-a="all">Show all ${all.length}</button>` : ''}` : '<p class="hint">Workouts you finish will show up here.</p>'}</section>`;
}

export function click(ctx, a, el) {
  const mon = ctx.ui.week || L.mondayOf(ctx.started ? ctx.today : START);
  if (a === 'prev') ctx.ui.week = L.addDays(mon, -7);
  if (a === 'next') ctx.ui.week = L.addDays(mon, 7);
  if (a === 'all') showAll = true;
  if (a === 'day') return ctx.go('today', { date: el.dataset.day === ctx.today ? null : el.dataset.day });
  if (a === 'workout') return ctx.go('workout', { workoutDate: el.dataset.day });
  if (a === 'backup') return backUp(ctx);
  ctx.render();
}

/* ---------- backup ---------- */
export const backupDue = (ctx) => {
  const first = Object.keys(ctx.state.days).sort()[0], from = ctx.state.lastBackup || first;
  return !!from && L.daysBetween(from, ctx.today) >= 14;
};
export async function backUp(ctx) {
  if (sharing) return;
  sharing = true;
  try { await makeBackup(ctx); } finally { sharing = false; }
}
async function makeBackup(ctx) {
  const name = `daily-routine-backup-${ctx.today}`, text = backupText({ ...ctx.state, lastBackup: ctx.today }, new Date().toISOString());
  const files = [['json', 'application/json'], ['txt', 'text/plain']].map(([ext, type]) => new File([text], `${name}.${ext}`, { type }));
  const share = navigator.canShare && files.find((f) => navigator.canShare({ files: [f] }));
  if (share) {
    try { await navigator.share({ files: [share] }); } catch (e) {
      if (e.name === 'AbortError') return ctx.toast('Backup cancelled. Nothing was saved.');
      download(files[0]);
    }
  } else download(files[0]);
  ctx.state.lastBackup = ctx.today; ctx.commit(); ctx.render();
  ctx.toast('Backup made. Keep the file somewhere safe, such as iCloud Drive.');
}
function download(file) {
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}
export async function change(ctx, kind, el) {
  const file = el.files?.[0]; el.value = '';
  if (kind !== 'restore' || !file) return;
  const r = readBackup(await file.text());
  if (r.error) return ctx.toast(r.error);
  const say = (s) => `${countDays(s)} ${countDays(s) === 1 ? 'day' : 'days'} and ${s.workouts.length} ${s.workouts.length === 1 ? 'workout' : 'workouts'}`;
  const ok = await ctx.ask({ title: 'Replace what is on this phone?', body: `The backup${L.isDateKey(r.exported) ? ` from ${L.formatDate(r.exported)}` : ''} has ${say(r.state)}. This phone has ${say(ctx.state)}, which will be replaced.`, yes: 'Restore backup', no: 'Keep this phone as it is' });
  if (!ok) return;
  const before = ctx.state;
  ctx.state = r.state;
  if (!ctx.commit()) { ctx.state = before; return; }
  ctx.ui.week = null; ctx.render(); ctx.toast('Backup restored.');
}
