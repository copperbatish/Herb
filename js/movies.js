// Herb Movies: TMDB browsing + trailer/embed player, with optional routing through the Ultraviolet / BareMux proxy.
(function () {
  'use strict';
  var TMDB_KEY = 'bc92194115581adbb6d5e66170139068';           // TMDB v3 API key
  var API = 'https://api.themoviedb.org/3', IMG = 'https://image.tmdb.org/t/p/w500';
  var $ = function (id) { return document.getElementById(id); };

  // ===================== proxy helpers =====================
  var MODE_KEY = 'herb.movies.net';                              // 'auto' | 'proxy' | 'direct'
  function mode() { try { return localStorage.getItem(MODE_KEY) || 'auto'; } catch (e) { return 'auto'; } }
  var proxyReady = null, proxyOn = false;                       // proxyOn: service worker + transport are up
  function ensureProxy() {
    if (!proxyReady) proxyReady = (window.HerbProxy ? HerbProxy.init().then(function () { proxyOn = true; return true; }) : Promise.resolve(false)).catch(function () { return false; });
    return proxyReady;
  }
  // Turn an external URL into a proxied same-origin URL (for iframes / images).
  // Routes through Ultraviolet when proxy mode is active; otherwise returns the direct URL.
  function proxyUrl(url) {
    if (mode() !== 'direct' && proxyOn && window.__uv$config) return __uv$config.prefix + __uv$config.encodeUrl(url);
    return url;
  }
  // fetch() through BareMux (works from any page, no service-worker scope needed)
  function proxyFetch(url, opts) {
    return ensureProxy().then(function (ok) {
      if (!ok || !window.BareMux) throw new Error('proxy unavailable');
      return new BareMux.BareClient().fetch(url, opts || {});
    });
  }
  // Direct first, proxy as fallback (or proxy only / direct only depending on the Network setting).
  function smartFetch(url) {
    var m = mode();
    if (m === 'proxy') return proxyFetch(url);
    if (m === 'direct') return fetch(url);
    return fetch(url).then(function (r) { if (!r.ok && r.status !== 404 && r.status !== 401) throw new Error('http ' + r.status); return r; }).catch(function () { return proxyFetch(url); });
  }
  function api(path, params) {
    var q = new URLSearchParams(Object.assign({ api_key: TMDB_KEY }, params || {}));
    return smartFetch(API + path + '?' + q.toString()).then(function (r) { if (!r.ok) throw new Error('TMDB ' + r.status); return r.json(); });
  }
  // Poster <img>: direct, falling back to a proxied blob if the browser can't load it.
  function setImg(img, url, ph) {
    function viaProxy() { proxyFetch(url).then(function (r) { return r.blob(); }).then(function (b) { img.src = URL.createObjectURL(b); }).catch(function () { if (ph) ph.textContent = 'No poster'; img.remove(); }); }
    if (mode() === 'proxy') return viaProxy();
    img.onerror = function () { img.onerror = null; if (mode() === 'direct') { if (ph) ph.textContent = 'No poster'; img.remove(); } else viaProxy(); };
    img.src = url;
  }

  // ===================== player sources =====================
  // Every playable thing is one entry here; the player shows a button per available entry and falls back down the list in order.
  //   id, label     the button
  //   transport     'direct' (plain <iframe>), 'proxy' (through the proxy engine), 'hls' (.m3u8 in a <video>), or left out = follow the
  //                 Network setting (proxy when it is up, otherwise direct)
  //   build(movie, meta) -> url, or null when this title has nothing for it. meta = { videos, imdb, tmdb }.
  //   subtitles(movie, meta) -> [{ src, lang, label }] (optional, hls only)
  //   timeout       ms to wait before treating a silent embed as failed (default 15000)
  // Add licensed or your own sources with HerbMovies.addSource({ ... }) (e.g. { id: 'mine', label: 'My stream', transport: 'hls', build: … }).
  function ytVideos(meta) { return (meta.videos && meta.videos.results || []).filter(function (v) { return v.site === 'YouTube' && v.key; }); }
  function ytPick(meta, n) {
    var vs = ytVideos(meta), rank = function (v) { return (v.type === 'Trailer' ? 0 : v.type === 'Teaser' ? 1 : 2) + (v.official ? 0 : .5); };
    vs = vs.slice().sort(function (a, b) { return rank(a) - rank(b); }); return vs[n] || null;
  }
  function ytUrl(v) { return v ? 'https://www.youtube-nocookie.com/embed/' + v.key + '?rel=0&modestbranding=1&playsinline=1&enablejsapi=1' : null; }
  var SOURCES = [
    { id: 'trailer', label: 'Trailer', build: function (m, meta) { return ytUrl(ytPick(meta, 0)); } },
    { id: 'trailer-direct', label: 'Trailer (direct)', transport: 'direct', build: function (m, meta) { return ytUrl(ytPick(meta, 0)); } },   // for when the proxy breaks the YouTube player
    { id: 'teaser', label: 'Another trailer', build: function (m, meta) { return ytUrl(ytPick(meta, 1)); } },
  ];
  function addSource(s, at) { if (!s || !s.id || typeof s.build !== 'function') throw new Error('a source needs id and build()'); SOURCES = SOURCES.filter(function (x) { return x.id !== s.id; }); SOURCES.splice(at == null ? SOURCES.length : at, 0, s); }

  // ===================== loaders =====================
  // Which way a source actually loads: its own transport wins, except that "Direct only" never touches the proxy.
  function transportOf(src) {
    if (src.transport === 'hls') return 'hls';
    if (mode() === 'direct') return 'direct';
    return src.transport === 'direct' ? 'direct' : 'proxy';
  }
  function freshFrame(host) {
    host.innerHTML = '';
    var f = document.createElement('iframe'); f.title = 'Player';
    f.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture'); f.setAttribute('allowfullscreen', '');
    host.appendChild(f); return f;
  }
  function blank(f) { if (!f) return; try { f.removeAttribute('srcdoc'); f.src = 'about:blank'; f.removeAttribute('src'); } catch (e) {} }
  // Load an embed into an iframe. Resolves once it is showing something, rejects on failure or timeout (a cross-origin frame never
  // reports its own errors, so silence counts as failure). YouTube embeds also report "can't play here" errors over postMessage.
  function embedLoad(frame, url, src, guard) {
    var how = transportOf(src || {}), limit = (src && src.timeout) || 15000;
    return new Promise(function (ok, no) {
      var done = false, t = setTimeout(function () { finish(new Error('timed out')); }, limit);
      function finish(err) { if (done) return; done = true; clearTimeout(t); removeEventListener('message', onMsg); if (err) no(err); else ok(how); }
      function onMsg(e) {
        if (e.source !== frame.contentWindow) return; var d = e.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
        if (d && d.event === 'onError') finish(new Error('player error ' + d.info));
        else if (d && (d.event === 'onReady' || d.event === 'initialDelivery')) finish();
      }
      addEventListener('message', onMsg);
      frame.addEventListener('load', function onLoad() {
        if (!frame.getAttribute('src') && !frame.src) return;
        try {   // proxied frames are same-origin: an empty page or the proxy's own error page counts as a failure
          var doc = how === 'proxy' ? frame.contentDocument : null; if (doc) {
            var txt = (doc.body && doc.body.innerText || '').slice(0, 400);
            if (/^(about:blank)?$/.test(doc.location.href) || /Scramjet|Ultraviolet|Failed to fetch|ERR_|Error processing/i.test(doc.title + ' ' + txt) && txt.length < 400) { finish(new Error('proxy error page')); return; }
          }
        } catch (x) {}
        if (/youtube/.test(url)) { try { frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*'); } catch (x) {} setTimeout(function () { finish(); }, 4000); }   // no word from YouTube after loading = it's fine
        else finish();
      });
      if (guard && !guard()) return finish(new Error('cancelled'));
      if (how === 'direct') { frame.setAttribute('credentialless', ''); frame.src = url; return; }
      frame.removeAttribute('credentialless');   // proxied pages are same-origin
      ensureProxy().then(function (up) {
        if (guard && !guard()) return finish(new Error('cancelled'));
        if (!up || !window.HerbProxy || !HerbProxy.open) { if (mode() === 'proxy') return finish(new Error('proxy unavailable')); how = 'direct'; frame.setAttribute('credentialless', ''); frame.src = url; return; }
        return HerbProxy.open(frame, url);
      }).catch(finish);
    });
  }
  // hls.js is only fetched when an HLS source is used and the browser can't play .m3u8 itself
  var hlsLib = null;
  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (!hlsLib) hlsLib = ['https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.17/hls.min.js', 'https://unpkg.com/hls.js@1.5.17/dist/hls.min.js', 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'].reduce(function (p, src) { return p.catch(function () { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = function () { window.Hls ? ok(window.Hls) : no(new Error('hls.js')); }; s.onerror = function () { s.remove(); no(new Error('hls.js')); }; document.head.appendChild(s); }); }); }, Promise.reject()).catch(function (e) { hlsLib = null; throw e; });
    return hlsLib;
  }
  var hlsInst = null;
  function hlsStop() { if (hlsInst) { try { hlsInst.destroy(); } catch (e) {} hlsInst = null; } }
  function hlsLoad(host, url, subs, guard) {
    host.innerHTML = ''; var v = document.createElement('video'); v.controls = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', '');
    v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#000'; v.crossOrigin = 'anonymous';
    (subs || []).forEach(function (s, i) { var t = document.createElement('track'); t.kind = 'subtitles'; t.src = s.src; t.srclang = s.lang || 'en'; t.label = s.label || s.lang || 'Subtitles'; if (!i) t.default = true; v.appendChild(t); });
    host.appendChild(v);
    return new Promise(function (ok, no) {
      var done = false, t = setTimeout(function () { end(new Error('timed out')); }, 20000);
      function end(err) { if (done) return; done = true; clearTimeout(t); if (err) { hlsStop(); no(err); } else ok('hls'); }
      v.addEventListener('loadedmetadata', function () { end(); }); v.addEventListener('error', function () { end(new Error('video error')); });
      if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = url; return; }   // Safari / iPad play HLS natively
      loadHls().then(function (Hls) {
        if (guard && !guard()) return end(new Error('cancelled'));
        if (!Hls.isSupported()) return end(new Error('HLS not supported here'));
        hlsStop(); hlsInst = new Hls(); hlsInst.loadSource(url); hlsInst.attachMedia(v);
        hlsInst.on(Hls.Events.ERROR, function (ev, data) { if (data && data.fatal) end(new Error('hls ' + data.type + ' ' + data.details)); });
      }, end);
    });
  }

  // ===================== UI =====================
  var TABS = [['trending', 'Trending', '/trending/movie/week'], ['popular', 'Popular', '/movie/popular'], ['top', 'Top rated', '/movie/top_rated']];
  var state = { tab: 'trending', query: '', page: 1, total: 1, items: [], loading: false, token: 0 };
  $('sico').innerHTML = HerbIcons.glyph('search', 16);
  $('mode').value = mode(); $('mode').onchange = function () { try { localStorage.setItem(MODE_KEY, this.value); } catch (e) {} proxyReady = null; };
  var tabsEl = $('tabs');
  TABS.forEach(function (t) { var b = document.createElement('button'); b.dataset.t = t[0]; b.textContent = t[1]; b.className = t[0] === state.tab ? 'on' : ''; tabsEl.appendChild(b); });
  tabsEl.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; state.tab = b.dataset.t; state.query = ''; $('q').value = ''; [].forEach.call(tabsEl.children, function (x) { x.classList.toggle('on', x === b); }); load(true); };

  function year(m) { return (m.release_date || '').slice(0, 4) || '—'; }
  function card(m) {
    var b = document.createElement('button'); b.className = 'card'; b.title = m.title;
    b.innerHTML = '<div class="poster"><div class="ph"></div>' + (m.vote_average ? '<span class="rate">★ ' + m.vote_average.toFixed(1) + '</span>' : '') + '</div><div class="meta"><div class="n"></div><div class="y">' + year(m) + '</div></div>';
    b.querySelector('.n').textContent = m.title; var ph = b.querySelector('.ph');
    if (m.poster_path) { var im = document.createElement('img'); im.alt = ''; b.querySelector('.poster').insertBefore(im, ph); setImg(im, IMG + m.poster_path, ph); ph.textContent = ''; } else ph.textContent = m.title;
    b.onclick = function () { openMovie(m); };
    return b;
  }
  function skeletons(n) { var g = document.createElement('div'); g.className = 'grid'; for (var i = 0; i < n; i++) { var s = document.createElement('div'); s.className = 'card skel'; s.innerHTML = '<div class="poster"></div><div class="meta"><div class="n">&nbsp;</div></div>'; g.appendChild(s); } return g; }
  function draw() {
    var m = $('main'); m.innerHTML = '';
    var title = state.query ? 'Results for “' + state.query + '”' : TABS.filter(function (t) { return t[0] === state.tab; })[0][1];
    var h = document.createElement('h2'); h.textContent = title; m.appendChild(h);
    if (!state.items.length) { if (state.loading) m.appendChild(skeletons(12)); else { var d = document.createElement('div'); d.className = 'msg'; d.textContent = state.error || 'No movies found.'; m.appendChild(d); } return; }
    var g = document.createElement('div'); g.className = 'grid'; state.items.forEach(function (x) { g.appendChild(card(x)); }); m.appendChild(g);
    if (state.page < state.total) { var more = document.createElement('button'); more.className = 'btn more'; more.textContent = state.loading ? 'Loading…' : 'Load more'; more.onclick = function () { state.page++; load(false); }; m.appendChild(more); }
  }
  function load(reset) {
    var tok = ++state.token; if (reset) { state.page = 1; state.items = []; } state.loading = true; state.error = ''; draw();
    var req = state.query ? api('/search/movie', { query: state.query, page: state.page }) : api(TABS.filter(function (t) { return t[0] === state.tab; })[0][2], { page: state.page });
    req.then(function (d) { if (tok !== state.token) return; state.total = Math.min(d.total_pages || 1, 20); state.items = state.items.concat((d.results || []).filter(function (x) { return x.title; })); })
      .catch(function (e) { if (tok !== state.token) return; state.error = 'Couldn’t reach TMDB (' + (e && e.message || 'error') + '). Try the Network setting above.'; })
      .then(function () { if (tok !== state.token) return; state.loading = false; draw(); });
  }
  var deb; $('q').oninput = function () { clearTimeout(deb); var v = this.value.trim(); deb = setTimeout(function () { state.query = v; load(true); }, 350); };

  // ---------- details + player ----------
  var modal = $('modal'), sheet = $('sheet');
  function closeMovie() { if (sheet._stop) sheet._stop(); sheet._stop = null; if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} } modal.classList.remove('on'); sheet.innerHTML = ''; }
  modal.onclick = function (e) { if (e.target === modal) closeMovie(); };
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && !document.fullscreenElement) closeMovie(); });
  function openMovie(m) {
    if (sheet._stop) sheet._stop();
    modal.classList.add('on'); modal.scrollTop = 0;
    sheet.innerHTML = '<button class="close" title="Close">' + HerbIcons.glyph('close', 16, 2.2) + '</button><div class="player"><div class="pm">Loading…</div></div><div class="srcs" id="srcs"></div><div class="info"><h3></h3><div class="facts"></div><p></p></div>';
    sheet.querySelector('.close').onclick = closeMovie; sheet.querySelector('h3').textContent = m.title;
    sheet.querySelector('.facts').innerHTML = '<span>' + (m.release_date || 'Release date unknown') + '</span>' + (m.vote_average ? '<span><b>★ ' + m.vote_average.toFixed(1) + '</b> (' + (m.vote_count || 0) + ' votes)</span>' : '');
    sheet.querySelector('.info p').textContent = m.overview || 'No overview available.';
    var tok = m.id; sheet.dataset.id = tok;
    Promise.all([
      api('/movie/' + m.id),
      api('/movie/' + m.id + '/videos'),
      api('/movie/' + m.id + '/external_ids').catch(function () { return {}; })
    ]).then(function (r) {
      if (sheet.dataset.id != tok) return;
      var d = r[0], videos = r[1], ext = r[2] || {};
      d.imdb_id = d.imdb_id || ext.imdb_id || null;
      var facts = sheet.querySelector('.facts'); var extra = [];
      if (d.runtime) extra.push(Math.floor(d.runtime / 60) + 'h ' + (d.runtime % 60) + 'm'); if (d.genres && d.genres.length) extra.push(d.genres.map(function (g) { return g.name; }).join(', '));
      extra.forEach(function (x) { var s = document.createElement('span'); s.textContent = x; facts.appendChild(s); });
      if (d.overview) sheet.querySelector('.info p').textContent = d.overview;
      var meta = { videos: videos, imdb: d.imdb_id, tmdb: d.id };
      var avail = SOURCES.filter(function (s) { try { return !!s.build(d, meta); } catch (e) { return false; } });
      var player = sheet.querySelector('.player'), srcs = $('srcs'), run = 0, frame = null;
      var alive = function (n) { return function () { return sheet.dataset.id == tok && n === run && modal.classList.contains('on'); }; };
      function mark(id) { [].forEach.call(srcs.querySelectorAll('[data-s]'), function (b) { b.classList.toggle('on', b.dataset.s === id); }); }
      function stop() { run++; hlsStop(); blank(frame); frame = null; }
      // play avail[i]; if it fails, carry on down the list (auto) until one works or none are left
      function play(i, auto) {
        stop(); var n = run, ok = alive(n);
        if (i >= avail.length) {
          mark(''); player.innerHTML = '<div class="pm err"><div><b>No source worked</b><br>' + (avail.length ? 'Try another one above, or change the Network setting.' : 'Nothing is available for this title.') + '</div></div>';
          if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} }   // never leave someone stuck in a black full screen
          return;
        }
        var s = avail[i], url = s.build(d, meta); mark(s.id);
        player.innerHTML = '<div class="pm">Loading ' + s.label + '…</div>';
        var p = transportOf(s) === 'hls' ? hlsLoad(player, url, s.subtitles ? s.subtitles(d, meta) : null, ok)
          : (frame = freshFrame(player), embedLoad(frame, url, s, ok));
        p.then(null, function (e) {
          if (!ok()) return;
          console.warn('Movies: ' + s.id + ' failed:', e && e.message);
          if (auto) play(i + 1, true);
          else { stop(); player.innerHTML = '<div class="pm err"><div><b>' + s.label + ' didn’t load</b><br>' + (i + 1 < avail.length ? 'Trying the next source…' : 'Try another source or the Network setting.') + '</div></div>'; if (i + 1 < avail.length) setTimeout(function () { if (alive(run)()) play(i + 1, true); }, 900); }
        });
      }
      srcs.innerHTML = '';
      avail.forEach(function (s, i) { var b = document.createElement('button'); b.dataset.s = s.id; b.textContent = s.label; b.onclick = function () { play(i, false); }; srcs.appendChild(b); });
      if (avail.length) { var fs = document.createElement('button'); fs.textContent = 'Full screen'; fs.onclick = function () { try { (player.requestFullscreen || player.webkitRequestFullscreen).call(player); } catch (e) {} }; srcs.appendChild(fs); }
      sheet._stop = stop;
      play(0, true);
    }).catch(function () { if (sheet.dataset.id == tok) sheet.querySelector('.player').innerHTML = '<div class="pm">Couldn’t load details. Check the Network setting.</div>'; });
  }

  window.HerbMovies = { proxyUrl: proxyUrl, addSource: addSource, sources: function () { return SOURCES.slice(); }, embedLoad: embedLoad };
  load(true);
})();