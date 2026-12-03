#!/bin/bash
# Makes the Wisp VM (a) serve the Herb site from the GitHub repo, so the proxy apps get a real origin for their service worker, and
# (b) hand out short-lived TURN credentials at /api/turn instead of a password baked into the site. Run as root, after setup-wisp-oracle.sh:
#   sudo bash setup-herb-vm.sh your.domain.example        (e.g. 129-158-194-64.nip.io)
# Needs herb-turn.mjs next to this script. Safe to run twice. Rotates the TURN password: the old one stops working.
set -euo pipefail
cd "$(dirname "$0")"; DOMAIN="${1:?Usage: sudo bash setup-herb-vm.sh <domain>}"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
REPO=https://github.com/copperbatish/Herb.git

echo "== 1/5 site files from GitHub =="
dnf -y install git >/dev/null
[ -d /var/www/herb/.git ] || { mkdir -p /var/www; git clone --depth 1 "$REPO" /var/www/herb; }
cat > /etc/systemd/system/herb-site-sync.service <<'UNIT'
[Unit]
Description=Update the Herb site from GitHub
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'git -C /var/www/herb fetch -q --depth 1 origin main && git -C /var/www/herb reset -q --hard origin/main'
UNIT
cat > /etc/systemd/system/herb-site-sync.timer <<'UNIT'
[Unit]
Description=Update the Herb site every 5 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload; systemctl enable --now herb-site-sync.timer
restorecon -R /var/www/herb 2>/dev/null || true

echo "== 2/5 TURN secret (rotates the old password) =="
install -d -m 0750 -o root -g wisp /etc/herb
if ! grep -q '^TURN_SECRET=' /etc/herb/turn.env 2>/dev/null; then
  printf 'TURN_SECRET=%s\nTURN_URLS=turn:%s:3478?transport=udp,turn:%s:3478?transport=tcp,turns:%s:5349?transport=tcp\n' "$(openssl rand -hex 32)" "$DOMAIN" "$DOMAIN" "$DOMAIN" > /etc/herb/turn.env
  chown root:wisp /etc/herb/turn.env; chmod 0640 /etc/herb/turn.env
fi
SECRET=$(grep '^TURN_SECRET=' /etc/herb/turn.env | cut -d= -f2-)
CONF=/etc/coturn/turnserver.conf; [ -f "$CONF" ] || CONF=/etc/turnserver.conf
if [ -f "$CONF" ]; then
  cp "$CONF" "$CONF.before-rest-auth"
  sed -i -e '/^[[:space:]]*user=/d' -e '/^[[:space:]]*use-auth-secret/d' -e '/^[[:space:]]*static-auth-secret=/d' "$CONF"
  grep -q '^[[:space:]]*lt-cred-mech' "$CONF" || echo 'lt-cred-mech' >> "$CONF"
  printf 'use-auth-secret\nstatic-auth-secret=%s\n' "$SECRET" >> "$CONF"
  systemctl restart coturn && echo "coturn restarted with REST-style credentials ($CONF)"
else echo "WARNING: coturn config not found; set 'use-auth-secret' and 'static-auth-secret' (value in /etc/herb/turn.env) yourself."; fi

echo "== 3/5 /api/turn route =="
install -o wisp -g wisp -m 0644 herb-turn.mjs /opt/wisp/herb-turn.mjs; restorecon /opt/wisp/herb-turn.mjs 2>/dev/null || true
if ! grep -q herb-turn /opt/wisp/server.mjs; then
  cp /opt/wisp/server.mjs /opt/wisp/server.mjs.before-herb-turn
  python3 - <<'PY'
p='/opt/wisp/server.mjs'; s=open(p).read()
s=s.replace('import http from "node:http";','import http from "node:http";\nimport { handleTurn } from "./herb-turn.mjs";',1)
s=s.replace('  res.writeHead(200); res.end("ok");','  if ((req.url || "").split("?")[0] === "/api/turn") return handleTurn(req, res);\n  res.writeHead(200); res.end("ok");',1)
open(p,'w').write(s)
PY
  grep -q handleTurn /opt/wisp/server.mjs || { echo "Could not patch server.mjs; restore server.mjs.before-herb-turn"; exit 1; }
fi
grep -q 'herb/turn.env' /etc/systemd/system/wisp.service || sed -i 's|^ExecStart=|EnvironmentFile=-/etc/herb/turn.env\nExecStart=|' /etc/systemd/system/wisp.service

echo "== 4/5 Caddy: /api/turn + the site =="
cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-herb-site
python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
if '/api/turn' not in s:
  s=s.replace('  handle /wisp/* {','  handle /api/turn {\n    reverse_proxy 127.0.0.1:6001\n  }\n  handle /wisp/* {',1)
site='''  handle {
    root * /var/www/herb
    encode gzip
    header {
      Cross-Origin-Opener-Policy same-origin
      Cross-Origin-Embedder-Policy credentialless
      Cross-Origin-Resource-Policy cross-origin
      Access-Control-Allow-Origin *
    }
    header /uv/* Service-Worker-Allowed /
    header /uv/* Cache-Control no-cache
    @fresh path *.html *.js *.mjs *.css *.json
    header @fresh Cache-Control no-cache
    file_server
  }'''
old='  handle {\n    respond "ok" 200\n  }'
if old in s: s=s.replace(old,site,1)
elif '/var/www/herb' not in s: print('WARNING: could not find the catch-all block in the Caddyfile; add the site block by hand')
open(p,'w').write(s)
PY
caddy validate --config /etc/caddy/Caddyfile >/dev/null

echo "== 5/5 restart =="
systemctl daemon-reload; systemctl restart wisp; systemctl reload caddy; sleep 1
echo "wisp: $(systemctl is-active wisp)   site: $(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/index.html")   turn api: $(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/api/turn")"
echo "Done. The old TURN password no longer works."
