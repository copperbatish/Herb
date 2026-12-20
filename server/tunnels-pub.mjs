// Publishes the current address of EVERY Herb Cloudflare quick tunnel to /var/www/herb/tunnels.json, so the site can find all of them.
// Quick tunnels get a brand new random name every time they restart; this notices, and rewrites the file within a second or two.
// (The first tunnel's address also still goes to the database through pub.mjs: the database rules only have room for one address.)
// Plain Node, no dependencies. Runs as the herb-tunnels-pub service. Reads the tunnels' logs with journalctl; writes one file.
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";

const UNITS = (process.env.TUNNEL_UNITS || "herb-tunnl,herb-devtunnel,herb-tunnel2,herb-tunnel3,herb-tunnel4,herb-tunnel5,herb-tunnel6,herb-tunnel7,herb-tunnel8").split(",").map((s) => s.trim()).filter(Boolean);
const RESERVED = process.env.PRIMARY_UNIT || "";   // a unit Herb keeps in its list but never uses for Messages / the App Store. None right now.
const OUT = process.env.TUNNELS_FILE || "/var/www/herb/tunnels.json";
const MIRRORS_FILE = process.env.MIRRORS_FILE || "/etc/herb/mirrors.txt";   // one https:// mirror per line (Fastly, Deno, custom domain, etc.)
const TUNNL_DB = process.env.TUNNL_DB || "https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl.json";
const DEVTUNNEL_DB = process.env.DEVTUNNEL_DB || "https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel.json";
const TUNNL_KEY_FILE = process.env.TUNNL_KEY_FILE || "/etc/herb/tunnl-key";
const QT = /https:\/\/(?:[a-z0-9-]+\.trycloudflare\.com|[a-z0-9-]+-\d+\.[a-z0-9.-]+\.devtunnels\.ms|[a-z0-9-]+\.tunnl\.gg)(?!-inspect)/i;
const urls = {};   // unit -> its current address
let last = "", lastTunnl = "", lastDev = "";

function readKey() {
  let k = process.env.TUNNL_KEY || "";
  if (!k) { try { k = fs.readFileSync(TUNNL_KEY_FILE, "utf8").trim(); } catch (e) {} }
  return k;
}

function pushTunnl(u) {
  if (!u || u === lastTunnl || !/^https:\/\/[a-z0-9-]+\.tunnl\.gg$/i.test(u)) return;
  const k = readKey(); if (!k) return;
  lastTunnl = u;
  fetch(TUNNL_DB, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: u, k, at: Date.now() }) })
    .then((r) => { if (!r.ok) { lastTunnl = ""; console.error("tunnl rtdb", r.status); } else console.log("published tunnl rtdb", u); })
    .catch((e) => { lastTunnl = ""; console.error("tunnl rtdb err", e.message); });
}

function pushDevTunnel(u) {
  if (!u || u === lastDev || !/^https:\/\/[a-z0-9-]+-8080\.[a-z0-9.-]+\.devtunnels\.ms$/i.test(u)) return;
  const k = readKey(); if (!k) return;
  lastDev = u;
  fetch(DEVTUNNEL_DB, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: u, k, at: Date.now() }) })
    .then((r) => { if (!r.ok) { lastDev = ""; console.error("devtunnel rtdb", r.status); } else console.log("published devtunnel rtdb", u); })
    .catch((e) => { lastDev = ""; console.error("devtunnel rtdb err", e.message); });
}

function readMirrors() {
  try {
    return fs.readFileSync(MIRRORS_FILE, "utf8").split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, "").trim().replace(/\/+$/, ""))
      .filter((u) => /^https:\/\/[a-z0-9.-]+$/i.test(u));
  } catch (e) { return []; }   // no mirrors file yet? Totally fine, carry on.
}

function write() {
  const dyn = UNITS.map((u) => urls[u]).filter(Boolean);
  const seen = new Set(), list = [];
  // Put live rotating tunnl.gg + daily Dev Tunnel first so stale/blocked mirrors never hold up the line.
  const tunnl = urls["herb-tunnl"];
  const devt = urls["herb-devtunnel"];
  if (tunnl) pushTunnl(tunnl);
  if (devt) pushDevTunnel(devt);
  for (const u of [tunnl, devt, ...readMirrors(), ...dyn].filter(Boolean)) { if (!seen.has(u)) { seen.add(u); list.push(u); } }
  const body = JSON.stringify({ urls: list, primary: (RESERVED && urls[RESERVED]) || null, at: Date.now() });   // primary = the original tunnel (Herb's Server 6)
  const sig = JSON.stringify([list, (RESERVED && urls[RESERVED]) || null]); if (sig === last) return; last = sig;
  try { const t = OUT + ".tmp"; fs.writeFileSync(t, body + "\n"); fs.chmodSync(t, 0o644); fs.renameSync(t, OUT); console.log("published", list.join(" ")); }
  catch (e) { console.error("could not write", OUT, e.message); last = ""; }
}
// a tunnel that has been stopped should not stay on the list forever
function prune() {
  for (const u of UNITS) execFile("systemctl", ["is-active", u], (err, out) => { if (String(out).trim() !== "active" && urls[u]) { delete urls[u]; write(); } });
}
const j = spawn("journalctl", ["-f", "-n", "1500", "-o", "json", ...UNITS.flatMap((u) => ["-u", u])]);
let buf = "";
j.stdout.on("data", (d) => {
  buf += d; const lines = buf.split("\n"); buf = lines.pop();
  for (const l of lines) {
    let e; try { e = JSON.parse(l); } catch (x) { continue; }
    const unit = String(e._SYSTEMD_UNIT || "").replace(/\.service$/, ""), m = String(e.MESSAGE || "").match(QT);
    if (m && UNITS.includes(unit) && urls[unit] !== m[0]) urls[unit] = m[0];
  }
  clearTimeout(write.t); write.t = setTimeout(write, 800);   // a burst of old log lines at start-up gets written once
});
setInterval(prune, 300000); setInterval(() => { last = ""; write(); }, 600000);
j.on("exit", () => process.exit(1));
