#!/bin/bash
# Lets the site open pages without ".html": /apps/coppermessage works as well as /apps/coppermessage.html (old .html links keep working).
# One line in the Caddy site block (try_files). Run as root from the synced site copy:  sudo bash /var/www/herb/server/setup-clean-urls.sh
# Safe to run twice. Checks the config before reloading and puts the old one back if Caddy doesn't like it. Never touches wisp or the tunnel.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
F=/etc/caddy/Caddyfile
if grep -q 'try_files {path} {path}.html' "$F"; then echo "Already set up."; exit 0; fi
cp "$F" "$F.before-clean-urls"
python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
a='    file_server\n'
assert a in s, 'no file_server line found'
s=s.replace(a,'    try_files {path} {path}.html   # clean-urls\n'+a,1)
open(p,'w').write(s)
PY
if caddy validate --config "$F" >/dev/null 2>&1; then systemctl reload caddy; echo "Clean URLs on."; else cp "$F.before-clean-urls" "$F"; echo "Caddy rejected it; put the old config back."; exit 1; fi
