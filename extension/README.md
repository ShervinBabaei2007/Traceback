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

## See it in action

[![Watch the 90-second demo](https://raw.githubusercontent.com/ShervinBabaei2007/Traceback/main/extension/media/demo-thumb.jpg)](https://shervinbabaei2007.github.io/Traceback/traceback-demo.mp4)

**[▶ Watch the 90-second demo video](https://shervinbabaei2007.github.io/Traceback/traceback-demo.mp4)** —
it plays directly in your browser. The video walks through the hosted web
demo (no install needed):
**<https://shervinbabaei2007.github.io/Traceback/>**

| Sidebar analysis | Problems panel integration |
| --- | --- |
| ![Traceback sidebar showing an AI analysis of a ZeroDivisionError](https://raw.githubusercontent.com/ShervinBabaei2007/Traceback/main/extension/media/vscode-sidebar-analysis.png) | ![Traceback diagnostic in the VS Code Problems panel](https://raw.githubusercontent.com/ShervinBabaei2007/Traceback/main/extension/media/vscode-problems-panel.png) |

*Real captures from actual runs — the extension analyzing a live
ZeroDivisionError against a local backend.*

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
- **Optional guided mode** — a "Guide me" toggle turns the analysis into
  progressive hints and questions (off by default). Hints are revealed one at
  a time, and "Show solution" is always available, so guided learning never
  blocks the answer.
- **Learning progress** — completed examples, glossary views, hint reveals,
  and analyses are counted through a small allowlisted backend endpoint.
  Tracking failures are ignored, so they never interrupt an analysis.
- **Connection indicators** — status bar item plus backend/AI badges in the
  sidebar; onboarding card with setup steps when the backend is offline.
- **Beginner / advanced modes** — plain language for first-year students, or
  concise technical explanations.

## Verified benchmark results

Traceback ships a reproducible benchmark suite
([`benchmarks/`](https://github.com/ShervinBabaei2007/Traceback/tree/main/benchmarks)).
Deterministic pipeline results and live local-model results are reported
separately and never blended.

| What was measured | Result |
| --- | --- |
| Detection across the 186-case suite | **174/186** (0 false positives, 12 documented false negatives) |
| Exception parsing / categorization | **135/137** / **131/134** |
| Duplicate groups fully detected | **6/6** |
| Live local-model explanations (frozen 40-case subset) | **40/40 schema-valid**; **37/37** expected exceptions and **36/36** expected top files named |
| Automated live-model checks | **38/40** (the two misses exceeded the 500-word beginner budget) |
| Live latency (one request per case) | median **15.8 s**, P95 **20.8 s** |
| AI server unreachable | clean deterministic baseline fallback |

The live run used a local Qwen4 35B-A3B model on one machine, so it is a
snapshot rather than a portable guarantee. A same-model rubric — **not human
review** — also found invented stack details that the automated checks miss.
Methodology, per-case CSV/JSON, and every reported failure:
[benchmark documentation](https://github.com/ShervinBabaei2007/Traceback/blob/main/benchmarks/README.md)
and
[results](https://github.com/ShervinBabaei2007/Traceback/tree/main/benchmarks/results).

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

The first publication was uploaded manually through
[marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage)
— Azure DevOps global Personal Access Tokens were retired on December 1,
2026, so the classic `vsce publish -p <PAT>` flow no longer exists.
Publishing now runs on **Trusted Publishing (OIDC)** with a policy bound to
this repository and workflow `publish.yml` (created once on the management
page). The release flow:

1. Bump `version` in `package.json` and add an entry to the root
   `CHANGELOG.md`; merge to `main`.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` — the workflow verifies the
   tag against the manifest version, runs the tests, publishes with
   `vsce publish --oidc`, and creates the matching GitHub release with the
   VSIX attached. No stored secrets, no manual upload.
3. Fallbacks: `workflow_dispatch` from the Actions tab publishes a chosen
   ref without a tag; or `npm run package` + manual VSIX upload from the
   management page.

vsce refuses to publish a version that already exists, which guards against
accidental duplicates.

Listing images are referenced with absolute `raw.githubusercontent.com`
URLs: the Marketplace rewrites *relative* image paths against the repository
**root**, which would miss the `extension/media/` folder where the captures
live. Absolute URLs render identically inside VS Code and on the listing.
The Marketplace does not embed video players, so the demo video is linked
above and streamed from the demo site.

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