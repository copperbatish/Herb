#!/bin/bash
# Runs the Among Us clone's server (Node + Socket.IO, MIT licence, from github.com/arizkhalid/among-us-clone) on the Oracle VM and routes its calls through Caddy.
#   sudo bash /var/www/herb/server/setup-among-us.sh        (safe to run again; also how to update the server's files)
# The game page itself is a normal Herb app at /apps/among-us/ and arrives with the usual GitHub sync. Doesn't touch wisp or the tunnels.
set -euo pipefail
cd "$(dirname "$0")"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
install -d -o wisp -g wisp -m 0755 /opt/among-us
rsync -a --delete --exclude node_modules among-us/ /opt/among-us/
chown -R wisp:wisp /opt/among-us
( cd /opt/among-us && npm ci --omit=dev --no-audit --no-fund --loglevel=error --cache /tmp/herb-npm-cache )   # as root (the wisp user has no home folder for npm's cache)
rm -rf /tmp/herb-npm-cache; chown -R wisp:wisp /opt/among-us
restorecon -R /opt/among-us 2>/dev/null || true
node --check /opt/among-us/src/server.js
cat > /etc/systemd/system/among-us.service <<'UNIT'
[Unit]
Description=Among Us clone server
After=network-online.target
[Service]
User=wisp
WorkingDirectory=/opt/among-us
Environment=PORT=6003
Environment=ALLOWED_ORIGIN=*
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
MemoryMax=160M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable --now among-us.service >/dev/null 2>&1; systemctl restart among-us.service
# Caddy: send the game's calls (/rooms, /player/room, /isImposter, /socket.io) to it. Backs up the Caddyfile and puts it back if Caddy doesn't like the change.
if ! grep -q 'among-us' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-among-us
  python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
a='  handle /api/chat/* {'
assert a in s, 'no /api/chat/* block to anchor on'
s=s.replace(a,'  @among-us path /rooms /rooms/* /player/room/* /isImposter /isImposter/* /socket.io/*\n  handle @among-us {\n    reverse_proxy 127.0.0.1:6003\n  }\n'+a)
open(p,'w').write(s)
PY
  if caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then systemctl reload caddy; else cp /etc/caddy/Caddyfile.before-among-us /etc/caddy/Caddyfile; echo "Caddy rejected the change; put the old one back"; exit 1; fi
fi
sleep 2; systemctl is-active among-us; curl -s -o /dev/null -w "server answers locally: HTTP %{http_code}\n" http://127.0.0.1:6003/rooms
