#!/bin/bash
# Adds the Messages copies service (/api/copies/*) to the Wisp server on the Oracle VM. Run as root, from the synced site copy:
#   sudo bash /var/www/herb/server/setup-copies.sh
# Safe to run twice. Restarts only the wisp service (a second of proxy downtime). It never touches cloudflared, so the tunnel address stays.
# After this, GitHub pushes of server/copies.mjs update it by themselves (herb-sync restarts wisp when the file changed and still parses).
set -euo pipefail
cd "$(dirname "$0")"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
install -o wisp -g wisp -m 0644 copies.mjs /opt/wisp/copies.mjs
restorecon /opt/wisp/copies.mjs 2>/dev/null || true
# where the little database lives (one JSON file); owned by wisp so the service can write it
install -d -o wisp -g wisp -m 0750 /opt/wisp/copies-data
restorecon -R /opt/wisp/copies-data 2>/dev/null || true
# 1) server.mjs: import the handler and route /api/copies/* to it (idempotent)
if ! grep -q copies.mjs /opt/wisp/server.mjs; then
  cp /opt/wisp/server.mjs /opt/wisp/server.mjs.before-copies
  python3 - <<'PY'
p='/opt/wisp/server.mjs'; s=open(p).read()
s=s.replace('import http from "node:http";','import http from "node:http";\nimport { handleCopies } from "./copies.mjs";',1)
route='  if ((req.url || "").startsWith("/api/copies/")) return handleCopies(req, res);\n'
anchor='  if ((req.url || "").startsWith("/api/chat/"))'
s=s.replace(anchor, route+anchor,1) if anchor in s else s.replace('  res.writeHead(200); res.end("ok");', route+'  res.writeHead(200); res.end("ok");',1)
open(p,'w').write(s)
PY
  grep -q handleCopies /opt/wisp/server.mjs || { echo "Could not patch server.mjs; restore server.mjs.before-copies"; exit 1; }
fi
# 2) Caddy: send /api/copies/* to the server (idempotent, every site block that already forwards /api/chat/*)
if ! grep -q '/api/copies/' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-copies
  python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
s=s.replace('  handle /api/chat/* {','  handle /api/copies/* {\n    reverse_proxy 127.0.0.1:6001\n  }\n  handle /api/chat/* {')
open(p,'w').write(s)
PY
fi
caddy validate --config /etc/caddy/Caddyfile >/dev/null
node --check /opt/wisp/copies.mjs
systemctl restart wisp; systemctl reload caddy
sleep 1; systemctl is-active wisp
code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:6001/api/copies/info?id=none || true)
echo "Copies service installed (local check: HTTP $code, expect 200)."
