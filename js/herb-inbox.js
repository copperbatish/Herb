// Herb's mailbox: an admin can send a signed-in person a banner, or kick them out to their panic URL. This checks for such messages while Herb is open.
// Messages wait on the VM (server/copies.mjs, /api/copies/herb/*). Only people who are signed in get any, and only for 15 minutes after they were sent.
// Nothing here can run code: a banner is plain text, a kick just goes where the person's own panic key goes.
(function () {
  if (!window.HerbAuth || !HerbAuth.available()) return;
  var VMHOST = /(\.trycloudflare\.com|\.nip\.io|\.duckdns\.org|\.twilightparadox\.com)$/i, base = null, timer = 0, since = null, on = false, K = 'herb.inbox.';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function where() {
    if (base) return Promise.resolve(base);
    var o = ls('cc_relay'); if (/^http:\/\/localhost:\d+$/.test(o || '')) return Promise.resolve((base = o));   // testing only: a server on this computer
    if (VMHOST.test(location.hostname)) return Promise.resolve((base = location.origin));
    return fetch('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnel/url.json', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (u) { return /^https:\/\/[a-z0-9.-]+$/i.test(u || '') ? (base = u) : null; }).catch(function () { return null; });
  }
  // a plain banner across the top, until it's dismissed
  function banner(text, from) {
    var d = document.createElement('div');
    d.setAttribute('role', 'alert'); d.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top,0px));z-index:2147483000;display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:14px;background:#0a84ff;color:#fff;font:600 15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45);max-width:560px;margin:0 auto';
    var t = document.createElement('div'); t.style.flex = '1'; t.textContent = text;
    var f = document.createElement('div'); f.style.cssText = 'font-weight:500;font-size:12px;opacity:.8;margin-top:4px'; f.textContent = 'Message from ' + (from || 'an admin'); t.appendChild(f);
    var x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Dismiss'); x.style.cssText = 'border:0;background:rgba(255,255,255,.2);color:#fff;border-radius:50%;width:28px;height:28px;font-size:14px;cursor:pointer;flex:none';
    x.onclick = function () { d.remove(); }; d.appendChild(t); d.appendChild(x); document.body.appendChild(d);
  }
  function kick() { var S = window.HerbSettings; location.replace((S && S.get('panicUrl')) || 'https://classroom.google.com'); }   // where the person's own panic key goes
  function poll() {
    if (!on || document.hidden) return schedule();
    Promise.all([where(), HerbAuth.token()]).then(function (a) {
      if (!a[0] || !a[1]) return;
      return fetch(a[0] + '/api/copies/herb/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a[1] }, body: JSON.stringify({ since: since }), cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          if (!j || typeof j.last !== 'number') return;
          since = j.last; ls(K + (HerbAuth.state().user || {}).uid, String(since));
          (j.msgs || []).forEach(function (m) { if (m.kind === 'banner') banner(m.text, m.from); else if (m.kind === 'kick') kick(); });
        });
    }).catch(function () {}).then(schedule);
  }
  function schedule() { clearTimeout(timer); if (on) timer = setTimeout(poll, 12000); }
  HerbAuth.onChange(function (st) {
    var was = on; on = !!st.user; clearTimeout(timer);
    if (on && !was) { var v = ls(K + st.user.uid); since = v !== null && v !== '' ? +v : null; poll(); }   // remembered where it left off: a banner sent while the tab was closed still arrives (if under 15 minutes old)
  });
  document.addEventListener('visibilitychange', function () { if (on && !document.hidden) { clearTimeout(timer); poll(); } });
})();
