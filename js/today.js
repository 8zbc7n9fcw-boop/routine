// Today: the sky, the checklist path, steps and the bonus goal.
import { START, STEP_GOAL, STEP_KEEP, WORKOUTS } from './data.js';
import * as L from './logic.js';
import { esc } from './main.js';
import { backUp, backupDue } from './progress.js';

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.500 4 4 8-9"/></svg>';
const num = (n) => n.toLocaleString('en-US');
const ARC = 46; // degrees each side of the top
let lastAngle = -ARC, lastTicked = null;

const shown = (ctx) => (ctx.started ? ctx.ui.date || ctx.today : START);
const angle = (done, total) => -ARC + (2 * ARC * done) / total;

const dayLine = (key) => {
  const kind = L.isTraining(key) ? 'Training day' : 'Rest day', mode = L.modeFor(key);
  const extra = mode === 'intro' ? ', 2 sets of everything' : mode === 'easy' ? ', easy week with half the sets' : '';
  return `${kind}, week ${L.weekNumber(key)}${L.isTraining(key) || mode === 'easy' ? extra : ''}`;
};

function sky(ctx, key) {
  const total = L.itemsFor(key).length, done = L.doneCount(ctx.state, key), full = done === total;
  const dots = Array.from({ length: total + 1 }, (_, i) => `<circle class="stop" cx="195" cy="55" r="2.500" transform="rotate(${angle(i, total)} 195 285)"/>`).join('');
  const label = full ? 'Day complete' : `${done} of ${total} done`;
  return `<header class="sky${full ? ' dusk' : ''}">
    <div class="sky-text"><h1>${L.formatDate(key)}</h1><p>${dayLine(key)}</p></div>
    <svg class="arc" viewBox="0 0 390 142" aria-hidden="true">
      <g class="stars"><circle cx="60" cy="40" r="1.600"/><circle cx="118" cy="14" r="1.300"/><circle cx="262" cy="20" r="1.700"/><circle cx="330" cy="44" r="1.300"/><circle cx="196" cy="18" r="1.200"/></g>
      ${dots}
      <g id="sun" style="transform:rotate(${lastAngle}deg)"><circle class="glow" cx="195" cy="55" r="27"/><circle class="disc" cx="195" cy="55" r="17"/></g>
      <path class="hill far" d="M0 128 Q120 98 260 122 T390 116 V143 H0Z"/><path class="hill" d="M0 138 Q195 112 390 138 V143 H0Z"/>
      <text x="195" y="103">${label}</text>
    </svg>
    <p class="sr">${label}</p>
  </header>`;
}

function week(ctx, key) {
  const mon = L.mondayOf(key);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = L.addDays(mon, i), live = ctx.started && d >= START && d <= ctx.today, full = live && L.checklistDone(ctx.state, d);
    return `<button data-a="day" data-k="day-${i}" data-day="${d}" class="${full ? 'full' : ''}" ${live ? '' : 'disabled'} ${d === key ? 'aria-current="date"' : ''}
      aria-label="${L.formatDate(d)}${full ? ', checklist complete' : ''}"><span>${L.formatDate(d, { weekday: 'short' })}</span><b>${Number(d.slice(8))}</b></button>`;
  }).join('');
  return `<div class="week" role="group" aria-label="Choose a day">${days}</div>`;
}

const streakText = (s, name, heldText) => `<div class="streak${s.held ? ' held' : ''}"><b>${s.count}</b><div><strong>${name}</strong><span>${s.held ? heldText : `day streak, best ${s.best}`}</span></div></div>`;
const streaks = (ctx) => streakText(L.stepStreak(ctx.state, ctx.today), 'Steps', "Add yesterday's steps to keep it")
  + streakText(L.listStreak(ctx.state, ctx.today), 'Checklist', 'Finish yesterday to keep it');

function notices(ctx, key) {
  const out = [];
  const note = (text, action, label) => out.push(`<div class="notice"><p>${text}</p>${action ? `<button class="btn small" data-a="${action}" data-k="${action}">${label}</button>` : ''}</div>`);
  if (navigator.standalone === false) note('Add this to your Home Screen before you log anything. Tap the Share button, a square with an arrow. If you do not see it, tap the menu button next to the web address first, then Share. Find Add to Home Screen further down or under View More, leave Open as Web App on, and tap Add. Entries made here in Safari stay in Safari.');
  if (!ctx.started) { note('Your routine starts on Monday, January 4. Have a look around. Timers work now, and ticking starts on Monday.'); return out.join(''); }
  if (key !== ctx.today) { note('You are editing a past day.', 'now', 'Back to today'); return out.join(''); }
  const y = L.addDays(ctx.today, -1);
  if (y >= START) {
    const left = L.itemsFor(y).filter((i) => !L.itemDone(ctx.state, y, i.id)).map((i) => i.name.toLowerCase());
    if (L.getDay(ctx.state, y).steps === null) left.push('steps');
    const steps = L.getDay(ctx.state, y).steps, before = L.addDays(y, -1);
    // Often a number typed in the afternoon and never updated. Only worth a mention when a streak depends on it.
    const low = steps !== null && steps < STEP_KEEP && before >= START && L.stepsKept(ctx.state, before);
    const words = [left.length > 2 ? `Yesterday has ${left.length} things left to fill in.` : left.length ? `Still open from yesterday: ${left.join(' and ')}.` : '',
      low ? `Yesterday is saved as ${num(steps)} steps. If that was not your final number, update it.` : ''].filter(Boolean).join(' ');
    if (words) note(words, 'yesterday', 'Open yesterday');
  }
  if (backupDue(ctx)) note('Time for a backup. It takes two taps and keeps your history safe.', 'backup', 'Back up now');
  return out.join('');
}

function row(ctx, key, item) {
  const done = L.itemDone(ctx.state, key, item.id);
  let { name, amount } = item, side = '', act = 'tick';
  if (item.id === 'workout') {
    const w = L.workoutOn(ctx.state, key), d = ctx.state.draft, mine = d && d.date === key && !d.editing;
    const letter = w ? w.letter : mine ? d.letter : L.nextLetter(ctx.state.workouts);
    name = `Workout ${letter}`; amount = WORKOUTS[letter].focus; act = 'workout';
    side = `<span class="go">${w ? 'View' : mine && L.draftTouched(d) ? 'Continue' : ctx.started ? 'Start' : 'Preview'}</span>`;
  }
  const inner = `<span class="node">${TICK}</span><span class="what"><strong>${name}</strong>${amount ? `<span>${amount}</span>` : ''}</span>${side}`;
  const main = act === 'workout'
    ? `<button class="main" data-a="workout" data-k="workout" aria-label="${name}, ${amount}, ${done ? 'done' : 'not done'}">${inner}</button>`
    : `<button class="main" data-a="tick" data-id="${item.id}" data-k="t-${item.id}" role="checkbox" aria-checked="${done}" aria-label="${name}${amount ? `, ${amount}` : ''}">${inner}</button>`;
  const guide = item.id === 'stretch' ? '<button class="go" data-a="stretch" data-k="stretch" aria-label="Open the guided stretch">Guide</button>' : '';
  return `<li class="${done ? 'done' : ''}${lastTicked === item.id ? ' just' : ''}">${main}${guide}</li>`;
}

const stepWords = (n) => (n === null ? `Goal ${num(STEP_GOAL)}. ${num(STEP_KEEP)} keeps your streak.`
  : n >= STEP_GOAL ? 'Goal reached.'
    : n >= STEP_KEEP ? `Streak safe. ${num(STEP_GOAL - n)} more for the full goal.`
      : `${num(STEP_KEEP - n)} more keeps your streak.`);
const stepBar = (n) => `<div class="stepbar" aria-hidden="true"><i style="width:${Math.min(100, ((n || 0) / STEP_GOAL) * 100)}%"></i><em style="left:${(STEP_KEEP / STEP_GOAL) * 100}%"></em></div>
  <div class="stepmarks" aria-hidden="true"><span style="left:${(STEP_KEEP / STEP_GOAL) * 100}%">${num(STEP_KEEP)}</span><span class="end">${num(STEP_GOAL)}</span></div><p>${stepWords(n)}</p>`;

export function render(ctx) {
  const key = shown(ctx), day = L.getDay(ctx.state, key), bonus = L.bonusFor(key);
  return `${sky(ctx, key)}
  <div class="page">
    ${week(ctx, key)}
    ${notices(ctx, key)}
    <div class="streaks" id="streaks">${streaks(ctx)}</div>
    <ol class="path" aria-label="Checklist">${L.itemsFor(key).map((i) => row(ctx, key, i)).join('')}</ol>
    <section class="steps"><label for="steps">Steps</label>
      <input id="steps" data-i="steps" type="text" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0" value="${day.steps === null ? '' : num(day.steps)}" ${ctx.started ? '' : 'disabled'}>
      <div id="step-info">${stepBar(day.steps)}</div></section>
    <section class="bonus"><h2>Bonus goal</h2>
      <button class="main" data-a="bonus" data-k="bonus" role="checkbox" aria-checked="${day.bonus}"><span class="node">${TICK}</span><span class="what"><strong>${esc(bonus.text)}</strong><span>Optional. It never affects your streaks.</span></span></button></section>
  </div>`;
}
export function after(ctx, view) {
  const key = shown(ctx), target = angle(L.doneCount(ctx.state, key), L.itemsFor(key).length), sun = view.querySelector('#sun');
  sun.getBoundingClientRect(); // draw the old position first, so the sun visibly moves
  sun.style.transform = `rotate(${target}deg)`;
  lastAngle = target; lastTicked = null;
}

const edit = (ctx, key, change) => {
  const d = L.getDay(ctx.state, key);
  ctx.state.days[key] = { checks: { ...d.checks }, steps: d.steps, bonus: d.bonus };
  change(ctx.state.days[key]);
  ctx.commit();
};
export function click(ctx, a, el) {
  const key = shown(ctx);
  if (a === 'day') { ctx.ui.date = el.dataset.day === ctx.today ? null : el.dataset.day; return ctx.render(); }
  if (a === 'now') { ctx.ui.date = null; return ctx.render(); }
  if (a === 'yesterday') return ctx.go('today', { date: L.addDays(ctx.today, -1) });
  if (a === 'backup') return backUp(ctx);
  if (a === 'workout') return ctx.go('workout', { workoutDate: key === ctx.today ? null : key });
  if (a === 'stretch') return ctx.go('stretch');
  if (!ctx.started) return ctx.toast('Ticking starts on Monday, January 4.');
  if (a === 'tick') {
    const id = el.dataset.id;
    edit(ctx, key, (d) => { if (d.checks[id]) delete d.checks[id]; else { d.checks[id] = true; lastTicked = id; } });
  }
  if (a === 'bonus') edit(ctx, key, (d) => { d.bonus = !d.bonus; });
  ctx.render();
}
// Typing saves at once and only refreshes the text around the box, so the next tap is never lost.
export function input(ctx, _, el) {
  const key = shown(ctx), steps = L.parseSteps(el.value);
  if (!ctx.started) return;
  edit(ctx, key, (d) => { d.steps = steps; });
  document.getElementById('step-info').innerHTML = stepBar(steps);
  document.getElementById('streaks').innerHTML = streaks(ctx);
}
export function change(ctx, _, el) {
  const { steps } = L.getDay(ctx.state, shown(ctx));
  el.value = steps === null ? '' : num(steps);
}
