// Service Worker pro offline provoz Coach Pro / KOby Coach v hale bez signálu.
const SW_VERSION = '2026-12-27.1';
const CACHE_NAME = 'koby-coach-shell-' + SW_VERSION;
const PRECACHE_URLS = [
  './',
  './index.html',
  './koby.html',
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: 'no-cache' }).then((resp) => {
            if (resp && resp.ok) return cache.put(url, resp);
          })
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('koby-coach-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirstWithTimeout(request, timeoutMs) {
  const cache = await caches.open(CACHE_NAME);
  let timer = null;
  try {
    const netPromise = fetch(request, { cache: 'no-cache' });
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('SW timeout')), timeoutMs);
    });
    const response = await Promise.race([netPromise, timeoutPromise]);
    if (timer) clearTimeout(timer);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (_) {
    if (timer) clearTimeout(timer);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const anyCached = await caches.match(request, { ignoreSearch: true });
    if (anyCached) return anyCached;
    if (request.mode === 'navigate') {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/koby.html')) {
        return (await cache.match('./koby.html')) || (await cache.match('./index.html')) || Response.error();
      }
      return (await cache.match('./index.html')) || (await cache.match('./koby.html')) || Response.error();
    }
    return Response.error();
  }
}

async function cacheFirstIcon(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  const refresh = fetch(request).then((resp) => {
    if (resp && resp.ok) cache.put(request, resp.clone()).catch(() => {});
    return resp;
  }).catch(() => cached);
  return cached || refresh;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  const isIcon = /\.png$/i.test(url.pathname);
  if (isIcon) {
    event.respondWith(cacheFirstIcon(req));
    return;
  }

  const isShell =
    req.mode === 'navigate' ||
    /\.html$/i.test(url.pathname) ||
    /\.json$/i.test(url.pathname) ||
    url.pathname.endsWith('/');

  if (isShell) {
    event.respondWith(networkFirstWithTimeout(req, 3500));
  }
});
