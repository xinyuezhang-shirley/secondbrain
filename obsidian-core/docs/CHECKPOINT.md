# Design update checkpoint (plugin 0.4.0)

17 December 2026. Follows the design commits 3823ed1, 6caf414, 02cb948 and b8acd9c (design/DIRECTION.md, preview-v4.html, record.css, folders.css). design/ itself is unchanged.

Done:
- Styles are built from design/archive.css, record.css and folders.css in the preview's order. The plugin-owned record.css copy is gone. paper-fiber.png ships in the plugin's assets folder and loads locally.
- Folders: third-cut tabs with File labels, margin notes, barcodes and SB codes, and Contents labels built from live data (shelf counts, pins, set aside, the current objective, memory counts, the latest pin).
- Shelf: the × on every card with the Set aside panel, an Undo toast for six seconds, and the Set aside list with stamps and Put back on shelf. Titles and authors wrap; cards in a row match the tallest.
- Record: catalog number, date added, More and Put back; cover with clip, stamp and facts; Anton title, author, summary, Wikipedia and catalog links, the reason with "Based on", Pin, the one-choice set aside with stamps that persist, See also, and Talk about this book.
- Data: verified items now carry summary, year, pages and wiki_url, and a two-or-three-sentence reason written by Claude that must name the profile item. New public event recommendation.restored. Set aside is stored on the record (aside: kind, at, memory_id).
- Tests: 76 Vitest tests (5 new), and the browser check covers the ×, Undo, the Set aside list, switching choices, Based on and the conversation.

Decisions to review:
- The build prompt said rejected and finished items never come back. The new design lets you put a set-aside item back, so only "Hide for good" (under More) is permanent now.
- "What you say feeds Memory": a taste you state in the conversation is saved as a guess to review, not as a confirmed preference, because Claude rephrases it. Confirm it in Memory to make it explicit.
- File note is no longer on the record (the design dropped it). "Write a reflection" under More still opens a Library note.
- Items shelved before 0.4.0 have no summary, year or Wikipedia link until they are refreshed; their record shows the short description instead.
