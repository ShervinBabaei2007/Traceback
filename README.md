# Traceback

**Local-first debugging assistant and learning platform.** Traceback ingests application error logs, parses and groups them deterministically, and uses a **local** Qwen4 model served by PolyStrata (OpenAI-compatible API) to explain what happened — without your logs or source code ever leaving your machine. Analyses are framed as six educational questions (What happened? Where? Why? How to fix? What concept to learn? How to prevent?), with a beginner-friendly mode by default, so first-year CS students can learn debugging while triaging real errors.

## Why

Cloud AI debugging tools require uploading stack traces, log excerpts, and sometimes source code to third-party servers. Traceback keeps the whole loop local: parsing, fingerprinting, categorization, storage, and inference all run on your machine.

## Features

### Debugging

- **Ingest** errors by pasting logs or uploading `.log`/`.txt` files (5 MB cap), optionally attaching the source code that caused the error.
- **Parse** Python tracebacks, JavaScript/TypeScript stack traces, and Node.js errors (regex-based, no execution).
- **Categorize** deterministically (database, network, configuration, dependency, type, validation, …) and detect severity.
- **Group duplicates** with a deterministic SHA-256 fingerprint over language + exception type + normalized message + top frame.
- **Analyze with local AI** (Qwen4 via PolyStrata), structured around six questions: *what happened, where, why, how to fix, what concept to learn, how to prevent*. Runs as an async background job with a hard timeout.
- **Graceful degradation:** if the AI server is down or returns malformed output, a deterministic baseline analysis is shown instead. AI output is never executed automatically.
- **Honest labeling:** AI-suggested causes are shown as hypotheses; the app never claims to know how your code behaves unless you provided the source.
- **History & triage:** searchable event history, filters, resolution status (open / resolved / ignored), and per-group occurrence tracking.
- **Dashboard:** frequency timeline (14 days), severity distribution, top categories, and most frequent error groups.

### Learning

- **Beginner / Advanced modes** per analysis: beginner mode explains in plain language with progressive hints; advanced mode adds evidence and technical detail.
- **Glossary** of 24 debugging terms in plain language, searchable.
- **8 built-in practice errors** (Python and JavaScript) with progressive hints, worked six-question explanations, and labeled before/after code examples.
- **Category lessons** explaining each error category, the concept behind it, and prevention tips.
- **Learning progress** tracked from real interactions (examples completed, glossary terms viewed, hints revealed, analyses run) — no fake gamification.

### General

- Light/dark themes (including the code highlighter), responsive layout (desktop sidebar + mobile bottom nav), loading/error states, accessible components.

## Architecture

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│  Frontend (Vite + React)    │  HTTP  │  Backend (FastAPI)           │
│  - TanStack Query           │◄──────►│  - Deterministic pipeline:   │
│  - React Router             │  /api  │    parse → categorize →      │
│  - Tailwind + shadcn/ui     │        │    fingerprint → store       │
│  - Shiki highlighting       │        │  - Async AI jobs             │
│  - Learn pages + progress   │        │    (BackgroundTasks + poll)  │
└─────────────────────────────┘        │  - Knowledge base            │
                                       └──────────┬───────────────────┘
                                                  │
                                 ┌────────────────┴────────────────┐
                                 │ SQLite (SQLAlchemy)             │
                                 │ error_events, analysis_jobs,    │
                                 │ learning_events                 │
                                 └─────────────────────────────────┘
                                                  │ (only for AI analysis)
                                 ┌────────────────▼────────────────┐
                                 │ PolyStrata @ localhost:8080/v1  │
                                 │ Qwen4 (OpenAI-compatible API)   │
                                 └─────────────────────────────────┘
```

### Backend layout (`backend/app/`)

| File | Responsibility |
|---|---|
| `main.py` | FastAPI app, routes, ingestion pipeline, async analysis jobs, stats, `/api/learn/*` endpoints, progress aggregation |
| `parsers.py` | Regex parsers for Python / JS / Node stack traces; severity heuristics |
| `categorizer.py` | Exception-type lookup first, then word-boundary message rules -> error category |
| `fingerprint.py` | Deterministic dedup fingerprint (message normalization + top-frame signature) |
| `ai.py` | OpenAI-compatible client (PolyStrata primary), six-question prompt building (beginner/advanced), JSON extraction/repair, Pydantic response validation, baseline fallback, connection test with fix-it hints |
| `knowledge.py` | Educational content: glossary, category lessons, built-in example errors, prompt context |
| `models.py` | SQLAlchemy models (`ErrorEvent`, `AnalysisJob`, `LearningEvent`) |
| `database.py` | Engine/session setup |
| `config.py` | Environment configuration with local-first defaults |

### Frontend layout (`frontend/src/`)

| Path | Responsibility |
|---|---|
| `pages/` | Dashboard, Analyze (paste/upload + optional source code), History, Groups, GroupDetail, Learn hub, Glossary, Practice examples |
| `components/` | App shell, theme provider, stack trace viewer, six-question analysis panel, badges |
| `components/ui/` | shadcn-style primitives (button, card, badge, tabs, accordion, dialog, progress, ...) and Shiki code block |
| `lib/` | Typed API client, shared types, utilities |

### Data flow for one error

1. `POST /api/events` (paste) or `POST /api/events/upload` (file); pastes may include optional source code.
2. Backend parses the trace -> extracts frames, exception type, message.
3. Categorizer assigns a category; severity heuristics assign a level.
4. Fingerprint is computed; the event is stored in SQLite.
5. Frontend redirects to the group page; the user clicks **Analyze with AI** (choosing beginner or advanced mode).
6. `POST /api/groups/{fp}/analyze` creates an `AnalysisJob`; a background task calls PolyStrata with a timeout, asking for the six-question format.
7. The frontend polls `GET /api/analysis/jobs/{id}` until `done`/`failed` and renders the validated result (or the baseline fallback).

### Learning data flow

1. `/api/learn/*` serves static educational content (glossary, category lessons, example errors) from `knowledge.py` — no model involved.
2. Real interactions (example completed, glossary term viewed, hint revealed, analysis run, mode switched) are recorded as `LearningEvent` rows via `POST /api/learn/progress` (fire-and-forget from the UI).
3. `GET /api/learn/progress` aggregates those events into completion counts and category exposure — progress always reflects what actually happened.

## Installation

Full guide with troubleshooting: [docs/INSTALLATION.md](docs/INSTALLATION.md).

### Prerequisites

- Python 3.11+ (tested on 3.14)
- Node.js 18+ (tested on 26)
- A local OpenAI-compatible inference server (optional but recommended): PolyStrata serving Qwen4 on `http://localhost:8080/v1`. Without it, Traceback still works using deterministic baseline analysis.

### One-command setup

**Linux / macOS** (Git Bash on Windows works too):

```bash
./scripts/setup.sh   # installs deps, creates .env, sanity-checks the backend
./run-dev.sh         # backend on :8000, frontend on :5173
```

**Windows** (PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
.\run-dev.ps1
```

### Docker (optional)

```bash
docker compose up --build   # frontend on http://localhost:8081
```

No AI models are bundled or downloaded; the images only contain the app.

### Run everything at once (after setup)

`./run-dev.sh` starts the backend and frontend together, streams both logs to your terminal (and `logs/`), and stops both on Ctrl-C:

```bash
./run-dev.sh                        # backend on :8000, frontend on :5173
BACKEND_PORT=9000 ./run-dev.sh      # override ports as needed
```

### Backend

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Run the API (defaults: 127.0.0.1:8000, SQLite at ./data/traceback.db)
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to the backend)
```

Production build:

```bash
npm run build      # outputs to dist/
npm run preview
```

### Tests

```bash
cd backend
.venv/bin/python -m pytest tests/ -v
```

## Configuration

Copy `.env.example` to `.env` (or export variables). All have working defaults:

| Variable | Default | Purpose |
|---|---|---|
| `POLYSTRATA_URL` | `http://localhost:8080/v1` | OpenAI-compatible endpoint |
| `POLYSTRATA_MODEL` | `qwen4-35b-a3b-ud-q4_k_xl` | Model id |
| `AI_TIMEOUT_SECONDS` | `60` | Hard timeout for inference |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | API bind address |
| `DATABASE_URL` | `<project root>/data/traceback.db` | Storage location |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Frontend API base |

Optional source code attached to an event is capped at 20,000 characters (`MAX_SOURCE_CODE_CHARS`).

Any local OpenAI-compatible server works (`POLYSTRATA_URL` + `POLYSTRATA_MODEL`). PolyStrata with Qwen4 is the verified setup; Ollama, LM Studio, and llama.cpp are expected to work (same `/v1` API) but were not tested here — see the compatibility table in [docs/INSTALLATION.md](docs/INSTALLATION.md). The in-app connection test (Settings → Local AI server) tells you definitively whether your server works.

The API binds to `127.0.0.1` by default and has no authentication — it is designed for local use only. Do not expose it to the network.

## Safety notes

- Uploaded files are size-capped and decoded as text only; nothing is written to disk from uploads beyond the SQLite row.
- Optional source code is stored locally in SQLite (size-capped) and shared only with your local inference server when you run an AI analysis.
- AI responses are validated against a Pydantic schema; malformed or truncated output falls back to a deterministic baseline.
- Traceback **never executes** AI-generated commands. Recommendations are displayed as text for human review.
- AI-suggested causes are labeled as hypotheses; the app distinguishes what the log proves from what the model infers.
- No telemetry, no cloud calls: the only outbound HTTP request is to your local inference server.

## Known limitations

- Stack trace parsing is regex-based and covers common Python/JS/Node formats; exotic or heavily customized formats may fall back to unstructured storage.
- Fingerprinting uses only the top frame + normalized message; two genuinely different bugs that share these will group together (tuned to be conservative).
