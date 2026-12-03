// Scramjet service worker for Herb (scope /sj/). Separate from the Ultraviolet worker so each engine can fail on its own.
// Service workers have no URL.createObjectURL; Scramjet only grabs a reference to it at load time, so give it a stub.
if (!URL.createObjectURL) { URL.createObjectURL = function () { throw new Error('createObjectURL unavailable in service worker'); }; URL.revokeObjectURL = URL.revokeObjectURL || function () {}; }
importScripts('/sj/scramjet/scramjet.js', '/sj/controller/controller.sw.js', '/sj/hls.js');
addEventListener('install', function () { skipWaiting(); });
addEventListener('activate', function (e) { e.waitUntil(clients.claim()); });
// Some sites (chess.com's board pieces, set through CSS variables) end up with an address that is already proxied being proxied again:
// /sj/~/a/b/https://THIS-SERVER/sj/~/a/b/https%3A%2F%2Freal-site/... Scramjet then refuses it as "the real origin". Unwrap it to the inner address.
function herbUnwrap(req) {
  try {
    var u = new URL(req.url), m = /^\/sj\/~\/[^\/]+\/[^\/]+\/(.+)$/.exec(u.pathname); if (!m) return null;
    var rest = m[1], me = self.location.origin, inner = null;
    if (rest.indexOf(me + '/sj/~/') === 0) inner = rest.slice(me.length);
    else { var d = decodeURIComponent(rest); if (d.indexOf(me + '/sj/~/') === 0) inner = d.slice(me.length); }
    return inner ? inner + u.search : null;
  } catch (err) { return null; }
}
addEventListener('fetch', function (e) {
  var unwrapped = herbUnwrap(e.request);
  if (unwrapped) { e.respondWith(Response.redirect(unwrapped, 307)); return; }
  if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e).then(function (res) {
    // rewrite HLS playlists so native playback (Safari/iPad) keeps its segments inside the proxy
    try {
      var u = new URL(e.request.url), p = u.pathname.split('/');            // ['', 'sj', '~', controller, frame, encoded address…]
      if (p.length < 6) return res;
      var base = '/sj/~/' + p[3] + '/' + p[4] + '/', real = decodeURIComponent(p.slice(5).join('/'));
      return self.herbHls(res, real, function (abs) { return base + encodeURIComponent(abs); });
    } catch (err) { return res; }
  }));
});
