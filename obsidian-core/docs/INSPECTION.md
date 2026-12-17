# Second Brain — inspection

Date: 2026-12-17. Status: **first review checkpoint; implementation has not begun**.

## Scope and evidence

Inspected the repository at `~/Desktop/Projects/Second Brain`, whose origin is `https://github.com/xinyuezhang-shirley/secondbrain.git`, and the real iCloud vault through the path specified in the build prompt. `obsidian-vault` is a symlink to that vault, not a test fixture. Repository status was clean at the start. No applicable AGENTS.md was found in the inspected repository/vault trees or repository ancestor locations checked.

Read the repository README, existing `obsidian-core/PROMPT.md`, vault style guide, every `Home/*.base`, `Home/Interests.md`, the Book and Movie or Show templates, the four named task notes, and all five annual-plan notes. Inspected the installed companion's `main.js`, `core.js`, and `ui.js` integration paths, its manifest and the installed-plugin inventory. Inspected Restie's `MYCOTO.md`, `VaultBrain.swift`, `ObsidianTasks.swift`, `PromiseNotes.swift`, `MycotoMind.swift`, and the relevant `PlanGoals.swift` reader.

This is a source and filesystem inspection, not a running-app compatibility test. No secret values or plugin settings data were read. No external AI/provider request, build, installation, or vault modification was performed. The attached poem was not needed for this architecture inspection and was not used to infer personal facts. Private note bodies are not reproduced here.

## Vault as found

There were 371 visible Markdown files at inspection time, consistent with the approximate 370 in the prompt; the count can change as Copilot saves conversations. Top-level folders match the prompt: Archive, Attachments, Creative, Diary, Home, Inner Life, Library, Miscellaneous, Plans, Records, School & Career, Tasks, Templates, and copilot.

`Personal System/` does not yet exist. `Library/` exists but currently contains no files. Do not interpret that as no reading/viewing history: annual plans and creative review notes exist outside it. Do not relocate those notes or manufacture individual media records from titles alone.

Installed and enabled community plugins:

| Plugin id | Installed version |
| --- | --- |
| obsidian-importer | 2.2.0 |
| copilot | 4.0.10 |
| calendar | 1.5.10 |
| obsidian-tasks-plugin | 8.4.0 |
| homepage | 4.5.0 |
| templater-obsidian | 2.25.1 |
| mycoto-companion | 0.2.0 |

The installed companion's three inspected JavaScript files are byte-identical to `obsidian-deskpet/plugin/{main,core,ui}.js`. They are not at the deskpet folder root. Its UI has a queued request/reply bridge; capture previews precede saves, and task updates use stale-content fingerprints. Leave this bridge, UI, calendar export, and all companion files untouched.

## Binding property and Base conventions

`Home/Vault Style Guide.md` requires lowercase snake_case properties, list-valued `genres`, `people`, `themes`, and `related`, and blank unknown dates/ratings. `created` means note creation date; it is not evidence of when an older event happened. Publication years refer to the original book, not an inferred edition. Preserve imported creative writing and line breaks.

The Book template has `type: book`, author, publication_year, media_status, rating, genres, format, cover, source_url, date_started, date_finished, date_precision, and created. Its initial status is `want-to-read`; allowed states are want-to-read, reading, finished, paused, abandoned. The body has My reaction, Themes and ideas, Quotations, and Related sections.

The Movie or Show template chooses `movie` or `show` through an interactive Templater expression. It has creator, release_year, media_status, rating, genres, cover, source_url, date_watched, date_precision, and created. Its initial status is `want-to-watch`; allowed states are want-to-watch, watching, finished, paused, abandoned. The body has My reaction, Favorite scenes and ideas, and Related sections. Automated pinning must resolve these expressions deliberately; copying unexpanded Templater text would not create a usable note. Do not invoke an interactive type picker during a background operation.

Books.base filters on `type == "book"`; Media Library.base filters on movie/show. Both exclude Templates, Archive, and copilot but do not require Library folder membership. Both use `note.cover`, contain-fit, 190 px cards, and a 30-item limit. Consequently a correctly typed new Library note qualifies, though an existing view limit can affect visibility. Deduplicate against matching typed notes throughout the permitted vault before creating a new one.

Projects.base uses `type: plan` and active/waiting status; it also has a review view for missing status. Recent Notes.base selects several content folders, but not the future Personal System folder. Creative Library.base has a Writing view targeting `Creative/Writing and Poems`; do not assume that includes `Creative/Poems`. Dreams and Records Bases retain their specialized filters. Do not change any Base to accommodate the plugin.

Covers must be downloaded into Attachments/Covers and linked locally. Never insert remote image embeds into private notes. Existing notes keep native theme colors, system typography, and their current layout. The requested bundled serif/mono fonts and paper palette belong only inside `.second-brain` plugin views; this reconciles the plugin design request with the guide's native-note styling.

## Shared interests and task contracts

`Home/Interests.md` contains paired confirmed, guessing, and steps markers exactly as specified. Its current confirmed block names four interests. Those confirmed lines are explicit input; adjacent guesses and generated evidence descriptions are not additional confirmed personal claims.

`VaultBrain.swift`, `InterestsNote.sync`, rewrites the entire confirmed and guessing block from Restie's local MemoryBook. Bullet format is `- label — why`. It preserves text outside those blocks. `PlanGoals.swift` reads steps as `- name — yearly goal — next tiny step`, and reads the current year's annual plans plus Media Plans and Home notes. Preserve all six marker strings and this em-dash format.

**Compatibility conflict:** the inspected `InterestsNote` implementation writes confirmed interests from local memory; it does not import arbitrary newly added confirmed lines into that memory. Thus a Second Brain write-back can be overwritten by a later Restie sync. Atomic file replacement does not resolve this logical multi-writer conflict. The future integration needs an ownership handoff or a cooperating merge protocol. Until then, preserve canonical confirmations in Second Brain, import existing lines without echo loops, and do not claim lossless bidirectional synchronization. This must be resolved before delivering the write-back feature; no pet modification is authorized in this phase.

Task Inbox has `## Capture` and `<!-- Add your tasks here. -->`. The installed companion's `core.appendTask` inserts immediately after that marker; without it, it appends at the end of the file. Restie's capture additionally falls back to the Capture heading and deduplicates identical task lines. New What Next captures should use Obsidian's current-content processing, preserve the marker and sections, sanitize to a single task line, and avoid duplicate captures on event replay.

Weekly Tasks is a Sunday-first Markdown table with `<br>`-separated tasks, plus an area table. Existing placeholders are filtered by the pets. Restie's scan runs about every two minutes, handles due/scheduled dates and priority markers, skips fenced examples, and ignores undated plan-outline checkboxes outside the inbox/weekly notes. Someday and promises are excluded from its plain-task list.

Promises.md is owned by Restie's PromiseNotes renderer. It uses `#promise`, an eight-character id after `🆔`, scheduled dates, and completion dates. It pulls checkbox changes before rewriting current promises and the last 12 completed promises, comparing against a local last-written copy to avoid stale reopens. Second Brain must not replace this note, migrate its ids, or use its limited Done section as a permanent accomplishment archive.

## Existing history and seeds

Annual-plan history includes two 2025 notes, two 2026 notes (including Becoming), and one undated resolution note. Their missing statuses and dates are intentional unknowns. There are both checked and unchecked items; do not treat everything in those notes as an active goal or assign completion dates where none exist.

The current prompt is the authority for new confirmed preferences and editable 2027 seeds. Keep those separate from historical imports and inferred patterns. Becoming combines personal reflection with character-study topics, so a permitted-folder rule alone is insufficient for sensitivity classification. Creative work is project context, not autobiographical evidence. Read specific project notes before generating a scene-specific activity; no scene has been inferred in this inspection.

## Restie's existing memory and privacy boundary

VaultBrain locates the vault from a saved setting or Obsidian's vault registry, scans locally, and retains titles, folders, and wikilinks for inference. Its exclusions include attachments, archive, records, templates, copilot, hidden folders, and selected sensitive-title patterns. Diary and Inner Life are not globally excluded by that scanner. Do not reuse these exclusions as Second Brain's external-AI permission policy.

MemoryBook already persists interests, assumptions, and letters through `MycotoPaths.vaultMemory`. MycotoMind persists an ask ledger, behavioral signals, and character projects through `MycotoPaths.mind`. Its prompt context includes hobbies, tasks, promises, lessons, answered questions, keepsakes, and the pet's own diary. The architecture document also describes loop and hobby state outside the vault.

**Architecture conflict:** “no other app keeps its own long-term memory” is the target architecture, not the current implementation. Achieving it requires a later Restie migration. Adding context.json and event ingestion alone will not make existing pets read that snapshot or stop their old persistence. Preserve their state and behavior now; do not delete or silently import local stores.

Second Brain must enforce the requested defaults independently: no Diary, Inner Life, Records, Archive, copilot, or Attachments content in external prompts. Also exclude generated system material, hidden/configuration files, and user-denied individual notes from extraction. Prevent indirect leakage through derived statements, evidence paths, links, activity descriptions, or cached results. Sensitive goals must be absent from pet snapshots by default. Local-only statistics remain opt-in.

## Secret storage and calendar

The installed companion checks `app.secretStorage.getSecret/setSecret`. On success it removes legacy calendar fields from ordinary settings. However, on failure or absence it falls back to storing links in plugin settings. **Do not copy that fallback for AI keys.** Second Brain must disable provider calls quietly when secure storage is unavailable and keep keys out of data.json, the vault, logs, and the repo.

The macOS calendar export writes a temporary file and renames it to `~/Library/Application Support/Mycoto/google-calendar.json`. It includes configuration/source flags, write/fetch timestamps, dates, event titles/times/all-day flags, and errors, rather than secret feed URLs. The documented cadence is ten minutes and the horizon is fourteen days. Preserve that path and format; Second Brain does not need to own the calendar feed.

## Requirements to make concrete in the schema phase

These are implementation constraints identified by inspection, not completed features:

- One designated Obsidian writer device for canonical Personal System files. Two open installations of the same plugin are still two writers; a lock file synced through iCloud is not a reliable distributed lock. Secondary devices must remain read-only until explicit ownership transfer.
- Atomic rename protects one file, not a multi-file consolidation. Use replay-safe reducers and durable recovery bookkeeping so a crash between domain writes and processed.json cannot double-count progress or lose events. Publish context only from a consistent generation.
- Validate schema versions, app/path agreement, ULIDs, event payloads, and references before applying events. Ignore incomplete temp files; preserve invalid/conflicting events for diagnosis. Define deterministic event ordering, late-event behavior, duplicate-id collisions, and immutable event publication.
- The prompt's sample event and memory record omit some globally required schema/timestamp fields. Publish complete versioned schemas while documenting which immutable event timestamps substitute for created/updated, or include those fields explicitly. Do not silently implement incompatible examples.
- Memory deletion needs tombstones/suppression so historical event replay or unchanged imports cannot resurrect it. Rebuild derived profiles, cached suggestions, and context without deleted content. Distinguish deletion from retirement and from the separate permanent accomplishment archive; explain backup retention accurately.
- Stable shelves are persisted state. Opening a view, consolidation, restarts, or background indexing must not replenish them. Feedback can mark/remove an item without inventing a replacement. Refresh respects pins and the permanent rejected/hidden/finished exclusion history.
- Verification providers cover books, audio, and films well, but the prompt does not specify verification contracts for every course, essay, skill, experience, or creative prompt. Define category-specific evidence rules; do not fabricate external identifiers for locally authored exercises.
- Work hours are not specified. Do not infer them from the user's new job. Explicit What Next requests are permitted; unsolicited suggestions must remain off until work-hour behavior is configured.
- Provider access, bundled font licenses/assets, Obsidian APIs, and verifier responses still need targeted documentation checks during implementation. They were not tested in this local inspection.

## Next checkpoint and change boundary

After this inspection is reviewed, implement schemas, shared contracts, fixture-only tests, atomic persistence/event recovery, permission-filtered context, and seeds. Then produce the static light/dark design preview and stop again before building the full UI.

The root gitignore excludes node_modules and some existing plugin settings, but not every possible future data.json location. Add narrowly appropriate plugin ignores before implementation artifacts are committed. The future installer must back up community-plugins.json, compare installed versions, preserve other plugins, and request review before replacing a newer build.

Only this inspection document was created for this checkpoint. No Personal System data, templates, Bases, existing notes, pet code, settings, or installed plugins were changed. No tests were run against the real vault. All later automated tests must use `obsidian-core/test-vault/` or temporary fixture copies.
