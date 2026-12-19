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
| 8 | **Airgapped delivery: a zip** of the build plus a zero-dependency local server (`serve.mjs`, or Python's `http.server`), attached to each GitHub release. | Browsers won't run module scripts from `file://`; a tiny local server is the simplest fix. A desktop wrapper (Tauri) can be added later without changing the app. Superseded in part by ADR 0006 (single HTML file). |
| 9 | **Public repo, MIT licence.** | |

## Consequences

- Data is per browser/device. Users must export to back up or move lists. Sync is a later, opt-in feature.
- Any feature that needs the network (maps, weather, NOTAMs) must be optional and degrade gracefully offline.
- Changing the data model means bumping `SCHEMA_VERSION` and adding a migration plus a test.

---

# ADR 0002: Printing and export

Date: 2026-11-26 · Status: Accepted

| Decision | Why |
|----------|-----|
| **Print uses one HTML layout**, paginated in JavaScript into fixed-size pages, printed through the browser's print dialog. | What you see in the preview is exactly what prints. Works offline. |
| **PDF is generated directly** with `pdf-lib` (`src/lib/print/pdf.ts`, loaded on demand), using the same geometry, pagination engine and box styles, and the standard Helvetica fonts. *(Changed 2026-11-27: previously PDF went through the print dialog's "Save as PDF"; the owner wanted a one-click download.)* | One click, no print-dialog settings to get right. Text stays selectable; no fonts to embed. Characters outside the standard fonts' Latin set print as "?". Page breaks can differ slightly from the preview, as the PDF measures text with its own fonts. |
| **Pagination is our own** (`src/lib/print/layout.ts`): rows are measured, then boxes are flowed into columns and pages. Short (≤ 8 rows) and emergency boxes never split; titles never sit alone at a column bottom; bullet groups stay with their parent. | CSS multi-column cannot repeat headers/footers with page numbers or keep these rules reliably. |
| **Word export with the `docx` library**, loaded only when used. Rows are single cells with a right-aligned tab for the value, like the original Word template. | Produces an editable .docx that follows the same page size, columns and box styles. Word does its own pagination, so page breaks can differ slightly from the PDF. |
| **The logo is stored inside each checklist** as a PNG data URL (converted and downscaled on upload). | Shared checklist files print with the right logo. Customer logos and documents are never committed: `.gitignore` blocks `private/`, `*.docx`, `*.pdf` and image files. |

---

# ADR 0003: Hidden previews list contacts GitHub

Date: 2026-11-27 · Status: Superseded by ADR 0005, removed by ADR 0007

**Decision:** Tapping the version label (bottom right) 10 times opens a list of available
versions: production and the Cloudflare preview of every open pull request. The list is fetched
from `api.github.com` (public repo, no login) when the dialog opens; preview addresses are derived
from branch names. The Content-Security-Policy allows `connect-src https://api.github.com` for this.

**Why:** The owner wants to find and open previews from the app itself.

**Consequences:** This is the only request to the internet, an exception to ADR 0001's
"no external requests". It happens only on that explicit action; offline or airgapped the dialog
shows a message and the rest of the app is unaffected. GitHub allows 60 unauthenticated requests
per hour per network. Very long branch names may get a shortened preview address from Cloudflare.


---

# ADR 0004: Brand, colour scheme and themes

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

# ADR 0005: Previews list through a small Worker

Date: 2026-12-06 · Status: Superseded by ADR 0007 (the previews list and the Worker are removed)

**Context:** Some networks block github.com, so the previews list (ADR 0003) failed there, while
the app itself (on workers.dev) loaded fine. Cloudflare's own API can't be used from the browser:
it needs an account token, which a public page would expose.

**Decision:** The hosted app asks its own site for `api/previews`. A Cloudflare Worker
(`worker/index.ts`) answers only `/api/*` (`run_worker_first` in `wrangler.jsonc`); it asks
GitHub for the open pull requests and passes on number, title, branch and link. Every other path
is served as static files, as before. The answer is kept for 2 minutes per Worker instance. An
optional `GITHUB_TOKEN` secret (read-only) raises GitHub's rate limit. The CSP's `connect-src` is
now `'self'` only.

**Why:** Works wherever the app itself loads, and the app no longer contacts any other host.

**Consequences:** The first server code, a narrow exception to ADR 0001's "no backend": it holds
no data and the app works without it. The offline package and local servers have no Worker; the
list then shows a message, as offline. Plain `vite dev` / `vite preview` don't run the Worker
either (`npx wrangler dev` does, after a build).

---

# ADR 0006: Single HTML file for airgapped machines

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

# ADR 0007: No network access, enforced by tests

Date: 2026-12-19 · Status: Accepted · Supersedes ADR 0003 and ADR 0005

**Context:** A customer needs to be certain the app never tries to connect to the network. The
hidden previews list (ADR 0003, ADR 0005) was the only code that did, through a small Worker.

**Decision:**
- The previews list, its Worker (`worker/`) and the related code are removed. The version label is
  plain text. Hosting is static files only again (`wrangler.jsonc` without `main`).
- No exceptions: the app loads only its own files from where it was opened. The hosted CSP allows
  only `'self'` (`connect-src 'self'` is needed by the service worker, which caches the app's own
  files from the same server); the single file's CSP allows no connections (ADR 0006).
- The modulepreload polyfill is turned off (it was the only network call in the app bundle).
- Three gates, in CI and in the release build:
  1. `src/no-network.test.ts`: no network API and no URL to another host in the source; both CSPs
     contain only local sources; no server code.
  2. `scripts/check-no-network.mjs` (`npm run check:network`): no network API in the built files,
     libraries included, outside the service worker; no absolute URL where the browser would load it
     (HTML attributes, CSS `url()`, resource hints); the single file's CSP forbids connections.
  3. `e2e/network-guard.mjs`: the e2e tests block and record every request that leaves the app's own
     files, service worker included, with DNS for other hosts disabled, and fail on any.

**Consequences:** Previews are found through the pull request (its Preview link) instead of the
app. Any future feature that needs the network would need a new decision and the customer's consent.
Libraries keep URLs in error messages and XML namespaces (Word export); these are plain strings, never
loaded, so the build check looks for network APIs and loading contexts rather than every URL.
