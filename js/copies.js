// Copies, the app side (Messages and the App Store). Every copy has an ID (GG-PPPP-NNNN, see server/copies.mjs) and the ID is tied to one account.
// This file does three jobs:
//   1. the install page (Safari, before Add to Home Screen): turns a link into your own fresh ID, shows it, keeps it in the URL;
//   2. the gate: after sign-in, asks the VM "is this copy allowed?" at launch and every minute, and shows a full-screen stop sign for
//      banned / kicked / paused / wait / "pick a new handle" / "which copy is this?";
//   3. a copy with no ID (or a bad one) is told to get a new copy, with a button into Safari. No ID, no entry.
// The check is not optional: a copy that can't be verified is let in for 48 hours after its last good check (so a nap or a flight doesn't lock anyone out), and never before its first one.
(function () {
  // which app is this? Pages set window.HERB_COPY before loading us; no setting means Messages.
  var CFG = window.HERB_COPY || {}, APP = CFG.app || 'messages', KEY = CFG.key || 'cm.copy', PAGE = CFG.page || '/apps/coppermessage', NAME = CFG.name || 'Messages', PATHRE = CFG.pathre || /coppermessage/;
  // Running inside the stable launcher (messages.svg / appstore.svg)? Then the link's ID, the page address and the server were handed to us by the launcher.
  var LAUNCHED = !!window.__LAUNCHER, LAUNCH_URL = CFG.launcher || ('https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/' + (APP === 'store' ? 'appstore.svg' : 'messages.svg'));
  var ID_RE = /^(12|30|20|25|32)-\d{4}-\d{4}$/;
  var VMHOST = /(\.trycloudflare\.com|\.nip\.io|\.sslip\.io|\.duckdns\.org|\.twilightparadox\.com|\.edgecompute\.app|\.fastly\.net|\.devtunnels\.ms|\.tunnl\.gg|\.app\.github\.dev|\.deno\.dev|\.vercel\.app|\.netlify\.app|\.is-a\.dev)$/i;
  var base = null, inst = null, stopFn = null, moved = false;   // moved: the "get a new copy" screen is up, and nothing else may cover it or clear it
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function urlId() { var c = window.__COPY_ID || new URLSearchParams(location.search).get('c'); return ID_RE.test(c || '') ? c : ''; }
  // The ID normally rides in the link. An iPad can launch a Home Screen icon without it, so the one saved on this device is used as a back-up.
  function ck(v) { try { if (v === undefined) { var m = new RegExp('(?:^|; )' + KEY.replace('.', '\\.') + '=([^;]*)').exec(document.cookie); return m ? decodeURIComponent(m[1]) : ''; } document.cookie = KEY + '=' + encodeURIComponent(v) + '; path=/; max-age=31536000; SameSite=Lax; Secure'; } catch (e) {} return ''; }
  // the link first; else the one saved on this device (storage, then a cookie: iPads copy some of Safari's data into a new Home Screen app). The VM still decides whether it is valid.
  function myId() { return urlId() || (ID_RE.test(ls(KEY) || '') ? ls(KEY) : '') || (ID_RE.test(ck()) ? ck() : ''); }
  // what this page actually has to go on, shown in the "no ID" notes so a problem can be read off the screen instead of guessed at
  function diag() { var a = ''; try { a = location.pathname + location.search; } catch (e) {} return 'address ' + (a.length > 70 ? a.slice(0, 70) + '…' : a) + ' · saved key ' + (ID_RE.test(ls(KEY) || '') ? 'yes' : 'no') + ' · cookie ' + (ID_RE.test(ck()) ? 'yes' : 'no') + ' · app mode ' + (standalone() ? 'yes' : 'no') + (standalone() && !location.search && !LAUNCHED ? '. This icon opens at a plain address with no key in it, so it was made before keys existed or from an old copy of the page: delete it, then add ' + NAME + ' again from a fresh link.' : ''); }
  function remember(id) {
    if (!ID_RE.test(id || '')) return; ls(KEY, id); ck(id);
    if (!LAUNCHED) try { var q = new URLSearchParams(location.search); if (q.get('c') !== id) { q.set('c', id); history.replaceState(null, '', location.pathname + '?' + q + location.hash); } } catch (e) {}
    if (window.CM_MANIFEST) window.CM_MANIFEST(id);   // Add to Home Screen must remember this ID, so the manifest is rebuilt with it
  }
  function standalone() { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; } catch (e) { return false; } }
  // True when this is an installed copy (or any top page) with NO copy ID in its link: it can't sign in. (Windows inside Herb follow the account instead.)
  function noId() { return !window.__installOnly && !framed() && !myId() && PATHRE.test(LAUNCHED ? PAGE : location.pathname); }
  function framed() { if (LAUNCHED) return false; try { return window.top !== window; } catch (e) { return true; } }   // the launcher IS the top page, so it gets the strict rules, not the Herb-window exemption

  // where the VM lives: the same page if we're already on it, else live rotating tunnl.gg / daily Dev Tunnel / legacy tunnel from Firebase RTDB
  var RTDB_URLS = [
    'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl/url.json',
    'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel/url.json',
    'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json'
  ];
  function candidates() {
    if (base) return Promise.resolve([base]);
    if (window.__TUNNEL_BASE) return Promise.resolve([window.__TUNNEL_BASE]);
    try { var o = ls('cc_relay'); if (/^http:\/\/localhost:\d+$/.test(o || '')) return Promise.resolve([o]); } catch (e) {}
    if (VMHOST.test(location.hostname)) return Promise.resolve([location.origin]);
    var list = [], seen = {};
    function add(u) { u = String(u || '').trim().replace(/\/+$/, ''); if (/^https:\/\/[a-z0-9.-]+$/i.test(u) && !seen[u]) { seen[u] = 1; list.push(u); } }
    return Promise.all(RTDB_URLS.map(function (src) {
      return fetch(src, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    })).then(function (vals) {
      vals.forEach(function (u) { if (u && typeof u === 'object') u = u.url; add(u); });
      try { JSON.parse(ls('herb.tunnels') || '[]').forEach(add); } catch (e) {}
      return list;
    });
  }
  function where() { return candidates().then(function (l) { return l[0] || null; }); }
  function api(path, o) {   // -> { status, ...json }; status 0 means the VM could not be reached
    o = o || {};
    var p = path;
    if (!o.body) p += (p.indexOf('?') < 0 ? '?' : '&') + 'app=' + APP; else o.body.app = o.body.app || APP;
    return candidates().then(function (list) {
      if (!list.length) return { status: 0 };
      function tryIdx(i) {
        if (i >= list.length) return Promise.resolve({ status: 0 });
        var b = list[i];
        var h = {};
        if (o.body) h['Content-Type'] = 'application/json';
        if (o.token) h.Authorization = 'Bearer ' + o.token;
        if (/\.devtunnels\.ms$/i.test(b)) h['X-Tunnel-Skip-AntiPhishing-Page'] = 'true';
        return fetch(b + '/api/copies/' + p, { method: o.body ? 'POST' : 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, cache: 'no-store' })
          .then(function (r) {
            base = b;
            return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; });
          }, function () {
            if (base === b) base = null;
            return tryIdx(i + 1);
          });
      }
      return tryIdx(0);
    }).catch(function () { return { status: 0 }; });
  }

  // ---------- the stop sign ----------
  var CSS = '#cmgate{position:fixed;top:var(--cm-vt,0px);left:0;right:0;height:var(--cm-vh,100dvh);z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:border-box;padding:calc(24px + env(safe-area-inset-top)) calc(20px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(20px + env(safe-area-inset-left));background:#000;color:#fff;font:16px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}' +
    '#cmgate .b{width:min(380px,100%);margin:auto;text-align:center;flex-shrink:0}#cmgate h1{font-size:24px;margin:0 0 8px}#cmgate p{color:#a1a1a8;margin:0 0 18px}#cmgate .big{font-size:44px;font-weight:700;font-variant-numeric:tabular-nums;margin:6px 0 18px}' +
    '#cmgate input{width:100%;min-height:44px;box-sizing:border-box;padding:13px 14px;border-radius:12px;border:1px solid #3a3a3c;background:#1c1c1e;color:#fff;font:inherit;text-align:center;margin-bottom:10px}' +
    '#cmgate button{width:100%;min-height:44px;padding:13px;border:0;border-radius:12px;background:#0a84ff;color:#fff;font-weight:600;font-size:16px;font-family:inherit;margin-top:6px;cursor:pointer}#cmgate button:disabled{opacity:.55;cursor:default}#cmgate button.alt{background:#2c2c2e}#cmgate .e{color:#ff6961;min-height:18px;font-size:14px;margin-bottom:6px}' +
    '#cmgate .id{display:inline-block;margin-top:6px;font:13px ui-monospace,Menlo,monospace;color:#8e8e93}';
  var vvCleanup = null;
  function bindVV(g) {
    if (vvCleanup) vvCleanup();
    var VV = window.visualViewport;
    function sync() {
      var vh = VV ? VV.height : window.innerHeight;
      var vt = VV ? Math.max(0, VV.offsetTop) : 0;
      g.style.setProperty('--cm-vh', vh + 'px');
      g.style.setProperty('--cm-vt', vt + 'px');
      document.documentElement.style.setProperty('--cm-vh', vh + 'px');
      document.documentElement.style.setProperty('--cm-vt', vt + 'px');
    }
    function onFocus(e) {
      var t = e.target;
      if (!t || !g.contains(t) || !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)) return;
      setTimeout(function () {
        sync();
        if (t.scrollIntoView) try { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { t.scrollIntoView(); }
      }, 60);
    }
    sync();
    if (VV) { VV.addEventListener('resize', sync); VV.addEventListener('scroll', sync); }
    window.addEventListener('resize', sync);
    g.addEventListener('focusin', onFocus);
    vvCleanup = function () {
      if (VV) { VV.removeEventListener('resize', sync); VV.removeEventListener('scroll', sync); }
      window.removeEventListener('resize', sync);
      g.removeEventListener('focusin', onFocus);
      document.documentElement.style.removeProperty('--cm-vh');
      document.documentElement.style.removeProperty('--cm-vt');
      vvCleanup = null;
    };
  }
  function sheet(html, force) {
    if (moved && !force) return document.createElement('div');   // someone else's screen is up; draw into a throwaway box
    var g = document.getElementById('cmgate');
    if (!g) { var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); g = document.createElement('div'); g.id = 'cmgate'; (document.body || document.documentElement).appendChild(g); }
    g.innerHTML = '<div class="b">' + html + '</div>'; bindVV(g); return g;
  }
  function clear() { if (moved) return; if (vvCleanup) vvCleanup(); var g = document.getElementById('cmgate'); if (g) g.remove(); }
  function toast(t) { var d = document.createElement('div'); d.textContent = t; d.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:2147483001;background:#ff9f0a;color:#000;padding:12px 14px;border-radius:12px;font:600 14px -apple-system,sans-serif;text-align:center'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 9000); }

  // ---------- 3. no valid copy: old copies, dead links, anyone without an ID. One button, into Safari, for a brand new copy. ----------
  function getCopy(title, text) {
    moved = true; var g = sheet('<h1>' + esc(title) + '</h1><p>' + esc(text) + '</p>' +
      '<div class="e" id="mge"></div><button id="mgo">Open the install page in Safari</button><p style="margin-top:14px;font-size:13px">Then open the new ' + esc(NAME) + ' from your Home Screen, sign in, and delete this old icon.</p>', true);
    g.querySelector('#mgo').onclick = function () {
      var e = g.querySelector('#mge'); e.textContent = '';
      api('migrate').then(function (r) {
        if (!r.id) { e.textContent = r.status ? 'No new-copy link is ready yet. Ask your link giver for one.' : 'Can’t reach the server right now. Try again in a minute.'; return; }
        var url = (window.__TUNNEL_BASE || location.origin) + PAGE + '?c=' + r.id;
        // x-safari-https:// asks iOS to open the page in Safari itself (an installed app would swallow a normal link); if that does nothing, fall back
        var u = 'x-safari-' + url; location.href = u; setTimeout(function () { window.open(url, '_blank'); }, 1200);
      });
    };
  }
  function migrate() { getCopy('Time to move', 'This copy of ' + NAME + ' is from the old days and needs to be replaced. It takes a minute: a fresh copy, with its own ID, gets added to your Home Screen from Safari.'); }

  // ---------- sign-in wall (the App Store needs an account; same Herb username + password as everywhere) ----------
  function login(A, back) {
    if (!A) { var gg = sheet('<h1>Can’t sign in right now</h1><p>Sign-in didn’t load. Check your connection and try again.</p><button id="cmr">Try again</button>'); gg.querySelector('#cmr').onclick = function () { location.reload(); }; return; }
    if (document.getElementById('cmgate') && document.getElementById('cmau')) return;
    var mode = 'in', g = sheet('<h1>Sign in to ' + esc(NAME) + '</h1><p>Use your Herb account. No email, just a username and password.</p><input id="cmau" placeholder="Username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" autocomplete="username"><input id="cmap" type="password" placeholder="Password" autocomplete="current-password"><input id="cmap2" type="password" placeholder="Repeat password" autocomplete="new-password" style="display:none"><div class="e" id="cmae"></div><button id="cmag">Sign in</button><button class="alt" id="cmas">Create an account</button>');
    var $q = function (x) { return g.querySelector(x); };
    $q('#cmas').onclick = function () { mode = mode === 'in' ? 'up' : 'in'; $q('#cmap2').style.display = mode === 'up' ? '' : 'none'; $q('#cmag').textContent = mode === 'up' ? 'Create account' : 'Sign in'; $q('#cmas').textContent = mode === 'up' ? 'I have an account' : 'Create an account'; $q('#cmae').textContent = ''; };
    function go() {
      var btn = $q('#cmag'); if (!btn || btn.disabled) return;
      var u = $q('#cmau').value, p = $q('#cmap').value; if (mode === 'up' && p !== $q('#cmap2').value) { $q('#cmae').textContent = 'Passwords do not match.'; return; }
      btn.disabled = true; $q('#cmae').textContent = '';
      (mode === 'up' ? A.signUp(u, p) : A.signIn(u, p)).catch(function (er) { $q('#cmae').textContent = er.message; btn.disabled = false; });   // success: the page's own sign-in listener takes the wall down
    }
    $q('#cmag').onclick = go; g.onkeydown = function (e) { if (e.key === 'Enter' && !$q('#cmag').disabled) go(); };
    if (back) { var bb = document.createElement('button'); bb.className = 'alt'; bb.style.cssText = 'margin-top:18px;font-size:14px;min-height:44px;padding:11px 14px'; bb.textContent = 'Use a username instead'; bb.onclick = back; g.querySelector('.b').appendChild(bb); }
    if (noId()) { g.querySelector('#cmae').textContent = 'No copy ID found on this copy. If your account already has one you can still sign in. (' + diag() + ')'; }
  }

  // ---------- the App Store: no password, just a username (an account is optional, through a little button at the bottom) ----------
  function loginName(A, done) {   // A = HerbAuth (or null): the optional "I have an account" button; done(token, name) when a username is in
    var g = sheet('<h1>Choose a username</h1><p>No password, no email. Just pick a name.</p><input id="cmnu" placeholder="Username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20"><div class="e" id="cmne"></div><button id="cmng">Continue</button>' + (A ? '<button class="alt" id="cmhl" style="margin-top:22px;font-size:14px;min-height:44px;padding:11px 14px">I have a Herb, CopperChat or Mineplacer account</button>' : ''));
    var $q = function (x) { return g.querySelector(x); };
    function go() {
      var btn = $q('#cmng'); if (!btn || btn.disabled) return;
      var u = $q('#cmnu').value; btn.disabled = true; $q('#cmne').textContent = '';
      api('store/login', { body: { username: u, token: ls('as.stoken') || '' } }).then(function (r) {
        if (r.status === 200 && r.token) { ls('as.stoken', r.token); ls('as.sname', r.name); done(r.token, r.name); }
        else { $q('#cmne').textContent = r.error || (r.status === 0 ? 'Can’t reach the server. Try again.' : 'Couldn’t sign you in.'); btn.disabled = false; }
      }).catch(function () { $q('#cmne').textContent = 'Can’t reach the server. Try again.'; btn.disabled = false; });
    }
    $q('#cmng').onclick = go; g.onkeydown = function (e) { if (e.key === 'Enter' && !$q('#cmng').disabled) go(); };
    if (A) $q('#cmhl').onclick = function () { login(A, function () { loginName(A, done); }); };
    if (noId()) { $q('#cmne').textContent = 'No copy ID found on this copy. If your username already has one you can still continue. (' + diag() + ')'; }
  }

  // ---------- 1. the install page ----------
  function install() {
    if (!window.__installOnly) return;
    if (!document.getElementById('cm-inst-style')) {
      var st = document.createElement('style'); st.id = 'cm-inst-style';
      st.textContent = 'html.cm-checking #io ol,html.cm-checking #io .s,html.cm-checking #io .o:not(#cmid){display:none!important}';
      (document.head || document.documentElement).appendChild(st);
    }
    var putTimer = 0, putDom = null;
    function put(text, bad, onReady) {
      clearInterval(putTimer);
      if (putDom) { document.removeEventListener('DOMContentLoaded', putDom); putDom = null; }
      function apply() {
        var c = document.querySelector('#io .c'); if (!c) return false;
        var p = document.getElementById('cmid'); if (!p) { p = document.createElement('p'); p.id = 'cmid'; p.className = 'o'; c.insertBefore(p, c.querySelector('.cb')); }
        p.style.color = bad ? '#ff6961' : ''; p.innerHTML = text;
        if (onReady) onReady(p);
        return true;
      }
      if (apply()) return;
      putDom = function () { if (apply()) { clearInterval(putTimer); document.removeEventListener('DOMContentLoaded', putDom); putDom = null; } };
      document.addEventListener('DOMContentLoaded', putDom);
      var n = 0; putTimer = setInterval(function () { if (apply() || ++n >= 80) { clearInterval(putTimer); if (putDom) { document.removeEventListener('DOMContentLoaded', putDom); putDom = null; } } }, 100);
    }
    // The key is checked HERE, before anyone is shown how to add it to the Home Screen. A link with no usable key gets no install steps at all.
    function setChecking(on) {
      document.documentElement.classList.toggle('cm-checking', !!on);
      var c = document.querySelector('#io .c');
      if (c) [].forEach.call(c.querySelectorAll('ol,.s,.o:not(#cmid)'), function (x) { x.style.display = on ? 'none' : ''; });
    }
    function netErr(msg) { var err = new Error(msg); err.retryable = true; return err; }
    function isTransient(r) { return !r || r.status === 0 || r.status >= 500; }
    function runCheck() {
      setChecking(true);
      put('Checking this link…', false);
      var start = urlId() ? Promise.resolve(urlId()) : api('migrate').then(function (r) { if (isTransient(r)) throw netErr('Can’t reach the server to check this link. Try again in a minute.'); return r.id || ''; });   // a plain, ID-less link is given a fresh key straight away (from the open link)
      start.then(function (id) {
        if (!id) throw new Error('This link has no copy ID, so it can’t be added. Use the link you were given.');
        return api('info?id=' + id).then(function (r) {
          if (isTransient(r)) throw netErr('Can’t reach the server to check this link. Try again in a minute.');
          if (r.state === 'banned') throw new Error('This link has been banned.');
          if (r.state === 'free') return id;
          if (r.state === 'claimed' || r.state === 'open') return api('fork', { body: { id: id } }).then(function (f) { if (isTransient(f)) throw netErr('Can’t reach the server to check this link. Try again in a minute.'); if (f.status === 429) throw new Error('Too many new copies from this connection. Try again in an hour.'); if (!f.id) throw new Error('That link can’t make new copies.'); return f.id; });
          throw new Error('That link is no longer valid. Ask for a new one.');
        }).then(function (final) {
          if (!final) return;
          if (urlId() !== final) { try { var q2 = new URLSearchParams(location.search); q2.set('c', final); ls(KEY, final); location.replace(location.pathname + '?' + q2 + location.hash); return; } catch (e) {} }   // reload with the key in the address: Add to Home Screen then captures it from the start
          remember(final);
          setChecking(false);
          put('Your copy ID: <b style="font-family:ui-monospace,Menlo,monospace">' + esc(final) + '</b><br>Pick how to install it:' +
            '<div style="margin-top:12px"><button id="cmst" style="width:100%;min-height:44px;padding:13px;border:0;border-radius:12px;background:#0a84ff;color:#fff;font-weight:600;font-size:16px;cursor:pointer">Stable launcher</button>' +
            '<div style="font-size:12px;margin:6px 0 12px;color:#8e8e93">Keeps your sign-in and data when the server address changes.</div>' +
            '<div style="font-size:13px;color:#8e8e93">Or install it <b>directly</b> (less safe: it breaks whenever the server address changes): just follow the steps above.</div></div>', false, function (p) {
            var sb = p.querySelector('#cmst');
            if (sb) sb.onclick = function () { var nn = new URLSearchParams(location.search).get('n'); location.href = LAUNCH_URL + '?c=' + encodeURIComponent(final) + (nn ? '&n=' + encodeURIComponent(nn) : ''); };
          });
        });
      }).catch(function (e) {
        setChecking(true);
        var msg = esc((e && e.message) || 'Something went wrong.');
        var retry = e && e.retryable ? '<button id="cm-inst-retry" type="button" style="display:block;width:100%;min-height:44px;margin-top:12px;padding:11px 16px;border:0;border-radius:12px;background:#0a84ff;color:#fff;font:inherit;font-weight:600;font-size:16px;cursor:pointer">Try Again</button>' : '';
        put(msg + retry, true, function (p) {
          var rb = p.querySelector('#cm-inst-retry');
          if (rb) rb.onclick = runCheck;
        });
      });
    }
    runCheck();
  }

  // ---------- 2. the gate ----------
  function guard(o) {   // o: { token(): Promise<string>, profile(): {handle,name}, changeHandle(h): Promise, signOut() }
    if (stopFn) stopFn();
    inst = o; var busy = false, timer = 0, ticker = 0, lastHandle = '';
    function onVis() { if (!document.hidden) run(); }
    stopFn = function () { clearTimeout(timer); clearInterval(ticker); busy = true; document.removeEventListener('visibilitychange', onVis); clear(); };   // busy stays true so a late answer can't wake it up
    function again(ms) { clearTimeout(timer); timer = setTimeout(run, ms || 60000); }
    function run(extra) {
      if (busy) return; busy = true; clearInterval(ticker);
      o.token().then(function (tok) {
        if (!tok) return null; var p = o.profile() || {};
        return api('check', { token: tok, body: Object.assign({ id: myId(), handle: p.handle || '', name: p.name || '' }, extra || {}) });
      }).then(function (r) {
        busy = false; if (!r) return;
        if (r.status === 429) return again(120000);   // told to slow down: not a failure, just wait
        if (r.status !== 200 || !r.state) {   // can't reach the server, or whatever answered isn't the copies service
          var okAt = +ls(KEY + '.ok') || 0;
          if (okAt && Date.now() - okAt < 48 * 3600e3) { clear(); return again(20000); }   // verified recently: carry on, keep trying
          var gv = sheet('<h1>Can’t verify this copy</h1><p>' + esc(NAME) + ' checks in with its server before it opens. Check your connection and try again.</p><button id="cmr">Try again</button>');
          gv.querySelector('#cmr').onclick = function () { run(); }; return again(15000);
        }
        ls(KEY + '.ok', String(Date.now()));
        if (r.id) remember(r.id);
        (r.notices || []).forEach(function (n) { toast(n.text); });
        var g;
        if (r.state === 'banned') {
          g = sheet('<h1>You’re banned</h1><p>Ask the person who gave you your ' + esc(NAME) + ' link for the unlock code.</p><input id="cmc" inputmode="numeric" maxlength="6" placeholder="6-digit code"><div class="e" id="cme"></div><button id="cmg">Unlock</button><button class="alt" id="cmo">Sign out</button><span class="id">' + esc(r.id) + '</span>');
          function redeem() {
            var btn = g.querySelector('#cmg'); if (!btn || btn.disabled) return;
            btn.disabled = true; g.querySelector('#cme').textContent = '';
            o.token().then(function (t) { return api('redeem', { token: t, body: { code: g.querySelector('#cmc').value } }); }).then(function (x) {
              if (x && x.ok) run(); else { g.querySelector('#cme').textContent = (x && x.error) || 'That didn’t work.'; btn.disabled = false; }
            }).catch(function () { g.querySelector('#cme').textContent = 'Couldn’t check that code. Try again.'; btn.disabled = false; });
          }
          g.querySelector('#cmg').onclick = redeem;
          g.querySelector('#cmc').onkeydown = function (e) { if (e.key === 'Enter') redeem(); };
          g.querySelector('#cmo').onclick = function () { o.signOut(); }; return again(30000);
        }
        if (r.state === 'kicked') { g = sheet('<h1>This link was switched off</h1><p>You weren’t banned. Ask your link giver for a new link to keep using ' + esc(NAME) + '.</p><button class="alt" id="cmo">Sign out</button><span class="id">' + esc(r.id) + '</span>'); g.querySelector('#cmo').onclick = function () { o.signOut(); }; return again(30000); }
        if (r.state === 'paused') { sheet('<h1>' + esc(NAME) + ' is paused</h1><p>It’s being looked after. It will come back by itself.</p><span class="id">' + esc(r.id) + '</span>'); return again(15000); }
        if (r.state === 'wait') {
          var end = Date.now() + (r.secs || 180) * 1000; g = sheet('<h1>Hold on a moment</h1><p>An admin asked you to wait a few minutes before using ' + esc(NAME) + '.</p><div class="big" id="cmt"></div>');
          ticker = setInterval(function () { var s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); var t = g.querySelector('#cmt'); if (t) t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); if (!s) { clearInterval(ticker); run(); } }, 500); return;
        }
        if (r.state === 'unknown') { g = sheet('<h1>' + (myId() ? 'This copy’s ID isn’t valid' : 'This copy has no ID') + '</h1><p>Ask whoever gave you ' + esc(NAME) + ' for a new link.</p><p style="font-size:12px;color:#8e8e93">' + esc(diag()) + '</p><button class="alt" id="cmo">Sign out</button>'); g.querySelector('#cmo').onclick = function () { o.signOut(); }; return again(60000); }
        if (r.forceHandle) {
          var cur = (o.profile() || {}).handle || ''; lastHandle = cur;
          g = sheet('<h1>Pick a new @handle</h1><p>An admin asked you to change your handle. Pick one everybody can see.</p><input id="cmh" maxlength="20" placeholder="new handle" autocapitalize="none" autocorrect="off"><div class="e" id="cme"></div><button id="cmg">Change it</button>');
          function saveHandle() {
            var btn = g.querySelector('#cmg'); if (!btn || btn.disabled) return;
            var h = g.querySelector('#cmh').value.trim().toLowerCase(), e = g.querySelector('#cme');
            if (!/^[a-z0-9_]{3,20}$/.test(h)) { e.textContent = 'Handle: 3-20 letters, numbers or _.'; return; } if (h === lastHandle) { e.textContent = 'That’s the same one.'; return; }
            btn.disabled = true; e.textContent = 'Changing…';
            o.changeHandle(h).then(function () { run({ handle: h, handleChanged: true }); }, function (er) { e.textContent = (er && er.message) || 'Couldn’t change it right now.'; btn.disabled = false; });
          }
          g.querySelector('#cmg').onclick = saveHandle;
          g.querySelector('#cmh').onkeydown = function (e) { if (e.key === 'Enter') saveHandle(); };
          return again(60000);
        }
        clear(); again(60000);
      }).catch(function () { busy = false; again(60000); });
    }
    document.addEventListener('visibilitychange', onVis);
    run();
  }
  function stop() { if (stopFn) stopFn(); stopFn = null; inst = null; }

  window.HerbCopies = { login: login, loginName: loginName, noId: noId, diag: diag, id: myId, remember: remember, install: install, migrate: migrate, guard: guard, stop: stop, standalone: standalone, framed: framed, api: api };
  // No ID in the link = no sign-in (the sign-in screens check noId()). There is no "get a new copy" nag any more: have an ID and you can sign in, don't and you can't.
  // A reserved server (named as `primary` in tunnels.json; none right now) stays in Herb's server list but does not serve Messages or the App Store as apps:
  // opened straight from it (installed or in a tab), they send people to the stable launcher, which uses the other servers. Windows inside Herb are unaffected.
  if (!LAUNCHED && !framed() && /\.trycloudflare\.com$/.test(location.hostname) && PATHRE.test(location.pathname)) {
    fetch(location.origin + '/tunnels.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.primary !== location.origin) return; moved = true;
      var g = sheet('<h1>Use the stable launcher</h1><p>This server isn’t used for ' + esc(NAME) + '. Open it from the stable launcher instead: it keeps you signed in and picks a working server for you.</p><button id="cmL">Open the stable launcher</button>', true);
      g.querySelector('#cmL').onclick = function () { var id = myId(); location.href = LAUNCH_URL + (id ? '?c=' + encodeURIComponent(id) : ''); };
    }).catch(function () {});
  }
  install();
})();
