# How to commit to Herb (and get it on the live site)

Short version: **commit to `main`, wait about a minute, it's live.** No deploy button, no ritual sacrifice.

The Herb server (the VM behind the tunnel) checks this repo every minute. When `main` has a new commit, it copies it onto the
live site by itself. jsDelivr picks it up too (see "jsDelivr" below).

## Three ways to commit

### 1. On github.com (easiest, nothing to install)
1. Open the file you want to change, e.g. `apps/settings.html`.
2. Click the **pencil** (Edit this file).
3. Make your change.
4. Click **Commit changes…**, write a short message saying what you changed ("Fix the Games search box"), keep **Commit directly to the `main` branch**, and click **Commit changes**.

New file: **Add file → Create new file** (or **Upload files**), same commit step at the end.

### 2. GitHub Desktop (good for changing lots of files)
1. **File → Clone repository → copperbatish/Herb**.
2. Edit the files in any editor.
3. In GitHub Desktop: write a summary at the bottom left, click **Commit to main**, then **Push origin**.

### 3. Command line
```bash
git clone https://github.com/copperbatish/Herb.git
cd Herb
# ...edit files...
git add -A
git commit -m "Say what you changed"
git push origin main
```
If the push is rejected because someone else pushed first: `git pull --rebase origin main`, then push again.

## Did it go live?
- Open **`<herb address>/deployed.json`**. It shows the commit that's live, its message and when it landed. When it shows your commit, you're live.
- Then reload Herb. (When the bundles were rebuilt too, open copies of Herb show an **Update** badge by themselves.)
- Nothing after ~2 minutes? The VM may be busy or GitHub unreachable from it; it just tries again the next minute.

## What updates where
| You changed | What happens |
|---|---|
| Any site file (`apps/`, `js/`, `css/`, `games/`, `index.html`…) | Live on the Herb server within ~1 minute |
| `server/*.mjs` that the VM runs (Herb AI, chat relay, TURN…) | VM checks it parses, installs it and restarts the proxy (a 1–2 second blip). If it doesn't parse, the old one keeps running |
| `js/` or `css/` used by the jsDelivr/single-file versions | Also rebuild the bundles (next section), or those versions keep the old code |

## Rebuilding the bundles (only for the jsDelivr / single-file versions)
`dist/herb.js`, `dist/herb.css`, `single/`, `dist-single/` and `lite.html` are **built** from the normal files. The live Herb site
doesn't need them, but `herb.svg`, `herb-lite.svg`, `dist/herb-jsdelivr.html` and the single-file Herb do. After changing `index.html`,
`js/` or `css/`, run this (needs [Node.js](https://nodejs.org)) and commit the results along with your change:

```bash
node scripts/build-lite.js
node scripts/build-launcher.js
node scripts/build-single.js --publish
```

## jsDelivr
jsDelivr can keep an old copy of `@main` for a while. The launchers ask GitHub for the newest commit and load that exact version,
so they usually update straight away. To force it, open `https://purge.jsdelivr.net/gh/copperbatish/Herb@main/dist/herb.js`
(swap in whichever file).

## Please don't
- **Commit passwords, API keys or tokens.** This repo is public. GitHub will block some of these, but not all.
- **Force-push to `main`** (`git push -f`). It can wipe out other people's commits, and the live site follows whatever `main` says.
- **Commit huge files.** GitHub refuses anything over 100 MB, and every file here gets downloaded by the server.

## For whoever runs the VM
Auto-update is installed by `server/setup-auto-update.sh` (once, as root: `sudo bash /var/www/herb/server/setup-auto-update.sh`).
- **Log:** `journalctl -u herb-site-sync -n 50`
- **Check now:** `sudo systemctl start herb-site-sync`
- **Pause it:** `sudo systemctl disable --now herb-site-sync.timer`
- **Service files:** only `server/*.mjs` files that are in this repo *and* already installed in `/opt/wisp` get auto-updated. Right now that's `chat-relay.mjs`. `herb-ai.mjs`, `herb-cloud.mjs` and `herb-turn.mjs` live only on the VM, so the updater leaves them alone until someone commits them here.
