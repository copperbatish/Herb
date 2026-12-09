// Herb App Store (shell side): optional apps stay off the desktop until installed. The installed list lives in
// Herb settings ("installed"), so it syncs with the account like every other setting.
(function () {
  if (window.HERB_LITE === true) return;   // Herb Lite has no App Store. This file hitches a ride in the shared bundle and then naps
  var CATALOG = [
    { id: 'minigames', title: 'Minigames', icon: 'games', src: '/apps/minigames.html', w: 820, h: 760, tag: 'Games', unreleased: true,
      desc: 'Chess, checkers, 8 Ball, tic-tac-toe and four in a row for two players on one device.' },
    { id: 'shows', title: 'Shows', icon: 'shows', src: '/apps/shows.html', w: 1100, h: 720, tag: 'Streaming',
      desc: 'A Netflix-style home for series. Starts with Unstable SMP Season 1, with Continue Watching and resume.' },
    // a racing game, played through Herb's cloud-gaming page (it already knows how to sneak nitro.car past the filter)
    { id: 'nitro', title: 'nitro.car', icon: 'games', iconStr: 'glyph:bolt:#ffb86b:#f76808', src: '/apps/cloud.html?site=nitro', w: 1200, h: 760, tag: 'Games',
      desc: 'Fast browser car racing. Runs through Herb, so it works on blocked Wi-Fi too.' },
    // Proxied apps: school-game sites in Sprout (Herb's browser) with Inspect and extensions on top. Christmas themes all year, as nature intended
    { id: 'kahoot', title: 'Kahoot!', icon: 'games', iconStr: 'glyph:trophy:#a46bff:#46178f', src: '/apps/proxied.html?site=kahoot', w: 1150, h: 760, tag: 'Proxied apps',
      desc: 'Join a Kahoot with a game PIN. Opens in Sprout, so you get Inspect and your extensions too.' },
    { id: 'blooket', title: 'Blooket', icon: 'games', iconStr: 'glyph:rocket:#3ee0ee:#0b8fa0', src: '/apps/proxied.html?site=blooket', w: 1150, h: 760, tag: 'Proxied apps',
      desc: 'Join a Blooket game. Opens in Sprout, so you get Inspect and your extensions too.' },
    // Messages used to live here; it's built into Herb now (js/desktop.js), so it's always on the desktop
    // not a Herb app: "installing" it puts a separate App Store on your iPad/phone Home Screen (see apps/homestore.html)
    { id: 'homestore', title: 'App Store for iPad', icon: 'store', img: '/images/cloud/appstore-192.png', tag: 'Home Screen', shortcut: true,
      desc: 'Adds an App Store to your iPad Home Screen. From it, install websites as their own Home Screen apps that open through Herb’s proxy.' },
  ];
  // unreleased items: only admins see them, until an admin releases them (Admin > Site)
  function visible(a) { if (!a.unreleased) return true; var st = window.HerbAuth && HerbAuth.state ? HerbAuth.state() : {}; return !!(st && st.admin) || !!(window.HerbSite && HerbSite.released(a.id)); }
  function installed() { var v = HerbSettings.get('installed'); return Array.isArray(v) ? v : []; }
  function metas() { var m = HerbSettings.get('installedMeta'); return m && typeof m === 'object' ? m : {}; }
  // icons people chose for their community apps, kept on this device (pictures are too big for synced settings)
  var CI = 'herb.cicons', DBA = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/store/apps/';
  function cicons() { try { return JSON.parse(localStorage.getItem(CI) || '{}') || {}; } catch (e) { return {}; } }
  function saveIcon(id, v) { var m = cicons(); m[id] = v || ''; try { localStorage.setItem(CI, JSON.stringify(m)); } catch (e) {} }
  function fetchIcon(id) {
    fetch(DBA + encodeURIComponent(id.slice(2)) + '/icon.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      v = HerbIcons.parse(v) ? v : ''; saveIcon(id, v); if (!v) return;
      var a = HerbDesktop.apps.filter(function (x) { return x.id === id; })[0]; if (a) { a.iconStr = v; HerbIcons.refresh(a); }
    }).catch(function () {});
  }
  function reconcile() {
    if (!window.HerbDesktop) return; var on = installed(), mm = metas();
    // community apps: ids look like c_<submissionId>; their title is remembered in installedMeta so the desktop doesn't need the network
    on.forEach(function (id) {
      if (id.indexOf('c_') !== 0 || HerbDesktop.apps.some(function (x) { return x.id === id; })) return;
      var m = mm[id] || {}; HerbDesktop.addApp({ id: id, title: m.title || 'App', icon: 'apps', iconStr: cicons()[id] || null, src: '/apps/community.html?id=' + id.slice(2), w: 900, h: 640, store: true });
      if (!(id in cicons())) fetchIcon(id);
    });
    HerbDesktop.apps.slice().forEach(function (x) { if (x.id.indexOf('c_') === 0 && on.indexOf(x.id) < 0) HerbDesktop.removeApp(x.id); });
    CATALOG.forEach(function (a) {
      if (a.shortcut) return;
      if (a.unreleased && !visible(a)) { if (HerbDesktop.apps.some(function (x) { return x.id === a.id; })) HerbDesktop.removeApp(a.id); return; }
      var has = HerbDesktop.apps.some(function (x) { return x.id === a.id; });
      if (on.indexOf(a.id) >= 0 && !has) HerbDesktop.addApp({ id: a.id, title: a.title, icon: a.icon, iconStr: a.iconStr || null, src: a.src, w: a.w, h: a.h, store: true });
      if (on.indexOf(a.id) < 0 && has) HerbDesktop.removeApp(a.id);
    });
  }
  window.HerbStore = {
    catalog: CATALOG, installed: installed, visible: visible,
    has: function (id) { return installed().indexOf(id) >= 0; },
    install: function (id, meta) {
      if (id.indexOf('c_') === 0 && meta) { var m = Object.assign({}, metas()); m[id] = { title: String(meta.title || 'App').slice(0, 40) }; HerbSettings.set('installedMeta', m); }
      if (meta && meta.icon !== undefined) saveIcon(id, HerbIcons.parse(meta.icon) ? meta.icon : '');
      var l = installed().filter(function (x) { return x !== id; }); l.push(id); HerbSettings.set('installed', l);
      var dk = HerbSettings.get('dockApps'); if (Array.isArray(dk) && dk.indexOf(id) < 0) HerbSettings.set('dockApps', dk.concat(id));   // new apps land on your Dock
      reconcile();
    },
    uninstall: function (id) { HerbSettings.set('installed', installed().filter(function (x) { return x !== id; })); reconcile(); },
  };
  // account sync / other tabs change settings through HerbDesktop.apply or a storage event
  var ap = HerbDesktop.apply; HerbDesktop.apply = function () { var r = ap.apply(this, arguments); reconcile(); return r; };
  addEventListener('storage', function (e) { if (e.key === 'herb.settings') reconcile(); });
  reconcile();
  if (window.HerbSite) HerbSite.onChange(function () { try { reconcile(); } catch (e) {} });
  if (window.HerbAuth) HerbAuth.onChange(function () { try { reconcile(); } catch (e) {} });
})();
