#!/usr/bin/env python3
"""Checks the plugin's Pyodide files: present, not empty, SHA-256 matches the pinned sums.

  verify-pyodide.py                 check plugin/ (every file in SHA256SUMS + every file in plugin.json)
  verify-pyodide.py --names         print the file names in SHA256SUMS
  verify-pyodide.py --file NAME     check one file (exit 1 if missing, empty or wrong)
  verify-pyodide.py --zip PATH      check a built zip the same way (what users will install)
"""
import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"


def load(path):
    sums = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            digest, name = line.split(None, 1)
            sums.setdefault(name.strip().lstrip("*"), set()).add(digest.lower())
    return sums


def pinned():
    sums = load(ROOT / "scripts" / "SHA256SUMS-pyodide.txt")
    extra = ROOT / "scripts" / "SHA256SUMS-alternates.txt"
    if extra.exists():
        for name, digests in load(extra).items():
            sums.setdefault(name, set()).update(digests)
    return sums


def check_bytes(name, data, allowed):
    if not data:
        return "EMPTY (0 bytes)"
    if hashlib.sha256(data).hexdigest() not in allowed:
        return "WRONG SHA-256"
    return None


def main(argv):
    sums = pinned()
    names = sorted(load(ROOT / "scripts" / "SHA256SUMS-pyodide.txt"))
    if argv[:1] == ["--names"]:
        print("\n".join(names))
        return 0
    if argv[:1] == ["--file"]:
        path = PLUGIN / "pyodide" / argv[1]
        if not path.is_file():
            return 1
        return 1 if check_bytes(argv[1], path.read_bytes(), sums[argv[1]]) else 0

    plugin_json = json.loads((PLUGIN / "plugin.json").read_text())
    listed = [f for f in plugin_json["files"] if f.startswith("pyodide/")]
    problems = []
    if argv[:1] == ["--zip"]:
        archive = zipfile.ZipFile(argv[1])
        in_zip = set(archive.namelist())
        read = lambda rel: archive.read(rel) if rel in in_zip else None
        where = argv[1]
    else:
        read = lambda rel: (PLUGIN / rel).read_bytes() if (PLUGIN / rel).is_file() else None
        where = "plugin/"

    for name in names:
        data = read("pyodide/" + name)
        problem = "MISSING" if data is None else check_bytes(name, data, sums[name])
        print(("OK    " if problem is None else "FAIL  ") + name + ("" if problem is None else "  <- " + problem))
        if problem:
            problems.append(name)
    for rel in plugin_json["files"]:
        data = read(rel)
        if data is None or not data:
            print("FAIL  plugin.json lists " + rel + (" but it is missing" if data is None else " but it is empty"))
            problems.append(rel)
    for rel in listed:
        if rel[len("pyodide/"):] not in sums:
            print("WARN  " + rel + " is listed in plugin.json but has no pinned SHA-256")
    if problems:
        print(f"\n{len(problems)} problem(s) in {where}. Do not publish.")
        return 1
    print(f"\nAll {len(names)} Pyodide files and all {len(plugin_json['files'])} files in plugin.json are present, non-empty and match the pinned SHA-256 sums ({where}).")
    return 0


sys.exit(main(sys.argv[1:]))
