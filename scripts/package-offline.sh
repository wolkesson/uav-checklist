#!/usr/bin/env bash
# Builds what goes on airgapped machines:
# - release/uav-checklist-<version>.html: the whole app in one file, opened straight from disk
#   (no Node, Python or server needed);
# - release/uav-checklist-offline-<version>.zip: that file, plus the static app and two ways to
#   serve it locally (Node or Python), which also allows installing it as an app.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
NAME="uav-checklist-offline-$VERSION"
OUT="release/$NAME"
rm -rf "$OUT" "release/$NAME.zip" "release/uav-checklist-$VERSION.html"
npm run build
npm run build:single
npm run check:network   # gate: no network access in what is shipped (ADR 0005)
mkdir -p "$OUT"
cp dist-single/uav-checklist.html "$OUT/uav-checklist.html"
cp dist-single/uav-checklist.html "release/uav-checklist-$VERSION.html"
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
TXT
(cd release && zip -qr "$NAME.zip" "$NAME")
echo "Created release/$NAME.zip and release/uav-checklist-$VERSION.html"
