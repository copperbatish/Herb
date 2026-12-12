# Open-source games in Herb

These games are open source. Each one was packed into a single HTML file for Herb, with its trackers, ads and remote script loaders removed. Everything else is the original game.

| Game | Original | License | By |
| --- | --- | --- | --- |
| Hextris | [Hextris/hextris](https://github.com/Hextris/hextris) | GPL-3.0 ([hextris.txt](hextris.txt)) | Logan Engstrom, Garrett Finucane, Noah Moroze, Michael Yang |
| A Dark Room | [doublespeakgames/adarkroom](https://github.com/doublespeakgames/adarkroom) | MPL-2.0 ([a-dark-room.txt](a-dark-room.txt)) | Doublespeak Games (Michael Townsend) and contributors |
| Radius Raid | [jackrugile/radius-raid-js13k](https://github.com/jackrugile/radius-raid-js13k) | MIT ([radius-raid.txt](radius-raid.txt)) | Jack Rugile |
| Tower Blocks | [iamkun/tower_game](https://github.com/iamkun/tower_game) | MIT ([tower-blocks.txt](tower-blocks.txt)) | BMQB, Inc |
| Space Huggers | [KilledByAPixel/SpaceHuggers](https://github.com/KilledByAPixel/SpaceHuggers) | GPL-3.0 ([space-huggers.txt](space-huggers.txt)) | Frank Force |
| Underrun | [phoboslab/underrun](https://github.com/phoboslab/underrun) | MIT ([underrun.txt](underrun.txt)) | Dominic Szablewski, music by Andreas Lösch |
| Trimps | [Trimps/Trimps.github.io](https://github.com/Trimps/Trimps.github.io) | GPL-2.0 ([trimps.txt](trimps.txt)) | Zach Hood (Greensatellite) |
| Particle Clicker | [particle-clicker/particle-clicker](https://github.com/particle-clicker/particle-clicker) | MIT ([particle-clicker.txt](particle-clicker.txt)) | Igor Babuschkin, Kevin Dungs, Tadej Novak, Gabor Biro |

Hextris uses the Exo 2 font, licensed under the SIL Open Font License 1.1 ([hextris-font-exo2-OFL.txt](hextris-font-exo2-OFL.txt)).

Underrun's sound uses a modified Sonant-X, under the zlib license. Its notice is kept inside the game file.

Particle Clicker includes jQuery, AngularJS, Bootstrap (all MIT) and Font Awesome (font under SIL OFL 1.1, CSS under MIT). See [particle-clicker-libs.txt](particle-clicker-libs.txt).

## What was changed

- **Hextris:** removed Google AdSense, Google Analytics (two copies) and a loader that pulled a remote script from hextris.io. The Google Fonts link was replaced with the font itself, inlined.
- **A Dark Room:** removed the Google tag. It now uses its own bundled jQuery instead of Google's CDN. Dark mode CSS is inlined. Audio paths work as data URIs. The redirects to the mobile and browser warning pages were removed, since those pages don't exist in Herb.
- **Radius Raid:** the js13kGames credits button now opens in a new tab instead of leaving the game.
- **Tower Blocks:** removed the Google tag. Images and sounds are inlined.
- **Space Huggers:** inlined, nothing else changed.
- **Underrun:** built from its debug page. The level images are inlined.
- **Trimps:** the PayPal donate button no longer loads a tracking pixel and a remote image. It's a plain text button now, and it still donates. Online saving through PlayFab is untouched and stays opt-in.
- **Particle Clicker:** removed Google Analytics. Its libraries now come from npm copies inside the file instead of CDNs. AngularJS is 1.3.0, since the 1.3.0 beta it asked for isn't published. Game data and images are inlined.

Source for every game is at the links above, as GPL-3.0 and MPL-2.0 require.
