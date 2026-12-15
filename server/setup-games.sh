#!/bin/bash
# Puts Herb's game files on the VM so /games/<file> works through every tunnel. They live in the Herb-games-1/2/3 GitHub repos (about 1.4 GB),
# not in the Herb repo, and jsDelivr won't serve files over 20 MB (Bloons TD 5), so the VM serves them itself.
#   sudo bash /var/www/herb/server/setup-games.sh        (safe to run again: it just refreshes the files)
# Streams each repo as a tarball straight to disk (no git clone: this VM has very little free memory). Doesn't touch wisp, Caddy or the tunnels.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
DEST=/var/www/herb/games; mkdir -p "$DEST"
for n in 1 2 3; do
  echo "== Herb-games-$n"
  nice -n 15 curl -fsSL --retry 3 "https://codeload.github.com/copperbatish/Herb-games-$n/tar.gz/refs/heads/main" \
    | nice -n 15 tar -xz -C "$DEST" --strip-components=2 --wildcards --exclude='*/games/games.json' --exclude='*/games/genres.json' --exclude='*/games/icons/*' '*/games/*'
done
restorecon -R "$DEST" 2>/dev/null || true
echo "done: $(ls "$DEST" | grep -c '\.html$') game files, $(du -sh "$DEST" | cut -f1)"
