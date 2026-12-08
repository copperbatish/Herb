// Icon picker: choose a symbol + colors, or a picture. Used by the App Store's "Submit an app" and by right-click › Change Icon….
//   HerbIconPicker.open({ title, value, reset, onPick(v) })    v = "glyph:<symbol>:#c1:#c2", a small data:image, or null (reset)
//   HerbIconPicker.inline(el, value, onChange) -> { value() }    the same picker drawn inside a form
// Pictures are squashed to 128 px so they fit in the database. Your 4K selfie will survive, just smaller. 📸
(function () {
  if (window.HerbIconPicker) return;
  var H = window.HerbIcons;
  var PALETTE = [['#34d399', '#0d9488'], ['#65f08a', '#12b83a'], ['#60a5fa', '#4f46e5'], ['#38bdf8', '#2563eb'], ['#a78bfa', '#6d28d9'], ['#f472b6', '#9333ea'],
    ['#fb7185', '#e11d48'], ['#fb923c', '#e11d48'], ['#fbbf24', '#ea580c'], ['#a3e635', '#16a34a'], ['#94a3b8', '#475569'], ['#3f3f46', '#09090b']];
  var CSS = '.hip{font:13px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color:var(--text,#e9f1ec)}' +
    '.hip .top{display:flex;align-items:center;gap:14px}.hip .pv .hicon{box-shadow:0 8px 22px rgba(0,0,0,.35)!important}' +
    '.hip .tabs2{display:flex;gap:4px;background:rgba(127,127,127,.14);border-radius:9px;padding:3px}.hip .tabs2 button{border:0;background:none;color:inherit;padding:6px 12px;border-radius:7px;font:inherit;font-weight:600;cursor:pointer}.hip .tabs2 button.on{background:rgba(127,127,127,.3)}' +
    '.hip .gl{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:6px;margin-top:12px;max-height:176px;overflow:auto}' +
    '.hip .gl button{height:38px;border-radius:9px;border:1px solid rgba(127,127,127,.2);background:rgba(127,127,127,.08);color:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.hip .gl button.on{border-color:rgb(var(--accent-rgb,52,211,153));background:rgba(var(--accent-rgb,52,211,153),.18)}' +
    '.hip .co{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.hip .co button{width:28px;height:28px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}.hip .co button.on{border-color:var(--text,#fff);box-shadow:inset 0 0 0 2px rgba(0,0,0,.35)}' +
    '.hip .pic{margin-top:12px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}.hip .pic small{color:var(--muted,#8a9a91)}.hip .err{color:#f87171}' +
    '.hip-bg{position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;animation:hipIn .15s}@keyframes hipIn{from{opacity:0}}' +
    '.hip-box{width:min(420px,calc(100vw - 28px));padding:18px;border-radius:16px;background:var(--surface,#111715);border:1px solid rgba(127,127,127,.25);box-shadow:0 30px 80px rgba(0,0,0,.55)}' +
    '.hip-box h3{margin:0 0 14px;font-size:16px}.hip-box .act{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}' +
    '.hip-box .act button{border:0;border-radius:9px;padding:8px 14px;font:600 13px system-ui;cursor:pointer;background:rgba(127,127,127,.18);color:inherit}.hip-box .act .ok{background:rgb(var(--accent-rgb,52,211,153));color:var(--on-accent,#03110a)}.hip-box .act .rs{margin-right:auto;background:none;color:var(--muted,#8a9a91)}';
  function css() { if (document.getElementById('hip-css')) return; var s = document.createElement('style'); s.id = 'hip-css'; s.textContent = CSS; document.head.appendChild(s); }

  // squash a picture to a 128 px square (cropped to fit), small enough for the database (<60 KB)
  function shrink(file) {
    return new Promise(function (ok, no) {
      if (!/^image\//.test(file.type) || /svg/.test(file.type)) return no(new Error('Pick a PNG, JPG or WebP picture.'));
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(u); var sz = 128, c = document.createElement('canvas'); c.width = c.height = sz; var x = c.getContext('2d'), m = Math.min(img.width, img.height);
        x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, sz, sz);
        var d = c.toDataURL('image/webp', .86); if (!/^data:image\/webp/.test(d)) d = c.toDataURL('image/jpeg', .86);   // Safari can't make WebP; JPEG it is
        if (d.length > 60000) d = c.toDataURL('image/jpeg', .7);
        d.length > 60000 ? no(new Error('That picture is too detailed. Try a simpler one.')) : ok(d);
      };
      img.onerror = function () { URL.revokeObjectURL(u); no(new Error('Couldn’t read that picture.')); };
      img.src = u;
    });
  }

  function inline(el, value, onChange) {
    css(); var cur = H.parse(value) || { icon: 'apps', colors: PALETTE[0] }, tab = cur.img ? 'pic' : 'sym', last = cur.img ? { icon: 'apps', colors: PALETTE[0] } : cur;
    el.classList.add('hip');
    function val() { return cur.img ? cur.img : 'glyph:' + cur.icon + ':' + cur.colors[0] + ':' + cur.colors[1]; }
    function draw() {
      var pv = cur.img ? H.img(cur.img, 64) : H.tile(cur.icon, 64, cur.colors);
      el.innerHTML = '<div class="top"><div class="pv">' + pv + '</div><div class="tabs2"><button data-t="sym"' + (tab === 'sym' ? ' class="on"' : '') + '>Symbol</button><button data-t="pic"' + (tab === 'pic' ? ' class="on"' : '') + '>Picture</button></div></div>' +
        (tab === 'sym' ? '<div class="gl"></div><div class="co"></div>' : '<div class="pic"><input type="file" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="btn">Choose a picture…</button><small>Square works best. It’s shrunk to 128 px.</small><span class="err"></span></div>');
      // the preview uses the colorful look, so people see the colors they picked
      var p = el.querySelector('.pv .hicon'); if (p && !cur.img) p.style.cssText += ';background:linear-gradient(145deg,' + cur.colors[0] + ',' + cur.colors[1] + ');color:#fff;border-color:transparent';
      if (p && !cur.img) { var sv = p.querySelector('svg'); if (sv) sv.style.filter = 'none'; }
      el.querySelectorAll('.tabs2 button').forEach(function (b) { b.onclick = function () { tab = b.dataset.t; if (tab === 'sym' && cur.img) { cur = last; onChange && onChange(val()); } draw(); }; });
      if (tab === 'sym') {
        var gl = el.querySelector('.gl'), co = el.querySelector('.co');
        H.names().forEach(function (n) { var b = document.createElement('button'); b.type = 'button'; b.title = n; b.innerHTML = H.glyph(n, 20, 1.8); if (n === cur.icon) b.className = 'on';
          b.onclick = function () { cur = { icon: n, colors: cur.colors }; last = cur; onChange && onChange(val()); draw(); }; gl.appendChild(b); });
        PALETTE.forEach(function (c) { var b = document.createElement('button'); b.type = 'button'; b.style.background = 'linear-gradient(145deg,' + c[0] + ',' + c[1] + ')'; if (c[0] === cur.colors[0] && c[1] === cur.colors[1]) b.className = 'on';
          b.onclick = function () { cur = { icon: cur.icon, colors: c }; last = cur; onChange && onChange(val()); draw(); }; co.appendChild(b); });
      } else {
        var fi = el.querySelector('input'), er = el.querySelector('.err'); el.querySelector('.pic button').onclick = function () { fi.click(); };
        fi.onchange = function () { var f = fi.files[0]; if (!f) return; er.textContent = ''; shrink(f).then(function (d) { cur = { img: d }; onChange && onChange(val()); draw(); }, function (e) { er.textContent = e.message; }); };
      }
    }
    draw();
    return { value: val, set: function (v) { var p = H.parse(v); if (p) { cur = p; tab = p.img ? 'pic' : 'sym'; if (!p.img) last = p; draw(); } } };
  }

  function open(o) {
    css(); var bg = document.createElement('div'); bg.className = 'hip-bg';
    bg.innerHTML = '<div class="hip-box"><h3></h3><div class="body"></div><div class="act">' + (o.reset ? '<button class="rs">Use the original</button>' : '') + '<button class="cx">Cancel</button><button class="ok">Done</button></div></div>';
    bg.querySelector('h3').textContent = o.title || 'Choose an icon'; document.body.appendChild(bg);
    var pk = inline(bg.querySelector('.body'), o.value);
    function close() { bg.remove(); document.removeEventListener('keydown', key); }
    function key(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', key);
    bg.onclick = function (e) { if (e.target === bg) close(); };
    bg.querySelector('.cx').onclick = close;
    bg.querySelector('.ok').onclick = function () { close(); o.onPick && o.onPick(pk.value()); };
    var rs = bg.querySelector('.rs'); if (rs) rs.onclick = function () { close(); o.onPick && o.onPick(null); };
  }
  window.HerbIconPicker = { open: open, inline: inline, shrink: shrink };
})();
