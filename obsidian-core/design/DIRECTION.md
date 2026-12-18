# Current direction — restored base, awaiting review

The user explicitly requested restoration of the pre-material version's colors and fonts. Do not reinterpret the palette or replace the typography again. The source for that base is archive-v3.css / preview-v3.html.

- Restore Anton display headings, Newsreader reading text and Courier Prime metadata, with the earlier tobacco, powder blue, olive, lilac and wine folder colors.
- Keep the five folders side by side in a horizontal row. Selection expands a folder horizontally and moves neighboring folders sideways. Do not lift folders vertically or stack navigation in vertical rows. Narrow panes scroll the horizontal row.
- Use cotton-paper.png only on the outer background. Folder stock, book cards, content sheets and dialogs retain the restored colors; no blanket texture over them.
- Keep the clearer activity titles and remove review labels, slogan footers and ornamental branding.
- Retain wider equal-height book cards with short descriptions, visible actions and the working book detail/sample conversation flow.
- Do not bring back hard-offset fake shadows. No new palette, typeface, decorations or metaphor without a user request.

The local preview remains offline and does not modify vault data. Chat clearly states that AI is not connected. The current artifact is preview.html.

## Book record (17 Dec 2026, latest). This replaces the earlier book dialog and catalog-card notes.

The approved reference is `preview-v4.html` with `record.css` and `record.js`. It keeps the original dialog's hierarchy, uses archival styling, and keeps the conversation.

- Layout: a header strip with the catalog number, the date added and "Put back" on the right. Then two columns: a large cover (about 220 px) with typed facts under it (year, pages, subjects), and the main column with the title, author, summary, reading links, the reason, the actions and the check boxes. A perforated dashed line separates the conversation at the bottom.
- Type: the title is in Anton, uppercase, about 58 px, matching the folder titles. The author and all system text are in Courier Prime. The summary is in Newsreader at 18 px. The reason is typed in Courier Prime, because it is the system's note, while the summary is about the book.
- No colored panels. The reason sits under a hairline with a typed heading, not in a tinted box. No green or sage anywhere. The ink is warm black `#1E1B17`, the card is `#F6F2E8`, and the stamp is red `#9B3129`.
- Summary: three or four factual sentences from the verified source, with "Read more on Wikipedia" and "Open Library record" as text links. Why it's on your shelf: two or three sentences naming the specific interest, goal, month or project, with a typed "Based on:" line naming the memory items behind it. Never invent feelings or history.
- Actions: one tape button (Pin, which shows Pinned when pinned) and typed check boxes: [ ] Read it already (stamps READ), [ ] Something shorter, [ ] Not for me (stamps WITHDRAWN). Checking a box shows a typed "See also" with two other cards.
- Talk about this book: an Anton section title, then a transcript layout, with the speaker ("You" or "Second Brain") in a narrow typed column, your words in Newsreader italic and the replies typed in Courier. Three starter label buttons sit above a ruled input line, with a tape Send button. What you say feeds Memory as preference events. Replies are about the book and you, and the system never describes itself.
- Meaning-only decoration: a paperclip on the cover means pinned, stamps mean a status, and the rod hole marks it as a card. No tape strips, no tilt, no small uppercase labels above headings, and no arrows on buttons.

## Folders, divider tabs and paper (17 Dec 2026)

The reference is `preview-v4.html` with `folders.css` and `assets/paper-fiber.png`. Every surface is a physical object with texture and depth, and every detail carries information.

- Paper: one generated fiber texture (`paper-fiber.png`, 512 px tile) is multiplied over the color of every folder, tab, sheet, card and label. The page background keeps the cotton paper. No flat fills.
- Folder drawer: the five folders overlap like files in a drawer. Each casts a shadow onto the one to its left and has a lit top edge. The open folder is wider and pulled up out of the row, with a deeper shadow.
- Folder tabs: real third-cut tabs with rounded shoulders and flared bases, cut from the same stock as the folder. They are staggered at left, center and right positions. Each tab carries a white file-label sticker with a colored stripe and the typed file number ("File 01").
- Folder face: the Anton title runs vertically, bottom to top, down the left side. A short typed note runs along the right edge saying what the file holds. A glued "Contents" label lists what is actually inside, with dotted leaders (for example "Books ...... 10 on shelf", "January ...... Your paycheck"). The open folder shows every row, and closed folders show the first two as short lines. Under the label, a barcode and the file code (SB-01 to SB-05) mark the file. Contents always come from live data. Never use vague slogans like "kept close" or "choose an activity".
- Divider tabs (categories): rounded index-divider tabs in a row of muted stocks (manila, blue-grey, clay, stone, ochre). The selected tab is the sheet's color, taller and joined to the sheet.
- Open sheet: a stack of paper, with two sheets offset and slightly rotated behind the top one and a soft shadow underneath. In dark paper, the sheet turns dark and cards stay as light card stock.
- Cards (books, activities, goals, memory): one cream card stock with texture, a thin edge and a lifted shadow. No pastel card colors and no tape strips. A paperclip appears only on pinned items, always centered over the card's top edge. Covers cast a small shadow as printed objects.

## Set aside, wrapping titles and the conversation (17 Dec 2026, latest)

The reference is `preview-v4.html` with `record.js` and `folders.css`. This section overrides earlier notes wherever they differ.

**Required in the plugin now:** the book record must include the "Talk about this book" conversation from commit 6caf414 (transcript layout, starter questions, ruled input, Send). It is not optional and should not be held back.

**Set aside replaces simple checking.** The three options (Read it already, Something shorter, Not for me) are one choice, not three independent boxes. Choosing any of them:
- removes the book from the visible shelf immediately (pinned books are unpinned),
- files it in the **Set aside** list with its reason,
- records the matching feedback event (`already_done`, `not_interested` with `detail: shorter`, or `not_interested`), so the choice persists across closing the card, closing the view and restarting Obsidian.
Reopening a set-aside book shows the chosen box checked, its stamp (READ with the date, SET ASIDE, or WITHDRAWN), the Pin button disabled, and the line "Off the shelf and filed under Set aside. Uncheck to put it back." Unchecking puts it back on the shelf. The shelf does not refill on its own; the empty slot waits for "Refresh unpinned", as before.

**The × on every shelf card.** Each book card has a small × in its top-right corner (faint until hover or focus, always keyboard reachable, labelled "Set aside <title>"). Clicking it fades the rest of the card to about 30% opacity and shows a small panel on the card: "Set aside because", then the three options as label buttons and "Keep it" as a text button. Choosing an option removes the card and shows a toast, "<Title> set aside. Undo", for six seconds. Escape or "Keep it" closes the panel. Only one card shows the panel at a time.

**The Set aside list.** At the bottom of the Discovery sheet, under a heavy rule, there is a collapsible "Set aside" section with a count. Each row shows the catalog number, the title in italics with the author (clicking it opens the card), a red stamp with the reason (READ, WANTED SHORTER, NOT FOR ME) and a "Put back on shelf" text button. When the list is empty, it explains in one sentence what goes there. The Discovery folder's Contents label includes a "Set aside" count.

**Long titles wrap.** Book titles and authors on cards, in the record and in lists wrap onto as many lines as they need. Never clip them with line-clamp, ellipsis or a fixed card height. Cards grow to fit, and the cards in a row match the tallest one.

**Toasts** are warm black with light text, never green.
