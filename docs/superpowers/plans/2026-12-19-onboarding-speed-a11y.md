# Disk City 0.4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** First-run tour + practice files, faster/live scanning, colorblind + keyboard support, touchpad zoom, a real volcano, 5 era planes with a hangar, a cleaner Customize panel, and CI signing that turns on when secrets exist.

**Architecture:** Front end is plain JS files sharing global scope (settings → life → islands → city → apps → ui → sound → new tour.js). Rust core (Tauri 2) gets a pluggable scan source (filesystem or NTFS MFT), a persisted per-folder totals index, a file watcher that emits size deltas, and a practice-file generator.

**Tech Stack:** Tauri 2, Rust (rayon, notify, windows-sys), vanilla JS/Canvas, GitHub Actions.

**Spec:** docs/superpowers/specs/2026-12-19-onboarding-speed-a11y-design.md

## Global Constraints
- Never write outside `<home>/Documents/Disk City Practice` when making practice files; deletes go through `trash_paths` (Recycle Bin / Trash) and `safety::check`.
- Normal scan must work without admin; Turbo is opt-in and falls back to the normal scan on decline or error.
- No personal paths or names in committed files; `disk-city/data.js` is never committed.
- Settings migrate: saved `font:'pixel'` from versions before `v:2` becomes `'clear'`.
- Signing steps run only when their secrets are non-empty.

## Review Focus
- Turbo declined at the UAC prompt → normal scan runs, toast says why (Task 7 test: `turbo_declined_falls_back`).
- Watcher sees our own demolish/restore → no double counting (Task 6: changes inside a path removed in the last 30 s are ignored).
- Practice folder already exists / partly deleted → make_practice tops it up, never duplicates (Task 5 Rust test `practice_is_idempotent`).
- Touchpad vs mouse wheel misdetected → mouse wheel still zooms one step per notch (Task 2 manual check with wheelDelta 120).
- Old saved settings with unknown plane id → falls back to default craft (Task 3).

---

### Task 1: Customize layout + readable font
**Files:** Modify `disk-city/settings.js`, `disk-city/style.css`, `disk-city/index.html` (none if not needed)
- [ ] Labels above controls (`.field > .flabel + .seg`), `.seg` becomes `display:grid; grid-template-columns:repeat(auto-fit,minmax(104px,1fr))`, checkbox rows a 2-col grid.
- [ ] `font` options `clear` (default: pixel headings, system body), `pixel`, `plain`; settings `v:2` migration.
- [ ] Verify in browser at 420 px panel width: no ragged rows.

### Task 2: Touchpad zoom/pan
**Files:** Modify `disk-city/city.js`
- [ ] `setZoom(z, ax?, ay?)` with steps `[1,1.5,2,2.5,3,3.5,4]`, anchored at screen point.
- [ ] wheel: `ctrlKey` → accumulate pinch, step at |acc|≥ 30; touchpad (deltaX≠0 or wheelDelta not multiple of 120) → pan; else one step per notch. `+`/`-` keys zoom.

### Task 3: Era planes + hangar
**Files:** Create `disk-city/planes.js`; Modify `city.js` (sprite use), `settings.js` (hangar), `boot.js` (load order), `scripts/copy-web.mjs`
- Produces: `window.CRAFT = [{id,name,era,grid,pal,prop:[x,y]}]`, `window.craftSprite(id, dark) -> HTMLCanvasElement`, `SET.craft` (default `'biplane'`).
- [ ] 5 sprites (biplane 1910s, fighter 1940s, airliner 1950s, jumbo 1970s, stealth 2000s), drawSprite centers by sprite size.
- [ ] Hangar strip in Customize: 5 animated cards, click selects, aria-pressed.

### Task 4: Volcano
**Files:** Modify `disk-city/islands.js`
- [ ] Glowing crater, lava streams that flow down and cool, ash plume, lava bombs that splash in the sea, steam where lava meets water; rumble shake of the cone.

### Task 5: Practice files + tour
**Files:** Create `src-tauri/src/practice.rs`, `disk-city/tour.js`; Modify `main.rs`, `boot.js`, `city.js`, `settings.js`, `style.css`
- Produces (Rust): `make_practice() -> Result<Practice,String>`, `practice_info() -> Option<Practice>`; `Practice{path:String, items:Vec<{p:String,s:f64}>}`.
- Produces (JS): `graft(path, sizeMB)` in city.js, JUNK category `'Practice files'`, `window.startTour()`.
- [ ] Rust tests: `practice_is_idempotent` (run twice into temp home → same file count/size), `practice_stays_inside` (all paths under root).
- [ ] Browser preview simulates practice files in memory.

### Task 6: Live updates + faster normal scan
**Files:** Create `src-tauri/src/watch.rs`; Modify `scan.rs` (Source trait, totals index, dir mtime from parent entry), `main.rs`, `Cargo.toml` (`notify`), `boot.js`, `city.js`
- Produces: totals file `scans/<drive>.idx` (u64 hash, u64 direct, u64 sub); event `disk-changed {changes:[{p,d}], drives}`; JS `applyChanges(changes)`.
- [ ] Rust tests: `delta_on_new_file`, `delta_on_removed_dir` using a temp dir.

### Task 7: Turbo MFT scan (Windows)
**Files:** Create `src-tauri/src/mft.rs`; Modify `main.rs` (CLI `--mft` mode, `scan_drive_turbo`), `scan.rs`, `boot.js`, `city.js`
- [ ] Parse boot sector, $MFT runs, FILE records (fixups, $SI, $FILE_NAME, $DATA, extension records) into an in-memory Source; elevated child via ShellExecuteExW "runas"; progress file polled.
- [ ] Unit test the record parser on a synthetic record; manual test on the real drive (user approves UAC).

### Task 8: Colorblind palette + keyboard
**Files:** Modify `settings.js`, `city.js`, `style.css`, `ui.js`
- [ ] `SET.palette` `'normal'|'cb'`; cb uses Okabe-Ito based palettes + per-district wall patterns + patterned swatches.
- [ ] Focus ring everywhere, rows focusable, arrows pick nearest building, Enter in, Backspace up, Delete bombs junk with confirm, `?` shortcut sheet.

### Task 9: Signing for later
**Files:** Modify `.github/workflows/build.yml`; Create `SIGNING.md`
- [ ] Windows: import base64 PFX when `WINDOWS_CERTIFICATE` set, pass thumbprint via `--config`. Mac: export `APPLE_*` env only when set.

### Task 10: Verify + build
- [ ] Browser checks for every UI task, `cargo test --release`, signed local build, launch the app.
