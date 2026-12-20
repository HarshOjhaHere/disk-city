# Disk City

See where your disk space went, as a little pixel city.

Every folder is a district. Bigger folders take more land, and denser data builds taller towers. Junk such as temp files, caches, old installers and build folders is marked with blinking barriers, so you can clear it from the Cleanup tab.

Boats sail past, trains run along the shore, and a red biplane flies you to whatever you search for. There are also a few secrets.

> **Status: early.** The app runs on Windows and Mac. It scans your drives and moves junk to the Recycle Bin or the Trash, always after you confirm, and you can bring it back. The browser preview only simulates deleting. See [docs/design.md](docs/design.md).

## Download

Get the latest from [Releases](https://github.com/hahacoder1212/disk-city/releases/latest).

- **Windows 10 and 11:** run `DiskCity_…_x64-setup.exe`. It installs just for you, with no admin needed. The installer isn't code-signed yet, so SmartScreen may warn: click **More info → Run anyway**.
- **Mac (macOS 11 or later, Apple silicon and Intel):** open `DiskCity_…_mac_universal.dmg` and drag Disk City to Applications. The app isn't signed by Apple yet. The first time, right-click it and choose **Open**, or click **Open Anyway** in System Settings › Privacy & Security.
  - macOS hides some folders from apps. For the full picture, add Disk City under **Full Disk Access** in System Settings › Privacy & Security.
  - Junk goes to the Trash through Finder, so **Put Back** works. macOS will ask once whether Disk City may control Finder.

When you demolish junk, the plane drops a bomb on it 💥 (turn that off in Cleanup if you prefer the calm version). Nothing is deleted for good: it all goes to the Recycle Bin or the Trash.

### Build it yourself

Every tag like `v0.2.0` is built for both systems by [GitHub Actions](.github/workflows/build.yml), and the installers are attached to the release.

To build on your own computer you need Node and Rust ([rustup.rs](https://rustup.rs)), plus:

- **Windows:** the Microsoft C++ build tools (`winget install Microsoft.VisualStudio.2022.BuildTools`, with the "Desktop development with C++" workload).
- **Mac:** the Xcode command line tools (`xcode-select --install`).

```powershell
npm install
npm run app      # run it with live reload
npm run build    # makes the installer in src-tauri/target/release/bundle/
```

If the build fails with `LNK1104: cannot open file`, the project folder's path is too long for the linker. Build into a short folder instead:

```powershell
$env:CARGO_TARGET_DIR = "$env:USERPROFILE\.disk-city-build"; npm run build
```

## Browser preview

With the made-up sample drive, no scan needed:

```powershell
python -m http.server 8765 --directory disk-city
```

Then open http://localhost:8765.

With your own drive:

```powershell
python -I scanner/scan.py disk-city/data.js C:\
python -m http.server 8765 --directory disk-city
```

The scanner only reads; it never changes or deletes anything. A full C: drive takes about a minute. Folders that need admin rights are counted as "couldn't read".

`disk-city/data.js` lists your real folder names. Don't commit it. Add it to `.git/info/exclude` in your copy so git never picks it up.

## Using it

| | |
|---|---|
| Click / double-click | select a district / go inside |
| Drag, mouse wheel, − + | look around, zoom |
| `/` | search every file on the drive (`ext:mp4`, `size:>2gb`, or any name) |
| Backspace / Esc | go up a level / clear |
| Cleanup tab | tick junk, then press Demolish (simulated for now) |
| Apps tab | pick an app and press Uninstall. Windows runs the app's own uninstaller; a Mac moves it to the Trash |
| Drag a panel edge | make a side panel wider or narrower (double-click resets) |
| `«` `»` `▾`, or `[` `]` `\` | fold a panel to icons, fold one section, shrink the bottom bar |
| `M` | map only: fold everything |
| Plane button, or `P` | how the plane flies: circle, follow cursor, figure eight, grand tour, wander, air show |
| Window button on the list header | pops the list out into its own window: drag its title to move it, its corner to resize it |
| UPDATES button (top bar) | checks for a new version; when one is out it lights up, and one click downloads, checks and installs it, then restarts |
| Sound effects | quiet clicks and booms on selecting, tabs, the bomb and the islands · Customize → Sound effects turns them off |
| Small windows | side panels fold to icons and the bottom bar goes compact on their own; picking a tab opens its list |
| The islands around the city | about 20 islands, new each launch: a working volcano (click it), a pirate ship (click it), a fishing village, a port, a farm, a temple, hot springs, a waterfall and more · hover one to see its name |
| Tour | a short tour on first launch · Customize → Replay the tour |
| Practice files | the tour's last step makes about 50 MB of harmless files in Documents › Disk City Practice, marked "safe to blow up", so you can try the bomb |
| Touchpad | pinch to zoom toward the cursor, two fingers to pan · a mouse wheel zooms |
| Keyboard | Tab moves between buttons and lists, arrows pick buildings, Enter goes in, Delete demolishes (it asks first), `?` shows every shortcut |
| Colorblind-safe | Customize → Building colors: colors most people can tell apart, plus patterns on buildings |
| Planes | five from different eras (biplane, prop fighter, propliner, jumbo jet, stealth jet), picked in Customize |
| ● LIVE | the city follows changes on the drive within a few seconds, without rescanning |
| TURBO (Windows) | reads the drive's file table directly, like Everything. Much faster; Windows asks for admin permission first |
| Right-click | Open, Show in Explorer/Finder, Copy path, Go inside, Mark as junk, Demolish (it asks first) |
| ↺ UNDO or Ctrl+Z | puts the last demolish back from the Recycle Bin or Trash |
| ◀ ▶, mouse side buttons, Alt+← → | back and forward through the folders you visited |
| CHANGES | the folders that grew or shrank the most since the previous scan |
| Customize → Interface | pick the color of the panels, or your own |
| ✸ BATTLE, or `B` | bombing mode: pick enemy targets in the sea, press DROP BOMB HERE, and the plane bombs them. Each plane has its own bomb and sound. Only a game: no files are touched |

## Coming next

- Signed installers, so Windows and macOS stop warning. The build is ready for it: see [SIGNING.md](SIGNING.md).
- Fully local: no uploads, no accounts, no telemetry.

## Layout

```
disk-city/   the viewer (index.html, boot.js, city.js, life.js, islands.js, planes.js, tour.js, style.css, fonts/, data.sample.js)
src-tauri/   the desktop app for Windows and Mac: Rust scanner, file-table (MFT) reader, live watcher, practice files, Recycle Bin / Trash moves, safety checks
.github/     the build that makes the Mac and Windows installers
scripts/     copy-web.mjs (viewer → dist/), copy-fonts.mjs, make_icon.py
scanner/     scan.py (read-only scanner for the browser preview), make_sample.py, scan.cs (unused)
docs/        design.md
```

## License

MIT
