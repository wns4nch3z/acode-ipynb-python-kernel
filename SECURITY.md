# Security

The kernel runs notebook code inside a Web Worker (Pyodide/WebAssembly). Notebook code cannot call Acode APIs, and direct network access is blocked after startup. Downloads go through the plugin and ask the user first.

This is best-effort protection, **not** a hard sandbox guarantee. A malicious notebook that you approve with "Run code?" can still read the files in its own folder and run CPU-heavy code. Only run notebooks you trust.

To report a vulnerability, open a private security advisory on this repository (Security tab → "Report a vulnerability") or open an issue without exploit details.
