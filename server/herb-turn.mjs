// Mints short-lived TURN credentials (coturn "REST API" auth). The long-term secret lives only in the TURN_SECRET env var on this VM;
// the browser gets a username (expiry timestamp) and a credential (HMAC of it) that stop working after an hour.
import crypto from "node:crypto";
const hits = new Map(), TTL = 28800;
export function handleTurn(req, res) {
  const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "cross-origin" };
  if (req.method === "OPTIONS") { res.writeHead(204, h); return res.end(); }
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").split(",")[0].trim(), now = Date.now();
  const mine = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (mine.length >= 20) { res.writeHead(429, h); return res.end("slow down"); }
  mine.push(now); hits.set(ip, mine); if (hits.size > 5000) hits.clear();
  const secret = process.env.TURN_SECRET || "", urls = (process.env.TURN_URLS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!secret || !urls.length) { res.writeHead(503, h); return res.end("turn not configured"); }
  const username = Math.floor(now / 1000) + TTL + ":herb";
  const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
  res.writeHead(200, { ...h, "Content-Type": "application/json" });
  res.end(JSON.stringify({ urls, username, credential, ttl: TTL }));
}
