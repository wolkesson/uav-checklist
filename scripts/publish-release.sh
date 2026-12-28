#!/usr/bin/env bash
# Publishes the files of one release so that the app files, SHA256SUMS and the attestation always
# belong together (ADR 0006 in docs/adr/). Used by .github/workflows/release.yml:
#
#   publish-release.sh check           is the release for the tag already complete? Writes
#                                      complete=true|false to $GITHUB_OUTPUT. Changes nothing.
#   publish-release.sh publish BUNDLE  attaches the files in release/ and the attestation BUNDLE.
#
# Needs gh with GH_TOKEN, and GITHUB_REPOSITORY, GITHUB_REF_NAME (the tag) and GITHUB_SHA.
#
# - A complete release is never changed. If its files don't verify, the script stops with an error.
# - An incomplete release gets a whole new set. The app files are removed first and added last, so an
#   app file is never public next to checksums or an attestation for another build, wherever a run stops.
# - A new release is a draft until every file is in place.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${GITHUB_REF_NAME:?} REPO=${GITHUB_REPOSITORY:?} COMMIT=${GITHUB_SHA:?}
VERSION=${TAG#v}
HTML="uav-checklist-$VERSION.html"
ZIP="uav-checklist-offline-$VERSION.zip"
BUNDLE="uav-checklist-$VERSION.sigstore.json"
UPLOAD_ORDER=("$BUNDLE" SHA256SUMS "$HTML" "$ZIP")
REMOVE_ORDER=("$ZIP" "$HTML" SHA256SUMS "$BUNDLE")
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

fail() { echo "::error::$*"; exit 1; }

# Prints one field of the release. Status 1: there is no release. Any other problem stops the script,
# so that a network error is never taken for a missing release.
release() {
  local out
  if out=$(gh release view "$TAG" --repo "$REPO" --json "$1" --jq "$2" 2>"$TMP/err"); then
    printf '%s\n' "$out"
  elif grep -q 'release not found' "$TMP/err"; then
    return 1
  else
    cat "$TMP/err" >&2
    exit 2
  fi
}

# has NAME [STATE]: the release lists the file (an interrupted upload is listed, but not as "uploaded").
has() { grep -q "^$1 ${2:-}" <<<"$ASSETS"; }

# Loads EXISTS and ASSETS ("name state" per line).
load() {
  local status=0
  ASSETS=$(release assets '.assets[] | "\(.name) \(.state)"') || status=$?
  case $status in 0) EXISTS=true ;; 1) EXISTS=false ;; *) fail "Could not read the release $TAG; nothing was changed." ;; esac
}

is_complete() {
  local f
  for f in "${UPLOAD_ORDER[@]}"; do has "$f" uploaded || return 1; done
}

# The files in directory $1 belong together, and were built by this workflow from this tag and commit.
verify() {
  local f
  [ "$(awk '{print $2}' "$1/SHA256SUMS" | LC_ALL=C sort | xargs)" = "$HTML $ZIP" ] || return 1
  (cd "$1" && sha256sum --strict -c SHA256SUMS) || return 1
  for f in "$HTML" "$ZIP"; do
    gh attestation verify "$1/$f" --repo "$REPO" --bundle "$1/$BUNDLE" \
      --signer-workflow "$REPO/.github/workflows/release.yml" \
      --source-ref "refs/tags/$TAG" --source-digest "$COMMIT" || return 1
  done
}

verify_published() {
  local dir="$TMP/published" f
  rm -rf "$dir" && mkdir "$dir"
  for f in "${UPLOAD_ORDER[@]}"; do
    gh release download "$TAG" --repo "$REPO" --dir "$dir" --pattern "$f" || return 1
  done
  verify "$dir"
}

# A draft made by an interrupted run is published. A draft the owner wrote is left for the owner.
publish_own_draft() {
  local state
  state=$(release isDraft,author '"\(.isDraft) \(.author.login)"')
  case $state in
    'true github-actions[bot]' | 'true app/github-actions') gh release edit "$TAG" --repo "$REPO" --draft=false ;;
    true*) echo "::notice::The files are attached to the draft release $TAG. Publish the draft when it is ready." ;;
  esac
}

check() {
  load
  if ! is_complete; then
    echo "The release $TAG is missing or incomplete."
    echo "complete=false" >>"$GITHUB_OUTPUT"
    return
  fi
  verify_published || fail "The files of the release $TAG could not be verified; nothing was changed. If this was not a network problem, find out why before removing any file."
  if cmp -s "$TMP/published/SHA256SUMS" release/SHA256SUMS; then
    echo "::notice::The release $TAG is already complete, and this build gave identical files."
  else
    echo "::notice::The release $TAG is already complete. This build gave different files, which are not published."
  fi
  publish_own_draft
  echo "complete=true" >>"$GITHUB_OUTPUT"
}

publish() {
  local f immutable=false
  cp "$1" "release/$BUNDLE"
  verify release || fail "The built files could not be verified; nothing was published."
  load
  if [ "$EXISTS" = true ]; then immutable=$(release isImmutable .isImmutable); fi
  if [ "$EXISTS" = false ]; then
    gh release create "$TAG" --repo "$REPO" --draft --verify-tag --title "$TAG" --generate-notes
  elif is_complete; then
    fail "The release $TAG was completed by someone else during this run; nothing was changed."
  elif [ "$immutable" = true ]; then
    fail "The release $TAG is immutable, so files can't be added. Release a new version by pushing a tag."
  else
    for f in "${REMOVE_ORDER[@]}"; do
      if has "$f"; then gh release delete-asset "$TAG" "$f" --repo "$REPO" --yes; fi
    done
  fi
  for f in "${UPLOAD_ORDER[@]}"; do gh release upload "$TAG" "release/$f" --repo "$REPO"; done
  verify_published || fail "The files of the release $TAG could not be verified after the upload."
  publish_own_draft
}

case ${1:-} in
  check) check ;;
  publish) publish "${2:?path to the attestation bundle}" ;;
  *) echo "usage: $0 check | publish BUNDLE" >&2; exit 64 ;;
esac
