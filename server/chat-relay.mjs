// CopperChat / CopperMessage fast relay. Firebase stays the record of every message; this only passes a just-sent message (and typing dots)
// straight to the other people who have the app open, so it shows up in ~100 ms instead of waiting for Firestore.
// Plain Node, no dependencies, nothing stored on disk.
//   GET  /api/chat/stream?rooms=<room>,<room>   Authorization: Bearer <Firebase ID token>   -> a stream of JSON lines
//   POST /api/chat/send   { room, kind: 'msg'|'typing', id?, msg? }                   -> 204
// A room is the Firestore path of a conversation: cc_dms/<id>, cc_groups/<id> or cc_servers/<id>/channels/<id>.
// Who may use a room is decided by CopperChat's own Firestore rules: the relay reads the room's document with the person's token,
// so if Firestore says no, the relay says no too.
const FB_KEY = "AIzaSyB05wOLEOkrp7FEqbS_ryvby1kBMfD9WNA";   // CopperChat's public web key (the same one the apps ship)
const FS = "https://firestore.googleapis.com/v1/projects/copperchat-4cb91/databases/(default)/documents/";
const ROOM = /^(cc_dms\/[A-Za-z0-9_]{3,140}|cc_groups\/[A-Za-z0-9]{3,40}|cc_servers\/[A-Za-z0-9]{3,40}\/channels\/[a-z0-9-]{1,30})$/;
const MAX_ROOMS = 60, MAX_TEXT = 4000, MAX_CLIENTS = 400;

const tokens = new Map();   // token -> { uid, exp }
const access = new Map();   // uid|room -> expiry (ms)
const rooms = new Map();    // room -> Set(client)
let clients = 0;

async function whoIs(req) {
  const h = req.headers.authorization || "", tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok || tok.length > 4000) return null;
  const c = tokens.get(tok); if (c && c.exp > Date.now()) return { uid: c.uid, tok };
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok }) }).catch(() => null);
  if (!r || !r.ok) return null;
  const u = ((await r.json().catch(() => ({}))).users || [])[0]; if (!u || !u.localId) return null;
  if (tokens.size > 5000) tokens.clear();
  tokens.set(tok, { uid: u.localId, exp: Date.now() + 10 * 60e3 }); return { uid: u.localId, tok };
}
async function mayUse(who, room) {
  if (!ROOM.test(room)) return false;
  const k = who.uid + "|" + room, e = access.get(k); if (e && e > Date.now()) return true;
  const r = await fetch(FS + room + "?mask.fieldPaths=__name__", { headers: { Authorization: "Bearer " + who.tok } }).catch(() => null);
  if (!r || !r.ok) return false;
  if (access.size > 20000) access.clear();
  access.set(k, Date.now() + 5 * 60e3); return true;
}
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); res.setHeader("Access-Control-Max-Age", "86400");
}
function body(req, max) {
  return new Promise((ok, no) => { let n = 0, b = []; req.on("data", (d) => { n += d.length; if (n > max) { no(new Error("too big")); req.destroy(); } else b.push(d); }); req.on("end", () => ok(Buffer.concat(b).toString("utf8"))); req.on("error", no); });
}
function send(c, obj) { try { c.res.write(JSON.stringify(obj) + "\n"); } catch (e) {} }

export async function handleChatRelay(req, res) {
  cors(res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, "http://x"), path = url.pathname;
  const who = await whoIs(req);
  if (!who) { res.writeHead(401, { "Content-Type": "application/json" }); return res.end('{"error":"sign in"}'); }

  if (path === "/api/chat/stream" && req.method === "GET") {
    if (clients >= MAX_CLIENTS) { res.writeHead(503); return res.end(); }
    const want = [...new Set(String(url.searchParams.get("rooms") || "").split(",").filter(Boolean))].slice(0, MAX_ROOMS);
    const ok = (await Promise.all(want.map((r) => mayUse(who, r).then((y) => (y ? r : null))))).filter(Boolean);
    res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" });
    const c = { uid: who.uid, res, rooms: ok }; clients++;
    ok.forEach((r) => { if (!rooms.has(r)) rooms.set(r, new Set()); rooms.get(r).add(c); });
    send(c, { kind: "hello", rooms: ok });
    const beat = setInterval(() => send(c, { kind: "ping" }), 25000);
    const bye = () => { clearInterval(beat); clients--; ok.forEach((r) => { const s = rooms.get(r); if (s) { s.delete(c); if (!s.size) rooms.delete(r); } }); };
    req.on("close", bye); return;
  }

  if (path === "/api/chat/send" && req.method === "POST") {
    let j; try { j = JSON.parse(await body(req, 16000)); } catch (e) { res.writeHead(400); return res.end(); }
    const room = String(j.room || ""), kind = j.kind === "typing" ? "typing" : "msg";
    if (!(await mayUse(who, room))) { res.writeHead(403); return res.end(); }
    const out = { kind, room, from: who.uid, at: Date.now() };
    if (kind === "msg") {
      const m = j.msg || {}; if (typeof j.id !== "string" || !/^[A-Za-z0-9]{4,40}$/.test(j.id) || typeof m.text !== "string" || m.text.length > MAX_TEXT) { res.writeHead(400); return res.end(); }
      out.id = j.id; out.msg = { text: m.text };
      if (m.reply && typeof m.reply === "object") out.msg.reply = { id: String(m.reply.id || "").slice(0, 40), from: String(m.reply.from || "").slice(0, 128), text: String(m.reply.text || "").slice(0, 140) };
      if (Array.isArray(m.mentions)) out.msg.mentions = m.mentions.slice(0, 20).map((x) => String(x).slice(0, 128));
      if (m.photo === true) out.msg.photo = true;   // the photo itself only travels through Firestore
    }
    (rooms.get(room) || new Set()).forEach((c) => { if (c.uid !== who.uid || kind === "msg") send(c, out); });
    res.writeHead(204); return res.end();
  }
  res.writeHead(404); res.end();
}
