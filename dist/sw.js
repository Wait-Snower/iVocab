const scope = new URL(self.registration.scope);
const cachePrefix = `ivocab:${scope.pathname}:`;
const cacheName = `${cachePrefix}v1`;
const home = new URL('./', scope).href;
const shell = new Set([
  './', './index.html', './styles.css', './app.js', './vocab.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
].map((path) => new URL(path, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...shell].map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (!shell.has(url.href)) return;

  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(event.request);
    } catch {
      const cache = await caches.open(cacheName);
      return (await cache.match(url.href))
        ?? (event.request.mode === 'navigate' ? await cache.match(home) : undefined)
        ?? Response.error();
    }
    if (response.ok) {
      try {
        const cache = await caches.open(cacheName);
        await cache.put(url.href, response.clone());
      } catch (error) {
        console.warn('无法更新离线缓存。', error);
      }
    }
    return response;
  })());
});
