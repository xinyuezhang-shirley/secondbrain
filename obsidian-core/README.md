# Second Brain

A calm, archival home for interests, goals and things worth trying. This checkpoint implements the version 1 data layer and an interactive design preview. It does not install an Obsidian plugin or change either deskpet.

## Development

Run `npm ci`, `npm test`, and `npm run build` in this folder. Build performs TypeScript checking and bundles the standalone data layer into dist/core.js. Tests use temporary copies of test-vault. See docs/INSPECTION.md and docs/PROGRESS.md for review boundaries; shared/INTEGRATION.md is the cross-app contract.

`npm run initialize -- --vault '/absolute/path/to/vault'` creates Personal System, claims a new system for this Mac using an identity outside iCloud, renders seeds, and reads the confirmed interests block without modifying it. It refuses to write canonical state owned by another device. Initialization is idempotent. It does not enable or install a plugin. The later installer will back up community-plugins.json and protect newer installed versions.

The current pure-data entry points are BrainStore.initialize, append/event, run, readContext, readState, transferOwnership and backupBeforeMigration, plus schema validation, privacy/excerpt filters and recommendation verification. No model is called by these methods. Settings and keys UI, incremental AI extraction, Library pinning and the deskpet-facing runtime API are later phases.

The event reducer uses full deterministic replay for this first implementation. It favors clear recovery semantics at personal-vault scale; future compaction must preserve tombstones, stable shelves and immutable history.

## Design review

Open design/preview.html locally. The current preview uses the restored colored folders in a horizontal row that expand sideways, wide book cards with short descriptions and paper texture only on the outer background, and book popups with a sample conversation and alternatives. It supports light/dark paper and narrow panes, loads only local fonts and covers, and never changes the vault. Chat is explicitly a local demo, not a connected AI. Run `node scripts/check-preview.mjs` for browser interaction checks. See design/SOURCES.md for asset provenance.
