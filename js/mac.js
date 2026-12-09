// Herb's Mac-style desktop (the default Desktop look; Settings › Desktop › Advanced has the classic one).
// Adds the menu bar (leaf menu, app menu, File/View/Go/Window/Help, proxy, Spotlight, Control Center, clock),
// turns the taskbar into a Dock with magnification, and brings Launchpad and Spotlight. Styles: css/ui-mac.css.
// No fruit was harmed in the making of this file. 🍃
(function () {
  if (!document.body.classList.contains('ui-mac') || !window.HerbDesktop) return;
  var D = HerbDesktop, S = HerbSettings, G = HerbIcons.glyph, desk = document.getElementById('desktop');
  function $(id) { return document.getElementById(id); }
  function svg(p, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; }
  var IC = {
    cc: svg('<rect x="3" y="5" width="18" height="6" rx="3"/><circle cx="17.5" cy="8" r="1.6" fill="currentColor"/><rect x="3" y="13" width="18" height="6" rx="3"/><circle cx="6.5" cy="16" r="1.6" fill="currentColor"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    shield: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
    tv: svg('<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>'),
    wave: svg('<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>'),
    full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    desk: svg('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  };
  var SETTINGS = function (section) { D.open('settings', section ? { section: section } : undefined); };

  // ---------------- menu bar ----------------
  var mb = document.createElement('div'); mb.id = 'menubar';
  mb.innerHTML = '<button class="leaf" data-m="herb" title="Herb">' + G('leaf', 15, 2.2) + '</button><button class="app" data-m="app">Herb</button>' +
    '<button class="mm" data-m="file">File</button><button class="mm" data-m="view">View</button><button class="mm" data-m="go">Go</button><button class="mm" data-m="window">Window</button><button class="mm" data-m="help">Help</button>' +
    '<span class="sp"></span><button class="st pms" data-m="proxy" title="Proxy"><i class="pdot"></i><span class="pt"></span></button>' +
    '<button class="st" data-m="spot" title="Spotlight">' + IC.search + '</button><button class="st" data-m="cc" title="Control Center">' + IC.cc + '</button><button class="clk" data-m="clock"></button>';
  desk.appendChild(mb);
  var menu = document.createElement('div'); menu.id = 'mmenu'; desk.appendChild(menu);

  function focusedWin() { var f = D.focusedApp(); return D.windows().filter(function (w) { return w.id === f && !w.min; })[0] || null; }
  function appName() { var w = focusedWin(); return w ? w.title : 'Herb'; }
  function paintApp() { mb.querySelector('.app').textContent = appName(); }
  document.addEventListener('herb:wins', paintApp); paintApp();

  function half(side) {
    var w = focusedWin(); if (!w) return; var W = $('wins'), dk = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dk')) || 52;
    w.el.classList.remove('max'); var hw = W.clientWidth / 2, h = W.clientHeight - (document.documentElement.classList.contains('dock-hide') ? 0 : dk + 22);
    w.el.style.left = (side === 'left' ? 0 : hw) + 'px'; w.el.style.top = '0px'; w.el.style.width = hw + 'px'; w.el.style.height = h + 'px';
  }
  function restoreAll() { D.windows().forEach(function (w) { if (w.min) D.toggle(w.id); }); }
  function fullscreen() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {}); }

  // each item: [label, action, extra] or '-' or {lab}. extra: { k: shortcut text, dis: disabled, ck: tick }
  var MENUS = {
    herb: function () { return [
      ['About Herb', function () { SETTINGS('about'); }], '-',
      ['System Settings…', function () { SETTINGS(); }]].concat(window.HERB_LITE ? [] : [['App Store…', function () { D.open('store'); }]], ['-',
      ['Force Quit…', function () { D.windows().forEach(function (w) { D.close(w.id); }); }, { dis: !D.windows().length }], '-',
      ]).concat(window.HERB_LITE ? [] : [['Cloak This Tab', function () { D.cloak(); }]], [
      ['Restart…', function () { D.saveSession(); location.reload(); }],
    ]); },
    app: function () { var w = focusedWin(), n = appName(); return w ? [
      ['About ' + n, function () { SETTINGS('about'); }], '-', ['Settings…', function () { SETTINGS(); }], '-',
      ['Hide ' + n, function () { D.minimize(w.id); }],
      ['Hide Others', function () { D.windows().forEach(function (x) { if (x.id !== w.id && !x.min) D.minimize(x.id); }); }],
      ['Show All', restoreAll], '-', ['Quit ' + n, function () { D.close(w.id); }],
    ] : [['About Herb', function () { SETTINGS('about'); }], '-', ['Settings…', function () { SETTINGS(); }], '-', ['Show All', restoreAll, { dis: !D.windows().some(function (x) { return x.min; }) }]]; },
    file: function () { var w = focusedWin(); return [
      ['New Browser Window', function () { D.open('browser'); }], ['Open Location…', function () { spot(true); }, { k: '⌃Space' }], '-',
      ['Close Window', function () { D.close(w.id); }, { dis: !w }],
    ]; },
    view: function () { var w = focusedWin(); return [
      ['Zoom In', function () { D.zoom(null, 0.1); }, { dis: !w }], ['Zoom Out', function () { D.zoom(null, -0.1); }, { dis: !w }], ['Actual Size', function () { D.zoom(null, 0); }, { dis: !w }], '-',
      [(S.get('showIcons') ? 'Hide' : 'Show') + ' Desktop Icons', function () { S.set('showIcons', !S.get('showIcons')); D.apply(); }],
      [document.fullscreenElement ? 'Exit Full Screen' : 'Enter Full Screen', fullscreen],
    ]; },
    go: function () { return [['Launchpad', function () { lp(true); }, { k: 'F4' }], ['Spotlight', function () { spot(true); }, { k: '⌃Space' }], '-', { lab: 'Applications' }]
      .concat(D.apps.map(function (a) { return [a.title, function () { D.open(a.id); }]; })); },
    window: function () { var w = focusedWin(), all = D.windows(); return [
      ['Minimize', function () { D.minimize(w.id); }, { dis: !w }], ['Zoom', function () { D.maximize(w.id); }, { dis: !w }],
      ['Move Window to Left Side of Screen', function () { half('left'); }, { dis: !w }], ['Move Window to Right Side of Screen', function () { half('right'); }, { dis: !w }], '-',
    ].concat(all.length ? all.map(function (x) { return [x.title, function () { x.min ? D.toggle(x.id) : D.focus(x.id); }, { ck: w && x.id === w.id ? '✓' : x.min ? '◆' : '' }]; }) : [['No Windows', null, { dis: true }]])
      .concat(['-', ['Bring All to Front', restoreAll, { dis: !all.length }], ['Close All', function () { all.forEach(function (x) { D.close(x.id); }); }, { dis: !all.length }]]); },
    help: function () { return [['Herb Help', function () { SETTINGS('faq'); }], '-', { lab: 'Shortcuts' },
      ['Spotlight', null, { k: '⌃Space', dis: true }], ['Launchpad', null, { k: 'F4', dis: true }], ['Close menus', null, { k: 'esc', dis: true }]]; },
    proxy: function () { return [{ lab: 'Herb proxy' }, [proxyText() || 'Checking…', null, { dis: true }], '-',
      ['Check Again', function () { try { D.recheck(); } catch (e) {} }], ['Proxy Settings…', function () { SETTINGS('proxy'); }]]; },
    clock: function () { return [[new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), null, { dis: true }], '-',
      [S.get('clock24') ? 'Use 12-Hour Clock' : 'Use 24-Hour Clock', function () { S.set('clock24', !S.get('clock24')); tick(); }],
      ['Date & Time Settings…', function () { SETTINGS('taskbar'); }]]; },
  };
  var openM = null;
  function closeMenu() { menu.classList.remove('on'); openM = null; mb.querySelectorAll('button.on').forEach(function (b) { b.classList.remove('on'); }); }
  function showMenu(name, btn) {
    closeMenu(); closeCC(); if (!MENUS[name]) return; openM = name; btn.classList.add('on'); menu.innerHTML = '';
    MENUS[name]().forEach(function (it) {
      if (it === '-') return menu.appendChild(document.createElement('hr'));
      if (it.lab) { var l = document.createElement('div'); l.className = 'lab'; l.textContent = it.lab; return menu.appendChild(l); }
      var o = it[2] || {}, b = document.createElement('button');
      b.innerHTML = (name === 'window' ? '<span class="ck"></span>' : '') + '<span class="t"></span>' + (o.k ? '<span class="k"></span>' : '');
      b.querySelector('.t').textContent = it[0]; if (o.k) b.querySelector('.k').textContent = o.k; if (o.ck) b.querySelector('.ck').textContent = o.ck;
      b.disabled = !!o.dis || !it[1]; b.onclick = function () { closeMenu(); it[1](); }; menu.appendChild(b);
    });
    menu.classList.add('on'); var r = btn.getBoundingClientRect(), mw = menu.offsetWidth;
    menu.style.top = (r.bottom + 2) + 'px'; menu.style.left = Math.max(4, Math.min(r.left, innerWidth - mw - 6)) + 'px';
  }
  mb.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-m]'); if (!b) return; var m = b.dataset.m;
    if (m === 'spot') { closeMenu(); return spot(); } if (m === 'cc') { closeMenu(); return cc(); }
    if (openM === m) closeMenu(); else showMenu(m, b);
  });
  // slide across the menu bar with a menu open, like you would on a Mac
  mb.addEventListener('mouseover', function (e) { if (!openM) return; var b = e.target.closest('button[data-m]'); if (b && MENUS[b.dataset.m] && b.dataset.m !== openM) showMenu(b.dataset.m, b); });
  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest('#mmenu') && !e.target.closest('#menubar')) closeMenu();
    if (!e.target.closest('#mcc') && !e.target.closest('[data-m=cc]')) closeCC();
    if (!e.target.closest('#spot') && !e.target.closest('[data-m=spot]') && !e.target.closest('[data-m=file]')) spot(false);
  }, true);
  // clicking into an app (an iframe) doesn't reach this page, so close menus when the page loses focus too
  addEventListener('blur', function () { closeMenu(); closeCC(); });

  // proxy status, mirrored from the (hidden) tray
  function proxyText() { var t = $('stxt'); return t ? t.textContent : ''; }
  function paintProxy() {
    var d = $('sdot'), t = $('stxt'), b = mb.querySelector('.pms'); if (!d || !b) return;
    b.querySelector('.pdot').className = 'pdot' + (d.classList.contains('ok') ? ' ok' : d.classList.contains('bad') ? ' bad' : '');
    b.querySelector('.pt').textContent = t ? t.textContent : ''; b.style.display = S.get('showTray') === false ? 'none' : '';
  }
  addEventListener('herb:wisp-status', paintProxy); setInterval(paintProxy, 3000); paintProxy();

  // clock: "Tue Dec 8  3:42 PM"
  function tick() {
    var d = new Date(), h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    var t = S.get('clock24') ? ('0' + h).slice(-2) + ':' + m : ((h + 11) % 12 + 1) + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM');
    var day = S.get('showDate') === false ? '' : d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ';
    mb.querySelector('.clk').textContent = S.get('showClock') === false ? '' : day + t;
  }
  tick(); setInterval(tick, 5000);

  // ---------------- Dock ----------------
  var TB = $('taskbar'), SB = $('start-btn');
  function dockIcons() {
    SB.innerHTML = HerbIcons.app({ id: 'launchpad', title: 'Launchpad', icon: 'apps', colors: ['#c7d2fe', '#6366f1'] }, 52); SB.dataset.name = 'Launchpad'; SB.removeAttribute('title');
    TB.querySelectorAll('.tbbtn[title]').forEach(function (b) { b.dataset.name = b.title; b.removeAttribute('title'); });
  }
  SB.onclick = function (e) { e.stopPropagation(); lp(); };
  new MutationObserver(dockIcons).observe($('tbapps'), { childList: true }); dockIcons();
  var ap = D.apply; D.apply = function () { var r = ap.apply(this, arguments); dockIcons(); tick(); paintProxy(); return r; };   // the classic layout code redraws the start button; put Launchpad back

  // magnification: icons near the pointer grow, like the real thing
  var centers = null;
  TB.addEventListener('mouseenter', function () { if (!S.get('dockMagnify')) return; centers = [].map.call(TB.querySelectorAll('.tbbtn'), function (b) { var r = b.getBoundingClientRect(); return [b, r.left + r.width / 2]; }); TB.classList.add('mag'); });
  TB.addEventListener('mousemove', function (e) {
    if (!centers) return; var dk = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dk')) || 52, R = dk * 2.8;
    centers.forEach(function (c) { var d = Math.abs(e.clientX - c[1]); c[0].style.setProperty('--m', d < R ? (1 + 0.6 * Math.cos(d / R * Math.PI / 2)).toFixed(3) : 1); });
  });
  TB.addEventListener('mouseleave', function () { if (centers) centers.forEach(function (c) { c[0].style.removeProperty('--m'); }); centers = null; TB.classList.remove('mag'); });
  // apps bounce in the Dock when they open
  var running = {};
  document.addEventListener('herb:wins', function () {
    var now = {}; D.windows().forEach(function (w) { now[w.id] = 1; if (!running[w.id]) { var b = TB.querySelector('.tbbtn[data-app="' + w.id + '"]'); if (b) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); setTimeout(function () { b.classList.remove('bounce'); }, 1300); } } });
    running = now;
  });
  // auto-hide Dock: peek when the pointer reaches the bottom edge
  document.addEventListener('mousemove', function (e) { if (!document.documentElement.classList.contains('dock-hide')) return; if (e.clientY > innerHeight - 6) TB.classList.add('peek'); else if (!e.target.closest('#taskbar')) TB.classList.remove('peek'); });

  // ---------------- Launchpad ----------------
  var L = document.createElement('div'); L.id = 'lpad'; L.innerHTML = '<input class="q" type="text" placeholder="Search" autocomplete="off" spellcheck="false"><div class="g"></div>'; desk.appendChild(L);
  var lq = L.querySelector('.q'), lg = L.querySelector('.g');
  function drawLp() {
    var q = lq.value.trim().toLowerCase(); lg.innerHTML = '';
    D.apps.filter(function (a) { return !q || a.title.toLowerCase().indexOf(q) >= 0; }).forEach(function (a) {
      var b = document.createElement('button'); b.innerHTML = HerbIcons.app(a, 96) + '<span class="n"></span>'; b.querySelector('.n').textContent = a.title;
      b.onclick = function (e) { e.stopPropagation(); lp(false); D.open(a.id); }; lg.appendChild(b);
    });
  }
  function lp(on) {
    if (on === undefined) on = !L.classList.contains('on'); closeMenu(); closeCC(); spot(false);
    if (on) { lq.value = ''; drawLp(); L.classList.remove('out'); L.classList.add('on'); setTimeout(function () { try { lq.focus(); } catch (e) {} }, 30); }
    else if (L.classList.contains('on')) { L.classList.add('out'); setTimeout(function () { L.classList.remove('on', 'out'); }, 170); }
  }
  lq.addEventListener('input', drawLp);
  lq.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var f = lg.querySelector('button'); if (f) f.click(); } });
  L.addEventListener('click', function (e) { if (e.target === L || e.target === lg) lp(false); });

  // ---------------- Spotlight ----------------
  var SP = document.createElement('div'); SP.id = 'spot';
  SP.innerHTML = '<div class="in">' + IC.search + '<input type="text" placeholder="Spotlight Search" autocomplete="off" spellcheck="false"></div><div class="res"></div>'; desk.appendChild(SP);
  var si = SP.querySelector('input'), sr = SP.querySelector('.res'), sel = 0, hits = [];
  function drawSpot() {
    var q = si.value.trim(), ql = q.toLowerCase(); hits = []; sr.innerHTML = ''; if (!q) return;
    var apps = D.apps.filter(function (a) { return a.title.toLowerCase().indexOf(ql) >= 0; }).sort(function (a, b) { return a.title.toLowerCase().indexOf(ql) - b.title.toLowerCase().indexOf(ql); });
    function head(t) { var h = document.createElement('div'); h.className = 'h'; h.textContent = t; sr.appendChild(h); }
    function row(icon, label, note, go) { var b = document.createElement('button'); b.innerHTML = icon + '<span class="n"></span><small></small>'; b.querySelector('.n').textContent = label; b.querySelector('small').textContent = note;
      var i = hits.length; b.onmouseenter = function () { sel = i; mark(); }; b.onclick = go; hits.push(b); sr.appendChild(b); }
    if (apps.length) { head('Applications'); apps.forEach(function (a) { row(HerbIcons.app(a, 24), a.title, 'Application', function () { spot(false); D.open(a.id); }); }); }
    var url = /^[\w-]+(\.[\w-]+)+(\/\S*)?$|^https?:\/\//i.test(q);
    head(url ? 'Website' : 'Web'); row(HerbIcons.tile('browser', 24), url ? q : 'Search the web for “' + q + '”', 'Web Browser', function () { spot(false); D.openUrl(q); });
    sel = 0; mark();
  }
  function mark() { hits.forEach(function (b, i) { b.classList.toggle('sel', i === sel); }); if (hits[sel]) hits[sel].scrollIntoView({ block: 'nearest' }); }
  function spot(on) {
    if (on === undefined) on = !SP.classList.contains('on');
    if (on) { closeMenu(); closeCC(); if (L.classList.contains('on')) lp(false); si.value = ''; drawSpot(); SP.classList.add('on'); setTimeout(function () { try { si.focus(); } catch (e) {} }, 20); }
    else SP.classList.remove('on');
  }
  si.addEventListener('input', drawSpot);
  si.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(hits.length - 1, sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === 'Enter' && hits[sel]) hits[sel].click();
  });

  // ---------------- Control Center ----------------
  var CC = document.createElement('div'); CC.id = 'mcc'; desk.appendChild(CC);
  function isLight() { return document.documentElement.classList.contains('th-light'); }
  function setLight(on) {
    if (on === isLight()) return;
    if (on) { try { localStorage.setItem('herb.mac.dark', S.get('theme')); } catch (e) {} S.set('theme', 'snow'); }
    else { var t = null; try { t = localStorage.getItem('herb.mac.dark'); } catch (e) {} S.set('theme', t && t !== 'snow' ? t : 'emerald'); }
    D.apply(); drawCC();
  }
  function drawCC() {
    var ok = $('sdot') && $('sdot').classList.contains('ok');
    CC.innerHTML = '<div class="blk"><button class="tg' + (ok ? ' on' : '') + '" data-a="proxy"><i>' + IC.wave + '</i><span><b>Proxy</b><small></small></span></button>' +
      (window.HERB_LITE ? '' : '<button class="tg" data-a="cloak"><i>' + IC.shield + '</i><span><b>Cloak</b><small>about:blank</small></span></button>' +
      '<button class="tg" data-a="vcloak"><i>' + IC.tv + '</i><span><b>Video Cloak</b><small>Send to TV</small></span></button>') + '</div>' +
      '<div style="display:grid;gap:9px"><button class="blk big" data-a="full">' + IC.full + (document.fullscreenElement ? 'Exit Full Screen' : 'Full Screen') + '</button>' +
      '<button class="blk big" data-a="desk">' + IC.desk + 'Show Desktop</button></div>' +
      '<div class="blk wide"><div class="t">Appearance</div><div class="sw2"><button data-a="dark"' + (isLight() ? '' : ' class="on"') + '>Dark</button><button data-a="light"' + (isLight() ? ' class="on"' : '') + '>Light</button></div></div>' +
      '<div class="blk wide"><div class="t">Dock</div><div class="sw2"><button data-a="mag"' + (S.get('dockMagnify') ? ' class="on"' : '') + '>Magnification</button><button data-a="hide"' + (S.get('taskbarAutohide') ? ' class="on"' : '') + '>Auto-hide</button></div></div>' +
      '<button class="blk wide tg" data-a="set"><i>' + IC.gear + '</i><span><b>Settings…</b></span></button>';
    CC.querySelector('[data-a=proxy] small').textContent = ($('stxt') && $('stxt').textContent) || 'Checking…';
  }
  CC.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
    if (a === 'proxy') { closeCC(); SETTINGS('proxy'); } else if (a === 'cloak') { closeCC(); D.cloak(); } else if (a === 'vcloak') { closeCC(); D.open('cloak'); }
    else if (a === 'full') { closeCC(); fullscreen(); } else if (a === 'desk') { closeCC(); D.showDesktop(); }
    else if (a === 'dark' || a === 'light') setLight(a === 'light');
    else if (a === 'mag') { S.set('dockMagnify', !S.get('dockMagnify')); drawCC(); }
    else if (a === 'hide') { S.set('taskbarAutohide', !S.get('taskbarAutohide')); D.apply(); drawCC(); }
    else if (a === 'set') { closeCC(); SETTINGS(); }
  });
  function cc(on) { if (on === undefined) on = !CC.classList.contains('on'); if (on) { drawCC(); CC.classList.add('on'); mb.querySelector('[data-m=cc]').classList.add('on'); } else closeCC(); }
  function closeCC() { CC.classList.remove('on'); var b = mb.querySelector('[data-m=cc]'); if (b) b.classList.remove('on'); }

  // ---------------- keys ----------------
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeMenu(); closeCC(); spot(false); lp(false); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === ' ' || e.code === 'Space')) { e.preventDefault(); spot(); }
    else if (e.key === 'F4') { e.preventDefault(); lp(); }
  });

  window.HerbMac = { launchpad: lp, spotlight: spot, controlCenter: cc, menu: function (n) { var b = mb.querySelector('[data-m="' + n + '"]'); if (b) showMenu(n, b); } };
})();
