// Herb updates: open copies notice a new version, show an "Update" badge in the taskbar, and reload into it after a short countdown
// (your open apps and windows are saved first). The version comes from dist/version.json, written by scripts/build-launcher.js.
// Saved herb.html copies (single file) can't reload into a newer file, so they keep the "Download update" prompt in herb-config.js.
(function () {
  if (window !== window.top || window.HERB_SINGLE_FILE) return;
  var POLL = 120000, WAIT = 60, SNOOZE = 300000;
  var cur = null, next = null, snoozeUntil = 0, timer = 0, left = 0, bar = null, badge = null;
  // where to look: this server, or GitHub when Herb runs from a launcher file (jsDelivr caches for hours; raw GitHub for minutes)
  function src() { return /^https?:$/.test(location.protocol) && !/cdn\.jsdelivr\.net/.test(location.host) ? location.origin + '/dist/version.json' : 'https://raw.githubusercontent.com/copperbatish/Herb/main/dist/version.json'; }
  function check() {
    if (document.hidden) return;
    fetch(src() + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      if (!v || typeof v.version !== 'string') return;
      if (!cur) { cur = v.version; return; }   // the version this tab started with
      if (v.version !== cur && v.version !== next) { next = v.version; found(); }
    }).catch(function () {});
  }
  function reload() {
    try { window.HerbDesktop && HerbDesktop.saveSession && HerbDesktop.saveSession(); } catch (e) {}
    var u = new URL(location.href); u.searchParams.set('v', next || Date.now().toString(36));   // a fresh address, so no cached file is reused
    location.replace(u.toString());
  }
  function paintBadge() {
    var tray = document.getElementById('tbtray');
    if (!badge) {
      badge = document.createElement('button'); badge.className = 'tray'; badge.id = 'trayupdate'; badge.title = 'A new version of Herb is ready';
      badge.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 10px;border-radius:99px;background:rgb(var(--accent-rgb,52,211,153));color:var(--on-accent,#03110a);font-weight:700;font-size:12px;border:0;cursor:pointer;animation:herbUpPulse 2s ease-in-out infinite';
      badge.innerHTML = '<span aria-hidden="true">⬆</span><span>Update</span>';
      badge.onclick = reload;
      var css = document.createElement('style'); css.textContent = '@keyframes herbUpPulse{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.55)}50%{box-shadow:0 0 0 6px rgba(52,211,153,0)}}'; document.head.appendChild(css);
      if (tray) tray.insertBefore(badge, tray.firstChild); else { badge.style.position = 'fixed'; badge.style.top = '10px'; badge.style.right = '10px'; badge.style.zIndex = 2147483000; document.body.appendChild(badge); }
    }
  }
  function paintBar() {
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'herb-update-bar';
      bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:10px;max-width:94vw;padding:10px 10px 10px 16px;border-radius:14px;background:rgba(16,32,26,.95);color:#e8f3ee;border:1px solid rgba(52,211,153,.4);box-shadow:0 10px 30px rgba(0,0,0,.45);font:14px/1.35 -apple-system,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)';
      bar.innerHTML = '<span>⬆</span><span class="t"></span><button data-a="now" style="border:0;border-radius:10px;padding:7px 12px;background:#34d399;color:#04130c;font:inherit;font-weight:700;cursor:pointer">Reload now</button><button data-a="later" style="border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:7px 12px;background:transparent;color:inherit;font:inherit;cursor:pointer">Not now</button>';
      bar.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'now') reload(); else snooze(); };
      document.body.appendChild(bar);
    }
    bar.querySelector('.t').textContent = 'Herb updated. Reloading in ' + left + 's…';
  }
  function snooze() { clearInterval(timer); timer = 0; snoozeUntil = Date.now() + SNOOZE; if (bar) { bar.remove(); bar = null; } setTimeout(countdown, SNOOZE); }
  function countdown() {
    if (timer || Date.now() < snoozeUntil) return;
    left = WAIT; paintBar();
    timer = setInterval(function () { if (document.hidden) return; left--; if (left <= 0) { clearInterval(timer); timer = 0; reload(); } else paintBar(); }, 1000);
  }
  function found() { paintBadge(); countdown(); try { window.HerbApp && HerbApp.badge(1); } catch (e) {} }
  // drop the ?v= marker after an update reload
  if (/[?&]v=/.test(location.search)) { try { var u = new URL(location.href); u.searchParams.delete('v'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {} }
  window.HerbUpdate = { check: check, reload: reload, state: function () { return { cur: cur, next: next }; } };
  setTimeout(check, 4000); setInterval(check, POLL);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
