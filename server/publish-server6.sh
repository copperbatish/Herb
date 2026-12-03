#!/bin/bash
# Publishes server 6's current address (the Cloudflare quick tunnel on this VM) for the plant clones (Venus, Spruce, …).
# It writes https://github.com/copperbatish/plants-config/blob/main/server6.json whenever the address changes, so the clones
# never read anything of Herb's. It only reads the tunnel's address; it never restarts or touches cloudflared.
#
# Install (as root, once):
#   1. Make a fine-grained GitHub token with "Contents: Read and write" on copperbatish/plants-config only.
#   2. echo 'PLANTS_TOKEN=<that token>' > /etc/herb/plants.env && chmod 600 /etc/herb/plants.env
#   3. cp publish-server6.sh /usr/local/bin/ && chmod 755 /usr/local/bin/publish-server6.sh
#   4. Add a cron line:  * * * * * root /usr/local/bin/publish-server6.sh >/dev/null 2>&1   (to /etc/cron.d/herb-plants)
set -u
. /etc/herb/plants.env 2>/dev/null || { echo "no /etc/herb/plants.env"; exit 1; }
REPO=copperbatish/plants-config FILE=server6.json STATE=/var/lib/herb/server6.last
mkdir -p /var/lib/herb

# 1. the tunnel's address: cloudflared's own metrics endpoint first, then its log
url=""
for p in 20241 20242 20243 20244 20245; do
  h=$(curl -s -m 2 "http://127.0.0.1:$p/quicktunnel" | sed -n 's/.*"hostname":"\([^"]*\)".*/\1/p')
  [ -n "$h" ] && { url="https://$h"; break; }
done
if [ -z "$url" ]; then
  url=$(journalctl -u cloudflared --since "-7 days" --no-pager 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1)
fi
echo "$url" | grep -Eq '^https://[a-z0-9-]+\.trycloudflare\.com$' || { echo "tunnel address not found"; exit 1; }
[ "$(cat $STATE 2>/dev/null)" = "$url" ] && exit 0   # unchanged

# 2. write it to the clones' config repo
api="https://api.github.com/repos/$REPO/contents/$FILE"
sha=$(curl -s -H "Authorization: Bearer $PLANTS_TOKEN" "$api" | sed -n 's/^  "sha": "\([^"]*\)".*/\1/p' | head -1)
body=$(printf '{"url":"%s","updated":"%s"}\n' "$url" "$(date -u +%FT%TZ)" | base64 -w0)
data=$(printf '{"message":"server 6: %s","content":"%s"%s}' "$url" "$body" "${sha:+,\"sha\":\"$sha\"}")
code=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Authorization: Bearer $PLANTS_TOKEN" -H "Accept: application/vnd.github+json" "$api" -d "$data")
case $code in 200|201) echo "$url" > $STATE; echo "published $url";; *) echo "GitHub said $code"; exit 1;; esac
