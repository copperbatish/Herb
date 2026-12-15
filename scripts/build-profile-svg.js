// profile.svg: the Home Screen icon builder (apps/profile.html) as an SVG, because jsDelivr serves .svg as a real page but .html as plain text.
// With this, the "Add with icon" button works even when every tunnel is having a bad day.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let h = fs.readFileSync(path.join(ROOT, 'apps/profile.html'), 'utf8');
const was = h;
h = h.replace('/[#&]a=([^&]+)/.exec(location.hash)', '/[#&]a=([^&]+)/.exec(parent.location.hash)');   // the app list rides on the SVG's address, not the frame's
if (h === was) throw new Error('profile.html changed shape: location.hash not found');
const safe = JSON.stringify(h).replace(/\]\]>/g, ']]\\u003e').replace(/</g, '\\u003c');
const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><title>Install apps</title>\n<foreignObject x="0" y="0" width="100%" height="100%" id="fo"></foreignObject>\n<script><![CDATA[\n(function(){var H=' + safe +
  ';var N="http://www.w3.org/1999/xhtml",f=document.createElementNS(N,"iframe");f.setAttribute("style","border:0;position:fixed;inset:0;width:100%;height:100%");f.srcdoc=H;document.getElementById("fo").appendChild(f);})();\n]]></script></svg>\n';
fs.writeFileSync(path.join(ROOT, 'profile.svg'), svg);
console.log('wrote profile.svg', Math.round(svg.length / 1024) + ' KB');
