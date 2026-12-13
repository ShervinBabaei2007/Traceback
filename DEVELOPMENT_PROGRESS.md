# Development Progress

Last updated: 2026-12-13

## Completed milestones

### M1 — Project scaffolding ✅
- Repository layout: `backend/` (FastAPI), `frontend/` (Vite + React + TS).
- `.gitignore`, `.env.example`, dependency manifests.

### M2 — Deterministic analysis engine (backend) ✅
- **Parsers** (`app/parsers.py`): Python traceback parser (file/line/function frames + exception type/message), JavaScript/TypeScript/Node.js frame parser (`at fn (file:line:col)` forms), language detection, severity heuristics, safe fallback for unstructured logs.
- **Categorizer** (`app/categorizer.py`): ordered regex rules → 11 categories (database, network, configuration, dependency, authentication, type, validation, syntax, runtime, resource, other).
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
- TanStack Query for all data (cache invalidation, polling for analysis jobs), React Router (5 routes), Recharts dashboard charts (14-day area chart, severity donut, category bars).
- Pages: Dashboard (stat cards + charts + top errors), Analyze (paste + drag-and-drop upload with client-side validation), History (search, filters, expandable rows, status controls, delete, pagination), Groups (client-side filter, frequency counts), Group detail (AI analysis panel with live polling, latest stack trace, per-occurrence resolve/ignore).
- Stack trace viewer: parsed frame list (top frame highlighted) + syntax-highlighted raw log (Prism, light/dark aware).
- Light/dark theme (class strategy, persisted, system-preference default), responsive layout (sidebar on desktop, top bar + bottom nav on mobile), loading skeletons, error states, accessible labels/aria attributes.
- Vendor bundle split via manualChunks (react / charts / highlight / query).

### M6 — Tests & verification ✅
- **Backend: 19/19 pytest tests pass** (`backend/tests/test_app.py`) — parser unit tests (Python/JS/Node/fallback), fingerprint stability & discrimination, message normalization, categorization, and API integration tests (ingestion, duplicate detection, upload, validation limits, search, groups, status workflow, stats, AI health, job fallback with unreachable server, 404s).
- **Frontend: production build passes** (`tsc -b && vite build`, zero TypeScript errors).
- **End-to-end smoke test**: live uvicorn + real paste → group → AI analyze → validated Qwen4 result; `/api/ai/health` reports the local model as available; `vite preview` serves the built app.

## Remaining tasks / known gaps

- [ ] Exotic stack trace formats (e.g., Rust backtraces, Go panics, minified JS without sourcemaps) fall back to unstructured storage — parser coverage could be extended.
- [ ] No frontend automated tests (vitest + React Testing Library); backend tests cover the analysis pipeline and API.
- [ ] Fingerprinting is intentionally conservative (top frame + message); a configurable "strict" mode could include more frames.
- [ ] Analysis results are cached per group but there is no diffing between re-analyses.
- [ ] No export (JSON/CSV) of history yet.
- [ ] Bundle size warning for the `highlight` chunk (~630 kB raw / ~230 kB gzip) — could lazy-load `react-syntax-highlighter` or switch to a lighter highlighter.
- [ ] `on_event`-style lifespan is used; consider adding a proper `/api/version` endpoint and OpenAPI examples.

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
