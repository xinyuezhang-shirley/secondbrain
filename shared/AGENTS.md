# Shared personal-system rules

Read INTEGRATION.md and the referenced JSON Schemas before connecting a pet.

- Second Brain on its designated writer device owns canonical Personal System files. Pets read Context/context.json and only create new immutable event files in their own app directory.
- Never edit, replace or delete a published event. Validate ids, schema versions, payloads and path/date/app agreement. Publish without replacement after writing and flushing a temp file.
- Never copy the writer's local device-id file to another machine. Ownership transfer is explicit and coordinated after sync; no offline takeover.
- Home/Interests.md remains Restie-owned in this build. Second Brain imports only confirmed lines and does not write any marker block. Preserve all marker pairs and the existing em-dash bullet format.
- The deskpet bridge is implemented; read PET-INTEGRATION.md before changing it. Preserve Restie’s legacy stores and existing calendar/promise behavior. Do not infer mappings from legacy hobby ids to canonical ids or silently retire history.
- Treat Creative content as fiction/project evidence, not autobiography. Preserve explicit/inferred distinction; only user confirmation promotes a guess.
- Exclude Diary, Inner Life, Records, Archive, copilot, Attachments and Becoming project notes from external AI by default. Respect individual exclusions and provenance. Becoming external access requires exact per-note opt-in; pet context remains filtered. Never put raw diary text or secrets in events/context/logs.
- Low engagement cannot remove awareness topics. Paused hobbies carry no guilt. Rest is valid. No unsolicited What Next suggestions while work hours are unset; this build requires explicit requests throughout.
- Shelves change only on explicit refresh/actions. Preserve pins and permanent terminal exclusions. Verify external recommendations; label local exercises authored. Film/show type comes from verification, never an interactive template picker.
- Tests use obsidian-core/test-vault or temporary copies, never the real vault. Keep data.json, secrets, device ids, runtime events and node_modules out of git. Never write API keys to settings as a fallback when secret storage is unavailable.
- Do not rewrite existing notes, templates or Bases. Task Inbox capture (Add to today) and Library pinning are narrow explicit-action exceptions owned by the Second Brain plugin, not general vault-write permission.
- Inside Obsidian, prefer `app.plugins.plugins['second-brain']?.api` (see INTEGRATION.md, Plugin API) over reading the JSON files, check `api.version`, and fall back to Context/context.json when the plugin is missing. Never call AI-backed API methods on a timer.
