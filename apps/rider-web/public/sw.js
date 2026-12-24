const CACHE = 'mileway-static-v1';
const STATIC = ['/offline.html', '/app-icon.svg'];
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC))),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('mileway-static-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io')
  )
    return;
  // Never cache authenticated HTML, API results, coordinates, OTP or mutations.
  if (request.mode === 'navigate')
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
  else if (STATIC.includes(url.pathname))
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch {}
  const rideId = new URL(data.url || '/', self.location.origin);
  if (rideId.origin !== self.location.origin || !rideId.pathname.startsWith('/track/')) return;
  event.waitUntil(
    self.registration.showNotification(String(data.title || 'Mileway ride update').slice(0, 80), {
      body: String(data.body || 'Your ride status changed.').slice(0, 160),
      icon: '/app-icon.svg',
      data: { url: rideId.pathname + rideId.search },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/profile/';
  event.waitUntil(self.clients.openWindow(url));
});
