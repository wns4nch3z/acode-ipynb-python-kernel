#!/usr/bin/env bash
# Downloads the Pyodide 314.0.1 files the plugin needs and checks them against the pinned SHA-256 sums.
#  - Most files come from the official Pyodide CDN.
#  - seaborn is NOT part of Pyodide, so it comes from PyPI (its URL is looked up through PyPI's JSON API).
#  - A pure-Python wheel the CDN does not have is tried on PyPI too.
# Every file is checked against scripts/SHA256SUMS-pyodide.txt (our hashes, not PyPI's). Any failure stops the script.
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="${PYODIDE_BASE:-https://cdn.jsdelivr.net/pyodide/v314.0.1/full}"
OUT="plugin/pyodide"
VERIFY="python3 -I scripts/verify-pyodide.py"
PYPI_ONLY="seaborn-0.13.2-py3-none-any.whl"
mkdir -p "$OUT"

pypi_url() {
  python3 -I - "$1" <<'PY'
import json, sys, urllib.request
filename = sys.argv[1]
project, version = filename[:-4].split("-")[:2]
project = project.replace("_", "-")
data = json.load(urllib.request.urlopen(f"https://pypi.org/pypi/{project}/{version}/json", timeout=30))
print(next(item["url"] for item in data["urls"] if item["filename"] == filename))
PY
}

get() { # get URL NAME -> downloads to a .part file and renames only when complete
  rm -f "$OUT/$2.part"
  curl -fsSL --retry 3 "$1" -o "$OUT/$2.part" && mv "$OUT/$2.part" "$OUT/$2"
}

for name in $($VERIFY --names); do
  # An empty or damaged file from an earlier run does not count as downloaded.
  if $VERIFY --file "$name"; then continue; fi
  rm -f "$OUT/$name"
  echo "downloading $name"
  ok=0
  if [[ " $PYPI_ONLY " == *" $name "* ]]; then
    get "$(pypi_url "$name")" "$name" && ok=1 || true
  else
    get "$BASE/$name" "$name" && ok=1 || true
    if [ $ok = 0 ] && [[ "$name" == *-none-any.whl ]]; then
      echo "  not on the CDN, trying PyPI: $name"
      get "$(pypi_url "$name")" "$name" && ok=1 || true
    fi
  fi
  if [ $ok = 0 ]; then echo "ERROR: could not download $name"; exit 1; fi
  if ! $VERIFY --file "$name"; then echo "ERROR: $name is empty or does not match the pinned SHA-256"; exit 1; fi
done
$VERIFY
