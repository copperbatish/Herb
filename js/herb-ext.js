// Herb extensions: open Chrome extensions (.crx / .zip / a folder's files) and read what they'd do.
// Shared by the browser (apps/proxied.html), the App Store (submitting one) and Admin (reviewing one).
// Unzipping uses the browser's own inflater, so no zip library had to be smuggled in.
(function () {
  var TD = new TextDecoder();
  function unzip(buf) {
    var u8 = new Uint8Array(buf), dv0 = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), off = 0;
    if (u8[0] === 0x43 && u8[1] === 0x72 && u8[2] === 0x32 && u8[3] === 0x34) {   // "Cr24": a .crx is a zip with a signature header in front
      var ver = dv0.getUint32(4, true); off = ver === 3 ? 12 + dv0.getUint32(8, true) : 16 + dv0.getUint32(8, true) + dv0.getUint32(12, true);
    }
    var z = u8.subarray(off), dv = new DataView(z.buffer, z.byteOffset, z.byteLength), e = -1;
    for (var i = z.length - 22; i >= Math.max(0, z.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) return Promise.reject(new Error('That file isn’t a .zip or .crx.'));
    var n = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true), jobs = [], files = {};
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      var name = TD.decode(z.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      if (/\/$/.test(name) || /^__MACOSX\//.test(name)) continue;
      var st = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), data = z.subarray(st, st + csize);
      (function (name, method, data) {
        if (method === 0) files[name] = data.slice();
        else if (method === 8) jobs.push(new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().then(function (b) { files[name] = new Uint8Array(b); }));
      })(name, method, data);
    }
    return Promise.all(jobs).then(function () { return files; });
  }
  // the folder holding manifest.json is the extension (people love zipping the folder itself)
  function rootAt(files) {
    var m = Object.keys(files).filter(function (f) { return /(^|\/)manifest\.json$/.test(f); }).sort(function (a, b) { return a.length - b.length; })[0];
    if (!m) throw new Error('No manifest.json inside. Is that a Chrome extension?');
    var pre = m.slice(0, -'manifest.json'.length), out = {};
    Object.keys(files).forEach(function (f) { if (f.indexOf(pre) === 0) out[f.slice(pre.length)] = files[f]; }); return out;
  }
  function txt(files, path) { var f = files[String(path).replace(/^\.?\//, '')]; return f ? TD.decode(f) : ''; }
  function msg(files, man, s) {   // "__MSG_appName__" -> the English text from _locales
    var m = /^__MSG_(\w+)__$/.exec(s || ''); if (!m) return s;
    var loc = man.default_locale || 'en', j = null; try { j = JSON.parse(txt(files, '_locales/' + loc + '/messages.json') || txt(files, '_locales/en/messages.json') || '{}'); } catch (e) {}
    var k = Object.keys(j || {}).filter(function (x) { return x.toLowerCase() === m[1].toLowerCase(); })[0]; return k ? j[k].message : s;
  }
  // files {path: Uint8Array} -> { manifest, name, version, files } (throws a friendly Error)
  function fromFiles(files) {
    files = rootAt(files); var man;
    try { man = JSON.parse(TD.decode(files['manifest.json']).replace(/^﻿/, '')); } catch (e) { throw new Error('Its manifest.json is broken.'); }
    var size = Object.keys(files).reduce(function (a, f) { return a + files[f].length; }, 0); if (size > 30e6) throw new Error('That extension is too big (over 30 MB).');
    return { manifest: man, name: msg(files, man, man.name) || 'Extension', version: man.version || '', desc: msg(files, man, man.description) || '', files: files, size: size };
  }
  function open(buf) { return unzip(buf).then(fromFiles); }
  function sites(man) {
    var m = []; (man.content_scripts || []).forEach(function (c) { (c.matches || []).forEach(function (x) { var h = x === '<all_urls>' ? 'all sites' : (/^[^:]+:\/\/([^/]+)/.exec(x) || [])[1]; if (h) { h = h.replace(/^\*\./, ''); if (m.indexOf(h) < 0) m.push(h); } }); }); return m;
  }
  // What a reviewer (and the scanner) should know before this runs inside people's pages
  function review(ext) {
    var man = ext.manifest, blocked = [], warnings = [], cs = man.content_scripts || [];
    if (!cs.length) blocked.push('It has no content scripts, so it wouldn’t do anything in Herb’s browser.');
    var js = []; cs.forEach(function (c) { (c.js || []).forEach(function (p) { if (js.indexOf(p) < 0) js.push(p); }); });
    var all = js.map(function (p) { return txt(ext.files, p); }).join('\n');
    if (/\b(document\.cookie)\b/.test(all)) warnings.push('Reads cookies (document.cookie).');
    if (/\b(XMLHttpRequest|fetch\s*\(|WebSocket|sendBeacon)\b/.test(all)) warnings.push('Talks to the internet from inside pages.');
    if (/\beval\s*\(|new\s+Function\s*\(/.test(all)) warnings.push('Runs code built from text (eval / new Function).');
    if (/type\s*=\s*["']password["']|\[type=password\]|input\[type="?password/i.test(all)) warnings.push('Looks at password boxes. Be very careful with this one.');
    if (sites(man).indexOf('all sites') >= 0) warnings.push('Runs on every site.');
    if (man.background) warnings.push('Has a background script. That part doesn’t run in Herb.');
    if (ext.size > 1.4e6) blocked.push('It’s over 1.4 MB. Store extensions must be smaller (you can still add it yourself in the browser).');
    return { ok: !blocked.length, blocked: blocked, warnings: warnings, sites: sites(man), scripts: js, code: all };
  }
  function b64(u8) { var s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  window.HerbExt = { unzip: unzip, fromFiles: fromFiles, open: open, txt: txt, sites: sites, review: review, b64: b64, unb64: unb64, MAX_STORE: 1.4e6 };
})();
