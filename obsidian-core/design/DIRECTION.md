# Visual direction — study 03, awaiting review

This revision follows the user's rejection of the earlier layout and the supplied archival-folder, paper-card and stationery references. It supersedes study 02's design notes where they differ. `preview.html` is the current interactive review artifact; `preview-v2.html` and `preview-v1.html` preserve the previous studies. No plugin or vault state changes are part of this revision.

## Composition

The central visual is a five-folder rack. Each colored physical folder is a real tab: Discovery, What Next, Goals, Memory and Pinned. Selecting one opens its paper contents immediately below. The active folder is raised slightly and marked Open; the page shows only one workspace at a time.

Discovery's category tabs extend from the open folder. Six familiar books and four exploratory ones form two shelves. Every book sits on a separate, equal-height piece of paper. Card text is limited to catalog number/page count, title, author, short subject label and two visible buttons. Titles, author lines and action rows align. Book descriptions and curatorial explanations belong in the detail popup, not on the shelf.

Spacing follows groups: compact metadata, consistent card padding, one gap between paper objects, a larger gap between shelf groups and a clear separation between the closed rack and open file. Cards retain equal heights at each responsive breakpoint. Covers use contain-fit, not cropping.

## Materials and color

The desk is muted green-gray. The folders use tobacco brown, powder blue, olive, dusty lilac and oxblood. Card stock alternates warm white, faded pink and blue-gray; paper colors carry through the dark version while the desk and folder interior darken. This palette deliberately expands beyond the original single-accent specification, as requested in the revision.

One local SVG grain provides a subtle fiber-like surface; ruled sheets distinguish activity notes. Slight hard-offset shadows separate physical paper layers. Tape appears on a few paper edges, and the clip and red stamp identify a pin. Decorations never cover titles or buttons and are not interactive. No raster texture or external asset is fetched on opening the preview.

## Typography and controls

Three bundled families: Anton for folder spines/view titles; Newsreader for book titles and reading; Courier Prime for file labels, buttons and metadata. Use uppercase display type sparingly so the title has a clear place in the hierarchy. Primary actions have solid ink backgrounds; secondary actions have visible borders. No invisible text-only primary actions.

Folder and category tabs support arrow-key navigation. Book cards support arrows, Enter to open, P to pin and R to demonstrate a refresh. Focus is visible. The modal traps focus natively, closes with Escape/outside click, restores focus, and keeps its Close button visible while scrolling. Reduced-motion preferences disable entrance/movement animation.

## Book file and conversation

Clicking the cover, title or Open file opens a popup containing the cover, bibliographic information, a short description, the reason for recommendation, Pin and a catalog-page link.

A conversation sits directly beneath those details. Feedback shortcuts are “I’ve already read it”, “Something shorter” and “Not my taste”; a text field also accepts a question or preference. The preview uses explicitly labeled sample replies and already-verified books to demonstrate alternatives, lets the user open an alternative's file, and removes a read book from the preview shelf. It never claims to be a connected model.

For the eventual plugin, chat is an explicit AI action using the configured provider and Obsidian secret storage. Send the selected item's metadata and the user's message, with permission-filtered preference context only. Reuse recommendation.feedback for explicit outcomes, and preference.stated only for actual user statements. A request for alternatives is not permission to replace the shelf: verify every candidate, present alternatives, and change a shelf only when the user chooses a replacement or refresh. A book's chat must not bypass privacy exclusions, sensitive-note controls, pause, or ownership rules. Do not infer completion from ambiguous wording without resolving it in the conversation.

## Preview boundaries

The preview is self-contained and offline. Pin/read/chat state resets on reload. Refresh demonstrates ordering of unpinned sample records, not generation of new recommendations. Other discovery categories have deliberate empty states. What Next offers local sample activities based on selected time/mode; Goals and Memory show a few non-sensitive seed examples. Real AI, event writes, provider settings and installed plugin views remain in the later implementation phase after review.
