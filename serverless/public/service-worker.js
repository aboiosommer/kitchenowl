const prefix = 'manzil-static-';
const version = 'MANZIL_CACHE_VERSION';
const cacheName = prefix + version;
const assets = new Map(Object.entries(MANZIL_ASSETS)
  .map(([file, digest]) => [new URL(file, self.registration.scope).href, digest]));
const indexPage = new URL('index.html', self.registration.scope).href;
const lazyCatalogs = new Set(['catalog-v3.json','catalog-variants-v1.json','verified-packages-v1.json']
  .map(file => new URL(file, self.registration.scope).href));

async function fetchAsset(url) {
  const response = await fetch(url, { cache: 'reload', redirect: 'error' });
  if (!response.ok) throw new Error('Static asset unavailable');
  const bytes = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') !== assets.get(url)) {
    throw new Error('Static asset belongs to a different release');
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Validate every eager asset before opening a cache or taking over.
    const release = await Promise.all([...assets.keys()].filter(url => !lazyCatalogs.has(url))
      .map(async url => [url, await fetchAsset(url)]));
    const cache = await caches.open(cacheName);
    try {
      await Promise.all(release.map(([url, response]) => cache.put(url, response)));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'manzil:release' && event.ports[0]) event.ports[0].postMessage(version);
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isHome = request.mode === 'navigate' && [self.registration.scope, indexPage].includes(url.origin + url.pathname);
  const target = isHome ? indexPage : url.href;
  if (!assets.has(target)) return;

  event.respondWith((async () => {
    // Using CacheStorage.match keeps a retired worker from recreating its cache.
    const cached = await caches.match(target, { cacheName });
    if (cached) return cached;
    try {
      const response = await fetchAsset(target);
      if (lazyCatalogs.has(target) && await caches.has(cacheName)) {
        const cache = await caches.open(cacheName);
        await cache.put(target, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return new Response('Static asset unavailable for this release', { status: 503 });
    }
  })());
});
