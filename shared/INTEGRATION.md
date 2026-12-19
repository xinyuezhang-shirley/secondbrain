---
schema_version: 1
---
# Second Brain integration contract

Contract version 1, source/build version 0.6.0, December 2026. The Second Brain plugin consolidates events on load and every 3 minutes while Obsidian is open. Updating the source build does not automatically update the installed vault plugin. This contract supersedes the original prompt where the user approved inspection decisions.

## Ownership

Second Brain is the canonical writer for all files under Personal System except producer event files. This Mac is the designated writer. `System/writer.json` records a UUID device_id, ownership epoch and timestamps. The matching local identity is stored outside iCloud in `~/Library/Application Support/Second Brain/device-id.json`; never copy it to another Mac or commit it. Other desktops may read context and publish their own events, but must not consolidate, seed, migrate or edit canonical files.

First initialization claims only an unowned folder. Subsequent initialization never replaces an owner. Transfer is explicit: stop activity on the old writer, finish sync, recover pending work, call `transferOwnership(expectedOwner, newOwner)` on the current owner, finish sync again, and only then start the new writer. Incremented epochs invalidate old pending transactions. Do not run both writers while transfer propagates. iCloud is not a distributed lock service, and offline ownership transfer cannot be made safe by this contract alone.

Restie remains owner of Home/Interests.md and its three marker pairs. Second Brain reads only the confirmed block and never writes any block in this build. New confirmations are canonical in memory.json. Do not edit Tasks/Promises.md from Second Brain. Its checkbox protocol and rendering remain Restie's responsibility. Task Inbox capture is an explicit user-action exception outside Personal System, reserved for the later What Next UI.

## Files and projections

| File | Meaning |
| --- | --- |
| Memory/memory.json | Current and retired memory records, deleted ids, and `suppressed_statements` (one-way `sha256:` hashes of deleted statements, never the text) |
| Memory/About Me.md | Human-readable projection; edits belong in the Memory UI/API |
| Goals/goals.json | Goals, monthly objectives, hobbies and permanent accomplishments |
| Goals/*.md | Readable projections, including Accomplishments.md |
| Discovery/shelves.json | Ordered recommendation ids visible in each category |
| Discovery/history.json | Every displayed recommendation, including terminal outcomes |
| Activities/history.json | Suggested activities and their latest outcome |
| Context/context.json | The only compact, privacy-filtered pet read surface |
| Events/processed.json | Committed event hashes, deferred ids, rejection reasons, generation |
| System/settings.json | Non-secret privacy, pause and shelf settings |
| System/seed.json | Immutable initial baseline used for deterministic replay |
| System/writer.json | Sole-writer identity and transfer epoch |
| System/schema-version.json | Current schema version |
| System/transaction.json | Temporary durable pending generation; never read by pets |
| System/backups/ | Complete dated copies before future migrations |

All JSON files carry schema_version: 1. JSON Schemas are published in `shared/schemas/`, with reusable definitions in definitions.json. Schema wrappers reference that file by its schema id; register it with the validator before validating wrappers. Human projections also carry schema_version frontmatter. Guide text is documentation, not an event source.

Entity ids are stable: mem-, goal-, hobby-, rec-, act-, acc-. Entity records carry created/updated ISO 8601 timestamps. A write-once event uses at as its immutable creation timestamp and has no updated field. A file envelope uses schema_version and, where relevant, generation/generated_at rather than pretending to be an entity. Unknown historical dates and ratings remain unknown. New seed timestamps describe initialization, not historical completion dates.

## Read context

Read `Personal System/Context/context.json` as one complete file, validate schema_version, and keep the last valid snapshot if a file is missing, temporarily unavailable or a future version is unsupported. It remains readable when Obsidian is closed; generated_at identifies staleness and generation identifies committed changes. Never write it back. Do not scan System/transaction.json or concatenate canonical files to construct your own context.

Context contains active non-sensitive goals and the objective for the current local month/year, eligible interests, hobbies, pins, up to five suggested or accepted activities, and twelve recent accomplishments. Full accomplishments stay in goals.json and Accomplishments.md. Practice goals have no completion percentage. A paused system exports an empty What Next pool. Work hours are unset; all suggestions require an explicit request even after hours are configured, until a later reviewed proactive scheduler exists.

It contains no diary text, raw note excerpts, sensitive goals or Becoming project data. Permission filtering also checks provenance and related ids. Becoming is sensitive by default even if moved to a different folder with its name intact. Per-note external opt-in permits only that note to be sent to an AI provider; it does not enable pet export. Arbitrarily renamed sensitive notes must remain in excluded_notes. Keep a safe excerpt policy separate from local statistics, which are off by default.

## Publish an event

Create one file at `Personal System/Events/<app>/<YYYY-MM-DD>/<ULID>.json`. Allowed app names are obsidian, restie-deskpet, obsidian-deskpet, muse. Date must equal the date portion of at, including the producer's chosen timezone. Use a standard 26-character ULID. Never reuse an id for a different payload, and never modify or delete a published file.

```json
{
  "schema_version": 1,
  "id": "01KVAY97A00000000000000001",
  "app": "restie-deskpet",
  "type": "activity.completed",
  "at": "2026-12-17T20:15:00-06:00",
  "ref": "act-example",
  "data": { "feedback": "loved_it" }
}
```

Write a uniquely named non-.json temporary file in the same directory, flush/close it, then publish the final name without overwriting an existing file. The TypeScript writer uses exclusive hard-link publication followed by temp cleanup on macOS. Swift clients may use an equivalent exclusive publication method; a replacing rename is not acceptable. If a retry finds identical bytes at the same final name, it succeeds without editing the file. A different payload is an error. Never store secrets or unrestricted personal text in an event.

| Type | ref | Required data |
| --- | --- | --- |
| recommendation.feedback | rec-id | kind: interested, not_interested, already_done, in_progress, more_like_this, less_like_this, hide; optional detail: shorter |
| recommendation.pinned | rec-id | pinned: boolean |
| recommendation.restored | rec-id | empty object. Puts a set-aside item (read, wanted shorter, not for me) back on its shelf and retires the memory that setting it aside created. Hidden items are not restored |
| activity.suggested | act-id | activity: complete activity record; matching id |
| activity.accepted | act-id | empty object, or optional feedback (e.g. opened, added_to_today) |
| activity.dismissed | act-id | feedback: string |
| activity.completed | act-id | feedback: string |
| hobby.status_changed | hobby-id | status: active, curious, dormant, paused_on_purpose, seasonal, retired |
| goal.progress | goal-id | progress: string, completed: boolean |
| preference.stated | null | statement, domain, profile (enjoyment/awareness), supersedes (mem-id/null), sensitive: boolean; optional kind: preference, interest (default), dislike, constraint |
| observation | null | statement, domain, confidence (0–0.49), sensitive: boolean; optional evidence: up to 5 vault-relative note paths |

Public events report actual user actions. preference.stated must be an explicit statement, never a guessed preference. observation remains inferred until the user confirms it. Producers must not turn low engagement into deletion of awareness topics. A source being fiction, paused, dormant, or unfinished is not evidence of a personal deficit.

Additional canonical-owner events exist for editable state: memory.updated (record, confirmed), memory.deleted (empty object), goal.updated (record), goal.deleted (empty object), shelf.refreshed (category, replace_ids, items), settings.updated (settings). These require app: obsidian and writer ownership. They are not a capability offered to pet integrations. Local event files are not a cryptographic authentication boundary; any program with vault write access can tamper with files, which is diagnosed rather than trusted as a secure identity assertion.

## Consolidation, ordering and recovery

The data layer exposes `BrainStore.run()`. The later plugin shell will call it on load and periodically while open. It does not run while Obsidian is closed in this checkpoint. Events are validated, deduplicated by id, and replayed from the immutable seed in timestamp order, then ULID order for ties. Arrival order does not change the result. Activity declarations are materialized before outcomes to tolerate an outcome arriving first or producer clock skew. Unknown references are deferred and retried when the event set changes; they do not create invented entities. Clients should synchronize clocks and publish declarations before outcomes for recommendations and goals.

Every run records hashes of accepted event files. An identical retry applies once. Conflicting uncommitted duplicate ids are excluded and diagnosed. If a previously committed event disappears or changes, consolidation stops and retains the last good snapshot: wait for sync or restore the immutable event. Malformed files remain untouched with a rejection reason. Unpublished temp files are ignored.

Before writing outputs, the writer validates and saves a complete transaction. Each canonical output is replaced using a same-directory temp file, file flush and rename; context is published last. If interrupted, the next run first finishes the pending transaction. This gives replay-safe state and prevents duplicate accomplishments after a crash. It is not a cross-device distributed transaction or an atomic snapshot of every canonical file; pets therefore read only context.json. A local pid/device lock rejects concurrent writers; stale locks are recoverable only on the same device after the process is gone.

No-event runs leave bytes unchanged, except calendar rollover may update current objectives. Schemas reject unknown versions; there is no speculative migration from an unknown future version. `backupBeforeMigration()` creates a dated complete backup and completion manifest before any future migrator may change schema/data. Version 1 is the only implemented version.

## Memory deletion and historical retention

Deleting a memory removes it from current memory/projections/context, records a tombstone, and suppresses reimport of the same normalized statement. Derived cards are hidden and redacted while retaining their history ids; activity references are similarly redacted. Retired memories remain in the canonical record for review but not the active pet profile. Confirming an inference requires an explicit confirmation flag.

Immutable event files, seed baselines and migration backups retain historical content by design. Deletion is removal from live outputs, not secure erasure of every historical copy or iCloud history. A later user-requested historical erasure procedure must coordinate replay and backups; do not silently edit old events. Accomplishments are separate records and survive goal edits/deletion. Their sensitive flag and evidence filtering still apply to pet export.

## Discovery and verification

Shelves are ordered persisted ids. Opening/closing a view never refreshes them. Refresh replaces only the specified unpinned ids; pins remain. Terminal rejected, hidden and finished items stay excluded by provider identity or authored category/title identity, even if proposed with a new id. Feedback records are separate from the two preference profiles and never automatically remove awareness topics.

The verifier currently supports ISBN lookup in Open Library, iTunes ids for podcasts/audiobooks, and conservative Wikidata entity/type matching for films/documentaries. It drops unknown or mismatched responses. Film/show type is derived from verifier data; no interactive Templater picker will run. Optional Google Books and TMDB adapters can be added in the Discovery UI phase. Courses/essays require HTTPS URLs that resolve on the explicit known-provider allowlist; redirects are rechecked and arbitrary hosts/credentials/ports are rejected. Successful resolution verifies existence, not course quality or endorsement. Skills, experiences and creative prompts are authored and have no external id. Covers are downloaded once into Attachments/Covers. Pinning a book or film creates or links a Library note from the existing Book or Movie template.

The preview's book metadata and local covers are separately verified design assets; they do not populate live shelves. Live shelves start empty. Seed financial resources are topic/source suggestions, not verified recommendations or personalized financial advice.

## Plugin API (version 1.0.0)

Inside Obsidian, other plugins (the Obsidian deskpet) use `app.plugins.plugins['second-brain']?.api`. Check `api.version` (semver; a major bump means a breaking change) and treat a missing plugin as "offline" by falling back to `Context/context.json`. The object is frozen. Every read returns a copy and is permission-filtered exactly like context.json: no diary or journal text, no sensitive goals, no memory whose evidence is in an excluded folder. Writes go through the same events as the plugin's own views, so the canonical files keep one writer. Invalid arguments throw `TypeError`.

| Method | Returns / effect |
|---|---|
| `getContext()` | The same object as context.json, freshly computed |
| `getGoals({active})` | Non-sensitive goals; `active: true` or `false` filters by status |
| `getCurrentObjectives()` | `[{goal_id, goal, label, upcoming, month}]`; `label` is e.g. "December 2026" or "Begins January 2027" |
| `getShelf(category)` | Visible recommendations on one shelf, in shelf order. Categories: books, audiobooks, podcasts, films, documentaries, essays, courses, skills, experiences, creative_prompts, tools (software and gadgets, verified by Wikidata QID), ai_workflows (authored, optional official-docs link), repos (GitHub, verified through api.github.com) |
| `refreshShelf(category, {unpinnedOnly: true})` | Replaces unpinned items (a paid Claude call); resolves to the new shelf. Only `unpinnedOnly: true` is accepted |
| `pin(recId)` | Pins and, for books and films, creates or links the Library note; resolves `true` when pinned |
| `sendFeedback(recId, kind)` | kind: interested, not_interested, already_done, in_progress, more_like_this, less_like_this, hide |
| `suggestActivities({minutes, mode, energy})` | minutes 5, 15, 30, 60 or 120; mode surprise, learn, make, relax, revisit, goal, move, new; energy low, medium, high or null. Resolves to 3 to 5 activities (`act-…`) and logs `activity.suggested`. Offline or without a key, it returns suggestions built from the user's own plans. Rejects when suggestions are paused |
| `recordActivity(actId, outcome, feedback?)` | outcome accepted, dismissed, completed or added_to_today (appends `- [ ] title` to Tasks/Task Inbox.md after `<!-- Add your tasks here. -->`, once, then logs accepted) |
| `getMemory({kind})` | Permitted memory records |
| `updateMemory({id, statement?, status?, profile?})` | Edits a record. It can never change `source`; inferences become explicit only when the user confirms them in the Memory view |
| `on(event, cb)` | event change, activities or shelf; returns an unsubscribe function. Call it in your plugin's onunload |

Never call these methods on a timer: AI-backed methods (`refreshShelf`, `suggestActivities`) run only on an explicit user action.

## Deskpet adapters and remaining migration

The Obsidian companion now reads the versioned API or falls back to context.json; its Long-term goals and What next panels replace the Idea/Ask menu slots. Restie has a shared-brain panel and reads the snapshot directly when Obsidian is closed. Both publish outcomes without editing canonical files. See [PET-INTEGRATION.md](PET-INTEGRATION.md) for the implementation, tests and rollout boundary.

The context What Next pool includes both suggested and accepted activities, so a restarted pet can complete an already-started activity. No timer calls suggestActivities or refreshShelf.

Restie's legacy promise/checkpoint/keepsake/history stores remain intact. When shared context exists, the personal prompt uses it and the old VaultBrain inference scan is suppressed. Mapping legacy hobby/goal ids and retiring the remaining duplicate stores is future work, not an automatic import. Home/Interests.md ownership and markers remain unchanged. Muse still has no software integration.

## Companion experience contract (core 0.5.0, API 1.1.0)

The schema_version remains 1 with additive optional fields. Upgrade the canonical writer to 0.5.0 before running these producers. Older strict validators do not understand the new events. On the writer's first startup, `upgradeCompanionContract` takes a dated complete backup under System/backups/ and records `System/companion-contract.json` before preparing the new pool. No existing exercise is marked complete during upgrade.

Goals may have `next_step` and `completed_milestones`. A milestone key is `<month>:<trimmed exercise text>`, scoped to its goal; editing an exercise gives it a new key. Only exercises actually present in the plan can be completed. `goal.milestone_completed` carries `{milestone: string}` and `goal.next_step_set` carries `{next_step: string}` (maximum 500 characters). Both are producer events. Duplicate completion confirmations produce one accomplishment; completing a step never automatically completes the whole goal. Readable goal notes render these steps as checkboxes. Practices do not get invented percentages.

API additions: `completeMilestone(goalId, milestone)` and `setNextStep(goalId, text)`. Check for these methods as well as the API major version. Native deep links use `obsidian://second-brain?vault=<vault name>&view=next`; `action=today&activity=<id>` is an explicit Add to today action handled by the canonical writer.

Activity optional fields: `headline`, `reason`, `lane` (`goal`, `curiosity`, `discovery`), `resource_title`, `cover` (local only), `recommendation_id`, and `related_interests`. Source recommendations and memory references remain privacy-filtered; rejected resources leave the shared pool. Completed/dismissed actions enter feedback memory; Not today remains a temporary signal, not a permanent inferred dislike or removal of an awareness topic.

The owner prepares a small local pool on load and consolidation without any model/network call. This is cached preparation, not a notification or unsolicited UI. Opening either pet reads it immediately. Explicit refresh uses the existing Claude engine and permitted project excerpts. Pins and verified catalog entries can supply resources; finished records can supply reflection exercises. Empty personal catalogs use clearly authored exercises and actual plan steps. Never claim a seed accomplishment, milestone or scene has happened. Saved/accepted activities have priority in the bounded five-item context pool.

No mandatory task is created by suggesting, starting, saving or completing an activity. Only Add to today writes Task Inbox. Native Today opens Obsidian; offline native outcomes remain queued events. Local physical exercises have instructions in the activity card and need no external page. Native refresh opens the core What Next interface; it does not run a separate model.

## Planning and memory contract (core 0.6.0 / API 1.2.0)

Second Brain remains the only canonical writer. Install the new writer before using the additions. On first startup it creates a complete dated backup in `System/backups/`, republishes filtered context, and writes `System/planning-contract.json`. Existing goals, monthly plans, progress, events, recommendations and pins remain intact. Optional fields are additive under schema_version 1; do not run an older strict-schema writer against the upgraded files.

### Goal planning

Goals now support `description`, `annual_intention`, `priority` (1–5), `weekly_minutes`, `deadline`, `plan_state`, `draft_plan`, `plans`, `active_plan_id`, and `learning`. No existing plan is automatically approved. Opening an unplanned, non-private goal explicitly requests one Claude draft; failures leave the original data intact. Private goals can be planned manually. A draft can be edited, reordered or rejected per milestone. Plan approval creates an immutable version; subsequent edits use a new draft. Meaningful edits to a previously approved milestone create a new milestone id so old completion is not inherited.

Plan states: unplanned, draft, awaiting_approval, approved, in_progress, paused, completed, archived. Milestones have stable `mile-…` ids, phases, prerequisites, estimated effort, success criteria and activity templates. Only approved milestones in an active approved plan are allocated. Cycles and unresolved prerequisites are rejected. Original monthly objectives remain separately readable; they are not replaced by the proposal.

### Central allocation and delivery

The core balances approved journeys by priority and time since recorded progress, with daily and weekly time budgets, deadlines, preferred learning hours, and fresh local calendar free/busy data. Calendar titles and locations never enter AI input or pet context. It reserves space for leisure. Routine activities are instantiated from approved templates with stable IDs, cached in the existing activity history. A new AI call is not needed for every small step. Paused or archived plans do not supply work. Rejected or previously allocated template activities are not duplicated. Recurring practice templates receive date-scoped activity ids.

API additions:

- `getApprovedPlans()` returns the current active approved versions, never drafts.
- `getActivities({minutes?, context?, app?})` filters the current pool; contexts include any, desk, commute, evening and outside. App hints distinguish creative/recreational Mycoto activities from learning-oriented Muse material.
- `prepareActivities({minutes?, context?})` explicitly requests local allocation from the approved templates.
- `recordActivity(id, outcome, feedback?, evidence?)` additionally accepts started and deferred.
- `completeMilestone(goalId, milestoneId, evidence?)` requires nonempty evidence for roadmap milestones. Legacy monthly exercise confirmations remain compatible.

Activities may carry `plan_id`, `milestone_id`, `expected_outcome`, `completion_criteria`, `recommended_context`, and `completion_evidence`. Supported outcomes are suggested, accepted, started, completed, deferred, dismissed. Completing a resource records interaction/consumption; it does not prove mastery or silently complete a milestone. A milestone is completed by an explicit evidence-bearing confirmation. Duplicate confirmations do not duplicate accomplishments.

### Resources and learning

The goal workspace can find courses/lessons using the existing candidate service and catalog verifier, with an additional accessibility/title check. It adds verified resource records without changing Discovery shelves or pins. The draft can use verified linked resources, verified pins and real permitted project-note paths. Unsupported or unverifiable chapter/episode references are rejected rather than invented. Individual episode/video/chapter adapters beyond the existing catalog are not implemented in this release; do not present collection-level verification as verification of their contents.

Learning entries retain actual activity/resource references, user reflections, open questions and evidence. Monthly review outlines are built from actual entries and remain editable before saving. Raw learning-journal text and draft plans are omitted from context.json. `Context/Muse Briefing.md` contains filtered approved journeys, learning opportunities and accomplishments for manual transfer to Muse. No Meta connection or outbound message is created.

### Memory review

Memory adds optional `review_state` (pending, confirmed, rejected, deferred), `privacy_scope`, `temporal_scope`, `last_observed`, `applications`, `recommendation_contexts`, and `contradicts`. Legacy explicit statements remain confirmed; legacy inferences require review. The UI supports confirm, edit-and-confirm, reject, defer, temporary, private, delete, search, and user-confirmed splitting into atomic statements. Rejected near-duplicates with unchanged evidence are suppressed locally. Conflict detection is conservative lexical flagging for user review, not automatic adjudication of every semantic contradiction.

Pending/private memories do not enter general pet context or the API's shared memory list. App-restricted memories are omitted from the common on-disk snapshot unless shared with all three consumers. This is a least-privilege shared snapshot, not separate pet memory stores. More granular per-app export files can be added later without copying ownership to the pets.

The deeper companion UI work is paused while the core planning workflow is reviewed. Existing pets remain compatible: legacy completion without evidence records activity history but cannot assert roadmap mastery.

## Core 0.7.0 / API 1.3.0 additions

- Each goal in `context.json` carries `next_piece`: `{text, source: plan|step|month|none, minutes, milestone_id, milestone, done, total, label}`. Show `text` as the goal's one next step when `source` is not `none`. For `source: month`, `milestone_id` is the key to send with `goal.milestone_completed`. Plan milestones still need evidence, so send those people to Obsidian.
- `observation` events may include `kind` (interest | preference | dislike | constraint | pattern) and `profile` (enjoyment | awareness). Both are optional, and observations stay unconfirmed guesses whatever their kind.
- Discovery categories now include `tools`, `ai_workflows` and `repos`. Treat unknown categories as plain strings.
- `getMemory()` and `updateMemory()` only see confirmed, non-sensitive records. Unreviewed guesses never leave the plugin.
