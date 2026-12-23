# Third-party components (IPYNB Python Kernel Lite 0.13.2)

The kernel's own code (main.js, worker.mjs) is MIT. It bundles these unmodified third-party files in `pyodide/`.
SHA-256 of every bundled file: see SHA256SUMS-pyodide.txt.

| Component | Version | License |
|---|---|---|
| Pyodide (runtime: pyodide.mjs, pyodide.asm.mjs, pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json) | 314.0.1 (Python 3.14.0, ABI 2026_0, Emscripten 5.0.3) | MPL-2.0 (CPython parts: PSF-2.0) |
| NumPy | 2.4.3 | BSD-3-Clause (plus 0BSD, MIT, Zlib, CC0-1.0 for bundled parts) |
| pandas | 3.0.2 | BSD-3-Clause |
| Matplotlib | 3.10.8 | Matplotlib license (PSF-based) |
| seaborn | 0.13.2 | BSD-3-Clause |
| Pillow | 12.2.0 | MIT-CMU |
| contourpy | 1.3.3 | BSD-3-Clause |
| cycler | 0.12.1 | BSD-3-Clause |
| fonttools | 4.62.1 | MIT |
| kiwisolver | 1.5.0 | BSD-3-Clause |
| packaging | 26.1 | Apache-2.0 OR BSD-2-Clause |
| pyparsing | 3.3.2 | MIT |
| python-dateutil | 2.9.0.post0 | Apache-2.0 / BSD-3-Clause (dual) |
| pytz | 2026.1.post1 | MIT |
| six | 1.17.0 | MIT |

Each wheel contains its own license text inside its `*.dist-info` folder.
The Pyodide files are the official distribution and have not been edited.
