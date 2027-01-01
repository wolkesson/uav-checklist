# ADR 0001: Core architecture

Date: 2026-11-26 · Status: Accepted

## Context

The tool writes and runs checklists for UAV flights. It must be published as a
free web app and later run as a standalone app in an airgapped environment.

## Decisions

| # | Decision | Why |
|---|----------|-----|
| 1 | **Static, client-only app. No backend.** | Free hosting; the same files run airgapped; no accounts or server to secure. |
| 2 | **Svelte 5 + TypeScript + Vite.** | Small bundles, little boilerplate, fast builds. |
| 3 | **Data lives on the device** (localStorage now), behind a `ChecklistRepository` interface. | Works offline. The interface lets us move to IndexedDB, a file system or a sync server without touching the UI. |
| 4 | **Checklists are versioned JSON** (`schemaVersion`, `kind: "uav-checklist"`) with `migrate()`. | Import/export files are the sharing and backup mechanism, and the way data crosses the air gap. Old files must keep loading. |
| 5 | **PWA with a service worker** (vite-plugin-pwa). | Installed copies keep working with no signal in the field. |
| 6 | **Relative asset paths** (`base: './'`), no CDNs, no external fonts, no telemetry. | Same build works at any URL or sub-folder, and never needs the internet. A strict CSP in `public/_headers` enforces this on the web. |
| 7 | **Hosting: Cloudflare Workers static assets** (`wrangler.jsonc`) via its GitHub integration. | Free, fast CDN, preview deploy per pull request. Cloudflare's recommended successor to Pages; still static files only. |
| 8 | **Airgapped delivery: a zip** of the build plus a zero-dependency local server (`serve.mjs`, or Python's `http.server`), attached to each GitHub release. | Browsers won't run module scripts from `file://`; a tiny local server is the simplest fix. A desktop wrapper (Tauri) can be added later without changing the app. Superseded in part by ADR 0004 (single HTML file). |
| 9 | **Public repo, MIT licence.** | |

## Consequences

- Data is per browser/device. Users must export to back up or move lists (**Back up all** saves every checklist
  in one file). Sync is a later, opt-in feature.
- Saved data is never lost silently (`src/lib/persistence.ts`): data that can't be loaded (corrupt, or saved
  by a newer version) is kept untouched until the user exports it or starts over, and failed saves (storage
  full) are shown. The installed app asks the browser for persistent storage, so it isn't cleared when disk
  space runs low.
- Any feature that needs the network (maps, weather, NOTAMs) must be optional and degrade gracefully offline.
- Changing the data model means bumping `SCHEMA_VERSION` and adding a migration plus a test.

---

# ADR 0002: Printing and export

Date: 2026-11-26 · Status: Accepted

| Decision | Why |
|----------|-----|
| **Print uses one HTML layout**, paginated in JavaScript into fixed-size pages, printed through the browser's print dialog. | What you see in the preview is exactly what prints. Works offline. |
| **PDF is generated directly** with `pdf-lib` (`src/lib/print/pdf.ts`, loaded on demand), using the same geometry, pagination engine and box styles, and the standard Helvetica fonts. *(Changed 2026-11-27: previously PDF went through the print dialog's "Save as PDF"; the owner wanted a one-click download.)* | One click, no print-dialog settings to get right. Text stays selectable; no fonts to embed. Titles are Helvetica Bold with an outline, to be as heavy as Word's Arial Black. Arrows, maths signs and ticks come from the standard Symbol and Dingbats fonts, and pause, stop, play and record signs are drawn; other characters outside the Latin set print as "?". Page breaks can differ slightly from the preview, as the PDF measures text with its own fonts. |
| **Pagination is our own** (`src/lib/print/layout.ts`): rows are measured, then boxes are flowed into columns and pages. Short (≤ 8 rows) and emergency boxes never split; titles never sit alone at a column bottom; bullet groups stay with their parent (unless taller than a column). | CSS multi-column cannot repeat headers/footers with page numbers or keep these rules reliably. |
| **Word export with the `docx` library**, loaded only when used. Rows are single cells with a right-aligned tab for the value, like the original Word template. | Produces an editable .docx that follows the same page size, columns and box styles. Word does its own pagination, so page breaks can differ slightly from the PDF. |
| **The logo is stored inside each checklist** as a data URL: SVG as it is (cleaned); other images scaled down to the largest size they can print at (the 40 × 10 mm logo box at 600 dpi, 945 × 236 px) and stored as PNG, or as JPEG when that is much smaller and the image has no transparency (photos, gradients). Larger logos stored by older versions or in imported files are shrunk the same way when the app opens them. *(Changed 2026-12-21: before, only the height was limited, to 240 px, and every logo was PNG.)* | Shared checklist files print with the right logo. Customer logos and documents are never committed: `.gitignore` blocks `private/`, `*.docx`, `*.pdf` and image files. |

---

# ADR 0003: Brand, colour scheme and themes

Date: 2026-11-28 · Status: Accepted

**Decision:**

- **Icon:** a checklist clipboard whose clip is the NATO UAV chevron (concept J).
- **Colours:** the Q1 "Hi-vis" palette, warm graphite and concrete with safety-yellow primary
  buttons.
- **Themes:** light and a warm-black dark theme. The system setting is the default; a light switch
  in the header overrides it.
- **Item colours** follow the common convention: red = emergency / abort, yellow = warning,
  green = normal / go, blue = information. They map onto the existing section styles and note
  types, so there is no new data field and no schema change.
- **Print, PDF and Word keep their fixed colours.**

Details, tokens and rejected options are in `docs/brand.md`.

**Why:** The owner wanted the app to look like a tool for professional UAVs: serious aviation,
but neither corporate (navy) nor comic. Safety yellow and international orange were preferred;
navy and petrol were rejected. Dark mode helps at night and in ground control stations, while the
system default keeps it zero-configuration. Reusing the existing section styles and note types for
the four colours avoids a data migration.

**Consequences:**

- Components use colour tokens only. Yellow may not be used as text, icons or focus rings on light
  backgrounds (`--accent-ink`, `--focus`).
- Every new colour pair must pass WCAG AA in both themes.
- Screen and print colours can differ; aligning them is an open decision.
- Changing the icon means updating `public/favicon.svg` (also the PWA icon and header logo).

---

# ADR 0004: Single HTML file for airgapped machines

Date: 2026-12-09 · Status: Accepted

## Context

ADR 0001 (decision 8) delivers the app to airgapped machines as a zip that needs Node.js or Python to serve it,
because browsers won't load separate module scripts from `file://`. Some target machines have
neither, and installing software on them is not allowed.

## Decision

A second build, `npm run build:single` (`vite build --mode single`, `vite-plugin-singlefile` plus
`single-file.ts`), writes the whole app as one file, `dist-single/uav-checklist.html`: scripts, styles,
fonts (Latin and Latin Extended only) and the icon are all inlined, and the PDF / Word export code is
bundled in instead of loaded on demand. The file opens straight from disk with a double-click.

- Each release attaches `uav-checklist-<version>.html`; the offline zip contains it too.
- No server means no HTTP headers, so the file carries its Content-Security-Policy as a meta tag:
  everything inline, `connect-src 'none'`.
- No service worker and no app install (neither works from `file://`; the file is already local).
- `e2e/single.mjs` opens the file from `file://` and checks: no requests, no CSP violations, fonts,
  running, JSON / PDF / Word export, Back, and that saved checklists survive reopening the file.

## Consequences

- Saved checklists live in the browser's storage for `file://`. Chrome and Edge share it between all
  local files; Firefox may keep it per file location, so a moved or renamed copy can start empty.
  Export / Import of checklist files remains the way to back up and move data.
- The file is about 1.3 MB. The zip with `serve.mjs` stays for installing the app from a local server.

---

# ADR 0005: No network access, enforced by tests

Date: 2026-12-19 · Status: Accepted

**Context:** A customer needs to be certain the app never tries to connect to the network. ADR 0001
rules out a backend, CDNs and telemetry; this makes "no network" a hard rule and checks it.

**Decision:**
- No exceptions: the app loads only its own files from where it was opened. The hosted CSP allows
  only `'self'` (`connect-src 'self'` is needed by the service worker, which caches the app's own
  files from the same server); the single file's CSP allows no connections (ADR 0004).
- The modulepreload polyfill is turned off (it was the only network call in the app bundle).
- Three gates, in CI and in the release build:
  1. `src/no-network.test.ts`: no network API and no URL to another host in the source; both CSPs
     contain only local sources; no server code.
  2. `scripts/check-no-network.mjs` (`npm run check:network`): no network API in the built files,
     libraries included, outside the service worker; no absolute URL where the browser would load it
     (HTML attributes, CSS `url()`, resource hints); the single file's CSP forbids connections.
  3. `e2e/network-guard.mjs`: the e2e tests block and record every request that leaves the app's own
     files, service worker included, with DNS for other hosts disabled, and fail on any.

**Consequences:** Hosting stays static files only (`wrangler.jsonc` without `main`). Any future
feature that needs the network would need a new decision and the customer's consent.
Libraries keep URLs in error messages and XML namespaces (Word export); these are plain strings, never
loaded, so the build check looks for network APIs and loading contexts rather than every URL.

---

# ADR 0006: Verifiable offline releases

Date: 2026-12-28 · Status: Accepted

**Context:** Customers carry the release files to airgapped machines and need to check that a file is unchanged
and was built from this repository. The release workflow can run twice for one version (tag and published
release), and the second run used to replace the files, so a downloaded file could stop matching.

**Decision:**
- Each release has the HTML file, the zip, `SHA256SUMS` for both, and one GitHub artifact attestation (SLSA build
  provenance) for both. The attestation is also attached as `uav-checklist-<version>.sigstore.json`, so it can be
  verified without a network.
- The package is reproducible: sorted zip entries, fixed permissions, the commit's date as timestamps. CI builds it
  twice and compares. This holds for the same commit and tools; a newer Node or `zip` may give other bytes, so
  the next rule doesn't depend on it.
- `scripts/publish-release.sh` never changes a complete release. An incomplete one gets a whole new set, with
  the app files removed first and added last, so a public app file always has its own checksums and
  attestation. A release created by the workflow stays a draft until it is complete.
- The job that runs npm code can only read the repository. A separate job signs and publishes. All actions
  are pinned to commit SHAs, which Dependabot updates.

**Consequences:** A checksum on the release page finds damage, not a changed release. The attestation shows which
repository, workflow and tag built the file, not that the code is right. A faulty complete release is fixed with a
new version, not by building the old one again.

---

# ADR 0007: Imported files are untrusted

Date: 2026-12-28 · Status: Accepted

**Context:** Checklist files move lists between devices and across an air gap, so a file can come from
anywhere. Import used to check little more than ids and titles, and took logos as they were.

**Decision:**
- `src/lib/import.ts` checks an imported file against the whole data model, after upgrading it from its
  schema version: types, allowed values, version numbers, dates and ids that must differ. The result is
  built from the known fields only.
- **A file is imported whole or not at all.** The error names the checklist, the place in it and the problem.
- **Unknown fields are dropped**, not refused and not kept. A newer data model has a higher `schemaVersion`
  and is refused, so an unknown field has no meaning to the app; keeping it would store and pass on
  unchecked content. Refusing it could make a backup unusable, as older versions kept such fields.
- **Logos** must be PNG, JPEG or SVG data URLs, the formats the app stores. SVG goes through the same
  cleaning as an upload (`cleanSvg()` in `image.ts`), which removes scripts and every reference to something
  outside the SVG, in CSS too. The logo is passed on in exported files and in Word files.
- **Limits** on file size and on the number of checklists, sections and items are above what the browser's
  storage can hold, so they never stop a real backup.
- **Loading saved data stays lenient** (`migrate()` in `model.ts`): what is already in the browser is never
  refused or changed by the import rules.

**Consequences:** A new field in the data model needs a check in `import.ts`, or it would be lost on import;
leaving it out does not compile. A new logo format must be added to `importedLogo()`.
Validation shows that a file is well-formed, not who made it or that its content is right.

---

# ADR 0008: One logo for the whole app

Date: 2026-12-28 · Status: Accepted. Replaces "the logo is stored inside each checklist" in ADR 0002.

**Context:** The logo belongs to the organisation, not to a checklist or one of its revisions. Each checklist kept
its own copy, which could differ and took most of the browser's storage. With a revision history, every revision
would have carried one too.

**Decision:**
- The app stores one logo (`logo` next to `checklists`, schema v8). It is set in the app menu, printed on every
  checklist and can be changed when a checklist is released: it is not part of the revision.
- Exported files and backups contain it. **An import never replaces the user's logo without asking**; only an app
  without a logo takes the one in the file.
- Older data: a logo shared by all checklists that have one moves to the app. If there were several, they are kept
  (`logoChoices`) and printouts have none until the user chooses, as the wrong organisation's logo on a printout is
  worse than none. The placeholder logo of the old sample checklist is dropped.

**Consequences:** An old revision prints with today's logo. Lists for several organisations with different logos need
separate browsers or profiles. Older app versions can't read v8 files and say that the app needs an update.

---

# ADR 0009: Revision history

Date: 2026-12-29 · Status: Accepted. Amended the same day: earlier revisions can be run, exported alone and deleted.
Amended 2026-12-31: an imported revision that differs can be added as a draft.

**Context:** Starting a new draft used to turn the released checklist into the draft: the version to use was gone
until the draft was released, a draft could not be dropped, and earlier versions existed only as exported files.

**Decision:**
- A checklist holds its **current revision**, one optional **draft** beside it and its earlier released revisions
  (`draft` and `history`, schema v9, rules in `revision.ts`). Run and Print use the current revision; the others are
  opened on purpose and say on screen and on paper that they are DRAFT or SUPERSEDED.
- **A released revision is never changed.** Going back means a new draft, with a new number, copied from the old one.
  That includes `updatedAt`. Paper size and columns belong to the checklist, not to a revision, so they can always be changed
  (a signature of a revision must leave out them and the logo). So does the logo (ADR 0008).
- **Import never replaces a released revision.** Revisions the app lacks are added, the highest number becomes the
  current one, and the same number with different content is never merged. If both sides have a draft the user chooses.
  (Amended 2026-12-31: if it is the file's current revision, the user sees the differences and can add it as the next draft
  or leave it out; before, the file was refused. A file where only an earlier revision differs is still refused.)
  An own draft whose number has been taken by an imported release gets the next number, with a message.
- An earlier revision can be run like any other, for instance when an aircraft still has the older software. Its ticks are
  its own, and the line that says it is superseded stays in view.
- Revisions are never deleted automatically. When storage is full the app says so (StorageBanner) and nothing already
  saved is lost; the user can then delete earlier revisions one at a time. A deleted revision leaves no trace, so an
  import can bring it back, and its number is no longer protected against other content.
- An exported file has the current revision; the history is optional, and a draft or an earlier
  revision is exported on its own. A file can have several checklists, each with its own choice. The file of an earlier revision does not say that it is superseded: an app without
  the checklist takes it as the current one. A backup has
  everything. Files have no export time and a fixed field order, so an unchanged checklist gives an identical file and
  files can be kept in version control such as git. Backups keep `exportedAt`.
- Each revision is stored whole, not as differences: simple to check, and one damaged revision can't affect another.

**Consequences:** The history starts with the first release made in this version. Storage use grows with every release;
the sample
(37 items) takes about 5 000 characters per revision, of some 5 million in all. Older app versions can't read v9 files and say so. The
browser's data can be edited by whoever has the device, so the history is a record, not a proof.

---

# ADR 0010: Word import

Date: 2026-12-29 · Status: Accepted

| Decision | Why |
|----------|-----|
| **Word files are read in the browser** (`src/lib/word/`, loaded on demand). | Checklists can be confidential and the app never uses the network (ADR 0005). |
| **Built for one kind of document:** the box-per-phase template (a table per phase, "item, tab or column, answer" rows) and the app's own Word export. | These are the files users have. A general Word converter would guess more and be right less often. |
| **Meaning comes from the colours as Word resolves them** (cell, paragraph, text and style), not from style names. | The same box is built in several ways in real files, and style names differ. |
| **Review before saving**, with guesses flagged and losses listed. An independent word count compares the document with the result. | A step missing from a checklist is a safety problem; the user must be told, not find out later. |
| **Tracked changes are accepted** and listed. | The new text is what Word shows as the final version. |
| **The safety classification (K1, K2 …) has its own field, Class** (`safetyClass`, schema v10), printed with the checklist and read from the Word header. | It is part of the printed original. It works like the C classes of commercial drones. It is free text, so other classes fit too. Where it is printed may change, so the user interface doesn't say. |
| **No new dependency:** the browser's `DecompressionStream` and a small XML reader. | Less to ship and update. |

**Consequences:**
- Not kept, but reported: pictures, step numbers, bullets below the first level, comments and other header text.
- The file is untrusted (ADR 0007). The reader builds the checklist from plain text only, escapes markup characters
  in it, limits the size of the file and of each part in it, and stores the logo as an upload would be.
- A logo in a Word file follows ADR 0008: it never replaces the user's logo without asking.
- Needs a browser with `DecompressionStream` (Chrome 103, Safari 16.4, Firefox 113 or later); in
  older ones only the Word import fails, with a message.
- Tests build their own Word files with invented content (`e2e/fake-docx.ts`), as real ones may not be committed.

---

# ADR 0011: Change marks

Date: 2026-12-29 · Status: Accepted. Amended 2027-01-01: always shown while editing.

**Context:** Who runs a new revision needs to see what is different; aviation manuals mark it with a bar in the margin.

**Decision:**
- Marks are worked out when shown (`changes.ts`, from `diff.ts`), by comparing a revision with the released one before
  it. Nothing is stored in the checklist, so files and the schema are the same as without.
- Rows are matched by id, which a draft keeps. A row is *moved* only if its order changed relative to the others.
- **A black bar just outside the box** (`CHANGE_BAR` in `geometry.ts`) works in black and white and with every row and box
  colour. Word can't draw outside a table, so there it is a thick left border on the row.
- What has no row to mark is listed in a last *Changes since v4* section. It is added to the printed copy as an
  ordinary Notes section, so all three outputs lay it out alike. The old values are shown on screen only.
- On screen, removed rows are struck through where they were. While a draft is edited the marks are always on.
- In Run and Print off by default, so a checklist in use looks as usual. Which revisions the user has been told about is kept in the
  browser, apart from the data, and is not exported.

**Consequences:** A printout with marks can be longer than one without. A marked Word file that is imported again
contains the list of changes as a section.
