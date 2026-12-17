# Checkpoint validation

17 December 2026.

- `npm test`: 38 passing Vitest tests, all using synthetic fixture vaults copied into temporary directories.
- `npm run build`: TypeScript check passed; standalone data layer bundled into dist/core.js.
- Event tests cover duplicates, late arrivals, activity clock skew, simultaneous producers, conflicting ids, malformed files, manually written producer JSON, immutable-file tampering and interrupted transaction recovery.
- State tests cover read-only devices, explicit ownership transfer, dated migration backups, symlink rejection, stable shelves, permanent terminal exclusions, retained accomplishments, memory confirmation/deletion/suppression, read-only interest imports and month rollover.
- Privacy tests cover all default excluded folders, Becoming per-note opt-in, sensitive and indirect context references, traversal/case variants, explicit-request gating and pause behavior.
- Verifier tests cover missing/mismatched books, authored items, known-provider URL resolution, unsafe redirects and film/show classification.
- `node scripts/check-preview.mjs`: light/dark at 1440 px and 390 px, no horizontal overflow, all 20 cover instances loaded locally, no remote requests or script errors. Desktop light/dark screenshots were visually inspected. Screenshots are local ignored artifacts under .artifacts/.
- Production initialization created Personal System and the local device identity, imported the existing confirmed block without changing it, and did not install/enable a plugin. Integrity hashes confirmed the inspected existing interests/task/style/Base/template/companion files and community-plugins.json were unchanged. This was initialization, not a test against the real vault.

Not yet exercised: an installed Obsidian ItemView, actual multi-device iCloud transfer, AI providers, background runtime consolidation, Library-note pinning or pet migration. These belong to later approved phases. The preview's actions are deliberately inactive and its book shelf does not populate the live canonical shelf.


## Study 03 design revision

- Replaced the preview with interactive folder navigation, a single open file, equal-height individual paper cards, visible button treatments, local textures and a book-detail dialog.
- `npm run preview:check` passed at 1440, 900 and 390 px in light and dark. Checked card heights, no horizontal overflow, local cover loading, folder/category selection, modal opening/closing, feedback alternatives, read/pin state, explicit sample activities, keyboard navigation and reset on reload.
- Visually inspected desktop light/dark and narrow-screen book conversation screenshots. Adjusted title baselines and made the Close control sticky in the dialog.
- No network requests or browser script errors. Chat is an explicitly labeled scripted demo; it does not call a provider or save a user's messages. Core data-layer files and the live vault were not modified by this design revision.
- Prior studies are retained as preview-v1.html and preview-v2.html. Current design direction is documented in design/DIRECTION.md and remains awaiting user review.


## Material and proportion revision

- Browser checks passed at 1440, 900 and 390 px: equal-height wide cards, no text/action overlap, no page overflow, loaded local assets, and actual horizontal folder displacement with zero vertical displacement. Existing popup, feedback, pinning and keyboard checks still pass.
- Replaced the faint procedural treatment with a generated local paper material; differentiated folder board, card stock and desk through scale and tint. Removed hard-offset shadows, condensed headings and decorative page headers/footers.
- Added short descriptions to each card. The prior interactive version is preserved in preview-v3.html with its own archived CSS and JavaScript. No live vault or canonical data-layer changes.


## Restoration after material revision

Restored the earlier palette and fonts from archive-v3.css. Browser checks cover horizontal folder expansion without vertical translation, background-only use of the cotton-paper asset, equal-height cards, description/action separation, local assets and existing interactions at 1440/900/390 px. No vault/data-layer changes.
