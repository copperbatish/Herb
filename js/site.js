// Site-wide settings that admins change in Admin > Site: a banner shown at the top of Herb, and which unreleased items are released.
// Stored at herb/site in the realtime database (anyone can read it; only the owner and admins can write it).
//   HerbSite.released(id)  -> true once an admin has released that item
//   HerbSite.onChange(fn)  -> fn(data) now and whenever it changes
(function () {
  var data = { banner: null, release: {} }, dtWarn = '', listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(data); } catch (e) {} }); paintBanner(); }
  function paintBanner() {
    if (!document.body || window !== window.top) return;   // only on Herb's own page, not inside app windows
    var b = (data.banner && data.banner.on && data.banner.text) ? data.banner : (dtWarn ? { on: true, text: dtWarn, at: 'dt:' + dtWarn } : null);
    var el = document.getElementById('herb-banner');
    if (!b || !b.on || !b.text) { if (el) el.remove(); return; }
    var seen = null; try { seen = localStorage.getItem('herb.banner.closed'); } catch (e) {}
    if (seen === String(b.at || b.text)) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'herb-banner';
      el.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:min(640px,92vw);display:flex;align-items:center;gap:10px;padding:10px 12px 10px 16px;border-radius:14px;background:rgba(16,32,26,.92);color:#e8f3ee;border:1px solid rgba(52,211,153,.35);box-shadow:0 10px 30px rgba(0,0,0,.4);font:14px/1.35 -apple-system,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)';
      el.innerHTML = '<span class="t" style="flex:1"></span><button style="border:0;background:none;color:#8aa39a;font-size:18px;cursor:pointer;padding:0 4px" title="Dismiss">×</button>';
      el.querySelector('button').onclick = function () { try { localStorage.setItem('herb.banner.closed', String(b.at || b.text)); } catch (e) {} el.remove(); };
      document.body.appendChild(el);
    }
    el.querySelector('.t').textContent = b.text;
  }
  function set(v) { v = v || {}; data = { banner: v.banner || null, release: v.release || {} }; emit(); }
  function pollWarn() {
    fetch('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel/warn.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : ''; })
      .then(function (w) { dtWarn = typeof w === 'string' ? w.trim() : ''; paintBanner(); })
      .catch(function () {});
  }
  function start() {
    var db = window.HerbAuth && HerbAuth.db && HerbAuth.db();
    if (db) {
      db.ref('herb/site').on('value', function (s) { set(s.val()); }, function () { fallback(); });
      db.ref('herb/devtunnel/warn').on('value', function (s) { var w = s.val(); dtWarn = typeof w === 'string' ? w.trim() : ''; paintBanner(); }, function () { pollWarn(); });
      return;
    }
    fallback();
    pollWarn();
  }
  function fallback() { fetch('https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/site.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(set).catch(function () {}); }
  window.HerbSite = {
    released: function (id) { return !!(data.release && data.release[id]); },
    data: function () { return data; },
    onChange: function (f) { listeners.push(f); f(data); },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
