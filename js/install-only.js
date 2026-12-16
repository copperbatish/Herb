// Install-only mode: a page that is meant to live on the Home Screen does nothing in a normal browser tab except explain how to install it.
// Allowed: running as a Home Screen web app (standalone), or shown inside another page (Herb's desktop windows frame these pages).
// Load it as the FIRST script in <head>, without async/defer. Pages check window.__installOnly before starting anything.
(function () {
  var standalone = false, framed = false;
  try { standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; } catch (e) {}
  try { framed = window.top !== window; } catch (e) { framed = true; }
  // opened from a Home Screen icon that a Herb profile added (Settings-installed web clip): counts as installed
  var clip = /[?&]wc=1(&|$)/.test(location.search) && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  if (standalone || framed || clip) return;
  window.__installOnly = true;
  var css = document.createElement('style');
  css.textContent = 'html.io,html.io body{margin:0;height:100%;background:#000!important;overflow:hidden}html.io body>*:not(#io){display:none!important}' +
    '#io{position:fixed;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;box-sizing:border-box;padding:calc(24px + env(safe-area-inset-top)) calc(22px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(22px + env(safe-area-inset-left));background:radial-gradient(900px 600px at 50% -10%,#1d2a44,#000 70%);color:#fff;font:16px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;z-index:2147483646}' +
    '#io .c{width:min(420px,100%);margin:auto;text-align:center}#io .ic{width:96px;height:96px;border-radius:22px;margin:0 auto 14px;background:#2c2c2e center/cover no-repeat;box-shadow:0 12px 34px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font-size:42px;font-weight:700}' +
    '#io h1{font-size:26px;margin:0 0 6px;font-weight:800;color:#fff!important}#io,#io *{text-shadow:none}#io li span{color:#fff}#io .s{color:#a1a1a8;font-size:15px;margin:0 0 22px}' +
    '#io ol{list-style:none;margin:0;padding:0;text-align:left;background:#1c1c1e;border-radius:16px;overflow:hidden}#io li{display:flex;align-items:center;gap:12px;padding:13px 16px;font-size:15.5px}#io li+li{border-top:.5px solid rgba(84,84,88,.6)}' +
    '#io .n{width:26px;height:26px;border-radius:50%;background:#0a84ff;color:#fff;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;flex:none}#io b{font-weight:600}' +
    '#io .k{display:inline-flex;vertical-align:-4px;width:22px;height:22px;align-items:center;justify-content:center;border-radius:6px;background:#2c2c2e;margin:0 2px}#io .k svg{width:15px;height:15px}' +
    '#io .o{margin-top:16px;color:#8e8e93;font-size:13px}#io .cb{margin-top:22px;color:#5f6368;font-size:12px}';
  document.documentElement.classList.add('io');
  (document.head || document.documentElement).appendChild(css);
  function meta(sel, attr) { var e = document.querySelector(sel); return e ? e.getAttribute(attr) : ''; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function draw() {
    if (document.getElementById('io')) return;
    var name = meta('meta[name="apple-mobile-web-app-title"]', 'content') || document.title || 'This app', icon = meta('link[rel="apple-touch-icon"]', 'href');
    var share = '<span class="k"><svg viewBox="0 0 24 24" fill="none" stroke="#0a84ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg></span>';
    var plus = '<span class="k"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg></span>';
    var apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var d = document.createElement('div'); d.id = 'io';
    d.innerHTML = '<div class="c"><div class="ic"' + (icon ? ' style="background-image:url(&quot;' + esc(icon) + '&quot;)"' : '') + '>' + (icon ? '' : esc(name.charAt(0))) + '</div>' +
      '<h1>' + esc(name) + '</h1><p class="s">This app only works from your Home Screen. Add it once, then open it from there.</p>' +
      (apple
        ? '<ol><li><span class="n">1</span><span>Tap ' + share + ' <b>Share</b> in Safari’s toolbar.</span></li><li><span class="n">2</span><span>Tap <b>More</b> if you don’t see the next step.</span></li><li><span class="n">3</span><span>Tap ' + plus + ' <b>Add to Home Screen</b>, then <b>Add</b>.</span></li><li><span class="n">4</span><span>Open <b>' + esc(name) + '</b> from your Home Screen.</span></li></ol><p class="o">Use Safari for this: other browsers on iPad can’t add apps.</p>'
        : '<ol><li><span class="n">1</span><span>Open this page on your iPad or iPhone in <b>Safari</b>.</span></li><li><span class="n">2</span><span>Tap ' + share + ' <b>Share</b>, then <b>Add to Home Screen</b>.</span></li><li><span class="n">3</span><span>On a computer, Chrome or Edge can install it too: use the <b>Install</b> button in the address bar.</span></li></ol>') +
      '<p class="cb">Part of the Cardboard series</p>' +
      '</div>';
    document.body.appendChild(d);
  }
  if (document.body) draw(); else document.addEventListener('DOMContentLoaded', draw);
})();
