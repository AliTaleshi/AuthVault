#!/usr/bin/env bash
# Packages the extension into dist/authvault-v<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./extension/manifest.json').version")
mkdir -p dist
rm -f "dist/authvault-v${VERSION}.zip"
(cd extension && zip -qr "../dist/authvault-v${VERSION}.zip" .)
echo "Built dist/authvault-v${VERSION}.zip"
