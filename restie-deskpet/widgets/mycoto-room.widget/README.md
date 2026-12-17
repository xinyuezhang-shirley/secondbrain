# Mycoto's room (Übersicht widget) — retired

The live room is now a Swift window in the Mycoto app (`Sources/LumiPet/Room/`), above desktop icons and below other windows, with dragging and Mycoto walking inside it. This widget was the Phase 1 wallpaper prototype. Leave it unlinked unless you want the old behind-icons look.

## Setup

```sh
./scripts/copy-room-assets.sh        # copies art into assets/ and builds lib/layout.generated.js
ln -sfn "$PWD/widgets/mycoto-room.widget" \
  "$HOME/Library/Application Support/Übersicht/widgets/mycoto-room.widget"
```

`assets/` and `lib/layout.generated.js` are generated; re-run the script after the room pack changes. Set `ROOM_PACK=/path/to/cleaned` to use a different pack.

## Tuning

In `index.jsx`: `ROOM_WIDTH` (430 pt), `TOP` (measured from below the menu bar), `RIGHT`. Everything scales by `ROOM_WIDTH / 1774`. Room art uses smooth scaling; it isn't on an exact pixel grid.

## Clicks

The widget ignores clicks (`pointer-events: none`). Übersicht only passes clicks to widgets when an interaction shortcut is set and it has Accessibility access, so room clicks will be detected by the Mycoto app instead.

## Art that doesn't exist yet

Swapped in through `spriteFile()` in `index.jsx` once the files are added to the room pack:

- `*_night.png` for each object (until then, a CSS night tint)
- `door_open.png` (until then, a dark doorway drawn over the door)
- `mail_slot_empty.png` (until then, the letter is simply hidden)
- `clock_face.png`, `clock_hand_hour.png`, `clock_hand_minute.png` (rotation code behind a flag, off)
- `lamp_off.png`, `monitor_off.png`
