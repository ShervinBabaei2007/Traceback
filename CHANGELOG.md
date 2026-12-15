# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] — guided learning + expanded reproducible benchmarks

### Added

- **Optional guided learning mode** across the web app, public demo, and
  VS Code extension. A "Guide me" toggle breaks the analysis into hints and
  questions, with a "Show solution" action that is never blocked. Off by
  default.
- **Learning progress events**: outcomes and hint reveals are recorded through
  a small allowlisted backend endpoint, with failures ignored so progress
  tracking never interrupts analysis.
- **165 new benchmark fixtures** alongside the preserved 21 executable cases,
  for 186 total: 45 MIT-licensed browser/Node captures, 74 CPython traceback
  cases, 20 reproduced scenarios, and 26 synthetic edge cases. Sources,
  commits, licenses, and per-case attribution are recorded in the manifest.
- **Reproducible benchmark outputs**: every run now writes a per-case CSV in
  addition to JSON and Markdown, and reports actual fingerprints for duplicate
  analysis.
- **Dev/holdout split** (151/35, deterministic) so benchmark results include
  an untuned holdout measurement.
- **Separate live-AI benchmark** (`benchmarks/run_ai_benchmarks.py`) over a
  frozen 40-case subset, with automated checks for schema validity, exception
  and top-file naming, six-question completeness, causal hedging, grounding
  proxies, latency, and offline fallback. Outputs its own CSV/JSON/Markdown so
  model results are never blended with deterministic pipeline numbers. The
  committed run returned 40/40 schema-valid responses, named 37/37 expected
  exceptions and 36/36 expected top files, and passed 38/40 automated checks;
  the two misses exceeded the 500-word beginner budget.

### Changed

- Benchmark reports now separate detection, parsing, categorization, frame
  extraction, duplicate recall, cross-group collisions, unsupported-format
  handling, latency, and offline behavior instead of a single pass number.
- Backend, frontend, and extension versions bumped to `1.2.0`.
- Live-AI evaluation clearly separates automated heuristic checks from a
  model-based rubric pass; no AI output is described as human-reviewed.

### Fixed

- Frame-file basenames in benchmark reports now handle Windows-style paths on
  any host OS.
- JavaScript stack parsing recognizes bare `Error` / `Exception` header lines.

### Known limitations

- Python `ExceptionGroup` traces are not parsed yet (10 honest false
  negatives in the committed run).
- Node `uncaughtException` ENOENT logs are not parsed (1 false negative).
- Four CPython traceback pairs collide by fingerprint because chain structure
  and caret position are not fingerprint inputs. They are reported as
  cross-group collisions rather than declared duplicates.
- 27 legacy browser stack formats are declared unsupported and handled as
  graceful misses.
- Live-AI results are one local model snapshot (Qwen4 35B-A3B, Q4_K_XL) on one
  machine and are not reproducible across hardware or sampling; the 38/40
  automated pass rate is a heuristic proxy, and the rubric scores are a
  same-model self-review, not human review. Two cases exceeded the 500-word
  beginner budget, and the rubric found invented stack details that the
  automated checks miss.

## [1.1.3] — demo video refresh

### Changed

- Demo video replaced with a new 92-second scripted capture of the hosted
  demo (steady, no handheld shake): landing tour, raw log, parsed structure,
  six-question analysis, guided exercise with three progressive hints,
  before/after fix, duplicate detection, and dark theme. The thumbnail was
  re-captured from the live site and the "45-second" duration text in both
  READMEs updated to "90-second".
- `docs/traceback-demo.mp4` is now 8.4 MB (was 12.8 MB).

## [1.1.2] — listing media rendering fixes

### Fixed

- Marketplace listing images now use absolute `raw.githubusercontent.com`
  URLs. The Marketplace rewrites relative image paths against the repository
  root, so `media/...` references 404'd on the listing (captures live under
  `extension/media/`).
- Demo video links point to the streamed copy on the demo site
  (<https://shervinbabaei2007.github.io/Traceback/traceback-demo.mp4>)
  instead of the GitHub blob page, which refuses to preview the MP4
  ("we can't show files that are this big").

### Changed

- Repository README: download link for the demo video points at the raw
  file instead of the GitHub blob page.

## [1.1.1] — listing refresh: screenshots and demo video

### Added

- The Marketplace listing (extension README, baked into the VSIX) now shows
  real screenshots of the extension running (sidebar analysis, Problems
  panel) and a clickable thumbnail linking to the 45-second demo video.
- Repository README: quick links to the demo video, the live demo, and the
  Marketplace listing at the top.

### Changed

- README VSIX install instructions now point at the latest GitHub release
  instead of a pinned v1.0.1 tag.
- Extension README "Publishing updates" section documents the live
  tag-triggered Trusted Publishing flow.

## [1.1.0] — guided first-run experience

### Added

- **Getting-started walkthrough**: on first activation VS Code now opens the
  "Get started with Traceback" walkthrough with concrete steps — try the
  interactive demo (no setup needed), start the local backend, check the
  connection, and run the first analysis. Re-openable anytime via the
  sidebar's "Quick-start guide" button or the Welcome tab.
- New command **Traceback: Open Interactive Demo**, which opens the browser
  demo at <https://shervinbabaei2007.github.io/Traceback/>.
- The sidebar setup card now offers "Try the demo (no setup)" and
  "Quick-start guide" buttons next to "Retry connection".

### Changed

- First-run onboarding replaces the one-shot notification with the
  walkthrough; the notification remains as a fallback for environments
  where the walkthrough cannot open.

## [1.0.1] — Marketplace readme sync

### Changed

- Extension README updated to reflect the Marketplace publication (published
  status, naming history, and future update paths). The VS Code Marketplace
  listing's Readme tab is baked into each uploaded VSIX, so the published
  v1.0.0 listing still showed the pre-publication text; this release embeds
  the current README. No functional changes to the extension.

## [1.0.0-rc.1] — release candidate

First public release candidate. Traceback is a local-first debugging assistant
and learning platform for beginner CS students: error logs are parsed,
categorized, and fingerprinted deterministically; a **local** OpenAI-compatible
inference server (PolyStrata + Qwen4) explains what happened in plain English,
framed as six educational questions with a beginner-friendly default mode.

### Added

- **Web app** (FastAPI + React/Vite): paste or upload logs, optional source
  attachment, six-question educational analyses, beginner/advanced modes,
  error history grouped by fingerprint, error database dashboard, and a
  learn section (glossary, error-category lessons, guided debugging exercises).
- **Official VS Code extension** (`extension/`): sidebar view, analyze-selection
  and analyze-paste-log commands, Problems-panel integration, context-menu
  actions, progressive hints, concept explanations, safe file/line navigation,
  error history, beginner/advanced modes, configurable backend URL, connection
  indicator, onboarding, offline handling, and an open-web-app command. All
  analysis is done by the backend over HTTP — the extension contains no
  analysis logic.
- **Public demo mode**: a backend-free build (`npm run build:demo`) with a
  landing page, interactive Python/JS examples, pre-generated analyses clearly
  labeled as demos, guided exercises, and fingerprint/duplicate demos. Demo
  data is generated by the real backend pipeline, never hand-written.
- **AI provider flexibility**: PolyStrata (OpenAI-compatible) remains the
  primary, actually-tested provider; Ollama, LM Studio, and llama.cpp are
  documented as expected-compatible via configurable endpoint/model, with a
  connection test that reports *why* a server is unreachable and whether the
  configured model is actually served.
- **One-command setup**: `scripts/setup.sh` (Linux/macOS) and
  `scripts/setup.ps1` (Windows), `run-dev.sh`/`run-dev.ps1`, optional Docker
  Compose stack, `.env.example`, backend health checks, and automatic database
  initialization. No model files are downloaded or bundled.
- **Benchmark suite** (`benchmarks/`): 21 deliberately broken Python and
  JavaScript programs whose *real* tracebacks are captured at runtime and
  measured against a manifest (parsing, categorization, duplicate
  fingerprinting, latency, live AI accuracy, offline fallback). Results are
  machine-specific snapshots and never fabricated.
- **Tests**: 58 backend tests (parsers, categorization, fingerprinting, AI
  validation, malicious inputs, prompt injection, offline behavior, API),
  35 frontend tests (vitest + React Testing Library), 41 extension tests
  (node:test with a vscode stub), plus lint (ruff) and CI (GitHub Actions:
  backend, frontend typecheck/build/demo, extension compile/package).
- **Community & docs**: README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY,
  CHANGELOG, LICENSE (MIT), architecture docs with Mermaid diagrams,
  troubleshooting guide, issue/PR templates, and an interview guide.

### Changed

- Marketplace identity: extension ID renamed from `traceback` to
  `traceback-debugger` and display name from "Traceback" to "Traceback
  Debugger" — both are taken (case-insensitively) by other publishers, and
  Marketplace extension names and display names are globally unique. The
  repository, web app, sidebar title, and brand remain "Traceback";
  command and settings IDs are unchanged.

### Fixed

- Extension: analyses started from commands (selection, clipboard, log file,
  Problems panel) now render their result in the sidebar instead of only
  showing a "Results are in the sidebar" notification (regression tests
  added).

### Security notes

- Local-first by design: the API binds to `127.0.0.1` and has no
  authentication; the only outbound HTTP call is to the user's own inference
  server. No telemetry, no cloud.
- AI output is schema-validated, rendered as text only, and never executed.
  Prompt-injection hardening and input caps are documented in SECURITY.md.

### Known limitations

- Fingerprinting is intentionally conservative (top frame + normalized
  message); a configurable strict mode is not implemented.
- No user accounts (single local user by design), no history export, no
  diffing between re-analyses of the same group.
- `scripts/setup.ps1` and `run-dev.ps1` have not been runtime-tested on
  Windows during development.
- Ollama / LM Studio / llama.cpp compatibility is expected, not verified —
  only PolyStrata has been live-tested.
- No animated demo GIF or Marketplace-promo screenshots yet; the README ships
  real captures of the web-app demo build and of the VS Code extension
  (sidebar analysis and Problems-panel diagnostics from an actual run).

## [0.1.0] — initial development

- Initial web app: log ingestion, Python/JS traceback parsing, categorization,
  fingerprinting, SQLite history, and AI analysis integration.