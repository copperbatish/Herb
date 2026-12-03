#!/bin/bash
# Herb Wisp server setup for Oracle Linux 9 / RHEL-family (dnf + firewalld + SELinux).
# Usage (as root):  sudo bash setup-wisp-oracle.sh your.domain.example
set -euo pipefail
DOMAIN="${1:?Usage: sudo bash setup-wisp-oracle.sh <domain>}"
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }

echo "== 1/6 Node 20 =="
dnf -y module reset nodejs >/dev/null 2>&1 || true
dnf -y module enable nodejs:20
dnf -y install nodejs npm dnf-plugins-core

echo "== 2/6 Wisp server =="
id wisp >/dev/null 2>&1 || useradd --system --no-create-home --shell /sbin/nologin wisp
mkdir -p /opt/wisp && cd /opt/wisp
[ -f package.json ] || npm init -y >/dev/null
npm install @mercuryworkshop/wisp-js
cat > server.mjs <<'JS'
import http from "node:http";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
// Block access to this VM's own/private networks (SSRF protection).
wisp.options.allow_loopback_ips = false;
wisp.options.allow_private_ips = false;
const srv = http.createServer((req, res) => { res.writeHead(200); res.end("ok"); });
srv.on("upgrade", (req, socket, head) => wisp.routeRequest(req, socket, head));
srv.listen(6001, "127.0.0.1", () => console.log("wisp listening on 127.0.0.1:6001"));
JS
chown -R wisp:wisp /opt/wisp
restorecon -R /opt/wisp 2>/dev/null || true

echo "== 3/6 systemd service =="
cat > /etc/systemd/system/wisp.service <<'UNIT'
[Unit]
Description=Herb Wisp server
After=network.target
[Service]
User=wisp
WorkingDirectory=/opt/wisp
ExecStart=/usr/bin/node --max-old-space-size=384 server.mjs
Restart=always
RestartSec=2
MemoryHigh=450M
MemoryMax=550M
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now wisp

echo "== 4/6 Caddy (auto HTTPS) =="
if ! command -v caddy >/dev/null; then
  dnf -y copr enable @caddy/caddy
  dnf -y install caddy
fi
setsebool -P httpd_can_network_connect 1 2>/dev/null || true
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
systemctl enable --now caddy && systemctl restart caddy

echo "== 5/6 firewalld =="
firewall-cmd --permanent --add-service=http --add-service=https
firewall-cmd --reload

echo "== 6/6 done =="
echo "Wisp URL:  wss://$DOMAIN/wisp/"
