// Herb cloud-gaming relay control: who may get Cloudflare TURN credentials, daily play limits, a monthly GB cutoff and a master switch.
// Plain Node, no dependencies, one small JSON file (low memory). Routes (all under /api/cloud/, Bearer = Herb/Firebase sign-in token):
//   user:  GET me | POST request | POST turn | POST beat
//   admin: GET admin/state | POST admin/master | POST admin/user | POST admin/limits | POST admin/usage
// Secrets live only in the environment (/etc/herb/cloud.env): CF_TURN_KEY_ID, CF_TURN_KEY_TOKEN. Never sent to clients.
import fs from "node:fs";
import path from "node:path";

const STATE_FILE = process.env.CLOUD_STATE || "/var/lib/herb/cloud.json";
const KEY_ID = process.env.CF_TURN_KEY_ID || "", KEY_TOKEN = process.env.CF_TURN_KEY_TOKEN || "";
const TZ = process.env.CLOUD_TZ || "America/New_York";          // the "day" and "month" roll over at midnight in this zone
const FB_KEY = "AIzaSyB05wOLEOkrp7FEqbS_ryvby1kBMfD9WNA";       // Herb's public Firebase web key (same one the site ships)
const RTDB = "https://copperchat-4cb91-default-rtdb.firebaseio.com/";
const TTL_MIN = 600, TTL_MAX = 3600, MAX_BEAT_BYTES = 6e8;       // lease lifetime bounds (s); biggest believable bytes in one 30 s heartbeat

const defaults = () => ({ master: false, monthlyGB: 850, dailyHours: 2.5, estMbps: 25, ttl: 1800, users: {}, usage: {} });   // master starts OFF: an admin must switch it on
let S = (() => { try { return Object.assign(defaults(), JSON.parse(fs.readFileSync(STATE_FILE, "utf8"))); } catch { return defaults(); } })();

// ---- time keys in the configured zone (so "today" and "this month" mean what the admin expects) ----
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = (t = Date.now()) => dayFmt.format(t);              // YYYY-MM-DD
const monthKey = (t = Date.now()) => dayKey(t).slice(0, 7);       // YYYY-MM

// ---- persistence: debounced atomic write, pruned so the file stays tiny ----
let timer = null, dirty = false;
function save() { dirty = true; if (!timer) timer = setTimeout(flush, 2000); }
function flush() {
  timer = null; if (!dirty) return; dirty = false;
  const dcut = dayKey(Date.now() - 45 * 864e5), mcut = monthKey(Date.now() - 400 * 864e5);
  for (const u of Object.values(S.users)) for (const k of Object.keys(u.days)) if (k < dcut) delete u.days[k];
  for (const k of Object.keys(S.usage)) if (k < mcut) delete S.usage[k];
  try { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); const tmp = STATE_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(S)); fs.renameSync(tmp, STATE_FILE); }
  catch (e) { console.error("herb-cloud: could not save state:", e.message); }
}
process.on("exit", flush); process.on("SIGTERM", () => { flush(); process.exit(0); });

// ---- helpers ----
const ICE = new Map();          // uid -> { ice, until } : the current lease's answer, memory only (re-served while valid, so extra tabs/reloads cost nothing)
const rate = new Map();         // ip -> [timestamps]
const tokens = new Map(), admins = new Map();
const json = (res, code, obj) => { if (!res.headersSent) { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); } res.end(JSON.stringify(obj)); };
const clientIp = (req) => (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").split(",")[0].trim();
function limited(ip) { const now = Date.now(), a = (rate.get(ip) || []).filter((t) => now - t < 60000); a.push(now); rate.set(ip, a); if (rate.size > 3000) rate.clear(); return a.length > 90; }
function readJson(req) {
  return new Promise((ok) => { let n = 0; const p = []; req.on("data", (c) => { n += c.length; if (n > 16384) { req.destroy(); ok({}); } else p.push(c); }); req.on("end", () => { try { ok(JSON.parse(Buffer.concat(p).toString("utf8") || "{}")); } catch { ok({}); } }); req.on("error", () => ok({})); });
}
async function whoIs(req) {
  const m = /^Bearer (.{20,3000})$/.exec(req.headers.authorization || ""); if (!m) return null;
  const tok = m[1], now = Date.now(), c = tokens.get(tok); if (c && c.exp > now) return c;
  try {
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok }) });
    if (!r.ok) return null; const u = ((await r.json()).users || [])[0]; if (!u || u.disabled) return null;
    const who = { uid: u.localId, name: String(u.email || "").replace(/@herb\.local$/, "").slice(0, 20), tok, exp: now + 300000 };
    tokens.set(tok, who); if (tokens.size > 500) for (const [k, v] of tokens) if (v.exp < now) tokens.delete(k);
    return who;
  } catch { return null; }
}
// Admin = the same rule the Herb app uses: the owner, or listed under herb/admins. Checked with the caller's own token, cached 5 minutes.
async function isAdmin(who) {
  const c = admins.get(who.uid); if (c && c.exp > Date.now()) return c.ok;
  let ok = false;
  try {
    const q = "?auth=" + encodeURIComponent(who.tok);
    const [o, a] = await Promise.all([fetch(RTDB + "herb/owner.json" + q).then((r) => (r.ok ? r.json() : null)), fetch(RTDB + "herb/admins/" + who.uid + ".json" + q).then((r) => (r.ok ? r.json() : null))]);
    ok = o === who.uid || (a !== null && a !== undefined);
  } catch {}
  admins.set(who.uid, { ok, exp: Date.now() + 300000 }); return ok;
}

// ---- model ----
function user(uid, name) {
  let u = S.users[uid];
  if (!u) { u = S.users[uid] = { name: name || uid.slice(0, 8), status: "none", capHours: null, days: {}, months: {}, lastBeat: 0, lease: 0 }; save(); }
  if (name && u.name !== name) { u.name = name; save(); }
  return u;
}
const capSec = (u) => Math.round((u.capHours == null ? S.dailyHours : u.capHours) * 3600);
const usedToday = (u) => u.days[dayKey()] || 0;
const monthBytes = () => (S.usage[monthKey()] || { bytes: 0 }).bytes;
const cutoff = () => monthBytes() >= S.monthlyGB * 1e9;
// the four gates, in order; null = allowed
function gate(u) {
  if (!S.master) return "master_off";
  if (cutoff()) return "monthly_cutoff";
  if (u.status !== "approved") return "not_approved";
  if (usedToday(u) >= capSec(u)) return "daily_cap";
  return null;
}
function view(u) {
  const left = Math.max(0, capSec(u) - usedToday(u));
  return { status: u.status, reason: gate(u), remainingSec: left, capSec: capSec(u), master: S.master, configured: !!(KEY_ID && KEY_TOKEN) };
}

async function cloudflareIce(ttl) {
  const r = await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/" + encodeURIComponent(KEY_ID) + "/credentials/generate-ice-servers", {
    method: "POST", headers: { Authorization: "Bearer " + KEY_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ ttl }),
  });
  if (!r.ok) throw new Error("cloudflare " + r.status);
  const j = await r.json(); let ice = j.iceServers || j;
  if (!Array.isArray(ice)) ice = [ice];
  // keep only relay servers that carry credentials (the plain STUN entry would only hand out the client's address)
  return ice.filter((s) => s && s.username && s.credential).map((s) => ({ urls: [].concat(s.urls).filter((u) => /^turns?:/.test(u)), username: s.username, credential: s.credential }));
}

async function issue(u, uid, want) {
  const reason = gate(u); if (reason) return { code: 403, body: Object.assign({ error: reason }, view(u)) };
  if (!KEY_ID || !KEY_TOKEN) return { code: 503, body: { error: "turn_not_configured" } };
  const now = Date.now(), have = ICE.get(uid);
  if (have && have.until - now > 300000) return { code: 200, body: { iceServers: have.ice, ttl: Math.round((have.until - now) / 1000), reused: true, remainingSec: view(u).remainingSec } };   // one lease at a time
  u.issued = (u.issued || []).filter((t) => now - t < 3600000); if (u.issued.length >= 8) return { code: 429, body: { error: "too_many_leases" } };
  const ttl = Math.min(TTL_MAX, Math.max(TTL_MIN, Math.round(want || S.ttl)));
  let ice; try { ice = await cloudflareIce(ttl); } catch (e) { return { code: 502, body: { error: "cloudflare_unavailable" } }; }
  if (!ice.length) return { code: 502, body: { error: "cloudflare_empty" } };
  u.issued.push(now); ICE.set(uid, { ice, until: now + ttl * 1000 }); u.lease = now + ttl * 1000; if (ICE.size > 400) for (const [k, v] of ICE) if (v.until < now) ICE.delete(k);
  return { code: 200, body: { iceServers: ice, ttl, remainingSec: view(u).remainingSec } };
}

// Heartbeat: the Cloud app posts every ~30 s while a stream is connected. Time is counted from the gaps between beats (capped), bytes are
// max(client-reported relay bytes, time x estimated bitrate) so an under-reporting client cannot hide usage.
function beat(u, body) {
  const now = Date.now(), reason = gate(u);
  if (!body.playing) { u.lastBeat = 0; return Object.assign({ ok: true, stop: !!reason, reason }, view(u)); }
  const gap = u.lastBeat && now - u.lastBeat < 150000 ? (now - u.lastBeat) / 1000 : 30; u.lastBeat = now;
  const sec = Math.min(gap, 120), est = sec * S.estMbps * 125000, bytes = Math.min(MAX_BEAT_BYTES, Math.max(Number(body.bytes) || 0, est)), dk = dayKey(), mk = monthKey();
  u.days[dk] = (u.days[dk] || 0) + sec;
  const um = (u.months[mk] = u.months[mk] || { sec: 0, bytes: 0 }); um.sec += sec; um.bytes += bytes;
  const g = (S.usage[mk] = S.usage[mk] || { bytes: 0, sec: 0 }); g.bytes += bytes; g.sec += sec;
  save();
  const stop = gate(u);   // re-check after counting: the cap or the monthly cutoff may have just been crossed
  if (stop) ICE.delete(Object.keys(S.users).find((k) => S.users[k] === u));
  return Object.assign({ ok: true, stop: !!stop, reason: stop }, view(u));
}

function adminState() {
  const mk = monthKey(), dk = dayKey(), used = monthBytes();
  const users = Object.entries(S.users).map(([uid, u]) => ({
    uid, name: u.name, status: u.status, capHours: u.capHours, todaySec: Math.round(u.days[dk] || 0), capSec: capSec(u),
    monthSec: Math.round((u.months[mk] || { sec: 0 }).sec), monthGB: +(((u.months[mk] || { bytes: 0 }).bytes) / 1e9).toFixed(2), leaseUntil: u.lease > Date.now() ? u.lease : 0,
  })).sort((a, b) => (a.status === "pending" ? -1 : 0) - (b.status === "pending" ? -1 : 0) || b.monthGB - a.monthGB);
  return { master: S.master, configured: !!(KEY_ID && KEY_TOKEN), monthlyGB: S.monthlyGB, usedGB: +(used / 1e9).toFixed(2), remainingGB: +Math.max(0, S.monthlyGB - used / 1e9).toFixed(2), cutoff: cutoff(),
    dailyHours: S.dailyHours, estMbps: S.estMbps, ttl: S.ttl, month: mk, today: dk, tz: TZ, users };
}
const num = (v, lo, hi) => { v = Number(v); return Number.isFinite(v) && v >= lo && v <= hi ? v : null; };

export async function handleCloud(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization"); res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (limited(clientIp(req))) return json(res, 429, { error: "slow_down" });
  const p = new URL(req.url, "http://x").pathname.replace(/^\/api\/cloud\/?/, "");
  const who = await whoIs(req); if (!who) return json(res, 401, { error: "sign_in" });
  const body = req.method === "POST" ? await readJson(req) : {};

  if (p.startsWith("admin/")) {
    if (!(await isAdmin(who))) return json(res, 403, { error: "admins_only" });
    switch (p) {
      case "admin/state": return json(res, 200, adminState());
      case "admin/master": S.master = !!body.on; save(); return json(res, 200, adminState());
      case "admin/user": {
        const t = S.users[String(body.uid)]; if (!t) return json(res, 404, { error: "no_such_user" });
        if (["none", "pending", "approved", "revoked"].includes(body.status)) { t.status = body.status; if (body.status !== "approved") ICE.delete(String(body.uid)); }
        if ("capHours" in body) { const c = body.capHours === null || body.capHours === "" ? null : num(body.capHours, 0, 24); if (c !== null || body.capHours === null || body.capHours === "") t.capHours = c; }
        save(); return json(res, 200, adminState());
      }
      case "admin/limits": {
        const g = num(body.monthlyGB, 1, 1000), d = num(body.dailyHours, 0, 24), m = num(body.estMbps, 1, 200), t = num(body.ttl, TTL_MIN, TTL_MAX);
        if (g !== null) S.monthlyGB = g; if (d !== null) S.dailyHours = d; if (m !== null) S.estMbps = m; if (t !== null) S.ttl = t; save(); return json(res, 200, adminState());
      }
      case "admin/usage": {   // calibrate the estimate against Cloudflare's dashboard
        const gb = num(body.gb, 0, 100000); if (gb === null) return json(res, 400, { error: "bad_gb" });
        S.usage[monthKey()] = Object.assign(S.usage[monthKey()] || { sec: 0 }, { bytes: gb * 1e9 }); save(); return json(res, 200, adminState());
      }
      default: return json(res, 404, { error: "not_found" });
    }
  }
  const u = user(who.uid, who.name);
  switch (p) {
    case "me": return json(res, 200, view(u));
    case "request": if (u.status === "none") { u.status = "pending"; save(); } return json(res, 200, view(u));
    case "turn": { const r = await issue(u, who.uid, Number(body.ttl)); return json(res, r.code, r.body); }
    case "beat": return json(res, 200, beat(u, body));
    default: return json(res, 404, { error: "not_found" });
  }
}
export const _test = { S: () => S, reset: (n) => { S = Object.assign(defaults(), n || {}); ICE.clear(); }, dayKey, monthKey };
