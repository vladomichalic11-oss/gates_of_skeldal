// Service worker of the web version.
//
// 1) adds the cross-origin isolation headers (COOP/COEP) which GitHub Pages
//    cannot send. They are required for SharedArrayBuffer, which the
//    multi-threaded WebAssembly build needs.
// 2) keeps a copy of the page and the engine in the Cache API, so the game
//    starts without internet connection (game data are in IndexedDB).
//    - files with ?v=<build> never change: cache first, older builds of the
//      same file are removed once the new one is stored
//    - everything else (index.html, manifest, icons): network first with
//      a short timeout, the cached copy is used when offline

const CACHE = 'skeldal-offline-1';
const NETWORK_TIMEOUT = 4000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

function isolate(res) {
  if (!res || res.status === 0) return res;
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function store(req, res, pruneOtherVersions) {
  if (!res || !res.ok || res.type === 'opaque') return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(req, res);
    if (pruneOtherVersions) {
      const url = new URL(req.url);
      for (const k of await cache.keys()) {
        const ku = new URL(k.url);
        if (ku.pathname === url.pathname && ku.search !== url.search) await cache.delete(k);
      }
    }
  } catch (e) { /* quota, private mode... */ }
}

async function fromCache(req, ignoreSearch) {
  try {
    const cache = await caches.open(CACHE);
    return await cache.match(req, { ignoreSearch, ignoreVary: true });
  } catch (e) { return undefined; }
}

async function versioned(req) {
  const hit = await fromCache(req, false);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) await store(req, res.clone(), true);
    return res;
  } catch (e) {
    const any = await fromCache(req, true);
    if (any) return any;
    throw e;
  }
}

async function networkFirst(req) {
  const net = fetch(req).then(async (res) => {
    if (res.ok) await store(req, res.clone(), false);
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT, null));
  try {
    const res = await Promise.race([net, timeout]);
    if (res) return res;
  } catch (e) { /* offline */ }
  const cached = await fromCache(req, true);
  if (cached) return cached;
  return net; // nothing cached: wait for the network (or its error)
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const url = new URL(req.url);
  const local = req.method === 'GET' && url.origin === self.location.origin && !req.headers.has('range');
  let p;
  if (!local) p = fetch(req);
  else if (url.searchParams.has('v')) p = versioned(req);
  else p = networkFirst(req);
  e.respondWith(p.then(isolate));
});
