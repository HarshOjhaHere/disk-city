# Disk City

See where your disk space went, as a little pixel city.

Every folder is a district. Bigger folders take more land, and denser data builds taller towers. Junk such as temp files, caches, old installers and build folders is marked with blinking barriers, so you can clear it from the Cleanup tab.

Boats sail past, trains run along the shore, and a red biplane flies you to whatever you search for. There are also a few secrets.

> **Status: early.** The Windows app scans your drives and moves junk to the real Recycle Bin, always after you confirm, and you can restore it. The browser preview only simulates deleting. See [docs/design.md](docs/design.md).

## The Windows app

Download the installer from Releases and run it. It installs just for you, with no admin needed. The installer isn't code-signed yet, so Windows SmartScreen may warn: click **More info → Run anyway**.

When you demolish junk, the plane drops a bomb on it 💥 (turn that off in Cleanup if you prefer the calm version). Everything goes to the Recycle Bin, so you can bring it back from BIN.

### Build it yourself

You need Node, Rust (`winget install Rustlang.Rustup`) and the Microsoft C++ build tools (`winget install Microsoft.VisualStudio.2022.BuildTools`, with the "Desktop development with C++" workload).

```powershell
npm install
npm run app      # run it with live reload
npm run build    # makes the installer in src-tauri/target/release/bundle/nsis/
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

`disk-city/data.js` lists your real folder names, so it is in `.gitignore`. Don't commit it.

## Using it

| | |
|---|---|
| Click / double-click | select a district / go inside |
| Drag, mouse wheel, − + | look around, zoom |
| `/` | search (`ext:mp4`, `size:>2gb`, or any name) |
| Backspace / Esc | go up a level / clear |
| Cleanup tab | tick junk, then press Demolish (simulated for now) |

## Coming next

- Faster scanning that reads the drive's file table (like Everything) and stays up to date.
- 5 themes you can adjust, island mode, and accessibility options: reduced motion, high contrast, larger text, colorblind-safe palettes, and full keyboard use.
- Fully local: no uploads, no accounts, no telemetry.

## Layout

```
disk-city/   the viewer (index.html, boot.js, city.js, life.js, style.css, fonts/, data.sample.js)
src-tauri/   the Windows app: Rust scanner, Recycle Bin moves, safety checks
scripts/     copy-web.mjs (viewer → dist/), copy-fonts.mjs, make_icon.py
scanner/     scan.py (read-only scanner for the browser preview), make_sample.py, scan.cs (unused)
docs/        design.md
```

## License

MIT
