# Mycoto — architecture as built

Mycoto is Shirley's desktop character. This repo holds the native macOS app (Swift, started as "LumiPet"). Home: `/Users/shirleyzhang/Desktop/Projects/Second Brain/restie-deskpet`. The Übersicht widget in `widgets/` is a retired prototype of the room; `widgets/mycoto-room.widget/data/` is now the daily-life design folder.

## Pieces

| Piece | Where | Role |
| --- | --- | --- |
| App | `Sources/LumiPet/` | Room, floating pet (hidden until summon), chat, nudges, focus timer |
| Room | `Sources/LumiPet/Room/` | Desktop room window and Mycoto living in it |
| Sprites (runtime) | `Sources/LumiPet/Resources/` | Walk frames, reactions, sprite sheet, assembled room |
| Room-pack sources | `art/room-pack/` | Cleaned assembled scene + wallless variants; drop new GPT strips in `art/incoming/` |
| Pack scripts | `scripts/room-pack/` | Diff/extract helpers that built the room sprites |
| Daily-life data | `widgets/mycoto-room.widget/data/` (mirrored in `Sources/LumiPet/Resources/room/data/`) | Spots, walk graph, objects, needs, activities, animations — JSON only, Phase 1 |
| Ask Shirley worker | `../../xinyuezhang-shirley.github.io/workers/portfolio-view-counter` (separate repo) | Chat, owner retrieval, device tokens |

## Room window (Swift)

- Size: 430 × 215 pt (`RoomChrome.width`). Default top-right, 8 pt below the menu bar, 24 pt from the right edge. Drag to move; position is saved. Menu bar → **Reset room position** restores the corner.
- Window level: `normal - 1` — above Finder's desktop icons, below every normal app window.
- Transparent pixels ignore clicks so the desktop around the furniture still works.
- Sprites come from `layout.json` in `Resources/room/`, scaled by `width / 1774`, smooth interpolation.
- Mycoto is always the same height (~58% of the door, 245 px in art space), upright. She draws in front of plant, bookshelf, stool, and bed.
- **Current life (Phase 4):** needs decay and the JSON scorer pick what she does. Missing strips use walk/reaction fallbacks. State is `~/Library/Application Support/Mycoto/life.json`.
- **Door** (or **⌥⇧M**, or the menu-bar heart) summons her. Clicking her in the room only pokes her. **Mailbox** opens chat. **Laptop** starts a 25+5 pomodoro while she stays put (including asleep on the bed). The timer is a bubble over her, not on the screen, and does not walk her to the desk. Send her home with the same hotkey, the menu item, or her context menu. After 3 minutes with no click/drag/chat she heads home on her own.
- Lights follow her: off while she sleeps or is away, on when she is awake in the room. The monitor is on only while she sits at the desk. A wall switch by the door toggles the lamps.

## Daily-life behavior (Phase 4)

Needs-and-context, not a patrol loop. Every 20–90 s of world time (or when an activity ends / an interrupt fires), score eligible activities:

`score = base × time_of_day_curve × need_pressure × context_bonus × novelty × random(0.8–1.2)`

Pick weighted-random among the top 3. Then: walk the graph → enter anim → loop + micro-idles → exit anim → apply effects.

Interrupts, high to low: summon > calendar/focus alarm > you returning after 15+ min > music starting > weather > her needs.

Each local day gets a seed (wake ±45 min, chatty, hobby, tidier-day). Persist needs, plant water, bed, seed, last 20 activities.

Context feed (Phase 2) writes `~/Library/Application Support/Mycoto/room-state.json` every 15 s (weather hourly). Sun/moon are local math; weather is Open-Meteo (lat/lon only); idle, front app name (never window titles), music playing/not, calendar, pomodoro, battery, unread. App categories live in `app-categories.json` (editable copy in that same folder). Overlay: menu **Show context overlay**, option-click the clock, or option-shift-click the room. Location and Music/Spotify Automation prompts appear once with a reason; deny Location and she uses Stanford (37.43, −122.17).

Lighting (Phase 3) follows the sun: `window_{dawn,day,golden,dusk,night,rain}.png` swap in with the furniture, then sourceAtop tints every opaque pixel so the window shades with the room; wallpaper never becomes a wall; lamp glow sits under the fixture lids; clock hands are chunky pixels from world time. Open the context overlay and use **1× / 60× / 600×** plus dawn/noon/sunset/night. At 600× a full day is about two and a half minutes. Her walk loop freezes while warped so you can watch the room. Clicking her while she sleeps keeps her on the mattress.

### How to add an activity (under 5 minutes, once the engine exists)

1. `animations.json` — name, strip file, frames, fps, fallback.
2. `activities.json` — preconditions, spot, enter/loop/exit, duration, effects, cooldown, base, time curve, need.
3. New place? `spots.json` + an edge in `walk-graph.json`.
4. New object state? `objects.json`.
5. Art is optional. Fallback plays until `mycoto_<name>.png` lands.

Details: `widgets/mycoto-room.widget/data/README.md`.

## Rusty loop experiment (Restie spec on the desktop)

Commit → nudge → do → check in → capture → adjust → see progress. Words everywhere: **Goal**, **Checkpoints** (3–5), **Tiny steps** (this week's promises, max 3). State: `loop.json`, `my-keepsakes.json` (+ `keepsake-photos/`), `mailbox.json`.

| Object | Job | Opens | Signal |
| --- | --- | --- | --- |
| Mycoto | Talk | her "!" question, else a Talk / Work with me menu | "!" bubble over her head |
| Clock | Do | Work with me: pick a note or "just hang out", 10/25/45/60 min | glows while a session runs |
| Desk (and monitor, notebook) | Plan and track | Corkboard → hobby pages | "This week" strip on the wall above the shelf |
| Shelf | Remember | Keepsakes: All / Me / Mycoto / by hobby, pin up to 4 | — |
| Mailbox | Remind | reminders at the promised time (+ quiet banner, 3/day, none 10pm–8am) | red dot |

- **"!" priority, one at a time** (`LoopTalk.currentSignal`): check-ins on promises → overloaded day (Obsidian to-dos only feed this; skip one so the hobby step fits, once a day) → next-step planning → stuck guess (low) → her own story (every 3+ days). Mailbox never holds conversations; the "!" never holds reminders.
- **Check-in ladder** (once a day per promise): did it / not yet → 1st: tomorrow / new time / smaller → 2nd: smaller / work on it with me now → 3rd: keep trying / save for later / let it go. Did it → note comes off, log updates, offer keepsake or "that finished <checkpoint>" → checkpoint celebration → first step toward the next one.
- **Onboarding / + New hobby** is a chip-first chat (`HobbyChat`): tour → what you miss → goal or keep-in-life → goal → suggested checkpoints → why → tiny step → when → calendar (once) → 🐾 promise. Works without the website brain; the model only improves suggestions (falls back after a few seconds).
- **Talk bubble vs narration:** her questions/answers draw in a bone bubble under the room; idle narration is plain muted text. Diary pages and souvenirs no longer arrive as mail; they're Mycoto's keepsakes.
- **Debug:** `MYCOTO_SNAPSHOT=<dir>` (with `CFFIXED_USER_HOME` pointing at a scratch home) saves PNGs of the room, corkboard, hobby page, keepsakes, and onboarding chat, then quits.

## Shared with the Obsidian Mycoto

- **Calendar = Google Calendar, through the Obsidian pet.** The plugin (`.obsidian/plugins/mycoto-companion` in the vault) keeps the secret iCal links in Obsidian's secret storage, and every 10 minutes (and when links change) writes the next 14 days of events, titles and times only, to `~/Library/Application Support/Mycoto/google-calendar.json`. That file is local to this Mac, not in iCloud. `Room/GoogleCalendar.swift` reads it for the next event, overload, and "tonight 8:30pm (free)" time chips. Apple Calendar/EventKit is no longer used. If Obsidian hasn't run in a day, the file is stale.
- **Promises live in `Tasks/Promises.md`.** `Room/PromiseNotes.swift` writes this week's promises (and the last 12 done) in Tasks-plugin syntax: `- [ ] step (hobby, 7pm) ⏳ date #promise 🆔 id`. Checking one off in Obsidian (or in the Obsidian pet) counts as "did it"; unchecking reopens it. The Obsidian pet's Tasks view shows them under a separate **🐾 Promises** heading, not with plain tasks. The to-do scan (`ObsidianTasks`) skips this note, so promises are never suggested for skipping.

## Mind (how she grows instead of only remembering)

`Room/MycotoMind.swift`, state in `~/Library/Application Support/Mycoto/mind.json`.

- **Ask ledger.** Every question (guess, work check-in, next bit, skip) is logged with its answer. Guesses she already tried or you agreed to never come back. "later" on a notebook guess waits 5 days. The chat prompt lists answered questions so the model does not re-ask them.
- **Lessons.** Signals (`work_yes/no`, `skip_taken/kept`, `restart_taken`, `guess_yes/no`, `next_told`) become plain sentences (shelf → "what she's learned about you") and change behavior: two "not yet"s in a row shrink the next bit (`PlanGoals.smaller`) instead of asking again; check-ins move to the hour you actually answer "yes"; tasks you kept are never suggested for skipping, and ones like what you skipped before score higher.
- **Her own projects.** Each hobby becomes a project of hers (`CraftProject`). Finishing a hobby activity in the room advances it; at 12 sessions she finishes it and starts another. Souvenirs, room lines, diary pages, and the "about you" chat read from it.
- **Character.** `MycotoCharacter.bible` plus `context()` (hobbies, list, skip pick, lessons, answered questions, projects, souvenirs) is the system prompt for chat and background prompts. The worker uses it when the app sends `persona: "mycoto"` (owner token only); older workers fall back to a trimmed primer turn.

## Skip

Shirley's list is the one the Mycoto Obsidian plugin shows. `Room/ObsidianTasks.swift` scans the vault every 2 minutes and keeps: checkboxes in `Tasks/Weekly Tasks.md` (day columns = planned that weekday) and `Tasks/Task Inbox.md`, plus any task elsewhere with a real `📅` due or `⏳` scheduled date. Undated checkboxes inside plan notes are outlines and are ignored. Home.md's folder exclusions still apply (Templates, Archive, copilot, Needs Review, Records, Completed Task Archive, Someday / `#someday`, annual and media plans). Priority comes from `⏫🔼🔽`. New tasks from chat, the survey, or the desk panel are appended to Task Inbox under `## Capture`, which is the only write.

Skip candidates are today's load only: today's Weekly Tasks column, undated inbox items, and anything due today or overdue. Later-this-week items go into her chat context but are never suggested for skipping. Skipping is for today only, and there is one decision per day: once you answer "skip it" or "I'll keep it", she stops suggesting until tomorrow. If you turned down 3+ suggestions in the last week and took none, she waits for 5+ tasks before suggesting. Otherwise she picks one when there are 2+ candidates (or 1 on a busy or late day), says it in the room bubble at most twice a day (never during focus), and keeps the pick in the mail slot. Scoring favors low priority, undated items, heavy lock-in work, and things like what you skipped before; tasks you kept are never suggested again.

## Existing art (audit)

Walk: front/back 265×336, left 212×318, right 212×317, 8 fps. Reactions 360×340 (click, drag, focus, work, sleep, notify). Sleep frames are upright snooze (opaque from y=147), not lying down. No back-seated typing, watering, curtains, or emote strip yet — `animations.json` maps each new action onto these plus a tiny emote.

Room pack is the cleaned assembled scene plus Batch 1 window skies in `art/incoming/` and `Resources/room/window_*.png`. Still missing curtains-closed, lamp-on, monitor-off, door-open, and clock-hand sprites — `objects.json` lists fallbacks.

## Not built yet

Asset pipeline, notebook UI (`mycoto://` tabs), privacy layer.


## Second Brain bridge (18 December 2026)

The corkboard now has **Second Brain · goals & what next**. It reads Personal System/Context/context.json, shows shared goals and saved activities, and publishes explicit outcomes under Events/restie-deskpet/. It works while Obsidian is closed; changes are consolidated when Second Brain next runs. It does not generate new AI suggestions itself.

When a shared snapshot is available, MycotoCharacter.context uses its permission-filtered personal context and VaultBrain skips the old scan and inferred-interest/stuck-guess offers. Existing local promises, milestones, keepsakes and history are preserved, not silently converted or deleted. See ../shared/PET-INTEGRATION.md for the tested bridge and remaining legacy migration boundary.

The shared panel now offers My journey / What next, compact and expanded sizes, real milestone confirmation, next-step editing, cached activities, local artwork, and explicit Today/refresh deep links into the core. See shared/INTEGRATION.md for the 1.1 additions.
