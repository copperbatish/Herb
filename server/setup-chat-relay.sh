#!/bin/bash
# Adds the CopperChat / CopperMessage fast relay (/api/chat/*) to the Wisp server on the Oracle VM. Run as root, from the synced site copy:
#   sudo bash /var/www/herb/server/setup-chat-relay.sh
# Safe to run twice. Restarts only the wisp service (a second of proxy downtime). It never touches cloudflared, so the tunnel address stays.
set -euo pipefail
cd "$(dirname "$0")"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
install -o wisp -g wisp -m 0644 chat-relay.mjs /opt/wisp/chat-relay.mjs
restorecon /opt/wisp/chat-relay.mjs 2>/dev/null || true
# 1) server.mjs: import the handler and route /api/chat/* to it (idempotent)
if ! grep -q chat-relay /opt/wisp/server.mjs; then
  cp /opt/wisp/server.mjs /opt/wisp/server.mjs.before-chat-relay
  python3 - <<'PY'
p='/opt/wisp/server.mjs'; s=open(p).read()
s=s.replace('import http from "node:http";','import http from "node:http";\nimport { handleChatRelay } from "./chat-relay.mjs";',1)
s=s.replace('  res.writeHead(200); res.end("ok");','  if ((req.url || "").startsWith("/api/chat/")) return handleChatRelay(req, res);\n  res.writeHead(200); res.end("ok");',1)
open(p,'w').write(s)
PY
  grep -q handleChatRelay /opt/wisp/server.mjs || { echo "Could not patch server.mjs; restore server.mjs.before-chat-relay"; exit 1; }
fi
# 2) Caddy: send /api/chat/* to the server, unbuffered so messages stream straight through (idempotent, every site block)
if ! grep -q '/api/chat/' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-chat-relay
  python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
s=s.replace('  handle /wisp/* {','  handle /api/chat/* {\n    reverse_proxy 127.0.0.1:6001 {\n      flush_interval -1\n    }\n  }\n  handle /wisp/* {')
open(p,'w').write(s)
PY
fi
caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl restart wisp; systemctl reload caddy
sleep 1; systemctl is-active wisp
code=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS http://127.0.0.1:6001/api/chat/send || true)
echo "Chat relay installed (local check: HTTP $code, expect 204)."
