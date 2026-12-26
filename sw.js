// Service Worker: hält die App offline verfügbar.
// App-Dateien (HTML, CSS, JS) kommen immer frisch aus dem Netz, damit Updates sofort ankommen;
// der Cache springt nur ein, wenn du offline bist oder das Netz sehr langsam ist.
// Große Bibliotheken (vendor/) und Icons kommen aus dem Cache.
// Bei Änderungen VERSION erhöhen (und APP_VERSION in app.js).
const VERSION = 'kalorien-v8';
const SHELL = ['./', 'index.html', 'styles.css', 'pixel.css', 'app.js', 'sprites.js', 'manifest.webmanifest',
  'vendor/zxing.js', 'vendor/anthropic.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const STATIC = /\/(vendor|icons)\//;

self.addEventListener('install', (e) => {
  // cache: 'reload' umgeht den Browser-Cache – sonst landen u. U. die alten Dateien im neuen Cache
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Frisch vom Server (fragt nach, ob sich die Datei geändert hat; ungeändert ist das sehr klein)
async function fresh(req) {
  let res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
  // Weitergeleitete Antworten darf ein Service Worker nicht als Seite ausliefern → saubere Kopie
  if (res.redirected) res = new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
  return res;
}

async function networkFirst(e) {
  const cache = await caches.open(VERSION);
  const cached = async () => (await cache.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' ? cache.match('./') : undefined);
  const net = fresh(e.request).then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; });
  e.waitUntil(net.catch(() => {}));
  // Sehr langsames Netz: nach 4 s die gespeicherte Version zeigen (die frische landet trotzdem im Cache)
  const slow = new Promise((r) => setTimeout(r, 4000)).then(async () => (await cached()) || net);
  try { return await Promise.race([net, slow]); }
  catch { return (await cached()) || Response.error(); }
}

async function cacheFirst(e) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(e.request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(e.request);
  if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const own = url.origin === location.origin;
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!own && !font) return; // Open Food Facts & Claude API immer live
  e.respondWith(font || STATIC.test(url.pathname) ? cacheFirst(e) : networkFirst(e));
});
