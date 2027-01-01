// Keeps a full copy of the app on the phone so it opens without internet.
// VERSION and FILES are written by tests/stamp.mjs. Your data is not stored here.
const VERSION = '35dfd02df4';
const FILES = ["./","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","index.html","js/data.js","js/logic.js","js/main.js","js/progress.js","js/store.js","js/stretch.js","js/timer.js","js/today.js","js/workout.js","manifest.webmanifest","styles.css"];
const PREFIX = 'daily-routine-app-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Only this app's old copies. Other sites on the same address keep theirs.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const wanted = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(wanted, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
