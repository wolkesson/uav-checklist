# UI guidelines

The app is used in the field: outdoors, on phones and tablets, sometimes with gloves,
in bright sunlight, and before a flight when mistakes are costly. These rules apply to
every screen. They build on **WCAG 2.2 level AA** (the standard web accessibility rules).

## Buttons and actions
- **One primary action per group**, filled with the accent colour (e.g. *Run* in a checklist row).
  Other actions use the default outlined style.
- **Destructive actions have a solid red background** with a white icon or text, and are placed
  **last** in their group. A red icon or red text alone is too hard to see on low-contrast or
  sunlit screens.
- **Icon-only buttons** are allowed for frequent, well-known actions in lists and toolbars.
  Every icon-only button must have:
  - an accessible name (`aria-label`) that says what happens, e.g. "Delete checklist";
  - a tooltip with the same text, shown on mouse hover, on keyboard focus and on long-press
    on touch screens. Use `IconButton.svelte`; never rely on the browser's `title` tooltip.
- **Labels are verbs** in sentence case: "Export Word", "Delete checklist", not "OK" or "Yes".

## Destructive actions and confirmation
- Actions that lose **significant data** need a confirmation dialog: deleting a checklist,
  deleting a section that still has items, replacing data on import.
- The dialog names the object ("Delete “Pre-flight A”?"), says what happens and whether it can
  be undone, and uses the verb on the confirm button ("Delete"), with a solid red background.
- **Cancel has the focus** when the dialog opens, so Enter never deletes by accident.
  Esc and clicking Cancel close the dialog without changes.
- Small, easily redone edits (deleting one item while editing) need no confirmation.
- Use `ConfirmDialog.svelte`. Never use the browser's `alert()`, `confirm()` or `prompt()`.

## Revisions (draft and released)
- A checklist is a **Draft** (editable, amber) or **Released** (locked, green). The Run view shows the version and DRAFT under the title.
- **Everything about revisions is in one dialog, *Revisions*** (toolbar, `History`), not in the toolbar, the ⋯ menu or *Checklist details*.
  It lists the draft, the current version and the superseded ones, with date and note, lined up as columns. Choosing one opens it. The actions are on each row, inside its frame:
  - Draft: **Release** (green; lists the changes since the released version and takes an optional note, then edit mode ends), a pen button
    *Edit version and date*, and a trash button if it is beside a released version. The date follows the latest edit unless it was set by hand.
  - Current: **New draft**, if there is none.
  - Superseded: *New draft from v3*, and a trash button that deletes it, after confirmation.
- Released: nothing can be changed. *Checklist details* says so in a tooltip when someone tries (a click or typing in a field). **Edit** asks *"Edit v5?"* and starts the next
  draft (v6) on confirmation. v5 stays the version to use, and its ticks stay; the draft starts with the same ticks.
- **The version to use is what opens.** With a draft beside it, Run shows the released version and a line with
  *Open draft v6*; **Edit** opens the draft. The draft can be run to try it, under an amber line that names the version to use.
- A superseded version can't be edited. It can be run (with ticks of its own), exported on its own and printed, says SUPERSEDED
  on screen and paper, and offers *New draft from v3* in the toolbar too.
- **The line that says *superseded* or *draft* stays at the top while scrolling**, under the toolbar, so it is always clear which version is shown.
- **Change marks** (⋯ menu, *Show changes since v5*, `FileDiff`; a checkbox in Print) are off each time a view opens.
  A neutral bar in the left margin, outside the row so it can't be taken for a caution or warning colour, marks new,
  changed and moved rows, headings and the title; rows that were only pushed down have none. The first run of a new
  version offers to show them.
- **Changes look the same in Run and while editing**, where they are always shown. Hovering or tapping the bar
  (`ChangeBar.svelte`), or reaching it with the keyboard, says what changed in words (`diff.ts`: *New item*, *Expected value
  was …*, *Indentation changed*, *Item moved from …*). Removed rows and sections stay in their place with a bar, struck through
  and muted, and can't be ticked or edited. Paper, PDF and Word have only the bars, so nothing for what was removed. A list that was never released has
  nothing to compare with, so no marks.
- Deleting or replacing a draft is destructive: red and confirmed. A released version is never changed, and never deleted automatically.
- An import says what it did in a line under the page title. Two different drafts are a question (*Keep my draft* / *Replace my draft*).
  So is a released version that differs from the one here with the same number: the differences are shown, and the file's
  version can be left out (*Keep only mine*) or added as the next draft. The released one stays as it is.
- **Back in Print returns to where it was opened**: the list, or the same version in Run with its ticks, undo steps and
  scroll position kept. Back in Run and Edit returns to the list.
- Drafts can be run and printed; printouts, PDF and Word show **DRAFT** next to the date.

## Editing (in the Run view)
- **A checklist is edited where it is run**: Edit (in the Run toolbar) switches the same view to edit
  mode, **Done editing** switches back. Every change is stored as it is made, so leaving in another way loses nothing. The layout stays the Run layout, so what you edit is what you will run.
- Edit mode is always visible: an amber bar (*Editing v6*) replaces the toolbar, with only
  **Undo** and **Done editing**: details are opened by tapping the title, print and revisions after editing. Ticks stay visible but cannot change while editing.
- **Tap a row to edit it in place**: its text and expected value become fields where they are, with only a line under
  each (no boxes), and a slim tool line below (indent under the tick box, then Move up / down; delete and Done for the row at the right).
  The tick box itself chooses the item type (`TypeSelect.svelte`): it looks as in Run plus a small yellow chevron
  badge, and opens a list where each type shows the marker it gives (a dashed box for notes, which have none).
  Move and ⋯ are frameless; only delete (solid red) and Done (yellow) are filled buttons. The row
  being edited has a thin yellow frame on `--edit-bg`: pale yellow in light, neutral graphite in dark. The row's tools share one line under the text: indent + formatting + symbol | move up / down | undo, then delete and done at
  the right (thin lines between the groups). In a narrow window with a mouse: formatting | undo, then indent, symbol, move,
  delete and done. On touch screens the formatting, symbol and undo float above the row (below), and the line holds
  indent, move, delete and done. Move up / down are arrow buttons at every width (no ⋯ menu). The Symbol menu (Ω) inserts a symbol at the cursor of the field used last; with a mouse or finger the cursor stays in the field (the keyboard stays up on a phone), from the keyboard the menu takes focus and the symbol still goes where the cursor was. The value field shows what was typed; Run and print show it in capitals. Text and
  value stay on one line at every width, the value sized to itself as in Run, so the text wraps nearly
  where it does when running. Only one row (or heading) is edited at a time, framed in the accent colour.
- **Item text and value are WYSIWYG**: the row being edited shows bold, italic, underline, GUI buttons and menu paths
  as they run and print; the stored format stays Markdown-like markup (`src/lib/markup.ts`). Paste inserts plain text
  (pasting nothing, e.g. a picture, leaves the selection alone). A GUI button or menu path is one unit (deleted or
  unwrapped whole). The value can be formatted too, except bold (it is bold already). Headings stay plain text fields.
- **Formatting buttons** sit on the tool line of the row being edited: Bold, Italic, Underline, GUI button ("ABC" in a
  frame) and Screen text or menu path ("ABC" alone; one word or item is screen text, stored as `{Settings}`), and Undo at the end, set apart by a thin vertical line. Tooltips name
  the shortcut (mouse and keyboard only: no long-press tooltip here, it would cover the text being typed). Like a word
  processor they show as pressed (`aria-pressed`) when the text at the cursor or selection has that format, apply it to
  the selection, remove it when pressed again, and never take the cursor out of the field. With nothing selected,
  Button takes the word at the cursor; Screen text takes the whole `Maps > Download` typed round the cursor
  (between punctuation) as a menu path, else the word. So a phone user needn't select. Bold / Italic / Underline are disabled inside a GUI element.
  Shortcuts: Ctrl / ⌘ + B, I, U, K (button), Shift+K (menu path), Z (undo; the row stays open).
- **On touch screens** the formatting buttons are 44 px, in a bar floating just above the row being edited (over
  the row above it), so iOS's Cut / Copy / Paste menu, shown under the selection, can't cover them. A web page can't
  add buttons to the keyboard itself. When typing starts or the keyboard opens, the page scrolls so the bar is in view.
- Keyboard: **Enter** adds a row below and moves there, **Tab** goes to the value, **Escape** closes
  (from any control in the row), Arrow Up / Down at the start / end of the text go to the row above / below,
  **Alt + Arrow Up / Down** moves the row.
  A row left empty is removed.
- **Tap a section heading** to edit its title and box style; its ⋯ menu moves it, the red button deletes it.
- Title, aircraft, description, class, and additional footer are in **Checklist details** (⋯ menu,
  or tap the title in edit mode). A new checklist opens with this dialog.
- Under the title: aircraft, class, version and state, e.g. *Generic multirotor · K2 · v4 · DRAFT*. What is not set is left out.
- Every change can be undone (Undo, this session). Deleting an item or a section still always asks
  (`ConfirmDialog`), since a delete button is easy to hit by mistake.

## Checklist list
- The header holds the light switch and the **app menu** (☰, `Menu`, last): **New checklist**, **Import checklists**, **Export checklists**,
  **Back up all checklists**, **Logo** (one for all checklists, ADR 0008) and, on iOS in a browser tab, **Add to Home Screen**. **About UAV Checklist** is always last.
  Actions that aren't about one checklist go in this menu, not as separate buttons; the light switch stays outside it.
- **The app version is only in About** (`AboutDialog.svelte`), with *Copy version* for problem reports; previews add the branch and commit.
  It is not shown on the pages, where it could be taken for a checklist's version.
- The page starts with the title **Checklists** on the left and a quick **New checklist** button on the right
  (`Plus`, icon only, primary).
- Each checklist shows **Run** and **Edit**; less frequent actions (print / PDF / Word,
  delete) are in its "⋯" menu, with their icons.
- Tapping the checklist itself runs it. On narrow screens (≤ 520 px) that is the only Run control.
- Under the list: *Saved in this browser only. Last backup: …*. **Back up all checklists** (app menu) saves one file
  with every checklist; Import restores it.
- **Export checklists** (app menu, `Upload`, `ExportDialog.svelte`) asks for the checklists and what to export: *Current released
  version* (the start value), *Full history* or *A selected revision*, chosen per checklist. It starts with the checklist and
  revision on the screen, if one is open. A draft is only exported when it is selected as the revision, never by default from the list.
  Several checklists go in one file.

## Importing Word files
- Word shows how things look, not what they mean, so a Word file is **always reviewed before it is
  saved** (`WordImportReview.svelte`), one file at a time: choosing several
  imports none of them and says why (JSON files can be several). Leaving the review saves nothing.
- **Nothing is lost silently.** *Not imported or changed* (amber, first) lists what may be missing or
  different: tracked changes, comments, pictures, words not found in the result. *Good to know* (blue)
  lists harmless differences.
- **Guesses are flagged on their row** (amber bar, `TriangleAlert`) with the reason and an item type
  dropdown to correct them. **Only these rows are shown**, each with the row before and after it for context
  (`reviewRows.ts`); where rows are left out it says how many, and that all rows are imported.
- The result is always a **Draft**.

## Saved data
- **Never lose data silently.** Problems with saved data show a red banner (`StorageBanner.svelte`, `TriangleAlert`)
  above every view, with `role="alert"`, until they are solved:
  - Saved data that can't be read (corrupt, or from a newer app version) is kept exactly as it was and nothing
    is saved over it. The banner offers **Export saved data** (the raw text) and **Start over**, which asks
    for confirmation before replacing it.
  - A failed save (storage full, or blocked by the browser) says the latest changes are not saved, why, and
    offers **Back up all checklists**. It goes away by itself after the next save that works.

## Menus and dropdowns
- **Actions on an object that are used less often go in a "⋯" menu** (`MenuButton.svelte`, icon
  `Ellipsis`), e.g. a checklist's *Checklist details*, *Print* and *Revisions*. Destructive menu items
  have a solid red background and still ask for confirmation when data would be lost.
- **An open checklist shows its actions in the toolbar** (`ToolbarActions.svelte`): icon buttons with a tooltip as far as there is
  room, and the rest under "⋯", which is gone when all fit. The most used come first, a destructive one last. Where this document says
  "⋯ menu" for an open checklist, it means either place.
- **That toolbar stays at the top while scrolling**, in Run and when editing. Its tooltips open downwards, and a row that gets the
  focus is never hidden under it (`scroll-padding-top`).
- **A choice that has a colour** (e.g. a section's box style) uses a dropdown button with a colour
  square and the name (`SwatchSelect.svelte`): same height as other buttons, with a ▾ arrow.
- Both work with the keyboard: Arrow keys move, Enter chooses, Escape closes and returns focus.
- **Sections show their box colour while editing too** (the Run look): Blue, Green and Red sections a
  coloured bar and tint, Normal sections neutral, Notes sections without a box, matching the printout.
- **Only check items get tick boxes when running.** Notes (Note, Caution, Warning, Abort) and
  every row in a Notes section are information to read, not steps to do: no tick box, not counted in
  progress.

## Reordering
- **The row is its own handle** (`SortableRow.svelte`), no grip icons and no arrow buttons, so rows keep
  their full width on phones:
  - **mouse or pen:** press on a row and drag (a click without moving edits the row);
  - **touch:** press and **hold** about 0.4 s until the row lifts (short vibration where supported),
    then drag; a quick swipe scrolls the page as usual, a tap edits the row.
- Dragging must never be the only way (WCAG 2.2, 2.5.7):
  - **keyboard:** Alt + Arrow Up / Down on a row (or in the row being edited); the new position is announced;
  - **single tap:** the row being edited has a "⋯" menu (*Item actions*) with Move up / Move down.
- Sections move with *Move section up / down* in the "⋯" menu of the heading being edited.
- While dragging, the row lifts (shadow) and follows the pointer, and the other rows slide apart
  to open a gap where it will land. In another section, that section grows and the sections below
  move down. On drop the row glides into place. The page scrolls near the top or bottom edge.
  With "reduce motion" turned on, rows move instantly instead of sliding.
- Items can move **between sections** (drag into another section, also an empty one; with the
  keyboard or menu, moving past the first or last item continues into the neighbouring section).
- An item moves **together with the rows indented under it** and lands only between whole groups;
  a single indented row moves on its own.

## Installing
- **iOS / iPadOS in a browser tab** (not yet on the home screen): the header shows **Add to Home
  Screen** (`SquarePlus`), which opens the three steps (Share, Add to Home Screen, Add). iOS has no
  install prompt an app can trigger. Elsewhere the button is hidden (`src/lib/install.ts`).

## Colour and themes
(Why and the full token table: `docs/brand.md`.)
- **Q1 "Hi-vis" palette** (tokens in `src/app.css`): warm graphite and concrete with safety yellow.
  Use the tokens, never hard-coded colours, so both themes work. Primary buttons are yellow with
  dark text (`--accent` / `--accent-fg`); yellow is never used for text, icons or focus rings on a
  light background, use `--accent-ink` and `--focus` instead.
- **Light and dark themes.** The system setting is the default; the light switch in the header
  (`Moon` / `Sun`) overrides it. A choice is stored only while it differs from the system, so
  switching back follows the system again (`src/lib/theme.svelte.ts`). The header is graphite in both.
- **Item colours follow the common convention:** red = emergency (Red section), warning and abort
  (Warning and Abort notes), yellow = caution (Caution note), green = procedure (Procedure section: steps
  to do a task, such as bind or update firmware), blue = conditional (Conditional section: done only
  when needed, such as the first flight of the day). The section type dropdown shows the meaning
  ("Conditional", "Procedure", "Emergency"); its colour square shows the colour, so the name doesn't
  repeat it.
- **On screen, a colour is a 6 px bar on the left plus a light tint**; the expected value takes the
  colour's ink, other text keeps the normal text colour. Critical items have bold red text and a red
  tick box (no icon), also in print, PDF and Word; Abort notes an `OctagonX` stop icon and bold red text
  without a tint, so neither can be confused with a section colour.
- **Print and Word keep their own fixed colours** (`src/lib/print/`), independent of the theme.

## Touch, contrast and readability
- Touch targets at least **40 × 40 px** (WCAG 2.2 requires 24 px; 40 px+ suits gloves).
- Contrast at least 4.5:1 for text and 3:1 for icons, borders and focus rings, in both
  light and dark themes. Prefer high contrast: screens are read in sunlight.
- Everything works with the keyboard alone, with a visible focus ring.
- Respect `prefers-reduced-motion`; no motion is required to understand anything.
- **Text fields are at least 16 px on touch screens** (`app.css`): iOS Safari zooms the page in when a smaller
  field gets focus and doesn't zoom back, so the width no longer fits. Never block pinch zoom instead
  (no `maximum-scale` / `user-scalable=no` in the viewport tag).

## Icons
- Use **Lucide** (`@lucide/svelte`) only, 20 px in buttons, default 2 px stroke. One exception, chosen by the owner:
  the GUI button and screen text formats use "ABC" icons drawn in Lucide's style (`GuiIcon.svelte`), as Lucide has none.
- One icon per action, everywhere:

  | Action | Icon |
  |---|---|
  | Back | `ArrowLeft` |
  | Run | `Play` |
  | Edit (checklist, row and heading hints) | `SquarePen` |
  | Done editing (leave edit mode) | `Check` (with text) |
  | Done with this item / section (close the row editor) | `Check` (icon only, primary) |
  | Undo | `Undo2` |
  | Checklist details | `Info` |
  | Release / New draft | `CircleCheck` / `FilePlus` |
  | Revisions | `History` (⋯ menu) |
  | Show / hide changes | `FileDiff` (⋯ menu) |
  | Print / print page | `Printer` |
  | Export checklists (app menu) | `Upload` |
  | Back up all checklists | `DatabaseBackup` (app menu; with text in the storage warning) |
  | Export saved data that can't be read | `Upload` (with text) |
  | Delete | `Trash2` |
  | Add item / section | `Plus` (with text) |
  | New checklist | `Plus` (icon only, primary, after the list title; with text in the app menu) |
  | App menu (header) | `Menu` |
  | Import checklists (app menu) | `Download` |
  | Upload / change logo | `ImageUp` (with text, in the logo upload area; **Logo** in the app menu) |
  | Export PDF | `FileUp` (with text) |
  | Export Word | `FileText` (with text) |
  | Reset a run | `RotateCcw` |
  | More actions (menu) | `Ellipsis` |
  | Move up / down | `ArrowUp` / `ArrowDown` |
  | Draft / Released | `LockOpen` / `Lock` |
  | Edit version and date | `Pen` |
  | Warning in dialogs, row to check in the Word review | `TriangleAlert` |
  | Good to know (Word review) | `Info` |
  | Switch to dark / light mode | `Moon` / `Sun` |
  | Add to Home Screen (iOS only, app menu) | `SquarePlus` |
  | About the app (app menu, last) | `Info` |
  | Copy version (About) | `Copy` (with text) |
  | Abort note (when running) | `OctagonX` |
  | Warning note (when running) | `TriangleAlert` |
  | Indent under the row above / Remove indent (frameless, under the tick box) | `ListIndentIncrease` / `ListIndentDecrease` |
- **Arrows show the direction seen from the app**: into it is down (import), out of it is up (export, as in the iPhone's Share icon).

- **Mutually exclusive choices use a dropdown**, not separate toggles. Example: an item is exactly
  one type, chosen in one dropdown grouped as *Check item* (Check, Critical) and *Note, no tick
  box* (Note, Caution, Warning, Abort); the data model enforces this too. Types name a meaning,
  not a colour (docs/brand.md, "Item types"). Indenting is a separate button, since it is layout; its icon points the way it will move the row. A non-default choice
  is also shown in colour on the dropdown, so the row's type is visible at a glance.
- **Independent on/off settings** use icon toggle buttons (`IconButton` with `pressed`): when on,
  the button gets an accent outline and tint and `aria-pressed="true"`. The tooltip names the setting.
- Actions without a well-known icon (e.g. "New revision") stay text buttons; adding items or
  sections uses icon plus text.

## Offline and security
- No external assets: no CDN, remote fonts or remote images. Icons are compiled into the app and
  fonts are bundled (`docs/brand.md`, "Typography").
- Everything must work under the Content-Security-Policy in `public/_headers`
  (`npm run e2e` checks this).
