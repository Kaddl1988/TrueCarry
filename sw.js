// Offline-Fähigkeit: Netzwerk zuerst (immer aktuell), bei fehlender Verbindung aus dem Cache.
const CACHE = 'truecarry-v1';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css', './icons/icon.svg', './icons/contours.svg',
  './js/app.js', './js/store.js', './js/data.js', './js/ui.js', './js/calc.js', './js/analytics.js', './js/csv.js', './js/target.js',
  './js/views/home.js', './js/views/tracer.js', './js/views/training.js', './js/views/bag.js', './js/views/caddie.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
