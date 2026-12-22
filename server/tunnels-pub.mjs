// Publishes the current address of EVERY Herb tunnel to /var/www/herb/tunnels.json and syncs tunnl.gg + daily Dev Tunnel to Firebase RTDB.
// Plain Node, no dependencies. Runs as the herb-tunnels-pub service. Reads the tunnels' logs with journalctl; writes one file + syncs RTDB.
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";

const UNITS = (process.env.TUNNEL_UNITS || "herb-tunnl,herb-devtunnel,herb-tunnel2,herb-tunnel3,herb-tunnel4,herb-tunnel5,herb-tunnel6,herb-tunnel7,herb-tunnel8").split(",").map((s) => s.trim()).filter(Boolean);
const RESERVED = process.env.PRIMARY_UNIT || "";
const OUT = process.env.TUNNELS_FILE || "/var/www/herb/tunnels.json";
const MIRRORS_FILE = process.env.MIRRORS_FILE || "/etc/herb/mirrors.txt";
const TUNNL_DB = process.env.TUNNL_DB || "https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/tunnl.json";
const DEVTUNNEL_DB = process.env.DEVTUNNEL_DB || "https://copperchat-4cb91-default-rtdb.firebaseio.com/herb/devtunnel.json";
const TUNNL_KEY_FILE = process.env.TUNNL_KEY_FILE || "/etc/herb/tunnl-key";
const QT = /https:\/\/(?:[a-z0-9-]+\.trycloudflare\.com|[a-z0-9-]+-\d+\.[a-z0-9.-]+\.devtunnels\.ms|[a-z0-9-]+\.tunnl\.gg)(?!-inspect)/i;
const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const urls = {};   // unit -> its current address
let last = "";

function readKey() {
  let k = process.env.TUNNL_KEY || "";
  if (!k) { try { k = fs.readFileSync(TUNNL_KEY_FILE, "utf8").trim(); } catch (e) {} }
  return k;
}

// Decode journalctl JSON MESSAGE (which can be a UTF-8 byte array when a tunnel prints ANSI colors) and strip ANSI escapes.
function decodeMsg(raw) {
  const s = Array.isArray(raw) ? Buffer.from(raw).toString("utf8") : String(raw || "");
  return s.replace(ANSI_RE, "");
}

// Reliable Firebase RTDB publisher with timeout, exponential retry on failure, and periodic drift verification.
function makeRtdbPusher(name, dbUrl, urlRe) {
  let synced = "", inflight = "", retryTimer = null, attempt = 0;
  function clearRetry() { if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; } }
  function scheduleRetry(u) {
    clearRetry();
    const delay = Math.min(30000, 5000 * Math.pow(2, attempt++));
    retryTimer = setTimeout(() => { retryTimer = null; push(u, true); }, delay);
  }
  function push(u, force) {
    if (!u || !urlRe.test(u)) return;
    if (!force && (u === synced || u === inflight)) return;
    const k = readKey();
    if (!k) { console.error(name, "rtdb: missing key in", TUNNL_KEY_FILE); return; }
    clearRetry();
    inflight = u;
    fetch(dbUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: u, k, at: Date.now() }),
      signal: AbortSignal.timeout(10000),
    }).then((r) => {
      if (inflight === u) inflight = "";
      if (!r.ok) {
        if (synced === u) synced = "";
        console.error(name, "rtdb HTTP", r.status, "— retrying");
        scheduleRetry(u);
      } else {
        synced = u;
        attempt = 0;
        console.log("published", name, "rtdb", u);
      }
    }).catch((e) => {
      if (inflight === u) inflight = "";
      if (synced === u) synced = "";
      console.error(name, "rtdb err:", e.message, "— retrying");
      scheduleRetry(u);
    });
  }
  // Verify Firebase RTDB actually holds our current URL; re-push immediately if it drifted.
  function verify(current) {
    if (!current || !urlRe.test(current) || inflight) return;
    const readUrl = dbUrl.replace(/\.json(\?.*)?$/, "/url.json$1");
    fetch(readUrl, { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((remote) => {
        if (remote !== current) {
          console.log(name, "rtdb drift detected (remote:", remote, "local:", current, ") — re-syncing");
          synced = "";
          push(current, true);
        }
      })
      .catch(() => {});
  }
  return { push, verify };
}

const tunnlPusher = makeRtdbPusher("tunnl", TUNNL_DB, /^https:\/\/[a-z0-9-]+\.tunnl\.gg$/i);
const devPusher = makeRtdbPusher("devtunnel", DEVTUNNEL_DB, /^https:\/\/[a-z0-9-]+-8080\.[a-z0-9.-]+\.devtunnels\.ms$/i);

function readMirrors() {
  try {
    return fs.readFileSync(MIRRORS_FILE, "utf8").split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, "").trim().replace(/\/+$/, ""))
      .filter((u) => /^https:\/\/[a-z0-9.-]+$/i.test(u));
  } catch (e) { return []; }
}

function write() {
  const dyn = UNITS.map((u) => urls[u]).filter(Boolean);
  const seen = new Set(), list = [];
  // Put live rotating tunnl.gg + daily Dev Tunnel first so stale/blocked mirrors never hold up the line.
  const tunnl = urls["herb-tunnl"];
  const devt = urls["herb-devtunnel"];
  if (tunnl) tunnlPusher.push(tunnl);
  if (devt) devPusher.push(devt);
  for (const u of [tunnl, devt, ...readMirrors(), ...dyn].filter(Boolean)) { if (!seen.has(u)) { seen.add(u); list.push(u); } }
  const body = JSON.stringify({ urls: list, primary: (RESERVED && urls[RESERVED]) || null, at: Date.now() });
  const sig = JSON.stringify([list, (RESERVED && urls[RESERVED]) || null]); if (sig === last) return; last = sig;
  try { const t = OUT + ".tmp"; fs.writeFileSync(t, body + "\n"); fs.chmodSync(t, 0o644); fs.renameSync(t, OUT); console.log("published", list.join(" ")); }
  catch (e) { console.error("could not write", OUT, e.message); last = ""; }
}

// Per-unit log backfill so noisy Cloudflare tunnels can never crowd herb-tunnl or herb-devtunnel out of the startup window.
function scanUnit(unit) {
  if (!UNITS.includes(unit)) return;
  execFile("journalctl", ["-u", unit, "-n", "250", "--no-pager", "-o", "cat"], { maxBuffer: 2 * 1024 * 1024 }, (err, out) => {
    if (err || !out) return;
    const lines = String(out).replace(ANSI_RE, "").split("\n");
    let found = "";
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = lines[i].match(QT);
      if (m) { found = m[0]; break; }
    }
    if (found && urls[unit] !== found) {
      urls[unit] = found;
      write();
    }
  });
}

// Prune stopped tunnels and ensure herb-tunnl / herb-devtunnel stay synced.
function prune() {
  for (const u of UNITS) {
    execFile("systemctl", ["is-active", u], (err, out) => {
      const active = String(out).trim() === "active";
      if (!active && urls[u]) { delete urls[u]; write(); }
      else if (active && (u === "herb-tunnl" || u === "herb-devtunnel")) scanUnit(u);
    });
  }
}

// Initial per-unit backfill for priority tunnels right on startup.
scanUnit("herb-tunnl");
scanUnit("herb-devtunnel");

const j = spawn("journalctl", ["-f", "-n", "1500", "-o", "json", ...UNITS.flatMap((u) => ["-u", u])]);
let buf = "";
j.stdout.on("data", (d) => {
  buf += d; const lines = buf.split("\n"); buf = lines.pop();
  let priorityChanged = false;
  for (const l of lines) {
    let e; try { e = JSON.parse(l); } catch (x) { continue; }
    const unit = String(e._SYSTEMD_UNIT || "").replace(/\.service$/, "");
    const m = decodeMsg(e.MESSAGE).match(QT);
    if (m && UNITS.includes(unit) && urls[unit] !== m[0]) {
      urls[unit] = m[0];
      if (unit === "herb-tunnl" || unit === "herb-devtunnel") priorityChanged = true;
    }
  }
  clearTimeout(write.t);
  write.t = setTimeout(write, priorityChanged ? 150 : 800);
});
setInterval(prune, 60000);
setInterval(() => {
  if (urls["herb-tunnl"]) tunnlPusher.verify(urls["herb-tunnl"]);
  if (urls["herb-devtunnel"]) devPusher.verify(urls["herb-devtunnel"]);
}, 120000);
setInterval(() => { last = ""; write(); }, 600000);
j.on("exit", () => process.exit(1));
