#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/check.mjs
VERSION=$(node -p "require('./extension/manifest.json').version")
OUT="$PWD/dist"
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/package"
cp -R extension/{icons,content,lib,ui,manifest.json,managed_schema.json,background.js,popup.{js,html,css},scan.{js,html,css}} "$TMP/package/"
cp LICENSE "$TMP/package/"
pack() {
  # Stable timestamps and file order make the published hashes reproducible.
  export TZ=UTC
  find "$TMP/package" -type f -exec touch -t 200001010000 {} +
  (cd "$TMP/package" && find . -type f | LC_ALL=C sort | zip -Xq "$TMP/$1" -@)
  mv "$TMP/$1" "$OUT/$1"
}
pack "authvault-v$VERSION.zip"
node scripts/make-firefox-manifest.mjs "$TMP/package/manifest.json"
pack "authvault-firefox-v$VERSION.zip"
(cd "$OUT" && shasum -a 256 "authvault-v$VERSION.zip" "authvault-firefox-v$VERSION.zip" > SHA256SUMS && cat SHA256SUMS)
