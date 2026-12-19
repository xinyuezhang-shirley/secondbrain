# Second Brain

A calm, archival home for interests, goals and things worth trying. Version 0.6.0: the version 1 data layer, the design preview and the Obsidian plugin (Index, Discovery, What Next, Goals, Memory, Pinned) with a versioned API for the Obsidian deskpet. Both deskpets now consume its prepared activity pool and goal progress through the shared contract.

## Development

Run `npm ci`, `npm test`, and `npm run build` in this folder. Build type-checks, then writes the Obsidian plugin (dist/main.js, styles.css, manifest.json, assets/) and the standalone data layer (dist/core.js). Tests use temporary copies of test-vault and never the real vault. `npm run ui:check` renders the real plugin UI in Chromium, light and dark, at three widths; screenshots go to .artifacts/ui.

`npm run install-vault -- --vault '/absolute/path/to/vault'` installs and enables the plugin. It backs up community-plugins.json outside the vault, refuses to replace a newer installed version, and touches no other plugin or settings file.

`npm run initialize -- --vault '/absolute/path/to/vault'` creates Personal System without installing anything. The plugin also does this on first load if the folder is missing.

## The plugin

One archive view switches between Index, Discovery and Pinned (ribbon icons and commands for each). Opening a view never calls a model. Refreshing a shelf asks Claude (key in Obsidian secret storage, default model claude-opus-5-5) for candidates with verifiable identifiers. Each candidate is checked against Open Library, iTunes or Wikidata, and anything unverifiable is dropped. Covers are saved to Attachments/Covers. Pinning a book or film creates a typed note from the existing Library template, so it appears in the Books and Media Library Bases. The design follows design/preview-v4.html with record.css and folders.css (DIRECTION.md, 17 Dec 2026): five overlapping archival folders whose Contents labels are live data, divider tabs, and paper texture loaded from the plugin folder. Each card has a × to set it aside (Read it already, Something shorter, Not for me) with Undo; set-aside items are listed under Set aside at the bottom of the shelf and can be put back. The record has the two-column layout: cover and facts, the title, a factual summary from Wikipedia or the catalog (Wikipedia only when the article names the verified creator), reading links, a specific reason with a Based on line, Pin, the set-aside choice and See also. Below the perforation, Talk about this book: replies never change the shelf, and a taste you state is kept in Memory as a guess to review. Deleted memory leaves every output; only a one-way hash is kept so the statement cannot return.

**Memory** lists what the system believes, by kind, with source, confidence and evidence. Edit, confirm a guess, mark temporary or paused, move between the enjoyment and awareness profiles, delete, or teach a preference in plain words. "Learn from recent notes" is explicit and incremental: it hashes notes (index kept in ~/Library/Application Support/Second Brain, outside iCloud), reads only changed notes outside the excluded folders and outside Creative/ (fiction is not autobiography), sends short excerpts, and records results as guesses capped at 45% confidence until you confirm them. Right-click a note to exclude it.

**Goals** shows the current monthly objective of each learning journey (the 2027 journey reads "Begins January 2027" until then), goals by type with progress and "what I learned", hobby statuses, things not revisited lately (neutral wording) and recent accomplishments. Monthly review and Year in review compare what you said, what you did and what changed. Accomplishments are separate records and survive goal edits and deletion. Annual Plans notes are read, never rewritten.

**What Next** takes time, mode and energy, reads the matching project notes so a novel suggestion names a real scene, and returns 3 to 5 concrete activities. Let's do it opens the note or link; Add to today appends `- [ ] …` to Tasks/Task Inbox.md exactly like the deskpet; Maybe later and Not today are logged. Without a key or offline it offers suggestions built from your own plans. It only runs when you ask.

**API**: `app.plugins.plugins['second-brain'].api`, version 1.3.0, documented in shared/INTEGRATION.md.

See docs/CHECKPOINT.md for the current review state, docs/INSPECTION.md for the vault findings, and shared/INTEGRATION.md for the cross-app contract.

Planning 0.6.0 adds editable goal workspaces, draft/approval/version history, approved-template allocation, learning evidence and memory review. See [the planning checkpoint](docs/PLANNING.md) and [the shared contract](../shared/INTEGRATION.md#planning-and-memory-contract-core-060--api-120).

### 0.7.0: one central planner

- **Next small piece.** Every goal has exactly one next piece, computed in one place (`nextPiece` in src/goals/goals.ts): the first open step of an approved plan, else your own next step, else the current month's first open exercise. It is published in context.json as `next_piece`, so the Goals view, the Obsidian companion and Restie all show the same step.
- **Goals view.** "This week" shows at most three goals with their next piece; every other goal is one line, grouped by area. "Suggest first steps" makes one explicit Claude call that proposes a concrete first step for each goal without one; nothing is saved until you choose Use this step.
- **Memory.** Opens on "What I know about you", grouped by life area. "Get to know me better" reads up to five batches of changed, permitted notes and derives local guesses from the properties of book and film notes (including your reviews). Guesses carry a kind (interest, preference, dislike, constraint, pattern) and wait for review.
- **Discovery.** Three new shelves: Tools & gadgets (Wikidata QID), AI workflows (authored, official-docs links only) and GitHub repos (verified through api.github.com: public, not archived, exact name).
- **Muse.** `Personal System/Context/Muse Briefing.md` is now a full, confirmed-only context pack, and the installer copies muse/instructions.md to `Personal System/Muse Instructions.md`.
