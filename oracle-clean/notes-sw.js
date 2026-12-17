// Unit review offline helper
const DB = 'ap-notes';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (e.data === '__sw_alive' && e.ports && e.ports[0]) e.ports[0].postMessage('true');
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.pathname.endsWith('/__sw_alive')) {
    e.respondWith(new Response('true', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } }));
  }
});
