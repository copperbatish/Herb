#!/usr/bin/env node
// Lists the custom desktop icons in icons/desktop/<app id>/ into icons/desktop/icons.json, which Herb reads (js/icons.js).
// Runs by itself on GitHub (.github/workflows/icons.yml) whenever an icon is added, so nobody has to remember it. Lazy by design.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DIR = path.join(__dirname, '..', 'icons', 'desktop'), OUT = path.join(DIR, 'icons.json');
const PICK = ['icon-raw.png', 'icon-raw.svg', 'icon-raw.webp', 'icon.png', 'icon.svg', 'icon.webp', 'icon.jpg'];   // raw first: it wins
const icons = {}, h = crypto.createHash('sha1');
for (const id of fs.readdirSync(DIR).sort()) {
  const d = path.join(DIR, id); if (!/^[\w-]+$/.test(id) || !fs.statSync(d).isDirectory()) continue;
  const have = fs.readdirSync(d).map((f) => f.toLowerCase()); const f = PICK.find((p) => have.includes(p)); if (!f) continue;
  const real = fs.readdirSync(d).find((x) => x.toLowerCase() === f);
  icons[id] = real; h.update(id + fs.readFileSync(path.join(d, real)));
}
const out = JSON.stringify({ v: Object.keys(icons).length ? h.digest('hex').slice(0, 10) : '0', icons }, null, 1) + '\n';
const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
if (old !== out) { fs.writeFileSync(OUT, out); console.log('icons.json updated:', Object.keys(icons).join(', ') || '(none yet)'); } else console.log('icons.json already up to date');
