const prefix = 'manzil-static-';
const cacheName = prefix + 'MANZIL_CACHE_VERSION';
const assetPaths = new Set(MANZIL_ASSETS.map(file => new URL(file, self.registration.scope).href));
const indexPage = new URL('index.html', self.registration.scope).href;
const lazyCatalogs = new Set(['catalog-v3.json','catalog-variants-v1.json','verified-packages-v1.json'].map(path=>new URL(path,self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assetPaths].filter(url => !lazyCatalogs.has(url))
      .map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isHome = request.mode === 'navigate' && [self.registration.scope, indexPage].includes(url.origin + url.pathname);
  if (!assetPaths.has(url.href) && !isHome) return;

  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(isHome ? indexPage : request);
    if (cached) return cached;
    if (!lazyCatalogs.has(url.href)) return fetch(request);
    const response = await fetch(request, { cache: 'reload' });
    if (response.ok) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  }));
});
