// Service Worker for Persian Accounting PWA + Cartable Notifications
const CACHE_NAME = 'meh-accounting-v5';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
  '/fonts/vazirmatn.css',
  '/fonts/vazirmatn-arabic-400-normal.woff2',
  '/fonts/vazirmatn-arabic-500-normal.woff2',
  '/fonts/vazirmatn-arabic-600-normal.woff2',
  '/fonts/vazirmatn-arabic-700-normal.woff2',
  '/fonts/vazirmatn-arabic-800-normal.woff2',
  '/fonts/vazirmatn-latin-400-normal.woff2',
  '/fonts/vazirmatn-latin-500-normal.woff2',
  '/fonts/vazirmatn-latin-600-normal.woff2',
  '/fonts/vazirmatn-latin-700-normal.woff2',
  '/fonts/vazirmatn-latin-800-normal.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  let reqUrl;
  try {
    reqUrl = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests or live API / SSE endpoints
  if (reqUrl.origin !== self.location.origin || reqUrl.pathname.startsWith('/api/')) {
    return;
  }

  // Network first with cache fallback for local navigation and static assets
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone).catch(() => {});
          });
        }
        return response;
      })
      .catch(async () => {
        const exact = await caches.match(event.request);
        if (exact) return exact;
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return Response.error();
      })
  );
});

// Handle OS notification clicks (phone & desktop PWA) to focus app & route to target cartable
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetTab = (event.notification.data && event.notification.data.tab) || 'dashboard';
  const targetUrl = `/?tab=${encodeURIComponent(targetTab)}`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'NAVIGATE_TAB', tab: targetTab });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Allow client pages to trigger persistent SW notifications
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, tab } = event.data.payload || {};
    if (self.registration && self.registration.showNotification && title) {
      event.waitUntil(
        self.registration.showNotification(title, {
          body: body || '',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: tag || 'meh-cartable',
          dir: 'rtl',
          lang: 'fa',
          vibrate: [160, 80, 160],
          requireInteraction: false,
          data: { tab: tab || 'dashboard' },
        })
      );
    }
  }
});
