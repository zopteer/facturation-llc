// Service worker de Facturation Wail : l'appli s'ouvre même sans réseau.
// - Pages HTML : réseau d'abord (toujours la dernière version), cache en secours.
// - Fichiers statiques versionnés (_next/static, icônes) : cache d'abord.
const CACHE = 'facturation-wail-v1';
const SCOPE = new URL(self.registration.scope).pathname; // ex. /facturation-wail/

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([SCOPE])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;

  const isStatic = url.pathname.includes('/_next/static/') || /\.(png|ico|svg|woff2?)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // Pages et données de navigation (HTML, .txt du routeur Next).
  event.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await caches.match(SCOPE)) || Response.error();
    return Response.error();
  }));
});
