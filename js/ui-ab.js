// Herb 7-day UI A/B/C test (Dec 2026).
// Splits devices evenly into A (Classic), B (New Look), and C (Botanical Glass Desktop).
// Config lives in herb/site/ab (editable from Admin); votes go to herb/uivotes (anonymous visitor ID only).
(function () {
  var TEST_ID = 'ui-2026-12';
  var WEEK_MS = 7 * 86400000;
  var RTDB = 'https://copperchat-4cb91-default-rtdb.firebaseio.com';
  var K_VID = 'herb.ab.vid', K_GRP = 'herb.ab.v2.group', K_SW = 'herb.ab.v2.sw', K_ASK = 'herb.ab.v2.asked', K_VIS = 'herb.ab.v2.visits', K_OUT = 'herb.ab.outbox';
  var GROUPS = ['a', 'b', 'c'];
  function isGrp(g) { return GROUPS.indexOf(g) >= 0; }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function detectArea() {
    var p = (location.pathname || '').toLowerCase();
    if (p.indexOf('coppermessage') >= 0) return 'messages';
    if (p.indexOf('homestore') >= 0) return 'appstore';
    if (p.indexOf('settings') >= 0) return 'settings';
    return 'desktop';
  }
  var AREA = detectArea();

  // Anonymous random visitor ID (no emails, no usernames, no drama)
  var vid = lsGet(K_VID);
  if (!vid || !/^[a-z0-9_-]{8,32}$/i.test(vid)) {
    vid = 'v' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    lsSet(K_VID, vid);
  }

  // Sticky 3-way (A/B/C) assignment unless user switched or admin locked a winner
  var grp = lsGet(K_GRP);
  if (!isGrp(grp)) {
    var rnd = Math.random();
    grp = rnd < 1 / 3 ? 'a' : (rnd < 2 / 3 ? 'b' : 'c');
    lsSet(K_GRP, grp);
  }

  var cfg = {
    id: TEST_ID,
    active: true,
    startedAt: Date.parse('2026-12-16T00:00:00Z'),
    endsAt: Date.parse('2026-12-16T00:00:00Z') + WEEK_MS,
    winner: null
  };

  function effectiveGroup() {
    if (isGrp(cfg.winner)) return cfg.winner;
    if (cfg.active === false) return 'a';
    return grp;
  }

  function applyClass() {
    var g = effectiveGroup();
    var r = document.documentElement;
    r.classList.toggle('ab-a', g === 'a');
    r.classList.toggle('ab-b', g === 'b');
    r.classList.toggle('ab-c', g === 'c');
    if (document.body) {
      document.body.classList.toggle('ab-a', g === 'a');
      document.body.classList.toggle('ab-b', g === 'b');
      document.body.classList.toggle('ab-c', g === 'c');
    }
    // Keep classic Desktop ui-v2 toggle intact for non-Mac desktop fallback
    if (document.body && document.body.classList.contains('ui-desktop') && !document.body.classList.contains('ui-mac')) {
      document.body.classList.add('ui-v2');
    }
  }
  applyClass();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyClass);

  // Sync live experiment config from herb/site/ab (non-blocking)
  function applyCfg(ab) {
    if (!ab || typeof ab !== 'object') return;
    if (ab.id) cfg.id = String(ab.id);
    if (typeof ab.active === 'boolean') cfg.active = ab.active;
    if (typeof ab.startedAt === 'number') cfg.startedAt = ab.startedAt;
    if (typeof ab.endsAt === 'number') cfg.endsAt = ab.endsAt;
    cfg.winner = isGrp(ab.winner) ? ab.winner : null;
    applyClass();
  }
  function loadCfg() {
    try {
      if (window.HerbAuth && HerbAuth.db) {
        HerbAuth.db().ref('herb/site/ab').on('value', function (s) { applyCfg(s.val()); }, function () {});
        return;
      }
    } catch (e) {}
    try {
      fetch(RTDB + '/herb/site/ab.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(applyCfg)
        .catch(function () {});
    } catch (e) {}
  }

  // Send anonymous vote to herb/uivotes/<vid>_<area> (with offline outbox retry)
  function pushVote(key, payload) {
    var sent = false;
    try {
      if (window.HerbAuth && HerbAuth.db) {
        HerbAuth.db().ref('herb/uivotes/' + key).set(payload).catch(function () { queueVote(key, payload); });
        sent = true;
      }
    } catch (e) {}
    if (!sent) {
      try {
        fetch(RTDB + '/herb/uivotes/' + encodeURIComponent(key) + '.json', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(function (r) { if (!r.ok) queueVote(key, payload); }).catch(function () { queueVote(key, payload); });
      } catch (e) { queueVote(key, payload); }
    }
  }
  function queueVote(key, payload) {
    try {
      var box = JSON.parse(lsGet(K_OUT) || '{}');
      box[key] = payload;
      lsSet(K_OUT, JSON.stringify(box));
    } catch (e) {}
  }
  function flushOutbox() {
    try {
      var box = JSON.parse(lsGet(K_OUT) || '{}');
      var keys = Object.keys(box);
      if (!keys.length) return;
      lsSet(K_OUT, '{}');
      keys.forEach(function (k) { pushVote(k, box[k]); });
    } catch (e) {}
  }

  function currentMode() {
    if (AREA === 'messages' || AREA === 'appstore' || AREA === 'settings') return AREA;
    try {
      if (window.HerbSettings && HerbSettings.get) return HerbSettings.get('ui') || 'desktop';
    } catch (e) {}
    return 'desktop';
  }

  function sendFeedback(vote, note) {
    var payload = {
      test: cfg.id || TEST_ID,
      area: AREA,
      mode: currentMode(),
      group: effectiveGroup(),
      vote: vote === 'down' ? 'down' : 'up',
      switched: lsGet(K_SW) === '1',
      note: String(note || '').trim().slice(0, 140),
      t: Date.now()
    };
    pushVote(vid + '_' + AREA, payload);
    markAsked();
  }

  function markAsked() {
    try {
      var m = JSON.parse(lsGet(K_ASK) || '{}');
      m[AREA] = Date.now();
      lsSet(K_ASK, JSON.stringify(m));
    } catch (e) {}
  }
  function wasAsked() {
    try { return !!JSON.parse(lsGet(K_ASK) || '{}')[AREA]; } catch (e) { return false; }
  }

  // Quiet floating feedback bar (never blocks clicks, dismissible in one tap)
  function showPrompt(force) {
    if (!force && (wasAsked() || cfg.winner || cfg.active === false || Date.now() > cfg.endsAt)) return;
    if (document.getElementById('hab-bar')) return;
    var wrap = document.createElement('div');
    wrap.id = 'hab-bar';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'New look feedback');
    var dark = AREA === 'desktop' || AREA === 'settings' || (window.matchMedia && window.matchMedia('(prefers-color-scheme:dark)').matches);
    var bg = dark ? 'rgba(18,22,20,.94)' : 'rgba(255,255,255,.95)';
    var fg = dark ? '#eef6f1' : '#111';
    var bd = dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)';
    var ac = (AREA === 'messages' || AREA === 'appstore') ? '#0a7aff' : '#34d399';
    var acTx = (AREA === 'messages' || AREA === 'appstore') ? '#fff' : '#03110a';
    wrap.innerHTML =
      '<style>' +
      '#hab-bar{position:fixed;right:14px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147482000;width:min(330px,calc(100vw - 28px));' +
      'padding:14px 16px;border-radius:16px;background:' + bg + ';color:' + fg + ';border:1px solid ' + bd + ';' +
      'box-shadow:0 12px 36px rgba(0,0,0,.35);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);' +
      'font:13.5px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif}' +
      '#hab-bar .ht{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600;margin-bottom:8px}' +
      '#hab-bar .hx{background:none;border:0;color:inherit;opacity:.55;cursor:pointer;font-size:18px;line-height:1;padding:2px 6px}' +
      '#hab-bar .hr{display:flex;gap:8px}' +
      '#hab-bar .hb{flex:1;height:36px;border-radius:10px;border:1px solid ' + bd + ';background:transparent;color:inherit;font:600 13px/1 inherit;cursor:pointer}' +
      '#hab-bar .hb.p{background:' + ac + ';color:' + acTx + ';border-color:transparent}' +
      '#hab-bar .hn{width:100%;margin-top:8px;height:34px;padding:0 10px;border-radius:9px;border:1px solid ' + bd + ';background:transparent;color:inherit;font:13px/1 inherit;box-sizing:border-box}' +
      '</style>' +
      '<div class="ht"><span>' + (effectiveGroup() === 'c' ? 'Trying Botanical Glass (C) — like it?' : 'Trying the new look — like it?') + '</span><button class="hx" aria-label="Close">×</button></div>' +
      '<div class="hr"><button class="hb p" data-v="up">Like it</button><button class="hb" data-v="down">Prefer classic</button></div>' +
      '<input class="hn" type="text" maxlength="140" placeholder="Optional quick note (Enter to send)">';

    function close() { markAsked(); wrap.remove(); }
    wrap.querySelector('.hx').onclick = close;
    wrap.querySelectorAll('.hb').forEach(function (b) {
      b.onclick = function () {
        var v = b.dataset.v;
        var note = wrap.querySelector('.hn').value;
        sendFeedback(v, note);
        wrap.innerHTML = '<div style="text-align:center;padding:4px 0;font-weight:600">Thanks — your vote was counted.</div>';
        setTimeout(function () { wrap.remove(); }, 1600);
      };
    });
    wrap.querySelector('.hn').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        sendFeedback('up', this.value);
        wrap.innerHTML = '<div style="text-align:center;padding:4px 0;font-weight:600">Thanks — feedback saved.</div>';
        setTimeout(function () { wrap.remove(); }, 1600);
      }
    });
    document.body.appendChild(wrap);
  }

  // Track visits and gently ask once after 2nd visit in Variant B or C (never during Welcome tour)
  function schedulePrompt() {
    if (AREA === 'settings') return; // Settings already has the inline toggle
    var g = effectiveGroup();
    if ((g !== 'b' && g !== 'c') || wasAsked()) return;
    if (g === 'c' && AREA !== 'desktop') return; // Variant C is Desktop-only
    var v = (parseInt(lsGet(K_VIS + '.' + AREA) || '0', 10) || 0) + 1;
    lsSet(K_VIS + '.' + AREA, String(v));
    if (v >= 2) {
      setTimeout(function () {
        if (document.getElementById('hw')) return; // don't collide with first-run Welcome tour
        showPrompt(false);
      }, 22000);
    }
  }

  window.HerbUIAB = {
    id: TEST_ID,
    variants: GROUPS.slice(),
    area: function () { return AREA; },
    group: effectiveGroup,
    config: function () { return Object.assign({}, cfg); },
    released: function () { return !!cfg.winner || cfg.active === false; },
    set: function (g) {
      if (!isGrp(g)) return;
      if (g !== grp) lsSet(K_SW, '1');
      grp = g;
      lsSet(K_GRP, g);
      applyClass();
      // Sync ancestor Herb frames if called from inside Settings iframe (with cross-origin postMessage fallback)
      var w = window, synced = false;
      for (var i = 0; i < 6; i++) {
        var p; try { p = w.parent; } catch (e) { break; }
        if (!p || p === w) break;
        w = p;
        try { if (w.HerbUIAB && w.HerbUIAB._sync) { w.HerbUIAB._sync(g); synced = true; } } catch (e) {}
      }
      if (!synced && window.parent && window.parent !== window) {
        try { window.parent.postMessage({ herbUIAB: g }, '*'); } catch (e) {}
        try { if (window.top && window.top !== window && window.top !== window.parent) window.top.postMessage({ herbUIAB: g }, '*'); } catch (e) {}
      }
    },
    _sync: function (g) { if (!isGrp(g)) return; grp = g; lsSet(K_GRP, g); applyClass(); },
    vote: sendFeedback,
    ask: function () { showPrompt(true); }
  };

  window.addEventListener('message', function (e) {
    if (e.data && isGrp(e.data.herbUIAB)) window.HerbUIAB._sync(e.data.herbUIAB);
  });

  window.addEventListener('storage', function (e) {
    if (e.key === K_GRP && isGrp(e.newValue)) {
      grp = e.newValue;
      applyClass();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { loadCfg(); flushOutbox(); schedulePrompt(); });
  } else {
    loadCfg(); flushOutbox(); schedulePrompt();
  }
})();
