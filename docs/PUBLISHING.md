# Publishing a release

1. Edit the code, bump `version` in `plugin/plugin.json`, add a line to `plugin/changelogs.md`, and write `docs/RELEASE-NOTES-<version>.md`.
2. Commit and push to `main`. The **Check** workflow runs a syntax check.
3. Publish a Release on GitHub with a **new tag** `v<version>` (for example `v0.13.3`), or push the tag with git:
   `git tag v0.13.3 && git push origin v0.13.3`
4. The **Build and release** workflow runs: it downloads the official Pyodide files, verifies their SHA-256 sums, builds `ipynb-python-kernel-lite.zip` plus a versioned copy, and attaches them with `SHA256SUMS-zips.txt` to the Release.
5. Open the Release page and download the zip in a private browser window to test the public link:
   `https://github.com/wns4nch3z/acode-ipynb-python-kernel/releases/latest/download/ipynb-python-kernel-lite.zip`

If the workflow fails at "Download Pyodide", a file does not match the expected sum or the CDN path changed: do not publish until it is explained.


## If a published Release turns out to be wrong (re-publishing it)

Example: the first v0.13.3 Release was built without `six` and `seaborn`. The scripts are fixed now, but the Release that already exists still has the broken zip, so replace it:

1. Upload the fixed files (`scripts/`, `.github/workflows/`) to the repo.
2. On GitHub: **Releases -> v0.13.3 -> Delete** (the trash icon), then delete the tag: **Code -> Tags -> v0.13.3 -> Delete**. (A new Release on an existing tag will not re-run the workflow.)
3. Create the Release again with a new tag `v0.13.3` and press **Publish release**.
4. Open **Actions**. In the run summary you must see 19 lines starting with `OK` and the line "All 19 Pyodide files ... match". A red run means do not publish; read the failing step.
5. Download `ipynb-python-kernel-lite.zip` and run on your computer:
   ```bash
   unzip -l ipynb-python-kernel-lite.zip | grep -E "six|seaborn|matplotlib|dateutil|pytz"
   ```
   Every line must show a size above 0.
