# ADR 0002: Single HTML file for airgapped machines

Date: 2026-12-09 · Status: Accepted

## Context

ADR 0001 delivers the app to airgapped machines as a zip that needs Node.js or Python to serve it,
because browsers won't load separate module scripts from `file://`. Some target machines have
neither, and installing software on them is not allowed.

## Decision

A second build, `npm run build:single` (`vite build --mode single`, `vite-plugin-singlefile` plus
`single-file.ts`), writes the whole app as one file, `dist-single/uav-checklist.html`: scripts, styles,
fonts (Latin and Latin Extended only) and the icon are all inlined, and the PDF / Word export code is
bundled in instead of loaded on demand. The file opens straight from disk with a double-click.

- Each release attaches `uav-checklist-<version>.html`; the offline zip contains it too.
- No server means no HTTP headers, so the file carries its Content-Security-Policy as a meta tag:
  everything inline, `connect-src 'none'`. The hidden previews list therefore shows its offline message.
- No service worker and no app install (neither works from `file://`; the file is already local).
- `e2e/single.mjs` opens the file from `file://` and checks: no requests, no CSP violations, fonts,
  running, JSON / PDF / Word export, Back, and that saved checklists survive reopening the file.

## Consequences

- Saved checklists live in the browser's storage for `file://`. Chrome and Edge share it between all
  local files; Firefox may keep it per file location, so a moved or renamed copy can start empty.
  Export / Import of checklist files remains the way to back up and move data.
- The file is about 1.3 MB. The zip with `serve.mjs` stays for installing the app from a local server.
