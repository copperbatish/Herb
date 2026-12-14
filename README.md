> **Herb is proprietary. All rights reserved.** You cannot use Herb for your own use: no copying, forking, hosting your own copy, or reusing its code or design. See [LICENSE](LICENSE). Third-party parts keep their own licences.

# Herb 

This is herb, a web proxy that well, web proxies
It mainly is just a random project and not anything huge,


Anyway the main stuff


This repo holds the prebuilt files that the Herb launcher loads through [jsDelivr](https://www.jsdelivr.com/):

- `dist/herb.js`, `dist/herb.css`: the Herb desktop
- `shows.json`: the Shows catalog
- `dist/herb-jsdelivr.html`: a tiny launcher. Save it and open it. It fetches the files above from
  `https://cdn.jsdelivr.net/gh/copperbatish/Herb@main/` on every load and keeps the last working copy as an offline fallback.

jsDelivr serves JS, CSS and JSON but not web pages, so the launcher itself stays a local file. Apps that need a service worker
(the proxy browser, games, Mineplacer) still load from the Herb site.

This webpage also links to herb supported html files, it works anywhere that supports html files.

## Making changes

Commit to `main` and it's on the live site within about a minute: the Herb server checks this repo every minute and pulls new commits by itself.
Step-by-step instructions (github.com, GitHub Desktop or the command line), how to check it went live, and when to rebuild the bundles:
**[CONTRIBUTING.md](CONTRIBUTING.md)**.
