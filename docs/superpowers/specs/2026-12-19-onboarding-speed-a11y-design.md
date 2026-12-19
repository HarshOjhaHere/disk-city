# Disk City 0.4 — onboarding, speed, accessibility, planes

## Why
New users get dropped into a city with no guidance and are scared to try the bomb on real
files. Scans are slower than "Everything". The app should work for colorblind and keyboard
users and on laptops. The Customize panel looks ragged and the pixel font is hard to read.

## Goals
- First-run tour (6 steps: drives, list, map, bomb, apps, updates), Skip / Replay (Replay in Customize).
- "Make practice files": ~50 MB of harmless dummy files in Documents\Disk City Practice, shown as its
  own district with a "safe to blow up" badge. Deletes still go to the Recycle Bin / Trash.
- Faster scans; city updates by itself within seconds when files change (file watcher).
  Windows: optional "Turbo scan (admin)" that reads the NTFS file table (MFT) via an elevated helper run.
- Colorblind-safe palette (Okabe-Ito) + patterns on buildings so color is never the only cue.
- Full keyboard use: visible focus ring, arrows move between buildings, Enter opens, Backspace up,
  Delete bombs (with confirm), ? shows shortcuts.
- Touchpad: pinch (ctrl+wheel) zooms toward cursor, two-finger scroll pans; mouse wheel still zooms;
  half steps (1, 1.5 … 4).
- Volcano: bigger, more believable eruption (glow, lava flows, ash, rocks).
- 5 era planes drawn from scratch (biplane, WWII-style prop fighter, 50s airliner, 70s jumbo, stealth
  jet) with a hangar strip in Customize that previews each in flight.
- Customize: labels above controls, even button grids, aligned checkboxes; readable default font
  (pixel style only for headings; full pixel look stays an option).
- Signing: set up CI so Windows and Mac signing switch on automatically once secrets are added.
  No certificates bought now.

## Non-goals
- Background service like Everything's. No buying certificates. No cloud.

## Anti-goals
- Practice generator must never write outside its own folder or touch real files.
- Turbo scan must never be required; normal scan always works without admin.

## Approaches (signing)
A free (SignPath for open source), B paid (Apple $99/yr + Windows cert), C set up for later.
Picked C: same pipeline work, nothing waits on the user.

## Left to the builder
Exact tutorial copy, plane pixel art, palette details, debounce timings, MFT implementation details.
