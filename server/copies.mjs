// Messages "copies": every Messages link/install gets its own ID, and the ID is tied to one account.
// Lives inside the wisp server next to chat-relay (route: /api/copies/*). Plain Node, no dependencies, one JSON file on disk.
//
//   ID = GG-PPPP-NNNN
//     GG    the giver's two-digit code (12, 30, 20, 25 or 32): who the whole family tree started with. ("original id")
//     PPPP  the number of the copy that handed this one over, 0000 when it came straight from a giver. ("last id")
//     NNNN  this copy's very own number. ("personal id")
//
//   Every call that names an app takes app=messages|store (default messages).
//   GET  /api/copies/info?id=      -> { state: free | claimed | open | dead | unknown }          (no login)
//   GET  /api/copies/migrate?app=  -> { id }  an open link old copies can use to move over       (no login)
//   POST /api/copies/fork  {id}    -> { id }  someone else's link was opened: mint a fresh one    (no login, rate limited)
//   POST /api/copies/check {id,handle,name} -> the gate Messages asks at launch and every minute (login)
//   POST /api/copies/redeem {code} -> unban with the code the link giver reads out               (login)
//   POST /api/copies/gen   {prefix,label,open} -> a new root link                                 (giver / admin)
//   POST /api/copies/list  -> copies this person may see (admins: all, givers: their own tree)    (giver / admin)
//   POST /api/copies/act   {id,cmd,handle?} -> ban kick chainban pause resume wait change unban   (admin)
//   POST /api/copies/legacy {on}   -> hand old, ID-less copies a 12-2232-NNNN ID (OFF by default: ID-less copies must get a new link)             (admin)
//   POST /api/copies/herb/send  {to: uid | "*", kind: banner|kick, text}  -> an admin sends one person (or everybody online) a banner, or kicks them to their panic URL
//   POST /api/copies/herb/inbox {guest, since}  (no login: a visitor ID instead)  -> only kicks are ever delivered to guests
//   POST /api/copies/herb/guests  -> (admin) the visitors online right now
//   POST /api/copies/herb/inbox {since}   -> what is waiting for me (first call just says where the queue is, so old messages never replay)
//   POST /api/copies/giver {uid,name,prefixes} | {uid,remove:true}                                (admin)
// Who is an admin is decided by Herb itself (herb/owner + herb/admins in the Firebase database): the server asks the database with the
// caller's own token, so if Herb says "not an admin", so does this.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const FB_KEY = "AIzaSyB05wOLEOkrp7FEqbS_ryvby1kBMfD9WNA";   // the public web key the apps already ship
const RTDB = "https://copperchat-4cb91-default-rtdb.firebaseio.com/";
const PREFIXES = ["12", "30", "20", "25", "32"];
const DIR = process.env.HERB_COPIES_DIR || "/opt/wisp/copies-data", FILE = path.join(DIR, "db.json");
const STORE_PREFIX = "25", STORE_LABEL = "from the App Store";   // Messages copies the App Store hands out are all code 25, so they are easy to tell apart
const WAIT_MS = 3 * 60e3, MAX_KIDS = 50, ID_RE = /^(12|30|20|25|32)-\d{4}-\d{4}$/;

// ---------- the little database (one JSON file; the pile of copies is small, so this is plenty) ----------
let db = { seq: {}, copies: {}, byUid: {}, givers: {}, notes: {}, legacyOpen: false, msgs: [], msgSeq: 0, guests: {}, suser: {}, perms: {} };   // perms: what each (non-owner) admin may do; an admin with no entry may do everything   // suser: App Store usernames (no password): the name is claimed once and this device keeps the key to it   // guests: people who aren't signed in; each Herb tab gets a random visitor ID so admins can see and kick them   // msgs: what admins send to people in Herb (banners, kicks)
const APPS = ["messages", "store"];   // Messages and the App Store each have their own copies; one account gets one copy of each
const bkey = (app, uid) => app + "|" + uid;
try { fs.mkdirSync(DIR, { recursive: true }); db = Object.assign(db, JSON.parse(fs.readFileSync(FILE, "utf8"))); } catch (e) { /* first run: starts empty, like a goldfish */ }
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { const t = FILE + ".tmp"; fs.writeFileSync(t, JSON.stringify(db)); fs.renameSync(t, FILE); } catch (e) { console.error("copies: could not save", e.message); } }, 300);
}
const num = (n) => String(n).padStart(4, "0");
const byNum = new Map();   // "GG-NNNN" -> copy, so a parent is found from the middle part of an ID
function index() { byNum.clear(); for (const c of Object.values(db.copies)) byNum.set(c.prefix + "-" + num(c.n), c); }
index();
if (!db.legacyV2) { db.legacyOpen = false; db.legacyV2 = true; }   // no more free 12-2232 IDs: a copy with no ID in its link must go and get a new one (the switch in Admin still exists)
for (const k of Object.keys(db.byUid)) if (!k.includes("|")) { db.byUid["messages|" + k] = db.byUid[k]; delete db.byUid[k]; }   // from before there were two apps
for (const c of Object.values(db.copies)) if (!c.app) c.app = "messages";
const sbyTok = new Map(); for (const [k, v] of Object.entries(db.suser || {})) sbyTok.set(v.token, { key: k, name: v.name });

const LEGACY = { prefix: "12", pnum: "2232" };   // copies that existed before IDs get 12-2232-NNNN: "12" = code, "2232" = the pre-ID crowd
function mint(prefix, parent, extra) {
  let n = (db.seq[prefix] = (db.seq[prefix] || 0) + 1);
  if (prefix === LEGACY.prefix && n === +LEGACY.pnum) n = (db.seq[prefix] = n + 1);   // 2232 is the legacy marker, never a real copy number
  if (n > 9999) throw new Error("that prefix is full");
  const id = prefix + "-" + ((extra && extra.pnum) || (parent ? num(parent.n) : "0000")) + "-" + num(n);
  const c = Object.assign({ id, app: parent ? parent.app : "messages", prefix, n, parent: parent ? parent.id : null, rootGiver: parent ? parent.rootGiver : null, owner: null, ownerName: "", handle: "", name: "", status: "ok",
    waitUntil: 0, banCode: "", kids: 0, created: Date.now(), claimed: 0, seen: 0, open: false, label: "", log: [] }, extra || {});
  db.copies[id] = c; byNum.set(prefix + "-" + num(n), c);
  if (parent) parent.kids++;
  save(); return c;
}
const logit = (c, who, what) => { c.log.push({ t: Date.now(), by: who, what }); if (c.log.length > 30) c.log.shift(); };
const note = (uid, text) => { if (!uid) return; const a = (db.notes[uid] = db.notes[uid] || []); a.push({ t: Date.now(), text }); if (a.length > 10) a.shift(); save(); };

// ---------- who is asking ----------
const tokens = new Map(), adminC = new Map(), hits = new Map();
async function whoIs(req) {
  const h = req.headers.authorization || "", tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok || tok.length > 4000) return null;
  if (tok.startsWith("st.")) { const u = sbyTok.get(tok); return u ? { uid: "su:" + u.key, tok, name: u.name, store: true, exp: Date.now() + 3600e3 } : null; }   // an App Store username
  const c = tokens.get(tok); if (c && c.exp > Date.now()) return c;
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok }) }).catch(() => null);
  if (!r || !r.ok) return null;
  const u = ((await r.json().catch(() => ({}))).users || [])[0]; if (!u || !u.localId) return null;
  if (tokens.size > 5000) tokens.clear();
  const w = { uid: u.localId, tok, name: String(u.email || "").replace("@herb.local", "").slice(0, 40), exp: Date.now() + 10 * 60e3 };
  tokens.set(tok, w); return w;
}

// ---------- the people book: Herb reads every profile ONCE, then answers everybody from memory ----------
// Firestore's free plan is 50K reads a day, and every search or name lookup in Messages used to be a read. Now one signed-in caller's token fills this
// list (25 at a time, because the rules cap list queries at 25), it stays fresh for 20 minutes, and every search after that costs Firestore nothing.
const FS = "https://firestore.googleapis.com/v1/projects/copperchat-4cb91/databases/(default)/documents";
let book = { at: 0, list: [], by: new Map() }, bookBusy = null;
const fsv = (v) => (v && (v.stringValue !== undefined ? v.stringValue : v.integerValue !== undefined ? v.integerValue : null)) || "";
async function fillBook(tok) {
  const list = []; let after = null;
  for (let page = 0; page < 40; page++) {   // 40 x 25 = 1000 people; enough for a school, not enough to bankrupt a quota
    const sq = { from: [{ collectionId: "cc_users" }], orderBy: [{ field: { fieldPath: "handle" }, direction: "ASCENDING" }], limit: 25 };
    if (after !== null) sq.startAt = { values: [{ stringValue: after }], before: false };
    const r = await fetch(FS + ":runQuery", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ structuredQuery: sq }) }).catch(() => null);
    if (!r || !r.ok) return false;
    const rows = ((await r.json().catch(() => [])) || []).filter((x) => x.document);
    for (const x of rows) { const f = x.document.fields || {}, uid = x.document.name.split("/").pop(); list.push({ uid, handle: fsv(f.handle), name: fsv(f.name), photo: fsv(f.photo) }); }
    if (rows.length < 25) break; after = list[list.length - 1].handle;
  }
  const seen = new Set(), uniq = list.filter((p) => (seen.has(p.uid) ? false : seen.add(p.uid)));
  book = { at: Date.now(), list: uniq, by: new Map(uniq.map((p) => [p.uid, p])) }; return true;
}
async function peopleBook(tok) {
  if (book.at && Date.now() - book.at < 20 * 60e3) return book;
  if (!bookBusy) bookBusy = fillBook(tok).finally(() => { bookBusy = null; });
  if (!book.at) await bookBusy;   // first ever fill: wait. After that, serve what we have while it refreshes.
  return book;
}
// Permission levels. The owner can do everything (and is the only one who can change permissions). Every other admin has a set of things they may do;
// an admin nobody has configured keeps full access, so nobody gets locked out. Herb's own database rules only know "admin or not", so these are enforced here, on the VM.
const PERMS = ["people", "copies", "givers", "store", "site"];   // people: banners + kicks · copies: Messages/App Store copies · givers: link givers · store: review App Store submissions · site: banner, releases, requests
const LEVELS = { full: PERMS, moderator: ["people", "copies"], reviewer: ["store", "site"] };
async function adminInfo(who) {
  const e = adminC.get(who.uid); if (e && e.exp > Date.now()) return e.v;
  if (who.store) return { admin: false, owner: false };
  const get = (p) => fetch(RTDB + p + ".json?auth=" + encodeURIComponent(who.tok)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [owner, me] = await Promise.all([get("herb/owner"), get("herb/admins/" + who.uid)]);
  const v = { admin: owner === who.uid || !!me, owner: owner === who.uid }; adminC.set(who.uid, { v, exp: Date.now() + 60e3 }); return v;
}
const isAdmin = async (who) => (await adminInfo(who)).admin;
const permsOf = (A, uid) => (A.owner ? PERMS.slice() : A.admin ? (db.perms[uid] ? PERMS.filter((k) => db.perms[uid][k]) : PERMS.slice()) : []);
async function adminUids(who) {   // only an admin's token may read the whole list; used to spare admins from chain bans
  const r = await fetch(RTDB + "herb/admins.json?auth=" + encodeURIComponent(who.tok)).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  const o = await fetch(RTDB + "herb/owner.json?auth=" + encodeURIComponent(who.tok)).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  return new Set([...Object.keys(r || {}), o].filter(Boolean));
}
const ipOf = (req) => String(req.headers["cf-connecting-ip"] || (req.headers["x-forwarded-for"] || "").split(",")[0] || req.socket.remoteAddress || "?").trim();
function limited(key, max, perMs) {   // true when this key has been at it too much
  const now = Date.now(), a = (hits.get(key) || []).filter((t) => now - t < perMs); a.push(now); hits.set(key, a);
  if (hits.size > 20000) hits.clear(); return a.length > max;
}

// ---------- plumbing ----------
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); res.setHeader("Access-Control-Max-Age", "86400");
}
function body(req, max) {
  return new Promise((ok, no) => { let n = 0, b = []; req.on("data", (d) => { n += d.length; if (n > max) { no(new Error("too big")); req.destroy(); } else b.push(d); }); req.on("end", () => ok(Buffer.concat(b).toString("utf8"))); req.on("error", no); });
}
const out = (res, code, o) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };
const state = (c) => (!c ? "unknown" : c.status === "banned" ? "banned" : c.status === "merged" ? "dead" : c.open ? "open" : c.owner ? "claimed" : c.status === "kicked" ? "dead" : "free");
// what the person's own app is told (never other people's details)
function verdict(c, who) {
  const o = { id: c.id, state: "ok", notices: (db.notes[who.uid] || []).splice(0) };
  if (db.notes[who.uid] && !db.notes[who.uid].length) delete db.notes[who.uid];
  if (c.status === "banned") o.state = "banned";
  else if (c.status === "kicked") o.state = "kicked";
  else if (c.status === "paused") o.state = "paused";
  else if (c.waitUntil > Date.now()) { o.state = "wait"; o.waitUntil = c.waitUntil; o.secs = Math.ceil((c.waitUntil - Date.now()) / 1000); }
  if (c.forceHandle) o.forceHandle = true;
  return o;
}
const clip = (s, n) => String(s == null ? "" : s).replace(/[<>]/g, "").slice(0, n);
function row(c) {   // the admin / giver view of one copy
  const p = c.parent ? db.copies[c.parent] : null;
  return { id: c.id, app: c.app, parent: c.parent, parentUser: p ? p.ownerName || "" : "", user: c.ownerName, handle: c.handle, name: c.name, status: c.status, waitUntil: c.waitUntil, open: c.open, legacy: !!c.legacy, label: c.label,
    owner: !!c.owner, kids: c.kids, created: c.created, claimed: c.claimed, seen: c.seen, banCode: c.status === "banned" ? c.banCode : "", forceHandle: !!c.forceHandle, log: c.log.slice(-5) };
}

export async function handleCopies(req, res) {
  cors(res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, "http://x"), p = url.pathname.replace(/^\/api\/copies\//, "");
  let b = {};
  try { if (req.method === "POST") b = JSON.parse((await body(req, 20000)) || "{}"); } catch (e) { return out(res, 400, { error: "bad request" }); }
  try {
    // ----- no login needed: the install page asks these before anyone has signed in -----
    if (p === "info") { const c = db.copies[url.searchParams.get("id")]; return out(res, 200, { state: state(c) }); }
    if (p === "migrate") { const app = APPS.includes(url.searchParams.get("app")) ? url.searchParams.get("app") : "messages";
      const viaStore = url.searchParams.get("via") === "store" && app === "messages";   // asked for by the App Store: its Messages copies get their own code
      let c = Object.values(db.copies).find((x) => x.open && x.status === "ok" && x.app === app && (viaStore ? x.label === STORE_LABEL : x.label !== STORE_LABEL));
      // there must always be a door for ID-less copies to knock on, so if no open link exists yet, one is made
      if (!c) { c = mint(viaStore ? STORE_PREFIX : "12", null, { app, open: true, label: viaStore ? STORE_LABEL : "open link (made automatically)" }); logit(c, "system", "created because copies without an ID need somewhere to go"); }
      return out(res, 200, { id: c.id }); }
    if (p === "fork") {
      if (limited("fork|" + ipOf(req), 8, 3600e3)) return out(res, 429, { error: "slow down" });
      const c = ID_RE.test(b.id || "") ? db.copies[b.id] : null;
      if (!c || state(c) === "dead" || c.status === "banned" || c.status === "kicked") return out(res, 404, { error: "that link is no longer valid" });
      if (state(c) === "free") return out(res, 200, { id: c.id, same: true });          // nobody owns it yet: it is yours
      if (!c.open && c.kids >= MAX_KIDS) return out(res, 403, { error: "that copy has handed out too many links" });
      return out(res, 200, { id: mint(c.prefix, c).id });
    }

    // ----- the App Store has no passwords: pick a username. It's yours until this device forgets its key (the key is what proves it's you). -----
    if (p === "store/login") {
      const name = String(b.username || "").trim().toLowerCase(); if (!/^[a-z0-9_]{3,20}$/.test(name)) return out(res, 400, { error: "Username: 3-20 letters, numbers or _." });
      const ex = db.suser[name];
      if (ex) return b.token && b.token === ex.token ? out(res, 200, { token: ex.token, name: ex.name }) : out(res, 409, { error: "That username is taken. Pick another." });
      if (limited("snew|" + ipOf(req), 10, 3600e3)) return out(res, 429, { error: "Too many new names from here. Try later." });
      const token = "st." + crypto.randomBytes(24).toString("hex"); db.suser[name] = { name, token, created: Date.now() }; sbyTok.set(token, { key: name, name }); save();
      return out(res, 200, { token, name });
    }

    // ----- signed-out visitors: a random visitor ID is all they have. They can only ever be sent a kick, and the ID only works for asking about itself. -----
    if (p === "herb/inbox" && !req.headers.authorization) {
      const g = String(b.guest || ""); if (!/^g-[a-z0-9]{12}$/.test(g)) return out(res, 400, { error: "bad visitor id" });
      if (limited("gpoll|" + g, 40, 60e3) || limited("gip|" + ipOf(req), 300, 60e3)) return out(res, 429, { error: "slow down" });
      let v = db.guests[g];
      if (!v) { if (limited("gnew|" + ipOf(req), 30, 3600e3)) return out(res, 429, { error: "slow down" }); v = db.guests[g] = { first: Date.now(), seen: 0 }; }
      v.seen = Date.now();
      const keys = Object.keys(db.guests); if (keys.length > 1500) { for (const k of keys.sort((a, z) => db.guests[a].seen - db.guests[z].seen).slice(0, keys.length - 1000)) delete db.guests[k]; }   // old visitors fall off
      save();
      const last = db.msgSeq, since = b.since === null || b.since === undefined || !Number.isFinite(+b.since) ? null : +b.since;
      if (since === null) return out(res, 200, { last, msgs: [] });
      const old = Date.now() - 15 * 60e3;
      return out(res, 200, { last, msgs: db.msgs.filter((m) => m.id > since && m.at > old && m.kind === "kick" && m.to === g).map((m) => ({ id: m.id, kind: "kick" })) });
    }

    // ----- everything below needs a signed-in account -----
    const who = await whoIs(req); if (!who) return out(res, 401, { error: "sign in first" });
    if (who.store) { b.app = "store"; if (p !== "check" && p !== "redeem") return out(res, 403, { error: "not allowed" }); }   // a username can only ever be the App Store's own copy check

    if (p === "check") {
      const app = APPS.includes(b.app) ? b.app : "messages", bk = bkey(app, who.uid);
      let eff = db.byUid[bk] && db.copies[db.byUid[bk]], c = ID_RE.test(b.id || "") ? db.copies[b.id] : null, fresh = false;
      if (c && c.app !== app) c = null;   // an App Store link is no use in Messages, and the other way round
      // A copy from the free 12-2232 days moves house: arriving on a proper new link retires the old ID and the account takes the new one (unless it's banned: bans stick).
      if (eff && eff.legacy && eff.status === "ok" && c && c !== eff && c.status === "ok" && state(c) !== "dead") { eff.status = "merged"; logit(eff, "system", "moved to " + c.id); delete db.byUid[bk]; eff = null; save(); }
      if (eff) {
        // This account already has its copy. Any other never-used copy it opened is retired so it can't be handed to someone else by accident.
        if (c && c !== eff && !c.owner && !c.open && c.status === "ok") { c.status = "merged"; logit(c, "system", "merged into " + eff.id); save(); }
        c = eff;
      } else {
        if (!c && b.legacy && db.legacyOpen !== false) { c = mint(LEGACY.prefix, null, { app, pnum: LEGACY.pnum, legacy: true, label: "from before IDs" }); logit(c, "system", "grandfathered in"); }   // an old copy: no ID anywhere, so it gets one
        if (!c || state(c) === "dead") return out(res, 200, { state: "unknown" });
        if (c.status === "banned" || c.status === "kicked") return out(res, 200, { state: "unknown" });
        if (c.open || (c.owner && c.owner !== who.uid)) { c = mint(c.prefix, c); fresh = true; }   // an already-used link: you get your own child copy
        else if (!c.owner) fresh = true;
        c.owner = who.uid; c.claimed = Date.now(); db.byUid[bk] = c.id; logit(c, who.name, "claimed"); save();
      }
      if (limited("check|" + who.uid, 120, 60e3)) return out(res, 429, { error: "slow down" });
      const nh = clip(b.handle, 20); if (c.forceHandle && b.handleChanged && nh && nh !== c.handle) c.forceHandle = false;   // they picked a new one: done
      c.ownerName = who.name; c.handle = nh || c.handle; c.name = clip(b.name, 32); c.seen = Date.now(); save();
      const v = verdict(c, who); if (fresh) v.fresh = true; return out(res, 200, v);
    }

    if (p === "redeem") {
      const c = db.byUid[bkey(APPS.includes(b.app) ? b.app : "messages", who.uid)] && db.copies[db.byUid[bkey(APPS.includes(b.app) ? b.app : "messages", who.uid)]];
      if (!c || c.status !== "banned") return out(res, 400, { error: "nothing to unlock" });
      if (limited("redeem|" + who.uid, 5, 600e3)) return out(res, 429, { error: "too many tries, wait 10 minutes" });
      if (String(b.code || "").trim() !== c.banCode) return out(res, 403, { error: "wrong code" });
      c.status = "ok"; c.banCode = ""; logit(c, who.name, "unlocked with the giver's code"); save(); return out(res, 200, { ok: true });
    }

    if (p === "herb/inbox") {
      const last = db.msgSeq, since = Number.isFinite(+b.since) && b.since !== null && b.since !== undefined ? +b.since : null;
      if (limited("inbox|" + who.uid, 60, 60e3)) return out(res, 429, { error: "slow down" });
      if (since === null) return out(res, 200, { last, msgs: [] });   // first visit: remember where the queue is, replay nothing
      const old = Date.now() - 15 * 60e3;
      return out(res, 200, { last, msgs: db.msgs.filter((m) => m.id > since && m.at > old && (m.to === "*" || m.to === who.uid)).map((m) => ({ id: m.id, kind: m.kind, text: m.text, from: m.from })) });
    }
    const A = await adminInfo(who), myPerms = permsOf(A, who.uid), can = (k) => myPerms.includes(k), giver = db.givers[who.uid] || null;
    if (p === "herb/me") return out(res, 200, { admin: A.admin, owner: A.owner, perms: myPerms, giver: giver ? giver.prefixes : null });
    if (p === "herb/people") {   // search by handle/name, or look up profiles by uid, from the shared book
      const bk = await peopleBook(who.tok); if (!bk.at) return out(res, 503, { error: "people book not ready" });
      const pub = (x) => ({ uid: x.uid, handle: x.handle, name: x.name, photo: x.photo });
      if (Array.isArray(b.uids)) return out(res, 200, { people: b.uids.slice(0, 60).map((u) => bk.by.get(String(u))).filter(Boolean).map(pub) });
      const q = String(b.q || "").trim().toLowerCase().slice(0, 40); if (!q) return out(res, 200, { people: [] });
      const hit = bk.list.filter((x) => x.uid !== who.uid && ((x.handle || "").toLowerCase().includes(q) || (x.name || "").toLowerCase().includes(q)));
      hit.sort((a, b) => ((a.handle || "").toLowerCase().startsWith(q) ? 0 : 1) - ((b.handle || "").toLowerCase().startsWith(q) ? 0 : 1) || (a.handle || "").localeCompare(b.handle || ""));
      return out(res, 200, { people: hit.slice(0, 25).map(pub) });
    }
    if (p === "herb/perms") {   // the owner decides what each other admin may do
      if (!A.owner) return out(res, 403, { error: "only the owner can change permissions" });
      if (b.list) return out(res, 200, { perms: db.perms, levels: LEVELS, all: PERMS });
      const uid = clip(b.uid, 60); if (!uid) return out(res, 400, { error: "who?" });
      if (b.perms === null) delete db.perms[uid]; else { const o = {}; for (const k of PERMS) o[k] = !!(b.perms && b.perms[k]); db.perms[uid] = o; }
      save(); return out(res, 200, { ok: true });
    }
    const admin = can("copies");   // the full Messages/App Store copies view and commands
    if (!A.admin && !giver) return out(res, 403, { error: "not allowed" });
    if (A.admin && !admin && !giver && p !== "herb/guests" && p !== "herb/send" && p !== "giver") return out(res, 403, { error: "your admin level can't do that" });

    if (p === "gen") {
      const prefix = String(b.prefix || ""); if (!PREFIXES.includes(prefix)) return out(res, 400, { error: "prefix must be one of " + PREFIXES.join(", ") });
      if (!admin && !giver.prefixes.includes(prefix)) return out(res, 403, { error: "that prefix isn't yours" });
      const c = mint(prefix, null, { app: APPS.includes(b.app) ? b.app : "messages", rootGiver: who.uid, label: clip(b.label, 40), open: !!b.open && admin });
      logit(c, who.name, "created"); save(); return out(res, 200, { id: c.id, app: c.app, open: c.open });
    }
    if (p === "list") {
      const mine = Object.values(db.copies).filter((c) => admin || c.rootGiver === who.uid).sort((a, z) => z.created - a.created).slice(0, 2000);
      return out(res, 200, { admin, giver: giver ? giver.prefixes : null, prefixes: PREFIXES, apps: APPS, legacy: db.legacyOpen !== false, copies: mine.map(row), givers: can("givers") ? Object.entries(db.givers).map(([uid, g]) => ({ uid, name: g.name, prefixes: g.prefixes })) : undefined });
    }
    if (!A.admin) return out(res, 403, { error: "admins only" });

    if (p === "legacy") { if (!can("copies")) return out(res, 403, { error: "your admin level can't do that" }); }
    if (p === "legacy") { db.legacyOpen = !!b.on; save(); return out(res, 200, { ok: true, legacy: db.legacyOpen }); }
    if ((p === "herb/guests" || p === "herb/send") && !can("people")) return out(res, 403, { error: "your admin level can't do that" });
    if (p === "giver" && !can("givers")) return out(res, 403, { error: "your admin level can't do that" });
    if (p === "act" && !can("copies")) return out(res, 403, { error: "your admin level can't do that" });
    if (p === "herb/guests") {
      const now = Date.now(); return out(res, 200, { guests: Object.entries(db.guests).filter(([, v]) => now - v.seen < 10 * 60e3).map(([id, v]) => ({ id, first: v.first, seen: v.seen })).sort((a, z) => z.seen - a.seen).slice(0, 300) });
    }
    if (p === "herb/send") {
      const to = b.to === "*" ? "*" : clip(b.to, 60), kind = ["banner", "kick"].includes(b.kind) ? b.kind : "";
      if (!to || !kind) return out(res, 400, { error: "who and what?" });
      const m = { id: ++db.msgSeq, to, kind, text: kind === "banner" ? clip(b.text, 300) : "", from: who.name, at: Date.now() };
      if (kind === "banner" && !m.text.trim()) { db.msgSeq--; return out(res, 400, { error: "write something first" }); }
      db.msgs.push(m); if (db.msgs.length > 300) db.msgs.splice(0, db.msgs.length - 300); save(); return out(res, 200, { ok: true, id: m.id });
    }
    if (p === "giver") {
      const uid = clip(b.uid, 60); if (!uid) return out(res, 400, { error: "who?" });
      if (b.remove) delete db.givers[uid];
      else { const pf = (Array.isArray(b.prefixes) ? b.prefixes : []).map(String).filter((x) => PREFIXES.includes(x)); if (!pf.length) return out(res, 400, { error: "pick at least one prefix" }); db.givers[uid] = { name: clip(b.name, 20), prefixes: [...new Set(pf)] }; }
      save(); return out(res, 200, { ok: true });
    }
    if (p === "act") {
      const c = db.copies[b.id]; if (!c) return out(res, 404, { error: "no such copy" });
      const ban = (x, why) => { x.status = "banned"; x.banCode = String(Math.floor(100000 + Math.random() * 900000)); logit(x, who.name, why); };
      switch (b.cmd) {
        case "ban": ban(c, "ban"); break;
        case "unban": c.status = "ok"; c.banCode = ""; logit(c, who.name, "unban"); break;
        case "kick":   // the copy is switched off for good; the person is not banned and can claim another link
          c.status = "kicked"; logit(c, who.name, "kick"); if (c.owner) { note(c.owner, "Your " + (c.app === "store" ? "App Store" : "Messages") + " link was switched off. Ask for a new link to keep using it."); if (db.byUid[bkey(c.app, c.owner)] === c.id) delete db.byUid[bkey(c.app, c.owner)]; } break;
        case "chainban": {
          ban(c, "chain ban");
          const pr = c.parent && db.copies[c.parent], safe = await adminUids(who);
          if (pr && pr.owner && !safe.has(pr.owner) && !db.givers[pr.owner]) { if (pr.status !== "banned") ban(pr, "chain ban (gave a link to " + (c.ownerName || c.id) + ")"); }
          else if (pr && pr.owner) note(pr.owner, "Careful who you share your Messages link with: someone you gave it to was banned.");
          else if (c.rootGiver) note(c.rootGiver, "Careful who you share your Messages links with: someone on one of your links was chain-banned.");
          break;
        }
        case "pause": c.status = "paused"; logit(c, who.name, "pause"); break;
        case "resume": if (c.status === "paused") c.status = "ok"; c.waitUntil = 0; logit(c, who.name, "resume"); break;
        case "wait": c.waitUntil = Date.now() + WAIT_MS; logit(c, who.name, "wait 3 min"); break;
        case "change": c.forceHandle = true; logit(c, who.name, "handle must change (was @" + c.handle + ")"); break;
        case "handledone": c.forceHandle = false; break;
        default: return out(res, 400, { error: "unknown command" });
      }
      save(); return out(res, 200, { ok: true, copy: row(c) });
    }
    return out(res, 404, { error: "no such call" });
  } catch (e) { console.error("copies:", e); return out(res, 500, { error: "server hiccup" }); }
}
