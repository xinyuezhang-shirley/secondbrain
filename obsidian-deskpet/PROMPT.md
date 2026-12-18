# Obsidian deskpet: connect to Second Brain

Open your coding agent in `~/Desktop/Projects/Second Brain` and give it this file.

## What this is
`obsidian-deskpet/` is the Mycoto companion, the Obsidian plugin `mycoto-companion` (Live2D character, Home, Tasks, Calendar, Diary, Dream, Idea and Ask). Its source in `obsidian-deskpet/plugin/` matches the copy installed in the vault. Readable sources are in `obsidian-deskpet/src/`. It runs in the same Obsidian app as the new Second Brain plugin (`obsidian-core/`, plugin id `second-brain`).

Before anything else, read `shared/AGENTS.md`, `shared/INTEGRATION.md`, the schemas in `shared/schemas/`, `obsidian-core/design/DIRECTION.md` and `obsidian-core/src/plugin/main.ts`. Then inspect the companion's `main.js`, `core.js` and `ui.js`. Write what you find, and any conflicts with this prompt, to `obsidian-deskpet/docs/INSPECTION.md`, then stop for review.

## Dependency
This prompt needs the Second Brain plugin API, `app.plugins.plugins['second-brain'].api`, version 1, with getContext, getGoals, getCurrentObjectives, suggestActivities and recordActivity. If the API is missing, or the Second Brain plugin is disabled, fall back to reading `Personal System/Context/context.json` read-only. In that case, show a quiet line saying the goals and suggestions come from Second Brain and it isn't running, and leave suggestions unavailable. Never compute your own goals or suggestions, and never keep a second memory.

## Changes
1. **Replace Idea with Goals.** Idea capture stays available from Home's quick capture, so only the menu tile and panel change. Show this month's objective for each learning journey (or the next one if the current month has none, labelled with its month), active long-term goals (practice goals with no percentage or completion bar), active projects, the three most recent accomplishments, and goals not opened in a while. List the last ones neutrally ("Not opened since 2 Nov"), never as overdue. Each row opens its readable note under `Personal System/Goals/`.
2. **Replace Ask with What Next.** Show time chips (5, 15, 30, 60, 120+ min), a mode (Surprise me, Learn, Make, Rest, Move, Revisit a hobby) and an optional energy level, then a "Suggest three" button that calls `api.suggestActivities`. Show 3 to 5 results, each specific enough to start without planning. Actions:
   - Start: opens the resource or note and records `activity.accepted`.
   - Add to today: appends one sanitized line to `Tasks/Task Inbox.md` with the existing `core.appendTask`, after the `<!-- Add your tasks here. -->` marker, and records `activity.accepted`. Include the activity id as a hidden `🆔 act-…` suffix only if the Tasks syntax allows it without breaking existing filters.
   - Later: no event, and it stays in the pool.
   - Not today: records `activity.dismissed` with the feedback text.
   When a Task Inbox line carrying an activity id is checked off, record `activity.completed`. Suggestions appear only when asked. Nothing is unprompted.
3. **Keep Copilot reachable** as a command-palette command ("Mycoto: Ask your vault (Copilot)"), not a menu tile.
4. **Moods.** Reuse the existing expressions: goals uses the old idea mood, and what next uses the old ask mood. Keep the character, physics, menu bar app, calendar export, Promises handling, Dreams, Diary and Tasks exactly as they are.

## Rules
- Record events through the Second Brain API when it is available, otherwise by publishing files exactly as INTEGRATION.md describes, with app `obsidian-deskpet`, one ULID file per event and exclusive publication. Do not write canonical files.
- Before showing suggestions, check `context.what_next` and activity history so you don't repeat something the Restie deskpet already offered, accepted or completed today.
- Keep the companion's own visual style, but drop any wording that sounds like a slogan. Labels are plain: "Goals", "What next", "Suggest three".
- Bump the plugin version to 0.3.0. Update `install.cjs` so it backs up the installed plugin folder and community-plugins.json to `~/Library/Application Support/Second Brain/backups/` and then replaces the old version on request. Never touch `data.json` or the calendar secrets.
- Tests run against `obsidian-core/test-vault` or temporary copies, never the real vault. Cover: the API missing, a stale context, each What Next action producing the right event, Task Inbox append and check-off, and no duplicate suggestions across pets.
- Stop for review after the inspection, again after Goals, and again after What Next. Install into the real vault only when asked.
