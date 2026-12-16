// Builds the Messages and App Store "stable launchers": messages.svg and appstore.svg (top of the repo, so jsDelivr serves them:
//   https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/messages.svg?c=<copy ID>
// Why: an app installed straight from a quick tunnel is stuck to that tunnel's name, and its sign-in and saved data live under that name too,
// so every tunnel switch wipes them. The launcher sits at jsDelivr's address (which never changes), finds whichever tunnel is alive, downloads the app
// from it and runs it right there, so everything it saves stays put. The less safe way (installing straight from the tunnel) still exists as the other choice.
// The app's own copy check (js/copies.js) still runs: the copy ID travels in the launcher's link and is handed to the app.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const APPS = [
  { id: 'messages', file: 'messages.svg', name: 'Messages', page: '/apps/coppermessage', marker: '<title>Messages</title>', color: '#0a84ff', icon: '/images/coppermessage/icon-180.png' },
  { id: 'store', file: 'appstore.svg', name: 'App Store', page: '/apps/homestore', marker: '<title>App Store</title>', color: '#0a84ff', icon: '/images/cloud/appstore-180.png' },
];
const svgSafe = (h) => JSON.stringify(h).replace(/\]\]>/g, ']]\\u003e').replace(/</g, '\\u003c');

// the page that lives inside the SVG (a srcdoc frame: a normal HTML page, sharing jsDelivr's storage)
const launcher = (A) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;height:100%;background:#000;color:#fff;font:16px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
#ui{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center}.b{width:min(380px,100%)}h1{font-size:24px;margin:0 0 8px}p{color:#a1a1a8;margin:0 0 16px}
button{width:100%;padding:13px;border:0;border-radius:12px;background:${A.color};color:#fff;font-weight:600;font-size:16px;font-family:inherit;margin-top:8px}button.alt{background:#2c2c2e}
ol{text-align:left;background:#1c1c1e;border-radius:14px;padding:12px 14px 12px 34px;margin:0 0 14px;color:#fff}li{margin:6px 0}.id{font:13px ui-monospace,Menlo,monospace;color:#8e8e93;margin-top:12px}.sp{width:26px;height:26px;border:3px solid #333;border-top-color:#fff;border-radius:50%;margin:0 auto 14px;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}</style></head>
<body><div id="ui"><div class="b"><div class="sp"></div><p>Starting ${A.name}…</p></div></div>
<script>
(function () {
  var APP = ${JSON.stringify({ id: A.id, name: A.name, page: A.page, marker: A.marker, icon: 'https://cdn.jsdelivr.net/gh/copperbatish/Herb@main' + A.icon })}, QS = new URLSearchParams(__QS__);
  var ID_RE = /^(12|30|20|25|32)-\\d{4}-\\d{4}$/, QT = /^https:\\/\\/[a-z0-9.-]+\\.(trycloudflare\\.com|edgecompute\\.app|fastly\\.net|devtunnels\\.ms|app\\.github\\.dev|deno\\.dev|vercel\\.app|netlify\\.app|sslip\\.io|is-a\\.dev)$/i, VM = ['https://jgs3td33-8080.use.devtunnels.ms', 'https://129-158-194-64.nip.io', 'https://129-158-194-64.sslip.io', 'https://lightspeedspeed.duckdns.org', 'https://leweirdlink.twilightparadox.com'];
  var CID = ID_RE.test(QS.get('c') || '') ? QS.get('c') : '', ui = document.getElementById('ui');
  var local = false; try { local = /^(localhost|127\\.0\\.0\\.1)$/.test(parent.location.hostname); } catch (e) {}   // a local test copy may use a local server; the real one never does
  var OK = function (u) { return QT.test(u) || VM.indexOf(u) >= 0 || (local && /^http:\\/\\/localhost:\\d+$/.test(u)); };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function screen(h) { ui.innerHTML = '<div class="b">' + h + '</div>'; }
  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (QS.get('wc') === '1' && apple) standalone = true;   // opened from a Home Screen icon that a profile put there

  // ---- servers ----
  // Herb numbers its servers by position: 1-5 are the VM's fixed addresses, 6 is the ORIGINAL quick tunnel, 7 and up are the other tunnels.
  // Server 6 stays in Herb's list but is never used for Messages or the App Store, so it is skipped here. The rest can be picked.
  function jget(k, d) { try { var v = JSON.parse(ls(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function all() { return jget('herb.tunnels', []).filter(OK); }
  function skipped() { return jget('herb.launch.skip', []); }
  function usable() { var sk = skipped(); return all().filter(function (u) { return sk.indexOf(u) < 0; }); }
  function num(u) { var a = all(), i = a.indexOf(u); return i < 0 ? '?' : String(6 + i); }
  function timed(url, ms) { var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms); return fetch(url, { cache: 'no-store', signal: c.signal }).then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r; }); }
  // learn the current tunnel list: the database holds one tunnel's address; any tunnel (or the VM's own names) can then say where the rest are
  function discover() {
    var from = [], orig = [];
    return timed('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', 4000).then(function (r) { return r.json(); }).then(function (u) { if (typeof u === 'string' && OK(u)) { from.push(u); } }).catch(function () {})
      .then(function () { return from.concat(all(), VM); })
      .then(function (hosts) { return hosts.reduce(function (p, h) { return p.catch(function () { return timed(h + '/tunnels.json', 4000).then(function (r) { return r.json(); }); }); }, Promise.reject(0)); })
      .then(function (j) { var a = ((j && j.urls) || []).filter(OK).slice(0, 8); if (j && j.primary && OK(j.primary)) orig.push(j.primary); if (a.length) { ls('herb.tunnels', JSON.stringify(a)); } ls('herb.launch.skip', JSON.stringify(orig)); return usable(); }).catch(function () { return usable(); });
  }
  // start the candidates a little apart and take whichever answers with the real thing first
  function firstOk(list, page, marker) {
    return new Promise(function (ok, no) {
      var left = list.length, done = false; if (!left) return no(0);
      list.forEach(function (t, i) { setTimeout(function () {
        if (done) { return; }
        timed(t + page, 8000).then(function (r) { return r.text(); }).then(function (html) { if (marker && html.indexOf(marker) < 0) throw 0; if (!done) { done = true; ok({ t: t, html: html }); } })
          .catch(function () { if (!done && --left === 0) no(0); });
      }, i * 1200); });
    });
  }
  // your pick first (if it is alive), then the one that worked last time, then the rest
  function order(list) {
    var pick = ls('herb.launch.pick') || '', last = ls('herb.launch.last') || '', first = [];
    if (pick && list.indexOf(pick) >= 0) first.push(pick); else if (last && list.indexOf(last) >= 0) first.push(last);
    return first.concat(list.filter(function (x) { return first.indexOf(x) < 0; }));
  }
  function find(page, marker) { page = page || APP.page; marker = marker === undefined ? APP.marker : marker; return firstOk(order(usable()), page, marker).catch(function () { return discover().then(function (l) { return firstOk(order(l), page, marker); }); }); }

  function picker(back) {
    var pick = ls('herb.launch.pick') || '', sk = skipped(), a = all();
    var rows = a.map(function (u) { var skip = sk.indexOf(u) >= 0, on = pick === u;
      return '<button class="' + (on ? '' : 'alt') + '" data-u="' + esc(u) + '"' + (skip ? ' disabled style="opacity:.4"' : '') + '>Server ' + (6 + a.indexOf(u)) + (skip ? ' (not used for apps)' : '') + (on ? ' ✓' : '') + '</button>'; }).join('');
    screen('<h1>Choose a server</h1><p>' + esc(APP.name) + ' will use the one you pick, and switch by itself if it goes down.</p><button class="' + (pick ? 'alt' : '') + '" data-u="">Automatic' + (pick ? '' : ' ✓') + '</button>' + rows + '<button class="alt" id="bk" style="margin-top:16px">Back</button>');
    ui.onclick = function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; if (b.id === 'bk') { ui.onclick = null; return back(); } ls('herb.launch.pick', b.getAttribute('data-u') || ''); picker(back); };
  }

  function run(r) {
    ls('herb.launch.last', r.t);
    // The app runs HERE (same address as the launcher, so its saved data stays when the tunnel changes); its files come from the tunnel it was found on.
    var inject = '<base href="' + r.t + '/"><script>window.__LAUNCHER=1;window.__COPY_ID=' + JSON.stringify(CID) + ';window.__TUNNEL_BASE=' + JSON.stringify(r.t) + ';<\\/script>';
    var html = r.html.replace(/<head[^>]*>/i, function (m) { return m + inject; });
    document.open(); document.write(html); document.close();
  }
  function fail() {
    screen('<h1>Can’t reach ' + esc(APP.name) + '</h1><p>None of the servers answered. Check your connection and try again.</p><button id="again">Try again</button><button class="alt" id="srv">Choose a server</button>');
    document.getElementById('again').onclick = start; document.getElementById('srv').onclick = function () { picker(fail); };
  }
  function needId() {
    screen('<h1>' + esc(APP.name) + '</h1><p>This link has no copy ID, so it can’t be used. Use the link you were given.</p><p style="font-size:12px;color:#8e8e93">address ' + esc((function () { try { return (parent.location.pathname + parent.location.search).slice(0, 80); } catch (e) { return QS.toString().slice(0, 80); } })()) + '</p>');
  }
  function start() {
    if (!CID) return needId();
    var pick = ls('herb.launch.pick') || '';
    screen('<div class="sp"></div><p>Starting ' + esc(APP.name) + '…</p><p style="font-size:13px">' + (pick ? 'Server ' + num(pick) : 'Automatic server') + ' · <a href="#" id="chg" style="color:#0a84ff">Change</a></p>');
    var chosen = false; document.getElementById('chg').onclick = function (e) { e.preventDefault(); chosen = true; picker(start); };
    // the app waits a moment, so the Change link can actually be tapped
    Promise.all([find(), new Promise(function (ok) { setTimeout(ok, QS.has('fast') ? 0 : 1300); })]).then(function (x) { if (!chosen) run(x[0]); }, function () { if (!chosen) fail(); });
  }

  // ---- adding it to the Home Screen with a proper icon ----
  // An .svg page can't carry its own Home Screen icon, so Herb's profile builder (apps/profile.html) is used: it makes a Home Screen icon with this
  // picture and name that opens THIS launcher link, full screen. It's one tap, then Settings > Profile Downloaded > Install.
  function launcherUrl() { var l; try { l = parent.location; } catch (e) { return ''; } return l.origin + l.pathname + '?c=' + encodeURIComponent(CID) + (QS.get('n') ? '&n=' + encodeURIComponent(QS.get('n')) : ''); }
  function b64url(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); }
  function iconData() { return fetch(APP.icon, { cache: 'force-cache' }).then(function (r) { return r.blob(); }).then(function (b) { return new Promise(function (ok) { var f = new FileReader(); f.onload = function () { ok(String(f.result)); }; f.readAsDataURL(b); }); }).catch(function () { return ''; }); }
  function profile(btn, msg) {
    btn.disabled = true; msg.textContent = 'Getting things ready…';
    iconData().then(function (icon) {
      var profBase = (function () { try { return parent.location.href.replace(/[^/?#]*([?#].*)?$/, '').replace(/\/$/, ''); } catch (e) { return 'https://copperchat-4cb91.web.app'; } })();
      var a = [{ n: QS.get('n') || APP.name, u: launcherUrl(), i: icon }], go = profBase + '/profile.svg#a=' + b64url(a);   // works from Oracle bucket, Firebase, or jsDelivr
      try { top.location.href = go; } catch (e) { location.href = go; }
    });
  }

  // opened in a browser tab: check the key FIRST, then show how to put it on the Home Screen (the same link, with the copy ID in it)
  function install() {
    if (!CID) { screen('<h1>' + esc(APP.name) + '</h1><p style="color:#ff6961">This link has no copy ID, so it can’t be added. Use the link you were given.</p>'); return; }
    screen('<div class="sp"></div><p>Checking this link…</p>');
    find('/api/copies/info?app=' + APP.id + '&id=' + encodeURIComponent(CID), '').then(function (r) {
      var st = ''; try { st = JSON.parse(r.html).state; } catch (e) {}
      if (st === 'banned' || st === 'dead' || st === 'unknown') { screen('<h1>' + esc(APP.name) + '</h1><p style="color:#ff6961">' + (st === 'banned' ? 'This link has been banned.' : 'This link isn’t valid any more. Ask for a new one.') + '</p>'); return; }
      steps();
    }, function () { screen('<h1>' + esc(APP.name) + '</h1><p style="color:#ff6961">Can’t reach the server to check this link. Try again in a minute.</p><button id="again">Try again</button>'); document.getElementById('again').onclick = install; });
  }
  function steps() {
    screen('<h1>' + esc(APP.name) + '</h1><p>Add it to your Home Screen, then open it from there.</p>' +
      (CID ? (apple ? '<button id="pf">Add with the ' + esc(APP.name) + ' icon</button><div id="pm" style="font-size:13px;color:#8e8e93;min-height:18px;margin:6px 0 10px"></div>' : '') +
        '<p style="margin-top:6px">Or the plain way:</p><ol>' + (apple ? '<li>Tap the <b>Share</b> button in Safari’s toolbar.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>' + esc(APP.name) + '</b> from your Home Screen.</li>' : '<li>On an iPad or iPhone, open this page in <b>Safari</b>.</li><li>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</li>') + '</ol>' +
        '<div class="id">Your copy ID: ' + esc(CID) + '</div>' : '<p style="color:#ff6961">This link has no copy ID. Use the link you were given.</p>') +
      '<button class="alt" id="skip">Open it here anyway</button>');
    if (document.getElementById('pf')) document.getElementById('pf').onclick = function () { profile(this, document.getElementById('pm')); };
    document.getElementById('skip').onclick = function () { start(); };
  }
  if (!standalone && !QS.has('go')) install(); else start();
})();
<\/script></body></html>`;

for (const A of APPS) {
  const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><title>' + A.name + '</title>\n<link xmlns="http://www.w3.org/1999/xhtml" rel="apple-touch-icon" href="https://cdn.jsdelivr.net/gh/copperbatish/Herb@main' + A.icon + '"/><link xmlns="http://www.w3.org/1999/xhtml" rel="icon" href="https://cdn.jsdelivr.net/gh/copperbatish/Herb@main' + A.icon + '"/>\n<foreignObject x="0" y="0" width="100%" height="100%" id="fo"></foreignObject>\n<script><![CDATA[\n' +
    '(function(){var H=' + svgSafe(launcher(A)) + ',done=false;\n' +
    '// the launcher runs in an HTML frame (srcdoc) inside the SVG: an SVG document has no HTML body, but a srcdoc frame is a normal page with working storage. Same trick as herb.svg.\n' +
    'var n=(new URLSearchParams(location.search).get("n")||"").slice(0,40);if(n)document.title=n;\n' +
    'function frame(){if(done)return;done=true;var N="http://www.w3.org/1999/xhtml",f=document.createElementNS(N,"iframe");f.setAttribute("style","border:0;position:fixed;inset:0;width:100%;height:100%;background:#000");f.setAttribute("allow","fullscreen; clipboard-read; clipboard-write; autoplay; microphone; camera");' +
    'f.srcdoc=H.split("__QS__").join(JSON.stringify(location.search).replace(/</g,"\\\\u003c"));document.getElementById("fo").appendChild(f);}\nframe();\n})();\n]]></script></svg>\n';
  fs.writeFileSync(path.join(ROOT, A.file), svg);
  console.log('wrote', A.file, Math.round(svg.length / 1024) + ' KB');
}
