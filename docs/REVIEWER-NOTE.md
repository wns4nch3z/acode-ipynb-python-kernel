# Note for the reviewer — IPYNB Python Kernel Lite 0.13.3

**What it is.** An optional companion for IPYNB Viewer. It runs Python cells locally on the phone using Pyodide (CPython compiled to WebAssembly) inside a Web Worker. The plugin itself downloads nothing and contacts no server.

**Why the automated scan says "block".** The scanner (plugin_scanner 0.5.0) reports its 2 Critical and 1 High findings only in the Pyodide runtime files:
- `pyodide/pyodide.mjs`, `pyodide/pyodide.asm.mjs`: `dynamic.remote_import` (`import()` of `data:text/javascript`) and `dynamic.decoded_exec` (`eval(UTF8ToString(ptr))`). These are Emscripten/Pyodide internals needed to start the WebAssembly runtime.
- The 16 Medium findings are "nested archive not scanned" (the `.whl` wheels and `python_stdlib.zip`) and the same Emscripten `eval`.
- Our own scripts (`main.js`, `worker.mjs`) have no Critical, High or Medium findings.

**How to verify.** All files in `pyodide/` are the unmodified official Pyodide 314.0.1 distribution (Python 3.14, ABI 2026_0). SHA-256 of each file is in `scripts/SHA256SUMS-pyodide.txt`; `scripts/fetch-pyodide.sh` downloads the official files and checks them. Third-party licenses are in `THIRD_PARTY_NOTICES.md`.

**What the plugin does.** Registers a kernel in `window.ipynbKernels` for the viewer. Python code runs only after the user approves "Run code?" for that notebook. Code runs in a Worker with no Acode APIs. The only file access is through the user's explicit pickers: `import_file()` (max 10 MiB) and `export_file()` (refuses to overwrite).

**Network.** Notebook code cannot open connections: after startup `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts` and nested workers are blocked in the Worker. Data can only be downloaded through `download_file()` / `urllib.request.urlopen()` / `pd.read_csv("https://...")`, which post a message to the plugin; the plugin shows the full address and asks the user ("Allow download?") before a GET request. https only, no local-network addresses, 10 MiB and 30 s limits. This is best effort: a Web Worker cannot be made fully airtight, and the readme says so.

**Files.** Reading files next to the notebook is read-only, limited to the notebook folder and its subfolders, with `..` and absolute paths rejected in the plugin (not only in the Worker).

**What it does not do.** No pip or package installs from the internet, no remote scripts, no access to other plugins or to Acode's core, no shell.

**Package list.** NumPy, pandas, Matplotlib, seaborn, Pillow and their dependencies (about 17.7 MB of wheels; plugin zip about 24 MB).
