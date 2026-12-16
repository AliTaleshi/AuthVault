#!/usr/bin/env bash
# macOS only. Converts the extension into a Safari Web Extension Xcode project.
# Requires Xcode (xcrun safari-web-extension-converter).
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(uname)" = Darwin ] || { echo "Safari builds need macOS + Xcode"; exit 1; }
xcrun safari-web-extension-converter extension \
  --project-location dist/safari --app-name AuthVault \
  --bundle-identifier io.github.alitaleshi.authvault --swift --no-open --force
echo "Open dist/safari/AuthVault/AuthVault.xcodeproj in Xcode, then Run."
