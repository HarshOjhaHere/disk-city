# Disk City 0.4.5: quality of life + bombing mode

Asked for: the five quality-of-life tools, a bombing mode where you pick targets and press "Drop bomb here",
a different bomb (and sound) for each plane, and a choice of interface color. Build as 0.4.5; do not release.

## Why
Find and free space faster (search every file, see what grew, act from a right-click, undo a mistake, go back),
and make the plane fun to play with without ever touching real files.

## What gets built
1. **Back / forward.** ◀ ▶ buttons beside the path, mouse side buttons, Alt+←/→. History of visited folders.
2. **Right-click menu** on buildings and list rows: Open, Show in Explorer/Finder, Copy path, Go inside,
   Mark as junk (marks it for Cleanup), Demolish (same confirm and safety checks as Cleanup).
3. **Undo last demolish.** After a demolish, an UNDO button (toast + bottom bar) puts that batch back from the bin.
4. **What changed.** Each scan keeps the previous one (`C.prev.json`). A CHANGES button lists folders that grew or
   shrank since then (live updates included), biggest change first; click one to go there.
5. **Instant search over every file.** Scans also write a name list (`C.names`). Search asks the native side,
   results appear as you type (any name, `ext:`, `size:>`), and their buildings light up on the map.
   Browser preview keeps the old search. The name list is refreshed by RESCAN/TURBO, not by live updates.
6. **Interface color.** Customize → Colors → Interface: a few panel colors (cream, white, grey, sand, mint, slate).
7. **Bombing mode (BATTLE).** A toggle by the plane button. Enemy targets float in the sea: patrol boat,
   submarine, convoy, sea fort, zeppelin, oil rig, gunboat, kraken. Click targets to select them, press
   DROP BOMB HERE, the plane flies the run. Each plane has its own bomb, look and sound:
   biplane hand bombs, prop fighter dive-bomb strafe, propliner cluster carpet, jumbo parachute mega-bomb,
   stealth jet laser-guided strike. Waves refill; a small score. Respects Reduce motion and Sound off.

## Anti-goals
- Bombing mode never deletes, moves or marks a real file. The city is never a target.
- Right-click Demolish never skips the confirm or the safety checks.

## Calls I made
Interface colors are presets, not a free picker (keeps text readable). Search shows at most 200 results.
