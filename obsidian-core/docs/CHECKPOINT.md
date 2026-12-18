# Plugin shell and Discovery checkpoint (step 4, in progress)

17 December 2026.

Done:
- Claude adapter on the official SDK (`@anthropic-ai/sdk`), routed through the bounded desktop transport, which can reach only api.anthropic.com. Default model `claude-opus-5-5`, effort medium, server-side refusal fallbacks. The key is read only from Obsidian secret storage. Missing key, offline and pause are quiet states.
- Verification, local covers, stable shelves, pinning to typed Library notes through the existing Book template, finished Library notes counting as "already done", filed notes under "## My reaction", local "See also", feedback with an optional `detail: shorter` (schema and INTEGRATION.md updated).
- Plugin entry (`src/plugin/main.ts`): one archive view that switches between Index, Discovery and Pinned. Ribbon icons and commands for each, plus consolidation every 3 minutes, a pause command and settings (key, model, pause, shelf split, weights, exclusions).
- `npm run build` writes dist/main.js, styles.css (design CSS scoped for Obsidian, fonts inlined, dark mode on `.theme-dark`, reflow by pane width through container queries), manifest.json and the paper texture.
- Tests: 51 Vitest tests (13 new for Discovery). `npm run ui:check` renders the real UI in Chromium at 1440/900/390 px, light and dark, checking card heights, overflow, local images, keyboard, the record and feedback.

Open:
- **Record design moved during this step.** The UI implements the catalog-card record (check boxes, notes, no chat) from DIRECTION.md as of commit 817a9c1. Commits 3823ed1 and 6caf414 then changed the approved record to a two-column dialog with an Anton title, summary links, "Based on:" and the book conversation. `design/record.css` now targets the new markup, so the plugin record is unstyled until `src/plugin/ui.ts` follows it. `DiscoveryService.discuss` and `chooseAlternative` are kept for the conversation.
- Not yet run inside Obsidian or installed into the vault. The installer is step 8.
- Memory, Goals and What Next are later steps; their folders show as not yet filed.
