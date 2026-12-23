#!/usr/bin/env bash
# Downloads the official Pyodide 314.0.1 files the plugin needs and checks them against
# scripts/SHA256SUMS-pyodide.txt. A mismatch means the file differs from what we tested.
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="https://cdn.jsdelivr.net/pyodide/v314.0.1/full"
OUT="plugin/pyodide"
mkdir -p "$OUT"
while read -r hash name; do
  [ -z "${name:-}" ] && continue
  if [ ! -f "$OUT/$name" ]; then
    echo "downloading $name"
    curl -fsSL "$BASE/$name" -o "$OUT/$name"
  fi
done < scripts/SHA256SUMS-pyodide.txt
cd "$OUT"
sha256sum -c ../../scripts/SHA256SUMS-pyodide.txt
echo "All Pyodide files match the expected SHA-256 sums."
