# Restie deskpet (Mycoto room): connect to Second Brain

Open your coding agent in `~/Desktop/Projects/Second Brain` and give it this file.

## What this is
`restie-deskpet/` is the native Swift Mycoto room: the floating pet, needs and daily life, the Rusty/Restie loop with goals, checkpoints, tiny steps and promises, the hobby pages and keepsakes. `MYCOTO.md` describes it. It already reads the vault (`Room/VaultBrain.swift`, `ObsidianTasks.swift`, `PromiseNotes.swift`, `PlanGoals.swift`) and keeps its own memory (`MemoryBook`, `MycotoMind`). Its job in the system is leisure: hobbies, creative projects and gentle suggestions for free time. It is not obligations; that is the Obsidian deskpet's job.

Read `shared/AGENTS.md`, `shared/INTEGRATION.md`, `shared/schemas/` and `MYCOTO.md` first. Inspect the Swift sources above, write `restie-deskpet/docs/INSPECTION.md`, and stop for review.

## Phase A: read Second Brain, report back (this prompt)
1. **Read context.** Load `Personal System/Context/context.json` from the vault VaultBrain already finds. Validate `schema_version`, keep the last valid snapshot if the file is missing or of an unknown version, and re-read when `generation` changes, checking at most every 2 minutes. Never write it.
2. **Hobbies.** Show each hobby's Second Brain status (active, curious, dormant, paused on purpose, seasonal, retired) on its hobby page. Changing the status in the room publishes `hobby.status_changed`. A dormant hobby gets a small, inviting suggestion ("Sketch one character from your novel for 15 minutes"), never a reminder that time has passed.
3. **Pinned discoveries in suggestions.** When Mycoto proposes something to do at home, she can draw on `context.pinned` (for example "Want to try the first lesson of the drawing course you pinned? About 20 minutes."). Opening it publishes `activity.accepted`.
4. **Her own suggestions are shared.** Before Mycoto offers an activity, publish `activity.suggested` with the complete activity record (see `activity.schema.json`, app `restie-deskpet`). Map her three answers: "Let's do it" publishes `activity.accepted` and opens the resource, "Maybe later" publishes no event, and "Not today" publishes `activity.dismissed` with the feedback. Finishing a check-in with "did it" publishes `activity.completed`. Check `context.what_next` first so she doesn't repeat what the Obsidian deskpet offered, accepted or completed today.
5. **Preferences.** Only an explicit statement in HobbyChat ("I love portrait drawing", or tapping "that's me") publishes `preference.stated`. Her own guesses publish `observation` with confidence below 0.5. Fiction and character work are project context, not facts about Shirley.

## Event publishing in Swift
Follow INTEGRATION.md exactly: path `Personal System/Events/restie-deskpet/<YYYY-MM-DD>/<ULID>.json`, a standard 26-character ULID, and a date that matches `at` in the local timezone. Write a uniquely named non-`.json` temp file in the same folder, flush and close it, then publish with an exclusive operation that fails if the name exists (`link(2)` followed by `unlink` of the temp file, or `renamex_np` with `RENAME_EXCL`). Never use a replacing rename. Treat identical bytes at the final name as success and a different payload as an error. Never put secrets or free personal text beyond what the schema allows into an event.

## Leave alone in this phase
`MemoryBook`, `MycotoMind`, `loop.json`, keepsakes, `Home/Interests.md` (which Restie still owns), `Tasks/Promises.md` and the calendar reader. Migrating Restie's memory into Second Brain is a separate Phase B prompt, written after this phase is reviewed.

## Rules
- No guilt wording, no streaks, and nothing at quiet hours (none between 10pm and 8am). The existing three-a-day banner limit still applies.
- Build with `./build-app.sh` to `outputs/Mycoto.app`. The app finds its project from its own location. Update `MYCOTO.md` with a short "Second Brain" section.
- Tests use a temporary vault copy. Cover: reading context, a stale or unknown version, exclusive publication (including a retry with identical bytes and a conflict), the suggest, accept, dismiss and complete sequence, and no duplicates with the Obsidian deskpet.
- Stop for review after the inspection and again after the hobby page changes.
