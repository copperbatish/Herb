#!/bin/bash
# Installs the service that publishes every quick tunnel's address to /var/www/herb/tunnels.json (the site reads it). Run as root from the synced site copy:
#   sudo bash /var/www/herb/server/setup-tunnels-pub.sh
# Safe to run twice. Doesn't touch the tunnels, wisp, Caddy or the old publisher (herb-tunnel-pub).
set -euo pipefail
cd "$(dirname "$0")"; [ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
install -d -m 0755 /opt/herb-tunnel
install -m 0644 tunnels-pub.mjs /opt/herb-tunnel/tunnels-pub.mjs
restorecon -R /opt/herb-tunnel 2>/dev/null || true
node --check /opt/herb-tunnel/tunnels-pub.mjs
cat > /etc/systemd/system/herb-tunnels-pub.service <<'UNIT'
[Unit]
Description=Publish all Herb tunnel addresses (tunnels.json)
After=herb-tunnel.service herb-tunnel2.service
[Service]
ExecStart=/usr/bin/node /opt/herb-tunnel/tunnels-pub.mjs
Restart=always
RestartSec=10
ProtectSystem=strict
ReadWritePaths=/var/www/herb
ProtectHome=true
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable --now herb-tunnels-pub.service >/dev/null 2>&1; systemctl restart herb-tunnels-pub.service
for i in 1 2 3 4 5 6; do [ -s /var/www/herb/tunnels.json ] && break; sleep 2; done
echo "---"; cat /var/www/herb/tunnels.json 2>/dev/null || echo "(no file yet; check: journalctl -u herb-tunnels-pub)"
