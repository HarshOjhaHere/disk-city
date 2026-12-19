Disk City now runs on **Mac** as well as Windows. It shows your drive as a pixel-art city: big folders become big districts, huge files become glass towers, and junk blinks so you can clear it.

## Download

| | File | |
|---|---|---|
| **Mac** (Apple silicon and Intel, macOS 11+) | `DiskCity_0.2.0_mac_universal.dmg` | Open it and drag Disk City to Applications |
| **Windows** (10 and 11, 64-bit) | `DiskCity_0.2.0_x64-setup.exe` | Installs for your user only, no admin rights needed |

## First launch: the apps aren't signed yet

- **Mac:** macOS will say it can't check the app for malware. Right-click Disk City in Applications, choose **Open**, then **Open** again. On newer macOS versions, go to **System Settings › Privacy & Security** and click **Open Anyway**.
- **Windows:** SmartScreen may say "Windows protected your PC". Click **More info**, then **Run anyway**.

## New in 0.2.0

- **Mac support:** your startup disk and external drives, with junk found in `~/Library/Caches`, temp folders, Xcode DerivedData, `node_modules` and old `.dmg` and `.pkg` files in Downloads.
  - Junk goes to the Trash through Finder, so **Put Back** still works.
  - macOS system folders, your Library and your main folders can never be removed.
  - For a complete picture, give Disk City **Full Disk Access** in System Settings › Privacy & Security. Without it, macOS hides some folders.
- **Islands on real ground:** beaches, cliffs, grass and trees.
- **Rail line:** it now runs from a hillside tunnel to a station.
- **Colors in every theme:** each folder and file keeps its own color.
- **New look:** carved panels, a resource bar, icon tiles and a portrait of what you select.
- **Clearer text** and a Customize panel with 5 themes, colors, text size and island mode.
- **One "Are you sure?"** before anything is removed.

Disk City only reads your drive while it scans. Nothing leaves your computer.
