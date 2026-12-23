import { loadPyodide } from "./pyodide/pyodide.mjs";

const setup = `
import base64
import builtins
import json
import os
import sys
import traceback
import ast
import re
import io
import linecache
import time
from struct import unpack_from
from pyodide.ffi import run_sync
from pyodide.code import eval_code_async

class _Done(str):
    """Text result that can also be awaited, so both x = import_file() and x = await import_file() work."""
    def __await__(self):
        if False:
            yield
        return self

def _unawaited_hint(message, category, filename, lineno, file=None, line=None):
    text = str(message)
    if "was never awaited" in text and any(n in text for n in ("exportar_archivo", "importar_archivo", "_export_async", "_import_async")):
        print("Hint: this WebView needs 'await': write  await import_file()  or  await export_file(...)", file=sys.stderr)
    else:
        _old_showwarning(message, category, filename, lineno, file, line)

import warnings
_old_showwarning = warnings.showwarning
warnings.showwarning = _unawaited_hint

def importar_archivo():
    """Pick a file and return its temporary path in this session."""
    if can_suspend:
        return _Done(run_sync(_import_async()))
    return _import_async()

def exportar_archivo(ruta, nombre=None):
    """Save a session file to a folder chosen in Acode."""
    if can_suspend:
        return _Done(run_sync(_export_async(ruta, nombre)))
    return _export_async(ruta, nombre)

async def _import_async():
    """Pick a file and return its temporary path in this session."""
    answer = json.loads(await request_file())
    if answer.get("cancelled"):
        raise EOFError("File selection cancelled.")
    if answer.get("error"):
        raise OSError(answer["error"])
    return answer["path"]

async def _export_async(ruta, nombre=None):
    ruta = os.fspath(ruta)
    if not isinstance(ruta, str):
        raise TypeError("The path must be text.")
    if not os.path.isfile(ruta):
        raise FileNotFoundError(ruta)
    if nombre is None:
        nombre = os.path.basename(ruta)
    if not isinstance(nombre, str):
        raise TypeError("The name must be text.")
    answer = json.loads(await request_export(ruta, nombre))
    if answer.get("cancelled"):
        raise EOFError("Export cancelled.")
    if answer.get("exists"):
        raise FileExistsError(answer["error"])
    if answer.get("error"):
        raise OSError(answer["error"])
    return answer["url"]

_WORK = os.getcwd()
_fetched = set()
_real_open = builtins.open

def _local_rel(file):
    """Relative path inside the working folder, or None if the path is not a plain relative path."""
    try:
        text = os.fspath(file)
    except TypeError:
        return None
    if not isinstance(text, str) or not text:
        return None
    path = os.path.abspath(text)
    if path != _WORK and not path.startswith(_WORK + "/"):
        return None
    rel = os.path.relpath(path, _WORK)
    return None if rel == "." else rel

def _apply_read(rel, answer, missing_ok):
    if answer.get("notFound"):
        if missing_ok:
            return
        raise FileNotFoundError(2, "No such file in the notebook folder", rel)
    if answer.get("unavailable"):
        raise FileNotFoundError(2, answer.get("error", "The notebook folder is not available."), rel)
    if answer.get("error"):
        raise OSError(answer["error"])
    _fetched.add(os.path.join(_WORK, rel))

async def _bring_async(rel):
    _apply_read(rel, json.loads(await request_local("read", rel)), False)
    return os.path.join(_WORK, rel)

def bring_file(name):
    """Copy a file from the notebook folder into this session and return its path."""
    rel = _local_rel(name)
    if rel is None:
        raise ValueError("Use a path inside the notebook folder (no .. and no absolute paths).")
    if can_suspend:
        _apply_read(rel, json.loads(run_sync(request_local("read", rel))), False)
        return _Done(os.path.join(_WORK, rel))
    return _bring_async(rel)

def _apply_list(answer):
    if answer.get("unavailable") or answer.get("error"):
        raise OSError(answer.get("error", "The notebook folder is not available."))
    if answer.get("notFound"):
        raise FileNotFoundError(2, "No such folder in the notebook folder")
    return list(answer.get("names", []))

async def _list_async(rel):
    return _apply_list(json.loads(await request_local("list", rel)))

def list_files(folder=""):
    """List the notebook folder (or a subfolder). Folders end with /."""
    if folder in ("", "."):
        rel = ""
    else:
        rel = _local_rel(folder)
        if rel is None:
            raise ValueError("Use a folder inside the notebook folder (no .. and no absolute paths).")
    if can_suspend:
        return _apply_list(json.loads(run_sync(request_local("list", rel))))
    return _list_async(rel)

def _local_open(file, mode="r", *args, **kwargs):
    if can_suspend and isinstance(mode, str):
        rel = _local_rel(file)
        if rel is not None:
            dest = os.path.join(_WORK, rel)
            if any(c in mode for c in "wax+"):
                _fetched.discard(dest)  # the cell now owns this file
            elif dest in _fetched or not os.path.exists(dest):
                _apply_read(rel, json.loads(run_sync(request_local("read", rel))), True)
    return _real_open(file, mode, *args, **kwargs)

builtins.open = _local_open
io.open = _local_open

import urllib.request, urllib.error, urllib.parse, email.message

class _NetResponse(io.BytesIO):
    def __init__(self, data, answer, url):
        super().__init__(data)
        self.status = self.code = answer["status"]
        self.reason = answer.get("reason", "")
        self.url = answer.get("url", url)
        self.headers = email.message.Message()
        for key, value in answer.get("headers", {}).items():
            self.headers[key] = value
    def geturl(self):
        return self.url
    def getcode(self):
        return self.status
    def info(self):
        return self.headers

def _net_data(answer, url):
    if answer.get("denied"):
        raise PermissionError("The download was not allowed: " + url)
    if answer.get("error"):
        raise OSError(answer["error"])
    path = answer["path"]
    with _real_open(path, "rb") as handle:
        data = handle.read()
    try:
        os.remove(path)
    except OSError:
        pass
    return data

def _net_get(url):
    if not can_suspend:
        raise OSError("This WebView cannot pause Python here: use  await download_file(url)  instead.")
    answer = json.loads(run_sync(request_net(url)))
    return _net_finish(answer, url)

def _net_finish(answer, url):
    data = _net_data(answer, url)
    if answer["status"] >= 400:
        headers = email.message.Message()
        raise urllib.error.HTTPError(url, answer["status"], answer.get("reason", ""), headers, io.BytesIO(data))
    return data, answer

def _gated_urlopen(url, data=None, timeout=None, *args, **kwargs):
    target = getattr(url, "full_url", url)
    method = url.get_method() if hasattr(url, "get_method") else ("POST" if data is not None else "GET")
    if method != "GET" or data is not None:
        raise OSError("Only GET downloads are supported.")
    content, answer = _net_get(str(target))
    return _NetResponse(content, answer, str(target))

def _gated_urlretrieve(url, filename=None, reporthook=None, data=None):
    content, answer = _net_get(str(url))
    if filename is None:
        filename = os.path.join("/tmp", os.path.basename(urllib.parse.urlparse(str(url)).path) or "download")
    with _real_open(filename, "wb") as handle:
        handle.write(content)
    headers = _NetResponse(b"", answer, str(url)).headers
    return filename, headers

def _download_name(url, answer, name):
    if name:
        return name
    base = os.path.basename(urllib.parse.unquote(urllib.parse.urlparse(url).path))
    return base or "download"

async def _download_async(url, name):
    answer = json.loads(await request_net(url))
    content, answer = _net_finish(answer, url)
    return _save_download(url, answer, content, name)

def _save_download(url, answer, content, name):
    rel = _local_rel(_download_name(url, answer, name))
    if rel is None:
        raise ValueError("Use a plain file name (no .. and no absolute paths).")
    dest = os.path.join(_WORK, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with _real_open(dest, "wb") as handle:
        handle.write(content)
    _fetched.discard(dest)
    return dest

def download_file(url, name=None):
    """Download a https:// file (asks permission once per site) into this session and return its path."""
    url = str(url)
    if can_suspend:
        content, answer = _net_get(url)
        return _Done(_save_download(url, answer, content, name))
    return _download_async(url, name)

urllib.request.urlopen = _gated_urlopen
urllib.request.urlretrieve = _gated_urlretrieve

def notebook_input(prompt="", /):
    if not can_suspend:
        raise RuntimeError("This WebView cannot pause Python for input().")
    answer = json.loads(run_sync(request_input(str(prompt))))
    if answer is None:
        raise EOFError("Input cancelled.")
    return answer

def display_png(data, alt="PNG image", /):
    """Muestra bytes PNG como una salida de celda."""
    if not isinstance(data, bytes):
        raise TypeError("display_png() expects bytes.")
    if len(data) > 512 * 1024:
        raise ValueError("The PNG is larger than 512 KiB.")
    if len(data) < 33 or data[:16].hex() != "89504e470d0a1a0a0000000d49484452":
        raise ValueError("The content does not have a valid PNG header.")
    width, height = unpack_from(">II", data, 16)
    if not (0 < width <= 2048 and 0 < height <= 2048):
        raise ValueError("The PNG must be between 1 and 2048 pixels per side.")
    emit_png(base64.b64encode(data).decode("ascii"), str(alt)[:2048])

os.environ["MPLBACKEND"] = "agg"

def _df_html(value):
    table = value.iloc[:20, :8]
    html = table.to_html(escape=True, render_links=False)
    if table.shape != value.shape:
        html += f"<p>Partial view: {table.shape[0]} of {value.shape[0]} rows, {table.shape[1]} of {value.shape[1]} columns.</p>"
    return html

def _png_ok(data):
    if len(data) > 512 * 1024 or len(data) < 33:
        return False
    width, height = unpack_from(">II", data, 16)
    return 0 < width <= 2048 and 0 < height <= 2048

def _figure_png(fig):
    for dpi in (100, 72, 50):
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=dpi, bbox_inches="tight")
        data = buf.getvalue()
        if _png_ok(data):
            return data
    raise ValueError("The figure is too large as a PNG (maximum 512 KiB and 2048 px per side).")

def _is_figure(obj):
    mod = sys.modules.get("matplotlib.figure")
    return mod is not None and isinstance(obj, mod.Figure)

def _close_figure(fig):
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is not None:
        plt.close(fig)

def _mime_bundle(obj):
    """Salida enriquecida de un objeto, como en Jupyter (text/plain siempre)."""
    data = {}
    pandas = sys.modules.get("pandas")
    if _is_figure(obj):
        data["image/png"] = base64.b64encode(_figure_png(obj)).decode("ascii")
        _close_figure(obj)
    elif pandas is not None and isinstance(obj, pandas.DataFrame):
        data["text/html"] = _df_html(obj)
    else:
        for mime, method in (("text/html", "_repr_html_"), ("text/markdown", "_repr_markdown_"),
                             ("text/latex", "_repr_latex_"), ("image/svg+xml", "_repr_svg_"),
                             ("image/png", "_repr_png_")):
            fn = getattr(obj, method, None)
            if fn is None or isinstance(obj, type):
                continue
            try:
                value = fn()
            except Exception:
                continue
            if isinstance(value, tuple):
                value = value[0]
            if isinstance(value, bytes):
                value = base64.b64encode(value).decode("ascii")
            if isinstance(value, str) and value:
                data[mime] = value
    data["text/plain"] = repr(obj)
    return data

def display(*objs, **kwargs):
    """Como display() de Jupyter: muestra HTML, Markdown, imágenes o el texto de cada objeto."""
    for obj in objs:
        emit_display(json.dumps(_mime_bundle(obj)))

class _Rich:
    def __init__(self, data=None, **kw):
        self.data = "" if data is None else str(data)
    def __repr__(self):
        return "<" + type(self).__name__ + ">"

class HTML(_Rich):
    def _repr_html_(self):
        return self.data

class Markdown(_Rich):
    def _repr_markdown_(self):
        return self.data

class Latex(_Rich):
    def _repr_latex_(self):
        return self.data

class SVG(_Rich):
    def _repr_svg_(self):
        return self.data

def clear_output(*args, **kwargs):
    pass

def _install_ipython_shim():
    import types
    pkg = types.ModuleType("IPython")
    disp = types.ModuleType("IPython.display")
    for name, obj in (("display", display), ("HTML", HTML), ("Markdown", Markdown),
                      ("Latex", Latex), ("SVG", SVG), ("clear_output", clear_output)):
        setattr(disp, name, obj)
    pkg.display = disp
    pkg.get_ipython = lambda: None
    pkg.version_info = (9, 0, 0, "")
    pkg.__version__ = "9.0.0"
    pkg.__path__ = []
    sys.modules["IPython"] = pkg
    sys.modules["IPython.display"] = disp

_install_ipython_shim()

class _nb_timer:
    def __enter__(self):
        self.wall = time.perf_counter()
        self.cpu = time.process_time()
        return self
    def __exit__(self, *exc):
        if exc[0] is None:
            _print_times(time.process_time() - self.cpu, time.perf_counter() - self.wall)
        return False

def _nb_time_eval(fn):
    """%time <expresion>: muestra los tiempos y devuelve el valor (Jupyter tambien lo muestra)."""
    timer = _nb_timer()
    timer.__enter__()
    value = fn()
    timer.__exit__(None, None, None)
    return value

def _fmt_time(seconds):
    if seconds >= 1:
        return f"{seconds:.2f} s"
    if seconds >= 1e-3:
        return f"{seconds * 1e3:.1f} ms"
    return f"{seconds * 1e6:.0f} µs"

def _print_times(cpu, wall):
    print(f"CPU times: total: {_fmt_time(cpu)}")
    print(f"Wall time: {_fmt_time(wall)}")

_mpl_ready = False

def _setup_matplotlib():
    """Hace que plt.show() y el final de la celda muestren las figuras, como el modo inline de Jupyter."""
    global _mpl_ready
    if _mpl_ready:
        return
    import matplotlib
    matplotlib.use("agg")
    import matplotlib.pyplot as plt
    def show(*args, **kwargs):
        _flush_figures()
    plt.show = show
    # Compatibilidad: matplotlib >= 3.6 renombro los estilos "seaborn-*" a "seaborn-v0_8-*"
    import matplotlib.style as _mstyle
    def _fix_style(name):
        if isinstance(name, str) and name.startswith("seaborn") and name not in _mstyle.available:
            alt = "seaborn-v0_8" + name[len("seaborn"):]
            if alt in _mstyle.available:
                return alt
        return name
    def _fix_styles(style):
        return [_fix_style(n) for n in style] if isinstance(style, (list, tuple)) else _fix_style(style)
    _orig_use = _mstyle.use
    _orig_context = _mstyle.context
    def use(style):
        return _orig_use(_fix_styles(style))
    def context(style, after_reset=False):
        return _orig_context(_fix_styles(style), after_reset)
    _mstyle.use = use
    _mstyle.context = context
    _mpl_ready = True

def _flush_figures():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    try:
        for num in plt.get_fignums():
            fig = plt.figure(num)
            if not fig.axes and not (fig.artists or fig.lines or fig.patches or fig.texts or fig.images or fig.legends):
                continue  # figura vacia (p. ej. una celda que fallo al crear los ejes): no se muestra
            data = _figure_png(fig)
            emit_png(base64.b64encode(data).decode("ascii"), "Figure " + str(num))
    finally:
        plt.close("all")  # tambien si una figura falla, para no arrastrarla a las celdas siguientes

_NOOP_MAGICS = {"matplotlib", "config", "load_ext", "reload_ext", "autoreload", "pylab", "autosave"}

def _preprocess(code):
    """Convierte las magics de línea más usadas de Jupyter/Colab. Solo se llama si el código no compila tal cual."""
    lines = code.split("\\n")
    timed = False
    for i, line in enumerate(lines):
        stripped = line.lstrip()
        indent = line[:len(line) - len(stripped)]
        if stripped.startswith("%%time") and not stripped.startswith("%%timeit") and not any(l.strip() for l in lines[:i]):
            lines[i] = ""
            timed = True
        elif stripped.startswith("%") and not stripped.startswith("%%"):
            name, _, rest = stripped[1:].partition(" ")
            if name in _NOOP_MAGICS:
                lines[i] = indent + "pass"
            elif name == "time" and rest.strip():
                try:
                    compile(rest.strip(), "<time>", "eval")
                    lines[i] = indent + "_nb_time_eval(lambda: (" + rest.strip() + "))"
                except SyntaxError:
                    lines[i] = indent + "with _nb_timer(): " + rest
            elif name in ("pip", "conda", "mamba"):
                raise RuntimeError("%" + name + " is not available: this kernel cannot install packages. The bundled ones (NumPy, Pandas, Matplotlib, ...) load automatically when you import them.")
            else:
                raise RuntimeError("The magic %" + name + " is not available in this kernel.")
        elif stripped.startswith("!"):
            raise RuntimeError("Shell commands (!) are not available in this kernel.")
        elif stripped.startswith("%%"):
            raise RuntimeError("The magic " + stripped.split()[0] + " is not available in this kernel (only %%time).")
    return "\\n".join(lines), timed

def _clean_traceback(exc):
    """Traceback que empieza en la celda del usuario, sin las líneas internas del kernel."""
    tb = exc.__traceback__
    while tb is not None and not tb.tb_frame.f_code.co_filename.startswith("<Ce "):
        tb = tb.tb_next
    text = "".join(traceback.format_exception(type(exc), exc, tb))
    # quita los frames internos de las funciones auxiliares del kernel (exportar_archivo, display, ...)
    text = re.sub(r'  File "<exec>", line \\d+, in [^\\n]*\\n(?:    [^\\n]*\\n)*', "", text)
    return text.splitlines(True)

def _discover_packages(code):
    source = code
    try:
        tree = ast.parse(source)
    except SyntaxError:
        try:
            source, _ = _preprocess(code)
            tree = ast.parse(source)
        except (SyntaxError, RuntimeError):
            return "[]"  # run_cell reports the original syntax or magic error.
    modules = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
            modules.add(node.module.split(".")[0])
        elif isinstance(node, ast.Call):
            fn = node.func
            # Literal dynamic imports can also be loaded in advance.
            if ((isinstance(fn, ast.Name) and fn.id == "__import__") or
                (isinstance(fn, ast.Attribute) and isinstance(fn.value, ast.Name) and
                 fn.value.id == "importlib" and fn.attr == "import_module")):
                if node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                    modules.add(node.args[0].value.split(".")[0])
            if isinstance(fn, ast.Attribute) and fn.attr in ("read_excel", "to_excel", "ExcelWriter"):
                modules.add("openpyxl")
    return json.dumps(sorted(modules))

_cell_no = 0

notebook_builtins = dict(vars(builtins), input=notebook_input, display_png=display_png,
                         importar_archivo=importar_archivo, exportar_archivo=exportar_archivo,
                         import_file=importar_archivo, export_file=exportar_archivo, bring_file=bring_file, list_files=list_files, download_file=download_file, display=display, HTML=HTML, Markdown=Markdown, Latex=Latex, SVG=SVG, _nb_timer=_nb_timer, _nb_time_eval=_nb_time_eval)
namespace = {"__name__": "__main__", "__builtins__": notebook_builtins}

async def run_cell(code):
    global _cell_no
    _cell_no += 1
    fname = "<Ce " + str(cell_pos or _cell_no) + ">"
    linecache.cache[fname] = (len(code), None, code.splitlines(True), fname)
    try:
        timed = False
        source = code
        needs_magic = False
        try:
            compile(code, fname, "exec", ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
        except SyntaxError:
            needs_magic = True
        if needs_magic:
            source, timed = _preprocess(code)
        if "matplotlib" in code or "pylab" in code or "seaborn" in code:
            try:
                _setup_matplotlib()
            except ImportError:
                pass  # the word only appears in text or a comment: matplotlib was not imported, nothing to set up
        start = time.perf_counter()
        cpu = time.process_time()
        value = await eval_code_async(source, globals=namespace, filename=fname)
        if timed:
            _print_times(time.process_time() - cpu, time.perf_counter() - start)
        if value is None:
            return json.dumps({"result": None, "data": None})
        return json.dumps({"result": repr(value), "data": _mime_bundle(value)})
    except BaseException as exc:
        return json.dumps({"error": {
            "output_type": "error",
            "ename": type(exc).__name__,
            "evalue": str(exc),
            "traceback": _clean_traceback(exc),
        }})
    finally:
        try:
            _flush_figures()
        except BaseException as exc:
            print("Could not display a figure:", exc, file=sys.stderr)

def run_promising(code):
    return run_sync(run_cell(code))
`;

let current;
let requestId = 0;

function requestInput(prompt) {
  return new Promise((resolve) => {
    const request = ++requestId;
    current.input = { request, resolve };
    postMessage({ type: "input", id: current.id, request, prompt });
  });
}
function requestFile() {
  if (!current || current.file || current.export) return Promise.reject(new Error("There is no active cell or a file operation is already pending."));
  return new Promise((resolve) => {
    const request = ++requestId;
    current.file = { request, resolve };
    postMessage({ type: "import-file", id: current.id, request });
  });
}
function requestLocal(op, rel) {
  if (!current || current.local) {
    return Promise.resolve(JSON.stringify({ error: "There is no active cell or a notebook-folder request is already pending." }));
  }
  return new Promise((resolve) => {
    const request = ++requestId;
    current.local = { request, resolve };
    postMessage({ type: "local-file", id: current.id, request, op, path: rel });
  });
}
function requestNet(url) {
  if (!current || current.net) {
    return Promise.resolve(JSON.stringify({ error: "There is no active cell or a download is already pending." }));
  }
  return new Promise((resolve) => {
    const request = ++requestId;
    current.net = { request, resolve };
    postMessage({ type: "net-fetch", id: current.id, request, url: String(url) });
  });
}
// Shared by the viewer and Python Worker. Counts UTF-16 text and decoded PNG bytes.
function createOutputBudget() {
  var limits = { textChars: 65536, items: 200, imageBytes: 524288, totalImageBytes: 1048576, imageSide: 2048 };
  var normalText = limits.textChars - 4096 - 128;
  var textUsed = 0, imagesUsed = 0, itemsUsed = 0;
  var lastStream = null, noticed = false, hadError = false;
  var textMimes = ['text/plain', 'text/html', 'text/markdown', 'text/latex', 'image/svg+xml'];

  function stringValue(value) {
    return Array.isArray(value) ? value.join('') : String(value == null ? '' : value);
  }
  function notice(result) {
    if (noticed) return;
    noticed = true;
    result.push({ output_type: 'stream', name: 'stderr', text: '[Output truncated: cell output limit reached]\n' });
    lastStream = null;
  }
  function imageBytes(value, mime) {
    var encodedLimit = Math.ceil(limits.imageBytes / 3) * 4;
    // A small whitespace allowance keeps malformed inputs from allocating unbounded copies.
    if (typeof value !== 'string' || value.length > encodedLimit + 8192) return 0;
    var compact = value.replace(/\s/g, '');
    if (!compact || compact.length % 4 || compact.length > encodedLimit || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) return 0;
    var padding = compact.endsWith('==') ? 2 : (compact.endsWith('=') ? 1 : 0);
    var size = compact.length / 4 * 3 - padding;
    if (size < 10 || size > limits.imageBytes) return 0;
    try {
      var bytes = atob(compact), width = 0, height = 0;
      function le16(offset) { return bytes.charCodeAt(offset) + bytes.charCodeAt(offset + 1) * 256; }
      function be16(offset) { return bytes.charCodeAt(offset) * 256 + bytes.charCodeAt(offset + 1); }
      function le24(offset) { return le16(offset) + bytes.charCodeAt(offset + 2) * 65536; }
      if (mime === 'image/png' && size >= 33 && bytes.slice(0, 16) === '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') {
        for (var i = 16; i < 20; i++) width = width * 256 + bytes.charCodeAt(i);
        for (var j = 20; j < 24; j++) height = height * 256 + bytes.charCodeAt(j);
      } else if (mime === 'image/gif' && /^GIF8[79]a$/.test(bytes.slice(0, 6))) {
        width = le16(6); height = le16(8);
      } else if (mime === 'image/webp' && size >= 30 && bytes.slice(0, 4) === 'RIFF' && bytes.slice(8, 12) === 'WEBP') {
        var format = bytes.slice(12, 16);
        if (format === 'VP8X') { width = 1 + le24(24); height = 1 + le24(27); }
        else if (format === 'VP8L' && bytes.charCodeAt(20) === 47) {
          width = 1 + bytes.charCodeAt(21) + (bytes.charCodeAt(22) & 63) * 256;
          height = 1 + (bytes.charCodeAt(22) >> 6) + bytes.charCodeAt(23) * 4 + (bytes.charCodeAt(24) & 15) * 1024;
        } else if (format === 'VP8 ' && bytes.slice(23, 26) === '\x9d\x01\x2a') {
          width = le16(26) & 16383; height = le16(28) & 16383;
        }
      } else if (mime === 'image/jpeg' && bytes.slice(0, 2) === '\xff\xd8') {
        var offset = 2;
        while (offset + 4 <= size) {
          if (bytes.charCodeAt(offset++) !== 255) break;
          while (bytes.charCodeAt(offset) === 255) offset++;
          var marker = bytes.charCodeAt(offset++);
          if (marker === 217 || marker === 218) break;
          if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
          var segment = be16(offset);
          if (segment < 2 || offset + segment > size) break;
          if ([192,193,194,195,197,198,199,201,202,203,205,206,207].indexOf(marker) >= 0 && segment >= 8) {
            height = be16(offset + 3); width = be16(offset + 5); break;
          }
          offset += segment;
        }
      }
      return width > 0 && height > 0 && width <= limits.imageSide && height <= limits.imageSide ? size : 0;
    } catch (error) { return 0; }
  }
  function accept(output) {
    var result = [];
    if (!output || typeof output !== 'object') return result;
    if (output.output_type === 'error') {
      if (hadError) { notice(result); return result; }
      hadError = true;
      var room = 4096;
      function errorText(value) {
        var text = stringValue(value), kept = text.slice(0, room);
        room -= kept.length;
        return kept;
      }
      // Traceback: keep the END (user frame and error line), which is what matters; cut the middle.
      function tracebackText(value) {
        var lines = Array.isArray(value) ? value : [value], text = '';
        for (var i = 0; i < lines.length; i++) {
          var part = stringValue(lines[i]);
          text += part + (part.slice(-1) === '\n' ? '' : '\n');
        }
        text = text.replace(/\n$/, '');
        if (text.length > room) {
          var tail = Math.max(0, room - 2);
          text = tail > 0 ? '\u2026\n' + text.slice(text.length - tail) : '';
        }
        room -= text.length;
        return text;
      }
      // Preserve a useful traceback while bounding the total across all fields.
      var ename = errorText(stringValue(output.ename).slice(0, 128));
      var evalue = errorText(stringValue(output.evalue).slice(0, 1024));
      var traceback = tracebackText(output.traceback);
      result.push({ output_type: 'error', ename: ename, evalue: evalue, traceback: traceback ? [traceback] : [] });
      lastStream = null;
      return result;
    }
    if (output.output_type === 'stream') {
      var name = output.name === 'stderr' ? 'stderr' : 'stdout';
      var text = stringValue(output.text);
      if (!text) return result;
      if (lastStream !== name && itemsUsed >= limits.items - 2) { notice(result); return result; }
      var keep = text.slice(0, Math.max(0, normalText - textUsed));
      if (keep) {
        if (lastStream !== name) itemsUsed++;
        textUsed += keep.length;
        result.push({ output_type: 'stream', name: name, text: keep });
        lastStream = name;
      }
      if (keep.length !== text.length) notice(result);
      return result;
    }
    if (output.output_type !== 'display_data' && output.output_type !== 'execute_result') return result;
    if (itemsUsed >= limits.items - 2) { notice(result); return result; }
    var data = {}, source = output.data || {}, cut = false;
    var imageMimes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
    for (var imageIndex = 0; imageIndex < imageMimes.length; imageIndex++) {
      var imageMime = imageMimes[imageIndex], image = source[imageMime];
      if (image === undefined) continue;
      var size = imageBytes(image, imageMime);
      if (size && imagesUsed + size <= limits.totalImageBytes) {
        data[imageMime] = image.replace(/\s/g, '');
        imagesUsed += size;
      } else cut = true;
    }
    for (var k = 0; k < textMimes.length; k++) {
      var mime = textMimes[k], value = source[mime];
      if (value === undefined) continue;
      if (typeof value !== 'string' && !Array.isArray(value)) { cut = true; continue; }
      var text = stringValue(value), room = Math.max(0, normalText - textUsed);
      if (text.length <= room) { data[mime] = text; textUsed += text.length; }
      else {
        cut = true;
        if (mime === 'text/plain' && room) { data[mime] = text.slice(0, room); textUsed += room; }
      }
    }
    if (source['application/json'] !== undefined) {
      try {
        var jsonText = JSON.stringify(source['application/json']);
        if (jsonText && jsonText.length <= normalText - textUsed) {
          data['application/json'] = JSON.parse(jsonText);
          textUsed += jsonText.length;
        } else cut = true;
      } catch (error) { cut = true; }
    }
    if (Object.keys(data).length) {
      var kept = { output_type: output.output_type, metadata: {}, data: data };
      if (output.output_type === 'execute_result') kept.execution_count = Number.isInteger(output.execution_count) ? output.execution_count : null;
      result.push(kept);
      itemsUsed++;
      lastStream = null;
    }
    if (cut) notice(result);
    return result;
  }
  return { accept: accept, limits: limits };
}

function output(value) {
  if (!current) return;
  for (const accepted of current.budget.accept(value)) {
    postMessage({ type: "output", id: current.id, output: accepted });
  }
}
function emitStream(name, text) {
  if (current && text) output({ output_type: "stream", name, text });
}

// Paquetes locales: se cargan solo cuando una celda los importa (carga bajo demanda).
// Cada entrada: archivo .whl, módulos que provoca su carga y dependencias (se cargan antes).
const wheel = (name, version, tag = "py3-none-any") => name + "-" + version + "-" + tag + ".whl";
const CP = "cp314-cp314-pyemscripten_2026_0_wasm32";
const PACKAGES = {
  numpy: { file: wheel("numpy", "2.4.3", CP), modules: ["numpy"], deps: [] },
  six: { file: wheel("six", "1.17.0", "py2.py3-none-any"), modules: ["six"], deps: [] },
  dateutil: { file: wheel("python_dateutil", "2.9.0.post0", "py2.py3-none-any"), modules: ["dateutil"], deps: ["six"] },
  pytz: { file: wheel("pytz", "2026.1.post1", "py2.py3-none-any"), modules: ["pytz"], deps: [] },
  pandas: { file: wheel("pandas", "3.0.2", CP), modules: ["pandas"], deps: ["numpy", "dateutil", "pytz"] },
  contourpy: { file: wheel("contourpy", "1.3.3", CP), modules: ["contourpy"], deps: ["numpy"] },
  cycler: { file: wheel("cycler", "0.12.1"), modules: ["cycler"], deps: [] },
  fonttools: { file: wheel("fonttools", "4.62.1"), modules: ["fontTools"], deps: [] },
  kiwisolver: { file: wheel("kiwisolver", "1.5.0", CP), modules: ["kiwisolver"], deps: [] },
  packaging: { file: wheel("packaging", "26.1"), modules: ["packaging"], deps: [] },
  pillow: { file: wheel("pillow", "12.2.0", CP), modules: ["PIL"], deps: [] },
  pyparsing: { file: wheel("pyparsing", "3.3.2"), modules: ["pyparsing"], deps: [] },
  matplotlib: { file: wheel("matplotlib", "3.10.8", CP), modules: ["matplotlib", "pylab", "mpl_toolkits"], deps: ["numpy", "contourpy", "cycler", "fonttools", "kiwisolver", "packaging", "pillow", "pyparsing", "dateutil"] },
  seaborn: { file: wheel("seaborn", "0.13.2"), modules: ["seaborn"], deps: ["numpy", "pandas", "matplotlib"] },
  // Solo en la edición Full (en Lite no existen estos archivos y se avisa al importarlos)
  et_xmlfile: { file: wheel("et_xmlfile", "2.0.0", "py3-none-any"), modules: ["et_xmlfile"], deps: [] },
  openpyxl: { file: wheel("openpyxl", "3.1.5", "py2.py3-none-any"), modules: ["openpyxl"], deps: ["et_xmlfile"] },
  scipy: { file: wheel("scipy", "1.17.1", CP), modules: ["scipy"], deps: ["numpy"] },
  patsy: { file: wheel("patsy", "1.0.2", "py2.py3-none-any"), modules: ["patsy"], deps: ["numpy"] },
  statsmodels: { file: wheel("statsmodels", "0.14.6", CP), modules: ["statsmodels"], deps: ["numpy", "scipy", "pandas", "patsy", "packaging"] },
  joblib: { file: wheel("joblib", "1.5.3"), modules: ["joblib"], deps: [] },
  threadpoolctl: { file: wheel("threadpoolctl", "3.6.0"), modules: ["threadpoolctl"], deps: [] },
  sklearn: { file: wheel("scikit_learn", "1.8.0", CP), modules: ["sklearn"], deps: ["numpy", "scipy", "joblib", "threadpoolctl"] },
};
const MODULE_TO_PACKAGE = {};
for (const [name, info] of Object.entries(PACKAGES)) for (const m of info.modules) MODULE_TO_PACKAGE[m] = name;
const loadedPackages = new Set();

function importedModules(runtime, code) {
  // Python's parser ignores comments and string contents and understands multiline imports.
  const discover = runtime.globals.get("_discover_packages");
  try { return JSON.parse(discover(code)); }
  finally { discover.destroy(); }
}

function packageOrder(modules) {
  const order = [];
  const seen = new Set(loadedPackages);
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const dep of PACKAGES[name].deps) visit(dep);
    order.push(name);
  };
  for (const m of modules) if (MODULE_TO_PACKAGE[m]) visit(MODULE_TO_PACKAGE[m]);
  return order;
}

// loadPackage no lanza al fallar: avisa por errorCallback. Se silencian sus mensajes para no ensuciar la salida de la celda.
async function loadLocalPackage(runtime, name) {
  let failed = false;
  try {
    await runtime.loadPackage(new URL("./pyodide/" + PACKAGES[name].file, import.meta.url).href, {
      messageCallback: () => {},
      errorCallback: () => { failed = true; },
    });
  } catch (error) {
    failed = true;
  }
  if (!failed) loadedPackages.add(name);
  return !failed;
}

// Devuelve null si todo cargó, o el mensaje de error si falta algún paquete.
async function ensurePackages(runtime, code) {
  for (const module of importedModules(runtime, code)) {
    if (!MODULE_TO_PACKAGE[module]) continue;
    for (const name of packageOrder([module])) {
      if (!(await loadLocalPackage(runtime, name))) {
        return "No module named '" + module + "': this edition of the kernel does not include it (or its file could not be loaded).";
      }
    }
  }
  return null;
}

// Python code must not reach the network by itself. The only way out is download_file()/urlopen(),
// which ask the Acode side (and the user). Best effort: it closes the usual doors (fetch, XHR, sockets,
// importScripts, nested workers) but a Worker cannot be made fully airtight.
function lockNetwork() {
  const base = new URL(".", self.location.href).href;
  const message = "Network access is blocked for notebook code. Use download_file(url) or pd.read_csv('https://...'): they ask your permission first.";
  const local = (input, allowData) => {
    try {
      const text = typeof input === "string" ? input : (input && input.url) || String(input);
      const url = new URL(text, self.location.href);
      return url.href.startsWith(base) || (allowData && (url.protocol === "data:" || url.protocol === "blob:"));
    } catch { return false; }
  };
  const realFetch = self.fetch.bind(self);
  self.fetch = (input, init) => local(input, true) ? realFetch(input, init) : Promise.reject(new TypeError(message));
  if (typeof self.XMLHttpRequest === "function") {
    const RealXHR = self.XMLHttpRequest;
    self.XMLHttpRequest = class extends RealXHR {
      open(method, url, ...rest) {
        if (!local(url, true)) throw new TypeError(message);
        return super.open(method, url, ...rest);
      }
    };
  }
  if (typeof self.importScripts === "function") {
    const realImport = self.importScripts.bind(self);
    self.importScripts = (...urls) => {
      if (!urls.every((url) => local(url, false))) throw new TypeError(message);
      return realImport(...urls);
    };
  }
  for (const name of ["WebSocket", "EventSource", "WebTransport", "Worker", "SharedWorker", "RTCPeerConnection"]) {
    if (typeof self[name] !== "undefined") {
      self[name] = function () { throw new TypeError(message); };
    }
  }
  if (self.navigator && typeof self.navigator.sendBeacon === "function") {
    try { self.navigator.sendBeacon = () => false; } catch { /* read-only: nothing to do */ }
  }
}

async function boot() {
  const runtime = await loadPyodide();
  const canSuspend = typeof WebAssembly.Suspending === "function"
    && typeof WebAssembly.promising === "function";
  runtime.globals.set("request_file", requestFile);
  runtime.globals.set("request_local", requestLocal);
  runtime.globals.set("request_net", requestNet);
  const workDir = runtime.FS.cwd();
  runtime.globals.set("request_export", (path, name) => {
    if (!current || current.file || current.export) {
      return Promise.resolve(JSON.stringify({ error: "There is no active cell or a file operation is already pending." }));
    }
    let bytes;
    try {
      if (!name || name === "." || name === ".." || /[\\/\x00-\x1f\x7f]/.test(name)) {
        throw new Error("Use a name without folders or control characters.");
      }
      const stat = runtime.FS.stat(path);
      if (!runtime.FS.isFile(stat.mode)) throw new Error("The path is not a regular file.");
      if (stat.size > 10 * 1024 * 1024) throw new Error("The file is larger than 10 MiB.");
      bytes = runtime.FS.readFile(path).slice().buffer;
    } catch (error) {
      return Promise.resolve(JSON.stringify({ error: (error && error.message) || String(error) }));
    }
    return new Promise((resolve) => {
      const request = ++requestId;
      current.export = { request, resolve };
      postMessage({ type: "export-file", id: current.id, request, name, bytes }, [bytes]);
    });
  });
  runtime.globals.set("can_suspend", canSuspend);
  runtime.globals.set("request_input", requestInput);
  runtime.globals.set("emit_png", (encoded, alt) => {
    output({ output_type: "display_data", metadata: {}, data: {
      "image/png": encoded, "text/plain": alt,
    } });
  });
  runtime.globals.set("emit_display", (encoded) => {
    output({ output_type: "display_data", metadata: {}, data: JSON.parse(encoded) });
  });
  runtime.runPython(setup);
  lockNetwork();
  const runCell = runtime.globals.get("run_cell");
  const runPromising = runtime.globals.get("run_promising");
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  for (const [name, method] of [["stdout", "setStdout"], ["stderr", "setStderr"]]) {
    runtime[method]({
      write(bytes) {
        emitStream(name, decoders[name].decode(bytes, { stream: true }));
        return bytes.length;
      },
    });
  }
  globalThis.onmessage = async ({ data }) => {
    const { id, code, count, cell } = data;
    if (data.type === "export-reply") {
      if (current?.id !== id || current.export?.request !== data.request) return;
      const { resolve } = current.export;
      current.export = undefined;
      resolve(JSON.stringify({ url: data.url, cancelled: data.cancelled, error: data.error, exists: data.exists }));
      return;
    }
    if (data.type === "net-reply") {
      if (current?.id !== id || current.net?.request !== data.request) return;
      const { resolve } = current.net;
      current.net = undefined;
      let result;
      try {
        if (data.denied) result = { denied: true };
        else if (data.error) result = { error: String(data.error) };
        else {
          if (!(data.bytes instanceof ArrayBuffer) || data.bytes.byteLength > 10 * 1024 * 1024)
            throw new Error("Invalid download or larger than 10 MiB.");
          const path = "/tmp/net-" + data.request;
          runtime.FS.writeFile(path, new Uint8Array(data.bytes));
          result = { path, status: Number(data.status) || 0, reason: String(data.reason || ""), url: String(data.url || ""), headers: data.headers || {} };
        }
      } catch (error) {
        result = { error: (error && error.message) || String(error) };
      }
      resolve(JSON.stringify(result));
      return;
    }
    if (data.type === "local-reply") {
      if (current?.id !== id || current.local?.request !== data.request) return;
      const { resolve } = current.local;
      current.local = undefined;
      let result;
      try {
        if (data.error) result = { error: String(data.error), unavailable: !!data.unavailable };
        else if (data.notFound) result = { notFound: true };
        else if (Array.isArray(data.names)) result = { names: data.names.slice(0, 500).map(String) };
        else {
          if (!(data.bytes instanceof ArrayBuffer) || data.bytes.byteLength > 10 * 1024 * 1024)
            throw new Error("Invalid file or larger than 10 MiB.");
          const parts = String(data.path || "").split("/");
          if (!parts.length || parts.some((p) => !p || p === "." || p === ".." || /[\\\x00-\x1f\x7f]/.test(p)))
            throw new Error("Invalid file path.");
          const dest = workDir + "/" + parts.join("/");
          if (parts.length > 1) runtime.FS.mkdirTree(workDir + "/" + parts.slice(0, -1).join("/"));
          runtime.FS.writeFile(dest, new Uint8Array(data.bytes));
          result = { ok: true };
        }
      } catch (error) {
        result = { error: (error && error.message) || String(error) };
      }
      resolve(JSON.stringify(result));
      return;
    }
    if (data.type === "import-reply") {
      if (current?.id !== id || current.file?.request !== data.request) return;
      const { resolve } = current.file;
      current.file = undefined;
      let result;
      try {
        if (data.cancelled) result = { cancelled: true };
        else if (data.error) result = { error: String(data.error) };
        else {
          if (!(data.bytes instanceof ArrayBuffer) || data.bytes.byteLength > 10 * 1024 * 1024)
            throw new Error("Invalid file or larger than 10 MiB.");
          const name = String(data.name || "file.csv").split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g, "_");
          if (!name || name === "." || name === "..") throw new Error("Invalid file name.");
          const directory = "/imports/" + data.request;
          runtime.FS.mkdirTree(directory);
          const path = directory + "/" + name;
          runtime.FS.writeFile(path, new Uint8Array(data.bytes));
          result = { path };
        }
      } catch (error) { result = { error: (error && error.message) || String(error) }; }
      resolve(JSON.stringify(result));
      return;
    }
    if (data.type === "input-reply") {
      if (current?.id === id && current.input?.request === data.request) {
        const { resolve } = current.input;
        current.input = undefined;
        resolve(JSON.stringify(data.value));
      }
      return;
    }
    if (current) return;
    current = { id, budget: createOutputBudget() };
    runtime.globals.set("cell_pos", cell || 0);
    let status = "ok";
    try {
      const pkgError = await ensurePackages(runtime, code);
      const result = pkgError
        ? { error: { output_type: "error", ename: "ModuleNotFoundError", evalue: pkgError, traceback: ["ModuleNotFoundError: " + pkgError + "\n"] } }
        : JSON.parse(canSuspend ? await runPromising.callPromising(code) : await runCell(code));
      for (const [name, decoder] of Object.entries(decoders)) emitStream(name, decoder.decode());
      if (result.error) {
        status = "error";
        output(result.error);
      } else if (result.result !== null) {
        const data = result.data || { "text/plain": result.result };
        output({
          output_type: "execute_result",
          execution_count: count,
          metadata: {},
          data,
        });
      }
    } catch (error) {
      status = "error";
      output({ output_type: "error", ename: "KernelError", evalue: String(error), traceback: [String(error)] });
    } finally {
      current.file?.resolve(JSON.stringify({ error: "The cell ended before the import finished." }));
      current.export?.resolve(JSON.stringify({ error: "The cell ended before the export finished." }));
      current.local?.resolve(JSON.stringify({ error: "The cell ended before the notebook-folder request finished." }));
      current.net?.resolve(JSON.stringify({ error: "The cell ended before the download finished." }));
      current = undefined;
      postMessage({ type: "done", id, status });
    }
  };
  postMessage({ type: "ready" });
}

boot().catch((error) => postMessage({ type: "fatal", message: String(error) }));
