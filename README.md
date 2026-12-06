# UAV Checklist

Write and run checklists for UAV flights. Runs in the browser, works offline,
and can be deployed in an airgapped environment.

> The bundled sample checklist is an example only. Always follow your aircraft
> manufacturer's procedures and your local regulations.

## Features (v0.2)

- Create and edit checklists in the Run view: tap a row to edit it in place, Enter for the next row, undo; sections (flight phases), items, expected response, item types, revision number
- Run mode: tick items off, progress and open-critical count, reset; printable
- Import / export checklists as JSON files
- Print layout matching a Word checklist: header with logo (SVG kept sharp, or PNG / JPG / GIF), title and revision; footer with
  effectivity and page number; black / blue / green / red section boxes and notes without a box; striped rows; indented rows; check items (normal, critical in red) and notes without tick boxes (note, yellow caution, red warning, abort)
- Paper size A5 (default), A4 or Letter; one or two (default) columns
- Print, Save as PDF (through the browser's print dialog) and export to Word (.docx)
- Inline formatting in any text: `*italic*`, `**bold**`, `^superscript^`
- Saved automatically in the browser; installable as a PWA and works offline

## Development

### In the browser (GitHub Codespaces)

On GitHub: **Code → Codespaces → Create codespace on main**. Dependencies install automatically;
then run `npm run dev` in the terminal and the app opens in a preview tab.

### On your own machine

Needs Node.js 24 (see `.node-version`) and Git. Clone, open the folder in VS Code and accept the recommended extensions.
Press **F5** to start the dev server and open the app in Chrome with debugging, or use
**Terminal → Run Task** for `check`, `test` and `package offline zip`.

### Commands

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # type-check
npm test           # unit tests
npm run e2e        # build + browser smoke test with production security headers
npm run build      # static build in dist/
```

## Deploy to Cloudflare (Workers static assets)

`wrangler.jsonc` tells Cloudflare to serve the static build in `dist/`. The only server code is a
small Worker (`worker/index.ts`) that answers `/api/previews` for the hidden previews list (ADR 0005).
In the dashboard, Workers & Pages → Create → Import a repository → pick this repo:

- Build command: `npm run build` · Deploy command: `npx wrangler deploy` · Preview command: `npx wrangler preview`
- Environment variable: `NODE_VERSION=24`
- The Worker name must match `name` in `wrangler.jsonc` (`uav-checklist`)
- Optional: a secret `GITHUB_TOKEN` (read-only, this repo) if the previews list hits GitHub's rate limit

Every push to `main` deploys; other branches and pull requests get preview URLs.

## Airgapped / offline package

```bash
npm run package:offline   # creates release/uav-checklist-offline-<version>.zip
```

To release, either create a release on GitHub (Releases → *Draft a new release* → new tag such as
`v0.6.0` on `main` → *Publish*), or push a tag such as `v0.6.0`. GitHub Actions then builds the zip and
attaches it to the release. The tag must match `version` in `package.json`, otherwise the build stops.
On the target machine, unzip and run `node serve.mjs` (or `python3 -m http.server 8080 --directory app`),
then open http://127.0.0.1:8080/. See `README.txt` inside the zip.

## Project layout

```
src/lib/model.ts        data model, schema version, migrations
src/lib/storage.ts      persistence interface + localStorage implementation
src/lib/io.ts           import / export files
src/lib/store.svelte.ts app state
src/lib/components/     list, runner (also the editor), dialogs
src/lib/print/          print layout engine, print preview, Word export
samples/                example checklist files
scripts/                offline packaging + local server
docs/adr/               architecture decisions
docs/brand.md           brand: icon, colours, themes
```

## Licence

MIT. Bundled fonts: Inter and JetBrains Mono, SIL Open Font Licence 1.1.
