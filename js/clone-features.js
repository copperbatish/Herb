// Clone proxy features: each Herb clone switches on one (HERB_CLONE.special.proxy). Loaded by apps/browser.html after browser.js.
// adblock | datasaver | reader | video | tabs | engine | search | speed
(function () {
  var C = window.HERB_CLONE, F = C && C.special && C.special.proxy; if (!F) return;
  var LS = window.localStorage;
  function get(k, d) { try { var v = JSON.parse(LS.getItem('fx.' + k)); return v == null ? d : v; } catch (e) { return d; } }
  function put(k, v) { try { LS.setItem('fx.' + k, JSON.stringify(v)); } catch (e) {} }
  function frame() { var f = document.querySelector('#views iframe.on'); if (f) return f; var all = document.querySelectorAll('#views iframe'); for (var i = 0; i < all.length; i++) if (all[i].offsetParent) return all[i]; return null; }
  function doc() { try { var f = frame(); return f && f.contentDocument && f.contentDocument.documentElement ? f.contentDocument : null; } catch (e) { return null; } }
  function realUrl() { var f = frame(); try { return f && window.HerbProxy ? HerbProxy.currentUrl(f) : ''; } catch (e) { return ''; } }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

  /* ---------- a small floating bar with this clone's feature ---------- */
  var css = document.createElement('style');
  css.textContent = '#fx{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:50;display:flex;gap:6px;align-items:center;padding:5px;border-radius:99px;background:rgba(12,18,16,.88);border:1px solid rgba(255,255,255,.14);box-shadow:0 8px 24px rgba(0,0,0,.4);font:13px -apple-system,system-ui,sans-serif;color:#eef2ef;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}' +
    '#fx button{border:0;border-radius:99px;padding:6px 12px;background:rgba(255,255,255,.08);color:inherit;font:inherit;cursor:pointer;white-space:nowrap}#fx button.on{background:var(--accent,#34d399);color:#03110a;font-weight:700}#fx .n{opacity:.75;padding:0 6px}' +
    '#fxr{position:fixed;inset:0;z-index:60;background:#f7f4ec;color:#1d1b16;overflow:auto;font:19px/1.7 Georgia,serif}#fxr .w{max-width:680px;margin:0 auto;padding:56px 22px 80px}#fxr h1{font:700 30px/1.25 -apple-system,system-ui,sans-serif;margin-bottom:8px}#fxr .src{color:#7a7366;font:13px -apple-system,system-ui,sans-serif;margin-bottom:26px}#fxr p{margin:0 0 1em}#fxr h2,#fxr h3{font-family:-apple-system,system-ui,sans-serif;margin:1.4em 0 .5em}#fxr .x{position:fixed;top:14px;right:14px;border:0;border-radius:99px;padding:8px 16px;background:#1d1b16;color:#fff;font:600 14px -apple-system,system-ui,sans-serif;cursor:pointer}' +
    '@media (prefers-color-scheme:dark){#fxr{background:#17161a;color:#e8e6e1}#fxr .src{color:#8f8a80}#fxr .x{background:#e8e6e1;color:#17161a}}' +
    '.fx-ph{display:inline-flex!important;align-items:center;justify-content:center;min-width:60px;min-height:40px;background:rgba(127,127,127,.15);border:1px dashed rgba(127,127,127,.5);color:#888;font:12px system-ui;cursor:pointer;border-radius:6px}' +
    'html.bare body.fx-tabs #tabs{display:flex!important}#fxbm{display:flex;gap:6px;padding:4px 8px;overflow-x:auto;background:rgba(0,0,0,.25);border-bottom:1px solid rgba(255,255,255,.08)}#fxbm button{flex:none;border:0;border-radius:8px;padding:4px 10px;background:rgba(255,255,255,.08);color:#eef2ef;font:12px system-ui;cursor:pointer}';
  document.head.appendChild(css);
  var bar = document.createElement('div'); bar.id = 'fx'; document.body.appendChild(bar);
  function btn(label, fn, title) { var b = document.createElement('button'); b.textContent = label; if (title) b.title = title; b.onclick = fn; bar.appendChild(b); return b; }
  function note(t) { var n = bar.querySelector('.n'); if (!n) { n = document.createElement('span'); n.className = 'n'; bar.insertBefore(n, bar.firstChild); } n.textContent = t; }

  // run fn on every page the frame shows (once per document)
  function eachPage(fn, key) { setInterval(function () { var d = doc(); if (!d || d['__fx_' + key]) return; d['__fx_' + key] = 1; try { fn(d); } catch (e) {} }, 700); }

  /* ---------- 1. ad & tracker blocking ---------- */
  if (F === 'adblock') {
    var AD = /doubleclick|googlesyndication|adservice|adnxs|taboola|outbrain|criteo|amazon-adsystem|pubmatic|rubiconproject|openx\.net|scorecardresearch|moatads|quantserve|adform|media\.net|popads|propellerads|exoclick|hotjar|googletagservices|2mdn|adsrvr|yieldmo|teads|sharethrough|smartadserver|casalemedia|bidswitch|adcolony|zedo|adsafeprotected|doubleverify/i;
    var SEL = 'ins.adsbygoogle,[id^="google_ads"],[id*="div-gpt-ad"],[class*="ad-slot"],[class*="adsbox"],[data-ad-slot],[data-ad],[class^="ad-"],[class*=" ad-"],[id^="ad-"],.advertisement,.sponsored-content,[aria-label="Advertisement"]';
    var blocked = get('blocked', 0), b = btn('🛡 Blocking ads', function () {}, 'Ads and trackers are removed from pages');
    function kill(el) { el.remove(); blocked++; if (blocked % 5 === 0) put('blocked', blocked); b.textContent = '🛡 ' + blocked + ' blocked'; }
    function sweep(d) {
      d.querySelectorAll('script[src],iframe[src],img[src],link[href]').forEach(function (el) { if (AD.test(decodeURIComponent(el.getAttribute('src') || el.getAttribute('href') || ''))) kill(el); });
      d.querySelectorAll(SEL).forEach(kill);
    }
    eachPage(function (d) {
      var st = d.createElement('style'); st.textContent = SEL + '{display:none!important}'; (d.head || d.documentElement).appendChild(st);
      sweep(d); new MutationObserver(function () { sweep(d); }).observe(d.documentElement, { childList: true, subtree: true });
    }, 'ad');
  }

  /* ---------- 2. data saver: images wait for a tap, videos don't autoplay ---------- */
  if (F === 'datasaver') {
    var on = get('saver', true), b2 = btn('', function () { on = !on; put('saver', on); paint(); }, 'Data saver');
    function paint() { b2.textContent = on ? '📉 Data saver on' : '📉 Data saver off'; b2.classList.toggle('on', on); }
    paint();
    function hold(d) {
      if (!on) return;
      d.querySelectorAll('img:not([data-fx])').forEach(function (im) {
        im.setAttribute('data-fx', '1'); if (im.naturalWidth && im.naturalWidth < 64) return;   // small icons stay
        var src = im.getAttribute('src'), ss = im.getAttribute('srcset'); if (!src && !ss) return;
        im.setAttribute('data-fxsrc', src || ''); if (ss) im.setAttribute('data-fxset', ss); im.removeAttribute('srcset');
        im.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; im.classList.add('fx-ph'); im.title = 'Tap to load image';
        im.addEventListener('click', function f(e) { e.preventDefault(); e.stopPropagation(); im.classList.remove('fx-ph'); if (im.getAttribute('data-fxset')) im.setAttribute('srcset', im.getAttribute('data-fxset')); im.src = im.getAttribute('data-fxsrc'); im.removeEventListener('click', f, true); }, true);
      });
      d.querySelectorAll('video:not([data-fx])').forEach(function (v) { v.setAttribute('data-fx', '1'); v.autoplay = false; v.preload = 'none'; try { v.pause(); } catch (e) {} });
    }
    eachPage(function (d) { hold(d); new MutationObserver(function () { hold(d); }).observe(d.documentElement, { childList: true, subtree: true }); }, 'ds');
  }

  /* ---------- 3. reader mode ---------- */
  if (F === 'reader') {
    btn('📖 Reader', function () {
      var d = doc(); if (!d || !d.body) return;
      var best = null, score = 0;
      d.querySelectorAll('article, main, section, div').forEach(function (el) {
        var ps = el.querySelectorAll(':scope > p'), n = 0; ps.forEach(function (p) { n += p.textContent.trim().length; }); if (n > score) { score = n; best = el; }
      });
      if (!best || score < 400) { note('No article on this page'); setTimeout(function () { var x = bar.querySelector('.n'); if (x) x.remove(); }, 2500); return; }
      var o = document.createElement('div'); o.id = 'fxr'; var w = document.createElement('div'); w.className = 'w';
      var h = (d.querySelector('h1') || {}).textContent || d.title; var t = document.createElement('h1'); t.textContent = h.trim(); w.appendChild(t);
      var s = document.createElement('div'); s.className = 'src'; s.textContent = host(realUrl()); w.appendChild(s);
      best.querySelectorAll('p, h2, h3, li, blockquote').forEach(function (el) { var tx = el.textContent.replace(/\s+/g, ' ').trim(); if (tx.length < 2) return; var n = document.createElement(/^H[23]$/.test(el.tagName) ? el.tagName.toLowerCase() : 'p'); n.textContent = (el.tagName === 'LI' ? '• ' : '') + tx; w.appendChild(n); });
      var x = document.createElement('button'); x.className = 'x'; x.textContent = 'Close reader'; x.onclick = function () { o.remove(); };
      o.appendChild(w); o.appendChild(x); document.body.appendChild(o);
    }, 'Show this article as clean text');
  }

  /* ---------- 4. video mode: pop out + carry on where you left off ---------- */
  if (F === 'video') {
    var pos = get('vpos', {});
    function vids(d) { return Array.prototype.slice.call(d.querySelectorAll('video')).sort(function (a, b) { return b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight; }); }
    btn('🎬 Pop out video', function () {
      var d = doc(), v = d && vids(d)[0]; if (!v) { note('No video here'); return; }
      if (d.pictureInPictureElement) d.exitPictureInPicture().catch(function () {});
      else if (v.requestPictureInPicture) v.requestPictureInPicture().catch(function () { if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture'); });
      else if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture');
    }, 'Keep watching in a small window');
    function key(v) { return realUrl() + '|' + Math.round(v.duration || 0); }
    setInterval(function () {
      var d = doc(); if (!d) return;
      vids(d).forEach(function (v) {
        if (!v.__fx) { v.__fx = 1; v.addEventListener('loadedmetadata', function () { var t = pos[key(v)]; if (t > 10 && t < v.duration - 15) { v.currentTime = t; note('Resumed at ' + Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')); } }); }
        if (v.duration > 60 && !v.paused && v.currentTime > 10) { pos[key(v)] = Math.floor(v.currentTime); }
      });
      var ks = Object.keys(pos); if (ks.length > 80) ks.slice(0, ks.length - 80).forEach(function (k) { delete pos[k]; }); put('vpos', pos);
    }, 4000);
  }

  /* ---------- 5. tabs + bookmarks bar ---------- */
  if (F === 'tabs') {
    document.body.classList.add('fx-tabs');
    var bm = document.createElement('div'); bm.id = 'fxbm'; var tabsEl = document.getElementById('tabs'); if (tabsEl && tabsEl.parentNode) tabsEl.parentNode.insertBefore(bm, tabsEl.nextSibling);
    function drawBm() { var l = get('bms', []); bm.innerHTML = ''; bm.style.display = l.length ? 'flex' : 'none';
      l.forEach(function (b, i) { var x = document.createElement('button'); x.textContent = b.t; x.title = b.u + ' (hold to remove)'; x.onclick = function () { if (window.HerbBrowser) HerbBrowser.go(b.u); };
        x.oncontextmenu = function (e) { e.preventDefault(); var l2 = get('bms', []); l2.splice(i, 1); put('bms', l2); drawBm(); }; bm.appendChild(x); }); }
    drawBm();
    btn('★ Bookmark', function () { var u = realUrl(); if (!u) return; var l = get('bms', []); if (!l.some(function (b) { return b.u === u; })) { var d = doc(); l.push({ u: u, t: ((d && d.title) || host(u)).slice(0, 28) }); put('bms', l.slice(-30)); drawBm(); note('Saved'); } }, 'Add this page to the bookmarks bar');
    btn('＋ Tab', function () { var n = document.getElementById('newtab'); if (n) n.click(); }, 'New tab');
  }

  /* ---------- 6. engine switcher, remembered per site ---------- */
  if (F === 'engine') {
    var per = get('eng', {}), eb = btn('', function () { var h = host(realUrl()), cur = HerbProxy.engine(), nx = cur === 'sj' ? 'uv' : 'sj'; HerbProxy.setEngine(nx); if (h) { per[h] = nx; put('eng', per); } paint(); var u = realUrl(); if (u && window.HerbBrowser) HerbBrowser.go(u); }, 'Switch the proxy engine for this site');
    function paint() { var e = window.HerbProxy ? HerbProxy.engine() : 'sj'; eb.textContent = '⚙ Engine: ' + (e === 'uv' ? 'Ultraviolet' : 'Scramjet'); }
    var lastH = ''; setInterval(function () { var h = host(realUrl()); if (h && h !== lastH) { lastH = h; var want = per[h]; if (want && window.HerbProxy && HerbProxy.engine() !== want) { HerbProxy.setEngine(want); var u = realUrl(); if (u && window.HerbBrowser) HerbBrowser.go(u); } } paint(); }, 1500);
    setTimeout(paint, 300);
  }

  /* ---------- 7. search engine choice ---------- */
  if (F === 'search') {
    var ENG = [['duckduckgo', 'DuckDuckGo', 'https://duckduckgo.com/?q='], ['google', 'Google', 'https://www.google.com/search?q='], ['bing', 'Bing', 'https://www.bing.com/search?q='], ['brave', 'Brave', 'https://search.brave.com/search?q=']];
    function cur() { try { var k = (JSON.parse(LS.getItem('herb.settings') || '{}') || {}).search; return ENG.filter(function (e) { return e[0] === k; })[0] || ENG[0]; } catch (e) { return ENG[0]; } }
    // make sure the chosen engine is the one searches use (also when Herb's own engine list doesn't have it)
    var orig = window.HerbProxy && HerbProxy.toUrl;
    if (orig) HerbProxy.toUrl = function (input) { var t = (input || '').trim(); if (t && !/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !(/^[^\s]+\.[^\s]{2,}$/.test(t))) return cur()[2] + encodeURIComponent(t); return orig.call(HerbProxy, input); };
    var sb = btn('', function () { var i = ENG.indexOf(cur()), n = ENG[(i + 1) % ENG.length]; try { var s = JSON.parse(LS.getItem('herb.settings') || '{}') || {}; s.search = n[0]; LS.setItem('herb.settings', JSON.stringify(s)); } catch (e) {} paint(); }, 'Change the search engine');
    function paint() { sb.textContent = '🔎 ' + cur()[1]; }
    paint();
  }

  /* ---------- 8. speed mode: fastest server, warm connections to your usual sites ---------- */
  if (F === 'speed') {
    var visits = get('visits', {}), sp = btn('⚡ Speed mode', function () { if (window.HerbWisp) HerbWisp.check().then(show); }, 'Re-check for the fastest server');
    function show(st) { if (st && st.best && st.results && st.results[st.best]) sp.textContent = '⚡ ' + st.results[st.best].ms + ' ms'; }
    if (window.HerbWisp && HerbWisp.status) show(HerbWisp.status());
    var lastU = ''; setInterval(function () { var h = host(realUrl()); if (h && h !== lastU) { lastU = h; visits[h] = (visits[h] || 0) + 1; put('visits', visits); } }, 2000);
    // after start-up, quietly open a connection to your 3 most-visited sites so they load faster
    setTimeout(function () {
      var top = Object.keys(visits).sort(function (a, b) { return visits[b] - visits[a]; }).slice(0, 3); if (!top.length || !window.HerbProxy) return;
      HerbProxy.init().then(function () { var c = new BareMux.BareClient(); top.forEach(function (h) { c.fetch('https://' + h + '/', { method: 'HEAD' }).catch(function () {}); }); note('Warmed up ' + top.length + ' sites'); setTimeout(function () { var x = bar.querySelector('.n'); if (x) x.remove(); }, 3000); }).catch(function () {});
    }, 2500);
  }
})();
