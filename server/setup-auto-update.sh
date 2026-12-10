#!/bin/bash
# Herb auto-update for the VM. Run once, as root, on the VM:
#   sudo bash /var/www/herb/server/setup-auto-update.sh
# After that the VM checks GitHub every minute and puts new commits on the live site by itself:
#   * site files: /var/www/herb follows GitHub's main branch exactly (same as before, just every 1 min instead of 5)
#   * VM services: if a commit changes a server/*.mjs file the VM runs (in /opt/wisp), it's syntax-checked, installed, and wisp restarts
#   * /deployed.json on the site says which commit is live and when it landed (handy for "did my commit go live yet?")
#   * the site stops serving its .git folder (it's a public repo anyway, but nobody needs to browse our plumbing)
# Safe to run twice. Undo: systemctl disable --now herb-site-sync.timer
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)"; exit 1; }
[ -d /var/www/herb/.git ] || { echo "/var/www/herb isn't a git checkout. Run setup-herb-vm.sh first."; exit 1; }

echo "== 1/3 the updater =="
# Lives outside the repo on purpose: if a commit ever breaks something in the repo, the updater still works and pulls the fix.
# (A self-updating updater that can update itself into a brick is a horror movie we're not filming.)
cat > /usr/local/bin/herb-sync <<'SYNC'
#!/bin/bash
# Pulls GitHub's main into /var/www/herb. Run by herb-site-sync.timer every minute. Log: journalctl -u herb-site-sync
set -uo pipefail
R=/var/www/herb; cd "$R" || exit 1
OLD=$(git rev-parse HEAD 2>/dev/null || echo none)
git fetch -q --depth 1 origin main || { echo "fetch failed (GitHub unreachable?), trying again next minute"; exit 0; }
NEW=$(git rev-parse origin/main)
if [ "$OLD" != "$NEW" ]; then
  git reset -q --hard origin/main
  restorecon -R "$R" 2>/dev/null || true
  echo "updated ${OLD:0:7} -> ${NEW:0:7}: $(git log -1 --format=%s | cut -c1-120)"
  # VM services: only files that are already installed in /opt/wisp, only when they changed, only if Node can parse them
  RESTART=0
  for f in "$R"/server/*.mjs; do
    b=$(basename "$f"); [ -f "/opt/wisp/$b" ] || continue
    cmp -s "$f" "/opt/wisp/$b" && continue
    if node --check "$f" 2>/dev/null; then install -o wisp -g wisp -m 0644 "$f" "/opt/wisp/$b"; restorecon "/opt/wisp/$b" 2>/dev/null || true; RESTART=1; echo "service file updated: $b"
    else echo "SKIPPED $b: it doesn't parse, keeping the old one running"; fi
  done
  [ "$RESTART" = 1 ] && systemctl restart wisp && echo "wisp restarted: $(systemctl is-active wisp)"
fi
# what's live, for humans and scripts (untracked file, so the reset above leaves it alone)
[ -f "$R/deployed.json" ] && grep -q "\"$NEW\"" "$R/deployed.json" || \
  printf '{"commit":"%s","message":%s,"deployed":"%s"}\n' "$NEW" "$(git log -1 --format=%s | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read().strip()))')" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$R/deployed.json"
exit 0
SYNC
chmod 0755 /usr/local/bin/herb-sync

cat > /etc/systemd/system/herb-site-sync.service <<'UNIT'
[Unit]
Description=Update the Herb site (and its VM services) from GitHub
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/bin/herb-sync
UNIT
cat > /etc/systemd/system/herb-site-sync.timer <<'UNIT'
[Unit]
Description=Check GitHub for Herb updates every minute
[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload; systemctl enable --now herb-site-sync.timer; systemctl start herb-site-sync.service

echo "== 2/3 stop serving .git =="
CF=/etc/caddy/Caddyfile
if ! grep -q 'herb-no-git' "$CF"; then
  cp "$CF" "$CF.before-auto-update"
  python3 - <<'PY'
p='/etc/caddy/Caddyfile'; s=open(p).read()
a='    root * /var/www/herb\n'
if a in s: s=s.replace(a, a+'    @herbnogit path /.git /.git/*   # herb-no-git\n    respond @herbnogit 404\n', 1)
else: print('WARNING: site block not found in the Caddyfile; .git is still served')
open(p,'w').write(s)
PY
  if caddy validate --config "$CF" >/dev/null 2>&1; then systemctl reload caddy; else echo "Caddyfile didn't validate, putting the old one back"; cp "$CF.before-auto-update" "$CF"; fi
fi

echo "== 3/3 check =="
sleep 2
echo "timer: $(systemctl is-active herb-site-sync.timer)   next check: $(systemctl list-timers herb-site-sync.timer --no-pager | sed -n 2p | awk '{print $1, $2, $3}')"
echo "live commit: $(cat /var/www/herb/deployed.json 2>/dev/null)"
echo "Done. Commits on GitHub's main now go live within about a minute."
