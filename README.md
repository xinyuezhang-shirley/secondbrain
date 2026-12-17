# Second Brain

This folder holds every piece of the personal system in one place. Obsidian is the central brain and long-term memory. The two pets and Muse read from it and report back to it.

## What lives here

| Folder | What it is |
| --- | --- |
| `obsidian-vault` | Shortcut to the real vault in iCloud (`Obsidian ICloud`). The vault stays in iCloud so it keeps syncing. Shared memory, goals, and the Discovery data will live in its `Personal System/` folder. |
| `obsidian-core` | The Second Brain Obsidian plugin (memory, Discovery, Goals, What Next). Not built yet; `PROMPT.md` is the full build prompt for a coding agent. |
| `obsidian-deskpet` | The Live2D Mycoto companion plugin for Obsidian (Home, Tasks, Dreams, Creative, Ask) plus its launcher app and `install.cjs`. `src/` holds the launcher Swift source, the readable plugin source and the bundle script. The copy that actually runs is installed in the vault at `.obsidian/plugins/mycoto-companion`, which may be newer than this source. |
| `restie-deskpet` | The native Swift pixel-room Mycoto (room, needs, pomodoro, Rusty/Restie loop, promises). Git repo. Build with `./build-app.sh`; the current build is `outputs/Mycoto.app`. Details in `MYCOTO.md`. |
| `muse` | Instructions for Muse (the Meta AI app): the morning briefing and how it should send things to Obsidian and the pets. |
| `shared` | Cross-app contracts once they exist: data schemas, the integration guide, and the shared AGENTS.md rules. |
| `_archive` | Old LumiPet and Mycoto builds and past sprite batches. Kept, not used. |

## Old locations that now point here

- `Desktop/Projects/mycoto` points to `restie-deskpet`. The running `Desktop/Mycoto.app` still looks there, so keep this shortcut until the app is rebuilt from `restie-deskpet`.
- `Documents/Codex/2026-08-14/i-w` points to `restie-deskpet`.
- `Documents/Codex/2026-10-01/do-x20/outputs/Mycoto` points to `obsidian-deskpet`.
- `Documents/Codex/2026-10-07/files-mentioned-by-the-user-screenshot` points to `_archive/restie-deskpet-sprite-batches/2026-10-07-room-sprites-and-animations`.

## Left in place on purpose

- `Desktop/Stanford/Fall 2026/cs147/restie` and its Codex art folders (storyboards, logos, bedroom art) belong to the class app, not the deskpet.
- `Desktop/Shirley's Time Capsule/Creative/OC/mycoto` is the character as an OC.
