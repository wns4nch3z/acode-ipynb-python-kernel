# IPYNB Python Kernel Lite

Run Python cells in Jupyter notebooks **on your Android phone**, offline, inside the [Acode](https://github.com/Acode-Foundation/Acode) editor. It is a companion plugin for [IPYNB Viewer](https://github.com/wns4nch3z/acode-ipynb-viewer).

Python runs locally with [Pyodide](https://pyodide.org) (CPython compiled to WebAssembly). Included: NumPy, pandas, Matplotlib, seaborn and Pillow.

## Download (no GitHub account needed)

**[⬇ Download the latest plugin zip](https://github.com/wns4nch3z/acode-ipynb-python-kernel/releases/latest/download/ipynb-python-kernel-lite.zip)** (about 24 MB)

Older versions and checksums: [Releases](https://github.com/wns4nch3z/acode-ipynb-python-kernel/releases).

> The kernel may also be available in Acode's plugin store. The zip above is the official fallback and always has the newest version.

## Install, step by step

1. **Install IPYNB Viewer first.** Get it from Acode's plugin store (search "IPYNB Viewer"), or from its [Releases](https://github.com/wns4nch3z/acode-ipynb-viewer/releases).
2. **Download the kernel zip** with the button above and keep it somewhere you can find it (for example, Downloads).
3. **Install the zip in Acode.** Open the plugins screen and install from the local zip file. After that, restart Acode.
4. **Open a notebook** (`.ipynb`) from Acode's folder tree, not from Downloads, and tap **Edit**.
5. In the **Run** menu choose **Python … Lite (local Pyodide)** and accept the "Run code?" prompt.
6. Tap ▶ on a cell. The first run takes a few seconds while the runtime starts.

If something does not work, see **If something fails** in the [plugin readme](plugin/readme.md).

## What you can do

- Run pandas / NumPy / Matplotlib / seaborn code and see tables and plots right under the cell.
- Read files that sit next to your notebook: `pd.read_csv("sales.csv")`.
- Use the Android file picker with `import_file()` and `export_file(...)`.
- Download data from the internet **only with your permission**: `pd.read_csv("https://…")`, `sns.load_dataset("tips")` or `download_file(url)` show an "Allow download?" prompt with the full address.

## Learn with the starter notebooks

New to Python? The [`examples/`](examples/) folder has four short notebooks (Python basics, pandas, charts, files and internet) that run on this kernel.

## Safety, in plain words

- Your code runs inside a WebAssembly sandbox in Acode, not on the phone's system.
- Notebook code **cannot connect to the internet by itself** and cannot call Acode's APIs.
- It can read the files in the notebook's own folder, so **only run notebooks you trust**. The "Run code?" prompt appears once per notebook.
- This is best-effort protection, not a guarantee. See [SECURITY.md](SECURITY.md).

## Limits

10 MiB per imported, exported or notebook-folder file; 10 MiB and 30 s per download; no `pip`; large outputs are capped to keep the `.ipynb` small. Details in the [plugin readme](plugin/readme.md).

## Verify what you install

The Pyodide runtime files are the unmodified official release (Pyodide 314.0.1). `scripts/fetch-pyodide.sh` downloads them from the official CDN and checks them against `scripts/SHA256SUMS-pyodide.txt`; each Release also publishes `SHA256SUMS-zips.txt`. Licenses of everything bundled: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

An Acode store scan flags the Pyodide runtime files (they contain Emscripten's dynamic `import()` and `eval`). Our own code (`plugin/main.js`, `plugin/worker.mjs`) has no critical, high or medium findings. More in [docs/REVIEWER-NOTE.md](docs/REVIEWER-NOTE.md).

## Build the zip yourself

```bash
./scripts/fetch-pyodide.sh   # downloads Pyodide and checks the SHA-256 sums
./scripts/build-zip.sh       # creates dist/ipynb-python-kernel-lite.zip
```

## License

MIT for the plugin code. Pyodide and the Python packages keep their own licenses (MPL-2.0, BSD, and others): see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
