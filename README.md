# Disk City

See where your disk space went, as a little pixel city.

Every folder is a district. Bigger folders take more land, and denser data builds taller towers. Junk such as temp files, caches, old installers and build folders is marked with blinking barriers, so you can clear it from the Cleanup tab.

Boats sail past, trains run along the shore, and a red biplane flies you to whatever you search for. There are also a few secrets.

> **Status: prototype.** The city viewer runs in a browser on scan data. Deleting is **simulated**: nothing on your disk is touched yet. The Windows app (.exe), which will move files to the Recycle Bin for real, is the next milestone. See [docs/design.md](docs/design.md).

## Try it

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

## Planned for the Windows app

- A single installer on GitHub Releases. It will be unsigned at first, so Windows SmartScreen will warn: click **More info → Run anyway**.
- Fast scanning that reads the drive's file table (like Everything) and stays up to date.
- Deletes go to the real Recycle Bin, always after you confirm.
- 5 themes you can adjust, island mode, and accessibility options: reduced motion, high contrast, larger text, colorblind-safe palettes, and full keyboard use.
- Fully local: no uploads, no accounts, no telemetry.

## Layout

```
disk-city/   the viewer (index.html, city.js, life.js, style.css, data.sample.js)
scanner/     scan.py (read-only scanner), make_sample.py, scan.cs (alternative scanner, not used yet)
docs/        design.md
```

## License

MIT
