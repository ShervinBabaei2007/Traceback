# Traceback — VS Code Extension

Beginner-friendly error analysis inside VS Code. Paste a Python traceback or
JavaScript error and get a plain-English explanation, progressive debugging
hints, a concept to learn, and a fix suggestion — powered by the
[Traceback](https://github.com/ShervinBabaei2007/Traceback) backend and a
local AI model.

> **Local-first by design.** The extension talks only to the backend URL you
> configure (default `http://127.0.0.1:8000`). There is no telemetry, no
> automatic uploads, and AI suggestions are never executed for you. Source
> code is only attached when you explicitly enable it.

## Features

- **Sidebar (Error Analysis view)** — paste an error, pick beginner/advanced
  mode, analyze, and read the structured explanation: what happened, where,
  why, how to fix (with an illustrative code example), the concept to learn,
  and how to prevent it.
- **Commands**
  - `Traceback: Analyze Error with Traceback` — analyzes the current selection
    (also in the editor context menu).
  - `Traceback: Analyze Error from Clipboard`
  - `Traceback: Paste and Analyze Log`
  - `Traceback: Analyze Problems Panel Errors` — collects diagnostics from
    other extensions/language servers and analyzes them.
  - `Traceback: Show Error History`
  - `Traceback: Check Backend and AI Connection`
  - `Traceback: Open Traceback Web App`
  - `Traceback: Clear Traceback Diagnostics`
  - `Traceback: Show Setup Guide`
  - `Traceback: Open Interactive Demo` — opens the browser demo, no local
    setup needed.
- **Guided first run** — on first activation VS Code opens the
  "Get started with Traceback" walkthrough (try the demo, start the backend,
  check the connection, run the first analysis). Re-open it anytime from the
  sidebar's "Quick-start guide" button.
- **Diagnostics integration** — after an analysis, affected workspace files
  get a Traceback diagnostic in the Problems panel with the summary and first
  fix step. Only files that resolve *inside your open workspace* are touched;
  paths from other machines are shown as text, never opened.
- **Safe file navigation** — stack frames are resolved against your workspace
  folders with strict containment checks (`..` escapes, control characters,
  and absolute paths outside the workspace are refused).
- **Progressive hints** — hints are revealed one at a time so you can think
  before seeing the answer.
- **Connection indicators** — status bar item plus backend/AI badges in the
  sidebar; onboarding card with setup steps when the backend is offline.
- **Beginner / advanced modes** — plain language for first-year students, or
  concise technical explanations.

## Requirements

- VS Code 1.85 or newer.
- The Traceback backend running locally (FastAPI). From the repo root:

  ```bash
  ./run-dev.sh            # Linux/macOS
  ```

  On Windows see the main repository README. The backend must answer at
  `http://127.0.0.1:8000/health` (or the URL you configure).

- Optional: a local AI server for richer explanations. The backend falls back
  to deterministic baseline explanations when no AI server is reachable, so
  the extension always works offline-ish (backend local, AI remote).

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `traceback.backendUrl` | `http://127.0.0.1:8000` | URL of your local Traceback backend. |
| `traceback.webAppUrl` | `http://localhost:5173` | URL opened by "Open Traceback Web App". |
| `traceback.explanationMode` | `beginner` | Default explanation mode. |
| `traceback.attachCurrentFileSource` | `false` | Attach the active file's source to analyses (sent to your local AI only). |
| `traceback.showStatusBar` | `true` | Show the connection indicator in the status bar. |

## Development

```bash
cd extension
npm install
npm run compile     # tsc
npm test            # node --test on compiled tests (paths, backend client, webview HTML)
npm run package     # produces Traceback.vsix
```

Install the produced VSIX locally:

```bash
code --install-extension Traceback.vsix
```

The icons in `media/` are generated deterministically by
`python3 scripts/generate_icon.py` (no image tooling required).

## Marketplace

Published as **[ShervinBabaei2007.traceback-debugger](https://marketplace.visualstudio.com/items?itemName=ShervinBabaei2007.traceback-debugger)**
(display name "Traceback Debugger"). Install from the Extensions view or:

```bash
code --install-extension ShervinBabaei2007.traceback-debugger
```

Naming note: the Marketplace enforces globally unique extension IDs *and*
display names. The bare ID `traceback` and the display name "Traceback" are
taken by `hyperdrive-eng.traceback`, so the manifest uses
`traceback-debugger` / "Traceback Debugger"; the repository, web app, and
sidebar brand remain "Traceback". The GitHub release stays a valid install
path too (attached `Traceback.vsix`, *Extensions → `...` → Install from
VSIX…*).

### Publishing updates

The first publication (v1.0.0, 2026-12-14 UTC) was uploaded manually through
[marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage)
— Azure DevOps global Personal Access Tokens were retired on December 1,
2026, so the classic `vsce publish -p <PAT>` flow no longer exists. For
future versions:

1. **Trusted Publishing (no stored secrets)**:
   `.github/workflows/publish.yml` in this repository is ready. Create a
   Trusted Publishing policy on the management page bound to repository
   `Traceback` and workflow `publish.yml`, bump `version` (and the root
   `CHANGELOG.md`), then run the workflow from the Actions tab — it tests
   and publishes with `vsce publish --oidc`. Trusted Publishing is currently
   GitHub Actions only.
2. **Tag-triggered publishing (automatic)**: after merging a version bump to
   `main`, push a matching tag — `git tag v1.1.0 && git push origin v1.1.0`
   — and the `publish.yml` workflow verifies the tag against the manifest
   version, runs the tests, and publishes with `vsce publish --oidc`. No
   stored secrets, no manual upload. (`workflow_dispatch` remains as a
   manual fallback from the Actions tab.)
3. **Manual upload**: bump `version`, run `npm run package`, and upload the
   new `Traceback.vsix` from the management page.

Real listing screenshots, if ever wanted: `../docs/screenshots/`
(`vscode-sidebar-analysis.png`, `vscode-problems-panel.png`) — they can be
added from the management page without re-uploading the VSIX.

Note: the Marketplace does not support semver pre-release tags — version
`1.0.0` published as stable. `"galleryBanner"` in `package.json` is an
optional cosmetic addition.

## Privacy

- Requests are made **only** when you explicitly analyze something (command,
  context menu, or sidebar button). The only background traffic is the
  connection indicator's `/health` ping to your configured backend URL.
- The webview renders all backend/AI content with `textContent` (never
  `innerHTML`) under a strict CSP, so a malicious log cannot inject markup.
- No data leaves your machine except to the backend URL you configure.

## License

MIT