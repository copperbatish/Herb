#!/bin/bash
# Adds the Herb AI route to the Wisp server on the Oracle VM. Run as root:  sudo bash setup-herb-ai.sh
# Needs herb-ai.mjs next to this script. Does NOT ask for or store your API key: you add it with the command printed at the end.
set -euo pipefail
cd "$(dirname "$0")"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
install -o wisp -g wisp -m 0644 herb-ai.mjs /opt/wisp/herb-ai.mjs
restorecon /opt/wisp/herb-ai.mjs 2>/dev/null || true
# 1) server.mjs: import the handler and route /api/herb-ai to it (idempotent)
if ! grep -q herb-ai /opt/wisp/server.mjs; then
  cp /opt/wisp/server.mjs /opt/wisp/server.mjs.before-herb-ai
  python3 - <<'PY'
p='/opt/wisp/server.mjs'; s=open(p).read()
s=s.replace('import http from "node:http";','import http from "node:http";\nimport { handleHerbAi } from "./herb-ai.mjs";',1)
s=s.replace('http.createServer((req, res) => { res.writeHead(200); res.end("ok"); });','http.createServer((req, res) => {\n  if ((req.url || "").split("?")[0] === "/api/herb-ai") return handleHerbAi(req, res);\n  res.writeHead(200); res.end("ok");\n});',1)
open(p,'w').write(s)
PY
fi
# 2) key file (empty placeholder, readable only by root + the service), loaded by systemd
install -d -m 0750 -o root -g wisp /etc/herb
[ -f /etc/herb/ai.env ] || { printf 'OPENROUTER_API_KEY=\n' > /etc/herb/ai.env; chown root:wisp /etc/herb/ai.env; chmod 0640 /etc/herb/ai.env; }
if ! grep -q EnvironmentFile /etc/systemd/system/wisp.service; then
  sed -i 's|^ExecStart=|EnvironmentFile=-/etc/herb/ai.env\nExecStart=|' /etc/systemd/system/wisp.service
fi
# 3) Caddy: send /api/herb-ai to the server, unbuffered so tokens stream (idempotent)
if ! grep -q herb-ai /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-herb-ai
  python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
s=s.replace('  handle /wisp/* {','  handle /api/herb-ai {\n    reverse_proxy 127.0.0.1:6001 {\n      flush_interval -1\n    }\n  }\n  handle /wisp/* {',1)
open(p,'w').write(s)
PY
fi
caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl daemon-reload; systemctl restart wisp; systemctl reload caddy
sleep 1; systemctl is-active wisp
echo "Done. Add your key with:  sudo sh -c 'read -rsp \"OpenRouter key: \" k; echo; printf \"OPENROUTER_API_KEY=%s\\n\" \"\$k\" > /etc/herb/ai.env' && sudo systemctl restart wisp"
