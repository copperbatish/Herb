// Herb as a Home Screen app: an offline copy of Herb (sw.js), the install card, the app badge, full-screen polish,
// and a notice when Herb's server has moved to a new address (the Home Screen icon is tied to the old one).
(function () {
  if (window.top !== window || location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  if (window.HERB_SINGLE_FILE === true || window.HERB_CLONE) return;
  var root = document.documentElement, LS = 'herb.app.', ios = /iP(ad|hone|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  var standalone = navigator.standalone === true; try { standalone = standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; } catch (e) {}
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(LS + k); localStorage.setItem(LS + k, v); } catch (e) {} return null; }

  // 1. the app worker (offline copy, instant start)
  if ('serviceWorker' in navigator) addEventListener('load', function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); });

  // 2. Home Screen badge: set when an update is waiting, cleared when Herb opens
  function badge(n) {
    try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {}
    try { var c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ type: 'badge', n: n || 0 }); } catch (e) {}
  }
  badge(0);

  // 3. full-screen polish when opened from the Home Screen
  var css = document.createElement('style');
  css.textContent =
    'html.herb-app,html.herb-app body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent}' +
    'html.herb-app #taskbar,html.herb-app #topbar,html.herb-app #icons{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
    '#herb-app-card{position:fixed;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:2147482999;width:min(340px,calc(100vw - 32px));padding:16px;border-radius:18px;' +
    'background:rgba(14,26,21,.94);color:#eaf4ef;border:1px solid rgba(52,211,153,.32);box-shadow:0 18px 44px rgba(0,0,0,.5);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);' +
    'font:14px/1.4 -apple-system,system-ui,sans-serif;animation:herbAppIn .35s cubic-bezier(.2,.9,.3,1.2)}' +
    '@keyframes herbAppIn{from{opacity:0;transform:translateY(16px) scale(.97)}}' +
    '#herb-app-card .h{display:flex;gap:12px;align-items:center}#herb-app-card img{width:46px;height:46px;border-radius:12px;flex:none}#herb-app-card b{font-size:15.5px;display:block}' +
    '#herb-app-card p{color:#8aa39a;font-size:13px;margin:2px 0 0}#herb-app-card ol{margin:12px 0 0;padding-left:20px;color:#cfe3da;font-size:13.5px}#herb-app-card li{margin:4px 0}' +
    '#herb-app-card li b{font-size:inherit;display:inline}#herb-app-card .k{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:rgba(255,255,255,.1);vertical-align:-5px;margin:0 2px}' +
    '#herb-app-card .r{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}#herb-app-card button{border:0;border-radius:10px;padding:8px 14px;font:600 13.5px system-ui;cursor:pointer}' +
    '#herb-app-card .y{background:#34d399;color:#03110a}#herb-app-card .n{background:rgba(255,255,255,.08);color:inherit}';
  document.head.appendChild(css);
  if (standalone) root.classList.add('herb-app');

  var SHARE = '<span class="k"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/></svg></span>';
  var card = null;
  function show(html, onYes) {
    if (card) card.remove();
    card = document.createElement('div'); card.id = 'herb-app-card'; card.innerHTML = html; document.body.appendChild(card);
    card.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var yes = b.classList.contains('y'); if (yes && onYes) onYes(); else if (!yes) close(); };
  }
  function close() { if (card) card.remove(); card = null; }
  function head(t, s) { return '<div class="h"><img src="/images/logo/icon-180.png" alt=""><div><b>' + t + '</b><p>' + s + '</p></div></div>'; }

  // 4. "Add Herb to your Home Screen" (not when it already is one; asked again after two weeks at most)
  var deferred = null;
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; });
  function offerInstall() {
    if (standalone || Date.now() - (+ls('asked') || 0) < 14 * 864e5) return;
    var later = function () { ls('asked', String(Date.now())); close(); };
    if (deferred) {
      show(head('Install Herb', 'Its own window and icon, opens instantly.') + '<div class="r"><button class="n">Not now</button><button class="y">Install</button></div>',
        function () { deferred.prompt(); deferred.userChoice.then(later, later); deferred = null; });
    } else if (ios) {
      show(head('Put Herb on your Home Screen', 'Full screen, its own icon, opens even on bad Wi-Fi.') +
        '<ol><li>Tap Share ' + SHARE + ' at the top of Safari</li><li>Tap <b>Add to Home Screen</b></li><li>Tap <b>Add</b></li></ol><div class="r"><button class="n">Not now</button></div>');
    } else return;
    card.querySelector('.n').onclick = later;
  }
  setTimeout(offerInstall, 9000);

  // 5. badges on iPad need notifications allowed once (asked from a tap, only in the Home Screen app)
  if (standalone && window.Notification && Notification.permission === 'default' && !ls('badgeAsked')) setTimeout(function () {
    show(head('Turn on the Herb badge?', 'A dot on Herb’s icon when an update is ready.') + '<div class="r"><button class="n">No thanks</button><button class="y">Turn on</button></div>',
      function () { ls('badgeAsked', '1'); Notification.requestPermission().catch(function () {}).then(close); });
    card.querySelector('.n').onclick = function () { ls('badgeAsked', '1'); close(); };
  }, 12000);

  // 6. this address is an old server address: point to the new one
  if (/\.trycloudflare\.com$/.test(location.hostname)) setTimeout(function () {
    fetch('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (u) {
      if (u && typeof u === 'object') u = u.url;
      if (typeof u !== 'string' || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(u) || u === location.origin) return;
      return fetch(u + '/manifest.json', { cache: 'no-store', mode: 'no-cors' }).then(function () {
        show(head('Herb has a new address', standalone ? 'Open it and add it to your Home Screen again, so the icon keeps working.' : 'This address will stop working soon.') +
          '<div class="r"><button class="n">Later</button><button class="y">Open new address</button></div>', function () { location.href = u + '/'; });
      });
    }).catch(function () {});
  }, 5000);

  window.HerbApp = { standalone: standalone, badge: badge, offerInstall: function () { ls('asked', '0'); offerInstall(); } };
})();
