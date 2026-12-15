// Video Cloak (part of the Cardboard series): while you cast or mirror to a TV, the TV plays a video you choose and you keep using the app.
// Runs in every app of the Herb suite (Herb, Messages, Copperchat, the App Store, installed apps), always in the app's top page so
// closing a window never stops the TV. Settings (video link + Auto) are kept per device.
// Casting, whichever the device and browser support:
//   AirPlay       Safari (iPad/iPhone/Mac) — <video x-webkit-airplay>, webkitShowPlaybackTargetPicker, webkitcurrentplaybacktargetiswirelesschanged
//   Remote Playback  Chrome/Edge — video.remote (Chromecast, Cast-enabled TVs, DLNA/Miracast where the browser supports it)
//   Google Cast   Chrome on a computer — Cast sender framework with the Default Media Receiver (the TV fetches the link itself)
// Auto: when a TV is CONNECTED, the cloak plays on it. AirPlay: a muted start reveals whether iPadOS routes it to the TV; Cast and
// Remote Playback: as soon as a connection to a TV comes up, the cloak video is loaded on it.
//   HerbCloak.setSource(url) / setFile(file)  play() / pause() / stop()  pickTV()  fullscreen()  setAuto(bool)  openSettings()
//   HerbCloak.state()  onChange(fn)  log
(function () {
  // The cloak key. Inside an app window (a frame) it just passes the keypress up to Herb's main page, which does the work.
  function typing(e) { var t = e.target || {}; return /^(input|textarea|select)$/i.test(t.tagName || '') || t.isContentEditable; }
  function isCloakKey(e) { var S = window.HerbSettings, k = S && S.get ? S.get('cloakKey') : '\\'; return !!k && e.key === k && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !typing(e); }
  if (window !== window.top && window.HERB_LITE !== true && !window.__cloakKeyFwd) {
    window.__cloakKeyFwd = true;
    addEventListener('keydown', function (e) { if (isCloakKey(e)) { try { parent.postMessage({ herbCloakKey: 1 }, location.origin); } catch (x) {} } }, true);
  }
  if (window !== window.top || window.HerbCloak || window.__installOnly || window.HERB_LITE === true) return;   // Herb Lite: no cloak, the bundle just carries it along for the ride
  var KEY = 'herb.cloak', saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  var st = { src: saved.src || '', name: saved.name || '', auto: !!saved.auto, repeat: saved.repeat !== false, method: saved.method || '', list: Array.isArray(saved.list) ? saved.list : [], idx: 0, startAt: +saved.startAt || 0, volume: saved.volume == null ? 1 : +saved.volume, tip: '', airplay: 'unknown', onTV: false, via: '', device: '', playing: false, fullscreen: false, muted: true,
             probing: false, can: { airplay: false, remote: false, cast: false } },
      listeners = [], log = [], v = null, pill = null, blobUrl = null, probeT = 0, cast = null;
  var IS_BLOB = function () { return /^blob:/.test(st.src); };
  // videos picked from this device are kept in the browser's storage (IndexedDB), so they are still there next time, like staying signed in
  function keep(x) { return x.file ? { src: 'idb:' + x.file, name: x.name, file: x.file } : /^blob:/.test(x.src) ? null : x; }
  function save() { try { var cur = st.list.filter(function (x) { return x.src === st.src; })[0], cs = cur && cur.file ? 'idb:' + cur.file : IS_BLOB() ? '' : st.src;
    localStorage.setItem(KEY, JSON.stringify({ src: cs, name: cs ? st.name : '', auto: st.auto, repeat: st.repeat, method: st.method, list: st.list.map(keep).filter(Boolean), startAt: st.startAt, volume: st.volume })); } catch (e) {} }
  var FDB = null;
  function fdb() { return FDB || (FDB = new Promise(function (ok, no) { if (!window.indexedDB) return no(); var r = indexedDB.open('herb-cloak', 1); r.onupgradeneeded = function () { r.result.createObjectStore('files'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = no; })); }
  // stored as raw bytes (some Safari versions can't store a File itself)
  function fput(id, blob) { return blob.arrayBuffer().then(function (buf) { return fput2(id, { t: blob.type || 'video/mp4', b: buf }); }); }
  function fput2(id, blob) { return fdb().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = ok; t.onerror = t.onabort = function () { no(t.error); }; }); }); }
  function fget(id) { return fdb().then(function (d) { return new Promise(function (ok) { var q = d.transaction('files').objectStore('files').get(id); q.onsuccess = function () { var r = q.result; ok(!r ? null : r.b ? new Blob([r.b], { type: r.t }) : r); }; q.onerror = function () { ok(null); }; }); }); }
  function fdel(id) { return fdb().then(function (d) { d.transaction('files', 'readwrite').objectStore('files').delete(id); }).catch(function () {}); }
  // on start: turn the saved videos back into playable ones
  function restoreFiles() {
    var want = st.list.filter(function (x) { return x.file; }); if (!want.length) { if (/^idb:/.test(st.src)) { st.src = ''; st.name = ''; } return; }
    var curId = /^idb:/.test(st.src) ? st.src.slice(4) : ''; if (curId) st.src = '';
    Promise.all(want.map(function (x) { return fget(x.file).then(function (b) { if (b) x.src = URL.createObjectURL(b); else x.gone = true; }); })).catch(function () { want.forEach(function (x) { x.gone = true; }); }).then(function () {
      st.list = st.list.filter(function (x) { return !x.gone; });
      var cur = curId && st.list.filter(function (x) { return x.file === curId; })[0];
      if (cur) setSource(cur.src, cur.name, true); else { save(); emit(); }
      if (want.length) note('Saved videos on this device: ' + st.list.filter(function (x) { return x.file; }).length);
    });
  }
  function note(m) { log.unshift(new Date().toLocaleTimeString() + '  ' + m); if (log.length > 50) log.pop(); }
  function emit() { paintPill(); listeners.forEach(function (f) { try { f(st); } catch (e) {} }); }
  function mime(u) { return /\.m3u8(\?|$)/i.test(u) ? 'application/x-mpegURL' : /\.webm(\?|$)/i.test(u) ? 'video/webm' : 'video/mp4'; }
  function onTV(on, via, device) {
    var was = st.onTV; st.onTV = !!on; st.via = on ? via : ''; st.device = on ? (device || st.device) : '';
    if (on) { st.probing = false; clearTimeout(probeT); }
    if (on && !was && st.auto) { try { fullscreen(); } catch (e) {} }   // Auto just found a TV: take the video full screen straight away (the browser may insist on a tap; then the button is right there)
    if (on !== was) note(on ? 'Connected: playing on ' + (st.device || 'the TV') + ' (' + via + ')' : 'TV disconnected');
    emit();
  }

  /* ---------- the cloak video (AirPlay + Remote Playback) ---------- */
  function video() {
    if (v) return v;
    v = document.createElement('video');
    v.setAttribute('x-webkit-airplay', 'allow'); v.setAttribute('airplay', 'allow'); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.disableRemotePlayback = false; v.preload = 'metadata'; v.muted = true; v.loop = st.repeat && st.list.length < 2; v.volume = st.volume; v.crossOrigin = null;
    // in the page but out of the way (not display:none: iPadOS may not route a video it considers hidden)
    v.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
    (document.body || document.documentElement).appendChild(v);
    st.can.airplay = typeof v.webkitShowPlaybackTargetPicker === 'function';
    st.can.remote = !!(v.remote && v.remote.prompt);
    st.can.cast = !!window.chrome && !st.can.airplay && /Chrome\//.test(navigator.userAgent) && !/Edg\//.test(navigator.userAgent);
    v.addEventListener('webkitplaybacktargetavailabilitychanged', function (e) { st.airplay = e.availability; note('AirPlay TVs nearby: ' + (e.availability === 'available' ? 'yes' : 'no')); emit(); if (st.auto) probe(); });
    v.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', function () {
      var w = !!v.webkitCurrentPlaybackTargetIsWireless; if (w && v.muted) v.muted = false; onTV(w, 'AirPlay', 'Apple TV'); if (w) learn();
    });
    if (v.remote) {
      v.remote.onconnect = function () { if (v.muted) v.muted = false; onTV(true, 'Cast', 'TV'); if (v.paused && st.src) play(true); };
      v.remote.onconnecting = function () { note('Connecting to a TV…'); emit(); };
      v.remote.ondisconnect = function () { if (st.via === 'Cast') onTV(false); };
      if (v.remote.watchAvailability) v.remote.watchAvailability(function (a) { if (!st.can.airplay) { st.airplay = a ? 'available' : 'not-available'; emit(); } }).catch(function () {});
    }
    v.addEventListener('loadedmetadata', function () { if (st.startAt > 0 && st.startAt < (v.duration || 1e9) - 1 && v.currentTime < 1) v.currentTime = st.startAt; });
    v.addEventListener('ended', function () { if (st.list.length > 1) next(); });
    ['play', 'pause', 'ended'].forEach(function (k) { v.addEventListener(k, function () { st.playing = !v.paused; emit(); }); });
    v.addEventListener('webkitbeginfullscreen', function () { st.fullscreen = true; note('Full screen on'); emit(); });
    v.addEventListener('webkitendfullscreen', function () { st.fullscreen = false; note('Full screen off' + (st.onTV ? ' (still on the TV)' : '')); emit(); });
    v.addEventListener('volumechange', function () { st.muted = v.muted; emit(); });
    v.addEventListener('error', function () { note('The video couldn’t load'); emit(); });
    if (st.src) v.src = st.src;
    return v;
  }

  /* ---------- Google Cast (Chrome on a computer): the TV loads the link itself ---------- */
  function castReady() {
    if (cast) return cast;
    cast = new Promise(function (ok, no) {
      if (!st.can.cast) return no(new Error('no cast'));
      window.__onGCastApiAvailable = function (yes) {
        if (!yes) return no(new Error('cast unavailable'));
        var ctx = window.cast.framework.CastContext.getInstance();
        ctx.setOptions({ receiverApplicationId: window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID, autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
        ctx.addEventListener(window.cast.framework.CastContextEventType.SESSION_STATE_CHANGED, function (e) {
          var S = window.cast.framework.SessionState;
          if (e.sessionState === S.SESSION_STARTED || e.sessionState === S.SESSION_RESUMED) { var s = ctx.getCurrentSession(); onTV(true, 'Google Cast', s && s.getCastDevice().friendlyName); if (st.auto || st.wantCast) castLoad(); }
          if (e.sessionState === S.SESSION_ENDED) { if (st.via === 'Google Cast') onTV(false); }
        });
        ok(ctx);
      };
      var sc = document.createElement('script'); sc.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'; sc.onerror = function () { no(new Error('cast script blocked')); }; document.head.appendChild(sc);
    });
    cast.catch(function () { cast = null; });
    return cast;
  }
  function castLoad() {
    st.wantCast = false;
    if (IS_BLOB()) { note('Google Cast can’t play a file from this device: use a video link'); emit(); return; }
    castReady().then(function (ctx) { var s = ctx.getCurrentSession(); if (!s || !st.src) return;
      var mi = new window.chrome.cast.media.MediaInfo(st.src, mime(st.src)); mi.metadata = new window.chrome.cast.media.GenericMediaMetadata(); mi.metadata.title = st.name || 'Video';
      var M = window.chrome.cast.media;
      if (st.repeat) {   // repeat on the TV itself: a one-item queue that repeats, so it keeps going even if this device sleeps
        var qi = new M.QueueItem(mi); qi.autoplay = true; var qr = new M.QueueLoadRequest([qi]); qr.repeatMode = M.RepeatMode.SINGLE;
        return new Promise(function (ok, no) { s.getSessionObj().queueLoad(qr, ok, no); }).then(function () { st.playing = true; note('Playing on ' + s.getCastDevice().friendlyName + ' (repeat)'); emit(); }, function (e) { note('The TV couldn’t play it: ' + (e && e.code || e)); emit(); });
      }
      var rq = new M.LoadRequest(mi); rq.autoplay = true;
      return s.loadMedia(rq).then(function () { st.playing = true; note('Playing on ' + s.getCastDevice().friendlyName); emit(); }, function (e) { note('The TV couldn’t play it: ' + (e && e.code || e)); emit(); });
    }).catch(function () {});
  }
  function castCtl(fn) { try { var s = cast && window.cast.framework.CastContext.getInstance().getCurrentSession(), m = s && s.getMediaSession(); if (m) fn(m); } catch (e) {} }

  /* ---------- controls ---------- */
  function setSource(url, name, fromList) { var el = video(); if (tvv) { tvv.src = url; tvv.play().catch(function () {}); } if (!fromList) { var at = st.list.findIndex(function (x) { return x.src === url; }); if (at < 0) { st.list.push({ src: url, name: name || decodeURIComponent(url.split('/').pop().split('?')[0]) || 'Video' }); at = st.list.length - 1; } st.idx = at; el.loop = st.repeat && st.list.length < 2; } st.src = url; st.name = name || decodeURIComponent(url.split('/').pop().split('?')[0]) || 'Video'; el.src = url; el.load(); note('Video set: ' + st.name); save(); emit(); if (st.via === 'Google Cast') castLoad(); }
  function setFile(file) {
    var id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), url = URL.createObjectURL(file);
    st.list.push({ src: url, name: file.name || 'Video', file: id }); setSource(url, file.name);
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}   // ask the browser not to clear it
    fput(id, file).then(function () { note('Saved on this device: ' + (file.name || 'video')); emit(); }, function () { var it = st.list.filter(function (x) { return x.file === id; })[0]; if (it) delete it.file; note('Couldn’t save the video on this device (storage full or blocked): it plays until Herb closes'); save(); emit(); });
  }
  function play(withSound) {
    var el = video(); if (!st.src) { note('Choose a video first'); emit(); return Promise.resolve(false); }
    clearTimeout(probeT); st.probing = false;   // you pressed play: this isn't Auto's check, nothing will pause it
    if (tvv) { if (withSound) tvv.muted = false; return tvv.play().then(function () { return true; }, function () { return false; }); }   // second screen: that's the one that plays
    if (st.via === 'Google Cast') { castCtl(function (m) { m.play(new window.chrome.cast.media.PlayRequest(), function () {}, function () {}); }); st.playing = true; emit(); return Promise.resolve(true); }
    if (withSound) el.muted = false;
    return el.play().then(function () { note('Playing' + (el.muted ? ' (muted)' : '')); return true; }, function (e) { note('Couldn’t start: ' + (e && e.name || e)); return false; });
  }
  function pause() { if (tvv) { tvv.pause(); return; } if (st.via === 'Google Cast') { castCtl(function (m) { m.pause(new window.chrome.cast.media.PauseRequest(), function () {}, function () {}); }); st.playing = false; emit(); return; } if (v) v.pause(); }
  function stop() {
    clearTimeout(probeT); st.probing = false;
    if (st.via === 'Google Cast') { try { window.cast.framework.CastContext.getInstance().endCurrentSession(true); } catch (e) {} }
    if (tvw) closeTV();
    if (v) { v.pause(); try { v.currentTime = 0; } catch (e) {} } note('Stopped'); emit();
  }
  // the TV picker: AirPlay in Safari, the browser's cast menu (Remote Playback) or Google Cast in Chrome. Must come straight from a tap.
  function pickTV() {
    var el = video(); if (!st.src) { note('Choose a video first'); emit(); return; }
    if (st.can.airplay) { el.webkitShowPlaybackTargetPicker(); note('AirPlay menu opened'); return; }
    if (st.can.remote && !IS_BLOB()) {
      el.remote.prompt().then(function () { note('Picked a TV'); }, function (e) {
        if (st.can.cast) { st.wantCast = true; castReady().then(function (ctx) { return ctx.requestSession(); }).catch(function (x) { note('Cast menu: ' + (x && (x.code || x.message) || x)); }); }
        else note('Cast menu: ' + (e && e.name || e));
      }); return;
    }
    if (st.can.cast) { st.wantCast = true; castReady().then(function (ctx) { return ctx.requestSession(); }).catch(function (x) { note('Cast menu: ' + (x && (x.code || x.message) || x)); }); return; }
    note('This browser can’t cast. Use Safari (AirPlay) or Chrome/Edge (Chromecast).'); emit();
  }
  function fullscreen() { var el = video(); if (el.webkitEnterFullscreen) { try { el.webkitEnterFullscreen(); } catch (e) { note('Full screen refused: ' + e.message); } } else if (el.requestFullscreen) el.requestFullscreen().catch(function (e) { note('Full screen refused: ' + e.message); }); }

  /* ---------- Cloak now: one tap; learns which way works on this device ---------- */
  var trial = null;
  function tip(t) { st.tip = t; note(t); emit(); }
  function cloakNow() {
    var el = video(); if (!st.src) { tip('Choose a video first'); return; }
    play(true);
    if (st.method === 'picker' || !st.can.airplay) { pickTV(); return; }
    // iPadOS hands a full-screen video to the TV most reliably: go full screen now (this tap counts), then see what happens
    trial = { t: Date.now() }; fullscreen(); tip('Sending to the TV…');
    setTimeout(function () { if (trial && !st.onTV) { trial = null; try { el.webkitExitFullscreen && el.webkitExitFullscreen(); } catch (e) {} st.method = 'picker'; save(); tip('It didn’t reach the TV that way. Tap Cloak now again to pick the TV.'); } }, 6000);
  }
  function learn() {
    if (!trial) { if (!st.method && !st.fullscreen) { st.method = 'inline'; save(); } return; }
    trial = null; var el = video();
    setTimeout(function () {   // on the TV: try leaving full screen so you can use the app again
      try { el.webkitExitFullscreen && el.webkitExitFullscreen(); } catch (e) {}
      setTimeout(function () {
        if (st.onTV) { st.method = 'fullscreen'; save(); tip('Cloaking! The TV keeps playing while you use the app.'); }
        else { st.method = 'fullscreen-stay'; save(); tip('On this iPad the cloak stays on the TV only while it’s full screen. Tap Cloak now to send it again.'); }
      }, 1500);
    }, 1200);
  }
  function next() { if (!st.list.length) return; st.idx = (st.idx + 1) % st.list.length; if (st.idx === 0 && !st.repeat) { stop(); return; } var it = st.list[st.idx]; setSource(it.src, it.name, true); play(true); }
  function addToList(url, name) { setSource(url, name); }
  function removeFromList(i) { var gone = st.list.splice(i, 1)[0]; if (gone && gone.file) { fdel(gone.file); var gs = gone.src; setTimeout(function () { if (/^blob:/.test(gs) && gs !== st.src) URL.revokeObjectURL(gs); }, 1000); } if (gone && gone.src === st.src) { if (st.list.length) { st.idx = Math.min(i, st.list.length - 1); setSource(st.list[st.idx].src, st.list[st.idx].name, true); } else { st.src = ''; st.name = ''; if (v) { v.removeAttribute('src'); v.load(); } } } if (v) v.loop = st.repeat && st.list.length < 2; save(); emit(); }
  function setStartAt(sec) { st.startAt = Math.max(0, +sec || 0); save(); emit(); }
  function setVolume(x) { st.volume = Math.min(1, Math.max(0, +x)); if (v) v.volume = st.volume; if (tvv) tvv.volume = st.volume; save(); emit(); }

  /* ---------- TV as a second screen (HDMI / extended display): the TV gets a window with ONLY the video ---------- */
  // Mirroring copies your whole screen and no web page can change that. But when the TV is a second screen ("Extend"),
  // Chrome/Edge can put a window on it: this one is black + the cloak video, nothing else. Your screen keeps Herb.
  var tvw = null, tvv = null, tvT = 0;
  function mirrorHelp() {
    var ua = navigator.userAgent;
    return /CrOS/.test(ua) ? 'Your TV is mirroring. Settings → Device → Displays → turn off “Mirror Built-in Display”, then try again.'
      : /Windows/.test(ua) ? 'Your TV is mirroring. Press Windows + P → Extend, then try again.'
      : /Mac/.test(ua) ? 'Your TV is mirroring. System Settings → Displays → use the TV as an Extended display, then try again.'
      : 'Your TV is mirroring. Set it to Extend (not Mirror) in your display settings, then try again.';
  }
  function secondScreen() {   // must come straight from a tap (popup rules)
    if (!st.src) return tip('Choose a video first');
    if (!('getScreenDetails' in window)) return tip('“TV as a second screen” needs Chrome or Edge on a computer. On an iPad, use Cloak now (AirPlay).');
    if (tvw && !tvw.closed) { tvw.focus(); return tip('The cloak is already on the second screen.'); }
    var asked = navigator.permissions && navigator.permissions.query ? navigator.permissions.query({ name: 'window-management' }).then(function (r) { return r.state; }, function () { return 'prompt'; }) : Promise.resolve('prompt');
    asked.then(function (before) {
      return window.getScreenDetails().then(function (d) {
        var others = d.screens.filter(function (x) { return x !== d.currentScreen; });
        if (!others.length) return tip(mirrorHelp());
        var tv = others.filter(function (x) { return !x.isInternal; })[0] || others[0];
        var w = window.open('', 'herb-cloak-tv', 'popup,fullscreen,left=' + tv.availLeft + ',top=' + tv.availTop + ',width=' + tv.availWidth + ',height=' + tv.availHeight);
        if (!w) return tip(before === 'granted' ? 'Popup blocked: allow popups for Herb, then try again.' : 'Allowed! Now tap “TV as a second screen” once more.');
        openTV(w, tv);
      }, function () { tip('Herb needs to see your screens to find the TV. Tap again and choose Allow.'); });
    });
  }
  function openTV(w, tv) {
    var d = w.document; d.open();
    d.write('<!DOCTYPE html><title>' + (document.title || 'Video') + '</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}video{width:100%;height:100%;object-fit:contain;background:#000}</style><body><video playsinline></video></body>');
    d.close();
    try { w.moveTo(tv.availLeft, tv.availTop); w.resizeTo(tv.availWidth, tv.availHeight); } catch (e) {}
    tvw = w; tvv = d.querySelector('video');
    tvv.loop = st.repeat && st.list.length < 2; tvv.volume = st.volume; tvv.src = st.src;
    var at = v && v.currentTime > 0 ? v.currentTime : st.startAt; tvv.addEventListener('loadedmetadata', function () { if (at > 0 && at < (tvv.duration || 1e9) - 1) tvv.currentTime = at; }, { once: true });
    tvv.addEventListener('ended', function () { if (st.list.length > 1) next(); });
    ['play', 'pause'].forEach(function (k) { tvv.addEventListener(k, function () { st.playing = !tvv.paused; emit(); }); });
    tvv.addEventListener('volumechange', function () { st.muted = tvv.muted; emit(); });
    d.addEventListener('dblclick', function () { try { d.documentElement.requestFullscreen(); } catch (e) {} });   // if the window kept its title bar: double-click the TV picture once
    if (v) { v.pause(); v.muted = true; }   // the hidden one on your screen sits this one out
    tvv.play().catch(function () { tvv.muted = true; tvv.play().catch(function () {}); tip('On the second screen, muted (the browser blocked sound). Use the 🔇 button to unmute.'); });
    onTV(true, 'Second screen', 'the TV');
    tip('Cloaking! The TV shows only the video. If it has a title bar, double-click the video on the TV.');
    clearInterval(tvT); tvT = setInterval(function () { if (!tvw || tvw.closed) closeTV(); }, 1000);
  }
  function closeTV() { clearInterval(tvT); var w = tvw; tvw = tvv = null; try { if (w && !w.closed) w.close(); } catch (e) {} if (st.via === 'Second screen') { st.playing = false; onTV(false); } }

  /* ---------- Auto: when a TV is connected, the cloak plays on it ---------- */
  // AirPlay can't say "mirroring is on", so Auto starts the cloak muted while an AirPlay TV is around: if iPadOS sends it to the TV,
  // a TV is connected (and the sound comes on). Cast: the moment a cast connection starts, the cloak loads on it (castReady listener).
  function probe() {
    clearTimeout(probeT); if (!st.auto || !st.src || st.onTV) return;
    if (st.can.airplay && st.airplay === 'available') {
      var el = video(); if (!el.paused) return;
      el.muted = true; st.probing = true;
      el.play().then(function () { note('Auto: checking whether a TV is connected'); emit();
        probeT = setTimeout(function () { if (st.probing && !st.onTV && st.auto) { st.probing = false; el.pause(); note('Auto: no TV connected yet'); emit(); probeT = setTimeout(probe, 6000); } }, 3000);
      }, function () { probeT = setTimeout(probe, 6000); });
    }
    if (st.can.cast) castReady().catch(function () {});   // so a cast connection made from Chrome's own menu is noticed
  }
  function setRepeat(on) { st.repeat = !!on; if (v) v.loop = st.repeat && st.list.length < 2; if (tvv) tvv.loop = st.repeat && st.list.length < 2; save(); note('Repeat ' + (on ? 'on' : 'off')); emit(); if (st.via === 'Google Cast') castLoad(); }
  function setAuto(on) { st.auto = !!on; save(); note('Auto ' + (on ? 'on: plays when a TV is connected' : 'off')); emit(); if (on) probe(); else clearTimeout(probeT); }

  /* ---------- floating pill (while the cloak is on a TV or playing with sound) ---------- */
  function paintPill() {
    if (!document.body) return;
    var show = st.onTV || (st.playing && v && !v.muted && !st.probing);
    if (!show) { if (pill) { pill.remove(); pill = null; } return; }
    if (!pill) {
      pill = document.createElement('div'); pill.id = 'herb-cloak-pill';
      pill.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482000;display:flex;align-items:center;gap:6px;max-width:94vw;padding:6px 8px 6px 14px;border-radius:99px;background:rgba(16,24,22,.92);color:#e8f3ee;border:1px solid rgba(52,211,153,.35);box-shadow:0 10px 30px rgba(0,0,0,.45);font:13px -apple-system,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)';
      pill.innerHTML = '<button data-a="set" class="t" style="background:none!important;padding:0 6px 0 0!important;max-width:44vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></button><button data-a="snd"></button><button data-a="pp"></button><button data-a="x" title="Stop">✕</button>';
      [].forEach.call(pill.querySelectorAll('button'), function (b) { b.style.cssText += ';border:0;background:rgba(255,255,255,.08);color:inherit;border-radius:99px;min-width:30px;height:30px;padding:0 10px;font:inherit;cursor:pointer'; });
      pill.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var a = b.dataset.a;
        if (a === 'pp') { if (st.playing) pause(); else play(true); } else if (a === 'snd') { if (tvv) tvv.muted = !tvv.muted; else if (v) v.muted = !v.muted; } else if (a === 'set') openSettings(); else stop(); };
      document.body.appendChild(pill);
    }
    pill.querySelector('.t').textContent = '🫥 ' + (st.onTV ? 'On ' + (st.device || 'TV') + ' · ' : '') + (st.name || 'Cloak');
    pill.querySelector('[data-a="pp"]').textContent = st.playing ? '❚❚' : '▶';
    var snd = pill.querySelector('[data-a="snd"]'); snd.hidden = st.via === 'Google Cast'; snd.textContent = (tvv || v) && (tvv || v).muted ? '🔇' : '🔊';
  }

  /* ---------- Video Cloak settings sheet (any app in the suite can open it) ---------- */
  function openSettings() {
    var ov = document.getElementById('herb-cloak-sheet'); if (ov) return;
    ov = document.createElement('div'); ov.id = 'herb-cloak-sheet';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147482500;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.4 -apple-system,system-ui,sans-serif';
    ov.innerHTML = '<div style="width:min(420px,100%);max-height:92vh;overflow:auto;background:#121d19;color:#e8f3ee;border:1px solid rgba(110,231,183,.18);border-radius:18px;padding:18px;box-shadow:0 24px 70px rgba(0,0,0,.5)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:18px">🫥 Video Cloak</b><button data-a="done" style="border:0;background:none;color:#34d399;font:inherit;font-weight:600;cursor:pointer">Done</button></div>' +
      '<p style="color:#8aa39a;font-size:13px;margin:0 0 12px">When you cast or mirror to a TV, it plays this video instead, and you keep using the app.</p>' +
      '<div data-k="cur" style="font-weight:600;word-break:break-all;margin-bottom:8px"></div>' +
      '<div style="display:flex;gap:8px"><input data-k="url" type="url" placeholder="Video link (.mp4 or .m3u8)" autocapitalize="none" autocorrect="off" spellcheck="false" style="flex:1;min-width:0;height:38px;border-radius:10px;border:1px solid rgba(110,231,183,.18);background:rgba(255,255,255,.04);color:inherit;padding:0 10px;font:inherit"><button data-a="use" style="border-radius:10px;border:1px solid rgba(110,231,183,.18);background:rgba(255,255,255,.05);color:inherit;padding:0 12px;font:inherit;cursor:pointer">Use</button></div>' +
      '<button data-a="file" style="margin-top:8px;border-radius:10px;border:1px solid rgba(110,231,183,.18);background:rgba(255,255,255,.05);color:inherit;padding:8px 12px;font:inherit;cursor:pointer">Choose a video file…</button><input data-k="file" type="file" accept="video/*" hidden>' +
      '<label style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px 0;cursor:pointer"><span><b>Auto</b><br><span style="color:#8aa39a;font-size:13px">When a TV is connected, play the cloak on it.</span></span><input data-k="auto" type="checkbox" style="width:22px;height:22px"></label>' +
      '<label style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px;cursor:pointer"><span><b>Repeat</b><br><span style="color:#8aa39a;font-size:13px">Start the video again when it finishes.</span></span><input data-k="repeat" type="checkbox" style="width:22px;height:22px"></label>' +
      '<button data-a="send" style="width:100%;height:46px;border:0;border-radius:12px;background:#34d399;color:#03110a;font:inherit;font-weight:700;cursor:pointer">Cloak now</button>' +
      ('getScreenDetails' in window ? '<button data-a="tv2" style="width:100%;height:40px;margin-top:8px;border-radius:12px;border:1px solid rgba(110,231,183,.25);background:rgba(255,255,255,.05);color:inherit;font:inherit;font-weight:600;cursor:pointer">TV as a second screen (HDMI)</button>' : '') +
      '<div data-k="stat" style="color:#8aa39a;font-size:13px;margin-top:10px;text-align:center"></div>' +
      '<div style="color:#5f766d;font-size:11.5px;text-align:center;margin-top:12px">Part of the Cardboard series</div></div>';
    document.body.appendChild(ov);
    var q = function (k) { return ov.querySelector('[data-k="' + k + '"]'); };
    var off = onChange(function (s) { q('cur').textContent = s.src ? 'Cloak video: ' + (s.name || s.src) : 'No cloak video chosen yet';
      q('auto').checked = s.auto; q('repeat').checked = s.repeat; q('stat').textContent = s.onTV ? 'Connected: playing on ' + (s.device || 'the TV') : (s.can.airplay || s.can.remote || s.can.cast) ? 'No TV connected' : 'This browser can’t cast: use Safari or Chrome'; });
    ov.onclick = function (e) { var b = e.target.closest('[data-a]'); if (e.target === ov || (b && b.dataset.a === 'done')) { off(); ov.remove(); return; } if (!b) return;
      if (b.dataset.a === 'use') { var u = q('url').value.trim(); if (/^https?:\/\//i.test(u)) { setSource(u); q('url').value = ''; } else q('url').focus(); }
      else if (b.dataset.a === 'file') q('file').click(); else if (b.dataset.a === 'send') cloakNow(); else if (b.dataset.a === 'tv2') secondScreen(); };
    q('file').onchange = function () { var f = q('file').files[0]; if (f) setFile(f); q('file').value = ''; };
    q('auto').onchange = function () { setAuto(q('auto').checked); };
    q('repeat').onchange = function () { setRepeat(q('repeat').checked); };
  }
  function onChange(f) { listeners.push(f); f(st); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; }

  // The cloak key: one press starts the cloak (full screen, on the TV if one is there); press again to stop it.
  function toggle() { if (st.playing || st.onTV) { try { stop(); } catch (e) {} try { (document.webkitExitFullscreen || document.exitFullscreen || function () {}).call(document); } catch (e) {} tip('Cloak stopped'); } else cloakNow(); }
  addEventListener('keydown', function (e) { if (isCloakKey(e)) { e.preventDefault(); window.HerbCloak.toggle(); } }, true);
  addEventListener('message', function (e) { if (e.origin === location.origin && e.data && e.data.herbCloakKey === 1) window.HerbCloak.toggle(); });
  window.HerbCloak = { toggle: toggle, secondScreen: secondScreen, setSource: setSource, setFile: setFile, play: play, pause: pause, stop: stop, pickTV: pickTV, fullscreen: fullscreen, setAuto: setAuto, setRepeat: setRepeat, openSettings: openSettings, cloakNow: cloakNow, next: next, addToList: addToList, removeFromList: removeFromList, setStartAt: setStartAt, setVolume: setVolume, forgetMethod: function () { st.method = ''; save(); emit(); },
    state: function () { return st; }, onChange: onChange, log: log, video: video };
  // coming back to Herb, or the screen being plugged in / turned, is exactly when a TV tends to appear: check right then instead of waiting for the timer
  function recheck() { if (st.auto && !st.onTV && !st.probing && !document.hidden) { clearTimeout(probeT); probeT = setTimeout(probe, 300); } }
  document.addEventListener('visibilitychange', recheck); window.addEventListener('focus', recheck); window.addEventListener('pageshow', recheck); window.addEventListener('orientationchange', recheck);
  function init() { restoreFiles(); video(); emit(); if (st.auto) setTimeout(probe, 1500); }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
