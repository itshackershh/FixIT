self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  // Just pass all requests through normally so live data always stays fresh
  e.respondWith(fetch(e.request));
});