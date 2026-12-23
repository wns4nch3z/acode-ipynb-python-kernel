# IPYNB Python Kernel Lite

Run Python cells on your phone inside **IPYNB Viewer**, offline and with nothing else to install.
It uses Pyodide (Python compiled to WebAssembly), so your code runs sandboxed inside Acode.

## Getting started
1. Install **IPYNB Viewer** (2.8.8 or newer) and this kernel.
2. Open an `.ipynb` from Acode's folder tree (not from Downloads) and tap **Edit**.
3. In the **Run** menu pick the kernel **Python 0.13.3 Lite (local Pyodide)** and accept the "Run code?" prompt.
4. Tap ▶ on a cell. The first start takes a few seconds; the toast says "packages load on demand".

## What is included

| Package | Version |
|---|---|
| Pyodide (Python 3.14) | 314.0.1 |
| NumPy | 2.4.3 |
| Pandas | 3.0.2 |
| Matplotlib | 3.10.8 |
| Seaborn | 0.13.2 |
| Pillow | 12.2.0 |

Not included: OpenPyXL, SciPy, Statsmodels, Scikit-learn, Joblib (they are in the Full edition).
There is no `pip`: anything not listed raises `ModuleNotFoundError`.

## Quick example
```python
import pandas as pd, matplotlib.pyplot as plt
df = pd.DataFrame({"x": [1, 2, 3], "y": [2, 4, 9]})
df.plot(x="x", y="y")
plt.show()
df
```

## Internet: only with your permission
Notebook code **cannot open connections by itself**. To fetch data from the internet use these routes, which ask you first:
```python
df = pd.read_csv("https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv")
tips = sns.load_dataset("tips")
path = download_file("https://example.com/data.csv")   # saves it in the session and returns the path
```
- An "Allow download?" prompt shows the site and the full address. If you accept, that site is allowed until the kernel restarts. It still asks again if an address is very long (more than 200 characters) or after 20 downloads in the same cell.
- https only, GET only, up to 10 MiB and 30 s. Addresses on this phone or your local network, and user:password, are refused.
- Long addresses are flagged: an address can be used to send data out. Check it before accepting.
- Some sites do not let Acode read their content (CORS) and will fail even with a connection.
- `pip`, `micropip` and sockets are not available.
- **Security note:** this is best-effort protection, not a guarantee. Only run notebooks you trust.

## Files next to the notebook
If the `.ipynb` is in a folder open in Acode, the kernel reads files from **that folder and its subfolders** without a picker:
```python
df = pd.read_csv("sales.csv")           # next to the notebook
df2 = pd.read_csv("data/other.csv")     # subfolder
list_files()                            # ['sales.csv', 'data/', ...]
```
- Read-only, up to 10 MiB per file. Files are re-read every time you open them, so you see your edits.
- Only inside the notebook folder: `..` and absolute paths are rejected.
- A file you write in the session with the same name is yours and is never overwritten.
- Open the notebook from the project's folder tree. From Downloads or another app there is no accessible folder, and you get an error suggesting `import_file()`.
- `bring_file("x.csv")` copies the file into the session and returns its path (useful with `os.path.exists` or libraries that do not use `open`).
- Security: a notebook you run can read the files in its folder, but it cannot send them to the internet by itself. Accept "Run code?" only for notebooks you trust.

## Your files with the picker (CSV and others)
- `p = import_file()` opens Android's picker and returns a temporary path such as `/imports/1/sales.csv`. Use it like `pd.read_csv(p)`.
- `export_file("result.csv")` opens the folder picker and saves the session file. It returns the URI. `export_file("a.csv", "other-name.csv")` saves it under another name.
- Both work with or without `await`.
- Limit: 10 MiB per file. Cancelling the picker raises `EOFError`. An existing name raises `FileExistsError` and nothing is overwritten.
- Session files (`open("x.csv","w")`) are lost on restart or close; exported files stay on Android.

## Jupyter and Colab compatibility
- `plt.show()` shows the figure; open figures are also shown when the cell ends.
- `display(obj)`, `from IPython.display import display, HTML, Markdown, Latex, SVG`, `clear_output()` (no effect).
- `input()` opens a text box.
- Magics: `%matplotlib inline`, `%config`, `%load_ext`, `%autoreload` do nothing; `%time` and `%%time` print the time. `%pip`, `!command` and other magics give a clear error.
- Errors show the traceback from your cell (`<Ce N>`, same as the viewer's `Ce [N]` chip).

## Sessions: what is lost and when
- Each notebook has its own session and keeps variables between cells.
- **Restart**, **Interrupt** and closing the notebook end the session: variables and temporary files are lost. After an Interrupt, re-run from the cells that create your variables.
- `Clean old processes` keeps current sessions; `Stop all kernel processes` stops them all.

## Output limits
Cells are limited to protect the phone and the size of the `.ipynb`:
- Text: up to 65,536 characters and 200 entries per cell; a notice appears if exceeded.
- Images: up to 512 KiB and 2048 px per side each, and 1 MiB per cell. A very large figure is downscaled; if it still does not fit, the cell shows a clear error.
- DataFrames are shown as tables of up to 20 rows and 8 columns.

## If something fails
- **Slow or does not start:** wait a few seconds on the first cell; later runs are faster. Close other apps if the phone is low on memory.
- **`ModuleNotFoundError`:** that package is not in this edition.
- **Variables disappeared:** there was an Interrupt or Restart, or the session was closed.
- **The picker does not open or `export_file` fails:** open the notebook from the project folder and try again.
- **"This WebView cannot pause Python":** your WebView does not support `input()` or `import_file()` without `await`; write `await import_file()`.

## Recent changes
See `changelogs.md`. Latest (0.13.3): an already-allowed site asks again for very long addresses (over 200 characters) or after 20 downloads in the same cell. Before that (0.13.2): fixed cells that merely mentioned "seaborn" or "matplotlib" in text. (0.13.1): downloads with permission and direct network blocked. (0.13.0): reading files next to the notebook.
