// Sound, keeping the screen on, and time formatting.
let audio = null;

// Phones only allow sound after a tap, so this is called from taps.
export function unlockAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'transient'; // do not stop the user's music
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    if (audio && audio.state !== 'running') audio.resume().catch(() => {});
  } catch { /* the timer still works without sound */ }
}
export function beep(times = 1, pitch = 880) {
  if (!audio) return;
  try {
    if (audio.state !== 'running') audio.resume().catch(() => {});
    for (let i = 0; i < times; i++) {
      const t = audio.currentTime + 0.02 + i * 0.22, osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = pitch;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(gain).connect(audio.destination);
      osc.start(t); osc.stop(t + 0.18);
    }
  } catch { /* silent */ }
}

let awakeUntil = 0, lock = null, asking = false, retryAt = 0;
export const keepAwake = (ms) => { awakeUntil = Math.max(awakeUntil, Date.now() + ms); };
export const letSleep = () => { awakeUntil = 0; };
export async function awakeTick() {
  const want = Date.now() < awakeUntil && document.visibilityState === 'visible';
  if (!want) { if (lock) { const l = lock; lock = null; l.release().catch(() => {}); } return; }
  if (lock || asking || !navigator.wakeLock || Date.now() < retryAt) return;
  asking = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    lock = l;
    l.addEventListener('release', () => { if (lock === l) lock = null; });
  } catch { retryAt = Date.now() + 5000; }
  asking = false;
}

export const clock = (sec) => { const s = Math.max(0, Math.ceil(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
