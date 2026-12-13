# Traceback

**Local-first debugging assistant.** Traceback ingests application error logs, parses and groups them deterministically, and uses a **local** Qwen4 model served by PolyStrata (OpenAI-compatible API) to explain root causes — without your logs or source code ever leaving your machine.

## Why

Cloud AI debugging tools require uploading stack traces, log excerpts, and sometimes source code to third-party servers. Traceback keeps the whole loop local: parsing, fingerprinting, categorization, storage, and inference all run on your machine.

## Features

- **Ingest** errors by pasting logs or uploading `.log`/`.txt` files (5 MB cap).
- **Parse** Python tracebacks, JavaScript/TypeScript stack traces, and Node.js errors (regex-based, no execution).
- **Categorize** deterministically (database, network, configuration, dependency, type, validation, …) and detect severity.
- **Group duplicates** with a deterministic SHA-256 fingerprint over language + exception type + normalized message + top frame.
- **Analyze with local AI** (Qwen4 via PolyStrata): root causes, evidence, and recommendations. Runs as an async background job with a hard timeout.
- **Graceful degradation:** if the AI server is down or returns malformed output, a deterministic baseline analysis is shown instead. AI output is never executed automatically.
- **History & triage:** searchable event history, filters, resolution status (open / resolved / ignored), and per-group occurrence tracking.
- **Dashboard:** frequency timeline (14 days), severity distribution, top categories, and most frequent error groups.
- Light/dark themes, responsive layout (desktop sidebar + mobile bottom nav), loading/error states, accessible components.

## Architecture

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│  Frontend (Vite + React)    │  HTTP  │  Backend (FastAPI)           │
│  - TanStack Query           │◄──────►│  - Deterministic pipeline:   │
│  - React Router             │  /api  │    parse → categorize →      │
│  - Tailwind + shadcn/ui     │        │    fingerprint → store       │
│  - Recharts                 │        │  - Async AI jobs             │
│  - Syntax highlighting      │        │    (BackgroundTasks + poll)  │
└─────────────────────────────┘        └──────────┬───────────────────┘
                                                  │
                                 ┌────────────────┴────────────────┐
                                 │ SQLite (SQLAlchemy)             │
                                 │ error_events, analysis_jobs     │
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
| `main.py` | FastAPI app, routes, ingestion pipeline, async analysis jobs, stats |
| `parsers.py` | Regex parsers for Python / JS / Node stack traces; severity heuristics |
| `categorizer.py` | Ordered regex rules → error category |
| `fingerprint.py` | Deterministic dedup fingerprint (message normalization + top-frame signature) |
| `ai.py` | PolyStrata client, prompt building, JSON extraction/repair, Pydantic response validation, baseline fallback |
| `models.py` | SQLAlchemy models (`ErrorEvent`, `AnalysisJob`) |
| `database.py` | Engine/session setup |
| `config.py` | Environment configuration with local-first defaults |

### Frontend layout (`frontend/src/`)

| Path | Responsibility |
|---|---|
| `pages/` | Dashboard, Analyze (paste/upload), History, Groups, GroupDetail |
| `components/` | App shell, theme provider, stack trace viewer, AI analysis panel, badges |
| `components/ui/` | shadcn-style primitives (button, card, badge, input, …) |
| `lib/` | Typed API client, shared types, utilities |

### Data flow for one error

1. `POST /api/events` (paste) or `POST /api/events/upload` (file).
2. Backend parses the trace → extracts frames, exception type, message.
3. Categorizer assigns a category; severity heuristics assign a level.
4. Fingerprint is computed; the event is stored in SQLite.
5. Frontend redirects to the group page; the user clicks **Analyze with AI**.
6. `POST /api/groups/{fp}/analyze` creates an `AnalysisJob`; a background task calls PolyStrata with a timeout.
7. The frontend polls `GET /api/analysis/jobs/{id}` until `done`/`failed` and renders the validated result (or the baseline fallback).

## Installation

### Prerequisites

- Python 3.11+ (tested on 3.14)
- Node.js 18+ (tested on 26)
- A local OpenAI-compatible inference server (optional but recommended): PolyStrata serving Qwen4 on `http://localhost:8080/v1`. Without it, Traceback still works using deterministic baseline analysis.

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

The API binds to `127.0.0.1` by default and has no authentication — it is designed for local use only. Do not expose it to the network.

## Safety notes

- Uploaded files are size-capped and decoded as text only; nothing is written to disk from uploads beyond the SQLite row.
- AI responses are validated against a Pydantic schema; malformed or truncated output falls back to a deterministic baseline.
- Traceback **never executes** AI-generated commands. Recommendations are displayed as text for human review.
- No telemetry, no cloud calls: the only outbound HTTP request is to your local inference server.

## Known limitations

- Stack trace parsing is regex-based and covers common Python/JS/Node formats; exotic or heavily customized formats may fall back to unstructured storage.
- Fingerprinting uses only the top frame + normalized message; two genuinely different bugs that share these will group together (tuned to be conservative).
