// Nosy-parker guard: if somebody opens the browser's developer tools (Inspect) on Herb or Messages, the page goes blank and stays frozen until they close it and reload.
// How it knows: a `debugger` statement does nothing at all... unless dev tools are open, when it stops the page dead. So we time it. A stopped page = a nosy parker.
// Be honest about what this is: a speed bump, not a vault. Anything that runs in a browser can be read by a determined person. This just makes the casual copy-paste crowd give up.
// Load it FIRST in <head>. Admins are let through (account-ui.js flips HerbGuard.exempt), and so is localhost, because I have to debug this thing too.
(function () {
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname), forced = false;
  try { forced = local && localStorage.getItem('herb.guardtest') === '1'; } catch (e) {}   // only so the guard itself can be tested on localhost
  if (local && !forced) return;
  var sc = document.currentScript, born = Date.now();
  // data-hold (Herb's main page): wait for sign-in to say whether this is an admin before freezing anyone, but never longer than 8 seconds.
  var G = window.HerbGuard = { exempt: false, tripped: false, hold: !!(sc && sc.hasAttribute('data-hold')), release: function () { G.hold = false; } }, T = 120;

  var MSG = '<div style="margin:0;background:#000;color:#8e8e93;font:16px -apple-system,sans-serif;display:flex;align-items:center;justify-content:center;position:fixed;inset:0;text-align:center;z-index:2147483647">Developer tools are closed here.<br>Close them and reload.</div>';
  function wipe() {   // the page's own scripts may still be adding things, so this runs again and again
    try { var b = document.body; if (!b) return; if (b.getAttribute('data-closed') !== '1') { document.documentElement.innerHTML = '<head><title>Closed</title></head><body data-closed="1" style="margin:0;background:#000">' + MSG + '</body>'; } else if (b.children.length > 1) { b.innerHTML = MSG; } } catch (e) {}
  }
  function freeze() {
    if (G.tripped) return; G.tripped = true;
    wipe(); document.addEventListener('DOMContentLoaded', wipe);
    setInterval(function () { wipe(); debugger; }, 40);   // and keep them busy: every time they resume, they pause again. Rude, but effective.
  }
  function tick() {
    if (G.exempt || G.tripped) return;
    var t = performance.now(); debugger; if (performance.now() - t > T && !(G.hold && Date.now() - born < 8000)) freeze();
  }
  setInterval(tick, 700); tick();
  // the usual keyboard routes into dev tools / view-source (this only stops the lazy ones)
  addEventListener('keydown', function (e) {
    if (G.exempt) return; var k = (e.key || '').toLowerCase();
    if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && 'ijc'.indexOf(k) >= 0) || ((e.ctrlKey || e.metaKey) && k === 'u') || (e.metaKey && e.altKey && 'iju'.indexOf(k) >= 0)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
