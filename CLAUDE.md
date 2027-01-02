# Working on uav-checklist

## Workflow
- Never commit directly to `main`. Every change goes on its own branch
  (`feat/...`, `fix/...`, `docs/...`) and is merged through a pull request.
- Each branch gets a Cloudflare preview build. The owner tests the preview URL
  before merging; merging to `main` deploys production.
- **Every pull request description links to its Cloudflare preview**, under a "Preview"
  heading. The address is the branch name with `/` replaced by `-`, followed by
  `-uav-checklist.henrik-wolkesson.workers.dev`, e.g. branch `feat/list-icons` →
  https://feat-list-icons-uav-checklist.henrik-wolkesson.workers.dev. After the first
  Cloudflare build, check the address against the Cloudflare bot's comment on the PR and
  correct the description if it differs (long branch names may be shortened).
- Before opening a PR, run `npm run check`, `npm test` and `npm run e2e` (builds, then runs a
  browser smoke test with the production Content-Security-Policy from `public/_headers`).
  In Claude cloud sessions set `CHROMIUM_PATH=/opt/pw-browsers/chromium` for `npm run e2e`.
  CI also runs `npm run test:print`, which renders the Symbol menu's symbols in the PDF and Word exports
  (needs poppler-utils and LibreOffice): run it too when you change symbols or export fonts.
- Dependabot (`.github/dependabot.yml`) opens weekly update PRs; review them like any other PR.
  Don't use `npm audit fix --force`: it can downgrade packages across major versions.
- Bump `version` in `package.json` for user-visible changes. Releases are made by
  creating a `vX.Y.Z` release on github.com or pushing a `vX.Y.Z` tag after merge; either way the
  release workflow builds the offline zip and attaches it. The tag must match `package.json`.
- Customers verify the release files (ADR 0006): never replace files in a complete release, and keep
  `npm run package:offline` reproducible. Actions are pinned to full commit SHAs with the version as a comment.

## Node version
- One Node major everywhere: `.node-version` (read by CI), the Cloudflare `NODE_VERSION`
  variable, the dev container image and `@types/node`'s major. Change them together.

## Private material: never commit
- Customer checklists, Word/PDF documents and company logos must never be
  committed or pushed. Keep them in `private/` (git-ignored) or outside the repo.
- `.gitignore` blocks `private/`, `*.docx` and `*.pdf`; do not weaken it. Image files are not
  blocked, so they need care instead:
- **Ask the owner before committing any image file** (PNG, JPG, GIF, WebP, SVG, …), naming each
  file and what it shows. Wait for a yes; don't commit images on your own initiative.
- Before every commit, check the staged diff for customer names, logos (`data:image`)
  and checklist content that came from a user's files.
- README screenshots live in `docs/screenshots/`. Take them from the bundled sample checklist only,
  never from a user's checklist or with a customer logo.

## User interface
- Follow `docs/brand.md` (icon, Q1 colours, light/dark themes, item colour convention, rejected options)
  and `docs/ui-guidelines.md` (WCAG 2.2 AA based): Lucide icons only, icon-only buttons via
  `IconButton.svelte` (accessible name + tooltip), destructive actions red and confirmed with
  `ConfirmDialog.svelte`, never `alert()`/`confirm()`/`prompt()`.

## Architecture (see docs/adr/)
- Static, client-only app (Svelte 5 + TypeScript + Vite). No backend, no server code, relative
  paths: the same build must run airgapped.
- **No network access, no exceptions** (ADR 0005; customers rely on it). The app loads only its own
  files from where it was opened: no fetch/XHR/WebSocket/beacons, no URLs to other hosts, no
  analytics, no update checks, no links that open the internet. The hosted CSP (`public/_headers`)
  allows only `'self'`; the single file's CSP allows no connections at all. Three gates enforce it
  and must stay green: `src/no-network.test.ts` (source and CSPs), `npm run check:network` (the
  built files) and the e2e tests, which block and report every request (`e2e/network-guard.mjs`).
  Don't add allowlist entries to get a gate green; ask the owner.
- Data model in `src/lib/model.ts`. Changing it means bumping `SCHEMA_VERSION`,
  adding a migration in `upgrade()` and a test that old files still load.
- Imported files are untrusted (ADR 0007): `src/lib/import.ts` validates them strictly and drops unknown
  fields, so a new model field needs a check there. Saved data loads through the lenient `migrate()`;
  never add import rules to it.
- Print layout in `src/lib/print/`; Word export (`docx.ts`) must follow the same
  geometry (`geometry.ts`) as the HTML print layout.
- The offline server (`scripts/serve.mjs`) must work on Windows; CI tests it there.
- The single HTML file (`npm run build:single`, `single-file.ts`, ADR 0004) must open from `file://`
  with nothing else: no requests, everything inline. `e2e/single.mjs` tests it (part of `npm run e2e`).
