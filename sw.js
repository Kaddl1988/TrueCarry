// Offline-Fähigkeit: Netzwerk zuerst (immer aktuell), bei fehlender Verbindung aus dem Cache.
// Auf der Range mit schwachem Netz: nach 3 s Wartezeit wird der Cache genommen.
const CACHE = 'truecarry-v5';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css', './icons/icon.svg', './icons/contours.svg',
  './js/app.js', './js/store.js', './js/data.js', './js/ui.js', './js/units.js', './js/drills.js', './js/settings.js',
  './js/config.js', './js/auth.js', './js/sync.js', './js/local-auth.js', './js/demo-accounts.js',
  './js/calc.js', './js/analytics.js', './js/csv.js', './js/target.js', './js/geo.js',
  './js/tracer/shape.js', './js/tracer/media.js', './js/tracer/clips.js',
  './js/views/home.js', './js/views/tracer.js', './js/views/training.js', './js/views/bag.js', './js/views/caddie.js', './js/views/report.js', './js/views/course.js', './js/views/account.js', './js/views/admin.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Nur eigene Dateien behandeln – Wetter-API & Co. laufen direkt übers Netz.
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  const network = fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  });
  network.catch(() => {}); // Fehler wird unten behandelt – keine "unhandled rejection"
  const cached = caches.match(e.request, { ignoreSearch: true });
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000));

  e.respondWith((async () => {
    const fromCache = await cached;
    try {
      // Mit Cache-Treffer: höchstens 3 s aufs Netz warten. Ohne: so lange wie nötig.
      const res = fromCache ? await Promise.race([network, timeout]) : await network;
      return res || fromCache;
    } catch {
      return fromCache || (await caches.match('./index.html'));
    }
  })());
});
