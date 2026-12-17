# Mycoto daily-life data (Phase 1)

Canonical tunables. Engine code (later phases) must read these files instead of hard-coding numbers.

This folder is the source of truth. A copy also lives at `Sources/LumiPet/Resources/room/data/` so the Swift app can bundle them.

| File | What |
| --- | --- |
| `existing-frames.json` | Audit of frames already in the app (sizes, walk loops, reaction bboxes). |
| `spots.json` | Places she can stand / sit / lie. Art space 1774×887, feet = baseline. |
| `walk-graph.json` | Floor line, connections, sit/climb transitions. |
| `objects.json` | Changing objects, sprites, fallbacks, lighting fades, layout boxes. |
| `needs.json` | Eight needs, decay, restore, pressure formula. |
| `activities.json` | Catalog, scoring, interrupts, daily seed, time anchors. |
| `animations.json` | New strips + fallback to existing walk/reaction frames + emotes. |

Phase 2 writes live context to `~/Library/Application Support/Mycoto/room-state.json`. Phase 4 reads these catalogs and persists `life.json` beside that file.

## Persistence (Phase 4)

Save to the app state folder (with localStorage-style UserDefaults fallback):

- needs (all eight, 0–100)
- plant water level
- bed made/unmade
- curtains / window sash / lamps (so a restart mid-evening does not snap)
- daily seed + local date
- last 20 activity ids
- mug steaming-since timestamp

## How to add an activity (target: under 5 minutes)

1. Add a named animation in `animations.json` (strip filename, frame count, fps, fallback).
2. Add a row in `activities.json` with: `preconditions`, `spot` (must exist in `spots.json`), `animations.enter/loop/exit`, `duration_s`, `effects`, `cooldown_s`, `interruptible`, `base`, `time_of_day_curve`, `need`.
3. If she needs a new place to stand, add it to `spots.json` and an edge in `walk-graph.json`.
4. If she changes an object, the object id must exist in `objects.json`.
5. Drop art at `mycoto_<animation>.png` later; until then the fallback plays.

## Incoming art

GPT strips and room variants go in `art/incoming/` (created in a later phase). Naming is in the daily-life spec Batch 1–3. Missing files keep using fallbacks.
