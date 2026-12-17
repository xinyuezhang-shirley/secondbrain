# Obsidian Core: build prompt

Give this whole file to the coding agent. Open the agent in `~/Desktop/Projects/Second Brain` (the git repo `xinyuezhang-shirley/secondbrain`) so it can see every part of the system.

---

## 0. What you are building

Build a new Obsidian plugin, **Second Brain** (plugin id `second-brain`), in `obsidian-core/` of this repo. It makes my Obsidian vault the central brain of a small personal system:

- **Obsidian (this plugin)** holds long-term memory, preferences, goals and projects. It curates discoveries (books, podcasts, films and more) and suggests what to do with free time.
- **Obsidian deskpet** (`obsidian-deskpet/`, installed in the vault as `mycoto-companion`) is my daily companion: to-dos, journal shortcuts, calendar, dreams. A later phase will swap its unused Idea and Ask tabs for Long-Term Goals and What Next, using this plugin's API.
- **Restie deskpet** (`restie-deskpet/`, a native Swift app) is the pixel-room Mycoto for hobbies and leisure. It already reads the vault from disk, even when Obsidian is closed.
- **Muse** is the Meta AI app. There is no code integration. I give it instructions by hand (`muse/`).

This plugin owns the shared data. The pets read a context snapshot and report what happened through write-once event files. No other app keeps its own long-term memory.

The point of the system is to help me use my free time well and keep track of who I am becoming, without turning my life into a productivity dashboard. In order of priority, it values curiosity over productivity, a small stable set of good suggestions over an endless feed, and no guilt about paused hobbies. Rest is a valid choice.

## 1. About me (seed context)

I am a recent CS graduate about to start as a software engineer. I write (poems, original characters, fanfiction, a novel with the characters Est and William, and *Becoming*, an autobiographical reflection project). I want to get back into drawing, take art and dance classes, and become financially literate.

Interests to seed as explicit, confirmed preferences:
- Literature: philosophical, introspective and experimental fiction (e.g. Calvino, Borges, introspective Japanese literature)
- Psychology, identity, memory, relationships
- Creative writing, poetry, original characters, fanfiction
- Drawing and visual storytelling
- Financial literacy, investing, business, financial independence
- Software, AI and experimental personal apps
- Exercise, dance, recreational sports
- Geography, history, culture, general knowledge
- Unusual practical skills (typing, world flags and countries, Rubik's cube, left-handed writing, shorthand)
- Self-reflection

## 2. Read before writing any code

Inspect these and summarize what you found in `obsidian-core/docs/INSPECTION.md` before building:

1. **The vault**: `~/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian ICloud` (also linked as `Second Brain/obsidian-vault`). About 370 notes. Top-level folders: `Archive, Attachments (Covers, Images), Creative, Diary, Home, Inner Life (Dreams, Thoughts), Library (Books, Movies, Reviews), Miscellaneous, Plans (Active, Annual, Completed, Life, Media, ...), Records, School & Career, Tasks, Templates, copilot`.
2. **`Home/Vault Style Guide.md`**: the property conventions are binding. Use snake_case properties, `type: book`, and `media_status` values `want-to-read | reading | finished | paused | abandoned` (`want-to-watch ...` for movies and shows). Covers are local files in `Attachments/Covers`, and remote images must not load inside private notes. Keep blank what is unknown, and never guess dates or ratings.
3. **`Home/*.base`** (Books, Media Library, Projects, Recent Notes and others) and `Home/Interests.md`. Interests.md contains `<!-- mycoto:confirmed -->`, `<!-- mycoto:guessing -->` and `<!-- mycoto:steps -->` blocks that the Restie deskpet reads and writes. **Do not break or rename these markers.** Treat that file as a shared input.
4. **`Tasks/`**: `Task Inbox.md`, `Weekly Tasks.md`, `Promises.md` (Restie deskpet promises in Tasks-plugin syntax), `Someday.md`.
5. **`Plans/Annual Plans/`**: existing yearly plans, including `2026 plans`.
6. **Installed plugins**: Tasks, Templater, Homepage, Calendar, Copilot 4.0.10, importer, and `mycoto-companion` (read its `main.js`, `core.js` and `ui.js` to see how it handles vault reads, Obsidian secret storage and the Google Calendar export to `~/Library/Application Support/Mycoto/google-calendar.json`).
7. **`restie-deskpet/MYCOTO.md`** and `Sources/LumiPet/Room/` (`VaultBrain.swift`, `ObsidianTasks.swift`, `PromiseNotes.swift`, `MycotoMind.swift`), which show exactly what the Swift app reads from the vault today.

Do not change existing notes, templates, Bases or other plugins except where this prompt says so. If something here conflicts with what you find, trust the code and vault, and write the conflict down in INSPECTION.md.

## 3. Shared data: `Personal System/` in the vault

Create this folder in the vault. The vault is in iCloud, so design for sync conflicts. **Exactly one writer per file.**

```
Personal System/
├── README.md                 human guide to this folder
├── Integration Guide.md      how other apps read context and write events (the contract)
├── Memory/
│   ├── About Me.md           readable profile, rendered from memory.json
│   └── memory.json           memory records (owner: this plugin)
├── Goals/
│   ├── goals.json            goals, projects, hobbies (owner: this plugin)
│   ├── 2027 Financial Literacy.md   one readable note per goal or journey
│   └── Accomplishments.md    rendered archive, never loses entries
├── Discovery/
│   ├── shelves.json          current visible recommendations per category
│   └── history.json          every item ever shown, with outcome
├── Activities/
│   └── history.json          suggested and completed activities
├── Context/
│   └── context.json          snapshot for the pets, rewritten by this plugin
├── Events/
│   ├── obsidian/  restie-deskpet/  obsidian-deskpet/  muse/
│   │   └── 2026-12-17/01HZX....json    one event per file, write-once
│   └── processed.json        ids already consolidated (owner: this plugin)
└── System/
    ├── schema-version.json
    └── backups/              dated copies before each migration
```

Rules:
- **Only this plugin writes** `memory.json`, `goals.json`, `shelves.json`, `history.json` and `context.json`. Writes are atomic (write a temp file, then rename) and a dated backup is kept before any schema migration.
- **Other apps only create new files** under `Events/<app>/<date>/`, named by ULID. They never edit or delete them. This keeps iCloud and concurrent writers safe.
- On load, and every few minutes while Obsidian is open, the plugin consolidates unprocessed events into memory, history and goals, deduplicating by event id.
- `context.json` is a compact, permission-filtered snapshot that the pets can read when Obsidian is closed. It contains active goals with the current monthly objective, hobbies with status, active interests, pinned items, the current What Next pool, and the recent accomplishments. It never contains journal or diary text.
- Every record has a stable id (`goal-…`, `rec-…`, `mem-…`, `act-…`) and `created` and `updated` timestamps. Every file carries a `schema_version`.
- Publish the schemas as JSON Schema in `shared/schemas/` in this repo, and write `shared/INTEGRATION.md` (the same contract as `Integration Guide.md`) plus `shared/AGENTS.md` (the rules every coding agent on the other apps must follow). Later prompts for the pets will point at these files.

Event shape (all apps):
```json
{ "id": "01HZX…", "app": "restie-deskpet", "type": "activity.completed",
  "at": "2026-12-17T20:15:00-06:00", "ref": "act-…", "data": { "feedback": "loved_it" } }
```
Event types to support: `recommendation.feedback`, `recommendation.pinned`, `activity.suggested`, `activity.accepted`, `activity.dismissed`, `activity.completed`, `hobby.status_changed`, `goal.progress`, `preference.stated`, `observation` (an inferred, low-confidence signal).

Memory record shape:
```json
{ "id": "mem-lit-001", "kind": "preference | interest | dislike | goal_link | constraint | pattern | accomplishment",
  "domain": "literature", "statement": "Enjoys introspective philosophical fiction",
  "source": "explicit | inferred | feedback | import", "confidence": 0.95,
  "status": "active | temporary | paused | retired", "evidence": ["note path or event id"],
  "last_confirmed": "2026-12-17" }
```
Keep explicit user statements separate from inferences, and never promote an inference to explicit without my confirmation. Fiction is not autobiography: content from `Creative/` describes characters, not me. Newer evidence can supersede older records. Superseded records are retired, not silently overwritten.

Keep two preference profiles: **enjoyment** (what I naturally like) and **awareness** (finance, markets, politics, tech, business, science: things I chose to stay informed about). Low engagement must never remove awareness topics.

## 4. Views

All views open in the main workspace as custom `ItemView`s. Register a ribbon icon and commands for each view. One landing view, **Index**, links to the rest the way a table of contents does.

### 4.1 Discovery
Categories: Books, Audiobooks, Podcasts, Films, Documentaries, Essays and articles, Courses, Skills, Experiences, Creative prompts.

- Each category shows a stable shelf of about **10 items in two groups**: "From your interests" (6) and "Worth exploring" (4), with the split configurable. Discovery is weighted to start at roughly 40% existing interests, 25% goals, 15% emerging interests, 15% novelty and 5% dormant interests. All of these weights are configurable.
- **Shelves never regenerate on their own.** They change only when I refresh a single item, a category, or all unpinned items. Pinned items stay until I unpin them. Rejected, finished and hidden items never come back.
- Each card shows the cover (local), title, creator, a one-line description, time commitment, **why it was recommended** (a specific sentence that names the interest, goal or note it connects to), related goals and interests, link and date added.
- Actions: pin, interested, not interested, already done, in progress, more like this, less like this, hide, add to a goal, write a reflection. Each action writes an event and updates memory.
- **Verify that every item exists before showing it.** Use Open Library or Google Books (books), the iTunes Search API (podcasts and audiobooks), Wikipedia/Wikidata (films, documentaries, people) and TMDB if I add a key. An item that can't be verified is dropped, never shown. Download covers once into `Attachments/Covers/` and reference them locally.
- **Pinning a book or film creates or links a real Library note** using the existing Book or Movie template and properties (`media_status: want-to-read` or `want-to-watch`, `cover`, `genres`), so it shows up in my existing Bases. Finishing it in the Library note counts as "already done".

### 4.2 What Next
This view answers "what could I do right now?" It suggests concrete activities, not resources.
- Inputs: available time (5, 15, 30, 60, 120+ min), mode (surprise me, learn, make, relax, revisit an old hobby, toward a goal, move, something new), optional energy (low, medium, high), and the time of day and weekday, which are filled in automatically.
- It returns **3 to 5 specific choices**. A good suggestion reads like "Spend 15 minutes on the difference between an ETF and a mutual fund, then write the distinction in your finance notes." A bad one reads like "Work on financial literacy." Project suggestions must read the actual project notes, so that a novel suggestion names a real scene or character from my notes.
- Each choice offers Let's do it (open the resource or note), Add to today (append to `Tasks/Task Inbox.md` under `## Capture`, the same way the deskpet does), Maybe later and Not today. Each one is logged as an event.
- Never during work hours unless I ask. No guilt language about dormant hobbies.

### 4.3 Goals
- Goals have a type: outcome, learning, practice (ongoing, **no completion bar**), creative project, life admin, exploration or experience. Hobbies have a status: active, curious, dormant, paused on purpose, seasonal or retired.
- Show the current monthly objective of each learning journey, active projects, things I haven't revisited lately (shown neutrally), and recent accomplishments.
- **Monthly review** and **annual retrospective** views compare what I said, what I did and what changed. Accomplishments persist even if the goal is edited or deleted.
- Read the existing `Plans/Annual Plans/` notes as history. Do not rewrite them.
- Seed these goals on first run (all editable, **no deadlines assigned to hobbies**):
  - *2027 Financial Literacy* (learning journey): Jan, automate finances and understand my paycheck. Feb, markets and instruments. Mar, a diversified strategy. Apr, retirement accounts and investment taxes. May, reading financial statements. Jun, first stock thesis. Jul, find a business opportunity. Aug, validate with customers. Sep, launch something small. Oct, real estate and leverage. Nov, long-term FI plan. Dec, annual review. Each month has objectives, resources, exercises, a deliverable or reflection, and a "what I learned" field.
  - Career: update résumé and LinkedIn, update personal website, build technical knowledge, return to LeetCode when it fits, independent software projects.
  - Creative: finish the novel and the fanfiction, develop OCs, continue *Becoming*, learn drawing through an online course, try new mediums.
  - Monthly skill experiments: typing, countries of the world, flags, Rubik's cube, left-handed writing, shorthand.
  - Well-being: regular exercise, weekly personal training, find a recreational sport, read daily, journal. The healthcare setup goal (primary, dental, mental health care) is marked **sensitive**.

### 4.4 Memory
- Lists what the system believes about me, grouped by kind, with each record's source, confidence and evidence links.
- I can edit, delete, confirm a guess, mark an interest temporary or paused, or teach a new preference in plain words.
- I can exclude folders or single notes from analysis. **Defaults: exclude `Diary/`, `Inner Life/`, `Records/`, `Archive/`, `copilot/`, `Attachments/` from any external AI call.** Excluded content may still be used for local-only statistics, if I turn that on.
- Changes to `Home/Interests.md` confirmed blocks are imported as explicit interests. Hobbies I confirm in this plugin are written back as lines inside the `mycoto:confirmed` block, in the deskpet's existing format.
- Deleting a memory record removes it from every output on the next snapshot.

### 4.5 Pinned and Library
A single shelf of everything pinned, filterable by category and status. A Library tab shows what I've finished, with my reflections, pulled from the existing `Library/` notes and Bases rather than a copy of them.

## 5. Intelligence

- AI provider and model are configurable (Anthropic or OpenAI to start). Keys are kept in Obsidian's secret storage, the way `mycoto-companion` keeps the calendar links. Keys never go in the vault, repo or data files.
- **Opening a view never calls a model.** Calls happen only on refresh, on consolidation of new events, or on an explicit action. Results are cached.
- Extraction is incremental. It hashes notes, reprocesses only changed notes in permitted folders, and sends excerpts, never the whole vault.
- The model proposes candidates, and the verifier decides what is real. Prompts must ask for verifiable identifiers (ISBN, iTunes collection id, Wikidata QID).
- The system works offline with cached shelves and existing notes. AI features show a quiet "offline" state instead of erroring.
- Include a pause switch for all inference and suggestions.

## 6. Plugin API for the Obsidian deskpet

Expose `app.plugins.plugins["second-brain"].api` with documented, versioned methods. These are used by `mycoto-companion` in the next phase. Don't modify mycoto-companion in this phase.

```
getContext(), getGoals({active}), getCurrentObjectives(), getShelf(category),
refreshShelf(category, {unpinnedOnly}), pin(recId), sendFeedback(recId, kind),
suggestActivities({minutes, mode, energy}), recordActivity(actId, outcome),
getMemory({kind}), updateMemory(record), on(eventName, cb)
```

## 7. Visual design

> **Updated 17 Dec 2026:** the approved direction is `design/preview.html` (study 02) and `design/DIRECTION.md`. They replace the typefaces and colors listed below. The remaining principles in this section still apply.

My visual language is **archival, clean and minimalist, with excellent typography**. Think of a well-kept library catalog, or a museum's collection index rendered on good paper. It should feel quiet and considered, and nothing like a SaaS analytics dashboard.

**Type** (bundle the fonts locally as woff2 inside the plugin; they are all OFL, and nothing loads from the network):
- Display and titles: **Cormorant Garamond** (or Fraunces at a low optical size). Use large sizes with tight but readable leading.
- Reading text and descriptions: **Literata** (or Source Serif 4), 15–16 px, line length 60–72 characters.
- Metadata, catalog numbers, dates, counts and labels: **IBM Plex Mono**, small, letter-spaced, often in small caps or uppercase at 10–11 px.
- At most these three families. No system sans for content. Inter is acceptable only for tiny form controls if a serif reads badly at that size.

**Archival motifs**, used with restraint:
- Each item gets a catalog number in mono (`BK·0142`, `PD·0031`, `FM·0007`) and an accession date ("Added 17 Dec 2026").
- Section heads use small-caps labels and a thin 1 px rule. Roman numerals for the Index entries (I. Discovery, II. What Next, III. Goals, IV. Memory, V. Pinned).
- Covers are shown like catalog plates: object-fit contain, a hairline border and the caption beneath in mono. Card width is 190–220 px, following the vault style guide.
- "Why recommended" reads like a curator's note, in italic serif, one or two sentences.
- Empty states are one quiet sentence, never an illustration.

**Color and surface**:
- Light mode is paper: background near `#F5F0E8` (cream from my style guide), ink near `#1F1B16`, secondary ink at about 60%.
- Dark mode is a warm near-black (not pure black) with parchment-colored text.
- One accent, lavender `#A78BC8` (my vault accent), used only for pins, focus and the active state. Peach `#E8B7A4` is optional for a single highlight state.
- Use Obsidian CSS variables where they matter for contrast and accessibility, and scope all custom styles under `.second-brain` so nothing leaks into notes.
- No shadows, gradients, glassmorphism, rounded pill buttons or emoji. Corners are at most 2 px. Borders are hairlines.

**Layout and motion**:
- Generous whitespace, a clear typographic hierarchy, left-aligned text, and a single column on narrow panes that reflows to a grid on wide ones.
- Buttons are text-like (mono labels, underline on hover). Secondary actions sit in a `⋯` menu so cards stay calm.
- Motion is limited to 120–180 ms opacity and transform fades. Respect `prefers-reduced-motion`.
- Keyboard: arrow keys move between cards, `p` pins, `r` refreshes the focused item.

Before building the full UI, produce `obsidian-core/design/preview.html`. It should be a static mock of the Index, a Discovery shelf and What Next in light and dark, using real seed data. Stop and let me review it.

## 8. Engineering

- TypeScript with esbuild, following the official sample plugin structure. Desktop-only is fine.
- `npm run build` outputs to `obsidian-core/dist/`. `npm run install-vault` copies the build into the vault's `.obsidian/plugins/second-brain/` and enables it. It backs up `community-plugins.json` first, never overwrites a newer installed version without asking, and never touches other plugins.
- Unit tests (vitest) cover the schema validation, event consolidation (duplicates, out-of-order events, two apps writing at once), shelf stability (open/close without refresh means identical shelves), the verifier (unverifiable items are dropped), privacy filters (excluded folders never reach a prompt or `context.json`) and memory deletion.
- Add a fixture vault in `obsidian-core/test-vault/` for tests. Never test against my real vault.
- Keep `obsidian-core/README.md` and the docs in `shared/` current. Commit in small, clearly described steps. Don't commit secrets, `data.json`, or `node_modules`.

## 9. Order of work (stop for review at each ★)

1. Inspection → `docs/INSPECTION.md` ★
2. Schemas, the `Personal System/` layout, the integration contract (`shared/`), the event writer and consolidator, `context.json`, seed data, and tests
3. Design preview (`design/preview.html`) ★
4. Plugin shell, Index, and the Discovery view with verification, covers, stable shelves, pinning to Library notes, and feedback ★
5. Memory view and incremental extraction with privacy defaults
6. Goals view, reviews and accomplishments ★
7. What Next
8. Plugin API, documentation pass, installation into my vault ★

## 10. Done means

- I open Obsidian and see a calm, beautiful Index and Discovery shelves that stay the same until I refresh them.
- Everything shown is real, with a local cover and a specific reason.
- Pinning a book adds it to my existing Books Base.
- Closing and reopening Obsidian changes nothing I didn't change.
- I can see, correct and delete what the system believes about me, and my diary never leaves the Mac.
- `context.json` and the event folders work when Obsidian is closed, and a test event written by hand is consolidated correctly the next time Obsidian opens.
- The `mycoto-companion` plugin and the Restie deskpet keep working exactly as before.
- `shared/INTEGRATION.md` is clear enough that a separate agent could connect either pet without asking me questions.
