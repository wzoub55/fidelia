self.addEventListener('install', event => event.waitUntil(
  caches.open('fidelia-shell-v1').then(cache => cache.add('/offline.html'))
));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
});
