// Stretch: a guided timer that moves through every stretch and side.
import { STRETCHES, STRETCH_READY } from './data.js';
import * as L from './logic.js';
import { beep, keepAwake, letSleep } from './timer.js';

// at: which stretch. ready: still changing position. end: when this part ends. left: saved when paused.
let run = null, finished = null; // finished: the day it was last completed
const R = 88, AROUND = 2 * Math.PI * R;
const part = (s, ready) => (ready ? STRETCH_READY : s.seconds);

function start(i) { finished = null; run = { at: i, ready: true, end: Date.now() + STRETCH_READY * 1e3, left: null, rang: false }; }
const left = () => (run.left !== null ? run.left : (run.end - Date.now()) / 1e3);
const totalLeft = () => left() + (run.ready ? STRETCHES[run.at].seconds : 0) + STRETCHES.slice(run.at + 1).reduce((a, s) => a + s.seconds + STRETCH_READY, 0);
const minutes = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return `${m} ${m === 1 ? 'minute' : 'minutes'}`; };
const pause = () => { if (run && run.left === null) run.left = Math.max(0, left()); letSleep(); };
const resume = () => { run.end = Date.now() + run.left * 1e3; run.left = null; };

export function render(ctx) {
  if (!run) {
    const fin = finished === ctx.today && (!ctx.started || L.itemDone(ctx.state, ctx.today, 'stretch'));
    const list = STRETCHES.filter((s) => s.side !== 'Right side');
    return `<div class="page"><h1>${fin ? 'Stretch done' : 'Stretch'}</h1>
      <p class="lead">${fin ? (ctx.started ? 'It is ticked off for today.' : 'From Monday, finishing will tick it off for you.') : 'About 10 minutes. It moves on by itself and beeps when it is time to change. Ease into each one and never push into pain. To hear the beeps, turn off Silent mode and turn the volume up.'}</p>
      <button class="btn wide" data-a="start" data-k="start">${fin ? 'Go again' : 'Start stretching'}</button>
      <section class="outline"><ul>${list.map((s) => `<li><strong>${s.name}</strong><span>${s.amount}</span></li>`).join('')}</ul></section></div>`;
  }
  const s = STRETCHES[run.at], next = STRETCHES[run.at + 1];
  return `<div class="page guide"><p class="guide-top">${run.at + 1} of ${STRETCHES.length}<span id="g-total"></span></p>
    <h1>${s.name}</h1><p class="side">${s.side || s.amount}</p>
    <div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="${R}"/><circle id="g-ring" cx="100" cy="100" r="${R}" stroke-dasharray="${AROUND}"/></svg>
      <div><b id="g-time" role="timer"></b><span id="g-state"></span></div></div>
    <p class="cue" id="g-cue"></p>
    <div class="controls"><button class="btn quiet" data-a="back" data-k="back" ${run.at === 0 ? 'disabled' : ''}>Back</button>
      <button class="btn" data-a="pause" data-k="pause">${run.left === null ? 'Pause' : 'Resume'}</button>
      <button class="btn quiet" data-a="next" data-k="next">${next ? 'Skip' : 'Finish'}</button></div>
    <p class="hint">${next ? `Next: ${next.name}${next.side ? `, ${next.side.toLowerCase()}` : ''}` : 'This is the last one.'}</p>
    <button class="link danger" data-a="quit">End without finishing</button></div>`;
}
export const after = () => paint();

function paint() {
  if (!run || !document.getElementById('g-time')) return;
  const s = STRETCHES[run.at], t = Math.max(0, left()), len = part(s, run.ready), gone = s.seconds - t;
  const set = (id, text) => { const el = document.getElementById(id); if (el.textContent !== text) el.textContent = text; };
  set('g-time', String(Math.ceil(t)));
  set('g-state', run.left !== null ? 'Paused' : run.ready ? 'Get ready' : s.reps ? `Rep ${Math.min(s.reps, Math.floor(gone / (s.seconds / s.reps)) + 1)} of ${s.reps}` : 'Hold and breathe');
  set('g-cue', !run.ready && s.switchAt && gone >= s.switchAt ? s.switchCue : s.cue);
  set('g-total', `${minutes(totalLeft())} left`);
  const ring = document.getElementById('g-ring');
  ring.style.strokeDashoffset = String(AROUND * (1 - t / len));
  ring.classList.toggle('ready', run.ready);
}

function done(ctx) {
  run = null; finished = ctx.today; letSleep(); beep(3);
  if (ctx.started) {
    const key = ctx.today, d = L.getDay(ctx.state, key);
    ctx.state.days[key] = { ...d, checks: { ...d.checks, stretch: true } };
    ctx.commit();
  }
  if (ctx.ui.tab === 'stretch') ctx.render(); else ctx.toast('Stretch done.');
}
export function tick(ctx) {
  if (!run || run.left !== null) return;
  keepAwake(5000);
  const s = STRETCHES[run.at], t = left();
  if (!run.ready && s.switchAt && !run.rang && s.seconds - t >= s.switchAt) { run.rang = true; beep(2); }
  if (t <= 0) {
    if (run.ready) { run.ready = false; run.end = Date.now() + s.seconds * 1e3; beep(1, 1100); }
    else if (run.at + 1 < STRETCHES.length) { start(run.at + 1); beep(2); if (ctx.ui.tab === 'stretch') return ctx.render(); }
    else return done(ctx);
  }
  paint();
}
export async function click(ctx, a) {
  if (a === 'start') { start(0); ctx.render(); return window.scrollTo(0, 0); }
  if (!run) return;
  if (a === 'pause') { if (run.left === null) pause(); else resume(); }
  if (a === 'back') start(run.at - 1);
  if (a === 'next') { if (run.at + 1 < STRETCHES.length) start(run.at + 1); else return done(ctx); }
  if (a === 'quit') {
    const was = run.left === null;
    pause(); ctx.render();
    if (!await ctx.ask({ title: 'End the stretch?', body: 'It will not be ticked off.', yes: 'End stretch', no: 'Keep going' })) { if (was && run && run.left !== null) resume(); return ctx.render(); }
    run = null;
  }
  ctx.render();
}
// Leaving the screen or locking the phone pauses it, so nothing is skipped.
export const leave = pause;
export function hide(ctx) { if (run && run.left === null) { pause(); if (ctx.ui.tab === 'stretch') ctx.render(); } }
