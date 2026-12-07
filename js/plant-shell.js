// The plant clones' front page: a plain proxy site (search bar, Games, Movies, Settings) instead of Herb's desktop.
// Every clone gets its own mix of layout, background, font, corners and words from HERB_CLONE.look (scripts/build-clones.js),
// so no two look alike. It keeps the small HerbDesktop API that the Games, Settings and Browser pages call.
(function () {
  var C = window.HERB_CLONE || {}, L = C.look || {}, S = window.HerbSettings, $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var APPS = [
    { id: 'browser', title: L.words ? L.words.browse : 'Browse', src: '/apps/browser.html?bare=1' },   // just the website: no Herb tabs or toolbar
    { id: 'games', title: L.words ? L.words.games : 'Games', src: '/apps/launcher.html?type=games' },
    { id: 'movies', title: L.words ? L.words.movies : 'Movies', src: '/apps/movies.html' },
    { id: 'settings', title: L.words ? L.words.settings : 'Settings', src: '/apps/settings.html' },
  ].filter(function (a) { return !C.apps || C.apps.indexOf(a.id) >= 0; });
  var byId = {}; APPS.forEach(function (a) { byId[a.id] = a; });
  var LINKS = [['Google', 'google.com', '#4285f4'], ['YouTube', 'youtube.com', '#ff0033'], ['Discord', 'discord.com', '#5865f2'], ['TikTok', 'tiktok.com', '#111111'],
    ['Reddit', 'reddit.com', '#ff4500'], ['Spotify', 'open.spotify.com', '#1db954'], ['Wikipedia', 'wikipedia.org', '#666666'], ['Twitch', 'twitch.tv', '#9146ff']];
  var root = document.documentElement, body = document.body;
  // the launcher file may still hold an older page (jsDelivr keeps old copies for hours): this code makes its own page either way
  if (!$('ps')) { var old = $('desktop'); if (old) old.remove(); var host = document.createElement('div'); host.id = 'ps'; body.insertBefore(host, body.firstChild); }
  body.className = body.className.replace(/\b(ui|th)-[\w-]+/g, '').trim();
  ['layout', 'bg', 'font', 'shape', 'tone'].forEach(function (k) { if (L[k]) body.classList.add(k + '-' + L[k]); });
  root.style.setProperty('--acc', C.accent || '#34d399');
  if (L.bg1) root.style.setProperty('--bg1', L.bg1); if (L.bg2) root.style.setProperty('--bg2', L.bg2);
  var W = L.words || {}, name = C.name || 'Proxy';
  var title = L.titleCase === 'upper' ? name.toUpperCase() : L.titleCase === 'lower' ? name.toLowerCase() : name;
  var nav = APPS.filter(function (a) { return a.id !== 'browser'; }).map(function (a) { return '<button class="ps-l" data-go="' + a.id + '">' + esc(a.title) + '</button>'; }).join('');
  var links = LINKS.slice(0, L.links || 6).map(function (l) { return '<button class="ps-q" data-url="https://' + l[1] + '"><i style="background:' + l[2] + '">' + l[0][0] + '</i><span>' + l[0] + '</span></button>'; }).join('');
  var mark = C.mark || '';
  $('ps').innerHTML =
    '<div class="ps-bg"><canvas id="ps-cv"></canvas></div>' +
    '<header class="ps-nav"><button class="ps-brand" data-go="home">' + mark + '<b>' + esc(title) + '</b></button>' +
      '<form class="ps-mini" id="ps-mini" autocomplete="off"><button type="button" class="ps-rl" id="ps-rl" title="Reload"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg></button><input id="ps-mq" type="text" placeholder="' + esc(W.search || 'Search or enter a URL') + '" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"></form><nav>' + '<button class="ps-l on" data-go="home">' + esc(W.home || 'Home') + '</button>' + nav + '</nav><span class="ps-st" id="ps-st" title="Proxy server"><i></i><em></em></span></header>' +
    '<main class="ps-home" id="ps-home"><div class="ps-hero">' +
      (L.layout === 'terminal' ? '<div class="ps-term">' + esc(name.toLowerCase()) + '@proxy:~$ <span>' + esc(W.tag || 'connect') + '</span></div>' : '<h1>' + esc(title) + '</h1><p class="ps-tag">' + esc(W.tag || 'Browse freely.') + '</p>') +
      '<form class="ps-form" id="ps-form" autocomplete="off"><span class="ps-ico">' + (L.layout === 'terminal' ? '&gt;' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>') + '</span>' +
        '<input id="ps-q" type="text" placeholder="' + esc(W.search || 'Search or enter a URL') + '" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"><button class="ps-go" type="submit">' + esc(W.go || 'Go') + '</button></form>' +
      '<div class="ps-links">' + links + '</div>' +
      '<div class="ps-tiles">' + APPS.filter(function (a) { return a.id !== 'browser'; }).map(function (a) { return '<button class="ps-tile" data-go="' + a.id + '"><b>' + esc(a.title) + '</b><span>' + esc((W.tiles || {})[a.id] || '') + '</span></button>'; }).join('') + '</div>' +
    '</div><footer class="ps-foot">' + esc(W.foot || (name + ' · a web proxy')) + '</footer></main>' +
    '<section class="ps-view" id="ps-view"></section>';

  // app views: one full page each, kept alive while you go back and forth
  // this clone's specialty, under the title: e.g. "Best at: Racing games · Ad blocking"
  (function () { var sp = window.HERB_CLONE && HERB_CLONE.special; if (!sp || !sp.label) return; var at = document.querySelector('.ps-tag, .ps-term'); if (!at) return;
    var e = document.createElement('p'); e.className = 'ps-spec'; e.textContent = 'Best at: ' + sp.label; e.style.cssText = 'margin-top:8px;font-size:13px;opacity:.8;letter-spacing:.02em;color:var(--acc,currentColor)'; at.parentNode.insertBefore(e, at.nextSibling); })();
  var views = {}, current = 'home';
  function show(id) {
    current = id; body.classList.toggle('in-app', id !== 'home'); body.classList.toggle('in-browser', id === 'browser');
    document.querySelectorAll('.ps-l').forEach(function (b) { b.classList.toggle('on', b.dataset.go === id || (id === 'home' && b.dataset.go === 'home')); });
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== id; });
    if (id === 'home') setTimeout(function () { try { $('ps-q').focus({ preventScroll: true }); } catch (e) {} }, 30);
  }
  function frameFor(id, src, fresh) {
    var f = views[id];
    if (!f || fresh) {
      if (f) f.remove();
      f = document.createElement('iframe'); f.className = 'ps-frame';
      f.setAttribute('allow', 'fullscreen; gamepad; autoplay; clipboard-read; clipboard-write; pointer-lock; encrypted-media; picture-in-picture'); f.setAttribute('allowfullscreen', '');
      $('ps-view').appendChild(f); views[id] = f;
      if (window.HerbConfig) HerbConfig.setFrame(f, src); else f.src = src;
    }
    return f;
  }
  function open(id, opts) {
    opts = opts || {}; if (id === 'home') return show('home');
    var a = byId[id]; if (!a) return null;
    var src = a.src; if (opts.section) src += (src.indexOf('?') < 0 ? '?' : '&') + 'section=' + encodeURIComponent(opts.section);
    if (opts.url) src += (src.indexOf('?') < 0 ? '?' : '&') + 'url=' + encodeURIComponent(opts.url);
    var f = frameFor(id, src, !!opts.url || !!opts.section); show(id); return { id: id, frame: f };
  }
  function openLocal(id, title, src) { byId[id] = { id: id, title: title, src: src }; var f = frameFor(id, src, true); show(id); return { id: id, frame: f }; }
  document.addEventListener('click', function (e) {
    var g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); open(g.dataset.go); return; }
    var q = e.target.closest('[data-url]'); if (q) { e.preventDefault(); go(q.dataset.url); }
  });
  // a search opens the site full page; the clone's own search bar sits on top for the next one
  var lastSrc = '';
  function go(v) { v = String(v || '').trim(); if (!v) return; $('ps-mq').value = v; var w = open('browser', { url: v }); if (w && w.frame) lastSrc = w.frame.getAttribute('src') || ''; }
  $('ps-form').addEventListener('submit', function (e) { e.preventDefault(); go($('ps-q').value); $('ps-q').value = ''; });
  $('ps-mini').addEventListener('submit', function (e) { e.preventDefault(); go($('ps-mq').value); $('ps-mq').blur(); });
  $('ps-mq').addEventListener('focus', function () { this.select(); });
  $('ps-rl').onclick = function () { var f = views.browser; if (!f) return; var u = $('ps-mq').value.trim(); if (u) go(u); };

  // proxy status
  function paint() {
    var st = window.HerbWisp && HerbWisp.status ? HerbWisp.status() : null, el = $('ps-st'); if (!el) return;
    var ok = st && st.best, ms = ok && st.results && st.results[st.best] ? st.results[st.best].ms : null;
    el.className = 'ps-st ' + (ok ? 'ok' : st ? 'bad' : ''); el.querySelector('em').textContent = ok ? (ms ? Math.round(ms) + ' ms' : 'online') : st ? 'offline' : '…';
  }
  addEventListener('herb:wisp-status', paint); setInterval(paint, 5000);
  if (window.HerbWisp) { HerbWisp.check(); setInterval(function () { HerbWisp.check(); }, 60000); } paint();

  // backgrounds that move: dots, falling particles, waves (the rest are pure CSS)
  (function () {
    var cv = $('ps-cv'), kind = L.bg; if (!cv || ['dots', 'snow', 'waves'].indexOf(kind) < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var x = cv.getContext('2d'), w, h, pts = [], t = 0, acc = C.accent || '#ffffff';
    function size() { w = cv.width = innerWidth; h = cv.height = innerHeight; pts = []; for (var i = 0; i < Math.min(90, w * h / 16000); i++) pts.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .35, vy: kind === 'snow' ? .3 + Math.random() * .7 : (Math.random() - .5) * .35, r: 1 + Math.random() * 1.8 }); }
    size(); addEventListener('resize', size);
    (function frame() {
      if (body.classList.contains('in-app')) return requestAnimationFrame(frame);
      t += .01; x.clearRect(0, 0, w, h); x.fillStyle = acc; x.strokeStyle = acc;
      if (kind === 'waves') { for (var k = 0; k < 4; k++) { x.globalAlpha = .08 + k * .03; x.beginPath(); for (var i = 0; i <= w; i += 12) x.lineTo(i, h * (.62 + k * .07) + Math.sin(i / (140 + k * 40) + t * (1 + k * .3)) * (18 + k * 6)); x.lineTo(w, h); x.lineTo(0, h); x.fill(); } }
      else pts.forEach(function (p, i) {
        p.x += p.vx; p.y += p.vy; if (p.x < 0) p.x = w; if (p.x > w) p.x = 0; if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
        x.globalAlpha = kind === 'snow' ? .55 : .5; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill();
        if (kind === 'dots') for (var j = i + 1; j < pts.length; j++) { var q = pts[j], d = Math.hypot(p.x - q.x, p.y - q.y); if (d < 110) { x.globalAlpha = (1 - d / 110) * .18; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); x.stroke(); } }
      });
      requestAnimationFrame(frame);
    })();
  })();

  // panic key + about:blank cloak (same as Herb)
  function cloak() {
    var win; try { win = window.open('about:blank', '_blank'); } catch (e) {}
    if (!win) { alert('Popup blocked – allow popups for this site to use the cloak.'); return; }
    var d = win.document; d.title = document.title; var fr = d.createElement('iframe'); fr.setAttribute('allow', 'fullscreen; gamepad; clipboard-read; clipboard-write; autoplay; pointer-lock');
    fr.src = location.href; fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0'; d.body.style.margin = 0; d.body.appendChild(fr);
    location.replace(S.get('panicUrl') || 'https://classroom.google.com');
  }
  addEventListener('keydown', function (e) { var k = S.get('panicKey'); if (k && e.key === k && !/input|textarea/i.test(e.target.tagName || '')) location.href = S.get('panicUrl') || 'https://classroom.google.com'; });

  window.HerbDesktop = {
    open: open, openLocal: openLocal, close: function (id) { if (views[id]) { views[id].remove(); delete views[id]; } if (current === id) show('home'); },
    apps: APPS, cloak: cloak, ui: 'standard', layout: function () {}, replayTutorial: function () { return false; },
    recheck: function () { return HerbWisp.check(); }, openUrl: function (u) { go(u); },
    apply: function () { try { HerbSettings.apply(); HerbSettings.disguise(); } catch (e) {} },
    zoom: function () {}, zoomOf: function () { return 1; }, focusedApp: function () { return current; },
  };
  try { HerbSettings.disguise(); } catch (e) {}
  setTimeout(function () { var hb = document.getElementById('hboot'); if (hb) hb.style.display = 'none'; }, 2500);
  var qs = new URLSearchParams(location.search); if (qs.get('app') && byId[qs.get('app')]) open(qs.get('app')); else show('home');
})();
