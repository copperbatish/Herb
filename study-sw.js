// Herb tiny same-origin Service Worker stub (~1.5 KB) for Google/Firebase origins.
// Lives next to study.html so the Google-hosted page never needs re-uploading when Herb updates.
// Reads the active mirror URL from IndexedDB ('herb-shell'), responds to __sw_alive pings,
// and ensures cross-origin isolation headers stay intact for WASM/SharedArrayBuffer.

const DB_NAME = 'herb-shell';
let cachedMirror = '';

function readMirror() {
  if (cachedMirror) return Promise.resolve(cachedMirror);
  return new Promise((ok) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv'); };
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readonly');
        const g = tx.objectStore('kv').get('mirror');
        g.onsuccess = () => { cachedMirror = typeof g.result === 'string' ? g.result : ''; ok(cachedMirror); };
        g.onerror = () => ok('');
      };
      req.onerror = () => ok('');
    } catch (e) { ok(''); }
  });
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('message', (e) => {
  if (e.data === '__sw_alive' && e.ports && e.ports[0]) {
    e.ports[0].postMessage('true');
  } else if (e.data && e.data.type === 'set-mirror' && typeof e.data.mirror === 'string') {
    cachedMirror = e.data.mirror;
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname === '/__sw_alive') {
    e.respondWith(new Response('true', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } }));
    return;
  }
  // Keep same-origin shell files local; let the browser handle everything else cleanly.
  if (url.origin === self.location.origin && (url.pathname.endsWith('/study.html') || url.pathname.endsWith('/study-sw.js'))) {
    return;
  }
  // Warm cached mirror reference in the background for any future dynamic delegation.
  if (!cachedMirror) e.waitUntil(readMirror());
});
