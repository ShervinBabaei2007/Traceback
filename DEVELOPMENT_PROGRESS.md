# Development Progress

Last updated: 2026-12-13

## Release plan (v1.0.0-rc.1) — implementation plan

Phases tracked below; each phase is implemented, verified, and committed before the next starts.

- [x] **Phase 1 — VS Code extension** (`extension/`): TypeScript, sidebar webview, analyze-selection / analyze-log / analyze-problems commands, diagnostics integration, safe workspace file navigation, beginner/advanced modes, backend URL setting, connection indicators, onboarding, VSIX packaging. ✅ 20 unit tests pass (paths safety, backend client, webview HTML/CSP); `Traceback.vsix` builds via `npx vsce package`. Not published to Marketplace (requires authorization).
- [ ] **Phase 2 — Public demo** (frontend `/demo` route + static demo build): landing page, interactive Python/JS examples with pre-generated (clearly labeled) analyses, progressive hints, before/after code, fingerprinting demo, privacy explanation, GitHub Pages build.
- [ ] **Phase 3 — Installation & DX**: one-command setup scripts (bash + PowerShell), Docker Compose (optional), health checks, startup errors, troubleshooting docs.
- [ ] **Phase 4 — Provider compatibility**: configurable OpenAI-compatible endpoint/model, connection-test endpoint, timeouts, structured validation, offline behavior; documented as verified vs expected.
- [ ] **Phase 5 — Tests, benchmarks, CI**: backend/frontend/extension/demo tests, GitHub Actions, reproducible benchmark suite with real measured results.
- [ ] **Phase 6 — Open-source release docs**: README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG, LICENSE, ARCHITECTURE (Mermaid), TROUBLESHOOTING, issue/PR templates, v1.0.0-rc.1 tag (local only).
- [ ] **Phase 7 — Portfolio materials**: PORTFOLIO_CASE_STUDY.md, resume bullets, LinkedIn post, demo video script.

## Completed milestones

### M1 — Project scaffolding ✅
- Repository layout: `backend/` (FastAPI), `frontend/` (Vite + React + TS).
- `.gitignore`, `.env.example`, dependency manifests.

### M2 — Deterministic analysis engine (backend) ✅
- **Parsers** (`app/parsers.py`): Python traceback parser (file/line/function frames + exception type/message), JavaScript/TypeScript/Node.js frame parser (`at fn (file:line:col)` forms), language detection, severity heuristics, safe fallback for unstructured logs.
- **Categorizer** (`app/categorizer.py`): exception-type lookup first, then word-boundary message rules → 11 categories (database, network, configuration, dependency, authentication, type, validation, runtime, resource, syntax, other).
- **Fingerprinting** (`app/fingerprint.py`): deterministic SHA-256 fingerprint over language + exception type + normalized message (hex/UUID/line-number/path normalization) + top-frame signature. Verified: same error at different lines groups together; different errors do not.
- **Storage** (`app/models.py`, `app/database.py`): SQLite via SQLAlchemy — `ErrorEvent` (full parsed state + raw log) and `AnalysisJob` (async AI job tracking).

### M3 — REST API ✅
- Ingestion: `POST /api/events` (paste), `POST /api/events/upload` (file, size-capped, text-decode only).
- History: `GET /api/events` (search + category/severity/status/fingerprint filters + pagination), `GET/PATCH/DELETE /api/events/{id}`.
- Groups: `GET /api/groups`, `GET /api/groups/{fp}`.
- AI: `POST /api/groups/{fp}/analyze` (async BackgroundTask), `GET /api/analysis/jobs/{id}` (poll), `GET /api/ai/health`.
- Stats: `GET /api/stats` (totals, open/resolved/ignored, unique groups, category/severity/language breakdowns, 14-day timeline, top groups).
- Input validation via Pydantic (length caps, status pattern), 404/413/422 error handling.

### M4 — Local AI integration ✅
- `app/ai.py`: OpenAI-compatible client for PolyStrata (`/v1/chat/completions`), hard timeout (60 s default), structured-system prompt requesting strict JSON, temperature 0.2.
- Response handling: markdown-fence stripping, balanced-JSON extraction, **truncated-JSON repair**, Pydantic schema validation (`AIAnalysis`), and deterministic **baseline fallback** on any failure (server down, timeout, invalid JSON/schema).
- **Verified live** against the local PolyStrata endpoint (`http://localhost:8080/v1`, model `qwen4-35b-a3b-ud-q4_k_xl`): real analysis returned with root causes, evidence, and recommendations (`source: "ai"`).
- Safety: AI output is stored and displayed as text only; nothing is executed.

### M5 — Frontend ✅
- Vite + React 18 + TypeScript (strict), Tailwind CSS + shadcn-style UI primitives (button, card, badge, input, textarea, select, skeleton, separator), Lucide icons.
- TanStack Query for all data (cache invalidation, polling for analysis jobs), React Router, Recharts dashboard charts (14-day area chart, severity donut, category bars).
- Pages: Dashboard (stat cards + charts + top errors), Analyze (paste + drag-and-drop upload with client-side validation), History (search, filters, expandable rows, status controls, delete, pagination), Groups (client-side filter, frequency counts), Group detail (AI analysis panel with live polling, latest stack trace, per-occurrence resolve/ignore).
- Stack trace viewer: parsed frame list (top frame highlighted) + raw log display.
- Light/dark theme (class strategy, persisted, system-preference default), responsive layout (sidebar on desktop, top bar + bottom nav on mobile), loading skeletons, error states, accessible labels/aria attributes.
- Vendor bundle split via manualChunks (react / charts / query).

### M6 — Tests & verification ✅
- **Backend: 35/35 pytest tests pass** (`backend/tests/test_app.py`) — parser unit tests (Python/JS/Node/fallback), fingerprint stability & discrimination, message normalization, categorization, and API integration tests (ingestion, duplicate detection, upload, validation limits, search, groups, status workflow, stats, AI health, job fallback with unreachable server, learn endpoints, 404s).
- **Frontend: production build passes** (`tsc -b && vite build`, zero TypeScript errors).
- **End-to-end smoke test**: live uvicorn + real paste → group → AI analyze → validated Qwen4 result; `/api/ai/health` reports the local model as available; `vite preview` serves the built app.

### M7 — Categorizer & parser hardening ✅
- **Categorizer rewritten**: exception-type lookup first (a direct map like `OperationalError` → database), then word-boundary message rules — common words like "request" or "query" can no longer trigger a wrong category on their own.
- **JS frame parser**: added `_JS_FILE_POS_RE` so Node syntax-error location lines (`/path/file.js:3`) parse as frames.

### M8 — Educational backend ✅
- **`app/knowledge.py`**: glossary (24 terms in plain language), category lessons (concept, prevention, hints per category), and 8 built-in example errors (5 Python, 3 JavaScript) with logs, six-question worked explanations, hints, and labeled before/after code. Also builds prompt context for the AI.
- **`LearningEvent` model**: records real interactions (analyzed, hint_revealed, glossary_viewed, example_completed, exercise_completed, mode_changed) with a JSON detail field. SQLite-safe `ALTER TABLE` migration for existing databases.
- **`source_code` on `ErrorEvent`**: optional, 20k-char cap; returned only on `GET /api/events/{id}` (list responses get a `has_source_code` flag).
- **Six-question AI schema**: `AIAnalysis` now carries what_happened / where_it_happens / why / how_to_fix / concept_to_learn / how_to_prevent, with beginner/advanced prompt styles and anti-hallucination rules (never claim code behavior without provided source; label causes as hypotheses). Legacy fields kept optional so cached pre-redesign analyses still validate.
- **`/api/learn/*` endpoints**: glossary, categories, examples, example detail, progress recording (kind-validated), and progress aggregation (completion counts, categories seen, modes used).

### M9 — Educational frontend ✅
- **Shiki replaces Prism**: shared lazily-created `shiki/core` highlighter with the JS regex engine (no WASM), dual vitesse-light/dark themes swapped via CSS variables, only the grammars we render bundled (python, js/ts, json, bash), plain-`<pre>` fallback. Copy button with sonner toast. Bundle: the old ~630 kB Prism chunk is gone; per-language chunks load on demand.
- **New shadcn primitives**: accordion, dialog, tabs, tooltip, progress, switch, label (Radix-based).
- **Six-question analysis panel**: What/Where/Why/Fix/Concept/Prevention sections, Beginner (default) / Advanced tabs, progressive hints, AI causes labeled as hypotheses, evidence section in advanced mode, legacy-analysis fallback with re-analyze note.
- **Learn pages**: `/learn` hub (progress dashboard + category lessons), `/learn/glossary` (searchable, records term views), `/learn/examples` (practice dialog: hints one at a time → worked explanation → labeled before/after code → completion). All progress recording is fire-and-forget so it never blocks the UI.
- **Analyze page**: optional collapsible source-code input passed to `createEvent`; accurate privacy wording (stored locally, shared only with the local AI when analyzing).
- **Verified**: production build clean; learn endpoints smoke-tested live (shapes match the frontend types; progress record + aggregate round-trip confirmed).

## Remaining tasks / known gaps

- [ ] Exotic stack trace formats (e.g., Rust backtraces, Go panics, minified JS without sourcemaps) fall back to unstructured storage — parser coverage could be extended.
- [ ] No frontend automated tests (vitest + React Testing Library); backend tests cover the analysis pipeline, API, and learn endpoints.
- [ ] Fingerprinting is intentionally conservative (top frame + message); a configurable "strict" mode could include more frames.
- [ ] Analysis results are cached per group but there is no diffing between re-analyses.
- [ ] No export (JSON/CSV) of history yet.
- [ ] Learning progress is per-database (no per-user accounts — single local user by design); streaks/spaced repetition are not implemented.
- [ ] `on_event`-style lifespan is used; consider adding a proper `/api/version` endpoint and OpenAPI examples.
- [ ] Bundle-size warning remains for the main chunk (~930 kB raw / ~188 kB gzip); could code-split the learn pages and dashboard charts via dynamic imports.

## How to run

```bash
# Backend
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000

# Frontend
cd frontend && npm install && npm run dev   # http://localhost:5173

# Tests
cd backend && .venv/bin/python -m pytest tests/ -v

# Production build
cd frontend && npm run build
```

Optional: point `POLYSTRATA_URL` / `POLYSTRATA_MODEL` at a local OpenAI-compatible server for AI analysis. Everything else works without it.
