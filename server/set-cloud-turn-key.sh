#!/bin/bash
# Stores your Cloudflare Realtime TURN key on the VM. Run it YOURSELF over SSH so the secret never goes through a chat:
#   ssh -i <key> opc@<vm> 'sudo bash set-cloud-turn-key.sh'     (-t is added automatically below if needed)
# Get the key in the Cloudflare dashboard: Realtime -> TURN -> Create. You need the Key ID and the API token it shows once.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
read -r -p "TURN key ID: " KID
read -r -s -p "TURN key API token (typing is hidden): " KTOK; echo
[ -n "$KID" ] && [ -n "$KTOK" ] || { echo "Both are required."; exit 1; }
install -d -m 0750 -o root -g wisp /etc/herb
OLD=$(grep -v -E '^(CF_TURN_KEY_ID|CF_TURN_KEY_TOKEN)=' /etc/herb/cloud.env 2>/dev/null || true)
umask 077; { [ -n "$OLD" ] && echo "$OLD"; echo "CF_TURN_KEY_ID=$KID"; echo "CF_TURN_KEY_TOKEN=$KTOK"; } > /etc/herb/cloud.env.new
chown root:wisp /etc/herb/cloud.env.new; chmod 0640 /etc/herb/cloud.env.new; mv /etc/herb/cloud.env.new /etc/herb/cloud.env
systemctl restart wisp && sleep 1 && systemctl is-active wisp && echo "Saved. Cloud gaming stays OFF until an admin switches it on in Admin > Cloud gaming."
