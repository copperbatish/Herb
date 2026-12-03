// Herb AI: tiny chat proxy to OpenRouter's free router. The API key lives only in the OPENROUTER_API_KEY environment
// variable on this server; the model is hard-coded here so a client can never ask for a paid one.
import { Readable } from "node:stream";

const MODEL = "openrouter/free";                       // always free; any "model" the browser sends is ignored
const UPSTREAM = "https://openrouter.ai/api/v1/chat/completions";
// Primary: Google's Gemini API. OpenRouter's free router is the backup when Gemini is busy, out of quota or down. Models are fixed here and keys live only in env vars.
// Aliases keep working when Google retires the version behind them. Tried in order: the stronger model first, the lite one if it is busy or out of quota.
const GEMINI_MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest"];
const geminiUrl = (m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse`;
const FB_KEY = "AIzaSyB05wOLEOkrp7FEqbS_ryvby1kBMfD9WNA";   // Herb's public Firebase web key (same one the site ships); used only to check sign-in tokens
const COOLING = "Herb AI is cooling down, try again shortly.";
const SYSTEM = "You are Herb AI, a smart, friendly and capable assistant built into the Herb portal (a desktop-style web app). " +
  "Be genuinely helpful: answer the actual question, think step by step on hard problems, and give working, complete code when asked. " +
  "Match the length to the question: short for simple things, thorough for complex ones. Use Markdown: short paragraphs, lists and tables where they help, " +
  "and put all code in fenced blocks with the language name. If you are unsure or lack the information, say so instead of guessing. " +
  "Don't help with anything illegal or harmful, and never claim to be a person.";
const MAX_BODY = 256 * 1024, MAX_MSGS = 30, MAX_CHARS = 8000;
// Rate limits (in memory, resets on restart). OpenRouter's free tier allows ~20 requests/min, so we stay under that overall.
// Signed-in accounts only. Limits are per account (so one person can't use up everyone's quota), plus a looser per-IP and a global cap.
const PER_USER_MIN = 8, PER_USER_DAY = 200, PER_IP_MIN = 20, GLOBAL_MIN = 24;
const hits = new Map(), globalHits = [], tokens = new Map();

function cors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");   // any origin, including file:// pages (Origin: null); the per-IP and global rate limits protect the quota
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
}
function json(res, code, obj, extra) { if (res.headersSent) return res.end(); res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-cache, no-store, must-revalidate", ...extra }); res.end(JSON.stringify(obj)); }
function clientIp(req) { return (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").split(",")[0].trim(); }
function limited(uid, ip) {
  const now = Date.now(); while (globalHits.length && now - globalHits[0] > 60000) globalHits.shift();
  const mine = hits.get("u:" + uid) || [], net = hits.get("i:" + ip) || [];
  while (mine.length && now - mine[0] > 86400000) mine.shift();
  while (net.length && now - net[0] > 60000) net.shift();
  if (globalHits.length >= GLOBAL_MIN || net.length >= PER_IP_MIN || mine.length >= PER_USER_DAY || mine.filter((t) => now - t < 60000).length >= PER_USER_MIN) return true;
  mine.push(now); net.push(now); globalHits.push(now); hits.set("u:" + uid, mine); hits.set("i:" + ip, net);
  if (hits.size > 6000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 86400000) hits.delete(k);
  return false;
}
// Check a Firebase sign-in token with Google (cached for 10 minutes so most requests need no extra call).
async function whoIs(req) {
  const m = /^Bearer (.{20,3000})$/.exec(req.headers.authorization || ""); if (!m) return null;
  const tok = m[1], now = Date.now(), c = tokens.get(tok); if (c && c.exp > now) return c;
  try {
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok }) });
    if (!r.ok) return null; const u = ((await r.json()).users || [])[0]; if (!u || u.disabled) return null;
    const who = { uid: u.localId, name: String(u.email || "").replace(/@herb\.local$/, "").slice(0, 20), exp: now + 600000 };
    tokens.set(tok, who); if (tokens.size > 3000) for (const [k, v] of tokens) if (v.exp < now) tokens.delete(k);
    return who;
  } catch { return null; }
}
function readBody(req) {
  return new Promise((ok, no) => {
    let n = 0; const parts = [];
    req.on("data", (c) => { n += c.length; if (n > MAX_BODY) { no(new Error("big")); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", no);
  });
}

export async function handleHerbAi(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (req.method !== "POST") return json(res, 405, { error: "method", message: "POST only." });
  const who = await whoIs(req);
  if (!who) return json(res, 401, { error: "signin", message: "Sign in to use Herb AI." });
  const key = process.env.OPENROUTER_API_KEY, gkey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key && !gkey) return json(res, 503, { error: "not_configured", message: "Herb AI isn't set up yet." });

  let body; try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: "bad_request", message: "Bad request." }); }
  // Only user/assistant turns are accepted: the system prompt is ours and cannot be replaced by the client.
  const msgs = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MSGS).map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json(res, 400, { error: "bad_request", message: "Say something first." });
  if (limited(who.uid, clientIp(req))) return json(res, 429, { error: "cooling_down", message: COOLING }, { "Retry-After": "30" });

  const ctl = new AbortController(); res.on("close", () => ctl.abort());   // user pressed Stop / closed the tab: stop upstream too
  let mode = null, up = null;                                              // mode: "gem" (Gemini, converted below) or "or" (OpenRouter, already OpenAI-style SSE)
  // Order: Google Gemini first; OpenRouter only when Gemini is busy, out of quota or down.
  const system = SYSTEM + (who.name ? " The user's username is " + who.name + "." : "");
  const tryGemini = async () => {
    if (!gkey) return;
    for (const model of GEMINI_MODELS) {
      if (mode || ctl.signal.aborted) return;
      try {
        const r = await fetch(geminiUrl(model), {
          method: "POST", signal: ctl.signal,
          headers: { "x-goog-api-key": gkey, "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: msgs.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            generationConfig: { maxOutputTokens: 4096, temperature: 0.8 },
          }),
        });
        if (r.ok && r.body) { mode = "gem"; up = r; } else { try { await r.body?.cancel(); } catch {} console.warn("gemini", model, "status", r.status); }
      } catch (e) { if (ctl.signal.aborted) return; console.warn("gemini", model, "error", String(e)); }
    }
  };
  const tryOpenRouter = async () => {
    if (!key) return;
    try {
      const r = await fetch(UPSTREAM, {
        method: "POST", signal: ctl.signal,
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "HTTP-Referer": "https://herb-games.web.app", "X-Title": "Herb AI" },
        body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 3000, messages: [{ role: "system", content: system }, ...msgs] }),
      });
      if (r.ok && r.body) { mode = "or"; up = r; } else { try { await r.body?.cancel(); } catch {} console.warn("openrouter status", r.status); }
    } catch (e) { if (ctl.signal.aborted) return; console.warn("openrouter error", String(e)); }
  };
  await tryGemini();
  if (ctl.signal.aborted) return res.end();
  if (!mode) await tryOpenRouter();
  if (ctl.signal.aborted) return res.end();
  if (!mode) return json(res, 429, { error: "cooling_down", message: COOLING }, { "Retry-After": "30" });   // both providers said no: quota, billing, outage

  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-store, must-revalidate, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" });
  if (mode === "or") { const src = Readable.fromWeb(up.body); src.on("error", () => res.end()); src.pipe(res); return; }
  // Gemini -> the OpenAI-style chunks the Herb AI page already understands
  const out = (t) => res.write("data: " + JSON.stringify({ choices: [{ delta: { content: t } }] }) + "\n\n");
  try {
    const dec = new TextDecoder(); let buf = "";
    for await (const chunk of up.body) {
      buf += dec.decode(chunk, { stream: true }); const lines = buf.split("\n"); buf = lines.pop();
      for (const ln of lines) {
        if (!ln.startsWith("data:")) continue;
        let j; try { j = JSON.parse(ln.slice(5)); } catch { continue; }
        if (j.promptFeedback && j.promptFeedback.blockReason) { out("I can't help with that one."); continue; }
        for (const p of (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []) if (p.text) out(p.text);
      }
    }
  } catch (e) { /* stopped or dropped: just end the stream */ }
  res.write("data: [DONE]\n\n"); res.end();
}
