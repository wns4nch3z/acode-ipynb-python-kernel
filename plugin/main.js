(() => {
  "use strict";
  const id = "com.wnsanchez.ipynb_python_kernel";
  const sessions = new Set();
  const version = "0.13.3";
  const edition = "Lite";
  const sessionLost = "Execution interrupted. This session's variables were cleared.";
  let registry;
  let inputDialogId = 0;

  function askInput(prompt, onReply) {
    const actionStack = acode.require("actionStack");
    const actionId = id + ".input." + ++inputDialogId;
    const dialog = document.createElement("dialog");
    const form = document.createElement("form");
    const label = document.createElement("label");
    const field = document.createElement("input");
    const send = document.createElement("button");
    const cancel = document.createElement("button");
    dialog.style.cssText = "width:min(90vw,24rem);box-sizing:border-box;padding:16px;border:1px solid var(--border-color,#888);border-radius:12px;background:var(--primary-color,Canvas);color:var(--primary-text-color,CanvasText)";
    form.style.cssText = "display:grid;gap:12px";
    label.style.cssText = "display:grid;gap:8px;overflow-wrap:anywhere";
    field.style.cssText = "width:100%;box-sizing:border-box;min-height:44px";
    send.style.minHeight = cancel.style.minHeight = "44px";
    label.append(document.createTextNode(prompt.slice(0, 2048) || "Python input"), field);
    field.autocomplete = "off";
    field.maxLength = 16384;
    send.textContent = "Send";
    cancel.textContent = "Cancel";
    cancel.type = "button";
    form.append(label, send, cancel);
    dialog.append(form);
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      actionStack.remove(actionId);
      field.value = "";
      dialog.remove();
    };
    function reply(value) {
      if (dismissed) return;
      dismiss();
      onReply(value);
    }
    form.onsubmit = (event) => { event.preventDefault(); reply(field.value); };
    cancel.onclick = () => reply(null);
    dialog.oncancel = (event) => { event.preventDefault(); reply(null); };
    document.body.append(dialog);
    try {
      actionStack.push({ id: actionId, action: () => reply(null) });
      dialog.showModal();
    } catch (error) {
      dismiss();
      throw error;
    }
    return dismiss;
  }

  let selectingFile = false;
  async function selectFile(isCurrent) {
    if (selectingFile) return { error: "A file picker is already open." };
    selectingFile = true;
    try {
      let selected;
      try {
        selected = await acode.require("fileBrowser")("file", "Import a file for Python");
      } catch {
        return { cancelled: true };
      }
      if (!isCurrent() || !selected) return { cancelled: true };
      const fs = await acode.require("fsOperation")(selected.url);
      if (!isCurrent()) return { cancelled: true };
      // Refuse a known oversized file before Android reads it into memory.
      let reportedSize;
      try {
        const stat = await fs.stat();
        reportedSize = stat?.size ?? stat?.length;
      } catch { /* Providers may omit stat. The received bytes are checked below. */ }
      if (reportedSize > 10 * 1024 * 1024) throw new Error("The file exceeds the 10 MiB limit.");
      if (!isCurrent()) return { cancelled: true };
      const bytes = await fs.readFile();
      if (!(bytes instanceof ArrayBuffer)) throw new Error("The provider did not return the file bytes.");
      if (bytes.byteLength > 10 * 1024 * 1024) throw new Error("The file exceeds the 10 MiB limit.");
      return { name: selected.name, bytes };
    } catch (error) {
      return { error: (error && error.message) || String(error) };
    } finally {
      selectingFile = false;
    }
  }

  async function saveFile(data, isCurrent) {
    if (selectingFile) return { error: "A file operation is already open." };
    selectingFile = true;
    let createdFile;
    let createdUrl;
    try {
      if (typeof data.name !== "string" || !data.name || data.name === "." || data.name === ".."
          || /[\\/\x00-\x1f\x7f]/.test(data.name)) {
        throw new Error("Use a file name without folders or control characters.");
      }
      if (!(data.bytes instanceof ArrayBuffer) || data.bytes.byteLength > 10 * 1024 * 1024) {
        throw new Error("The file is larger than 10 MiB or has no valid bytes.");
      }
      let selected;
      try {
        selected = await acode.require("fileBrowser")("folder", "Save " + data.name);
      } catch (error) {
        const message = typeof error === "string" ? error : error?.message;
        if (error && message !== "User cancelled") throw error;
        return { cancelled: true };
      }
      if (!isCurrent() || !selected) return { cancelled: true };
      if (selected.type !== "folder") throw new Error("Select a destination folder.");
      const fsOperation = acode.require("fsOperation");
      const folder = await fsOperation(selected.url);
      if (!isCurrent()) return { cancelled: true };
      const entries = await folder.lsDir();
      if (!isCurrent()) return { cancelled: true };
      if (entries.some((entry) => entry.name === data.name)) {
        return { error: data.name + " already exists. Use a different name when exporting.", exists: true };
      }
      // Check the provider immediately before creating. Acode has no exclusive-create API.
      const destination = selected.url.replace(/\/$/, "") + "/" + encodeURIComponent(data.name);
      let exists;
      try { exists = await fsOperation(destination).exists(); }
      catch { throw new Error("The destination could not be checked. Export was cancelled."); }
      if (exists !== false) return { error: data.name + " exists or could not be checked.", exists: true };
      if (!isCurrent()) return { cancelled: true };
      // Creation and writing are separate operations. Cleanup applies only to the created handle.
      const url = await folder.createFile(data.name, "");
      createdUrl = url;
      createdFile = await fsOperation(url);
      if (!isCurrent()) {
        await createdFile.delete();
        createdFile = undefined;
        createdUrl = undefined;
        return { cancelled: true };
      }
      await createdFile.writeFile(data.bytes);
      createdFile = undefined;
      createdUrl = undefined;
      window.toast?.("Saved: " + data.name, 4000);
      return { url };
    } catch (error) {
      let message = (error && error.message) || String(error);
      if (createdFile) {
        try { await createdFile.delete(); }
        catch { message += " An incomplete file may have been left at the destination."; }
      } else if (createdUrl) {
        message += " A file was created but could not be opened for writing: " + createdUrl;
      }
      if (!isCurrent()) window.toast?.(message, 5000);
      return { error: message };
    } finally {
      selectingFile = false;
    }
  }

  // Files next to the notebook. The worker asks; this is the only place that touches Acode's file system.
  async function readNotebookFolder(notebookUri, data, isCurrent) {
    try {
      const op = data.op;
      const rel = typeof data.path === "string" ? data.path : "";
      if (op !== "read" && op !== "list") throw new Error("Unknown request.");
      const segments = rel === "" ? [] : rel.split("/");
      if ((op === "read" && !segments.length) || segments.length > 16 || rel.length > 1024
          || segments.some((part) => !part || part === "." || part === ".." || /[\\\x00-\x1f\x7f]/.test(part))) {
        throw new Error("Use a path inside the notebook folder (no .. and no absolute paths).");
      }
      const unavailable = (detail) => ({
        unavailable: true,
        error: "The notebook folder is not available" + (detail ? " (" + detail + ")" : "")
          + ". Open the notebook from the project folder tree in Acode, or use import_file()",
      });
      if (typeof notebookUri !== "string" || !notebookUri) return unavailable("unknown notebook location");
      const Url = acode.require("Url");
      const fsOperation = acode.require("fsOperation");
      let folder, entries;
      try {
        folder = Url.dirname(notebookUri);
        if (!folder) return unavailable("no folder");
        entries = await (await fsOperation(folder)).lsDir();
      } catch (error) {
        return unavailable((error && error.message) || String(error));
      }
      if (!isCurrent()) return { cancelled: true };
      const folders = op === "read" ? segments.slice(0, -1) : segments;
      for (const name of folders) {
        const hit = entries.find((entry) => entry.name === name && entry.isDirectory);
        if (!hit) return { notFound: true };
        folder = hit.url;
        entries = await (await fsOperation(folder)).lsDir();
        if (!isCurrent()) return { cancelled: true };
      }
      if (op === "list") {
        return { names: entries.map((entry) => entry.name + (entry.isDirectory ? "/" : "")).sort().slice(0, 500) };
      }
      const leaf = segments[segments.length - 1];
      const file = entries.find((entry) => entry.name === leaf && entry.isFile);
      if (!file) {
        if (entries.some((entry) => entry.name === leaf && entry.isDirectory)) return { error: leaf + " is a folder, not a file." };
        return { notFound: true };
      }
      const fs = await fsOperation(file.url);
      let reportedSize;
      try {
        const stat = await fs.stat();
        reportedSize = stat?.size ?? stat?.length;
      } catch { /* Providers may omit stat. The received bytes are checked below. */ }
      if (reportedSize > 10 * 1024 * 1024) throw new Error(leaf + " exceeds the 10 MiB limit.");
      const bytes = await fs.readFile();
      if (!(bytes instanceof ArrayBuffer)) throw new Error("The provider did not return the file bytes.");
      if (bytes.byteLength > 10 * 1024 * 1024) throw new Error(leaf + " exceeds the 10 MiB limit.");
      if (!isCurrent()) return { cancelled: true };
      return { bytes, path: rel };
    } catch (error) {
      return { error: (error && error.message) || String(error) };
    }
  }

  // Downloads asked by Python. The worker cannot reach the network by itself; this is the only place that can, and only after the user allows the site.
  const MAX_DOWNLOAD = 10 * 1024 * 1024;
  function privateHost(host) {
    host = host.toLowerCase().replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
    const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
    if (v4) {
      const [a, b] = [Number(v4[1]), Number(v4[2])];
      return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    return host.includes(":"); // IPv6 literals are not accepted
  }
  async function netFetch(data, approvedHosts, state, isCurrent) {
    try {
      const text = typeof data.url === "string" ? data.url : "";
      let url;
      try { url = new URL(text); } catch { throw new Error("The address is not valid."); }
      if (text.length > 2048) throw new Error("The address is too long.");
      if (url.protocol !== "https:") throw new Error("Only https:// addresses can be downloaded.");
      if (url.username || url.password) throw new Error("Addresses with a user name or password are not allowed.");
      if (url.port && url.port !== "443") throw new Error("Only the standard https port is allowed.");
      if (!url.hostname || privateHost(url.hostname)) throw new Error("Addresses on this phone or your local network are not allowed.");
      // A site you allowed is not a blank cheque: long addresses (they can carry data out) and many
      // requests in one cell ask again, even for an allowed site.
      state.netCount = (state.netCount || 0) + 1;
      const tail = url.pathname.length + url.search.length;
      const longAddress = tail > 200;
      const manyRequests = state.netCount > 20;
      if (!approvedHosts.has(url.hostname) || longAddress || manyRequests) {
        // Soft breaks so a long address wraps inside the dialog instead of being cut off.
        const wrap = (text) => text.replace(/([/?&=#.-])/g, "$1\u200b");
        const full = url.href.length > 300 ? url.href.slice(0, 300) + "..." : url.href;
        const warn = (longAddress
          ? " WARNING: this address is " + tail + " characters long after the site name. Addresses can be used to send data out: check it."
          : "") + (manyRequests
          ? " WARNING: this cell has already made " + (state.netCount - 1) + " downloads."
          : "");
        let ok = false;
        try {
          ok = await acode.require("confirm")("Allow download?",
            "A notebook cell wants to download from " + url.hostname + ". Address: " + wrap(full) + " ."
            + warn + " Only this address is requested; nothing else is sent. Allow only sites you trust."
            + (approvedHosts.has(url.hostname) ? " This site was allowed before, but this request looks unusual."
              : " The permission lasts until the kernel restarts."));
        } catch { ok = false; }
        if (!isCurrent()) return { cancelled: true };
        if (!ok) return { denied: true };
        approvedHosts.add(url.hostname);
        if (manyRequests) state.netCount = 1; // you accepted: count again from here
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(url.href, { method: "GET", credentials: "omit", referrerPolicy: "no-referrer", redirect: "follow", signal: controller.signal });
        const length = Number(response.headers.get("content-length"));
        if (length > MAX_DOWNLOAD) throw new Error("The download exceeds the 10 MiB limit.");
        const reader = response.body.getReader();
        const parts = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_DOWNLOAD) { controller.abort(); throw new Error("The download exceeds the 10 MiB limit."); }
          parts.push(value);
        }
        if (!isCurrent()) return { cancelled: true };
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const part of parts) { bytes.set(part, at); at += part.byteLength; }
        const headers = {};
        for (const name of ["content-type", "content-disposition", "last-modified"]) {
          const value = response.headers.get(name);
          if (value) headers[name] = value;
        }
        // fetch already decoded gzip/br, so Content-Encoding is not passed on.
        return { status: response.status, reason: response.statusText || "", headers, url: response.url || url.href, bytes: bytes.buffer };
      } catch (error) {
        if (controller.signal.aborted && !/10 MiB/.test(String(error && error.message))) throw new Error("The download timed out after 30 seconds.");
        if (error instanceof TypeError) throw new Error("Could not download from " + url.hostname + " (no connection, or the site does not allow this app to read it).");
        throw error;
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      return { error: (error && error.message) || String(error) };
    }
  }

  function createKernel(workerUrl, notebook) {
    const approvedHosts = new Set();
    let worker, startup, pending;
    let closed = false;
    let count = 0;
    let executionId = 0;

    function stop(reason, interrupted = false) {
      worker?.terminate();
      worker = undefined;
      if (startup) {
        const state = startup;
        startup = undefined;
        clearTimeout(state.timer);
        state.reject(new Error(reason));
      }
      if (pending) {
        const state = pending;
        pending = undefined;
        state.dismiss?.();
        if (!closed) {
          state.onOutput(interrupted
            ? { output_type: "stream", name: "stderr", text: reason + "\n" }
            : { output_type: "error", ename: "KernelError", evalue: reason, traceback: [reason] });
        }
        state.resolve({ status: interrupted || closed ? "aborted" : "error", executionCount: count });
      }
      count = 0;
      approvedHosts.clear();
    }

    function start() {
      if (closed) return Promise.reject(new Error("The session is closed."));
      if (startup) return startup.promise;
      if (worker) return Promise.resolve();

      try {
        const instance = new Worker(workerUrl, { type: "module" });
        worker = instance;
        let resolve, reject;
        const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
        const timer = setTimeout(() => stop("Pyodide did not start within 60 seconds."), 60000);
        startup = { promise, resolve, reject, timer };

        instance.onmessage = ({ data }) => {
          if (worker !== instance || closed) return;
          if (data.type === "fatal") {
            stop(data.message);
          } else if (data.type === "ready" && startup) {
            clearTimeout(startup.timer);
            const state = startup;
            startup = undefined;
            state.resolve();
          } else if (pending && data.id === pending.id) {
            if (data.type === "output") {
              pending.onOutput(data.output);
            } else if (data.type === "import-file") {
              const state = pending;
              if (state.importing) return;
              state.importing = true;
              const isCurrent = () => worker === instance && pending === state && !closed;
              selectFile(isCurrent).then((result) => {
                if (!isCurrent()) return;
                state.importing = false;
                instance.postMessage({ type: "import-reply", id: state.id, request: data.request, ...result },
                  result.bytes ? [result.bytes] : []);
              });
            } else if (data.type === "export-file") {
              const state = pending;
              const isCurrent = () => worker === instance && pending === state && !closed;
              saveFile(data, isCurrent).then((result) => {
                if (!isCurrent()) return;
                instance.postMessage({ type: "export-reply", id: state.id, request: data.request, ...result });
              });
            } else if (data.type === "local-file") {
              const state = pending;
              const isCurrent = () => worker === instance && pending === state && !closed;
              readNotebookFolder(state.notebookUri, data, isCurrent).then((result) => {
                if (!isCurrent() || result.cancelled) return;
                instance.postMessage({ type: "local-reply", id: state.id, request: data.request, ...result },
                  result.bytes ? [result.bytes] : []);
              });
            } else if (data.type === "net-fetch") {
              const state = pending;
              const isCurrent = () => worker === instance && pending === state && !closed;
              netFetch(data, approvedHosts, state, isCurrent).then((result) => {
                if (!isCurrent() || result.cancelled) return;
                instance.postMessage({ type: "net-reply", id: state.id, request: data.request, ...result },
                  result.bytes ? [result.bytes] : []);
              });
            } else if (data.type === "input") {
              const state = pending;
              const reply = (value) => {
                if (worker !== instance || pending !== state) return;
                state.dismiss = undefined;
                instance.postMessage({ type: "input-reply", id: state.id, request: data.request, value });
              };
              try {
                state.dismiss = askInput(data.prompt, reply);
              } catch {
                reply(null);
              }
            } else if (data.type === "done") {
              const state = pending;
              pending = undefined;
              state.dismiss?.();
              state.resolve({ status: data.status, executionCount: count });
            }
          }
        };
        instance.onerror = (event) => {
          if (worker === instance) stop(event.message || "Could not load the Pyodide Worker.");
        };
        instance.onmessageerror = () => {
          if (worker === instance) stop("The Worker sent an unreadable message.");
        };
        return promise;
      } catch (error) {
        return Promise.reject(error);
      }
    }

    const kernel = {
      info: { text: "Kernel " + version + " " + edition + " · local Pyodide 314.0.1 · packages load on demand" },
      start,
      async execute(code, { onOutput, cell, notebookUri }) {
        await start();
        if (closed || !worker || pending) return { status: "aborted" };
        return new Promise((resolve) => {
          const id = ++executionId;
          count += 1;
          pending = { id, resolve, onOutput, notebookUri: typeof notebookUri === "string" && notebookUri ? notebookUri : (typeof notebook?.uri === "string" ? notebook.uri : "") };
          try {
            worker.postMessage({ id, code, count, cell: Number.isInteger(cell) && cell > 0 ? cell : 0 });
          } catch (error) {
            stop(String(error));
          }
        });
      },
      interrupt() {
        if (worker) stop(sessionLost, true);
      },
      async restart() {
        stop("Kernel restarted.", true);
        await start();
      },
      dispose() {
        closed = true;
        stop("The session was closed.", true);
        sessions.delete(kernel);
      },
    };
    sessions.add(kernel);
    return kernel;
  }

  acode.setPluginInit(id, (baseUrl) => {
    const base = new URL(baseUrl.endsWith("/") ? baseUrl : baseUrl + "/", location.href);
    const workerUrl = new URL("worker.mjs", base);
    registry = window.ipynbKernels;
    if (!registry?.__ipynb) {
      registry = {
        __ipynb: 1,
        list: [],
        register(entry) {
          this.unregister(entry.id);
          this.list.push(entry);
        },
        unregister(entryId) {
          this.list = this.list.filter((entry) => entry.id !== entryId);
        },
      };
      window.ipynbKernels = registry;
    }
    registry.register({
      id,
      label: "Python " + version + " " + edition + " (local Pyodide)",
      languages: ["python"],
      outputLimits: { textChars: 65536, items: 200, imageBytes: 524288, totalImageBytes: 1048576, imageSide: 2048 },
      create: (ctx) => createKernel(workerUrl, ctx),
      cleanOld() {
        return "Pyodide leaves no processes from earlier sessions to clean.";
      },
      killAll() {
        for (const kernel of sessions) kernel.interrupt();
        return "Python sessions stopped. The next run starts a new session.";
      },
    });
  });
  acode.setPluginUnmount(id, () => {
    registry?.unregister(id);
    for (const kernel of sessions) kernel.dispose();
  });
})();
