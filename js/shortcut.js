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
  function hostBase() {
    if (window.HerbConfig && HerbConfig.single && HerbConfig.pageHost) return Promise.resolve(HerbConfig.pageHost()).then(function (h) { return h || location.origin; });
    return Promise.resolve(location.origin);
  }
  function open(o) {
    o = o || {}; var name = String(o.name || 'App').slice(0, 40), icon = null;
    var base = null; hostBase().then(function (b) { base = b; });
    var css = document.getElementById('herb-sc-css');
    if (!css) { css = el('style'); css.id = 'herb-sc-css'; css.textContent =
      '.hsc-back{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;font:14px/1.45 system-ui,-apple-system,sans-serif}' +
      '.hsc{width:min(400px,100%);background:var(--surface,#0e1412);color:var(--text,#e9f1ec);border:1px solid var(--border,rgba(255,255,255,.1));border-radius:20px;padding:22px;box-shadow:0 30px 80px rgba(0,0,0,.55)}' +
      '.hsc h3{margin:0 0 4px;font-size:18px}.hsc .sub{color:var(--muted,#8a9a91);font-size:13px;margin:0 0 16px}' +
      '.hsc .row{display:flex;gap:16px;align-items:center;margin-bottom:16px}.hsc .ic{width:84px;height:84px;border-radius:20px;flex:none;object-fit:cover;background:#111;box-shadow:0 8px 24px rgba(0,0,0,.4)}' +
      '.hsc .col{flex:1;display:flex;flex-direction:column;gap:8px;min-width:0}.hsc input[type=text]{height:38px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,.12));background:rgba(255,255,255,.04);color:inherit;padding:0 12px;font:inherit;width:100%;box-sizing:border-box}' +
      '.hsc button{font:inherit;cursor:pointer;border-radius:10px;padding:9px 14px;border:1px solid var(--border,rgba(255,255,255,.12));background:rgba(255,255,255,.05);color:inherit}' +
      '.hsc .go{background:rgb(var(--accent-rgb,52,211,153));color:#03110a;border:0;font-weight:700}.hsc .btns{display:flex;gap:8px;justify-content:flex-end}.hsc .note{font-size:12px;color:var(--muted,#8a9a91);margin:0 0 14px}' +
      '.hsc .err{color:#f87171;font-size:12.5px;min-height:0}.hsc a{color:rgb(var(--accent-rgb,52,211,153))}';
      document.head.appendChild(css); }
    var back = el('div'); back.className = 'hsc-back';
    back.innerHTML = '<div class="hsc" role="dialog" aria-label="Add to Home Screen"><h3>Add to Home Screen</h3><p class="sub">' + (o.sub || ('Make ' + (o.kind === 'game' ? 'this game' : 'this site') + ' its own app' + (o.kind === 'game' ? '.' : ' that opens through Herb\u2019s proxy.'))) + '</p>' +
      '<div class="row"><img class="ic" alt=""><div class="col"><input type="text" class="nm" maxlength="40" placeholder="App name"><button class="pick">Choose photo…</button><input type="file" accept="image/*" hidden></div></div>' +
      '<p class="note hsc-note"></p><div class="err"></div><div class="btns"><button class="cancel">Cancel</button><button class="alt" hidden>Open page</button><button class="go">Create app</button></div></div>';
    document.body.appendChild(back);
    var q = function (s) { return back.querySelector(s); }, img = q('.ic'), nm = q('.nm'), file = q('input[type=file]');
    nm.value = name; function setIcon(d) { icon = d; img.src = d; }
    setIcon(letterIcon(name));
    if (o.icon) squareIcon(o.icon).then(setIcon, function () {   // CDN copy missing or blocked: try Herb's own copy of the same file
      var m = /^https:\/\/[^/]*jsdelivr\.net\/gh\/[^/]+\/[^/@]+@[^/]+(\/.*)$/.exec(o.icon); if (m) squareIcon(m[1]).then(setIcon, function () {});
    });
    nm.oninput = function () { if (!o.icon && !q('.hsc').dataset.photo) setIcon(letterIcon(nm.value)); };
    q('.pick').onclick = function () { file.click(); };
    file.onchange = function () { var f = file.files[0]; if (!f) return; var u = URL.createObjectURL(f); squareIcon(u).then(function (d) { q('.hsc').dataset.photo = '1'; setIcon(d); }, function () { q('.err').textContent = 'That photo couldn’t be read.'; }).then(function () { URL.revokeObjectURL(u); }); };
    function close() { back.remove(); }
    q('.cancel').onclick = close; back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
    var canShare = !!(navigator.share && (/iPad|iPhone|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))));
    q('.hsc-note').innerHTML = canShare ? 'Tap <b>Share</b>, then <b>Add to Home Screen</b> in the list. If it isn\u2019t there, use <b>Open page</b> and add it from Safari\u2019s Share button.' : 'Next, a page opens: tap <b>Share</b> \u2191 then <b>Add to Home Screen</b>.';
    if (canShare) { q('.go').textContent = 'Share\u2026'; q('.alt').hidden = false; }
    function link() { var n = nm.value.trim() || name; return (base || location.origin) + '/apps/app.html?' + (o.kind === 'game' ? 'g=' + encodeURIComponent(o.file) : o.kind === 'page' ? 'a=' + encodeURIComponent(o.page) : 'u=' + encodeURIComponent(o.url)) + '&n=' + encodeURIComponent(n) + '#i=' + encodeURIComponent(icon || ''); }
    // iPad / phone: the device's own share sheet, like PDF or scanner apps (it has to start inside the tap)
    if (canShare) q('.go').onclick = function () {
      navigator.share({ title: nm.value.trim() || name, url: link() }).then(close, function (e) { if (e && e.name !== 'AbortError') q('.err').textContent = 'Sharing didn\u2019t work here. Use Open page instead.'; });
    };
    q('.alt').onclick = function () { var w = null; try { w = window.open(link(), '_blank'); } catch (e) {} if (w) close(); else { q('.err').innerHTML = 'Your browser blocked the new tab. <a target="_blank" rel="noopener">Open it here</a>.'; q('.err a').href = link(); } };
    if (!canShare) q('.go').onclick = function () {
      var n = nm.value.trim() || name, w = null;
      try { w = window.open('', '_blank'); } catch (e) {}   // open now, while the click still counts (popup blockers)
      hostBase().then(function (base) {
        var u = base + '/apps/app.html?' + (o.kind === 'game' ? 'g=' + encodeURIComponent(o.file) : o.kind === 'page' ? 'a=' + encodeURIComponent(o.page) : 'u=' + encodeURIComponent(o.url)) + '&n=' + encodeURIComponent(n) + '#i=' + encodeURIComponent(icon || '');
        if (w) { w.location.href = u; close(); }
        else { q('.err').innerHTML = 'Your browser blocked the new tab. <a target="_blank" rel="noopener">Open it here</a>.'; q('.err a').href = u; }
      });
    };
    setTimeout(function () { try { nm.focus(); nm.select(); } catch (e) {} }, 30);
  }
  window.HerbShortcut = { open: open, squareIcon: squareIcon };
})();
