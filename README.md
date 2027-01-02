# UAV Checklist

Write, run and print checklists for UAV flights. Built for the field: big tap targets, readable in
sunlight, light and dark themes, and it works with no network at all. The same build runs on the web,
installed as an app on a phone or tablet, or as a single HTML file on an airgapped computer.

**Try it:** https://uav-checklist.henrik-wolkesson.workers.dev

<p align="center">
  <img src="docs/screenshots/run.webp" width="260" alt="Running a checklist on a phone: ticked rows are dimmed, critical items are red, and a blue section groups conditional steps">
  <img src="docs/screenshots/edit.webp" width="260" alt="Editing a row in place: the text and expected value become fields, with a formatting toolbar above and indent, move, delete and done buttons below">
  <img src="docs/screenshots/run-dark.webp" width="260" alt="The same checklist in the dark theme">
</p>

> [!IMPORTANT]
> The bundled sample checklist is an example only. Always follow your aircraft manufacturer's
> procedures and your local regulations.

## What it does

### Run a checklist
- Tap a row to tick it. Progress and the number of open **critical** items are always visible at the top.
- Each row shows what to check and the expected response (`CHECKED`, `> 90 %`, `SET` …) at the right.
- Rows can be indented under the row above, for sub-steps.
- Item types: **Check** and **Critical** (red) have tick boxes; **Note**, **Caution** (yellow), **Warning** (red)
  and **Abort** are notes without a tick box.
- Sections are flight phases. A section can be **Normal**, **Conditional** (blue), **Procedure** (green),
  **Emergency** (red) or **Notes** (no box).
- Reset clears all ticks for the next flight.

### Edit where you run
- Tap **Edit** and the list stays in the same layout; only the row you are changing turns into fields.
  What you edit is what you will run.
- **Enter** adds the next row, **Escape** closes, **Undo** reverts any change in the session.
- Reorder by dragging the row (on a phone: hold, then drag), with the arrow buttons, or with Alt + Arrow keys.
  Indented rows move with their parent.
- Title, aircraft, description, footer text and class live in **Checklist details**. The company logo is the same for all checklists: **Logo** in the ☰ menu.
- Revisions: a checklist is a **Draft** until you **Release** it. A released list is locked; editing it starts
  the next draft (v4, v5 …) beside it, and the released version stays in use until the draft is released.
  **Revisions** has it all in one place: release, new draft, correct the version or date, delete. Drafts print with *DRAFT* in the header.
- Revision history: every released version is kept and can be opened, run, exported, printed (marked *SUPERSEDED*) or used
  as the start of a new draft. Nothing is deleted automatically; earlier versions you don't need can be deleted under
  **Revisions**. Releasing shows what changed and takes an optional note.
- While you edit, what differs from the released version is marked: a bar at new and changed rows (hover or tap it for
  details), and removed rows struck through.
- Changes since the previous version can be marked with a bar when running and printing (also in PDF and Word). Running
  shows them as editing does. The first
  run of a new version tells you that it has changes.
- Import adds the versions you don't have and never replaces a released one. If the file's version differs from yours with the
  same number, you see the differences and can add it as a draft. An unchanged checklist always exports to
  an identical file, so files can be kept in git.
- Inline formatting in any text: `*italic*`, `**bold**`, `__underline__`, and the ground station's GUI:
  `[Land]` shows as a button, `{Settings}` as text on the screen (a label or tab), `[Maps > Elevation Database > Download]`
  as a menu path. The row being edited
  shows its text and value formatted (WYSIWYG) and stores them as this markup. Buttons under the text (on a phone,
  floating above the row) and shortcuts apply formatting and light up for the text at the cursor, as in a word
  processor: Ctrl+B / I / U, Ctrl+K (button), Ctrl+Shift+K (screen text, or the whole menu path `a > b` at the cursor), Ctrl+Z (undo);
  ⌘ instead of Ctrl on a Mac.
- A Symbol menu (Ω) in the row being edited inserts common symbols at the cursor: ⌛ (wait), ², °, ↑ ↓ ← →.

### Print and export

<img src="docs/screenshots/print.webp" width="520" align="right" alt="Print preview of an A5 page in two columns, with coloured section boxes for procedures and emergencies">

- A printed layout that matches a classic Word checklist: header with your logo, title, class, draft mark and version, footer with the date;
  boxed sections in black, blue, green or red; striped rows; footer with your own text (such as effectivity) and page number. The class (safety
  classification, such as K2) is printed too, if set.
- Paper size A5 (default), A4 or Letter, in one or two columns.
- **Print**, **Export PDF** (a real PDF file) and **Export Word** (.docx with the same geometry, for further editing).
- The logo can be SVG (stays sharp) or PNG / JPG / GIF. Pictures are stored no larger than they can print
  (sharp at 600 dpi), so a big logo doesn't fill up the browser's storage.

<br clear="right">

### Your data stays with you
- No account, no server and no tracking. Checklists are saved automatically in the browser on your device.
- Import and export checklists as JSON files (**Import checklists** and **Export checklists** in the ☰ menu) to share them or move
  them between devices. Choose which checklists to export, and whether the file has the current released version, the full
  history or a revision you select. Several checklists are saved in one file.
  Files are checked before anything is imported: a file with an error is refused as a whole, with a message that says which
  checklist and what is wrong, and SVG logos are stripped of scripts and links.
  A logo in a file never replaces yours without asking.
- **Import Word files** (.docx) made with the box-per-phase Word template, or exported by this app. One file
  at a time, read on your device and shown for review before it is saved: only the uncertain rows are shown, with the rows around them, and tracked changes,
  comments, pictures and anything else that was not kept are listed. Pictures and step numbers are not imported.
- **Back up all checklists** (in the ☰ menu) saves every checklist in one file, and the list shows when you
  last did; **Import checklists** restores it. Nothing is lost silently: if saved checklists can't be read (for example, saved by a
  newer version of the app) they are kept untouched and can be exported, and if the browser's storage is
  full the app says so and offers a backup. The installed app asks the browser to keep its storage.
- **The app never connects to the internet.** It loads only its own files from where it was opened, and
  nothing else: no analytics, no update checks, no fonts or libraries from other servers. Automated checks
  in every build enforce this (see *No network access* below).

### Works offline, also airgapped
- Install it to the home screen (Android, iOS, desktop Chrome / Edge); after the first visit it works with no network.
- For computers that never go online, every [release](https://github.com/wolkesson/uav-checklist/releases) has
  **`uav-checklist-<version>.html`**: the whole app in one file. Copy it over and double-click it; it opens in
  Chrome, Edge or Firefox with nothing else installed (no Node, Python or server). Keep the file in one place,
  since the browser keeps saved checklists per file location.
- The release also has an offline zip with the same HTML file plus the app as separate files and a tiny
  local server (`node serve.mjs`, or `python3 -m http.server 8080 --directory app`), which lets you install
  it as an app. `README.txt` in the zip has the details; both work on Windows too.

### Verify a download

Check the HTML file or the zip before you use it on an airgapped computer. Releases up to v0.24.0 don't have
the files needed for this. Replace `<version>` with the version you downloaded, such as `0.27.0`.

**1. Checksum: is the file undamaged?** Works without a network. Download `SHA256SUMS` from the same release into
the same folder and run this there. For the zip, use `uav-checklist-offline-<version>.zip` as the file name.

Windows PowerShell (`True` means the file matches; `False` or an error means don't use it):

```powershell
$file = "uav-checklist-<version>.html"
$line = Select-String -Path SHA256SUMS -SimpleMatch "  $file"
(Get-FileHash $file -Algorithm SHA256).Hash -eq ($line.Line -split " ")[0]
```

macOS (each file you downloaded should say `OK`):

```bash
shasum -a 256 --ignore-missing -c SHA256SUMS
```

Linux (each file you downloaded should say `OK`):

```bash
sha256sum --ignore-missing -c SHA256SUMS
```

**2. Attestation: was the file built from this repository?** Do this on a computer with internet access, before
you transfer the file. It needs [GitHub CLI](https://cli.github.com), logged in with `gh auth login`. The same
command works on Windows, macOS and Linux:

```bash
gh attestation verify uav-checklist-<version>.html --repo wolkesson/uav-checklist --signer-workflow wolkesson/uav-checklist/.github/workflows/release.yml --source-ref refs/tags/v<version>
```

After the transfer, compare the checksum again on the airgapped computer.

**What the checks show, and what they don't**
- The checksum finds files damaged in download or transfer. It gives no protection against someone who can
  change the release, because they can change `SHA256SUMS` too.
- The attestation is signed when the file is built and shows which repository, workflow and tag the file came
  from. A file changed afterwards fails the check, even if the release page was changed as well.
- Neither shows that the code is free from errors, or protects against someone who can change the code or the
  workflow in this repository.

<details>
<summary>Verify the attestation without a network</summary>

Each release has the attestation as a file, `uav-checklist-<version>.sigstore.json`, valid for both the HTML file
and the zip. On a computer with internet access, also fetch the public keys:

```bash
gh attestation trusted-root > trusted_root.jsonl
```

Transfer the app file, the attestation, `trusted_root.jsonl` and GitHub CLI, then run:

```bash
gh attestation verify uav-checklist-<version>.html --repo wolkesson/uav-checklist --signer-workflow wolkesson/uav-checklist/.github/workflows/release.yml --source-ref refs/tags/v<version> --bundle uav-checklist-<version>.sigstore.json --custom-trusted-root trusted_root.jsonl
```

Offline, the repository is only compared by name. The check in step 2 also asks GitHub that the attestation belongs
to the repository that has the name today.

</details>

## Development

Svelte 5 + TypeScript + Vite, a static client-only app. Architecture decisions are in [`docs/adr/`](docs/adr/),
the look and feel in [`docs/brand.md`](docs/brand.md) and [`docs/ui-guidelines.md`](docs/ui-guidelines.md).

### Get started

- **In the browser:** on GitHub choose **Code → Codespaces → Create codespace on main**. Dependencies install
  automatically; run `npm run dev` and the app opens in a preview tab.
- **On your own machine:** needs Node.js 24 (see `.node-version`) and Git. Clone, open the folder in VS Code and
  accept the recommended extensions. **F5** starts the dev server and opens the app in Chrome with debugging;
  **Terminal → Run Task** has `check`, `test` and `package offline zip`.

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # type-check
npm test           # unit tests
npm run e2e        # build + browser smoke test with the production security headers,
                   # then the single HTML file opened from disk, then check:network
npm run check:network  # gate: no network access in dist/ and dist-single/
npm run test:print # the Symbol menu's symbols rendered in the PDF and Word exports
                   # (needs poppler-utils and LibreOffice; CI runs it)
npm run build      # static build in dist/
npm run build:single  # the whole app in one file: dist-single/uav-checklist.html
```

### Project layout

```
src/lib/model.ts        data model, schema version, migrations
src/lib/storage.ts      persistence interface + localStorage implementation
src/lib/persistence.ts  load / save without data loss (unreadable data kept, failed saves reported)
src/lib/io.ts           import / export files
src/lib/import.ts       strict validation of imported files (untrusted input)
src/lib/store.svelte.ts app state
src/lib/components/     list, runner (also the editor), dialogs
src/lib/print/          print layout engine, print preview, Word export
samples/                example checklist files
scripts/                offline packaging + local server
single-file.ts          extras for the single HTML file build (fonts, icon, CSP)
docs/                   architecture decisions, brand, UI guidelines, screenshots
```

### Deploy to Cloudflare (Workers static assets)

`wrangler.jsonc` tells Cloudflare to serve the static build in `dist/`; there is no server code.
In the dashboard, **Workers & Pages → Create → Import a repository** and pick this repo:

- Build command: `npm run build` · Deploy command: `npx wrangler deploy` · Preview command: `npx wrangler preview`
- Environment variable: `NODE_VERSION=24`
- The Worker name must match `name` in `wrangler.jsonc` (`uav-checklist`)

Every push to `main` deploys; other branches and pull requests get preview URLs.

### No network access

The app must never try to connect to the network (ADR 0005). Three gates check it, and CI and the
release build stop if one fails:

- `src/no-network.test.ts` (in `npm test`): the source uses no network API (fetch, XMLHttpRequest,
  WebSocket, EventSource, beacons, WebRTC, workers, …) and contains no URL to another host; the hosted
  CSP allows only `'self'` and the single file's CSP no connections at all; there is no server code.
- `npm run check:network`: the same for the built files in `dist/` and `dist-single/`, libraries included.
  The only code that may request anything is the hosted app's service worker, which caches the app's own
  files from the same server; the single file has none.
- The e2e tests run the app in Chromium with every request outside the app's own files blocked and
  recorded (and no DNS for other hosts), and fail if there was one.

### Releases

```bash
npm run package:offline   # creates release/uav-checklist-offline-<version>.zip,
                          # release/uav-checklist-<version>.html and release/SHA256SUMS locally
```

To release, create a release on GitHub (**Releases → Draft a new release**, new tag such as `v0.17.0` on `main`,
**Publish**) or push a tag such as `v0.17.0`. GitHub Actions then builds the offline zip and the single HTML
file and attaches them to the release with `SHA256SUMS` and the attestation (`*.sigstore.json`). The tag must match
`version` in `package.json`, otherwise the build stops.

A complete release is never changed by a later run. If a run was interrupted, re-run it under **Actions**: it
replaces an incomplete set of files with a new one (ADR 0006). If you turn on GitHub's *immutable releases*, release by
pushing a tag: files can't be added to an immutable release after it is published.

## Licence

MIT. Bundled fonts: Inter and JetBrains Mono, SIL Open Font Licence 1.1.
