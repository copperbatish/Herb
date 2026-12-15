#!/bin/bash
# Installs Microsoft Dev Tunnels (devtunnel) on the Oracle VM and sets up herb-devtunnel.service.
# Gives Herb a Microsoft-hosted *.devtunnels.ms front door (HTTP + WebSockets, ~5 GB/mo free).
#
# One-time login (run as opc, before running this script with sudo):
#   curl -sL https://aka.ms/DevTunnelCliInstall | bash
#   ~/.local/bin/devtunnel user login -g -d    # GitHub device-code login (gives you a code to enter at github.com/login/device)
#   ~/.local/bin/devtunnel create herb-door --allow-anonymous
#   ~/.local/bin/devtunnel port create herb-door -p 443 --protocol https
#
# Then install the systemd service:
#   sudo bash /var/www/herb/server/setup-devtunnel.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)"; exit 1; }

BIN=""
for p in /usr/local/bin/devtunnel /home/opc/.local/bin/devtunnel /home/opc/bin/devtunnel; do
  [ -x "$p" ] && { BIN="$p"; break; }
done
[ -n "$BIN" ] || { echo "devtunnel binary not found. Install it first as opc: curl -sL https://aka.ms/DevTunnelCliInstall | bash"; exit 1; }

cat > /etc/systemd/system/herb-devtunnel.service <<UNIT
[Unit]
Description=Herb Microsoft Dev Tunnel to Caddy
After=network-online.target caddy.service wisp.service
Wants=network-online.target

[Service]
User=opc
WorkingDirectory=/home/opc
Environment=HOME=/home/opc
Environment=XDG_DATA_HOME=/home/opc/.local/share
Environment=XDG_CONFIG_HOME=/home/opc/.config
Environment=DOTNET_BUNDLE_EXTRACT_BASE_DIR=/tmp/devtunnel-extract
ExecStart=${BIN} host herb-door --allow-anonymous
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT

restorecon /etc/systemd/system/herb-devtunnel.service 2>/dev/null || true
systemctl daemon-reload
systemctl enable --now herb-devtunnel.service
echo "herb-devtunnel.service started. Check its URL with: journalctl -u herb-devtunnel -n 30 --no-pager"
