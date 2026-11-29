self.addEventListener('install', event => event.waitUntil(
  caches.open('rudia-shell-v1').then(cache => cache.add('/offline.html'))
));
self.addEventListener('activate', event => event.waitUntil(
  caches.delete('fidelia-shell-v1').then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.open('rudia-shell-v1').then(cache => cache.match('/offline.html'))));
});
