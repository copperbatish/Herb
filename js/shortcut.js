// Herb "Share": turn a website or game into its own home-screen app with a name and a photo of your choice.
// HerbShortcut.open({ kind: 'site', url, name, icon }) or ({ kind: 'game', file, name, icon }), icon = an image URL/data URL to start from.
// It opens /apps/app.html on a Herb server; there you use Share → Add to Home Screen. That app then opens the site through Herb's proxy
// (or the game straight from Herb), full screen.
(function () {
  var SIZE = 180;
  function el(tag, css, html) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (html != null) e.innerHTML = html; return e; }
  // square, cover-cropped PNG of an image (photo the user picked, the site's icon, a game's thumbnail)
  function squareIcon(src) {
    return new Promise(function (ok, no) {
      var im = new Image(); if (!/^data:|^blob:/.test(src)) im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var c = document.createElement('canvas'); c.width = c.height = SIZE; var x = c.getContext('2d');
          x.fillStyle = '#0b100e'; x.fillRect(0, 0, SIZE, SIZE);
          var w = im.naturalWidth, h = im.naturalHeight, small = Math.max(w, h) <= 96;
          if (small) { var s2 = Math.round(SIZE * .62); x.imageSmoothingQuality = 'high'; x.drawImage(im, (SIZE - s2) / 2, (SIZE - s2) / 2, s2, s2); }   // favicons: centred, not stretched to the edge
          else { var s = Math.min(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(im, (w - s) / 2, (h - s) / 2, s, s, 0, 0, SIZE, SIZE); }
          ok(c.toDataURL('image/png'));
        } catch (e) { no(e); }
      };
      im.onerror = function () { no(new Error('image')); }; im.src = src;
    });
  }
  function letterIcon(name) {
    var c = document.createElement('canvas'); c.width = c.height = SIZE; var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, SIZE, SIZE); g.addColorStop(0, '#1d3a2e'); g.addColorStop(1, '#0a120e'); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE);
    x.fillStyle = '#5eead4'; x.font = '700 96px system-ui,-apple-system,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((name || '?').charAt(0).toUpperCase(), SIZE / 2, SIZE / 2 + 6);
    return c.toDataURL('image/png');
  }
  // a Herb server that can run the proxy: this page's own address, or (inside the loader file / Google Sites) the best Herb host
  // This page's own address, if it has a usable one. Inside the stable launcher it doesn't (the page lives in a frame whose address reads as "null"),
  // so the server the launcher found is used instead.
  function ownBase() { return window.__TUNNEL_BASE || (/^https?:\/\//.test(location.origin || '') ? location.origin : ''); }
  function hostBase() {
    if (window.HerbConfig && HerbConfig.single && HerbConfig.pageHost) return Promise.resolve(HerbConfig.pageHost()).then(function (h) { return h || ownBase(); });
    var o = ownBase(); if (o) return Promise.resolve(o);
    return fetch('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (u) { return /^https:\/\/[a-z0-9.-]+$/i.test(u || '') ? u : ''; }).catch(function () { return ''; });
  }
  // Herb itself opened from the Home Screen on iPad/iPhone (no Safari around it)
  function iosApp() {
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var sa = navigator.standalone === true; try { sa = sa || matchMedia('(display-mode: standalone)').matches || (window.top !== window && window.top.navigator.standalone === true); } catch (e) {}
    return ios && (sa || !!window.__LAUNCHER);
  }
  // iOS 17+: x-safari-https://… opens the address in the Safari app
  function toSafari(u) {
    var x = 'x-safari-' + u, a = document.createElement('a'); a.href = x; a.target = '_top'; a.rel = 'noopener'; document.body.appendChild(a);
    try { a.click(); } catch (e) { try { window.open(x, '_blank'); } catch (e2) {} } setTimeout(function () { a.remove(); }, 1000);
    setTimeout(function () { if (!document.hidden) { try { window.open(u, '_blank'); } catch (e) {} } }, 1500);   // Safari didn't take over (iOS before 17?): a new window is the best that's left
  }
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  // address of an app without its icon (a profile carries the icon itself)
  function appUrl(o, n) { return o.kind === 'direct' ? o.path + '?n=' + encodeURIComponent(n) : '/apps/app.html?' + (o.kind === 'game' ? 'g=' + encodeURIComponent(o.file) : o.kind === 'page' ? 'a=' + encodeURIComponent(o.page) : 'u=' + encodeURIComponent(o.url)) + '&n=' + encodeURIComponent(n) + (o.auth ? '&auth=1' : ''); }
  // small JPEG of an icon for the trip to Safari (the profile page redraws it as a PNG)
  function smallIcon(d) { return new Promise(function (ok) { if (!d) return ok(''); var im = new Image(); im.onload = function () { try { var c = document.createElement('canvas'); c.width = c.height = 180; var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 180, 180); x.drawImage(im, 0, 0, 180, 180); ok(c.toDataURL('image/jpeg', .88)); } catch (e) { ok(''); } }; im.onerror = function () { ok(''); }; im.src = d; }); }
  // hand a list of apps [{n, u, i}] to the profile page in Safari, which builds one setup file for all of them
  // Messages and the App Store icons need a copy ID in their link, or they can't sign in. Mint a fresh one for each (from the open link) and put it in the address.
  function vmApiBase() {
    var srcs = [
      'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl/url.json',
      'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel/url.json',
      'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json'
    ];
    return srcs.reduce(function (p, src) {
      return p.then(function (found) {
        if (found) return found;
        return fetch(src, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
          .then(function (u) { return /^https:\/\/[a-z0-9.-]+$/i.test(u || '') ? u : ''; }).catch(function () { return ''; });
      });
    }, Promise.resolve(''));
  }
  function withCopyId(base, u) {
    base = base || location.origin;
    var full = /^https?:/.test(u) ? u : base + u, m = /\/apps\/(coppermessage|homestore)(\.html)?(\?|$)/.exec(full);
    if (!m || /[?&]c=/.test(full)) return Promise.resolve(full);
    var app = m[1] === 'homestore' ? 'store' : 'messages';
    var isStatic = /\.(web\.app|firebaseapp\.com)$/i.test(base.replace(/^https?:\/\//, ''));
    var apiP = isStatic ? vmApiBase() : Promise.resolve(base);
    return apiP.then(function (api) {
      if (!api) return full;
      var H = { 'X-Tunnel-Skip-AntiPhishing-Page': 'true' };
      return fetch(api + '/api/copies/migrate?app=' + app + (app === 'messages' ? '&via=store' : ''), { cache: 'no-store', headers: H }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.id) throw 0;
        return fetch(api + '/api/copies/fork', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ id: j.id, app: app }) }).then(function (r) { return r.json(); });
      }).then(function (f) { return f && f.id ? full + (full.indexOf('?') < 0 ? '?' : '&') + 'c=' + encodeURIComponent(f.id) : full; });
    }).catch(function () { return full; });
  }
  function installProfile(list) {
    return hostBase().then(function (base) {
      base = base || location.origin;
      return Promise.all(list.map(function (a) { return withCopyId(base, a.u).then(function (u) { return { n: a.n, u: u, i: a.i || '' }; }); })).then(function (items) { return [base, items]; });
    }).then(function (bi) {
      var base = bi[0] || location.origin, json = JSON.stringify(bi[1]);
      var b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      var u = base + '/apps/profile.html#a=' + b64;
      if (iosApp()) { toSafari(u); return { url: u, handedOff: true, ios: true }; }
      try { var w = window.open(u, '_blank'); if (w) return { url: u, handedOff: true, ios: false }; } catch (e) {}
      return { url: u, handedOff: false, ios: false };
    });
  }
  function open(o) {
    o = o || {}; var name = String(o.name || 'App').slice(0, 40), icon = null, base = null;
    var css = document.getElementById('herb-sc-css');
    if (!css) { css = el('style'); css.id = 'herb-sc-css'; css.textContent =
      '.hsc-back{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.55);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left));font:14px/1.45 system-ui,-apple-system,sans-serif}' +
      '.hsc{width:min(400px,100%);max-height:90dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--surface,#0e1412);color:var(--text,#e9f1ec);border:1px solid var(--border,rgba(255,255,255,.1));border-radius:20px;padding:22px;box-shadow:0 30px 80px rgba(0,0,0,.55);box-sizing:border-box}' +
      '.hsc h3{margin:0 0 4px;font-size:18px}.hsc .sub{color:var(--muted,#8a9a91);font-size:13px;margin:0 0 16px}' +
      '.hsc .row{display:flex;gap:16px;align-items:center;margin-bottom:16px}.hsc .ic{width:84px;height:84px;border-radius:20px;flex:none;object-fit:cover;background:#111;box-shadow:0 8px 24px rgba(0,0,0,.4)}' +
      '.hsc .col{flex:1;display:flex;flex-direction:column;gap:8px;min-width:0}.hsc input[type=text]{height:42px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,.12));background:rgba(255,255,255,.04);color:inherit;padding:0 12px;font:inherit;width:100%;box-sizing:border-box}' +
      '.hsc button{font:inherit;cursor:pointer;border-radius:10px;min-height:40px;padding:9px 14px;border:1px solid var(--border,rgba(255,255,255,.12));background:rgba(255,255,255,.05);color:inherit}' +
      '.hsc button:disabled{opacity:.55;cursor:default}' +
      '.hsc .go{background:rgb(var(--accent-rgb,52,211,153));color:#03110a;border:0;font-weight:700}.hsc .btns{display:flex;gap:8px;justify-content:flex-end}.hsc .note{font-size:12px;color:var(--muted,#8a9a91);margin:0 0 14px}' +
      '.hsc .err{color:#f87171;font-size:12.5px;min-height:0;margin-bottom:8px}.hsc .hsc-steps{margin:0;padding-left:20px;line-height:1.7}.hsc .hsc-steps .k{display:inline-block;min-width:18px;text-align:center;border:1px solid var(--border,rgba(255,255,255,.2));border-radius:5px;font-size:11px;line-height:16px}.hsc a{color:rgb(var(--accent-rgb,52,211,153))}' +
      '.hsc .fbk{width:100%;min-height:40px;margin-top:10px;background:none;border:0;color:var(--muted,#8a9a91);font-size:12.5px;padding:10px 12px;text-decoration:underline}.hsc .fbk:not([hidden]){display:block}';
      document.head.appendChild(css); }
    var back = el('div'); back.className = 'hsc-back';
    back.innerHTML = '<div class="hsc" role="dialog" aria-label="Add to Home Screen"><h3>Add to Home Screen</h3><p class="sub">' + (o.sub || ('Make ' + (o.kind === 'game' ? 'this game' : 'this site') + ' its own app' + (o.kind === 'game' ? '.' : ' that opens through Herb\u2019s proxy.'))) + '</p>' +
      '<div class="row"><img class="ic" alt=""><div class="col"><input type="text" class="nm" maxlength="40" placeholder="App name"><button type="button" class="pick">Choose photo…</button><input type="file" accept="image/*" hidden></div></div>' +
      '<p class="note hsc-note"></p><div class="err"></div><div class="btns"><button type="button" class="cancel">Cancel</button><button type="button" class="alt" hidden>Open page</button><button type="button" class="go">Create app</button></div><button type="button" class="fbk" hidden>Or add it the old way: Add to Home Screen in Safari</button></div>';
    document.body.appendChild(back);
    var q = function (s) { return back.querySelector(s); }, img = q('.ic'), nm = q('.nm'), file = q('input[type=file]');
    hostBase().then(function (b) { base = b || location.origin; var g = q('.go'); if (g && g.textContent !== 'Preparing…') { g.disabled = false; g.style.opacity = ''; } });
    nm.value = name; function setIcon(d) { icon = d; img.src = d; }
    setIcon(letterIcon(name));
    function loadIcon(src) {
      if (!src) return;
      squareIcon(src).then(function (d) { if (!q('.hsc').dataset.photo && back.isConnected) setIcon(d); }, function () {   // CDN copy missing or blocked: try Herb's own copy of the same file
        var m = /^https:\/\/[^/]*jsdelivr\.net\/gh\/[^/]+\/[^/@]+@[^/]+(\/.*)$/.exec(src);
        if (m) squareIcon(m[1]).then(function (d) { if (!q('.hsc').dataset.photo && back.isConnected) setIcon(d); }, function () {});
      });
    }
    loadIcon(o.icon);
    nm.oninput = function () { if (!o.icon && !q('.hsc').dataset.photo) setIcon(letterIcon(nm.value)); };
    q('.pick').onclick = function () { file.click(); };
    file.onchange = function () { var f = file.files[0]; if (!f) return; var u = URL.createObjectURL(f); squareIcon(u).then(function (d) { q('.hsc').dataset.photo = '1'; setIcon(d); }, function () { q('.err').textContent = 'That photo couldn’t be read.'; }).then(function () { URL.revokeObjectURL(u); }); };
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() { document.removeEventListener('keydown', onKey); back.remove(); }
    document.addEventListener('keydown', onKey);
    q('.cancel').onclick = close; back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
    // Add to Home Screen only exists in Safari's own Share menu (a website's share sheet doesn't have it), so the app opens in the browser first
    q('.hsc-note').innerHTML = '<ol class="hsc-steps"><li>Tap <b>Open in Safari</b> below.</li><li>In Safari, tap <b>Share</b> <span class="k">\u2191</span>.</li><li>Tap <b>More</b> <span class="k">\u2026</span> if you don\u2019t see the next step.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>';
    q('.go').textContent = 'Open in Safari';
    var canShare = false;
    if (!canShare) q('.go').onclick = function () {
      var n = nm.value.trim() || name, w = null;
      // Herb running as a home-screen app: a new window would open in iOS's in-app viewer (no Add to Home Screen), so hand the page to Safari itself
      if (iosApp()) {   // from a Home Screen app the only way to Add to Home Screen is Safari itself
        if (base) { toSafari(base + appPath(o, n)); close(); } else q('.err').textContent = 'Still getting ready. Try again in a second.';
        return;
      }
      try { w = window.open('', '_blank'); } catch (e) {}   // open now, while the click still counts (popup blockers)
      hostBase().then(function (b) {
        var u = (b || location.origin) + appPath(o, n);
        if (w) { w.location.href = u; close(); }
        else { q('.err').innerHTML = 'Your browser blocked the new tab. <a target="_blank" rel="noopener">Open it here</a>.'; q('.err a').href = u; }
      });
    };
    function appPath(o, n) { if (o.kind === 'direct') return o.path + '?n=' + encodeURIComponent(n) + '#i=' + encodeURIComponent(icon || '');   // a page that is its own Home Screen app: it takes your name and photo
      return '/apps/app.html?' + (o.kind === 'game' ? 'g=' + encodeURIComponent(o.file) : o.kind === 'page' ? 'a=' + encodeURIComponent(o.page) : 'u=' + encodeURIComponent(o.url)) + '&n=' + encodeURIComponent(n) + '#i=' + encodeURIComponent(icon || ''); }
    // iPad/iPhone: install with a setup file (profile) first; the Safari Add to Home Screen way stays as the fallback
    if (isIOS()) {
      var oldGo = q('.go').onclick, oldNote = q('.hsc-note').innerHTML, fb = q('.fbk');
      q('.hsc-note').innerHTML = '<ol class="hsc-steps"><li>Tap <b>Install</b>, then <b>Download</b> and <b>Allow</b> in Safari.</li><li>Open <b>Settings</b> › <b>Profile Downloaded</b> › <b>Install</b>.</li></ol>';
      q('.go').textContent = 'Install';
      q('.go').onclick = function () {
        var n = nm.value.trim() || name, goBtn = q('.go'), errEl = q('.err');
        goBtn.disabled = true; goBtn.textContent = 'Preparing…'; errEl.textContent = '';
        smallIcon(icon).then(function (i) { return installProfile([{ n: n, u: appUrl(o, n), i: i }]); })
          .then(function (res) {
            if (!back.isConnected) return;
            if (res && res.handedOff === false && res.url) {
              goBtn.disabled = false; goBtn.textContent = 'Install';
              errEl.innerHTML = 'Pop-up blocked. <a target="_blank" rel="noopener">Open install page</a>';
              errEl.querySelector('a').href = res.url;
              return;
            }
            if (res && res.ios && res.url) {
              setTimeout(function () {
                if (!back.isConnected) return;
                if (document.hidden) { close(); return; }
                goBtn.disabled = false; goBtn.textContent = 'Install';
                errEl.innerHTML = 'Didn\u2019t switch to Safari? <a target="_blank" rel="noopener">Open install page</a>';
                errEl.querySelector('a').href = res.url;
              }, 900);
              return;
            }
            close();
          }, function () {
            if (!back.isConnected) return;
            goBtn.disabled = false; goBtn.textContent = 'Install';
            errEl.textContent = 'Couldn\u2019t build the setup file. Try again or use Safari below.';
          });
      };
      fb.hidden = false; fb.onclick = function () { q('.hsc-note').innerHTML = oldNote; q('.go').textContent = 'Open in Safari'; q('.go').onclick = oldGo; fb.hidden = true; q('.err').textContent = ''; };
    }
    setTimeout(function () { try { nm.focus(); nm.select(); } catch (e) {} }, 30);
    return { close: close, setIcon: loadIcon };
  }
  window.HerbShortcut = { open: open, squareIcon: squareIcon, appUrl: appUrl, smallIcon: smallIcon, installProfile: installProfile };
})();
