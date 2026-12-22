// Herb runtime config. Two modes:
//  - hosted (normal): everything uses ordinary relative paths and service workers register directly.
//  - single file (herb.html from `npm run build:single`, or any page opened from file://): pages and data come from a
//    server. Apps that need the proxy's service worker can't run from file://, so they are shown in an <iframe> on the server.
// The server address defaults to DEFAULT_SERVER_URL; the gear in the taskbar overrides it (stored in localStorage, no HTML edit).
(function () {
  // DEFAULT_SERVER_URL serves the pages and catalogs (Firebase Hosting). DEFAULT_API_URL is the Oracle VM that runs Herb AI and Wisp.
  // If you override the server with the gear, that one address is used for everything (pages, /api/herb-ai and /wisp/).
  var DEFAULT_SERVER_URL = 'https://cdn.jsdelivr.net/gh/copperbatish/Herb@main';
  var DEFAULT_API_URL = 'https://129-158-194-64.nip.io';
  var KEY = 'herb.serverUrl';
  // GitHub-hosted data: the main repo holds the code bundles, shows.json, games.json and icons; games live in shard repos named in games.json.
  var CDN_BASE = 'https://cdn.jsdelivr.net/gh/copperbatish/Herb@main', RAW_BASE = 'https://raw.githubusercontent.com/copperbatish/Herb/main';
  var CF_HOST = 'https://herb.copperbat3.workers.dev';   // Cloudflare Worker: the site + games as real pages (see scripts/build-cloudflare.js)
  var VM_HOST_RE = /(^|\.)(nip\.io|sslip\.io|duckdns\.org|twilightparadox\.com|trycloudflare\.com|workers\.dev|edgecompute\.app|fastly\.net|devtunnels\.ms|tunnl\.gg|app\.github\.dev|deno\.dev|vercel\.app|netlify\.app|is-a\.dev)$/i;   // hosts that serve this site AND /api/herb-ai (the VM wearing many trench coats)
  var CDN_JSON = { '/games/games.json': '/games/games.json', '/games/genres.json': '/games/genres.json', '/apps/shows.json': '/shows.json' }, REPO_OF = {};
  // Servers that serve the Herb pages with a service worker (the Wisp VM under each of its names). Every candidate is probed and the first one
  // that really answers (in this order) is used, so the pages keep loading when one address is blocked or down. Settings gear override comes first.
  var PAGE_HOSTS = ['https://cloud-4f3d4.web.app', 'https://cloud-4f3d4.firebaseapp.com', 'https://jgs3td33-8080.use.devtunnels.ms', CF_HOST, 'https://129-158-194-64.nip.io', 'https://lightspeedspeed.duckdns.org', 'https://leweirdlink.twilightparadox.com'];
  function pageHostList() {
    var out = [], seen = {};
    function add(u) { u = clean(u); if (u && !seen[u]) { seen[u] = 1; out.push(u); } }
    add(ls(HKEY));
    // Safari/iPadOS block storage and cookies in a frame from a different address than the page around it, which breaks sign-ins (GeForce NOW).
    // So when this page is itself served by one of Herb's servers, frame its apps from that same address first.
    if (PAGE_HOSTS.indexOf(location.origin) >= 0) add(location.origin);
    PAGE_HOSTS.forEach(add);
    try { JSON.parse(ls('herb.wisp.custom') || '[]').forEach(function (w) { add(String(w).replace(/^ws/, 'http').replace(/\/wisp\/?$/, '')); }); } catch (e) {}   // servers you added yourself
    add(ls('herb.tunnel'));
    try { JSON.parse(ls('herb.tunnels') || '[]').forEach(add); } catch (e) {}   // every quick tunnel the VM has published (tunnels.json)
    return out;
  }
  function probeHost(h) {
    var c = typeof AbortController === 'function' ? new AbortController() : null, t = c && setTimeout(function () { c.abort(); }, 4500);
    return fetch(h + '/uv/sw.js', { cache: 'no-store', signal: c ? c.signal : undefined }).then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (x) { return /importScripts/.test(x); }, function () { return false; }).then(function (ok) { if (t) clearTimeout(t); return ok; });
  }
  var hostPick = null;   // { h, t }
  function pickHost() {
    if (window.HERB_CLONE) {   // a clone's only server is server 6 (the tunnel), which also serves the proxy pages
      if (window.HERB_CLONE_HOST) return Promise.resolve(window.HERB_CLONE_HOST);
      return (window.HerbWisp ? HerbWisp.fetchTunnel() : Promise.resolve(ls('herb.tunnel'))).then(function (u) { return clean(u) || ''; });
    }
    if (hostPick && Date.now() - hostPick.t < 180000) return Promise.resolve(hostPick.h);
    var list = pageHostList();
    return Promise.all(list.map(probeHost)).then(function (oks) {
      for (var i = 0; i < list.length; i++) if (oks[i]) { hostPick = { h: list[i], t: Date.now() }; return list[i]; }
      return list[0];   // none answered: try the first anyway so the browser shows its own error
    });
  }
  var SW_APPS = ['/apps/browser.html', '/apps/vm.html', '/apps/movies.html', '/apps/cloud.html', '/apps/fox.html'], HKEY = 'herb.hostUrl';
  function rootFix(h) { return h.replace(/(\s(?:src|href|action|poster)=["'])\/(?!\/)/gi, '$1' + server() + '/'); }
  // When Herb is already served by a real origin (Firebase Hosting, Dev Tunnel, VM, Fastly), load icons/images/catalogs
  // straight from that origin instead of cdn.jsdelivr.net (which school filters love to block).
  function ownOrigin() { return /^https?:$/.test(location.protocol) && !/jsdelivr\.net$/i.test(location.hostname); }
  function cdnOn() { return window.HERB_CDN === true || (!ownOrigin() && window.HERB_CDN !== false && location.origin !== CF_HOST); }
  var single = window.HERB_SINGLE_FILE === true || location.protocol === 'file:' || !!(window.HERB_CONFIG && window.HERB_CONFIG.serverUrl);
  function ready(fn) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', fn); else fn(); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function clean(u) { u = String(u || '').trim().replace(/\/+$/, ''); return /^https?:\/\/[^\s/]+/i.test(u) ? u : ''; }
  // herb-games.web.app (Herb's old Firebase site) is gone: older saved loader files still name it, so read it as the default
  function legacy(u) { return /^https:\/\/herb-games\.(web\.app|firebaseapp\.com)$/i.test(u) ? '' : u; }
  function server() { return legacy(clean(window.HERB_CONFIG && window.HERB_CONFIG.serverUrl)) || legacy(clean(ls(KEY))) || DEFAULT_SERVER_URL; }
  function top() { try { return window.parent && window.parent !== window ? window.parent.HERB_DATA : null; } catch (e) { return null; } }
  // ---- update check (single-file mode): compare this file's build with the version the server publishes ----
  var lastCheck = 0, asked = false;
  function checkVersion() {
    try { if (window.top !== window && window.top.HerbConfig) return window.top.HerbConfig.checkVersion(); } catch (e) {}
    if (!single || /cdn\.jsdelivr\.net/.test(server()) || !window.HERB_BUILD || asked || Date.now() - lastCheck < 600000) return;
    lastCheck = Date.now();
    var c = typeof AbortController === 'function' ? new AbortController() : null, t = c && setTimeout(function () { c.abort(); }, 5000);
    fetch(server() + '/single/version.json?t=' + Date.now(), c ? { signal: c.signal, cache: 'no-store' } : { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
      if (v && typeof v.version === 'string' && v.version !== window.HERB_BUILD && !asked) { asked = true; askUpdate(v.version); }
    }).catch(function () {}).then(function () { if (t) clearTimeout(t); });
  }
  function askUpdate(remote) {
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font:14px/1.45 system-ui,sans-serif';
    d.innerHTML = '<div style="width:min(92vw,400px);background:#10201a;color:#e8f3ee;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.6)">' +
      '<div style="font-size:18px;font-weight:700;margin-bottom:8px">Update available</div>' +
      '<div style="color:#a9c4b8;margin-bottom:20px">This copy of Herb is out of date. Download the new herb.html and open it to get the latest apps and fixes.</div>' +
      '<div id="hu-msg" style="color:#fca5a5;font-size:12px;margin-bottom:10px;display:none"></div>' +
      '<div style="display:flex;gap:10px;justify-content:flex-end"><button id="hu-later" style="padding:9px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:inherit;cursor:pointer">Later</button>' +
      '<button id="hu-go" style="padding:9px 16px;border-radius:10px;border:0;background:#34d399;color:#04130c;font-weight:700;cursor:pointer">Download update</button></div></div>';
    document.body.appendChild(d);
    d.querySelector('#hu-later').onclick = function () { d.remove(); };
    d.querySelector('#hu-go').onclick = function () {
      var go = d.querySelector('#hu-go'), msg = d.querySelector('#hu-msg'); go.disabled = true; go.textContent = 'Downloading\u2026';
      var url = server() + '/single/herb.html';
      fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'herb.html'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); go.textContent = 'Downloaded'; setTimeout(function () { d.remove(); }, 1200);
      }).catch(function () { msg.style.display = 'block'; msg.textContent = 'Couldn\u2019t download it here. Opening the new version in a tab instead.'; go.disabled = false; go.textContent = 'Download update'; window.open(url, '_blank'); });
    };
  }
  // Apps that need the proxy's service worker are framed from the server. Some browsers (Safari, strict privacy settings) block that
  // for pages embedded on another site, so every such window gets an "open in a new tab" shortcut: in its own tab it always works.
  function openChip() {}   // the "Not loading? Open in a new tab" shortcut was removed
  // Which of Herb's VM/tunnel addresses answer from this network? Pulls live tunnl.gg + Microsoft Dev Tunnel from Firebase RTDB first.
  var RTDB_URLS = [
    ['https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl/url.json', 'herb.tunnl'],
    ['https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel/url.json', 'herb.devtunnel'],
    ['https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', 'herb.tunnel']
  ];
  function probeApi() {
    var c = [], seen = {};
    function add(u) {
      u = clean(u);
      if (!u || seen[u] || /\.(web\.app|firebaseapp\.com)$/i.test(u.replace(/^https?:\/\//, ''))) return;   // Firebase Hosting has no /api/* backend
      seen[u] = 1; c.push(u);
    }
    return Promise.all(RTDB_URLS.map(function (p) {
      return fetch(p[0], { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
        if (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+$/i.test(u)) { ls(p[1], u); return u; }
        return '';
      }).catch(function () { return ''; });
    })).then(function (live) {
      try { if (VM_HOST_RE.test(window.top.location.hostname)) add(window.top.location.origin); } catch (e) {}
      try { if (VM_HOST_RE.test(location.hostname)) add(location.origin); } catch (e) {}
      live.forEach(add);
      add(ls('herb.tunnl')); add(ls('herb.devtunnel')); add(ls('herb.tunnel'));
      try { JSON.parse(ls('herb.tunnels') || '[]').forEach(add); } catch (e) {}
      PAGE_HOSTS.forEach(add); add(DEFAULT_API_URL);
      return Promise.all(c.map(function (h) {
        var ac = typeof AbortController === 'function' ? new AbortController() : null, t = ac && setTimeout(function () { ac.abort(); }, 4500);
        return fetch(h + '/deployed.json', { cache: 'no-store', headers: { 'X-Tunnel-Skip-AntiPhishing-Page': 'true' }, signal: ac ? ac.signal : undefined })
          .then(function (r) { return r.ok; }, function () { return false; })
          .then(function (ok) { if (t) clearTimeout(t); return ok; });
      })).then(function (oks) { for (var i = 0; i < c.length; i++) if (oks[i]) { ls('herb.apibase', c[i]); return c[i]; } return ''; });
    });
  }
  function blobFrame(frame, url) {
      fetch(url).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (h) {
        frame.src = URL.createObjectURL(new Blob([rootFix(h)], { type: 'text/html' }));
      }).catch(function () { frame.srcdoc = '<body style="margin:0;background:#0b1c15;color:#fca5a5;font:14px system-ui;display:flex;align-items:center;justify-content:center;height:100vh">Couldn\u2019t load this app from GitHub.</body>'; });
  }
  var C = window.HerbConfig = {
    checkVersion: checkVersion,
    single: single, DEFAULT_SERVER_URL: DEFAULT_SERVER_URL,
    serverUrl: function () { return server(); },
    setServer: function (u) { var c = clean(u); ls(KEY, c || null); return server(); },
    // hosted: '/api/herb-ai' stays relative; single file: becomes <server>/api/herb-ai
    url: function (path) { return single ? server() + path : path; },
    // Herb AI and Wisp live on the VM. A page served by the VM uses its own address; every other host (jsDelivr loader, Cloudflare, a local file) uses the VM.
    // Herb AI, Wisp and the cloud-gaming API live on Herb's own servers. Use, in order: an address you set; the address of the page Herb is running in
    // (same-origin, always reachable if the page loaded); the last address that answered a probe; the built-in default.
    apiBase: function () {
      var o = clean(ls(KEY)); if (o && !/cdn\.jsdelivr\.net/.test(o)) return o;
      if (!single && VM_HOST_RE.test(location.hostname)) return '';
      try { if (VM_HOST_RE.test(window.top.location.hostname)) return window.top.location.origin; } catch (e) {}   // apps inlined into the loader page
      var saved = clean(ls('herb.apibase'));
      if (saved && !/\.(web\.app|firebaseapp\.com)$/i.test(saved.replace(/^https?:\/\//, ''))) return saved;
      return clean(ls('herb.tunnl')) || clean(ls('herb.devtunnel')) || clean(ls('herb.tunnel')) || DEFAULT_API_URL;
    },
    probeApi: probeApi,
    api: function () { return C.apiBase() + '/api/herb-ai'; },
    // Wisp: hosted uses this page's own host, single file uses the configured server
    wisp: function () { var b = C.apiBase() || location.origin; return b.replace(/^http/, 'ws') + '/wisp/'; },
    // JSON catalogs: the single-file build embeds shows.json; otherwise fetch it (cross-origin works because the server sends CORS headers)
    json: function (path) {
      var d = (window.HERB_DATA || top() || {})[path], urls = [];
      checkVersion();
      if (ownOrigin()) urls.push(path);
      if (cdnOn() && CDN_JSON[path]) { var cp = CDN_JSON[path]; urls.push(RAW_BASE + cp, CDN_BASE + cp); }
      else if (CDN_JSON[path]) { urls.push(RAW_BASE + CDN_JSON[path]); }
      urls.push(C.url(path));
      return urls.reduce(function (p, u) {
        return p.catch(function () { return fetch(u, single ? { cache: 'no-store' } : {}).then(function (r) { if (!r.ok) throw 0; return r.json(); }); });
      }, Promise.reject()).then(function (j) { if (path === '/games/games.json' && Array.isArray(j)) j.forEach(function (g) { if (g.repo) REPO_OF[g.file] = g.repo; }); return j; })
        .catch(function (e) { if (single && d) return d; throw e; });
    },
    // Static files that live on GitHub (served by jsDelivr, raw.githubusercontent.com as the backup) instead of the Firebase server.
    // jsDelivr serves .html as text/plain: fetch the page, point its root-relative links at the CDN, open it from a blob: URL.
    // A Herb page inside the launcher (herb.svg / herb.html on jsDelivr). Load it from a real Herb server address when one answers
    // (no blob: pages, so the launcher works when saved to the Home Screen, like the clones'); jsDelivr + blob only as the fallback.
    htmlFrame: function (frame, url) {
      var path = url.indexOf(server()) === 0 ? url.slice(server().length) : url.replace(/^https?:\/\/[^/]+/, '');
      pickHost().then(function (host) { if (!host || /cdn\.jsdelivr\.net/.test(host)) throw 0; frame.removeAttribute('srcdoc'); frame.src = host + path; openChip(frame, host + path); })
        .catch(function () { blobFrame(frame, url); });
    },
    blobFrame: function (frame, url) { blobFrame(frame, url); },
    pageHost: pickHost, pageHosts: pageHostList,
    cdn: cdnOn,
    asset: function (path) { return cdnOn() ? RAW_BASE + path : path; },
    // jsDelivr serves .html as text/plain, so a game is downloaded as text and opened from a blob: URL.
    gameFrame: function (frame, file) {
      if (window.HERB_CLONE) { if (HERB_CLONE.ownGames && /^https?:$/.test(location.protocol)) { frame.removeAttribute('srcdoc'); frame.src = '/games/' + encodeURIComponent(file); return; } return C.gameFromGitHub(frame, file); }   // clones: games from their own address (which fetches them from GitHub), never Herb's
      var enc0 = encodeURIComponent(file);
      probeHost(CF_HOST).then(function (ok) {
        if (ok) { frame.removeAttribute('srcdoc'); frame.src = CF_HOST + '/games/' + enc0; return; }   // real page, real address
        C.gameFromGitHub(frame, file);
      });
    },
    gameFromGitHub: function (frame, file) {
      // <base> only at a real <head> (one that comes before any script — some games have "<head>" inside script strings), else right after the doctype
      function addBase(html, dir) {
        if (/<base\s/i.test(html)) return html; var tag = '<base href="' + dir + '">', m = /<head(\s[^>]*)?>/i.exec(html), sc = html.search(/<script/i);
        if (m && (sc < 0 || m.index < sc)) return html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length);
        var d = /^\s*<!doctype[^>]*>/i.exec(html); return d ? d[0] + tag + html.slice(d[0].length) : tag + html;
      }
      frame.srcdoc = '<body style="margin:0;background:#0b1c15;color:#cde7dc;font:14px system-ui;display:flex;align-items:center;justify-content:center;height:100vh">Loading game\u2026</body>';
      C.json('/games/games.json').catch(function () {}).then(function () {
        var repo = REPO_OF[file] || 'copperbatish/Herb', enc = encodeURIComponent(file);
        var api = C.apiBase();
        var urls = [api ? api + '/games/' + enc : '', 'https://raw.githubusercontent.com/' + repo + '/main/games/' + enc, 'https://cdn.jsdelivr.net/gh/' + repo + '@main/games/' + enc, server() + '/games/' + enc].filter(Boolean);
        // the game's own files (wasm, sounds, the Flash player…) sit next to it on the VM or GitHub
        var baseDir = api ? api + '/games/' : 'https://raw.githubusercontent.com/' + repo + '/main/games/';
        return urls.reduce(function (p, u) { return p.catch(function () { return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.text(); }); }); }, Promise.reject())
          .then(function (html) { return window.HERB_NO_GAME_BASE ? html : addBase(html, baseDir); });
      }).then(function (html) { frame.removeAttribute('srcdoc'); frame.src = URL.createObjectURL(new Blob([html], { type: 'text/html' })); })
        .catch(function () { frame.srcdoc = '<body style="margin:0;background:#0b1c15;color:#fca5a5;font:14px system-ui;display:flex;align-items:center;justify-content:center;height:100vh">Couldn\u2019t load this game from GitHub.</body>'; });
    },
    // Apps are inlined in the single-file build; anything else (proxy, games, ...) is framed from the server.
    setFrame: function (frame, src) {
      var gm = cdnOn() && src.match(/^\/games\/([^\/?]+\.html)$/);
      if (gm) { C.gameFrame(frame, decodeURIComponent(gm[1])); return; }
      if (!single) { frame.src = src; return; }
      var path = src.split('?')[0], qs = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '', apps = window.HERB_APPS || {};
      if (apps[path]) {
        var pre = '<script>window.__herbIsApp=true<\/script>' + (window.HERB_SHIM ? '<script>' + window.HERB_SHIM + '<\/script>' : '') + '<script>window.HERB_QS=' + JSON.stringify(qs) + ';window.HERB_SINGLE_FILE=true;window.HERB_CONFIG={serverUrl:' + JSON.stringify(server()) + '}<\/script>';
        frame.srcdoc = rootFix(apps[path]).replace(/<head[^>]*>/i, function (m) { return m + '<base href="' + server() + '/">' + pre; });
      } else if (SW_APPS.indexOf(path) >= 0) {   // proxy apps need a real origin for their service worker; a CDN can't give them one
        frame.srcdoc = '<body style="margin:0;background:#0b1c15;color:#cde7dc;font:14px system-ui;display:flex;align-items:center;justify-content:center;height:100vh">Finding a server\u2026</body>';
        pickHost().then(function (host) { var s2 = window.HERB_CLONE ? src + (src.indexOf('?') < 0 ? '?' : '&') + 'clone=' + HERB_CLONE.id : src; frame.removeAttribute('srcdoc'); frame.src = host + s2; openChip(frame, host + s2); });
      } else if (/cdn\.jsdelivr\.net/.test(server())) { C.htmlFrame(frame, server() + path + qs); }
      else { frame.src = server() + src; checkVersion(); openChip(frame, server() + src); }
    },
  };
  if (single && !window.HERB_BASE_DONE) {   // root-relative images/fonts resolve against the server
    window.HERB_BASE_DONE = true;
    try { var bs = document.createElement('base'); bs.href = server() + '/'; (document.head || document.documentElement).insertBefore(bs, (document.head || document.documentElement).firstChild); } catch (e) {}
  }
  if (single && window === window.top && window.HERB_BUILD) ready(function () { setTimeout(checkVersion, 2500); });
  if (!window.HERB_CLONE) ready(function () { setTimeout(probeApi, 1500); });   // learn which of Herb's addresses this network can reach
  // settings gear (shell only, single-file mode)
  if (single) ready(function () {   // only the shell has #tbtray, so app frames skip this
    var tray = document.getElementById('tbtray'); if (!tray) return;
    var b = document.createElement('button'); b.className = 'tray'; b.id = 'srvgear'; b.title = 'Proxy host for browser/movies/VM';
    b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
    b.onclick = function () {
      var v = prompt('Preferred server for the browser, movies, VM and Firefox apps. It is tried first; the others are used if it is down.\nLeave empty to let Herb choose.', ls(HKEY) || '');
      if (v === null) return;
      if (v.trim() && !clean(v)) { alert('That doesn\u2019t look like a web address. Use something like https://example.com'); return; }
      ls(HKEY, clean(v) || null); (window.herbReload || function () { location.reload(); })();
    };
    tray.insertBefore(b, tray.firstChild);
  });
})();
