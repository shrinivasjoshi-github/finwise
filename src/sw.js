// Finwise service worker: caches this version of the app so it opens offline.
// A new version is installed in the background and waits until the user clicks "Reload".
const VERSION = '__VERSION__';
const ASSETS = '__ASSETS__';
const CACHE = 'finwise-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('finwise-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Only the app itself is answered from the cache; other pages (the privacy policy) load normally.
    const path = new URL(req.url).pathname;
    const app = new URL('./', location.href).pathname;
    if (path !== app && path !== app + 'index.html') return;
    e.respondWith(caches.match('./index.html', { cacheName: CACHE, ignoreVary: true }).then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((r) => r || fetch(req)));
});
