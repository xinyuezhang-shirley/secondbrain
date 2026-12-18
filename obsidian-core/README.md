# Second Brain

A calm, archival home for interests, goals and things worth trying. This checkpoint implements the version 1 data layer and an interactive design preview. It does not install an Obsidian plugin or change either deskpet.

## Development

Run `npm ci`, `npm test`, and `npm run build` in this folder. Build type-checks, then writes the Obsidian plugin (dist/main.js, styles.css, manifest.json, assets/) and the standalone data layer (dist/core.js). Tests use temporary copies of test-vault and never the real vault. `npm run ui:check` renders the real plugin UI in Chromium, light and dark, at three widths; screenshots go to .artifacts/ui.

`npm run install-vault -- --vault '/absolute/path/to/vault'` installs and enables the plugin. It backs up community-plugins.json outside the vault, refuses to replace a newer installed version, and touches no other plugin or settings file.

`npm run initialize -- --vault '/absolute/path/to/vault'` creates Personal System without installing anything. The plugin also does this on first load if the folder is missing.

## The plugin (step 4)

One archive view switches between Index, Discovery and Pinned (ribbon icons and commands for each). Opening a view never calls a model. Refreshing a shelf asks Claude (key in Obsidian secret storage, default model claude-opus-5-5) for candidates with verifiable identifiers. Each candidate is checked against Open Library, iTunes or Wikidata, and anything unverifiable is dropped. Covers are saved to Attachments/Covers. Pinning a book or film creates a typed note from the existing Library template, so it appears in the Books and Media Library Bases. The record opens as a catalog card: mark it read, something shorter or not for me, file a note under "My reaction", pin, or use More for the remaining feedback. Events are consolidated on load and every three minutes. Memory, Goals and What Next follow in later steps.

See docs/CHECKPOINT.md for the current review state, docs/INSPECTION.md for the vault findings, and shared/INTEGRATION.md for the cross-app contract.
