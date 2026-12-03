// CopperMessage service worker: only shows notifications and opens the right chat when you tap one. It handles no page requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const chat = e.notification.data && e.notification.data.chat;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if (/\/apps\/coppermessage/.test(c.url)) { try { await c.focus(); c.postMessage({ chat }); return; } catch (x) {} }
    await self.clients.openWindow('/apps/coppermessage.html' + (chat ? '#chat=' + encodeURIComponent(chat) : ''));
  })());
});
