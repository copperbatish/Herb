// Herb's app worker: keeps a copy of Herb's own pages so the Home Screen app opens instantly and still opens on bad Wi-Fi.
// Only Herb's shell is handled. The proxies (/sj/, /uv/) have their own workers, and games, video and server calls pass straight through.
var V = 'herb-shell-3';
var SHELL = ['/', '/manifest.json', '/offline.html', '/css/herb.css', '/css/desktop.css', '/css/ui-v2.css', '/css/ui-mac.css', '/icons/desktop/icons.json', '/images/coppermessage/icon-512.png', '/images/logo/herb.svg', '/images/logo/icon-180.png', '/images/logo/icon-192.png', '/images/logo/icon-512.png',
  '/js/herb-config.js', '/js/herb-settings.js', '/js/icons.js', '/js/icon-picker.js', '/js/wisp-config.js', '/js/vendor/firebase-app-compat.js', '/js/vendor/firebase-auth-compat.js', '/js/vendor/firebase-database-compat.js',
  '/js/auth.js', '/js/site.js', '/js/cloak.js', '/js/wallpapers.js', '/js/desktop.js', '/js/ui-ab.js', '/js/mac.js', '/js/update.js', '/js/app-mode.js', '/js/account-ui.js', '/js/sync.js', '/js/store.js'];
var SKIP = /^\/(sj|uv|wisp|api|games|epoxy|libcurl|baremux|server|dist\/version\.json|single)(\/|$)/;
var KEEP = /^\/(index\.html|manifest\.json|offline\.html|css\/|js\/|images\/|icons\/|apps\/|copperchat\/)|^\/$/;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^herb-shell-/.test(k) && k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});

// fresh from the server when it answers within a few seconds (so updates arrive at once), otherwise the saved copy
function fresh(req, key, wait) {
  return caches.open(V).then(function (c) {
    var net = fetch(req).then(function (r) { if (r && r.ok && r.type === 'basic') c.put(key, r.clone()); return r; });
    var saved = c.match(key, { ignoreSearch: true });
    return new Promise(function (resolve) {
      var done = false; function finish(r) { if (!done && r) { done = true; resolve(r); } }
      net.then(finish, function () { saved.then(function (s) { if (s) finish(s); else if (!done) { done = true; resolve(null); } }); });
      setTimeout(function () { saved.then(finish); }, wait);   // slow network: use the saved copy (no saved copy: keep waiting for the server)
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET' || req.headers.has('range')) return;
  var u = new URL(req.url); if (u.origin !== location.origin || SKIP.test(u.pathname)) return;
  if (req.mode === 'navigate') {
    if (u.pathname !== '/' && u.pathname !== '/index.html') return;
    e.respondWith(fresh(req, '/', 3500).then(function (r) { return r || caches.match('/offline.html'); }, function () { return caches.match('/offline.html'); }));
    return;
  }
  if (!KEEP.test(u.pathname)) return;
  e.respondWith(fresh(req, u.pathname, 3500).then(function (r) { return r || fetch(req); }));
});

// the page asks for the Home Screen badge to be cleared or set
self.addEventListener('message', function (e) {
  var d = e.data || {}; if (d.type === 'badge' && self.navigator && self.navigator.setAppBadge) { (d.n ? self.navigator.setAppBadge(d.n) : self.navigator.clearAppBadge()).catch(function () {}); }
});
