# Open-source games in Herb

These games are open source. Each one was packed into a single HTML file for Herb, with its trackers, ads and remote script loaders removed. Everything else is the original game.

| Game | Original | License | By |
| --- | --- | --- | --- |
| Hextris | [Hextris/hextris](https://github.com/Hextris/hextris) | GPL-3.0 ([hextris.txt](hextris.txt)) | Logan Engstrom, Garrett Finucane, Noah Moroze, Michael Yang |
| A Dark Room | [doublespeakgames/adarkroom](https://github.com/doublespeakgames/adarkroom) | MPL-2.0 ([a-dark-room.txt](a-dark-room.txt)) | Doublespeak Games (Michael Townsend) and contributors |
| Radius Raid | [jackrugile/radius-raid-js13k](https://github.com/jackrugile/radius-raid-js13k) | MIT ([radius-raid.txt](radius-raid.txt)) | Jack Rugile |
| Tower Blocks | [iamkun/tower_game](https://github.com/iamkun/tower_game) | MIT ([tower-blocks.txt](tower-blocks.txt)) | BMQB, Inc |

Hextris uses the Exo 2 font, licensed under the SIL Open Font License 1.1 ([hextris-font-exo2-OFL.txt](hextris-font-exo2-OFL.txt)).

## What was changed

- **Hextris:** removed Google AdSense, Google Analytics (two copies) and a loader that pulled a remote script from hextris.io. The Google Fonts link was replaced with the font itself, inlined.
- **A Dark Room:** removed the Google tag. It now uses its own bundled jQuery instead of Google's CDN. Dark mode CSS is inlined. Audio paths work as data URIs. The redirects to the mobile and browser warning pages were removed, since those pages don't exist in Herb.
- **Radius Raid:** the js13kGames credits button now opens in a new tab instead of leaving the game.
- **Tower Blocks:** removed the Google tag. Images and sounds are inlined.

Source for every game is at the links above, as GPL-3.0 and MPL-2.0 require.
