/* First-run welcome tour. Shows once, then remembers. Reset: localStorage.removeItem('herb.welcomed') */
(function () {
  var KEY = 'herb.welcomed';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { /* private mode: show it, it's only polite */ }

  var I = function (d) {
    return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  };
  var steps = [
    { label: 'Welcome', title: 'Welcome to Herb',
      text: 'A whole desktop that lives in your browser: a browser, chat, an app store and games. Take 30 seconds to get comfortable.',
      icon: I('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>') },
    { label: 'Sprout', title: 'Sprout, your browser',
      text: 'Sprout opens websites right inside Herb, tabs and all. Open it from the Dock or the Start menu and type a search or an address.',
      icon: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>') },
    { label: 'Messages', title: 'Messages and App Store',
      text: 'Messages is chat with your friends, with the same account as CopperChat. App Store has apps and games you can put on your Home Screen.',
      icon: I('<path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>') },
    { label: 'Games', title: 'Games and more',
      text: 'Play Minecraft with touch controls, Among Us with friends, and a big pile of other games. Video Cloak can send a video to your TV.',
      icon: I('<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18" cy="13.5" r=".6"/>') },
    { label: 'Yours', title: 'Make it yours',
      text: 'Open Settings to change the wallpaper, theme and tab cloak. You can always find this tour again by clearing your site data. Have fun.',
      icon: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>') }
  ];

  var css = '\
#hw{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(3,8,6,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);font-family:var(--font,-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif);animation:hw-fade .25s ease both}\
#hw *{box-sizing:border-box}\
#hw .card{width:min(520px,100%);padding:22px 24px 24px;border-radius:28px;color:#f2fff8;background:#060d0a;border:1px solid rgba(52,211,153,.16);box-shadow:0 30px 80px rgba(0,0,0,.6);animation:hw-pop .35s cubic-bezier(.2,.9,.3,1.1) both}\
#hw .top{display:flex;align-items:center;gap:10px}\
#hw .pills{flex:1;display:flex;align-items:center;justify-content:space-between;gap:4px;padding:6px;border-radius:999px;background:#0e1b15;min-width:0}\
#hw .pill{display:flex;align-items:center;gap:10px;height:40px;min-width:40px;justify-content:center;padding:0;border:0;border-radius:999px;background:none;color:#9fb8ac;font:600 14px/1 var(--font,system-ui,-apple-system,sans-serif);cursor:pointer;transition:background .25s,color .25s,padding .25s}\
#hw .pill i{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;border:1.5px solid rgba(159,184,172,.45);font:700 13px/1 var(--font,system-ui,-apple-system,sans-serif);font-style:normal}\
#hw .pill span{display:none;white-space:nowrap}\
#hw .pill.on{background:#c9fbe0;color:#04110b;padding:0 18px 0 8px}\
#hw .pill.on i{background:rgba(4,17,11,.16);border-color:transparent}\
#hw .pill.on span{display:inline;font-size:15px;font-weight:700}\
#hw .skip{border:0;background:none;color:#9fb8ac;font:500 15px/1 var(--font,system-ui,-apple-system,sans-serif);padding:12px 6px;cursor:pointer;border-radius:10px}\
#hw .skip:hover{color:#f2fff8}\
#hw .ico{display:grid;place-items:center;width:56px;height:56px;margin:28px 0 18px;border-radius:50%;background:#0f2a1f;color:#7ef0c0}\
#hw h2{margin:0 0 10px;font:700 26px/1.15 var(--font,system-ui,-apple-system,sans-serif);letter-spacing:-.01em}\
#hw p{margin:0;min-height:78px;font:400 17px/1.5 var(--font,system-ui,-apple-system,sans-serif);color:#cfe5da}\
#hw .body{animation:hw-slide .3s ease both}\
#hw .foot{display:flex;justify-content:space-between;align-items:center;margin-top:18px}\
#hw .back{border:0;background:none;color:#9fb8ac;font:600 16px/1 var(--font,system-ui,-apple-system,sans-serif);padding:14px 8px;cursor:pointer;border-radius:12px;visibility:hidden}\
#hw .back.show{visibility:visible}\
#hw .next{display:flex;align-items:center;gap:10px;height:54px;padding:0 26px;border:0;border-radius:999px;background:#c9fbe0;color:#04110b;font:700 17px/1 var(--font,system-ui,-apple-system,sans-serif);cursor:pointer;transition:transform .15s}\
#hw .next:active{transform:scale(.96)}\
#hw button:focus-visible{outline:2px solid #34d399;outline-offset:2px}\
@media(max-width:480px){#hw .card{padding:16px 16px 20px;border-radius:24px}#hw .pill.on{padding:0 14px 0 6px}#hw h2{font-size:23px}#hw p{font-size:16px}}\
@keyframes hw-fade{from{opacity:0}}\
@keyframes hw-pop{from{opacity:0;transform:translateY(14px) scale(.97)}}\
@keyframes hw-slide{from{opacity:0;transform:translateX(10px)}}\
@media(prefers-reduced-motion:reduce){#hw,#hw .card,#hw .body{animation:none}#hw .pill,#hw .next{transition:none}}';

  var n = 0, root, card;
  var arrow = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function done() {
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* fine, we'll nag next time */ }
    document.removeEventListener('keydown', onKey);
    root.remove();
  }
  function go(i) { n = Math.max(0, Math.min(steps.length - 1, i)); draw(); }
  function draw() {
    var s = steps[n], last = n === steps.length - 1;
    card.innerHTML =
      '<div class="top"><div class="pills">' +
      steps.map(function (t, i) {
        return '<button class="pill' + (i === n ? ' on' : '') + '" data-i="' + i + '" aria-label="Step ' + (i + 1) + ': ' + t.label + '"' + (i === n ? ' aria-current="step"' : '') + '><i>' + (i + 1) + '</i><span>' + t.label + '</span></button>';
      }).join('') +
      '</div><button class="skip">Skip</button></div>' +
      '<div class="body" id="hw-body"><div class="ico">' + s.icon + '</div><h2 id="hw-t">' + s.title + '</h2><p>' + s.text + '</p></div>' +
      '<div class="foot"><button class="back' + (n ? ' show' : '') + '">Back</button><button class="next">' + (last ? 'Get started' : 'Next') + ' ' + arrow + '</button></div>';
    card.querySelector('.next').focus({ preventScroll: true });
  }
  function onKey(e) {
    if (e.key === 'Escape') done();
    else if (e.key === 'ArrowRight') go(n + 1);
    else if (e.key === 'ArrowLeft') go(n - 1);
  }

  function open() {
    var st = document.createElement('style');
    st.textContent = css;
    root = document.createElement('div');
    root.id = 'hw';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'hw-t');
    card = document.createElement('div');
    card.className = 'card';
    root.appendChild(st);
    root.appendChild(card);
    card.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('skip')) done();
      else if (b.classList.contains('back')) go(n - 1);
      else if (b.classList.contains('next')) { if (n === steps.length - 1) done(); else go(n + 1); }
      else if (b.dataset.i) go(+b.dataset.i);
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(root);
    draw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open);
  else open();
})();
