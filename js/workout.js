// Workout: today's session, the rest timer and finished sessions.
import { START, REST_SECONDS, WORKOUTS, EXERCISES } from './data.js';
import * as L from './logic.js';
import { esc } from './main.js';
import { beep, keepAwake, clock } from './timer.js';

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.500 4 4 8-9"/></svg>';
const AWAKE = 5 * 60e3; // screen stays on this long after the last set
let open = null;     // which exercise is unfolded; null = the first unfinished one
let cues = false;    // "how to" shown
let onRestDay = false;
let plan = null;     // today's session before anything was logged

const short = (key) => L.formatDate(key, { weekday: 'short', month: 'short', day: 'numeric' });
const target = (ctx) => ctx.ui.workoutDate || (ctx.started ? ctx.today : START);
// Worth keeping: a set was ticked, something was typed, or it is a finished workout being changed.
const started = (d) => L.draftTouched(d) || !!d?.typed || !!d?.editing;

// The session on screen: the saved one, or a fresh plan for the day.
function session(ctx) {
  const date = target(ctx), d = ctx.state.draft;
  if (d && (started(d) || d.date === date)) return d;
  if (d) { ctx.state.draft = null; ctx.commit(); }
  const stamp = `${date}|${ctx.state.workouts.map((w) => w.id).join()}`;
  if (!plan || plan.stamp !== stamp) { plan = { stamp, draft: L.makeDraft(ctx.state, date, `${date}-${Date.now()}`) }; open = null; }
  return plan.draft;
}
function change(ctx, fn) {
  const d = session(ctx);
  fn(d);
  ctx.state.draft = d; plan = null;
  ctx.commit();
}
const isDone = (e) => e.sets.every((s) => s.done);
const firstOpen = (d, from = 0) => {
  const order = d.entries.map((_, i) => (i + from) % d.entries.length);
  return order.find((i) => !isDone(d.entries[i])) ?? -1;
};

/* ---------- screens ---------- */
export function render(ctx) {
  const date = target(ctx), w = L.workoutOn(ctx.state, date), d = ctx.state.draft;
  const back = ctx.ui.workoutDate ? '<button class="link" data-a="now">Back to today</button>' : '';
  if (ctx.started && w && !(started(d) && (d.id === w.id || !ctx.ui.workoutDate))) return back + summary(ctx, w);
  if (ctx.started && !started(d) && !L.isTraining(date) && !onRestDay) return back + rest(ctx, date);
  return back + live(ctx, session(ctx));
}

function rest(ctx, date) {
  const letter = L.nextLetter(ctx.state.workouts);
  let next = L.addDays(date, 1); while (!L.isTraining(next)) next = L.addDays(next, 1);
  return `<div class="page"><h1>Rest day</h1><p class="lead">Recovery is part of the plan. Workout ${letter} is next, on ${L.formatDate(next, { weekday: 'long' })}.</p>
    ${outline(letter, L.modeFor(next))}
    <button class="btn quiet wide" data-a="restday">Do workout ${letter} today instead</button></div>`;
}
const outline = (letter, mode) => `<section class="outline"><h2>Workout ${letter}, ${WORKOUTS[letter].focus.toLowerCase()}</h2><ul>${WORKOUTS[letter].items.map((i) =>
  `<li><strong>${i.options.map((e, k) => (k ? EXERCISES[e].name.toLowerCase() : EXERCISES[e].name)).join(' or ')}</strong><span>${L.targetText({ ex: i.options[0], low: i.low, high: i.high, sets: Array(L.setsFor(i.sets, mode)) })}</span></li>`).join('')}</ul></section>`;

function live(ctx, d) {
  const off = !ctx.started, modeText = { intro: 'First two weeks: 2 sets of everything.', easy: 'Easy week: half the sets. Keep it comfortable.', normal: '' }[d.mode];
  const all = d.entries.flatMap((e) => e.sets), done = all.filter((s) => s.done).length;
  if (open === null || open >= d.entries.length) open = firstOpen(d);
  const late = !off && (d.date !== ctx.today || d.date !== target(ctx));
  const other = d.date !== target(ctx) ? target(ctx) : ctx.today, canMove = late && !d.editing && other !== d.date && !L.workoutOn(ctx.state, other);
  return `<div class="page">
    <h1>Workout ${d.letter}</h1><p class="lead">${WORKOUTS[d.letter].focus}. ${modeText}</p>
    ${ctx.state.workouts.length ? '' : '<p class="hint">Set your number, then tap the circle. That logs the set and starts your 90 second rest. To hear the beep, turn off Silent mode.</p>'}
    ${off ? '<div class="notice"><p>This is a preview. Logging starts on Monday, January 4.</p><button class="btn small" data-a="tryrest">Try the rest timer</button></div>' : ''}
    ${late ? `<div class="notice"><p>${d.editing ? 'You are changing the workout from' : 'This will be saved to'} ${d.date === ctx.today ? 'today' : L.formatDate(d.date)}.</p>${canMove ? `<button class="btn small" data-a="move" data-day="${other}">Save to ${other === ctx.today ? 'today' : L.formatDate(other, { weekday: 'long' })} instead</button>` : ''}</div>` : ''}
    <div class="exercises">${d.entries.map((e, i) => exercise(ctx, d, e, i, off)).join('')}</div>
    ${off ? '' : `<button class="btn wide" data-a="finish" data-k="finish">${d.editing ? 'Save changes' : 'Finish workout'}</button>
    <p class="hint" id="logged">${done} of ${all.length} sets logged</p>
    ${started(d) ? `<button class="link danger" data-a="discard">${d.editing ? 'Cancel changes' : 'Discard this workout'}</button>` : ''}`}
  </div>`;
}

function exercise(ctx, d, e, i, off) {
  const ex = EXERCISES[e.ex], n = e.sets.filter((s) => s.done).length, isOpen = open === i, full = isDone(e);
  const last = L.lastTime(ctx.state.workouts, e.ex, d.date, d.id), item = WORKOUTS[d.letter].items[i];
  const head = `<button class="ex-head" data-a="open" data-n="${i}" data-k="ex-${i}" aria-expanded="${isOpen}">
    <span class="what"><strong>${isOpen || n ? ex.name : item.options.map((o, k) => (k ? EXERCISES[o].name.toLowerCase() : EXERCISES[o].name)).join(' or ')}</strong><span>${L.targetText(e)}</span></span><span class="count${full ? ' full' : ''}">${full ? TICK : ''}${n}/${e.sets.length}</span></button>`;
  if (!isOpen) return `<section class="ex">${head}</section>`;
  const sec = ex.unit === 'sec', step = sec ? 5 : 1;
  const choice = item.options.length > 1 ? `<div class="choice" role="group" aria-label="Which one">${item.options.map((o) =>
    `<button data-a="variant" data-n="${i}" data-ex="${o}" data-k="v-${i}-${o}" aria-pressed="${o === e.ex}" ${off ? 'disabled' : ''}>${EXERCISES[o].name}</button>`).join('')}</div>` : '';
  const sets = e.sets.map((s, j) => {
    const was = last?.sets[j], up = s.done && was != null && s.v > was;
    return `<li class="${s.done ? 'done' : ''}"><span class="set-name"><strong>Set ${j + 1}</strong><span>${up ? `${s.v - was} more` : was != null ? `Last ${was}` : ''}</span></span>
      <button class="round" data-a="less" data-n="${i}" data-s="${j}" data-by="${step}" data-k="l-${i}-${j}" aria-label="${ex.name}, set ${j + 1}, ${step} fewer" ${off ? 'disabled' : ''}>&minus;</button>
      <input data-i="reps" data-n="${i}" data-s="${j}" type="text" inputmode="numeric" maxlength="3" autocomplete="off" value="${s.v}" aria-label="${ex.name}, set ${j + 1}, ${sec ? 'seconds' : 'reps'}" ${off ? 'disabled' : ''}>
      <button class="round" data-a="more" data-n="${i}" data-s="${j}" data-by="${step}" data-k="m-${i}-${j}" aria-label="${ex.name}, set ${j + 1}, ${step} more" ${off ? 'disabled' : ''}>+</button>
      <button class="node" data-a="set" data-n="${i}" data-s="${j}" data-k="s-${i}-${j}" role="checkbox" aria-checked="${s.done}" aria-label="${ex.name}, set ${j + 1}, ${s.v} ${sec ? 'seconds' : 'reps'}, done" ${off ? 'disabled' : ''}>${TICK}</button></li>`;
  }).join('');
  return `<section class="ex open">${head}<div class="ex-body">
    ${last?.topped && d.mode !== 'easy' ? `<p class="harder"><strong>Make it harder.</strong> You reached ${e.high} on every set last time. ${ex.harder}</p>` : ''}
    ${choice}
    <p class="last">${last ? `Last time, ${short(last.date)}: <strong>${last.sets.map((v) => v ?? 'skipped').join(', ')}</strong>${sec ? ' seconds' : ''}` : `First time. Start with ${e.low} and stop while your form is still good.`}${ex.side ? ` Log your weaker ${ex.side}.` : ''}</p>
    <ol class="sets">${sets}</ol>
    ${sec && !full ? `<button class="btn quiet wide" data-a="hold" data-n="${i}" ${off ? 'disabled' : ''}>Time set ${e.sets.findIndex((s) => !s.done) + 1}</button>` : ''}
    <button class="link" data-a="cue" data-k="cue-${i}" aria-expanded="${cues}">${cues ? 'Hide how to do it' : 'How to do it'}</button>${cues ? `<p class="cue">${ex.cue}</p>` : ''}
    <label class="note">Note for next time<input data-i="note" data-n="${i}" type="text" maxlength="80" autocomplete="off" placeholder="For example: backpack 8 kg" value="${esc(e.note)}" ${off ? 'disabled' : ''}></label>
  </div></section>`;
}

function summary(ctx, w) {
  const beat = L.beatenSets(ctx.state.workouts, w), harder = w.entries.filter((e) => e.topped), isToday = w.date === ctx.today;
  const next = L.nextLetter(ctx.state.workouts), none = !w.entries.some((e) => e.sets.some((v) => v !== null));
  return `<div class="page"><h1>Workout ${w.letter} done</h1><p class="lead">${L.formatDate(w.date)}. ${beat ? `You beat ${beat} ${beat === 1 ? 'set' : 'sets'} from last time. ` : ''}${isToday ? `Workout ${next} is next.` : ''}</p>
    ${harder.length ? `<section class="harder"><strong>Ready for a harder version</strong><ul>${harder.map((e) => `<li><strong>${EXERCISES[e.ex].name}.</strong> ${EXERCISES[e.ex].harder}</li>`).join('')}</ul></section>` : ''}
    ${none ? '<p class="lead">No numbers were logged for this one.</p>' : ''}
    <section class="outline"><ul>${w.entries.map((e) => `<li><strong>${EXERCISES[e.ex].name}</strong><span>${e.sets.map((v) => v ?? 'skipped').join(', ')}${EXERCISES[e.ex].unit === 'sec' ? ' seconds' : ''}${e.note ? `. ${esc(e.note)}` : ''}</span></li>`).join('')}</ul></section>
    <button class="btn quiet wide" data-a="edit" data-id="${esc(w.id)}">Change the numbers</button>
    <button class="link danger" data-a="remove" data-id="${esc(w.id)}">Delete this workout</button></div>`;
}

/* ---------- taps ---------- */
export async function click(ctx, a, el) {
  const n = Number(el.dataset.n), s = Number(el.dataset.s);
  if (a === 'skip') { rest_ = null; hold = null; return paintBar(ctx); }
  if (a === 'plus') { if (rest_) { rest_.end = Math.max(rest_.end, Date.now()) + 30e3; rest_.rang = false; keepAwake(150e3); } return paintBar(ctx); }
  if (a === 'stop') return stopHold(ctx);
  if (a === 'tryrest') return startRest('Rest');
  if (a === 'now') { open = null; return ctx.go('workout', { workoutDate: null }); }
  if (a === 'restday') { onRestDay = true; open = null; return ctx.render(); }
  if (a === 'cue') { cues = !cues; return ctx.render(); }
  if (a === 'open') { open = open === n ? -1 : n; return ctx.render(); }
  if (!ctx.started) return;
  if (a === 'less' || a === 'more') {
    const by = Number(el.dataset.by) * (a === 'less' ? -1 : 1);
    change(ctx, (d) => { const x = d.entries[n].sets[s]; x.v = Math.min(999, Math.max(0, x.v + by)); if (d.editing) x.done = true; });
    return ctx.render();
  }
  if (a === 'variant') {
    const d = session(ctx), e = d.entries[n];
    if (e.ex === el.dataset.ex) return;
    if (e.sets.some((x) => x.done)) return ctx.toast('Untick the sets you logged here first, then switch.');
    change(ctx, () => { const fresh = L.makeEntry(ctx.state.workouts, WORKOUTS[d.letter].items[n], el.dataset.ex, d.mode, d.date, d.id); fresh.sets.length = e.sets.length; d.entries[n] = fresh; });
    return ctx.render();
  }
  if (a === 'set') return tickSet(ctx, n, s, !session(ctx).entries[n].sets[s].done);
  if (a === 'hold') {
    const d = session(ctx), i = d.entries[n].sets.findIndex((x) => !x.done);
    rest_ = null; hold = { n, s: i, id: d.id, start: Date.now() + 5000, low: d.entries[n].low, high: d.entries[n].high, last: 5, sides: EXERCISES[d.entries[n].ex].side ? 2 : 1, first: null };
    return paintBar(ctx);
  }
  if (a === 'finish') return finish(ctx);
  if (a === 'discard') {
    const d = session(ctx);
    const yes = await ctx.ask(d.editing ? { title: 'Cancel your changes?', body: 'The workout goes back to how it was saved.', yes: 'Cancel changes', no: 'Keep editing' }
      : { title: 'Discard this workout?', body: 'The sets you logged in it will be lost.', yes: 'Discard workout', no: 'Keep it' });
    if (!yes) return;
    ctx.state.draft = null; reset(); ctx.commit(); ctx.render(); return window.scrollTo(0, 0);
  }
  if (a === 'move') { const day = el.dataset.day; change(ctx, (d) => { d.date = day; }); ctx.ui.workoutDate = day === ctx.today ? null : day; return ctx.render(); }
  if (a === 'edit') {
    if (started(ctx.state.draft)) return ctx.toast('Finish or discard the workout you have started first.');
    const w = ctx.state.workouts.find((o) => o.id === el.dataset.id);
    ctx.state.draft = L.editDraft(w); open = 0; ctx.commit(); ctx.render(); return window.scrollTo(0, 0);
  }
  if (a === 'remove') {
    const w = ctx.state.workouts.find((o) => o.id === el.dataset.id);
    if (!await ctx.ask({ title: `Delete workout ${w.letter}?`, body: `The numbers from ${L.formatDate(w.date)} will be removed for good, and the day will show the workout as not done.`, yes: 'Delete workout', no: 'Keep it' })) return;
    ctx.state.workouts = ctx.state.workouts.filter((o) => o.id !== w.id);
    const d = ctx.state.draft; // a session with nothing ticked follows the order, which may have just changed
    if (d && !d.editing && !L.draftTouched(d) && d.letter !== L.nextLetter(ctx.state.workouts)) ctx.state.draft = null;
    plan = null; ctx.commit(); ctx.render(); ctx.toast('Workout deleted.');
  }
}

function tickSet(ctx, n, s, done) {
  const focused = document.activeElement?.dataset?.a === 'set';
  change(ctx, (d) => { d.entries[n].sets[s].done = done; });
  const d = ctx.state.draft, e = d.entries[n];
  if (done) {
    const next = isDone(e) ? firstOpen(d, n) : n;
    if (!d.editing) {
      keepAwake(AWAKE);
      if (next === -1) { rest_ = null; ctx.toast('That was the last set. Finish the workout to save it.'); }
      else startRest(next === n ? `Then set ${e.sets.findIndex((x) => !x.done) + 1}` : `Then ${EXERCISES[d.entries[next].ex].name.toLowerCase()}`);
    }
    if (next !== n) open = next;
    ctx.render();
    if (next !== n && focused) document.querySelector(next === -1 ? '[data-k="finish"]' : `[data-k="ex-${next}"]`)?.focus({ preventScroll: true });
    if (next !== n && next !== -1) document.querySelector('.ex.open')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } else { rest_ = null; ctx.render(); }
  paintBar(ctx);
}

const reset = () => { open = null; plan = null; onRestDay = false; rest_ = null; hold = null; paintBar(); };
async function finish(ctx) {
  const d = session(ctx), left = d.entries.flatMap((e) => e.sets).filter((s) => !s.done).length, any = L.draftTouched(d);
  if (left && !d.editing) {
    const ok = await ctx.ask(any ? { title: 'Finish with sets left?', body: `${left} ${left === 1 ? 'set is' : 'sets are'} not logged. The workout still counts as done.`, yes: 'Finish workout', no: 'Keep going' }
      : { title: 'Mark as done without numbers?', body: 'Nothing is logged yet. The workout will count as done, but there will be nothing to beat next time.', yes: 'Mark as done', no: 'Keep going' });
    if (!ok) return;
  }
  const w = L.finishDraft(d), past = w.date !== ctx.today;
  ctx.state.workouts = L.putWorkout(ctx.state.workouts, w);
  ctx.state.draft = null; reset();
  ctx.ui.workoutDate = past ? w.date : null;
  if (!ctx.commit()) return ctx.render();
  ctx.render(); window.scrollTo(0, 0);
  ctx.toast(d.editing ? 'Changes saved.' : 'Workout saved.');
}

/* ---------- typing ---------- */
export function input(ctx, kind, el) {
  if (!ctx.started) return;
  const n = Number(el.dataset.n);
  if (kind === 'note') return change(ctx, (d) => { d.entries[n].note = el.value; d.typed = true; });
  const v = /^\d{1,3}$/.test(el.value.trim()) ? Number(el.value) : null;
  if (v === null) return;
  change(ctx, (d) => { const x = d.entries[n].sets[Number(el.dataset.s)]; x.v = v; d.typed = true; if (d.editing) x.done = true; });
  const d = ctx.state.draft;
  if (!d.editing) return;
  // Changing a saved workout: a new number counts straight away. Show that without closing the keyboard.
  const all = d.entries.flatMap((e) => e.sets);
  el.closest('li').classList.add('done');
  el.closest('li').querySelector('.node').setAttribute('aria-checked', 'true');
  document.getElementById('logged').textContent = `${all.filter((x) => x.done).length} of ${all.length} sets logged`;
}
function changed(ctx, kind, el) {
  if (kind === 'reps') el.value = session(ctx).entries[Number(el.dataset.n)].sets[Number(el.dataset.s)].v;
}
export { changed as change };

/* ---------- the bar: resting, or timing a hold ---------- */
let rest_ = null, hold = null, barKind = '';
function startRest(label) {
  hold = null; rest_ = { end: Date.now() + REST_SECONDS * 1e3, total: REST_SECONDS, label, rang: false };
  keepAwake((REST_SECONDS + 30) * 1e3); paintBar();
}
function stopHold(ctx) {
  const h = hold; hold = null;
  let sec = h ? Math.floor((Date.now() - h.start) / 1e3) : 0;
  if (sec < 1 || session(ctx).id !== h.id) return paintBar();
  if (h.sides === 2 && h.first === null) { hold = { ...h, first: sec, start: Date.now() + 5000, last: 5 }; return paintBar(); }
  if (h.first !== null) sec = Math.min(sec, h.first); // the weaker side is the one that counts
  change(ctx, (x) => { x.entries[h.n].sets[h.s].v = Math.min(999, sec); });
  tickSet(ctx, h.n, h.s, true);
}
function paintBar() {
  const bar = document.getElementById('bar'), kind = hold ? 'hold' : rest_ ? 'rest' : '';
  if (kind !== barKind) {
    barKind = kind; bar.hidden = !kind; document.body.classList.toggle('has-bar', !!kind);
    bar.innerHTML = kind === 'rest' ? '<div class="bar-fill"></div><b role="timer"></b><span></span><button data-a="plus">+30 sec</button><button data-a="skip" class="end">Skip</button>'
      : kind === 'hold' ? '<div class="bar-fill"></div><b role="timer"></b><span></span><button data-a="skip">Cancel</button><button data-a="stop" class="end">Stop</button>' : '';
  }
  if (!kind) return;
  const big = bar.querySelector('b'), text = bar.querySelector('span'), fill = bar.querySelector('.bar-fill'), now = Date.now();
  if (kind === 'rest') {
    const left = (rest_.end - now) / 1e3;
    big.textContent = left > 0 ? clock(left) : 'Go';
    text.textContent = left > 0 ? rest_.label : `Rest is over. ${rest_.label}`;
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, left / rest_.total))})`;
  } else {
    const t = (now - hold.start) / 1e3;
    big.textContent = t < 0 ? String(Math.ceil(-t)) : clock(Math.floor(t));
    text.textContent = t < 0 ? (hold.first !== null ? 'Now the other side' : 'Get into position') : t < hold.low ? `Aim for ${hold.low}` : t < hold.high ? `Past ${hold.low}. Top is ${hold.high}` : 'Top of the range';
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, t / hold.high))})`;
  }
}
export function tick(ctx) {
  const now = Date.now();
  if (rest_) {
    if (now >= rest_.end && !rest_.rang) { rest_.rang = true; if (now - rest_.end < 2000) beep(3); }
    if (now > rest_.end + 20e3) rest_ = null;
  }
  if (hold) {
    keepAwake(5000);
    const t = Math.floor((now - hold.start) / 1e3);
    if (t !== hold.last) { if (t === 0) beep(1, 1100); if (t === hold.low) beep(2); if (t === hold.high) beep(3); hold.last = t; }
  }
  if (rest_ || hold || barKind) paintBar(ctx);
}
// A half-made correction to another day must not stand in for the workout that was asked for.
export async function enter(ctx) {
  const d = ctx.state.draft;
  if (!d?.editing || d.date === target(ctx)) return;
  const saved = ctx.state.workouts.find((w) => w.id === d.id), fresh = L.finishDraft(d);
  const same = saved && JSON.stringify(fresh.entries.map((e) => [e.ex, e.sets, e.note])) === JSON.stringify(saved.entries.map((e) => [e.ex, e.sets, e.note]));
  const keep = !same && await ctx.ask({ title: `Save your changes to ${L.formatDate(d.date, { weekday: 'long' })}'s workout?`, body: 'You changed some numbers there but did not save them.', yes: 'Save changes', no: 'Drop changes' });
  if (keep === null || ctx.state.draft !== d) return;
  if (keep) ctx.state.workouts = L.putWorkout(ctx.state.workouts, fresh);
  ctx.state.draft = null; plan = null; open = null;
  ctx.commit(); ctx.render();
}
// A rest carries on while you look at other screens. A timed hold does not.
export const leave = () => { onRestDay = false; hold = null; paintBar(); };
