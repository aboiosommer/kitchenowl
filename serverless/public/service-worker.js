const prefix = 'manzil-static-';
const cacheName = prefix + 'MANZIL_CACHE_VERSION';
const assetPaths = new Set(MANZIL_ASSETS.map(file => new URL(file, self.registration.scope).href));
const indexPage = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assetPaths])));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => name.startsWith(prefix) && name !== cacheName)
    .map(name => caches.delete(name)))));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isHome = url.href === self.registration.scope || url.href === indexPage;
  if (!assetPaths.has(url.href) && !isHome) return;

  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(isHome ? indexPage : request);
    return cached ?? fetch(request);
  }));
});
