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

## Publishing to the Marketplace

The extension is **not published to the Marketplace** — that was skipped by
owner decision (the plan only requires packaging + metadata + publishing
instructions). Meanwhile, distribution is via GitHub: the repository is
public and the packaged `Traceback.vsix` is attached to the
[`v1.0.0-rc.1` release](https://github.com/ShervinBabaei2007/Traceback/releases/tag/v1.0.0-rc.1),
so anyone can download and install it directly.

If Marketplace publishing is ever wanted, note that Azure DevOps global
Personal Access Tokens were retired on December 1, 2026, so the classic
`vsce publish -p <PAT>` flow is no longer available. The supported options are:

1. Add Marketplace screenshots to `media/` — the real captures in
   `../docs/screenshots/` (sidebar analysis, Problems panel) can be cropped
   and reused — and set `"galleryBanner"` in `package.json` if desired.
2. Bump the `version` in `package.json` (semantic versioning) and update the
   root `CHANGELOG.md`. Note the Marketplace does not support semver
   pre-release tags: uploading version `1.0.0` publishes it as a stable
   release (or flag it pre-release at upload time, in which case a later
   stable upload needs a different version).
3. **Manual upload (simplest for a first publish)**: create a publisher with
   the ID `ShervinBabaei2007` (must match the `publisher` field in
   `package.json`; IDs cannot be changed once created) at
   [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage),
   then upload the packaged `Traceback.vsix` (`npx @vscode/vsce package`)
   from the publisher management page.
4. **Trusted Publishing (for CI, no stored secrets)**: create a Trusted
   Publishing policy for this repository and workflow on the same management
   page, then run `npx @vscode/vsce publish --oidc` from a GitHub Actions
   job with `permissions: id-token: write`. For a private repository, the
   policy must be exercised within 48 hours of creation to activate.

## Privacy

- Requests are made **only** when you explicitly analyze something (command,
  context menu, or sidebar button). The only background traffic is the
  connection indicator's `/health` ping to your configured backend URL.
- The webview renders all backend/AI content with `textContent` (never
  `innerHTML`) under a strict CSP, so a malicious log cannot inject markup.
- No data leaves your machine except to the backend URL you configure.

## License

MIT