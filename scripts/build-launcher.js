#!/usr/bin/env node
// Self-updating launcher. Writes, next to the normal site:
//   dist/herb.css, dist/herb.js  - the whole desktop (shell + inlined apps) as two fixed-path bundles the server serves
//   dist/herb.html               - a thin bootloader you keep on your device; it fetches the newest bundles on every load
//   shows.json                   - copy of apps/shows.json at a fixed path
// Deploy the site after building. Plain Node, built-in modules only; the multi-file site is untouched.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'dist');
const INLINE_APPS = ['ai', 'settings', 'shows', 'store', 'launcher', 'coming-soon', 'admin', 'copperchat', 'community'];
const SKIP = ['/sj/', '/uv/', '/baremux/', '/epoxy/', '/libcurl/'];
const read = p => fs.readFileSync(path.join(ROOT, p.replace(/^\//, '')), 'utf8');
const local = u => !/^(https?:)?\/\//i.test(u) && !SKIP.some(p => u.startsWith(p));
const safeJs = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const safeCss = s => s.replace(/<\/style/gi, '<\\/style');
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const qs = h => h.replace(/\blocation\.search\b/g, '(window.HERB_QS!==undefined?window.HERB_QS:location.search)');
function inlineApp(html) {
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, t => { const m = t.match(/href=["']([^"']+)["']/i); return m && local(m[1]) ? '<style>' + safeCss(read(m[1])) + '</style>' : t; });
  return html.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (t, src) => local(src) ? '<script>' + safeJs(read(src)) + '</script>' : t);
}

// 1) bundles from index.html: stylesheets and scripts, in document order
const index = read('/index.html');
const cssFiles = [...index.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["']/gi)].map(m => m[1]).filter(local);
const jsFiles = [...index.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1]).filter(local);
const css = cssFiles.map(f => '/* ' + f + ' */\n' + read(f)).join('\n');
const apps = {}; for (const n of INLINE_APPS) apps['/apps/' + n + '.html'] = qs(inlineApp(read('/apps/' + n + '.html')));
const SHIM = read('/js/storage-shim.js'), shows = JSON.parse(read('/apps/shows.json'));
const body = jsFiles.map(f => '/* ' + f + ' */\ntry{\n' + read(f) + '\n}catch(e){console.error("herb bundle: ' + f + '",e)}').join(';\n');
const core = css + body + json(apps) + json(shows) + SHIM;
const ID = crypto.createHash('sha1').update(core).digest('hex').slice(0, 10);   // content hash: unchanged site = same id
const js = '/*HERB_BUNDLE:' + ID + '*/\n' + SHIM + '\n;window.HERB_BUNDLE=' + JSON.stringify(ID) + ';window.HERB_SHIM=' + json(SHIM) + ';window.HERB_DATA=' + json({ '/apps/shows.json': shows }) + ';window.HERB_APPS=' + json(apps) + ';\n' + body + '\n';

// 2) thin bootloader: index.html minus its stylesheets/scripts, plus the loader
const shell = index
  .replace(/<link\b[^>]*rel=["'](?:stylesheet|manifest|apple-touch-icon|icon)["'][^>]*>\s*/gi, '')
  .replace(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*<\/script>\s*/gi, '');
const mkLoader = (BUNDLE_DEFAULT) => `<style>#hboot{position:fixed;top:6px;right:10px;z-index:5;font:11px/1 system-ui,sans-serif;color:#cde7dc;opacity:.55;pointer-events:none;letter-spacing:.02em}
#hfail{position:fixed;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;background:#0b1c15;color:#e8f3ee;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:24px;z-index:99998}
#hfail button{padding:10px 18px;border-radius:10px;border:0;background:#34d399;color:#04130c;font-weight:700;cursor:pointer}</style>
<div id="hboot">starting…</div>
<div id="hfail"><div><b>Can't reach the Herb server</b><br><span id="hfailmsg"></span></div><button id="hchange">Change server</button></div>
<script>
(function () {
  var DEFAULT_SERVER_URL = 'https://cdn.jsdelivr.net/gh/copperbatish/Herb@main', KEY = 'herb.serverUrl', C = 'herb.boot.';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function clean(u) { u = String(u || '').trim().replace(/\\/+$/, ''); return /^https?:\\/\\/[^\\s/]+/i.test(u) ? u : ''; }
  // BUNDLE_URL: where herb.js/herb.css come from. Empty = the Herb server itself. Override: localStorage 'herb.bundleUrl'.
  var BUNDLE_URL = '${BUNDLE_DEFAULT}', BKEY = 'herb.bundleUrl';
  var server = clean(ls(KEY)).replace(/^https:\\/\\/herb-games\\.(web\\.app|firebaseapp\\.com)$/i, '') || DEFAULT_SERVER_URL, bundle = clean(ls(BKEY)) || BUNDLE_URL || server, badge = document.getElementById('hboot');
  window.HERB_CONFIG = { serverUrl: server }; window.HERB_SINGLE_FILE = true;
  // Tries the pinned/@main jsDelivr address first, then other jsDelivr hosts, raw GitHub and the Wisp VM, so it still loads where one of them is blocked.
  var MIRRORS = ['https://fastly.jsdelivr.net/gh/copperbatish/Herb@main', 'https://gcore.jsdelivr.net/gh/copperbatish/Herb@main', 'https://raw.githubusercontent.com/copperbatish/Herb/main', 'https://jgs3td33-8080.use.devtunnels.ms', 'https://129-158-194-64.nip.io', 'https://lightspeedspeed.duckdns.org', 'https://leweirdlink.twilightparadox.com'];
  function get(p) {
    return [bundle].concat(MIRRORS).reduce(function (q, b) {
      return q.catch(function () { return fetch(b + p + '?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); });
    }, Promise.reject(new Error('no mirror')));
  }
  // In-place restart for embeds (Google Sites…), where a normal reload would come back blank: rebuild this page from its original HTML.
  var BOOT = '<!DOCTYPE html>' + document.documentElement.outerHTML;
  window.__herbSoftReload = function () {
    var id = setTimeout(function () {}, 0); for (var i = 0; i <= id; i++) { clearTimeout(i); clearInterval(i); }
    document.open(); document.write(BOOT); document.close();
  };
  function start(css, js, mode) {
    window.__herbBundle = { css: css, js: js };
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var sc = document.createElement('script'); sc.textContent = js; document.body.appendChild(sc);
    var v = (js.match(/HERB_BUNDLE:(\\w+)/) || [])[1] || '?';
    badge.textContent = 'v' + v + (mode === 'live' ? ' \\u00b7 up to date' : ' \\u00b7 offline, saved copy');
    if (mode === 'live') setTimeout(function () { badge.style.transition = 'opacity 2s'; badge.style.opacity = '.18'; }, 4000);
  }
  function fail(why) { document.getElementById('hfailmsg').textContent = bundle + ' (' + why + ')'; document.getElementById('hfail').style.display = 'flex'; badge.textContent = 'offline'; }
  document.getElementById('hchange').onclick = function () {
    var v = prompt('Herb server address:\\n' + DEFAULT_SERVER_URL, ls(KEY) || ''); if (v === null) return;
    if (v.trim() && !clean(v)) { alert('Use a full address like https://example.com'); return; }
    try { if (v.trim()) localStorage.setItem(KEY, clean(v)); else localStorage.removeItem(KEY); } catch (e) {} (window.herbReload || function () { location.reload(); })();
  };
  // jsDelivr can keep serving an old copy of a branch (@main) for hours. For GitHub-hosted bundles, ask GitHub for the newest commit and
  // load the bundle at that exact commit instead: new commits show up straight away. Falls back to @main if GitHub can't be reached.
  function pin() {
    var m = /^(https:\\/\\/cdn\\.jsdelivr\\.net\\/gh\\/([^\\/]+)\\/([^\\/@]+))@main$/.exec(bundle); if (!m) return Promise.resolve();
    var c = null; try { c = JSON.parse(ls(C + 'sha') || 'null'); } catch (e) {}
    if (c && c.s && Date.now() - c.t < 120000) { bundle = m[1] + '@' + c.s; return Promise.resolve(); }
    var ac = typeof AbortController === 'function' ? new AbortController() : null, tm = ac && setTimeout(function () { ac.abort(); }, 3500);
    return fetch('https://api.github.com/repos/' + m[2] + '/' + m[3] + '/commits/main', { headers: { Accept: 'application/vnd.github.sha' }, cache: 'no-store', signal: ac ? ac.signal : undefined })
      .then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { t = String(t).trim(); if (/^[0-9a-f]{40}$/.test(t)) { bundle = m[1] + '@' + t; ls(C + 'sha', JSON.stringify({ s: t, t: Date.now() })); } })
      .catch(function () {}).then(function () { if (tm) clearTimeout(tm); });
  }
  if (window.__herbBundle) { start(window.__herbBundle.css, window.__herbBundle.js, 'live'); return; }   // restarted in place: reuse what's loaded
  pin().then(function () { return Promise.all([get('/dist/herb.css'), get('/dist/herb.js')]); }).then(function (r) {
    ls(C + 'css', r[0]); ls(C + 'js', r[1]);       // last working bundle, kept as the offline fallback (skipped quietly if storage is full)
    start(r[0], r[1], 'live');
  }).catch(function (e) {
    var c = ls(C + 'css'), j = ls(C + 'js');
    if (c && j) start(c, j, 'offline'); else fail(e && e.message || 'offline');
  });
})();
<\/script>`;

// The Home Screen icon button for the jsDelivr .svg copies. A page inside an SVG can't carry its own icon, so on iPad/iPhone (in Safari, not yet installed)
// a small pill hands the address and icon to profile.svg, which makes a setup file that puts a proper Herb icon on the Home Screen.
const pillJs = `<script>(function(){
var ap=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),P;
try{P=parent.location;if(parent===window||!/\\.svg$/.test(P.pathname))return}catch(e){return}
if(!ap||navigator.standalone||/[?&]wc=1/.test(P.search))return;
try{if(localStorage.getItem('herb.nopill'))return}catch(e){}
var d=document.createElement('div'),lite=/lite/.test(P.pathname),name=lite?'Herb Lite':'Herb';
d.style.cssText='position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:6px;padding:4px 4px 4px 14px;border-radius:99px;background:rgba(20,28,24,.82);color:#e8f5ee;font:600 13px/1 -apple-system,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 6px 24px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12)';
d.innerHTML='<span id="hpgo" style="padding:8px 4px">Add to Home Screen with icon</span><span id="hpx" style="padding:8px 12px;opacity:.6">\\u2715</span>';
document.body.appendChild(d);
document.getElementById('hpx').onclick=function(){try{localStorage.setItem('herb.nopill','1')}catch(e){}d.remove()};
document.getElementById('hpgo').onclick=function(){
  var b=document.getElementById('hpgo');b.textContent='Getting things ready\\u2026';
  fetch('https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/images/logo/icon-180.png').then(function(r){return r.blob()}).then(function(bl){return new Promise(function(ok){var f=new FileReader();f.onload=function(){ok(String(f.result))};f.readAsDataURL(bl)})}).catch(function(){return ''}).then(function(ic){
    var a=btoa(unescape(encodeURIComponent(JSON.stringify([{n:name,u:P.origin+P.pathname,i:ic}])))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
    try{top.location.href='https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/profile.svg#a='+a}catch(e){location.href='https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/profile.svg#a='+a}
  })};
})();<\/script>`;
const boot = shell.replace(/<\/body>/i, mkLoader('') + '\n</body>');
// jsDelivr variant: bundles come from the CDN (it serves .js/.css/.json with CORS; it can't serve HTML pages, so this file is kept locally).
// Proxy apps, games and Mineplacer still load from the Herb server, which has the service worker they need.
const CDN = 'https://cdn.jsdelivr.net/gh/copperbatish/Herb@main';
const bootCdn = shell.replace(/<\/body>/i, mkLoader(CDN) + pillJs + '\n</body>').replace(/<\/head>/i, '<link rel="apple-touch-icon" href="' + CDN + '/images/logo/icon-180.png"><link rel="icon" href="' + CDN + '/images/logo/icon-192.png"></head>').replace("DEFAULT_SERVER_URL = 'https://herb-games.web.app'", "DEFAULT_SERVER_URL = '" + CDN + "'");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ version: require('crypto').createHash('sha1').update(css).update(js).digest('hex').slice(0, 10), built: new Date().toISOString() }, null, 2) + '\n');   // open copies of Herb poll this (js/update.js)
fs.writeFileSync(path.join(OUT, 'herb.css'), css); fs.writeFileSync(path.join(OUT, 'herb.js'), js); // SVG launcher: an .svg opened directly is its own document, so it can run script. It builds an iframe that holds the launcher page.
const svgSafe = h => JSON.stringify(h).replace(/\]\]>/g, ']]\\u003e').replace(/</g, '\\u003c');
const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><title>Herb</title>\n<foreignObject x="0" y="0" width="100%" height="100%" id="fo"></foreignObject>\n<script><![CDATA[\n(function(){var H=' + svgSafe(bootCdn) + ',done=false;\n// Herb runs in an HTML frame (srcdoc) inside the SVG. No blob page: an SVG document cannot run Herb itself (no HTML body; createElement makes XML elements), but a srcdoc frame is a normal HTML page with working storage.\nfunction frame(){if(done)return;done=true;var N="http://www.w3.org/1999/xhtml",f=document.createElementNS(N,"iframe");f.setAttribute("style","border:0;position:fixed;inset:0;width:100%;height:100%;background:#0b1c15");f.setAttribute("allow","fullscreen; clipboard-read; clipboard-write; autoplay");f.srcdoc=H;document.getElementById("fo").appendChild(f);}\nframe();\n})();\n]]></script></svg>\n';
fs.writeFileSync(path.join(OUT, 'herb.svg'), svg);
fs.writeFileSync(path.join(__dirname, '..', 'herb.svg'), svg);   // also at the top of the repo, like each clone's <id>.svg (jsDelivr: …/Herb@main/herb.svg)
// Herb Lite on jsDelivr: the same bundles, booted from lite.html's shell (it sets window.HERB_LITE before the bundle runs).
// dist/herb-lite.html to keep on a device, herb-lite.svg to open straight from jsDelivr (…/Herb@main/herb-lite.svg)
{
  const liteShell = read('/lite.html').replace(/<link\b[^>]*rel=["'](?:stylesheet|manifest|apple-touch-icon|icon)["'][^>]*>\s*/gi, '').replace(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*<\/script>\s*/gi, '');
  if (!/HERB_LITE = true/.test(liteShell)) throw new Error('lite.html lost its HERB_LITE flag; run scripts/build-lite.js');
  const liteCdn = liteShell.replace(/<\/body>/i, mkLoader(CDN) + pillJs + '\n</body>').replace(/<\/head>/i, '<link rel="apple-touch-icon" href="' + CDN + '/images/logo/icon-180.png"><link rel="icon" href="' + CDN + '/images/logo/icon-192.png"></head>');
  const liteSvg = svg.replace('<title>Herb</title>', '<title>Herb Lite</title>').replace(svgSafe(bootCdn), svgSafe(liteCdn));
  if (liteSvg === svg) throw new Error('herb-lite.svg came out identical to herb.svg. Suspicious. Refusing');
  fs.writeFileSync(path.join(OUT, 'herb-lite.html'), liteCdn); fs.writeFileSync(path.join(OUT, 'herb-lite.svg'), liteSvg); fs.writeFileSync(path.join(ROOT, 'herb-lite.svg'), liteSvg);
}
fs.writeFileSync(path.join(OUT, 'herb.html'), bootCdn); fs.writeFileSync(path.join(OUT, 'herb-jsdelivr.html'), bootCdn); fs.writeFileSync(path.join(OUT, 'herb-anywhere.html'), bootCdn);
fs.writeFileSync(path.join(ROOT, 'shows.json'), JSON.stringify(shows, null, 1) + '\n');
const kb = f => Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + ' KB';
console.log('launcher build ' + ID + ': dist/herb.js ' + kb('herb.js') + ', dist/herb.css ' + kb('herb.css') + ', dist/herb.html ' + kb('herb.html') + ', shows.json');
console.log('Deploy the site, then give people dist/herb.html (also served at /dist/herb.html).');
console.log('jsDelivr: push dist/herb.js, dist/herb.css, shows.json to github.com/copperbatish/Herb, then use dist/herb-jsdelivr.html.');
