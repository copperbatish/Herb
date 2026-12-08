// Calls for Messages (CopperMessage): voice and video, one-to-one, peer to peer over WebRTC. Groundwork, OFF by default.
// Turn it on for testing with localStorage 'cm.calls' = '1' (or window.CM_CALLS = true). Nothing shows in Messages until then.
//
// How a call works
//   Caller: camera/mic -> RTCPeerConnection -> offer, saved in a call document (cc_calls/{id}: from, to, video, state, offer)
//   Callee: sees the ringing call (state 'ringing', to contains me) -> Accept -> answer saved on the same document, state 'active'
//   Both: network candidates are swapped through cc_calls/{id}/a (caller's) and /b (callee's); then audio/video flows directly
//   End: either side sets state 'ended' (or 'declined' / 'missed')
// The signalling store is swappable: CMCall.firestoreSignal(...) for real use, CMCall.memorySignal() for tests.
//
// Still to do before turning it on for everyone
//   - Firestore rules for cc_calls (only the two people in a call can read or write it)
//   - a TURN relay for networks that block direct connections (STUN alone works on most home Wi-Fi, not on every school network)
//   - group calls (mesh up to ~4 people), ringing when Messages is closed (push notification), call history bubbles in the chat
(function () {
  if (window.CMCall) return;
  var ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  var RING_MS = 40000;

  /* ---------- signalling stores ---------- */
  function firestoreSignal(f) {   // f: { db, doc, collection, setDoc, updateDoc, onSnapshot, query, where, serverTimestamp }
    var C = 'cc_calls';
    return {
      create: function (call) { var ref = f.doc(f.collection(f.db, C)); return f.setDoc(ref, Object.assign({ at: f.serverTimestamp ? f.serverTimestamp() : Date.now() }, call)).then(function () { return ref.id; }); },
      update: function (id, patch) { return f.updateDoc(f.doc(f.db, C, id), patch); },
      watch: function (id, cb) { return f.onSnapshot(f.doc(f.db, C, id), function (s) { cb(s.exists() ? s.data() : null); }, function () {}); },
      addCand: function (id, side, c) { return f.setDoc(f.doc(f.collection(f.db, C, id, side)), c); },
      watchCands: function (id, side, cb) { return f.onSnapshot(f.collection(f.db, C, id, side), function (q) { q.docChanges().forEach(function (ch) { if (ch.type === 'added') cb(ch.doc.data()); }); }, function () {}); },
      incoming: function (uid, cb) { return f.onSnapshot(f.query(f.collection(f.db, C), f.where('to', 'array-contains', uid), f.where('state', '==', 'ringing')), function (q) { q.docChanges().forEach(function (ch) { if (ch.type === 'added') cb(ch.doc.id, ch.doc.data()); }); }, function () {}); },
    };
  }
  // shared by every CMCall in the same page (tests run caller and callee side by side)
  var BUS = window.__cmCallBus || (window.__cmCallBus = { calls: {}, cands: {}, subs: [], n: 0 });
  function memorySignal() {
    function fire() { BUS.subs.slice().forEach(function (f) { f(); }); }
    function sub(f) { BUS.subs.push(f); setTimeout(f, 0); return function () { BUS.subs = BUS.subs.filter(function (x) { return x !== f; }); }; }
    return {
      create: function (call) { var id = 'm' + (++BUS.n); BUS.calls[id] = JSON.parse(JSON.stringify(call)); BUS.cands[id] = { a: [], b: [] }; setTimeout(fire, 0); return Promise.resolve(id); },
      update: function (id, p) { Object.assign(BUS.calls[id], JSON.parse(JSON.stringify(p))); setTimeout(fire, 0); return Promise.resolve(); },
      watch: function (id, cb) { var last = ''; return sub(function () { var s = JSON.stringify(BUS.calls[id] || null); if (s !== last) { last = s; cb(JSON.parse(s)); } }); },
      addCand: function (id, side, c) { BUS.cands[id][side].push(c); setTimeout(fire, 0); return Promise.resolve(); },
      watchCands: function (id, side, cb) { var seen = 0; return sub(function () { var l = (BUS.cands[id] || {})[side] || []; while (seen < l.length) cb(l[seen++]); }); },
      incoming: function (uid, cb) { var seen = {}; return sub(function () { Object.keys(BUS.calls).forEach(function (id) { var c = BUS.calls[id]; if (!seen[id] && c.state === 'ringing' && c.to.indexOf(uid) >= 0) { seen[id] = 1; cb(id, c); } }); }); },
    };
  }

  /* ---------- the call screen ---------- */
  var CSS = '#cmcall{position:fixed;inset:0;z-index:100000;background:radial-gradient(800px 500px at 50% 0,rgba(52,211,153,.18),transparent 70%),#06090a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:15px -apple-system,system-ui,sans-serif;animation:cmcIn .25s ease-out}' +
    '@keyframes cmcIn{from{opacity:0;transform:scale(1.03)}}#cmcall video.rv{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000;display:none}#cmcall.vid video.rv{display:block}' +
    '#cmcall video.lv{position:absolute;right:16px;top:calc(16px + env(safe-area-inset-top));width:min(28vw,180px);aspect-ratio:3/4;object-fit:cover;border-radius:16px;background:#111;box-shadow:0 10px 30px rgba(0,0,0,.5);display:none;transform:scaleX(-1)}#cmcall.cam video.lv{display:block}' +
    '#cmcall .who{position:relative;text-align:center}#cmcall.vid.live .who{position:absolute;top:calc(20px + env(safe-area-inset-top));left:20px;text-align:left}#cmcall.vid.live .who .av{display:none}' +
    '#cmcall .av{width:110px;height:110px;border-radius:50%;margin:0 auto 16px;display:grid;place-items:center;font-size:44px;font-weight:700;background:linear-gradient(150deg,#3ad07a,#14763d);box-shadow:0 0 0 0 rgba(52,211,153,.5);animation:cmcRing 1.6s infinite}' +
    '#cmcall.live .av{animation:none}@keyframes cmcRing{70%{box-shadow:0 0 0 26px rgba(52,211,153,0)}100%{box-shadow:0 0 0 0 rgba(52,211,153,0)}}' +
    '#cmcall .nm{font-size:26px;font-weight:700}#cmcall .stt{color:rgba(255,255,255,.7);margin-top:4px;font-variant-numeric:tabular-nums}' +
    '#cmcall .bar{position:absolute;bottom:calc(36px + env(safe-area-inset-bottom));left:0;right:0;display:flex;justify-content:center;gap:22px}' +
    '#cmcall .bar button{width:64px;height:64px;border-radius:50%;border:0;background:rgba(255,255,255,.16);color:#fff;display:grid;place-items:center;cursor:pointer;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}' +
    '#cmcall .bar button.off{background:#fff;color:#111}#cmcall .bar .end{background:#ef4444}#cmcall .bar .ok{background:#22c55e}#cmcall .bar svg{width:26px;height:26px}' +
    '#cmcall .bar label{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:rgba(255,255,255,.8)}';
  var ICON = {
    end: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 9c-2.7 0-5.2.6-7.4 1.7-.6.3-.9.9-.9 1.5v2.6c0 .7.6 1.2 1.3 1.1l3.2-.5c.6-.1 1-.6 1-1.2v-1.7c1.8-.5 3.8-.5 5.6 0v1.7c0 .6.4 1.1 1 1.2l3.2.5c.7.1 1.3-.4 1.3-1.1v-2.6c0-.6-.3-1.2-.9-1.5C17.2 9.6 14.7 9 12 9z"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10 5-3v10l-5-3z"/></svg>',
  };

  function make(opts) {
    var signal = opts.signal, me = opts.me, nameOf = opts.nameOf || function (u) { return Promise.resolve(u); };
    var cur = null, offIncoming = null;

    function ui(o) {
      if (!document.getElementById('cmcall-css')) { var s = document.createElement('style'); s.id = 'cmcall-css'; s.textContent = CSS; document.head.appendChild(s); }
      var el = document.createElement('div'); el.id = 'cmcall';
      el.innerHTML = '<video class="rv" autoplay playsinline></video><video class="lv" autoplay playsinline muted></video><div class="who"><div class="av"></div><div class="nm"></div><div class="stt"></div></div><div class="bar"></div>';
      el.querySelector('.nm').textContent = o.name; el.querySelector('.av').textContent = (o.name || '?').charAt(0).toUpperCase();
      document.body.appendChild(el); return el;
    }
    function status(t) { if (cur && cur.el) cur.el.querySelector('.stt').textContent = t; }
    function buttons(kind) {
      var bar = cur.el.querySelector('.bar');
      if (kind === 'incoming') {
        bar.innerHTML = '<label><button class="end" data-a="decline" aria-label="Decline">' + ICON.end + '</button>Decline</label><label><button class="ok" data-a="accept" aria-label="Accept">' + ICON.ok + '</button>Accept</label>';
      } else {
        bar.innerHTML = '<label><button data-a="mute" aria-label="Mute">' + ICON.mic + '</button>Mute</label>' + (cur.video ? '<label><button data-a="cam" aria-label="Camera">' + ICON.cam + '</button>Camera</label>' : '') + '<label><button class="end" data-a="end" aria-label="End">' + ICON.end + '</button>End</label>';
      }
      bar.onclick = function (e) { var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
        if (a === 'accept') accept(); else if (a === 'decline') hangup('declined'); else if (a === 'end') hangup('ended');
        else if (a === 'mute' || a === 'cam') { var tr = cur.local && (a === 'mute' ? cur.local.getAudioTracks() : cur.local.getVideoTracks()); if (!tr || !tr.length) return; var on = !tr[0].enabled; tr.forEach(function (t) { t.enabled = on; }); b.classList.toggle('off', !on); }
      };
    }
    var ring = null;
    function ringTone(on) {
      if (ring) { clearInterval(ring.iv); try { ring.ctx.close(); } catch (e) {} ring = null; } if (!on) return;
      try { var ctx = new (window.AudioContext || window.webkitAudioContext)(); ring = { ctx: ctx, iv: setInterval(function () { [0, 0.25].forEach(function (d) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 520; g.gain.value = 0.06; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.18); }); }, 2200) }; } catch (e) {}
    }
    function media(video) { return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { facingMode: 'user', width: { ideal: 1280 } } : false }); }
    function peer(side) {
      var pc = new RTCPeerConnection({ iceServers: ICE }), queue = [];
      pc.onicecandidate = function (e) { if (!e.candidate) return; var c = e.candidate.toJSON(); if (cur.id) signal.addCand(cur.id, side, c); else queue.push(c); };
      pc.ontrack = function (e) { var rv = cur.el.querySelector('.rv'); if (rv.srcObject !== e.streams[0]) rv.srcObject = e.streams[0]; };
      pc.onconnectionstatechange = function () { if (!cur) return; var s = pc.connectionState;
        if (s === 'connected') live(); else if (s === 'failed') { status('Couldn’t connect'); setTimeout(function () { hangup('ended'); }, 1500); } else if (s === 'disconnected') status('Reconnecting…'); };
      pc.flush = function () { queue.splice(0).forEach(function (c) { signal.addCand(cur.id, side, c); }); };
      return pc;
    }
    function live() {
      if (!cur || cur.liveAt) return; cur.liveAt = Date.now(); ringTone(false); clearTimeout(cur.ringT);
      cur.el.classList.add('live'); if (cur.video) cur.el.classList.add('vid');
      cur.tick = setInterval(function () { var s = Math.floor((Date.now() - cur.liveAt) / 1000); status(Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2)); }, 500);
    }
    function showLocal() { if (!cur.local) return; var lv = cur.el.querySelector('.lv'); lv.srcObject = cur.local; if (cur.video) cur.el.classList.add('cam'); }
    function pend(rc) { (cur.pending || []).splice(0).forEach(function (c) { cur.pc.addIceCandidate(c).catch(function () {}); }); }
    function addRemote(c) { if (!cur || !cur.pc) return; if (cur.pc.remoteDescription) cur.pc.addIceCandidate(c).catch(function () {}); else (cur.pending = cur.pending || []).push(c); }

    // start a call to one person
    function start(o) {   // { to: [uid], name, video }
      if (cur) return Promise.resolve(false);
      if (!o.to || o.to.length !== 1) { alert('Group calls are coming later. For now, call one person.'); return Promise.resolve(false); }
      cur = { video: !!o.video, role: 'a' }; cur.el = ui({ name: o.name || 'Calling' }); status('Calling…'); buttons('outgoing');
      return media(cur.video).then(function (st) {
        if (!cur) { st.getTracks().forEach(function (t) { t.stop(); }); return false; }
        cur.local = st; showLocal(); cur.pc = peer('a'); st.getTracks().forEach(function (t) { cur.pc.addTrack(t, st); });
        return cur.pc.createOffer().then(function (of) { return cur.pc.setLocalDescription(of).then(function () { return of; }); });
      }).then(function (of) {
        if (!of || !cur) return false;
        return signal.create({ from: me, to: o.to, video: cur.video, state: 'ringing', offer: { type: of.type, sdp: of.sdp } }).then(function (id) {
          cur.id = id; cur.pc.flush(); ringTone(true);
          cur.ringT = setTimeout(function () { if (cur && !cur.liveAt) { status('No answer'); hangup('missed'); } }, RING_MS);
          cur.offs = [signal.watch(id, function (d) {
            if (!cur) return; if (!d) return hangup(null);
            if (d.answer && !cur.pc.remoteDescription) cur.pc.setRemoteDescription(d.answer).then(pend).catch(function () {});
            if (d.state === 'active') status('Connecting…');
            if (d.state === 'declined') { status('Declined'); hangup(null, 1200); } else if (d.state === 'ended' || d.state === 'missed') hangup(null);
          }), signal.watchCands(id, 'b', addRemote)];
          return true;
        });
      }).catch(function (err) { status(err && err.name === 'NotAllowedError' ? 'Microphone or camera blocked' : 'Couldn’t start the call'); hangup('ended', 1800); return false; });
    }
    // someone is calling me
    function ringing(id, d) {
      if (cur) { signal.update(id, { state: 'declined' }); return; }   // already in a call
      cur = { id: id, video: !!d.video, role: 'b', offer: d.offer }; cur.el = ui({ name: '…' }); status(d.video ? 'Video call' : 'Voice call'); buttons('incoming'); ringTone(true);
      nameOf(d.from).then(function (n) { if (cur && cur.id === id) { cur.el.querySelector('.nm').textContent = n; cur.el.querySelector('.av').textContent = String(n).charAt(0).toUpperCase(); } });
      cur.offs = [signal.watch(id, function (x) { if (cur && cur.id === id && (!x || x.state === 'ended' || x.state === 'missed')) hangup(null); })];
      if (opts.onRing) try { opts.onRing(id, d); } catch (e) {}
    }
    function accept() {
      if (!cur || cur.role !== 'b' || cur.pc) return; ringTone(false); status('Connecting…'); buttons('active');
      media(cur.video).then(function (st) {
        if (!cur) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
        cur.local = st; showLocal(); cur.pc = peer('b'); st.getTracks().forEach(function (t) { cur.pc.addTrack(t, st); });
        cur.offs.push(signal.watchCands(cur.id, 'a', addRemote));
        return cur.pc.setRemoteDescription(cur.offer).then(pend).then(function () { return cur.pc.createAnswer(); })
          .then(function (an) { return cur.pc.setLocalDescription(an).then(function () { cur.pc.flush(); return signal.update(cur.id, { answer: { type: an.type, sdp: an.sdp }, state: 'active' }); }); });
      }).catch(function (err) { status(err && err.name === 'NotAllowedError' ? 'Microphone or camera blocked' : 'Couldn’t answer'); hangup('ended', 1800); });
    }
    function hangup(state, wait) {
      if (!cur) return; var c = cur; cur = null; ringTone(false); clearTimeout(c.ringT); clearInterval(c.tick);
      if (state && c.id) signal.update(c.id, { state: state }).catch(function () {});
      (c.offs || []).forEach(function (f) { try { f(); } catch (e) {} });
      if (c.local) c.local.getTracks().forEach(function (t) { t.stop(); }); if (c.pc) try { c.pc.close(); } catch (e) {}
      setTimeout(function () { c.el.remove(); }, wait || 0);
    }
    offIncoming = signal.incoming(me, ringing);
    return { start: start, hangup: function () { hangup('ended'); }, accept: accept, active: function () { return cur && { id: cur.id, role: cur.role, live: !!cur.liveAt }; }, stop: function () { if (offIncoming) offIncoming(); hangup('ended'); } };
  }

  window.CMCall = {
    V: 'c1',
    supported: function () { return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); },
    enabled: function () { var on = window.CM_CALLS === true; try { on = on || localStorage.getItem('cm.calls') === '1'; } catch (e) {} return on && this.supported(); },
    create: make, firestoreSignal: firestoreSignal, memorySignal: memorySignal,
  };
})();
