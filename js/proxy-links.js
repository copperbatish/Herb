// Links in chats (Messages, Copperchat) open through Herb's proxy, so they work on Wi-Fi that blocks sites.
// Inside Herb's desktop: in Herb's own browser window. On a Herb server (Messages from the Home Screen): in a browser sheet
// over the chat, with "Open directly" one tap away. Anywhere else (Copperchat on its own site): Herb's browser in a new tab.
// Setting (per device): localStorage 'herb.links' = 'proxy' (default) or 'direct'.
//   HerbLinks.mode()  setMode('proxy'|'direct')  open(url)
(function () {
  if (window.HerbLinks) return;
  var K = 'herb.links', TUNNEL_DB = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function mode() { return ls(K) === 'direct' ? 'direct' : 'proxy'; }
  function setMode(m) { ls(K, m === 'direct' ? 'direct' : 'proxy'); }

  // which Herb server opens the link: this page's own server when it is one, otherwise Herb's current server address
  var host = null, hostP = null;
  function find() {
    if (hostP) return hostP;
    hostP = fetch('/uv/sw.js', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { if (/importScripts/.test(t)) return location.origin; throw 0; })
      .catch(function () {
        return fetch(TUNNEL_DB, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (u) { if (u && typeof u === 'object') u = u.url; if (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.(trycloudflare\.com|edgecompute\.app|fastly\.net|devtunnels\.ms|tunnl\.gg|app\.github\.dev|deno\.dev|vercel\.app|netlify\.app|sslip\.io|is-a\.dev)$/i.test(u)) return u; return ls('herb.tunnel') || ''; });
      }).catch(function () { return ls('herb.tunnel') || ''; })
      .then(function (h) { host = h || ''; return host; });
    return hostP;
  }
  find();
  function herbTop() { try { if (window.top !== window && window.top.HerbDesktop && window.top.HerbDesktop.openUrl) return window.top.HerbDesktop; } catch (e) {} return null; }
  function proxied(url) { return host + '/apps/browser.html?wc=1&url=' + encodeURIComponent(url); }
  function direct(url) { window.open(url, '_blank', 'noopener'); }

  var CSS = '#herb-link{position:fixed;inset:0;z-index:99990;display:flex;flex-direction:column;background:#0b0f0d;animation:hlIn .28s cubic-bezier(.2,1,.3,1)}' +
    '@keyframes hlIn{from{transform:translateY(40px);opacity:0}}#herb-link.out{animation:hlOut .2s ease-in forwards}@keyframes hlOut{to{transform:translateY(40px);opacity:0}}' +
    '#herb-link .hb{display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 8px;background:rgba(20,26,23,.96);color:#eaf4ef;font:14px -apple-system,system-ui,sans-serif;border-bottom:1px solid rgba(255,255,255,.08)}' +
    '#herb-link .hb .u{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.2}#herb-link .hb .u b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#herb-link .hb .u small{font-size:11.5px;color:#7fd8ad}' +
    '#herb-link .hb button{border:0;border-radius:10px;padding:8px 12px;font:600 13.5px system-ui;cursor:pointer;background:rgba(255,255,255,.1);color:inherit;white-space:nowrap}#herb-link .hb .done{background:#34d399;color:#03110a}' +
    '#herb-link iframe{flex:1;width:100%;border:0;background:#0b0f0d}';
  function sheet(url) {
    if (!document.getElementById('herb-link-css')) { var s = document.createElement('style'); s.id = 'herb-link-css'; s.textContent = CSS; document.head.appendChild(s); }
    var old = document.getElementById('herb-link'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'herb-link'; var h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
    d.innerHTML = '<div class="hb"><div class="u"><b></b><small>Through Herb’s proxy</small></div><button class="dir">Open directly</button><button class="done">Done</button></div>' +
      '<iframe allow="fullscreen; autoplay; clipboard-read; clipboard-write; picture-in-picture; camera; microphone" allowfullscreen></iframe>';
    d.querySelector('b').textContent = h || url; d.querySelector('iframe').src = '/apps/browser.html?url=' + encodeURIComponent(url);
    function close() { d.classList.add('out'); setTimeout(function () { d.remove(); }, 200); }
    d.querySelector('.done').onclick = close;
    d.querySelector('.dir').onclick = function () { direct(url); close(); };
    document.body.appendChild(d);
  }

  // called straight from a tap, so the new tab isn't blocked as a pop-up
  function open(url) {
    if (mode() === 'direct') return direct(url);
    var top = herbTop(); if (top) return top.openUrl(url);
    if (host === location.origin) return sheet(url);
    if (host) return window.open(proxied(url), '_blank', 'noopener');
    var w = window.open('about:blank', '_blank');   // server address not known yet: open the tab now, fill it in when it is
    find().then(function (h) { if (!w) return direct(url); w.opener = null; w.location.href = h ? proxied(url) : url; });
  }

  // chat links: any link to another site that opens in a new tab (links marked data-direct are left alone)
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href][target="_blank"]'); if (!a || a.hasAttribute('data-direct')) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (!/^https?:$/.test(u.protocol) || u.origin === location.origin || (host && u.origin === host)) return;
    e.preventDefault(); open(u.href);
  }, true);

  window.HerbLinks = { mode: mode, setMode: setMode, open: open, host: function () { return host; } };
})();
