# Mic Map

A desktop app for the colony room: where each cage is, who lives in it, and which microphone sits on it each day.

## Using it

Double-click **Mic Map** on the desktop. It opens today's map. If today has no map yet, it starts as a copy of the most recent day, so you only move what changed. Every change saves automatically.

| Mode | What you do |
| --- | --- |
| **Mics** | Drag a mic from the bottom onto a cage level or a door side, or click a mic and then click a cage. Click a placed mic to remove it. Drag wired mics (PB, REF, EP) anywhere; click one to set its height or direction. |
| **Animals** | Click a cage level to edit names. *Span both levels* makes one group fill the cage. Shift-click other cages to add them to the selected group (families spanning cages). |
| **Layout** | Drag cages and doors; drag in new ones from the bottom bar. Select a cage or door to rotate or delete it, and type a door's label. Drag the blue wall handles to reshape the room; select a wall and click *Add corner* to put a notch in it. |

Past days open locked. Click the lock next to the date to correct one. `Ctrl+Z` / `Ctrl+Shift+Z` undo and redo.

## Where data goes

You pick the data folder on first launch (local, OneDrive or a network share). The app writes:

```
<data folder>/
  master_mic_map.csv          every mic on every day, rebuilt on each save
  4055/
    2026-12-10/
      mic_map.csv             one row per mic for that day
      map.png                 picture of the map
      day.json                the full day (layout, animals, mics) that the app reopens
```

Both spreadsheets share these columns:

`date, room, mic, mic_type, target_type, cage_id, level, cube, door_id, door_side, x_in, y_in, z_in, group_type, monkeys`

`day.json` is the v1 `colony-mic-map-bundle` format, version 4, which adds `date`, `room.outline` (the corners of the room, in inches, walls horizontal or vertical only) and `room.doors[].label`. MATLAB reads it with `jsondecode` as before.

## Bringing over v1 data

Room menu (top left) › **Import old data**, then choose the old `mic-map/data` folder. Each saved mic map becomes a day folder, dated from its file name (`2026-07-15` and `2026_07_15` both work). When two files claim the same day, you pick which to keep. Days already in the data folder are left alone. Room names v1 forked by date (`4055-2026_07_15`) go back to the room (`4055`). A single old file can also be imported by putting it alone in a folder.

## Installing

Download the installer from the latest [release](https://github.com/matthew-murawski/mic-map-releases/releases/latest) or from the **Build** workflow's artifacts, and run it. It installs for the current user (no admin rights needed) and puts a Mic Map icon on the desktop. Windows 10 and 11 already include the WebView2 runtime the app uses; if a machine lacks it, the installer downloads it.

### Updates

Installed copies check GitHub for a newer release when they open (and every six hours while open). When one exists, a small **Update to x.y.z** button appears in the top bar. Clicking it saves the day, installs the update and restarts Mic Map. Nobody has to download anything.

To publish an update:

```
npm version patch        # or minor / major: bumps package.json and makes a v2.0.1 tag
git push --follow-tags
```

The version lives only in `package.json` (`tauri.conf.json` reads it from there). The tag build publishes a release with the installer and `latest.json` in the public [mic-map-releases](https://github.com/matthew-murawski/mic-map-releases) repo (this repo is private, and installed apps download updates without signing in). It needs two repository secrets: `TAURI_SIGNING_PRIVATE_KEY`, which signs the update, and `RELEASES_TOKEN`, a fine-grained token with Contents: read and write on mic-map-releases. The public half of that key is in `tauri.conf.json`. Keep a copy of the private key somewhere safe: if it is lost, installed copies can no longer update and each machine needs a manual reinstall with a new key.

## Developing

```
npm install
npm run dev        # the UI in a browser, with files kept in browser storage
npm test           # domain tests (parsers, CSV, geometry, import)
npm run app:dev    # the desktop app (needs Rust and the Tauri prerequisites)
npm run app:build  # the Windows installer, on Windows
```

- `src/domain`: data model and parsers (ported from v1), day files, CSV, room geometry, v1 import.
- `src/app`: edits on a day, autosave and navigation, the import flow.
- `src/storage`: the data-folder layout over a small file interface (Rust commands on desktop, memory in the browser).
- `src/ui`: the single-screen interface. `MapSvg` draws the map for both the screen and `map.png`.
- `src-tauri`: the desktop shell.
