#!/usr/bin/env bash
# Builds the installable plugin zip (plugin.json at the zip root) and its SHA-256 sums.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d plugin/pyodide ] || { echo "Run scripts/fetch-pyodide.sh first"; exit 1; }
VERSION=$(python3 -c "import json;print(json.load(open('plugin/plugin.json'))['version'])")
mkdir -p dist
rm -f dist/*.zip
(cd plugin && zip -qr "../dist/ipynb-python-kernel-lite-${VERSION}.zip" .)
cp "dist/ipynb-python-kernel-lite-${VERSION}.zip" dist/ipynb-python-kernel-lite.zip
(cd dist && sha256sum *.zip > SHA256SUMS-zips.txt && cat SHA256SUMS-zips.txt)
echo "Upload both zips and SHA256SUMS-zips.txt to the GitHub Release."
