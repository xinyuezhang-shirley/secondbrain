Latest: 0.4.0 adds immediate cached What Next choices, expandable journeys, milestone confirmation, next-step editing and compact/expanded browsing. Requires core 0.5.0 for the new events. See [the experience contract](../shared/INTEGRATION.md#companion-experience-contract-core-050-api-110).

# Mycoto — Second Brain bridge

The companion now has **Long-term goals** and **What next** in place of the unused Idea and Ask menu slots. It uses Second Brain’s versioned API while available and reads the saved context otherwise. Suggestions run only after you ask. Offline Start/Done/Not today actions are queued as immutable events; Add to today requires the core plugin.

Build with `node src/bundle-mycoto.cjs` from this folder (or run it by absolute path). Run `node --test tests/*.cjs` for bridge and existing task tests. `node tests/ui-check.mjs` checks the actual panels using a synthetic fixture. The bundler now uses repository-relative paths and the current desktop-window implementation.

Calendar export, task capture, diary/dream shortcuts, promises and existing stores are preserved. See [the integration checkpoint](../shared/PET-INTEGRATION.md) before installation. The source update does not replace the installed plugin or restart either app.

## Earlier companion documentation


Mycoto is your Live2D companion for Obsidian. Open **Mycoto.app**, then use the ✧ menu-bar icon to bring the companion back at any time. Keep Obsidian running; it supplies your vault and your existing Copilot agent.

## Your companion

- **Home:** quick task, dream, and idea capture; vault search; recent notes.
- **Tasks:** all open checkboxes, Today, Past due, and No date; check off ordinary tasks directly.
- **Dreams:** read your dream collection and capture new entries using your existing template structure.
- **Creative:** browse your Creative folder; new unfiled ideas go to Inbox.
- **Ask:** send prompts to your existing Copilot agent and read its responses. Agent tools retain Copilot's permissions. If it needs approval or clarification, use “Open Copilot” to answer there.

Click Mycoto to return home. Drag the character within its scene; double-click to recenter. Use ♡ to pet, ✧ to cycle expressions, and ≈ to toggle gentle movement. Cmd-K opens search. Cmd-Enter sends a prompt in Ask.

Captures show a preview before saving. Tasks go to `Tasks/Task Inbox.md`; dreams go to `Inner Life/Dreams`; ideas go to `Inbox`. Existing filenames get a numbered suffix. “Undo last save” reverts the latest capture or task checkoff in the current Obsidian session, provided nobody has subsequently changed the note. Undoing a new note uses Obsidian's recoverable trash.

Recurring tasks open in Obsidian so the Tasks plugin can correctly create the next occurrence. This version checks ordinary task boxes without adding completion dates or other Tasks-plugin automation. Search and listings exclude Archive, Templates, Copilot transcripts, and migration logs; notes over 2 MB are skipped. Tasks are limited to 150 rendered rows per filter. The calendar view is represented by dated-task filters; external calendar events are not integrated yet.

## Installation and compatibility

The companion plugin is in `plugin/`. The installer is specific to your existing vault and backs up the enabled-plugin list before adding Mycoto. It refuses to overwrite an existing Mycoto installation. Reload Obsidian after installation. You can also open **Mycoto: Open companion** from Obsidian's command palette.

Copilot integration targets the inspected installed version **4.0.10**. It uses Copilot's internal session interface, which may need an update when Copilot changes. No credentials are extracted or stored by Mycoto. Ask uses the existing active session (or Copilot's default session if none is open); it does not silently select a new provider. Existing conversation history can appear in Mycoto. Sending a prompt may invoke your agent's tools, including file edits, under its existing settings. Keep any permission decisions in Copilot.

The character uses the supplied `mycoto.moc3`, textures, physics, and expression files. Movement consists of head/eye tracking, rig physics, gentle rotation, and repositioning. Walking, costumes, and props require additional rigging or artwork. No focus timer or backup monitor is included.

## Libraries

Local copies: PixiJS 6.5.10 (MIT), pixi-live2d-display 0.4.0 (MIT), and Live2D Cubism Core from the official Live2D SDK endpoint. Retain library notices and review the Live2D SDK and character permissions before redistributing this personal build. Sources: https://github.com/pixijs/pixijs, https://github.com/guansss/pixi-live2d-display, https://www.live2d.com/en/sdk/license/.

To disable: turn off Mycoto in Obsidian → Settings → Community plugins, then quit its menu-bar launcher. Captured notes remain ordinary Markdown files in your vault.

## Live2D Cubism Core (not in this repo)

`plugin/vendor/live2dcubismcore.min.js` is Live2D's proprietary Cubism Core and is not redistributed here. Download Cubism SDK for Web from https://www.live2d.com/en/sdk/download/web/ (accept the license), then copy `Core/live2dcubismcore.min.js` into `plugin/vendor/`.
