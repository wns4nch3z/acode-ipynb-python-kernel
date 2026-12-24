#!/usr/bin/env bash
# Builds the installable plugin zip (plugin.json at the zip root) and its SHA-256 sums.
# Refuses to build if any Pyodide file is missing, empty or different from the pinned sums,
# and checks the finished zip once more.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d plugin/pyodide ] || { echo "Run scripts/fetch-pyodide.sh first"; exit 1; }
python3 -I scripts/verify-pyodide.py
VERSION=$(python3 -c "import json;print(json.load(open('plugin/plugin.json'))['version'])")
mkdir -p dist
rm -f dist/*.zip
(cd plugin && zip -qr "../dist/ipynb-python-kernel-lite-${VERSION}.zip" . -x 'pyodide/*.part')
cp "dist/ipynb-python-kernel-lite-${VERSION}.zip" dist/ipynb-python-kernel-lite.zip
unzip -tq "dist/ipynb-python-kernel-lite-${VERSION}.zip"
python3 -I scripts/verify-pyodide.py --zip "dist/ipynb-python-kernel-lite-${VERSION}.zip"
(cd dist && sha256sum *.zip > SHA256SUMS-zips.txt && cat SHA256SUMS-zips.txt)
echo "Upload both zips and SHA256SUMS-zips.txt to the GitHub Release."
