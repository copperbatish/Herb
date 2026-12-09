// Herb YouTube rule: no Google account? Videos play in YouTube's no-account player (youtube-nocookie.com), which skips the sign-in nags.
// Settings > Browser > "I have a Google account for YouTube" turns this off. Used by Sprout and the Web Browser.
// The no-account player sulks ("Error 153") unless it's embedded in a real page, so we hand it one: apps/ytembed.html, opened through the proxy.
(function () {
  function id(url) {
    var u; try { u = new URL(url); } catch (e) { return null; }
    var h = u.hostname.replace(/^(www|m|music)\./, ''), v = null;
    if (h === 'youtu.be') v = u.pathname.slice(1).split('/')[0];
    else if (h === 'youtube.com') { if (u.pathname === '/watch') v = u.searchParams.get('v'); else { var m = /^\/(shorts|live|embed|v)\/([\w-]{6,})/.exec(u.pathname); if (m) v = m[2]; } }
    if (!v || !/^[\w-]{6,20}$/.test(v)) return null;
    var t = u.searchParams.get('t') || u.searchParams.get('start'), s = t ? parseInt(String(t).replace(/s$/, ''), 10) || 0 : 0, l = u.searchParams.get('list');
    return { id: v, start: s, list: l && /^[\w-]+$/.test(l) ? l : null };
  }
  function host() { try { var o = localStorage.getItem('herb.ytHost'); if (o) return o; } catch (e) {} return location.protocol === 'https:' ? location.origin : 'https://129-158-194-64.nip.io'; }
  window.HerbYT = {
    id: id,
    allowed: function () { try { return !!HerbSettings.get('ytGoogle'); } catch (e) { return false; } },
    embed: function (y) { return host() + '/apps/ytembed.html?v=' + y.id + (y.start ? '&start=' + y.start : '') + (y.list ? '&list=' + y.list : ''); },
    watch: function (y) { return 'https://www.youtube.com/watch?v=' + y.id + (y.start ? '&t=' + y.start + 's' : ''); },
    isHolder: function (url) { return /\/apps\/ytembed\.html\?/.test(url || ''); },
    // the URL to really open (holder page or the original), or null if this isn't a YouTube video
    route: function (url) { var y = id(url); return y && !this.allowed() ? this.embed(y) : null; },
  };
})();
