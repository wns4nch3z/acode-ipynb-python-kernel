# Publishing a release

1. Edit the code, bump `version` in `plugin/plugin.json`, add a line to `plugin/changelogs.md`, and write `docs/RELEASE-NOTES-<version>.md`.
2. Commit and push to `main`. The **Check** workflow runs a syntax check.
3. Publish a Release on GitHub with a **new tag** `v<version>` (for example `v0.13.3`), or push the tag with git:
   `git tag v0.13.3 && git push origin v0.13.3`
4. The **Build and release** workflow runs: it downloads the official Pyodide files, verifies their SHA-256 sums, builds `ipynb-python-kernel-lite.zip` plus a versioned copy, and attaches them with `SHA256SUMS-zips.txt` to the Release.
5. Open the Release page and download the zip in a private browser window to test the public link:
   `https://github.com/wns4nch3z/acode-ipynb-python-kernel/releases/latest/download/ipynb-python-kernel-lite.zip`

If the workflow fails at "Download Pyodide", a file does not match the expected sum or the CDN path changed: do not publish until it is explained.
