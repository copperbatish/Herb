#!/bin/bash
# Herb Wisp server setup for a 1 GB Debian/Ubuntu VM.
# Usage (on the VM, as root):  sudo bash setup-wisp.sh wisp.yourdomain.com
# Result: wss://wisp.yourdomain.com/wisp/   (paste into Herb → Settings → Proxy)
set -euo pipefail
DOMAIN="${1:?Usage: sudo bash setup-wisp.sh <domain-pointing-at-this-vm>}"
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

echo "== 1/6 swap (2G) =="
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== 2/6 Node 20 =="
apt-get update -y && apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs
fi

echo "== 3/6 Wisp server =="
useradd --system --no-create-home --shell /usr/sbin/nologin wisp 2>/dev/null || true
mkdir -p /opt/wisp && cd /opt/wisp
[ -f package.json ] || npm init -y >/dev/null
npm install @mercuryworkshop/wisp-js
cat > server.mjs <<'JS'
import http from "node:http";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
// Don't let users reach this VM's own network (SSRF protection).
wisp.options.allow_loopback_ips = false;
wisp.options.allow_private_ips = false;
const srv = http.createServer((req, res) => { res.writeHead(200); res.end("ok"); });
srv.on("upgrade", (req, socket, head) => wisp.routeRequest(req, socket, head));
srv.listen(6001, "127.0.0.1", () => console.log("wisp listening on 127.0.0.1:6001"));
JS
chown -R wisp:wisp /opt/wisp

echo "== 4/6 systemd service (memory-capped, auto-restart) =="
cat > /etc/systemd/system/wisp.service <<'UNIT'
[Unit]
Description=Herb Wisp server
After=network.target
[Service]
User=wisp
WorkingDirectory=/opt/wisp
ExecStart=/usr/bin/node --max-old-space-size=512 server.mjs
Restart=always
RestartSec=2
MemoryHigh=700M
MemoryMax=800M
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now wisp

echo "== 5/6 Caddy (automatic HTTPS) =="
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
  handle /wisp/* {
    reverse_proxy 127.0.0.1:6001
  }
  handle {
    respond "ok" 200
  }
}
CADDY
systemctl restart caddy

echo "== 6/6 firewall =="
if command -v ufw >/dev/null; then ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; yes | ufw enable || true; fi

echo
echo "Done. Wisp URL:  wss://$DOMAIN/wisp/"
echo "Check:  systemctl status wisp caddy   |   journalctl -u wisp -f"
