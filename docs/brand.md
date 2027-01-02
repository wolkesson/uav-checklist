# Brand

The look of UAV Checklist: who it is for, the icon, the colours and what was considered and
rejected. **Read this before any visual change**, together with `docs/ui-guidelines.md` (how to
build the UI) and ADR 0003 in `docs/adr/` (the decision record). Update this file when a brand
decision changes, and record why.

## Character

For **professional unmanned aerial vehicles**, not toy drones. The aim is a balance:

- **Serious aviation**: calm, precise, readable in sunlight and at night, colours that mean
  something. Not "corporate" (cold navy, grey-blue).
- **A bit fun and engaging**: warm neutrals, the yellow and orange of the flight line. Not
  "comic" (no square black outlines, heavy borders everywhere or toy-like colours).

## Icon

**J · Clipboard** (`public/favicon.svg`): a checklist clipboard whose **clip is the NATO
APP-6 / MIL-STD-2525 UAV symbol** (a filled chevron), with two ticked rows on the board.
"Checklist" reads at a glance; the chevron makes it aviation.

- Tile: rounded square, warm graphite `#24221f`, corner radius 112 of 512.
- Board outline and row lines: concrete white `#f7f6f2`. Chevron clip and ticks: safety yellow `#ffc72c`.
- The chevron has a graphite outline (knockout) where it overlaps the board.
- Used as the favicon, the PWA icon and in the app header (36 px) next to the wordmark.
- **PNG versions are generated at build time** from `public/favicon.svg` (`app-icons.ts`, using
  resvg): `apple-touch-icon.png` (180 px, iOS home screen), `icon-192.png`, `icon-512.png` and
  `icon-maskable-512.png`. The apple-touch and maskable icons are full bleed (square tile), because
  iOS and Android round the corners themselves. PNGs are never committed (`.gitignore`).
- Below 32 px it becomes a plain clipboard. That is accepted; a simplified small version can be
  drawn later if needed.

**Wordmark:** "UAV CHECKLIST" in the UI font, bold, uppercase, letter-spaced 0.14 em, on the
graphite header.

## Colour: Q1 "Hi-vis"

Warm graphite and concrete with **safety yellow** as the one accent colour. The yellow comes from
the flight line (hold-short markings, ground equipment, hi-vis vests). The header is graphite in
both themes. Dark mode is a **warm near-black, never blue**.

### Rules

- **Yellow is a fill, never ink on light backgrounds.** Primary buttons are yellow with dark text
  (10:1). Yellow text, icons or focus rings on concrete or white fail contrast, so use
  `--accent-ink` (dark mustard) and `--focus` (graphite) instead. In dark mode both are yellow.
- **Only tokens**, never hard-coded colours in components, so both themes work.
- **WCAG 2.2 AA in both themes:** 4.5:1 for text, 3:1 for bars, icons, borders and focus rings.
  Check every new pair.
- **Print, PDF and Word keep their own fixed colours** (`src/lib/print/`). The screen theme never
  changes a printout.

### Item colours: the common convention

| Colour | Meaning | Where in the data model |
|---|---|---|
| Red | Emergency, warning, abort | Section style `emergency` ("Emergency"), note types `warning` and `abort` |
| Yellow | Caution | Note type `caution` |
| Green | Procedure: steps to do a task, such as bind, update firmware or change frequency | Section style `green` ("Procedure") |
| Blue | Conditional: done only when needed, such as the first flight of the day | Section style `info` ("Conditional") |

On screen, a colour is a **6 px bar on the left plus a light tint**. The expected value uses the
colour's ink and other text keeps the normal text colour. Two signals deliberately do not use a
row colour, so they can't be confused with one:

- **Critical**: bold red text and a red tick box, no icon (also in print, PDF and Word).
- **Abort**: an `OctagonX` stop icon and bold red text, no tint.

### Item types: meaning first, look follows

An item's type says what it **means**; the app decides how it looks and behaves (tick box or not,
colours in Run mode, print, PDF and Word). Authors don't pick colours for rows. Names follow the
usual aviation terms, so a pilot reads the same meaning in every checklist:

| Type | Kind | Tick box | Meaning | Run mode | Print / PDF / Word |
|---|---|---|---|---|---|
| Check | check | yes | a step | plain | plain |
| Critical | check | yes | a step that must never be skipped | bold red, red tick box | bold red `#C00000` |
| Note | note | no | information | plain | plain |
| Caution | note | no | risk of damage, e.g. a limit | yellow bar and tint | yellow `#FFFF00` |
| Warning | note | no | risk of injury or loss of the aircraft | red bar and tint, `TriangleAlert`, bold red | light red `#FFC7CE`, bold dark red `#9C0006` |
| Abort | note | no | what to do to abort (e.g. a take-off or landing): one action or a reference to another checklist | `OctagonX`, bold red, no tint | solid `#E04403`, white text |

**Indent is layout, not meaning**: any type can be indented under the row above (a bullet in
print), toggled with the indent button. Indented rows move together with the row above them.
Screen readers hear the type ("caution: …", "(critical)"), so colour is never the only signal.

Colour is never the only signal: the dropdowns name each colour, and printouts keep the coloured
bar or box, so a black-and-white copy still shows it.

### Tokens (`src/app.css`)

| Token | Role | Light | Dark |
|---|---|---|---|
| `--bg` | Page background | `#f7f6f2` | `#161513` |
| `--card` | Surfaces: cards, sections, buttons | `#ffffff` | `#1e1c19` |
| `--fg` | Text | `#24221f` | `#f2efe8` |
| `--muted` | Secondary text | `#5f5b55` | `#a9a297` |
| `--border` | Lines and input borders | `#d3cfc5` | `#4a463e` |
| `--head` | Header bar | `#24221f` | `#0e0d0b` |
| `--head-fg` | Header text | `#f7f6f2` | `#f2efe8` |
| `--head-border` | Header bottom line | `#3d3a33` | `#2a2824` |
| `--accent` | Primary button fill (safety yellow) | `#ffc72c` | `#ffc72c` |
| `--accent-fg` | Text/icon on the yellow fill | `#24221f` | `#1e1c19` |
| `--accent-ink` | Accent as text, icon or border on the background | `#7a5a00` | `#ffc72c` |
| `--focus` | Focus ring | `#24221f` | `#ffc72c` |
| `--pressed-bg` | Toggle "on" tint | `#fff2c4` | `#3a3015` |
| `--edit-bg` | Row or heading being edited | `#fff2c4` | `#262420` |
| `--danger` | Error text | `#c92a2a` | `#ff6b6b` |
| `--danger-solid` | Destructive button fill (white text) | `#c92a2a` | `#c92a2a` |
| `--done` | Tick mark (ticked rows dim to 70 % `--muted`) | `#237a36` | `#5ccf7a` |
| `--critical` | Critical item: text and tick box | `#c00000` | `#ff6b6b` |
| `--abort` | Abort text and icon | `#c92a2a` | `#ff6b6b` |
| `--tip-bg` | Tooltip background | `#24221f` | `#f2efe8` |
| `--tip-fg` | Tooltip text | `#f7f6f2` | `#161513` |
| `--box-info` | Blue (Conditional): bar | `#1f6feb` | `#5ea0ff` |
| `--box-info-tint` | Blue: row tint | `#eaf2fe` | `#18263a` |
| `--box-info-ink` | Blue: text on tint | `#1655b8` | `#9cc3ff` |
| `--box-green` | Green (Procedure): bar | `#2e8b47` | `#5ccf7a` |
| `--box-green-tint` | Green: row tint | `#e7f4eb` | `#1a2e20` |
| `--box-green-ink` | Green: text on tint | `#1f6b35` | `#8fe0a5` |
| `--box-emergency` | Red (Emergency): bar | `#d32f2f` | `#ff6b6b` |
| `--box-emergency-tint` | Red: row tint | `#fdecec` | `#3a1f1f` |
| `--box-emergency-ink` | Red: text on tint | `#b71c1c` | `#ff9e9e` |
| `--caution` | Yellow · caution: text | `#6f5200` | `#ffd666` |
| `--caution-bar` | Yellow: bar | `#a87900` | `#ffc72c` |
| `--caution-tint` | Yellow: row tint | `#fff6d1` | `#352d12` |
| `--warning` | Red · warning: text and icon | `#a61b1b` | `#ff8a8a` |
| `--warning-bar` | Red warning: bar | `#c92a2a` | `#ff6b6b` |
| `--warning-tint` | Red warning: row tint | `#fde8e8` | `#3a1515` |
| `--draft-bg` | Draft badge background | `#fff8dc` | `#2e2712` |
| `--draft-border` | Draft border | `#a87900` | `#ffc72c` |
| `--draft-fg` | Draft text | `#7a5a00` | `#ffd666` |
| `--released-bg` | Released badge background | `#e3f3e6` | `#1a2e20` |
| `--released-border` | Released border | `#237a36` | `#5ccf7a` |
| `--released-fg` | Released text | `#1f6b35` | `#8fe0a5` |
| `--released-solid` | Release button fill | `#237a36` | `#237a36` |

## Themes

Light and dark. The **system setting is the default**; the light switch in the header (`Moon` /
`Sun`) overrides it. A choice is stored (`localStorage`, key `uav-checklist-theme`) only while it
differs from the system, so switching back follows the system again. See `src/lib/theme.svelte.ts`.

## Typography

Both fonts are **bundled with the app** (npm `@fontsource-variable/*`, SIL Open Font Licence),
so they work offline and airgapped. There is no CDN (ADR 0001).
The arrows ← ↑ → ↓ come from small subsets of the full fonts (`src/assets/fonts/`, see
`src/fonts-arrows.css`), because the @fontsource subsets lack ← →; all four arrows share one design.

- **Inter** (`--font-sans`): all UI text. Variable weight, upright and italic (for `*italic*`).
- **JetBrains Mono** (`--font-mono`): values to read exactly, such as expected responses when
  running and editing, the revision line, the progress counter and the app version (About).
  Notes sections keep Inter, because they hold reference text, not responses.
- Only the Latin and Latin Extended files are cached for offline use (Swedish and other European
  languages). Other scripts load when online, otherwise system fonts are used.
- Fonts are never inlined as `data:` URLs (`build.assetsInlineLimit` in `vite.config.ts`): the
  CSP only allows fonts from `'self'`.
- **Print, PDF and Word keep Arial / Helvetica**, so the preview matches the exported files.

## Considered and rejected (Nov 2026)

So these don't come back as new ideas without a new reason:

- **Icon concepts.** A (chevron centred in a box) and B (chevron bent into a tick) were liked but
  not chosen. E and F (chevron passing behind the box frame), G (a contrail ribbon rolling into a
  tick), H and H2 (wingtip contrails breaking out of the box) and the round-4 ideas I (cut-out
  wing), K (HUD brackets), L (checklist rows), M (attitude indicator) and N (mission route) lost
  to J.
- **UI directions.** A "Flight deck" (dark navy glass cockpit), B "Flight manual" (light, navy:
  liked but too corporate), C "Field ops" (black and white with signal orange, square corners:
  too comic).
- **Palettes.** P1 International orange on navy, P2 Magenta line (avionics colours) and P3 Petrol
  & sunrise were rejected because of **navy and petrol (diesel) colours**. P4 Flight line was
  liked and led to Q1. Q2 International orange (on graphite), Q3 Amber & orange and Q4 Yellow
  header were the alternatives. **Q1 was chosen**, with Q2 the closest runner-up.
- **Run view rows (Dec 2026).** A dotted leader between text and value as well as the lines between
  items (busy, and a stub under the last line of a wrapped row), and the leader without the lines
  (notes in a row and wrapped rows run together). **Lines between items, no leader** was chosen.
  Print, PDF and Word are unchanged.
- **Ticked rows (Dec 2026).** Strike-through (and green text) was dropped: it reads as skipped. A ticked
  row shows the tick mark and dims its text and value to 70 % `--muted` (about 3:1 contrast in light,
  4:1 in dark: below AA for text, chosen so done rows clearly step back).

## Open

- Align print and Word colours with the screen colours, if the owner wants that (today they follow
  the printed-checklist conventions already in use).
- A dedicated small icon (16 and 32 px) if the clipboard is too detailed there.
