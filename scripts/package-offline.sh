#!/usr/bin/env bash
# Builds what goes on airgapped machines:
# - release/uav-checklist-<version>.html: the whole app in one file, opened straight from disk
#   (no Node, Python or server needed);
# - release/uav-checklist-offline-<version>.zip: that file, plus the static app and two ways to
#   serve it locally (Node or Python), which also allows installing it as an app;
# - release/SHA256SUMS: checksums of both, for `sha256sum -c`.
# The same commit built with the same tools gives byte-identical files: the zip has sorted entries,
# fixed permissions and the commit's date (or SOURCE_DATE_EPOCH) as timestamps.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
NAME="uav-checklist-offline-$VERSION"
OUT="release/$NAME"
HTML="uav-checklist-$VERSION.html"
rm -rf "$OUT" "release/$NAME.zip" "release/$HTML" release/SHA256SUMS
npm run build
npm run build:single
npm run check:network   # gate: no network access in what is shipped (ADR 0005)
mkdir -p "$OUT"
cp dist-single/uav-checklist.html "$OUT/uav-checklist.html"
cp dist-single/uav-checklist.html "release/$HTML"
cp -r dist "$OUT/app"
cp scripts/serve.mjs "$OUT/"
cp samples/*.json "$OUT/" 2>/dev/null || true
cat > "$OUT/README.txt" <<TXT
UAV Checklist $VERSION - offline package

Easiest: open uav-checklist.html in Chrome, Edge or Firefox (double-click it).
It is the whole app in one file and needs nothing else installed.
Keep it in one place: browsers keep the saved checklists per file location
(Firefox in particular), so a moved or renamed copy may start empty.

Or serve the app locally, which also lets you install it as an app:

  Node.js:   node serve.mjs            then open http://127.0.0.1:8080/
  Python 3:  python3 -m http.server 8080 --bind 127.0.0.1 --directory app

No internet connection is used. Data stays in the browser on this machine;
use Export / Import in the app to move or back up checklists.

Check that the files are genuine
--------------------------------
Do this with the downloaded files, before you use them. A changed zip could also
have a changed README.txt, so read the instructions on the project page rather
than here if you can: github.com/wolkesson/uav-checklist, "Verify a download".

1. Checksum, also without a network. Get SHA256SUMS from the same release and
   keep it in the same folder as $NAME.zip.

   Windows PowerShell (True means the file matches):
     \$file = "$NAME.zip"
     \$line = Select-String -Path SHA256SUMS -SimpleMatch "  \$file"
     (Get-FileHash \$file -Algorithm SHA256).Hash -eq (\$line.Line -split " ")[0]
   macOS:
     shasum -a 256 --ignore-missing -c SHA256SUMS
   Linux:
     sha256sum --ignore-missing -c SHA256SUMS

2. Origin, on a computer with internet access before you transfer the file.
   Needs GitHub CLI (gh), logged in with "gh auth login". On one line:
     gh attestation verify $NAME.zip --repo wolkesson/uav-checklist --signer-workflow wolkesson/uav-checklist/.github/workflows/release.yml --source-ref refs/tags/v$VERSION

What this shows: the checksum finds damaged files, but gives no protection against
someone who can change the release, since they can change SHA256SUMS too. The
attestation shows which repository and workflow built the file, not that the
code is free from errors.
TXT
# Same bytes every time: see the top of this file.
EPOCH=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 315532800)}
find "$OUT" -type d -exec chmod 755 {} +
find "$OUT" -type f -exec chmod 644 {} +
node -e '
  const { readdirSync, utimesSync } = require("node:fs"), [dir, time] = process.argv.slice(1)
  for (const f of ["", ...readdirSync(dir, { recursive: true })]) utimesSync(`${dir}/${f}`, +time, +time)
' "$OUT" "$EPOCH"
cd release
find "$NAME" | LC_ALL=C sort | TZ=UTC zip -qX "$NAME.zip" -@
if command -v sha256sum >/dev/null; then sum=(sha256sum); else sum=(shasum -a 256); fi
"${sum[@]}" "$HTML" "$NAME.zip" > SHA256SUMS
echo "Created release/$NAME.zip, release/$HTML and release/SHA256SUMS"
