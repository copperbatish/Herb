# Herb desktop icons 🎨

One folder per app. Drop your icon in the app's folder and Herb uses it everywhere in Desktop mode
(Dock, desktop, Launchpad, menu bar), and in Standard and iPad mode too.

## How to add one
1. Draw it at **1024 × 1024**. PNG is best (SVG and WebP work too).
2. Name it **`icon.png`** and put it in the app's folder, e.g. `icons/desktop/browser/icon.png`.
   - Upload straight on GitHub: open the folder → **Add file → Upload files**.
3. Commit. A GitHub Action updates `icons.json` by itself, and Herb picks the icon up within a couple of minutes.

## Shapes
- **`icon.png`**: draw a full square. Herb rounds the corners for you, Mac style.
- **`icon-raw.png`**: Herb shows it exactly as drawn. Use this if you draw your own shape with see-through corners
  (Mac icons sit in a rounded square with a little space around it: about 100 px of padding on a 1024 canvas).

If a folder has both, `icon-raw.png` wins. To go back to Herb's drawn icon, delete the file.

## Folders
| Folder | App |
|---|---|
| `coppermessage` | Messages |
| `browser` | Web Browser |
| `vm` | Virtual Machine |
| `movies` | Movies |
| `games` | Games |
| `ai` | Herb AI |
| `store` | Herb App Store |
| `cloak` | Video Cloak |
| `settings` | Settings |
| `shows` | Shows (App Store) |
| `minigames` | Minigames (App Store) |
| `launchpad` | Launchpad (the all-apps button in the Dock) |
| `admin` | Admin |

New app? Make a folder named after its id (the `id:` in `js/desktop.js` or `js/store.js`).
