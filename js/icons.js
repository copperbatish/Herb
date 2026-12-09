// Herb icon set: hand-drawn 24px glyphs rendered on gradient squircles.
(function () {
  var G = {
    browser: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    bubble: '<path d="M12 4.5c4.7 0 8.5 3 8.5 6.8s-3.8 6.8-8.5 6.8c-.9 0-1.8-.1-2.6-.3L5 19.5l1.1-3.3C4.6 15 3.5 13.3 3.5 11.3 3.5 7.5 7.3 4.5 12 4.5z"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    vm: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    movies: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>',
    cloak: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/><path d="M8.5 13V9.8a3.5 3.5 0 0 1 7 0V13l-1.2-.9-1.1.9-1.2-.9-1.2.9-1.1-.9z"/>',
    games: '<path d="M7 8h10a4 4 0 0 1 4 4.5l-.6 3.4a2 2 0 0 1-3.4.9L15 15H9l-2 1.8a2 2 0 0 1-3.4-.9L3 12.5A4 4 0 0 1 7 8z"/><path d="M8 10.5v3M6.5 12h3"/><circle cx="15.5" cy="11.5" r=".6" fill="currentColor"/><circle cx="17.5" cy="13" r=".6" fill="currentColor"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h3M11 12h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="9" cy="12" r="0"/>',
    leaf: '<path d="M5 19C5 10 10 5 20 4c0 10-5 15-14 15z"/><path d="M5 19c3-5 6-8 10-10"/>',
    appearance: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
    proxy: '<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>', min: '<path d="M6 12h12"/>', max: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
    home: '<path d="M4 11l8-7 8 7M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
    ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6"/>',
    admin: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8.5l1.1 2.3 2.5.3-1.9 1.7.5 2.5-2.2-1.3-2.2 1.3.5-2.5-1.9-1.7 2.5-.3z"/>',
    mineplacer: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.6 4.5 4.5 0 0 1 17.5 18z"/>',
    ui: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    store: '<path d="M5 8h14l-1 11H6z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
    shows: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M10.5 8.5v4l3.5-2z" fill="currentColor"/>',
    rail: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9 4.5v15"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    // extra symbols for App Store apps and custom icons
    music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
    pen: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    puzzle: '<path d="M10 4a2 2 0 0 1 4 0v2h4v4h-2a2 2 0 0 0 0 4h2v4h-4v-2a2 2 0 0 0-4 0v2H6v-4h2a2 2 0 0 0 0-4H6V6h4z"/>',
    rocket: '<path d="M12 3c3.5 2 5 5.5 5 9l-2 3H9l-2-3c0-3.5 1.5-7 5-9z"/><circle cx="12" cy="10" r="1.6"/><path d="M9 15l-2.5 3.5L9 18M15 15l2.5 3.5L15 18M12 17v4"/>',
    heart: '<path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z"/>',
    chart: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="6" width="3" height="12" rx="1"/><rect x="15.5" y="13" width="3" height="5" rx="1"/>',
    map: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.5 11.5h.1M12 11.5h.1M15.5 11.5h.1M8.5 15h.1M12 15h.1M15.5 15h.1M8.5 18h.1M12 18h.1M15.5 18h.1"/>',
    bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>',
    paint: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1-.8-1.4-.8-2.3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7.2" r="1.1" fill="currentColor"/><circle cx="15" cy="7.5" r="1.1" fill="currentColor"/>',
    flask: '<path d="M9.5 3h5M10 3v6L4.8 18.2A1.9 1.9 0 0 0 6.5 21h11a1.9 1.9 0 0 0 1.7-2.8L14 9V3"/><path d="M7.5 15h9"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
    apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  };
  var COLORS = {
    browser: ['#34d399', '#0d9488'], bubble: ['#65f08a', '#12b83a'], chat: ['#60a5fa', '#4f46e5'], vm: ['#fb923c', '#e11d48'], leaf: ['#7ee787', '#16a34a'],
    movies: ['#f472b6', '#9333ea'], cloak: ['#6366f1', '#1e1b4b'], cloud: ['#38bdf8', '#4f46e5'], games: ['#a3e635', '#16a34a'], settings: ['#94a3b8', '#475569'],
    ai: ['#6ee7b7', '#0f766e'], admin: ['#fbbf24', '#dc2626'], mineplacer: ['#a78bfa', '#6d28d9'], store: ['#38bdf8', '#2563eb'], shows: ['#f87171', '#b91c1c'],
  };
  window.HerbIcons = {
    glyph: function (name, size, stroke) {
      return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (stroke || 1.8) + '" stroke-linecap="round" stroke-linejoin="round">' + (G[name] || '') + '</svg>';
    },
    // gradient squircle with white glyph
    // App icon. The look comes from CSS (.hicon in herb.css): minimal dark glass with a glowing accent glyph by default,
    // or the per-app colour gradient (--c1/--c2) when Settings > Appearance > Icon style is "Colorful".
    tile: function (name, px, c) {
      c = c || COLORS[name] || ['#34d399', '#0d9488']; px = px || 56;
      return '<span class="hicon" style="width:' + px + 'px;height:' + px + 'px;border-radius:' + Math.round(px * .27) + 'px;--c1:' + c[0] + ';--c2:' + c[1] + '">' + HerbIcons.glyph(name, Math.round(px * .5), 1.6) + '</span>';
    },
    letter: function (ch, px, c) {
      c = c || ['#34d399', '#0d9488']; px = px || 56;
      return '<span class="hicon ltr" style="width:' + px + 'px;height:' + px + 'px;border-radius:' + Math.round(px * .27) + 'px;--c1:' + c[0] + ';--c2:' + c[1] + ';font-size:' + Math.round(px * .4) + 'px">' + ch + '</span>';
    },
    colors: COLORS,
    // A picture icon (Messages' bubble, or one you drew). raw = shown exactly as drawn; otherwise Herb rounds the corners.
    img: function (src, px, id, raw) {
      px = px || 56;
      return '<span class="hicon himg' + (raw ? ' raw' : '') + '"' + (id ? ' data-hi="' + id + '"' : '') + ' style="width:' + px + 'px;height:' + px + 'px;border-radius:' + (raw ? 0 : Math.round(px * .225)) + 'px"><img src="' + src + '" alt="" draggable="false" loading="lazy"></span>';
    },
    // THE icon for an app. Pecking order: your custom icon in icons/desktop/<app id>/ > the app's own picture > Herb's drawn one.
    app: function (a, px) {
      var mine = HerbIcons.parse(MY[a.id]); if (mine) a = Object.assign({}, a, mine.img ? { img: mine.img } : { img: null, icon: mine.icon, colors: mine.colors, store: false });
      else if (a.iconStr) { var own = HerbIcons.parse(a.iconStr); if (own) a = Object.assign({}, a, own.img ? { img: own.img } : { icon: own.icon, colors: own.colors, store: false }); }
      var c = mine ? null : CUSTOM[a.id];
      if (c) return HerbIcons.img(ICON_BASE + a.id + '/' + c, px, a.id, /raw/.test(c));
      var h;
      if (a.img) h = HerbIcons.img(a.img, px);
      else if (a.store && (!a.icon || a.icon === 'apps')) h = HerbIcons.letter((a.title || '?').charAt(0).toUpperCase(), px);
      else h = HerbIcons.tile(a.icon, px, a.colors);
      return h.replace('<span class="hicon', '<span data-hi="' + a.id + '" data-hpx="' + (px || 56) + '" class="hicon');   // tagged so a custom icon can swap in later
    },
    custom: function () { return CUSTOM; },
    // symbols people can pick for an app (App Store submissions, Change Icon)
    names: function () { return ['apps', 'games', 'browser', 'bubble', 'chat', 'movies', 'music', 'shows', 'book', 'pen', 'paint', 'camera', 'puzzle', 'rocket', 'trophy', 'star', 'heart',
      'chart', 'calc', 'map', 'cloud', 'sun', 'bolt', 'flask', 'code', 'ai', 'home', 'user', 'shield', 'store', 'settings', 'vm', 'mineplacer']; },
    // An icon saved as text: "glyph:<symbol>:#rrggbb:#rrggbb" (symbol on a gradient) or a small data:image picture.
    parse: function (v) {
      if (typeof v !== 'string') return null; var m = /^glyph:([a-z]{2,20}):(#[0-9a-f]{6}):(#[0-9a-f]{6})$/i.exec(v);
      if (m) return G[m[1]] ? { icon: m[1], colors: [m[2], m[3]] } : null;
      if (/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(v) && v.length <= 60000) return { img: v };
      return null;
    },
    // re-draw one app's icon everywhere it's showing (after a custom icon arrives or someone picks a new one)
    refresh: function (a) {
      document.querySelectorAll('[data-hi="' + a.id + '"]').forEach(function (el) {
        var px = +el.getAttribute('data-hpx') || el.offsetWidth || 56, t = document.createElement('span'); t.innerHTML = HerbIcons.app(a, px);
        var n = t.firstChild; if (!n.getAttribute('data-hpx')) n.setAttribute('data-hpx', px); el.replaceWith(n);
      });
    },
    // icons someone picked for themselves (right-click › Change Icon…). Only on this device, so pictures stay off the account.
    mine: function (id, v) {
      if (v === undefined) return MY[id] || null;
      if (v) MY[id] = v; else delete MY[id];
      try { localStorage.setItem('herb.myicons', JSON.stringify(MY)); } catch (e) {}
    },
  };

  // ---- custom icons (icons/desktop/<app id>/icon.png, listed in icons/desktop/icons.json by a GitHub Action) ----
  // The list is remembered on the device so icons show instantly next time; a fresh copy is fetched on every load.
  var ICON_BASE = '/icons/desktop/', CUSTOM = {}, MY = {};
  try { MY = JSON.parse(localStorage.getItem('herb.myicons') || '{}') || {}; } catch (e) {}
  try { CUSTOM = JSON.parse(localStorage.getItem('herb.icons.custom') || '{}') || {}; } catch (e) {}
  function swapIn() {
    document.querySelectorAll('[data-hi]').forEach(function (el) {
      var id = el.getAttribute('data-hi'), f = CUSTOM[id]; if (!f || el.classList.contains('himg') && el.querySelector('img').getAttribute('src').indexOf(ICON_BASE + id + '/') === 0) return;
      var px = +el.getAttribute('data-hpx') || el.offsetWidth || 56, t = document.createElement('span');
      t.innerHTML = HerbIcons.img(ICON_BASE + id + '/' + f, px, id, /raw/.test(f)); el.replaceWith(t.firstChild);
    });
  }
  fetch(ICON_BASE + 'icons.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || typeof j !== 'object' || !j.icons) return; var m = {};
    Object.keys(j.icons).forEach(function (id) { if (/^[\w-]+$/.test(id) && /^[\w.-]+\.(png|svg|webp|jpg)$/i.test(j.icons[id])) m[id] = j.icons[id] + (j.v ? '?v=' + j.v : ''); });
    var changed = JSON.stringify(m) !== JSON.stringify(CUSTOM); CUSTOM = m;
    try { localStorage.setItem('herb.icons.custom', JSON.stringify(m)); } catch (e) {}
    if (changed) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', swapIn); else swapIn(); }   // old icons out, shiny new ones in
  }).catch(function () {});
})();
