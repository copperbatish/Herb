// A/B test of Herb's new look (css/ui-v2.css) in the Standard proxy and Desktop interfaces.
// Each device is put in group A (current look) or B (new look) once, at random. After a couple of visits, group B is asked
// "Is the new look good?". Answers go to herb/uivotes (admins see them in Admin > Site).
// Admins can give everyone the new look by releasing "new-ui". ?newui=1 / ?newui=0 forces a group (for testing).
//   HerbUIAB.group()  set('a'|'b')  ask()
(function () {
  var UI = ''; ['desktop', 'standard', 'ipad'].forEach(function (u) { if (document.body.classList.contains('ui-' + u)) UI = u; });
  var K = 'herb.ab.ui', DB = 'https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/uivotes/';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function devId() { var d = ls('herb.ab.id'); if (!d) { d = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); ls('herb.ab.id', d); } return d; }

  var q = new URLSearchParams(location.search).get('newui');
  if (q === '1' || q === '0') { ls(K, q === '1' ? 'b' : 'a'); ls(K + '.chosen', '1'); }
  var g = ls(K); if (g !== 'a' && g !== 'b') { g = Math.random() < 0.5 ? 'b' : 'a'; ls(K, g); }
  var released = false;
  function apply() { document.body.classList.toggle('ui-v2', (g === 'b' || released) && (UI === 'desktop' || UI === 'standard')); }
  apply();
  if (window.HerbSite) HerbSite.onChange(function () { var r = HerbSite.released('new-ui'); if (r !== released) { released = r; apply(); } });

  // answers wait on this device until they're sent
  function send() {
    var box = []; try { box = JSON.parse(ls('herb.ab.outbox') || '[]'); } catch (e) {}
    if (!box.length) return;
    var v = box[0];
    fetch(DB + devId() + '.json', { method: 'PUT', body: JSON.stringify(v), headers: { 'content-type': 'application/json' } })
      .then(function (r) { if (r.ok) { box.shift(); ls('herb.ab.outbox', JSON.stringify(box)); } }).catch(function () {});
  }
  function record(vote, note, switched) {
    var v = { g: g, mode: UI, vote: vote, t: Date.now() }; if (note) v.note = String(note).slice(0, 300); if (switched) v.switched = true;
    ls('herb.ab.outbox', JSON.stringify([v])); ls('herb.ab.answered', String(Date.now())); send();
  }
  setTimeout(send, 4000);

  function set(to) { g = to === 'b' ? 'b' : 'a'; ls(K, g); ls(K + '.chosen', '1'); apply(); }

  // ---- the question ----
  var card = null;
  function close() { if (card) card.remove(); card = null; }
  function ask(force) {
    if (!force && (g !== 'b' || released || ls('herb.ab.answered') || (UI !== 'desktop' && UI !== 'standard'))) return;
    if (!force && Date.now() - (+ls('herb.ab.later') || 0) < 3 * 864e5) return;
    close();
    card = document.createElement('div'); card.id = 'herb-ab';
    card.innerHTML = '<button class="x" aria-label="Close">✕</button><b>Herb is trying a new look</b><p>You’re one of the first to see it. Is it good?</p>' +
      '<div class="v"><button class="y" data-v="up">👍 It’s good</button><button data-v="down">👎 Not really</button></div>';
    document.body.appendChild(card);
    card.querySelector('.x').onclick = function () { ls('herb.ab.later', String(Date.now())); close(); };
    card.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { step2(b.dataset.v); }; });
  }
  function step2(vote) {
    card.innerHTML = '<button class="x" aria-label="Close">✕</button><b>' + (vote === 'up' ? 'Glad you like it!' : 'Thanks for telling us') + '</b>' +
      '<p>' + (vote === 'up' ? 'Anything that would make it even better?' : 'What don’t you like about it?') + ' (optional)</p>' +
      '<textarea maxlength="300" placeholder="Type here…"></textarea><div class="r">' + (vote === 'down' ? '<button class="l" data-s="1">Switch back to the old look</button>' : '<span></span>') + '<button class="y">Send</button></div>';
    var ta = card.querySelector('textarea');
    card.querySelector('.x').onclick = function () { record(vote, ''); close(); };
    card.querySelector('.r .y').onclick = function () { record(vote, ta.value.trim()); done('Thanks! You can switch looks any time in Settings › Interface.'); };
    var sb = card.querySelector('[data-s]'); if (sb) sb.onclick = function () { record(vote, ta.value.trim(), true); set('a'); done('Switched back. You can try the new look again in Settings › Interface.'); };
    setTimeout(function () { try { ta.focus(); } catch (e) {} }, 50);
  }
  function done(t) { card.innerHTML = '<b>Thank you</b><p>' + t + '</p>'; setTimeout(close, 3500); }

  // ask on the second visit or later, after a couple of minutes with the new look
  var visits = (+ls('herb.ab.visits') || 0) + 1; ls('herb.ab.visits', String(visits));
  if (visits >= 2) setTimeout(ask, 120000);

  window.HerbUIAB = { group: function () { return released ? 'b' : g; }, set: set, ask: function () { ask(true); }, released: function () { return released; } };
})();
