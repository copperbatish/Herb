// Touch controls for Minecraft (Eaglercraft 1.5 / 1.8 / 1.12), which only understands a keyboard and a mouse.
// An iPad has neither, so this lays controls over the game and turns every touch into the key or mouse event the game is waiting for:
//   left thumb  = joystick (W A S D, and Ctrl to sprint when pushed all the way forward)
//   right side  = drag anywhere to look around
//   buttons     = jump, break/attack (hold), place/use, sneak, inventory, drop, chat, pause, and the 9 hotbar slots
// iPads can't "lock" the pointer (the game asks for it when you click), so a stand-in for pointer lock is provided inside the game window too.
// Used by apps/app.html, which runs the game in a same-address frame (that's what lets us send it events).
(function () {
  window.McTouch = { start: start };
  function start(frame) {
    if (document.getElementById('mct')) return;
    var coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch (e) {}
    if (!coarse && !/[?&]touch=1/.test(location.search)) return;   // a real keyboard and mouse? nothing to add (add ?touch=1 to see the controls anyway)

    var gw = null, canvasEl = null, lookId = null, stickId = null, held = {}, sens = 1.6;
    function game() { try { gw = frame.contentWindow; if (gw && gw.document && gw.document.body) canvasEl = gw.document.querySelector('canvas') || gw.document.body; } catch (e) { gw = null; } return gw; }

    // ---- stand-in for pointer lock (iPadOS has none): the game sees a "locked" canvas and accepts mouse movement ----
    function polyfill() {
      var w = game(); if (!w || w.__mctPolyfill) return; w.__mctPolyfill = true;
      try {
        if (!w.Element.prototype.requestPointerLock) {
          var lockEl = null, d = w.document;
          w.Element.prototype.requestPointerLock = function () { lockEl = this; d.dispatchEvent(new w.Event('pointerlockchange')); };
          d.exitPointerLock = function () { lockEl = null; d.dispatchEvent(new w.Event('pointerlockchange')); };
          Object.defineProperty(d, 'pointerLockElement', { get: function () { return lockEl; }, configurable: true });
          Object.defineProperty(d, 'mozPointerLockElement', { get: function () { return lockEl; }, configurable: true });
        }
      } catch (e) {}
    }
    frame.addEventListener('load', function () { setTimeout(polyfill, 50); setTimeout(polyfill, 800); });

    // ---- sending events into the game ----
    var KEYS = { w: ['KeyW', 87], a: ['KeyA', 65], s: ['KeyS', 83], d: ['KeyD', 68], space: ['Space', 32], shift: ['ShiftLeft', 16], ctrl: ['ControlLeft', 17], e: ['KeyE', 69], q: ['KeyQ', 81], t: ['KeyT', 84], esc: ['Escape', 27], f5: ['F5', 116] };
    for (var i = 1; i <= 9; i++) KEYS['n' + i] = ['Digit' + i, 48 + i];
    function key(name, down) {
      var w = game(); if (!w || !KEYS[name]) return; var k = KEYS[name], el = canvasEl || w.document;
      var ev = new w.KeyboardEvent(down ? 'keydown' : 'keyup', { key: name.length === 1 ? name : (name === 'space' ? ' ' : name === 'esc' ? 'Escape' : name === 'shift' ? 'Shift' : name === 'ctrl' ? 'Control' : name), code: k[0], bubbles: true, cancelable: true, view: w });
      try { Object.defineProperty(ev, 'keyCode', { get: function () { return k[1]; } }); Object.defineProperty(ev, 'which', { get: function () { return k[1]; } }); } catch (e) {}
      el.dispatchEvent(ev);
    }
    function hold(name, on) { if (on === !!held[name]) return; held[name] = on; key(name, on); }
    // at = {x, y} in this page's coordinates (the game frame fills the page); without it, the middle of the screen (where a locked mouse "is")
    function mouse(type, button, mx, my, at) {
      var w = game(); if (!w) return; var el = canvasEl || w.document, fr = frame.getBoundingClientRect();
      var cx = at ? at.x - fr.left : fr.width / 2, cy = at ? at.y - fr.top : fr.height / 2;
      var ev = new w.MouseEvent(type, { bubbles: true, cancelable: true, view: w, button: button, buttons: type === 'mouseup' || type === 'mousemove' && !at ? 0 : (1 << button), clientX: cx, clientY: cy, movementX: mx || 0, movementY: my || 0 });
      try { if (!ev.movementX && mx) { Object.defineProperty(ev, 'movementX', { get: function () { return mx; } }); Object.defineProperty(ev, 'movementY', { get: function () { return my; } }); } } catch (e) {}
      el.dispatchEvent(ev);
    }
    function click(button, at) { mouse('mousedown', button, 0, 0, at); setTimeout(function () { mouse('mouseup', button, 0, 0, at); }, 60); }
    function locked() { var w = game(); try { return !!(w && w.document.pointerLockElement); } catch (e) { return false; } }
    function wheel(dir) { var w = game(); if (!w) return; (canvasEl || w.document).dispatchEvent(new w.WheelEvent('wheel', { deltaY: dir * 100, bubbles: true, cancelable: true, view: w })); }
    function tap(name) { key(name, true); setTimeout(function () { key(name, false); }, 70); }

    // ---- the controls ----
    var css = document.createElement('style');
    css.textContent = '#mct{position:fixed;inset:0;z-index:50;pointer-events:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none;font-family:-apple-system,system-ui,sans-serif}' +
      '#mct *{-webkit-tap-highlight-color:transparent;touch-action:none}#mct .zone{position:absolute;pointer-events:auto}' +
      '#mct .look{left:0;top:0;width:100%;height:100%}#mct .stickz{left:0;bottom:0;width:260px;height:270px}' +
      '#mct .stick{position:absolute;left:calc(26px + env(safe-area-inset-left));bottom:calc(30px + env(safe-area-inset-bottom));width:150px;height:150px;border-radius:50%;background:rgba(0,0,0,.22);border:3px solid rgba(255,255,255,.75);box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none}' +
      '#mct .knob{position:absolute;left:50px;top:50px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 2px 8px rgba(0,0,0,.5)}' +
      '#mct .b{position:absolute;pointer-events:auto;width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.38);border:2px solid rgba(255,255,255,.5);color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.1}' +
      '#mct .b.on{background:rgba(52,211,153,.6)}#mct .b.big{width:80px;height:80px;font-size:14px}' +
      '#mct .hot{position:absolute;left:50%;transform:translateX(-50%);top:calc(8px + env(safe-area-inset-top));display:flex;gap:4px;pointer-events:auto}' +
      '#mct .hot button{width:38px;height:38px;border-radius:8px;border:2px solid rgba(255,255,255,.45);background:rgba(0,0,0,.4);color:#fff;font-weight:700;font-size:14px}' +
      '#mct .top{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(8px + env(safe-area-inset-top));display:flex;gap:8px;pointer-events:auto}' +
      '#mct .top button,#mct .tog{width:42px;height:42px;border-radius:12px;border:2px solid rgba(255,255,255,.45);background:rgba(0,0,0,.4);color:#fff;font-size:16px}' +
      '#mct .tog{position:absolute;left:calc(10px + env(safe-area-inset-left));top:calc(8px + env(safe-area-inset-top));pointer-events:auto}' +
      '#mct.off>*:not(.tog){display:none}' +
      // in a menu (the game hasn't locked the mouse) the gameplay buttons would sit on top of the menu's own buttons, so they step aside
      '#mct.menu .stick,#mct.menu .stickz,#mct.menu .hot,#mct.menu .b:not(.keep){display:none}' +
      '#mct .msg{position:absolute;left:50%;top:70px;transform:translateX(-50%);padding:8px 14px;border-radius:10px;background:rgba(0,0,0,.7);color:#fff;font-size:14px;pointer-events:none}';
    document.head.appendChild(css);
    var root = document.createElement('div'); root.id = 'mct';
    root.innerHTML = '<div class="zone look"></div><div class="zone stickz"></div><div class="stick"><div class="knob"></div></div>' +
      '<button class="tog" title="Hide or show controls">🎮</button>' +
      '<div class="hot">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button data-hot="' + n + '">' + n + '</button>'; }).join('') + '</div>' +
      '<div class="top"><button data-tap="t" title="Chat">💬</button><button data-tap="esc" title="Pause">⏸</button><button data-tap="f5" title="Camera">👁</button></div>' +
      '<div class="b big" style="right:calc(28px + env(safe-area-inset-right));bottom:calc(36px + env(safe-area-inset-bottom))" data-hold="space">Jump</div>' +
      '<div class="b big" style="right:calc(122px + env(safe-area-inset-right));bottom:calc(36px + env(safe-area-inset-bottom))" data-mouse="0">Hit /<br>Break</div>' +
      '<div class="b" style="right:calc(40px + env(safe-area-inset-right));bottom:calc(132px + env(safe-area-inset-bottom))" data-mouse="2">Place /<br>Use</div>' +
      '<div class="b" style="right:calc(122px + env(safe-area-inset-right));bottom:calc(132px + env(safe-area-inset-bottom))" data-toggle="shift">Sneak</div>' +
      '<div class="b keep" style="right:calc(204px + env(safe-area-inset-right));bottom:calc(132px + env(safe-area-inset-bottom))" data-tap="e">Inv.</div>' +
      '<div class="b" style="right:calc(204px + env(safe-area-inset-right));bottom:calc(36px + env(safe-area-inset-bottom))" data-tap="q">Drop</div>';
    document.body.appendChild(root);
    // 🎮 cycles: Auto (gameplay buttons only while you're in the world) -> Always -> Hidden
    var mode = 'auto'; function say(t) { var m = document.createElement('div'); m.className = 'msg'; m.textContent = t; root.appendChild(m); setTimeout(function () { m.remove(); }, 1600); }
    function paintMode() { root.classList.toggle('off', mode === 'off'); root.classList.toggle('menu', mode === 'auto' && !locked()); }
    root.querySelector('.tog').onclick = function () { mode = mode === 'auto' ? 'all' : mode === 'all' ? 'off' : 'auto'; say(mode === 'auto' ? 'Controls: automatic' : mode === 'all' ? 'Controls: always shown' : 'Controls: hidden'); paintMode(); };
    setInterval(paintMode, 250); paintMode();

    // joystick
    var stickEl = root.querySelector('.stick'), knob = root.querySelector('.knob'), sz = root.querySelector('.stickz'), R = 55;
    function stick(t) {
      var r = stickEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = t.clientX - cx, dy = t.clientY - cy, m = Math.hypot(dx, dy);
      if (m > R) { dx = dx / m * R; dy = dy / m * R; } knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      var nx = dx / R, ny = dy / R; hold('w', ny < -0.3); hold('s', ny > 0.3); hold('a', nx < -0.3); hold('d', nx > 0.3); hold('ctrl', ny < -0.9);
    }
    function stickEnd() { knob.style.transform = ''; ['w', 'a', 's', 'd', 'ctrl'].forEach(function (k) { hold(k, false); }); stickId = null; }
    sz.addEventListener('touchstart', function (e) { e.preventDefault(); var t = e.changedTouches[0]; if (stickId === null) { stickId = t.identifier; stick(t); } }, { passive: false });
    sz.addEventListener('touchmove', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === stickId) stick(e.changedTouches[i]); }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (n) { sz.addEventListener(n, function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === stickId) stickEnd(); }); });

    // look around: a drag on the right side is mouse movement; a quick tap is a click (so menus and "click to start" work)
    // In a menu or the inventory the game wants a normal mouse, so your finger acts as one (tap = click, drag = drag). Once you're in the world and the game has
    // "locked" the mouse, a drag turns the camera instead. (Tapping the world once lets the game lock it.)
    var look = root.querySelector('.look'), lx = 0, ly = 0, lt = 0, moved = 0, asMouse = false;
    look.addEventListener('touchstart', function (e) { e.preventDefault(); var t = e.changedTouches[0]; if (lookId !== null) return; lookId = t.identifier; lx = t.clientX; ly = t.clientY; lt = Date.now(); moved = 0; asMouse = !locked();
      if (asMouse) { mouse('mousemove', 0, 0, 0, { x: t.clientX, y: t.clientY }); mouse('mousedown', 0, 0, 0, { x: t.clientX, y: t.clientY }); } }, { passive: false });
    look.addEventListener('touchmove', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; if (t.identifier !== lookId) continue; var dx = t.clientX - lx, dy = t.clientY - ly; lx = t.clientX; ly = t.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (asMouse) mouse('mousemove', 0, dx, dy, { x: t.clientX, y: t.clientY }); else mouse('mousemove', 0, Math.round(dx * sens), Math.round(dy * sens)); } }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (n) { look.addEventListener(n, function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; if (t.identifier !== lookId) continue; lookId = null;
      if (asMouse) mouse('mouseup', 0, 0, 0, { x: t.clientX, y: t.clientY }); } }); });

    // buttons
    function bind(el) {
      var m = el.getAttribute('data-mouse'), h = el.getAttribute('data-hold'), tg = el.getAttribute('data-toggle'), tp = el.getAttribute('data-tap'), ho = el.getAttribute('data-hot');
      function down(e) { e.preventDefault(); e.stopPropagation(); el.classList.add('on');
        if (m !== null) mouse('mousedown', +m); else if (h) hold(h, true); else if (tg) { var on = !held[tg]; hold(tg, on); el.classList.toggle('on', on); return; } else if (tp) tap(tp); else if (ho) { tap('n' + ho); } }
      function up(e) { e.preventDefault(); if (tg) return; el.classList.remove('on'); if (m !== null) mouse('mouseup', +m); else if (h) hold(h, false); }
      el.addEventListener('touchstart', down, { passive: false }); el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false });
      el.addEventListener('mousedown', down); el.addEventListener('mouseup', up);   // so it also works with a mouse (and in tests)
    }
    [].forEach.call(root.querySelectorAll('[data-mouse],[data-hold],[data-toggle],[data-tap],[data-hot]'), bind);
    window.McTouch.send = { locked: locked, key: key, hold: hold, mouse: mouse, click: click, wheel: wheel, tap: tap, polyfill: polyfill };
  }
})();
