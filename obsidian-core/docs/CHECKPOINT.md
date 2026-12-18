# Plugin shell and Discovery checkpoint (step 4, ready for review)

17 December 2026.

Done:
- Claude adapter on the official SDK (`@anthropic-ai/sdk`), routed through the bounded desktop transport, which can reach only api.anthropic.com. Default model `claude-opus-5-5`, effort medium, server-side refusal fallbacks. The key is read only from Obsidian secret storage. Missing key, offline and pause are quiet states.
- Verification, local covers, stable shelves, pinning to typed Library notes through the existing Book template, finished Library notes counting as "already done", filed notes under "## My reaction", local "See also", feedback with an optional `detail: shorter` (schema and INTEGRATION.md updated).
- Plugin entry (`src/plugin/main.ts`): one archive view that switches between Index, Discovery and Pinned. Ribbon icons and commands for each, plus consolidation every 3 minutes, a pause command and settings (key, model, pause, shelf split, weights, exclusions).
- `npm run build` writes dist/main.js, styles.css (design CSS scoped for Obsidian, fonts inlined, dark mode on `.theme-dark`, reflow by pane width through container queries), manifest.json and the paper texture.
- Tests: 51 Vitest tests (13 new for Discovery). `npm run ui:check` renders the real UI in Chromium at 1440/900/390 px, light and dark, checking card heights, overflow, local images, keyboard, the record and feedba- The record is the catalog card approved at design commit 817a9c1. Its CSS is a plugin-owned copy in `src/plugin/record.css`. Later design commits (3823ed1, 6caf414) are deliberately not followed yet, at the user's request. `DiscoveryService.discuss` and `chooseAlternative` remain for a later conversation.
- `npm run install-vault -- --vault <absolute path>` copies dist into `.obsidian/plugins/second-brain` and enables it. It backs up community-plugins.json to `~/Library/Application Support/Second Brain/backups/` first, refuses to replace a newer installed version (exit 2, `--replace-newer` to override), and leaves other plugins and data.json alone. It was tested on a temporary vault.

Open:
- Not yet run inside Obsidian. Installing into the real vault waits for the user's go-ahead.
- Memory, Goals and What Next are later steps; their folders show as not yet filed.
