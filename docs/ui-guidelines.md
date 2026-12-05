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
- A checklist is a **Draft** (editable, amber) or **Released** (locked, green). The status, version
  and date sit on one line in the editor toolbar, after the icon buttons, stretched to the right
  (on phones it wraps to its own line).
- Draft (open padlock): a pen button *Edit version and date* next to the version, then **Release**
  (asks for confirmation). The date follows the latest edit unless it was set by hand.
- Released (closed padlock): every field is read-only and edit controls (drag handles, delete, add, menus) are
  hidden. One button, **New draft**, starts the next version.
- Drafts can be run and printed; printouts, PDF and Word show **DRAFT** next to the date.

## Checklist list
- The page starts with the title **Checklists** on the left and **Import** (`Upload`) and
  **New checklist** (`Plus`, primary) on the right, both icon plus text.
- Each checklist shows **Run** and **Edit**; less frequent actions (print / PDF / Word, export file,
  delete) are in its "⋯" menu, with their icons.
- Tapping the checklist itself runs it. On narrow screens (≤ 520 px) that is the only Run control.

## Menus and dropdowns
- **Actions on an object that are used less often go in a "⋯" menu** (`MenuButton.svelte`, icon
  `Ellipsis`), e.g. a section's *Move up*, *Move down* and *Delete section*. Destructive menu items
  have a solid red background and still ask for confirmation when data would be lost.
- **A choice that has a colour** (e.g. a section's box style) uses a dropdown button with a colour
  square and the name (`SwatchSelect.svelte`): same height as other buttons, with a ▾ arrow.
- Both work with the keyboard: Arrow keys move, Enter chooses, Escape closes and returns focus.
- **Sections in the editor show their box colour**: Blue and Green sections a coloured border and
  header strip, Red (emergency) sections red, Normal sections neutral, Notes sections (printed without a
  box) a dashed outline, matching the printout.
- **Only check items get tick boxes when running.** Notes (Note, Caution, Warning, Abort) and
  every row in a Notes section are information to read, not steps to do: no tick box, not counted in
  progress. In the editor, note types have a dashed border on the type dropdown.

## Reordering
- Items are reordered with a **drag handle** (`DragHandle.svelte`), not up/down arrow buttons.
  Sections are reordered from their "⋯" menu (Move up / Move down).
  The handle is shown as a plain grip icon without a button frame (it is a grip, not a button),
  but keeps a 40 px touch area and a visible focus ring for keyboard users.
- Dragging must never be the only way (WCAG 2.2, 2.5.7). Every handle also supports:
  - **keyboard:** focus the handle and press Arrow Up / Arrow Down; the new position is announced;
  - **single tap or click** without dragging: a small menu with "Move up" / "Move down".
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

## Icons
- Use **Lucide** (`@lucide/svelte`) only, 20 px in buttons, default 2 px stroke.
- One icon per action, everywhere:

  | Action | Icon |
  |---|---|
  | Back | `ArrowLeft` |
  | Run | `Play` |
  | Edit | `SquarePen` |
  | Print / print page | `Printer` |
  | Export file | `Share` |
  | Delete | `Trash2` |
  | Reorder (drag handle) | `GripVertical` |
  | Add item / section, new checklist | `Plus` (with text) |
  | Import file | `Upload` (with text) |
  | Upload / change logo | `ImageUp` (with text, in the logo upload area) |
  | Export PDF | `FileDown` (with text) |
  | Export Word | `FileText` (with text) |
  | Reset a run | `RotateCcw` |
  | More actions (menu) | `Ellipsis` |
  | Move up / down (in menus) | `ArrowUp` / `ArrowDown` |
  | Draft / Released | `LockOpen` / `Lock` |
  | Edit version and date | `Pen` |
  | Warning in dialogs | `TriangleAlert` |
  | Switch to dark / light mode | `Moon` / `Sun` |
  | Add to Home Screen (iOS only, header) | `SquarePlus` |
  | Abort note (when running) | `OctagonX` |
  | Warning note (when running) | `TriangleAlert` |
  | Indent under the row above (toggle) | `ListIndentIncrease` |

- **Mutually exclusive choices use a dropdown**, not separate toggles. Example: an item is exactly
  one type, chosen in one dropdown grouped as *Check item* (Check, Critical) and *Note, no tick
  box* (Note, Caution, Warning, Abort); the data model enforces this too. Types name a meaning,
  not a colour (docs/brand.md, "Item types"). Indenting is a separate toggle, since it is layout. A non-default choice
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
