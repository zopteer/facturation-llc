// Service worker de Facturation Wail : l'appli marche entièrement sans réseau.
// - À l'installation : tout le site est mis en cache (pages, scripts, vignettes,
//   polices des PDF). La liste et le numéro de version sont écrits au build par
//   scripts/precache.mjs ; en développement la liste est vide.
// - Pages HTML et données de navigation : réseau d'abord (dernière version),
//   cache en secours.
// - Fichiers statiques (_next/static, icônes, polices, vignettes) : cache d'abord.
const BUILD = 'dev';
const PRECACHE = [];
const CACHE = `facturation-wail-${BUILD}`;
const SCOPE = new URL(self.registration.scope).pathname; // ex. /facturation-wail/
const FONTS = [
  'inter-400.ttf', 'inter-500.ttf', 'inter-600.ttf', 'inter-700.ttf',
  'geist-mono-400.ttf', 'geist-mono-500.ttf', 'instrument-serif-400.ttf',
].map((f) => `fonts/${f}`);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const paths = [...new Set(['', ...PRECACHE, ...FONTS])];
    // « reload » : ignore le cache HTTP du navigateur, pour ne pas mélanger deux versions.
    // Si un fichier manque, l'installation échoue et l'ancienne version reste en place.
    await c.addAll(paths.map((p) => new Request(SCOPE + p, { cache: 'reload' })));
  })());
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

  const isStatic = url.pathname.includes('/_next/static/') || /\.(png|jpe?g|ico|svg|woff2?|ttf)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // Pages et données de navigation (HTML, .txt du routeur Next). Rangées sans
  // le « ?… » : documents/edit/?id=… et documents/edit/ sont la même page.
  const key = url.origin + url.pathname;
  event.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return res;
  }).catch(async () => {
    const hit = await caches.match(key);
    if (hit) return hit;
    if (req.mode === 'navigate') return (await caches.match(SCOPE)) || Response.error();
    return Response.error();
  }));
});
