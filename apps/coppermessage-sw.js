// CopperMessage service worker: shows notifications (including pushes from the CopperChat push worker, which arrive even when the app has
// been closed for days) and opens the right chat when you tap one. It handles no page requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// iOS requires every push to show a notification, so this always shows one
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'CopperMessage', body: e.data ? e.data.text() : '' }; }
  let hash = ''; try { hash = new URL(d.url).hash; } catch (x) {}
  e.waitUntil(self.registration.showNotification(String(d.title || 'CopperMessage').slice(0, 80), {
    body: String(d.body || '').slice(0, 200), tag: d.tag || 'cm', renotify: true, icon: '/images/coppermessage/icon-192.png', badge: '/images/coppermessage/icon-192.png', data: { hash } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const d = e.notification.data || {}, hash = d.hash || (d.chat ? '#chat=' + encodeURIComponent(d.chat) : '');
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if (/\/apps\/coppermessage/.test(c.url)) { try { await c.focus(); c.postMessage({ hash }); return; } catch (x) {} }
    await self.clients.openWindow('/apps/coppermessage.html' + hash);
  })());
});
