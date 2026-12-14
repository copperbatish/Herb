#!/bin/bash
# Adds extra Cloudflare quick tunnels next to the original (herb-tunnel): herb-tunnel2 .. herb-tunnelN, same settings (to Caddy on 443).
#   sudo bash /var/www/herb/server/setup-extra-tunnels.sh        # makes tunnels 2..5
#   sudo bash /var/www/herb/server/setup-extra-tunnels.sh 7      # makes tunnels 2..7
# Safe to run twice: tunnels that already exist are left completely alone (never restarted: a quick tunnel gets a new address on every restart).
# Each tunnel costs about 20-30 MB of memory; this VM is small, so go easy.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
N=${1:-5}
for i in $(seq 2 "$N"); do
  U=/etc/systemd/system/herb-tunnel$i.service
  if [ -f "$U" ]; then echo "herb-tunnel$i exists, leaving it alone"; continue; fi
  cat > "$U" <<UNIT
[Unit]
Description=Herb Cloudflare quick tunnel $i to Wisp
After=network-online.target wisp.service
Wants=network-online.target
[Service]
User=nobody
ExecStart=/usr/local/bin/cloudflared tunnel --no-autoupdate --url https://127.0.0.1:443 --http-host-header 129-158-194-64.nip.io --origin-server-name 129-158-194-64.nip.io
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
  restorecon "$U" 2>/dev/null || true
  systemctl daemon-reload; systemctl enable --now "herb-tunnel$i.service" >/dev/null 2>&1; echo "started herb-tunnel$i"
  sleep 4   # Cloudflare rate-limits how fast new quick tunnels can be made, so no stampede
done
