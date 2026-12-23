# Changelog

## 0.13.3
- Safer downloads: a site you already allowed asks again when a request carries a long address (more than 200 characters after the site name, a possible data leak) and after 20 downloads in the same cell. The dialog says why.

## 0.13.2
- Fixed: a cell that only mentioned the words "matplotlib", "seaborn" or "pylab" in text, a comment or an address (for example `pd.read_csv("https://.../seaborn-data/tips.csv")`) failed with `No module named 'matplotlib'`. Now it runs normally. (This bug existed in earlier versions.)
- The "Allow download?" dialog is easier to read: the address wraps instead of being cut off.

## 0.13.1
- **Internet only with your permission.** Notebook code can no longer open connections by itself (`fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, nested workers are blocked after startup). Downloads go through the kernel and ask first: `pd.read_csv("https://...")`, `sns.load_dataset("tips")`, `urllib.request.urlopen(url)` and the new `download_file(url, name=None)` show the address and ask "Allow download?". The answer is remembered for that site until the kernel restarts.
- Download rules: https only, GET only, up to 10 MiB, 30 s, no addresses on this phone or local network, no user:password, standard port only. A long address (possible data leak) shows a warning in the dialog.
- This is best effort, not a sandbox guarantee: run only notebooks you trust.
- The "notebook folder is not available" message no longer ends in ".:".

## 0.13.0
- **Files next to the notebook.** `pd.read_csv("data.csv")`, `open("data.csv")`, `Path("data.csv").read_text()`, `Image.open("photo.png")`, `pd.read_excel(...)` (Full) and subfolders such as `"data/a.csv"` now read the file from the folder of the notebook, with no picker. It works with IPYNB Viewer 2.8.8 or newer (no viewer update needed).
- `list_files()` lists the notebook folder (`list_files("sub")` a subfolder; folders end with `/`). `bring_file("name")` copies a file into the session and returns its path.
- Rules: read-only, up to 10 MiB per file, only inside the notebook folder (no `..`, no absolute paths). A file you write in the session with the same name is yours and is not overwritten. The file is read again each time you open it, so edits show up.
- It needs the notebook opened from the project folder tree in Acode. From Downloads (or another app) there is no folder: you get a clear error that suggests `import_file()`.

## 0.12.5
- `import_file()` and `export_file(...)` now work **with or without** `await` (when this WebView can pause Python, as `input()` does). `await` keeps working. If the WebView cannot pause, forgetting `await` shows a clear hint instead of the confusing "coroutine was never awaited".
- Tracebacks no longer show a blank line between every line (regression from 0.12.4), and when one is too long the end (your line and the error) is kept instead of the beginning.
- A figure that is too large no longer breaks the next cells with "Could not display a figure...": it is always closed.
- The plugin page (readme, icon, author, license) is complete; the readme now has a getting-started guide, file examples, limits and troubleshooting.
- The restart message is in English ("Kernel restarted.").


## 0.12.4

- Presupuestos de texto, imágenes y entradas de salida coordinados con IPYNB Viewer 2.8.10.
- Texto y errores acotados, un aviso de truncamiento y una salida de error final reservados.
- Imágenes contabilizadas por tamaño decodificado, máximo de 512 KiB por imagen, 1 MiB por celda y 2048 píxeles por lado.
- Descubrimiento de paquetes mediante AST de Python.
- Comprobación previa del tamaño de importación y del destino de exportación.
- Interrupción, reinicio y cierre mantienen la terminación del Worker.
