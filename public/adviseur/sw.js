const CACHE_NAME = 'optigrid-advisor-shell-v2';
const SHELL_FILES = ['/adviseur/', '/adviseur/manifest.webmanifest', '/assets/optigrid-192.svg', '/assets/optigrid-512.svg', '/assets/optigrid-splash.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('optigrid-advisor-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok && url.pathname.startsWith('/adviseur/')) {
          return caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone())).then(() => response);
        }
        return response;
      }).catch(async () => (await caches.match(request)) || (await caches.match('/adviseur/')) || Response.error()),
    );
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname === '/adviseur/manifest.webmanifest') {
    const refresh = fetch(request).then((response) => {
      if (response.ok) return caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone())).then(() => response);
      return response;
    });
    event.waitUntil(refresh.then(() => undefined).catch(() => undefined));
    event.respondWith(
      caches.match(request).then((cached) => cached || refresh.catch(() => Response.error())),
    );
  }
});
