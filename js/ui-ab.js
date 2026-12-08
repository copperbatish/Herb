// Herb's new look (css/ui-v2.css). The A/B test is over (Dec 2026): Desktop keeps the new look for everyone,
// Standard proxy went back to its old sidebar. The test's "is it good?" card and the Settings switch are gone
// (Settings hides its switch when window.HerbUIAB doesn't exist). Votes already sent stay in herb/uivotes for Admin.
// Fun fact: this file used to be 67 lines of science. Now it's a glorified class toggle. Retirement suits it.
(function () {
  // Classic desktop = the dock look from the test. The Mac look (css/ui-mac.css) does its own thing.
  var desktop = document.body.classList.contains('ui-desktop') && !document.body.classList.contains('ui-mac');
  document.body.classList.toggle('ui-v2', desktop);
  // tidy up the test's leftovers on this device (the group, visit counter and any unsent answer)
  try { ['herb.ab.ui', 'herb.ab.ui.chosen', 'herb.ab.visits', 'herb.ab.later', 'herb.ab.outbox'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
})();
