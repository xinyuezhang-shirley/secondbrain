# Deskpet integration checkpoint

Implemented locally on 18 December 2026. This is the shared-context bridge phase; legacy promises, keepsakes and local history are preserved.

## Obsidian Mycoto (mycoto-companion 0.3.0)

The unused Idea and Ask menu slots now open Long-term goals and What next. Tasks, calendar, diary, dreams, search, promise checkboxes and existing capture behavior remain in place.

The bridge checks `app.plugins.plugins['second-brain'].api.version` for major version 1. With the API available it reads context, requests activities only after a user click, and records explicit outcomes through the API. Without it, it reads Personal System/Context/context.json and can show/filter the saved activity pool. An unreadable file keeps the last readable in-memory snapshot with a cached-state message; a future unsupported schema does not trigger a migration.

Start, Done and Not today can publish write-once events while the core plugin is unavailable. Add to today requires the core API so the core remains responsible for idempotent task capture. No client edits canonical JSON or makes an independent AI call. Goal notes and approved activity resources open only on click. API subscriptions are released on unload.

The build source was reconciled with the newer checked-in runtime bundle before editing: the old source/bundler still referred to pre-reorganization paths and an obsolete iframe implementation. The corrected bundler uses the current Electron-window companion, embeds the current core and bridge, validates its output syntax and does not change calendar export or secret storage.

## Restie / native Mycoto

The corkboard has a Second Brain entry opening a native panel with shared goals/monthly objectives, saved What Next activities, hobby states and recent accomplishments. Time/mode filters operate locally on the saved pool. There is no provider call and no background suggestion generation. Empty pools direct the user to What Next in Obsidian.

Start, Done, Not today and explicit hobby status changes publish new ULID files under Events/restie-deskpet/date/. A temporary file is flushed before exclusive publication; an existing destination is never overwritten. The panel reports that outcomes are queued until the core next consolidates them. No canonical file is written by the native client.

When shared context is available, Mycoto's personal-context prompt uses it rather than composing personal memory from the old stores. The legacy VaultBrain scan and inferred-interest/stuck-guess offers are suppressed in this mode. If no valid shared snapshot has ever been read, legacy behavior remains available. Existing stored files are not deleted, rewritten or mass-imported by this migration.

## Compatibility boundary

This is not a destructive migration of the old hobby loop. Existing local promises, checkpoints, keepsakes, character projects and ask/history stores remain intact, and the legacy corkboard still manages its existing promises. Those ids have no automatic one-to-one mapping to core goal/hobby ids. A later explicit migration can map and retire them without guessing associations or losing history. Home/Interests.md markers are not renamed or handed to a new writer here. The new shared panel uses canonical ids exclusively.

The core snapshot now includes accepted as well as suggested activities in its bounded What Next pool. This lets a freshly started pet mark an activity done after its acceptance was already consolidated. Paused and privacy-filtered behavior is unchanged; completed/dismissed activities leave the pool.

## Validation

- 16 Node companion tests: existing task parsing/capture plus snapshot filtering, schema/version rejection, ULIDs, explicit-only API calls, offline retries, canonical-file preservation and symlink protection.
- Companion browser check: actual menu and panels with a synthetic bridge fixture; no suggestion call on open, goal objective display, explicit suggestion and completion behavior.
- Swift client executable checks: schema, sensitive-field filtering, pause, cached reads, time/mode filtering, ULIDs, exclusive writes, canonical snapshot preservation and immutable-file collision handling.
- Full native source compiled against the installed Command Line Tools SDK. The normal SwiftPM/Xcode route was unavailable because the local full Xcode installation requires license acceptance; no system setting or license was changed.
- Existing core suite: 76 tests passed. Additional cross-app test passed: the real companion writer publishes an offline event, core consolidates it, and a new companion instance completes the accepted activity from the snapshot.
- Core plugin build passes. No tests used the real vault.

## Build and rollout

- Obsidian companion: `node obsidian-deskpet/src/bundle-mycoto.cjs`; tests: `node --test obsidian-deskpet/tests/*.cjs`; UI check: `node obsidian-deskpet/tests/ui-check.mjs` (uses the core's Playwright installation).
- Core: `npm run build` from obsidian-core; accepted-activity snapshot support is in 0.4.1.
- Swift client tests: compile SecondBrainClient.swift and tests/SecondBrainClientTests.swift together, then run the resulting executable. No app or vault access is required.
- The compiled, ad-hoc-signed native app is staged at `restie-deskpet/outputs/second-brain-build/Mycoto.app` (ignored by git), separately from the currently running Mycoto.app. Do not quit/restart Obsidian, reload Copilot, or overwrite pet memory stores as part of rollout.

The changes are source/build changes. Installed plugin files and running applications are not automatically replaced or restarted by these tests or this checkpoint.
