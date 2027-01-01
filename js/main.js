// Starts the app, switches screens, and passes taps to the screen they belong to.
import { START } from './data.js';
import { dateKey } from './logic.js';
import { load, save } from './store.js';
import { awakeTick, unlockAudio } from './timer.js';
import * as today from './today.js';
import * as workout from './workout.js';
import * as stretch from './stretch.js';
import * as progress from './progress.js';

const screens = { today, workout, stretch, progress };
const $ = (id) => document.getElementById(id);
const view = $('view');

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const loaded = load(localStorage);
const now = () => dateKey(new Date());
const ctx = {
  state: loaded.state,
  today: now(),
  started: now() >= START,
  ui: { tab: 'today', date: null, workoutDate: null, week: null },
  commit() {
    const ok = save(localStorage, ctx.state);
    if (!ok) ctx.toast('Your phone could not save that. Free up some space, then try again.');
    return ok;
  },
  render,
  go(tab, ui = {}) {
    if (tab !== ctx.ui.tab) screens[ctx.ui.tab].leave?.(ctx);
    Object.assign(ctx.ui, ui, { tab });
    render();
    window.scrollTo(0, 0);
    screens[tab].enter?.(ctx);
  },
  toast, ask,
};

function render() {
  // Keep keyboard and VoiceOver users where they were. Not for typing boxes: that would reopen the keyboard.
  const a = document.activeElement, key = a && a.tagName === 'BUTTON' && view.contains(a) ? a.dataset.k : null;
  view.innerHTML = screens[ctx.ui.tab].render(ctx);
  screens[ctx.ui.tab].after?.(ctx, view);
  if (key) view.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  for (const b of $('tabs').children) {
    if (b.dataset.tab === ctx.ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}

let toastTimer;
function toast(text) {
  const t = $('toast');
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4500);
}

// Resolves to true or false for the two buttons, and null if it was closed without an answer.
function ask({ title, body = '', yes, no = 'Cancel' }) {
  const d = $('dialog');
  if (d.open) d.close();
  d.innerHTML = `<h2 id="dialog-title">${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}
    <div class="dialog-buttons"><button class="btn" value="yes">${esc(yes)}</button><button class="btn quiet" value="no">${esc(no)}</button></div>`;
  return new Promise((done) => {
    // Answer from the tap itself; the browser's own close signal can arrive late. It still covers the Escape key.
    d.onclick = (e) => { const b = e.target.closest('button'); if (b) { d.close(); done(b.value === 'yes'); } };
    d.onclose = () => { if (!d.open) done(null); };
    d.showModal();
  });
}

document.addEventListener('click', (e) => {
  unlockAudio();
  const tab = e.target.closest('[data-tab]');
  if (tab) return ctx.go(tab.dataset.tab, { date: null, workoutDate: null, week: null });
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.closest('#bar')) return workout.click(ctx, el.dataset.a, el);
  if (view.contains(el)) screens[ctx.ui.tab].click(ctx, el.dataset.a, el);
});
view.addEventListener('input', (e) => { if (e.target.dataset.i) screens[ctx.ui.tab].input?.(ctx, e.target.dataset.i, e.target); });
view.addEventListener('change', (e) => { if (e.target.dataset.i) screens[ctx.ui.tab].change?.(ctx, e.target.dataset.i, e.target); });
view.addEventListener('focusin', (e) => { if (e.target.matches('input[inputmode="numeric"]')) setTimeout(() => e.target.select(), 0); });
view.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });

// A new day can start while the app is open or asleep in the background.
function checkDay() {
  const t = now();
  if (t === ctx.today) return;
  ctx.today = t; ctx.started = t >= START;
  ctx.ui.date = null;
  render();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') stretch.hide(ctx); else checkDay();
});
window.addEventListener('pageshow', checkDay);
setInterval(() => { checkDay(); workout.tick(ctx); stretch.tick(ctx); awakeTick(); }, 250);

render();
if (loaded.problem === 'recovered') toast('The saved data was damaged, so the previous copy was opened. Check the last day or two.');
if (loaded.problem === 'damaged') toast('The saved data could not be read. If you have a backup, restore it from Progress.');

navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
