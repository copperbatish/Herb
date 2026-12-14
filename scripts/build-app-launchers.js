// Builds the Messages and App Store "stable launchers": messages.svg and appstore.svg (top of the repo, so jsDelivr serves them:
//   https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/messages.svg?c=<copy ID>
// Why: an app installed straight from a quick tunnel is stuck to that tunnel's name, and its sign-in and saved data live under that name too,
// so every tunnel switch wipes them. The launcher sits at jsDelivr's address (which never changes), finds whichever tunnel is alive, downloads the app
// from it and runs it right there, so everything it saves stays put. The less safe way (installing straight from the tunnel) still exists as the other choice.
// The app's own copy check (js/copies.js) still runs: the copy ID travels in the launcher's link and is handed to the app.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const APPS = [
  { id: 'messages', file: 'messages.svg', name: 'Messages', page: '/apps/coppermessage', marker: '<title>Messages</title>', color: '#0a84ff' },
  { id: 'store', file: 'appstore.svg', name: 'App Store', page: '/apps/homestore', marker: '<title>App Store</title>', color: '#0a84ff' },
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
  var APP = ${JSON.stringify({ id: A.id, name: A.name, page: A.page, marker: A.marker })}, QS = new URLSearchParams(__QS__);
  var ID_RE = /^(12|30|20|25|32)-\\d{4}-\\d{4}$/, QT = /^https:\\/\\/[a-z0-9-]+\\.trycloudflare\\.com$/, VM = ['https://129-158-194-64.nip.io', 'https://lightspeedspeed.duckdns.org', 'https://leweirdlink.twilightparadox.com'];
  var CID = ID_RE.test(QS.get('c') || '') ? QS.get('c') : '', ui = document.getElementById('ui');
  var local = false; try { local = /^(localhost|127\\.0\\.0\\.1)$/.test(parent.location.hostname); } catch (e) {}   // a local test copy may use a local server; the real one never does
  var OK = function (u) { return QT.test(u) || VM.indexOf(u) >= 0 || (local && /^http:\\/\\/localhost:\\d+$/.test(u)); };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function screen(h) { ui.innerHTML = '<div class="b">' + h + '</div>'; }
  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function cached() { try { var a = JSON.parse(ls('herb.tunnels') || '[]'); return Array.isArray(a) ? a.filter(OK) : []; } catch (e) { return []; } }
  function timed(url, ms) { var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms); return fetch(url, { cache: 'no-store', signal: c.signal }).then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r; }); }
  // learn the current tunnel list: the database holds the first tunnel's address; any tunnel (or the VM's own names) can then say where the rest are
  function discover() {
    var from = [];
    return timed('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', 4000).then(function (r) { return r.json(); }).then(function (u) { if (typeof u === 'string' && OK(u)) from.push(u); }).catch(function () {})
      .then(function () { return from.concat(cached(), VM); })
      .then(function (hosts) { return hosts.reduce(function (p, h) { return p.catch(function () { return timed(h + '/tunnels.json', 4000).then(function (r) { return r.json(); }); }); }, Promise.reject(0)); })
      .then(function (j) { var a = ((j && j.urls) || []).filter(OK).slice(0, 8); if (a.length) ls('herb.tunnels', JSON.stringify(a)); return a; }).catch(function () { return []; });
  }
  // start the candidates a little apart and take whichever answers with the real app first
  function firstOk(list) {
    return new Promise(function (ok, no) {
      var left = list.length, done = false; if (!left) return no(0);
      list.forEach(function (t, i) { setTimeout(function () {
        if (done) { return; }
        timed(t + APP.page, 8000).then(function (r) { return r.text(); }).then(function (html) { if (html.indexOf(APP.marker) < 0) throw 0; if (!done) { done = true; ok({ t: t, html: html }); } })
          .catch(function () { if (!done && --left === 0) no(0); });
      }, i * 1200); });
    });
  }
  function order(list) { var last = ls('herb.launch.last'); return (last && OK(last) ? [last] : []).concat(list.filter(function (x) { return x !== last; })); }
  function find() { return firstOk(order(cached())).catch(function () { return discover().then(function (l) { return firstOk(order(l)); }); }); }

  function run(r) {
    ls('herb.launch.last', r.t);
    // The app runs HERE (same address as the launcher, so its saved data stays when the tunnel changes); its files come from the tunnel it was found on.
    var inject = '<base href="' + r.t + '/"><script>window.__LAUNCHER=1;window.__COPY_ID=' + JSON.stringify(CID) + ';window.__TUNNEL_BASE=' + JSON.stringify(r.t) + ';<\\/script>';
    var html = r.html.replace(/<head[^>]*>/i, function (m) { return m + inject; });
    document.open(); document.write(html); document.close();
  }
  function fail() {
    screen('<h1>Can’t reach ' + esc(APP.name) + '</h1><p>None of the servers answered. Check your connection and try again.</p><button id="again">Try again</button>');
    document.getElementById('again').onclick = start;
  }
  function needId() {
    screen('<h1>You need a new copy</h1><p>This ' + esc(APP.name) + ' has no ID, so it can’t be used. Get a fresh one: it opens in Safari and sets ' + esc(APP.name) + ' up with its own ID.</p><div id="e" style="color:#ff6961;min-height:18px"></div><button id="go">Open the install page in Safari</button>');
    document.getElementById('go').onclick = function () {
      find().then(function (r) { var u = r.t + APP.page, x = 'x-safari-' + u; location.href = x; setTimeout(function () { window.open(u, '_blank'); }, 1200); }, function () { document.getElementById('e').textContent = 'Can’t reach the server right now. Try again in a minute.'; });
    };
  }
  function start() {
    if (!CID) return needId();
    screen('<div class="sp"></div><p>Starting ' + esc(APP.name) + '…</p>');
    find().then(run, fail);
  }
  if (!standalone && !QS.has('go')) {   // opened in a browser tab: show how to put it on the Home Screen (the same link, with the copy ID in it)
    screen('<h1>' + esc(APP.name) + '</h1><p>Add it to your Home Screen, then open it from there.</p><ol>' +
      (apple ? '<li>Tap the <b>Share</b> button in Safari’s toolbar.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>' + esc(APP.name) + '</b> from your Home Screen.</li>' : '<li>On an iPad or iPhone, open this page in <b>Safari</b>.</li><li>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</li>') +
      '</ol>' + (CID ? '<div class="id">Your copy ID: ' + esc(CID) + '</div>' : '<p style="color:#ff6961">This link has no copy ID. Use the link you were given.</p>') +
      '<button class="alt" id="skip">Open it here anyway</button>');
    document.getElementById('skip').onclick = function () { start(); };
  } else start();
})();
<\/script></body></html>`;

for (const A of APPS) {
  const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><title>' + A.name + '</title>\n<foreignObject x="0" y="0" width="100%" height="100%" id="fo"></foreignObject>\n<script><![CDATA[\n' +
    '(function(){var H=' + svgSafe(launcher(A)) + ',done=false;\n' +
    '// the launcher runs in an HTML frame (srcdoc) inside the SVG: an SVG document has no HTML body, but a srcdoc frame is a normal page with working storage. Same trick as herb.svg.\n' +
    'var n=(new URLSearchParams(location.search).get("n")||"").slice(0,40);if(n)document.title=n;\n' +
    'function frame(){if(done)return;done=true;var N="http://www.w3.org/1999/xhtml",f=document.createElementNS(N,"iframe");f.setAttribute("style","border:0;position:fixed;inset:0;width:100%;height:100%;background:#000");f.setAttribute("allow","fullscreen; clipboard-read; clipboard-write; autoplay; microphone; camera");' +
    'f.srcdoc=H.split("__QS__").join(JSON.stringify(location.search).replace(/</g,"\\\\u003c"));document.getElementById("fo").appendChild(f);}\nframe();\n})();\n]]></script></svg>\n';
  fs.writeFileSync(path.join(ROOT, A.file), svg);
  console.log('wrote', A.file, Math.round(svg.length / 1024) + ' KB');
}
