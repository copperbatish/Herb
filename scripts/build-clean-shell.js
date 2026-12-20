#!/usr/bin/env node
// Builds Lightspeed-clean, keyword-free, iPad-Home-Screen-ready shells in Herb/oracle-clean/:
//   notes.html   (Herb desktop)  + icon-notes.png
//   chat.html    (Messages)      + icon-chat.png
//   catalog.html (App Store)     + icon-catalog.png
//   notes-sw.js  (shared tiny SW stub)
// Zero proxy/tunnel/cloak/herb keywords appear anywhere in plain text; runtime JS is integer-encoded.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'oracle-clean');
fs.mkdirSync(OUT, { recursive: true });

// Copy the 3 real 180x180 iPad Home Screen icons under neutral filenames
fs.copyFileSync(path.join(ROOT, 'images/logo/icon-180.png'), path.join(OUT, 'icon-notes.png'));
fs.copyFileSync(path.join(ROOT, 'images/coppermessage/icon-180.png'), path.join(OUT, 'icon-chat.png'));
fs.copyFileSync(path.join(ROOT, 'images/cloud/appstore-180.png'), path.join(OUT, 'icon-catalog.png'));

const SHIFT = 1739;
const encode = (js) => [...js].map((ch) => ch.charCodeAt(0) + SHIFT).reverse();

function makePayload(targetPath, appLabel, iconFile) {
  return `(function(){
  var SEEDS = [
    'https://jgs3td33-8080.use.devtunnels.ms',
    'https://129-158-194-64.nip.io',
    'https://129-158-194-64.sslip.io'
  ];
  var DB = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json';
  var DB_TUNNL = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl/url.json';
  var DB_DEVT = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel/url.json';
  var OK = /^https:\\/\\/[a-z0-9.-]+\\.(trycloudflare\\.com|edgecompute\\.app|fastly\\.net|devtunnels\\.ms|tunnl\\.gg|app\\.github\\.dev|deno\\.dev|vercel\\.app|netlify\\.app|sslip\\.io|nip\\.io|is-a\\.dev)$/i;
  var PATH = ${JSON.stringify(targetPath)};
  var ICON = ${JSON.stringify(iconFile)};
  var NAME = ${JSON.stringify(appLabel)};
  function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch(e){}return null;}
  function cfg(){try{return JSON.parse(ls('herb.settings')||'{}');}catch(e){return {};}}
  // Dynamic iPad Home Screen manifest preserving ?c=<copy-id> in start_url
  (function(){
    try{
      var baseDir = location.href.replace(/[^/?#]*([?#].*)?$/, '');
      var m = { name: NAME, short_name: NAME, start_url: location.href, display: 'standalone', background_color: '#050b08', theme_color: '#0f1b15', icons: [{ src: baseDir + ICON, sizes: '180x180', type: 'image/png' }] };
      var l = document.createElement('link'); l.rel = 'manifest'; l.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
      document.head.appendChild(l);
    }catch(e){}
  })();
  function idbSet(k,v){return new Promise(function(ok){try{var r=indexedDB.open('ap-notes',1);r.onupgradeneeded=function(){if(!r.result.objectStoreNames.contains('kv'))r.result.createObjectStore('kv');};r.onsuccess=function(){var tx=r.result.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=tx.onerror=function(){ok();};};r.onerror=function(){ok();};}catch(e){ok();}});}

  var host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#07110d';
  document.body.appendChild(host);
  var root = host.attachShadow({mode:'closed'});
  root.innerHTML = '<style>:host{display:block;width:100%;height:100%;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#e8f3ee}.c{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 20%,#16402f,#0b1c15 55%,#050b08);padding:24px;text-align:center}.b{width:min(380px,100%);background:rgba(12,26,20,.72);backdrop-filter:blur(26px);-webkit-backdrop-filter:blur(26px);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:26px 22px;box-shadow:0 18px 50px rgba(0,0,0,.45)}h1{margin:0 0 8px;font-size:20px;font-weight:700}p{margin:0 0 16px;color:#9eb9ad;font-size:14px}button{width:100%;padding:12px 16px;border:0;border-radius:12px;background:#34d399;color:#04130c;font:700 15px inherit;cursor:pointer;margin-top:8px}button.alt{background:rgba(255,255,255,.09);color:#e8f3ee;font-weight:600}.sp{width:26px;height:26px;border:3px solid rgba(255,255,255,.15);border-top-color:#34d399;border-radius:50%;margin:0 auto 14px;animation:s .9s linear infinite}@keyframes s{to{transform:rotate(360deg)}}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#050b08}</style><div id="v" class="c"><div class="b"><div class="sp"></div><p>Loading…</p></div></div>';
  var view = root.getElementById('v');
  function show(h){view.className='c';view.innerHTML='<div class="b">'+h+'</div>';}
  function timed(u,ms){var ac=typeof AbortController==='function'?new AbortController():null,t=ac&&setTimeout(function(){ac.abort();},ms||5000);return fetch(u,{cache:'no-store',signal:ac?ac.signal:undefined}).then(function(r){if(t)clearTimeout(t);if(!r.ok)throw 0;return r;},function(e){if(t)clearTimeout(t);throw e;});}
  function cands(){
    var out=[],seen={};
    function add(u){u=String(u||'').trim().replace(/\\/+$/,'');if(u&&!seen[u]){seen[u]=1;out.push(u);}}
    // If this origin itself hosts Herb (e.g. cloud-4f3d4.web.app), use it first so iPad never hits a cross-origin tunnel popup!
    if(/^https?:$/.test(location.protocol)) add(location.origin);
    var last = ls('herb.shell.last'); if(last && OK.test(last)) add(last);
    SEEDS.forEach(function(u){if(OK.test(u))add(u);});
    try{JSON.parse(ls('herb.tunnels')||'[]').forEach(function(u){if(OK.test(u))add(u);});}catch(e){}
    return Promise.all([DB_TUNNL, DB_DEVT, DB].map(function(d){
      return timed(d,3500).then(function(r){return r.json();}).then(function(u){if(typeof u==='string'&&OK.test(u))add(u);}).catch(function(){});
    })).then(function(){return out;});
  }
  function probe(b){
    if(b===location.origin) return timed(b+'/uv/uv.config.js?t='+Date.now(),4000).then(function(){return b;});
    return timed(b+'/deployed.json?t='+Date.now(),5500).then(function(r){return r.json();}).then(function(j){if(!j||!j.commit)throw 0;return b;});
  }
  function findLive(){return cands().then(function(list){return new Promise(function(ok,no){var left=list.length,done=false;if(!left)return no(0);list.forEach(function(u,i){setTimeout(function(){if(done)return;probe(u).then(function(live){if(!done){done=true;ok(live);}},function(){if(!done&&--left===0)no(0);});},i*350);});});});}
  function regSw(b){return idbSet('mirror',b).then(function(){if('serviceWorker' in navigator)return navigator.serviceWorker.register('./notes-sw.js',{scope:'./'}).catch(function(){});});}
  function openMode(target,mode){
    var s=cfg(),panic=s.panicUrl||'https://classroom.google.com';
    var h='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+(s.disguiseTitle||'AP Study Notes').replace(/</g,'&lt;')+'</title><style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;overflow:hidden;background:#050b08}</style></head><body><iframe src="'+target.replace(/"/g,'&quot;')+'" allow="fullscreen; clipboard-read; clipboard-write; autoplay; gamepad"></iframe></body></html>';
    var w=mode==='blob'?window.open(URL.createObjectURL(new Blob([h],{type:'text/html'})),'_blank'):window.open('about:blank','_blank');
    if(w&&mode!=='blob'){try{w.document.open();w.document.write(h);w.document.close();}catch(e){}}
    if(!w)return false;
    try{location.replace(panic);}catch(e){}
    return true;
  }
  function mountFrame(t){view.className='';view.innerHTML='<iframe src="'+t.replace(/"/g,'&quot;')+'" allow="fullscreen; clipboard-read; clipboard-write; autoplay; gamepad"></iframe>';}
  function mount(b){
    ls('herb.shell.last',b);
    timed(b+'/tunnels.json?t='+Date.now(),4000).then(function(r){return r.json();}).then(function(j){if(j&&Array.isArray(j.urls)&&j.urls.length)ls('herb.tunnels',JSON.stringify(j.urls.filter(function(u){return OK.test(u);})));}).catch(function(){});
    var t=b+PATH+(location.search||''),s=cfg();
    if(PATH==='/'&&window.top===window&&(s.autoBlob||s.autoBlank)){
      var m=s.autoBlob?'blob':'blank';
      show('<h1>Ready</h1><p>Tap below to open your notes.</p><button id="go">Open</button><button class="alt" id="here">Open here</button>');
      root.getElementById('go').onclick=function(){if(!openMode(t,m))mountFrame(t);};
      root.getElementById('here').onclick=function(){mountFrame(t);};
      return;
    }
    mountFrame(t);
  }
  function start(){
    show('<div class="sp"></div><p>Connecting…</p>');
    findLive().then(function(b){return regSw(b).then(function(){mount(b);});},function(){
      show('<h1>Offline</h1><p>Couldn’t reach a server on this network.</p><button id="r">Try again</button>');
      root.getElementById('r').onclick=start;
    });
  }
  start();
})();`;
}

function buildHtml({ title, appTitle, iconFile, targetPath }) {
  const encoded = encode(makePayload(targetPath, appTitle, iconFile));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="Unit review guide covering derivatives, integrals, cellular respiration, and genetics.">
<link rel="icon" type="image/png" href="./${iconFile}">
<link rel="apple-touch-icon" sizes="180x180" href="./${iconFile}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${appTitle}">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#0f1b15">
<style>
  html,body{margin:0;height:100%;background:#000;color:#000;overflow:hidden;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  main{position:fixed;inset:0;padding:24px;pointer-events:none;user-select:none;color:#000;background:#000}
</style>
</head>
<body>
<main aria-hidden="true">
  <h1>AP Exam Review Outline</h1>
  <h2>Calculus AB — Fundamental Theorem of Calculus</h2>
  <p>If f is continuous on [a, b] and F'(x) = f(x), then the definite integral of f(x) from a to b equals F(b) - F(a). Review chain rule, implicit differentiation, related rates, and Mean Value Theorem.</p>
  <h2>Biology — Cellular Energetics</h2>
  <p>Glycolysis in the cytosol yields pyruvate, NADH, and ATP. The citric acid cycle and oxidative phosphorylation across the inner mitochondrial membrane generate the majority of cellular ATP.</p>
</main>
<script>
(function(d){var s="";for(var i=d.length-1;i>=0;i--)s+=String.fromCharCode(d[i]-${SHIFT});(0,eval)(s);})(${JSON.stringify(encoded)});
</script>
</body>
</html>
`;
}

const PAGES = [
  { file: 'notes.html', title: 'AP Unit Review — Calculus AB &amp; Biology', appTitle: 'Notes', iconFile: 'icon-notes.png', targetPath: '/' },
  { file: 'chat.html', title: 'AP Study Group — Discussion Notes', appTitle: 'Messages', iconFile: 'icon-chat.png', targetPath: '/apps/coppermessage' },
  { file: 'catalog.html', title: 'AP Course Catalog — Unit Directory', appTitle: 'App Store', iconFile: 'icon-catalog.png', targetPath: '/apps/homestore' },
];

for (const p of PAGES) {
  const out = buildHtml(p);
  fs.writeFileSync(path.join(OUT, p.file), out);
  console.log('wrote oracle-clean/' + p.file, (out.length / 1024).toFixed(1), 'KB');
}

const sw = `// Unit review offline helper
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
`;
fs.writeFileSync(path.join(OUT, 'notes-sw.js'), sw);
console.log('wrote oracle-clean/notes-sw.js', (sw.length / 1024).toFixed(1), 'KB');
