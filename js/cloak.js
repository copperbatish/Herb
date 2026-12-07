// Video Cloak: while your iPad is screen mirroring, put a chosen video on the TV instead of your screen, and keep using Herb.
// How: a <video> that lives in Herb's main page with AirPlay allowed. iPadOS can hand an AirPlay-able video to the Apple TV as its
// own stream; the TV then shows that video full screen instead of the mirror. Safari tells the page when AirPlay screens are nearby
// (webkitplaybacktargetavailabilitychanged) and when the video is actually on a TV (webkitcurrentplaybacktargetiswirelesschanged).
// Auto mode uses a muted start of the cloak video as a detector: if it lands on a TV, the cloak is on.
//   HerbCloak.setSource(url) / setFile(file)   HerbCloak.play() / pause() / stop()   HerbCloak.pickTV()   HerbCloak.fullscreen()
//   HerbCloak.setAuto(bool)   HerbCloak.state()   HerbCloak.onChange(fn)   HerbCloak.log (recent events, for the test panel)
(function () {
  if (window !== window.top || window.HerbCloak) return;
  var KEY = 'herb.cloak', saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  var st = { src: saved.src || '', name: saved.name || '', auto: !!saved.auto, airplay: 'unknown', onTV: false, playing: false, fullscreen: false, muted: true, supported: false, probing: false },
      listeners = [], log = [], v = null, pill = null, blobUrl = null, probeT = 0;
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ src: /^blob:/.test(st.src) ? '' : st.src, name: /^blob:/.test(st.src) ? '' : st.name, auto: st.auto })); } catch (e) {} }
  function note(m) { log.unshift(new Date().toLocaleTimeString() + '  ' + m); if (log.length > 40) log.pop(); }
  function emit() { paintPill(); listeners.forEach(function (f) { try { f(st); } catch (e) {} }); }
  function video() {
    if (v) return v;
    v = document.createElement('video');
    v.setAttribute('x-webkit-airplay', 'allow'); v.setAttribute('airplay', 'allow'); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.disableRemotePlayback = false; v.preload = 'metadata'; v.muted = true; v.loop = true;
    // kept in the page (not display:none: iPadOS may not route a video it considers hidden), tiny and out of the way
    v.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
    (document.body || document.documentElement).appendChild(v);
    st.supported = typeof v.webkitShowPlaybackTargetPicker === 'function' || !!(v.remote && v.remote.prompt);
    v.addEventListener('webkitplaybacktargetavailabilitychanged', function (e) { st.airplay = e.availability; note('AirPlay screens nearby: ' + e.availability); emit(); if (st.auto) probe(); });
    v.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', function () {
      st.onTV = !!v.webkitCurrentPlaybackTargetIsWireless; note(st.onTV ? 'Video is on the TV' : 'Video left the TV'); if (st.onTV) { st.probing = false; clearTimeout(probeT); }
      if (st.onTV && v.muted) { v.muted = false; st.muted = v.muted; note(v.muted ? 'Sound still off (tap the pill)' : 'Sound on'); }
      emit();
    });
    if (v.remote && v.remote.watchAvailability) v.remote.watchAvailability(function (a) { if (st.airplay === 'unknown') { st.airplay = a ? 'available' : 'not-available'; emit(); } }).catch(function () {});
    ['play', 'pause', 'ended'].forEach(function (k) { v.addEventListener(k, function () { st.playing = !v.paused; emit(); }); });
    v.addEventListener('webkitbeginfullscreen', function () { st.fullscreen = true; note('Full screen on'); emit(); });
    v.addEventListener('webkitendfullscreen', function () { st.fullscreen = false; note('Full screen off' + (st.onTV ? ' (still on the TV)' : '')); emit(); });
    v.addEventListener('volumechange', function () { st.muted = v.muted; emit(); });
    v.addEventListener('error', function () { note('The video couldn’t load'); emit(); });
    if (st.src) v.src = st.src;
    return v;
  }
  function setSource(url, name) { var el = video(); st.src = url; st.name = name || url.split('/').pop().split('?')[0] || 'Video'; el.src = url; el.load(); note('Video set: ' + st.name); save(); emit(); }
  function setFile(file) { if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = URL.createObjectURL(file); setSource(blobUrl, file.name); }
  function play(withSound) { var el = video(); if (!st.src) { note('Choose a video first'); emit(); return Promise.resolve(false); }
    clearTimeout(probeT); st.probing = false;   // you pressed play: this isn't Auto's check any more, nothing will pause it
    if (withSound) el.muted = false;
    return el.play().then(function () { note('Playing' + (el.muted ? ' (muted)' : '')); return true; }, function (e) { note('Couldn’t start: ' + (e && e.name || e)); return false; }); }
  function pause() { if (v) v.pause(); }
  function stop() { if (!v) return; clearTimeout(probeT); st.probing = false; v.pause(); try { v.currentTime = 0; } catch (e) {} note('Stopped'); emit(); }
  // the AirPlay menu: must come straight from a tap
  function pickTV() { var el = video(); if (!st.src) { note('Choose a video first'); emit(); return; }
    if (el.webkitShowPlaybackTargetPicker) { el.webkitShowPlaybackTargetPicker(); note('AirPlay menu opened'); }
    else if (el.remote && el.remote.prompt) el.remote.prompt().then(function () { note('Picked a screen'); }, function (e) { note('AirPlay menu: ' + (e && e.name || e)); });
    else note('This browser has no AirPlay menu (use Safari on iPad/iPhone/Mac)'); }
  function fullscreen() { var el = video(); if (el.webkitEnterFullscreen) { try { el.webkitEnterFullscreen(); } catch (e) { note('Full screen refused: ' + e.message); } } else if (el.requestFullscreen) el.requestFullscreen().catch(function (e) { note('Full screen refused: ' + e.message); }); }
  // Auto: when a TV is reachable, start the cloak muted; if iPadOS routes it to the TV, it's on (sound comes on when it lands)
  function probe() {
    clearTimeout(probeT); if (!st.auto || !st.src || st.airplay !== 'available' || st.onTV) return;
    var el = video(); if (!el.paused) return;   // already playing (you started it): leave it alone
    el.muted = true; st.probing = true;
    el.play().then(function () { note('Auto: started (muted) to see if it goes to the TV'); emit();
      probeT = setTimeout(function () { if (st.probing && !st.onTV && st.auto) { st.probing = false; el.pause(); note('Auto: not on the TV yet, will check again'); probeT = setTimeout(probe, 15000); } }, 4000);
    }, function () { probeT = setTimeout(probe, 15000); });
  }
  function setAuto(on) { st.auto = !!on; save(); note('Auto ' + (on ? 'on' : 'off')); emit(); if (on) probe(); else clearTimeout(probeT); }
  // floating pill: only while the cloak is playing or on a TV
  function paintPill() {
    if (!document.body) return;
    var show = st.onTV || (st.playing && !v.muted);
    if (!show) { if (pill) { pill.remove(); pill = null; } return; }
    if (!pill) {
      pill = document.createElement('div'); pill.id = 'herb-cloak-pill';
      pill.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482000;display:flex;align-items:center;gap:6px;padding:6px 8px 6px 14px;border-radius:99px;background:rgba(16,24,22,.92);color:#e8f3ee;border:1px solid rgba(52,211,153,.35);box-shadow:0 10px 30px rgba(0,0,0,.45);font:13px -apple-system,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)';
      pill.innerHTML = '<span class="t" style="margin-right:4px"></span><button data-a="snd"></button><button data-a="pp"></button><button data-a="x" title="Stop">✕</button>';
      [].forEach.call(pill.querySelectorAll('button'), function (b) { b.style.cssText = 'border:0;background:rgba(255,255,255,.08);color:inherit;border-radius:99px;min-width:30px;height:30px;padding:0 10px;font:inherit;cursor:pointer'; });
      pill.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'pp') { if (v.paused) play(true); else pause(); } else if (b.dataset.a === 'snd') { v.muted = !v.muted; } else stop(); };
      document.body.appendChild(pill);
    }
    pill.querySelector('.t').textContent = (st.onTV ? '🫥 Cloak on TV · ' : '🫥 Cloak · ') + (st.name || 'video');
    pill.querySelector('[data-a="pp"]').textContent = st.playing ? '❚❚' : '▶';
    pill.querySelector('[data-a="snd"]').textContent = v && v.muted ? '🔇' : '🔊';
  }
  window.HerbCloak = { setSource: setSource, setFile: setFile, play: play, pause: pause, stop: stop, pickTV: pickTV, fullscreen: fullscreen, setAuto: setAuto,
    state: function () { return st; }, onChange: function (f) { listeners.push(f); f(st); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; }, log: log, video: video };
  function init() { video(); emit(); if (st.auto) setTimeout(probe, 1500); }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
