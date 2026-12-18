# Steps 5 to 8 checkpoint (ready for review)

17 December 2026. Plugin 0.3.0, API 1.0.0.

Done:
- Step 5, Memory: memory view (guesses to review, grouped kinds, past records, "Kept on this Mac" privacy section), edit, confirm, temporary/paused, profile, delete, teach. Incremental, hash-based "Learn from recent notes" that skips excluded folders, Creative/, Library/Reviews, Tasks and Home, sends excerpts only and caps inferred confidence at 0.45. Per-note exclusion from the file menu and a command. Deleted statements are now stored only as `sha256:` hashes; older plain entries are migrated on the next consolidation.
- Step 6, Goals: Now, Monthly review and Year in review; journeys with monthly objectives and "what I learned"; progress, completion to accomplishments, goal creation and deletion, hobby status.
- Step 7, What Next: time, mode, energy and automatic time of day; real project notes; offline fallback; Let's do it, Add to today (deskpet format, idempotent), Maybe later, Not today, all logged.
- Step 8, API: frozen, versioned, permission-filtered, never promotes inferences. INTEGRATION.md, AGENTS.md and README updated. The installer now also refreshes Personal System/Integration Guide.md, and README.md only when it is still the generated text.
- Tests: 71 Vitest tests (20 new in tests/later.test.ts). `npm run ui:check` covers What Next, Goals and Memory at 1440 and 390 px, light and dark.

Open:
- The Obsidian command line is disabled on this Mac, so the plugin cannot be reloaded automatically. Toggle it off and on in Settings, Community plugins.
- Event files are write-once, so the original event that stated a since-deleted preference still exists under Personal System/Events/obsidian/. Every output drops it. Compacting processed events is a possible later change.
- The record designs from commits 3823ed1 and 6caf414 (and the newer design commits) are not followed yet, as asked.
