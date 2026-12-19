# Disk Finder — design

A personal Windows app for one PC: find any file instantly (like Everything), and see what's using disk space and free it safely.

## Why

- Finding files by name is slow in Windows Explorer; Everything is fast but only searches, it doesn't show where space went.
- C: is 476 GB with ~106 GB free. The owner wants to see what's eating it and clean up without risk.
- It's only for the owner's PC, so it can run as admin, needs no installer, and only supports what this machine has.

## Goals

1. **Instant name search.** Results update as you type, in under 100 ms, across every file on C:.
2. **See where space went.** On opening, a visual map of C: by folder and file type, ready within seconds.
3. **Free space safely.** Show ready-made cleanup lists (big files, duplicates, caches, dev junk, old installers) and send chosen items to the Recycle Bin.
4. **Always ready.** Starts with Windows in the tray, opens with a global hotkey, and keeps its index live as files change.

## Non-goals (for now)

- Searching inside files (text, PDF, Office), by meaning, or by image content. *Could come in a later version.*
- Drives other than C:, USB sticks, network drives, FAT32/exFAT.
- Tags, smart collections, automatic organizing rules, bulk rename.
- File preview pane.
- Being shareable: installer, settings for other users, multiple languages.

## Anti-goals (would be a failure even if it works)

- Deleting anything permanently, or without the owner confirming exactly what goes.
- Touching Windows system files (`C:\Windows`, `Program Files` contents, `pagefile.sys`, `hiberfil.sys`, the `$`-prefixed system folders).
- Slow startup, or more than ~300 MB of memory while sitting idle in the tray.
- Any network access or telemetry.

## Constraints

- Windows 11, one NTFS drive (C:). .NET 10 SDK is installed.
- Must run elevated (reading the NTFS file table needs admin).

## Approaches considered

| Approach | Trade-off |
|---|---|
| **C# / .NET 10 + WPF** *(chosen)* | Fast enough to match Everything, direct access to Windows APIs, easy custom drawing for the treemap, .NET already installed. Uses a bit more memory than native. |
| Rust or C++ core + Tauri UI | Fastest and lightest, but much harder to build and Rust isn't installed. |
| Electron / Node + native indexer | Easy pretty UI, but heavy on memory for an always-running tool, which is ironic for a disk tool. |

The owner left the technology choice to Claude; C#/WPF is Claude's call.

## Look and feel: "Disk City" (added 2026-12-19)

The owner wants the app to look like a retro 90s pixel-art city builder and to feel animated, like a small plane flying over a pixel city. The functions stay the same; only how they're shown changes. The style should be original: no names, art or layouts copied from any existing game.

- **The drive is a city.** Each top-level folder is a district with its own color. The biggest files and folders inside it are buildings, and a building's height shows its size. Smaller files are grouped into small filler houses. Double-clicking a district opens it as its own city, one level deeper, with a breadcrumb back up. This replaces the flat treemap.
- **Pixel rendering.** The city is drawn at low resolution and scaled up with hard pixel edges, in a tilted isometric view. Water sits along one edge, with roads between districts, trees, a few moving cars and sparkles on the water.
- **Search = flight.** Picking a result sends a small plane from where it is now to that building. It leaves a smoke trail, the camera follows it, and a marker over the target counts down the distance. When the plane arrives, the building blinks and its details appear in the status panel.
- **Cleanup = demolition.** Junk buildings show a blinking barrier. Clicking one marks it in red, and "Demolish" makes the marked buildings sink in a cloud of dust. Crates then pile up in a "Recycle Yard" district, and each one can be restored. The Windows district is protected and can't be marked.
- **Retro panels around the map.** A cream-colored frame with dark borders, green header bars and a pixel font (DotGothic16 or similar). The layout is a tool panel on the left with search, lists and status, a satellite minimap in the top corner of the map, and a status bar showing Free, Used and Recycle Bin. A four-button menu along the bottom switches between Search, Space, Cleanup and Bin.
- **Honest numbers.** Free space only goes up once the Recycle Bin is emptied, which the owner does in Windows. Until then the app shows the space as "Recycle Bin".
- **Rendering method** *(Claude's call)*: draw the city on one pixel-scaled drawing surface (WPF `WriteableBitmap`, or SkiaSharp) at a steady 60 fps. The panels around it are ordinary WPF controls styled to match.

### Disk City, round 2 (2026-12-19), from the working prototype in `disk-city/`

- **Size sets the city.** In any view, each child folder gets a district whose ground area matches its share of the data (squarified layout). Inside a district, its own subfolders become blocks, again sized by data. Building height grows with how much data is packed into each tile of a block, so big folders turn into dense high-rise areas and small ones become houses and parks. Single huge files are dark monoliths. Blocks inside one district alternate between three shades so you can tell them apart.
- **Skip boring levels.** When a folder holds 92% or more of its data in one subfolder, going inside jumps straight past it. On the dev PC that's Users › (user) › AppData, and a note says what was skipped.
- **Left panel.** DRIVES is always at the top, listing every drive Windows reports with a fullness meter and "X free of Y". With one drive, only that one shows. Below it is a panel for the current mode. FOLDERS lists districts as one-line rows with a color swatch, a name that truncates cleanly, a LOCKED tag for system folders, the size, a share bar and a › to go inside. FREE SPACE groups junk by category with totals, has pixel checkboxes, and keeps a sticky footer with the marked total and the Demolish button. Long paths go on a second, muted line and never overlap other rows.
- **Honest cleanup labels.** Big caches from apps it doesn't recognise, and archives in Downloads, are tagged CHECK FIRST instead of being called safe. On this PC one app keeps a 27 GB "cache" folder.
- **Pixel quality.** Every face is drawn as whole-pixel columns on a 2:1 isometric grid, with no blurred edges, and scaled up in whole steps (1× to 4×, mouse wheel or the +/− buttons). Buildings have rim highlights, contact shadows, lit windows and rooftop units, and the biggest tower in each block has an antenna. Text stays sharp because labels, markers and tooltips are HTML laid over the canvas, not drawn into it.
- **Scanner.** The prototype's scanner is `scanner/scan.py`. It's read-only, used Python's `os.scandir`, and took 60 s for 633k files on C: without admin. It couldn't read about 12 GB of system folders, and the app says so. The real app still plans to read the NTFS file table directly, which needs admin. Note: this PC has the .NET runtime but not the .NET **SDK**, so building the C# app needs the SDK installed first.

## Product scope change (2026-12-19): an app anyone can download

This replaces the earlier "just for me" and "Being shareable" non-goals.

- **Who it's for:** anyone with a Windows PC, using it on their own drives. *Claude's reading:* phones are out of scope for v1, and the earlier cloud and phone idea is parked.
- **Local only:** no uploads, no account, no telemetry. Folder and file names never leave the PC. This is what lets strangers trust it.
- **Distribution:** a GitHub repo, with the installer (`.exe`) attached to GitHub Releases. Unsigned at first, so the README explains the SmartScreen "More info → Run anyway" step. Code signing can come later.
- **How it's built** *(Claude's call)*: Tauri wraps the existing Disk City web renderer in a native window (5–10 MB installer, using the WebView2 engine already in Windows 11). A Rust core replaces `scan.py`: it reads the NTFS file table directly when run as admin, falls back to a normal folder walk otherwise, and follows the USN change journal for live updates. Electron was ruled out for its size and slower scanning; a C# rewrite would throw away the renderer. Needs the Rust toolchain on the dev PC.
- **Deleting is real in the app:** Demolish sends items to the Recycle Bin through the Windows shell API, only after a confirmation that lists everything, and never touches protected paths.

### Themes: 5 presets, each adjustable

Classic (cream and green, today's look) · Night City (dark panels, neon windows, black water) · Pocket (four-shade green handheld) · Pastel (pinks and mint) · High Contrast (black, white and yellow, meeting the strictest WCAG contrast level, AAA). Each can be adjusted: accent, water, district palette, UI font. Themes are CSS variables plus a renderer palette object, so adding a sixth is just data.

### Visual options

Island mode (each district on its own island with bridges) · color districts by folder, file type, age or junk · building height true, softened or flat · tilted or top-down view · labels all, top or none · plane, cars, boats, trains, weather and day/night each toggleable · pixel scale 1–4×.

### Accessibility

Reduced motion (follows the Windows setting) · colorblind-safe palettes plus patterns, so color is never the only cue · text 100–200% · a plain-font option · full keyboard control (arrows between districts, Enter in, Backspace up) · screen-reader-friendly list that mirrors the map · nothing flashes faster than 3 times a second · every easter egg off under reduced motion.

### Life and details on the map (added 2026-12-19)

Boats in the water (sailboats, a cargo ship, speedboats leaving wakes), a train on a rail line along the back edge, buses and trucks among the cars, a helicopter circling the tallest tower, birds, chimney smoke from houses, a lighthouse with a turning beam, piers.

### Easter eggs

All are harmless, rare or hidden, and turned off by reduced motion: a whale that sometimes surfaces · a cat on the tallest roof · clicking the plane 5 times makes it loop and leave a heart-colored trail · ↑↑↓↓←→←→ B A makes the city do a wave · typing "fireworks" in search (or freeing 10 GB in one go) sets off fireworks · a rare UFO borrows a car and gives it back.

### Nuclear demolish (added 2026-12-19, the owner's request)

Pressing Demolish now sends the plane over the marked blocks to drop a pixel bomb. It lands with a screen flash, a shake, a shockwave ring, a mushroom cloud that rises and cools from white-hot to grey, and flying rubble. Smaller chain blasts hit the other marked blocks, and then the buildings sink as before. A "Nuclear demolish" checkbox in Cleanup turns it off (buildings just sink). Reduced motion also turns it off.

### Desktop app, first cut (2026-12-19)

- **Shell:** Tauri 2. The existing viewer is copied to `dist/` (without anyone's scan) and loaded by `boot.js`, which talks to the Rust core.
- **Scanner (Rust, `src-tauri/src/scan.rs`):** a parallel walk (rayon) that produces the same JSON as `scan.py`, with live progress events. The MFT reader is still to come; the walk is the fallback in the design anyway. Each drive's last scan is cached in the app's data folder, so the city opens instantly, and RESCAN refreshes it.
- **Delete:** the `trash` crate moves items to the real Windows Recycle Bin after a confirm dialog. Temp and cache folders keep the folder and move only what's inside, so apps that expect the folder keep working. Files in use are skipped and reported. Restore uses the Recycle Bin itself, matched by original path and time.
- **Safety check (`safety.rs`):** runs on every path, whatever the viewer sends. It refuses drive roots, top-level folders, Windows and program folders on any drive (except Windows\Temp), user profiles and their main folders, whole AppData roots, and relative or `..` paths.
- **Installer:** NSIS, installed per user (no admin needed), with fonts bundled so nothing loads from the internet.

### Earlier idea: cloud and phone (parked)

The owner first asked for cloud and phone access. A phone or a server can't read a PC's disk, so that would need the PC to upload its index. That clashes with "local only" for a public app, so it's parked.

## How it works

### 1. Index

- On first run, read the NTFS master file table of C: directly to get every file and folder: name, parent, size, allocated size, modified date, attributes. Target: full index in under 30 s, ideally under 10 s, for ~2 million entries.
- Keep the index in memory in compact arrays (not one object per file) so search and folder-size totals stay fast and small.
- Compute folder totals by rolling sizes up the tree. *(Claude's call)* Totals use **size on disk**, so OneDrive files that live only online count as ~0, compressed files count as their compressed size, and a hard-linked file is counted once. The file list still shows each file's normal size.
- Keep it live by reading the NTFS change journal (USN journal) every second or so and applying creates, deletes, renames and size changes.
- Save the index to a cache file on exit and on a timer. On startup, load the cache and catch up from the change journal at the saved position. If the journal has wrapped, rebuild in the background.

### 2. Search window

```
┌──────────────────────────────────────────────────────────┐
│ 🔍 [ invoice ext:pdf size:>1mb               ]            │
├──────────────────────────────────────────────────────────┤
│ Name                  Folder                Size  Modified│
│ invoice_march.pdf     C:\Users\…\Downloads  2.1MB 12 Dec  │
│ invoice_2025.pdf      C:\Users\…\Documents  1.4MB 03 Jan  │
│ …                                       48 results · 4 ms │
└──────────────────────────────────────────────────────────┘
```

- Global hotkey (default `Ctrl+Alt+Space`, changeable; *Claude's call*, because `Ctrl+Space` and `Alt+Space` are already used by Windows) opens the window focused on the search box. `Esc` hides it.
- Plain words match anywhere in the name; several words must all match; not case-sensitive.
- `*` and `?` wildcards.
- Filters: `ext:pdf;docx`, `size:>1gb` / `size:<10kb`, `dm:today|week|month|year` or a date, `path:downloads`, `folder:` / `file:` to limit type.
- Results list is virtualized and sortable by name, folder, size, modified.
- Actions on a result: `Enter` opens it, `Ctrl+Enter` opens its folder with it selected, copy path, right-click shows the normal Windows context menu, send to Recycle Bin.

### 3. Space view

```
┌───────────────┬──────────────────────────────────────────┐
│ Folder tree   │  Treemap of the selected folder          │
│ C:  370 GB    │ ┌───────────┬────────┬─────┐             │
│ ├ Users 180GB │ │ Games     │ Videos │ … │               │
│ ├ Games 95GB  │ │ 95 GB     │ 40 GB  │   │               │
│ ├ Windows 30GB├─┴───────┬───┴──┬─────┴─────┤             │
│ …             │ AppData │ Dev  │ …          │             │
│               │ 35 GB   │ 20GB │            │             │
├───────────────┴──────────────────────────────────────────┤
│ By type: Video 60GB · Games 95GB · Apps 40GB · Other …    │
└──────────────────────────────────────────────────────────┘
```

- Folder tree sorted by size, next to a squarified treemap of the selected folder; clicking a block drills in, a breadcrumb goes back.
- Blocks colored by file category (video, images, audio, documents, archives, apps/games, code/dev, system, other), with a legend showing total per category.
- Hover shows path and size; right-click offers open folder, search inside this folder, send to Recycle Bin.
- Free/used totals for C: at the top.

### 4. Cleanup lists

Each list shows items with size, location and last-modified date and a checkbox; the bottom bar shows "Selected: 12.4 GB → Recycle Bin".

| List | What's in it |
|---|---|
| Largest files | Top 500 files by size, anywhere outside protected folders |
| Duplicates | Same size → same hash of first 64 KB → same full hash. Only files over 1 MB *(Claude's call, keeps it fast and useful)*. Grouped; nothing is ticked by default, and the app won't let you tick every copy in a group |
| Caches & temp | `%TEMP%`, Windows temp, browser caches (Chrome, Edge, Firefox), common app caches |
| Developer junk | `node_modules`, `bin`/`obj` next to a project file, `.gradle`, `__pycache__`, `.venv`, `target` (Rust) |
| Old installers | `.exe` / `.msi` / `.zip` in Downloads older than 30 days |
| Untouched big folders | Folders over 1 GB with nothing modified in 6 months |

- Deleting always means Recycle Bin, after a confirmation that lists the count and total size.
- Protected folders (anti-goals above) never appear in cleanup lists and can't be deleted from the app.
- Recycle Bin size is shown with a link to empty it in Windows; the app never empties it itself.

### 5. Running

- Tray icon with Open, Space view, Rebuild index, Settings, Quit.
- Starts at sign-in through a Task Scheduler task with "run with highest privileges", so there's no UAC prompt each boot. Setting this up is a one-time button in Settings.
- Settings: hotkey, start with Windows, extra protected folders, extra cleanup patterns.

## What success looks like

- Typing part of any filename shows it in well under a second, every time.
- Opening the space view answers "where did my space go?" at a glance.
- The first cleanup session frees a meaningful amount of space with nothing broken and everything recoverable from the Recycle Bin.

## Left to the builder

- How the raw MFT is parsed (own parser vs. a small existing library), as long as the speed target is met.
- Index data structures and search algorithm.
- Treemap drawing method (WPF `DrawingVisual` or similar) as long as it stays smooth with thousands of blocks.
- Exact category → extension mapping and the list of browser/app cache paths.
- Project layout and tests. The index, search parser, duplicate finder and protected-path rules should have unit tests.
