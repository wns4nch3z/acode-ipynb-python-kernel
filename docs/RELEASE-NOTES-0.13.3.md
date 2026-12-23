# IPYNB Python Kernel Lite 0.13.3

Run Python cells locally in IPYNB Viewer (Pyodide 314.0.1, Python 3.14: NumPy, pandas, Matplotlib, seaborn, Pillow).

## Install
1. Install **IPYNB Viewer** first.
2. Download `ipynb-python-kernel-lite.zip` below (about 24 MB).
3. In Acode, install it from the local zip and restart Acode.
4. Open a notebook from the folder tree, tap **Edit**, choose **Run → Python … Lite**, accept "Run code?".

## What's new since 0.12.x
- **Files next to the notebook** (0.13.0): `pd.read_csv("sales.csv")` works without a picker. Read-only, up to 10 MiB, notebook folder only.
- **Internet only with your permission** (0.13.1): direct network access is blocked; `pd.read_csv("https://…")`, `sns.load_dataset(...)` and `download_file(url)` ask "Allow download?" first.
- **Fix** (0.13.2): a cell that only *mentioned* "seaborn"/"matplotlib" in text or a URL failed with `No module named 'matplotlib'`.
- **Safer downloads** (0.13.3): an allowed site asks again for very long addresses (over 200 characters) or after 20 downloads in one cell.
- `import_file()` / `export_file()` work with or without `await`; cleaner tracebacks; a figure that is too large no longer breaks later cells.

## Tested
On a real phone (Android 15, Acode free, IPYNB Viewer 2.9.1): reading local files, permission prompts (allow, deny, remember, forget on restart), long-address and many-download warnings, blocked `fetch`/`XMLHttpRequest`, offline error, import/export. Lab: 70 regression cases and 54 automated checks on the plugin's file and download handling.

## Safety
Only run notebooks you trust. Notebook code cannot reach the internet by itself, but it can read the files in its notebook folder. This is best-effort protection, not a hard guarantee. See SECURITY.md.

## Checksums
See `SHA256SUMS-zips.txt` attached to this release. Pyodide files: `scripts/SHA256SUMS-pyodide.txt` in the repository.
