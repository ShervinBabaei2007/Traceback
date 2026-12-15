# Traceback Architecture

This document explains how Traceback is put together, why, and where to look
when something breaks. It is written for a junior engineer joining the
project: every diagram maps to real directories in the repository.

## 1. The big picture

Traceback is a **local-first debugging assistant and learning platform**.
Three processes, one machine:

```mermaid
flowchart LR
    subgraph User machine
        VSCode["VS Code<br/>(official extension)"]
        Browser["Browser<br/>(React web app / demo build)"]
        Backend["FastAPI backend<br/>127.0.0.1:8000"]
        DB[("SQLite<br/>data/traceback.db")]
        AI["Local inference server<br/>(PolyStrata, OpenAI-compatible)<br/>localhost:8080/v1"]
    end

    Browser -- "HTTP /api/*" --> Backend
    VSCode -- "HTTP /api/*" --> Backend
    Backend --> DB
    Backend -- "chat completions (optional)" --> AI
```

Design rules that follow from "local-first":

- The API binds to `127.0.0.1` and has **no authentication** — single user,
  single machine (see [SECURITY.md](../SECURITY.md)).
- The **only** outbound HTTP request is to the user's own inference server.
  There is no telemetry, analytics, or cloud dependency.
- The VS Code extension contains **no analysis logic** — it is a thin HTTP
  client, so parsers/categorizers/AI prompts live in exactly one place.

## 2. Repository layout

```mermaid
flowchart TD
    subgraph backend/
        main["main.py<br/>FastAPI routes"]
        parsers["parsers.py<br/>Python/JS traceback parsing"]
        categorizer["categorizer.py<br/>error categories"]
        fingerprint["fingerprint.py<br/>duplicate grouping"]
        ai["ai.py<br/>OpenAI-compatible client,<br/>schema validation, baseline fallback"]
        knowledge["knowledge.py<br/>glossary / lessons / examples"]
        database["database.py + models.py<br/>SQLAlchemy + SQLite"]
        config["config.py<br/>env-driven settings"]
    end
    subgraph frontend/
        pages["pages/<br/>analyze, history, groups, dashboard, learn..."]
        components["components/"]
        demo["demo/<br/>backend-free demo build"]
    end
    subgraph extension/
        ext["src/<br/>sidebar, commands, diagnostics, webview"]
    end
    subgraph benchmarks/
        fixtures["fixtures/<br/>21 programs + 165 logs"]
        runner["run_benchmarks.py"]
    end

    pages -- "fetch" --> main
    ext -- "fetch" --> main
    main --> parsers --> categorizer --> fingerprint
    main --> ai
    main --> database
    main --> knowledge
    runner -- "imports" --> parsers
```

## 3. Analysis pipeline (the heart of the app)

Every ingested log goes through the same deterministic pipeline **before**
any AI is involved. The AI only *explains* what the pipeline already decided.

```mermaid
flowchart TD
    Ingest["Log in<br/>(paste, file upload, or VS Code selection)"] --> Parse["parsers.parse_log<br/>detect language, exception type,<br/>message, stack frames"]
    Parse --> Cat["categorizer.categorize<br/>runtime / syntax / type /<br/>validation / dependency / configuration"]
    Cat --> FP["fingerprint.compute_fingerprint<br/>sha256[:16] of<br/>language|exception|normalized message|basename:function"]
    FP -->|known fingerprint| Group["Attach to existing group<br/>(duplicate detection)"]
    FP -->|new fingerprint| New["Create a new error group"]
    Group --> AI["ai.analyze_with_ai<br/>(only when user requests it)"]
    New --> AI
    AI -->|server reachable + valid response| Explain["Plain-English six-question<br/>explanation, beginner mode"]
    AI -->|server down / invalid output| Baseline["Deterministic baseline<br/>from knowledge.py — never an error"]
```

Key decisions:

- **Fingerprinting is conservative**: `language | exception_type.lower() |
  normalized message | basename:function`. Normalization shortens paths, hex
  addresses, UUIDs, and long digit runs so the *same* error on two machines
  fingerprints identically, while genuinely different errors never collide.
  A configurable "strict" mode (more frames in the hash) is a possible future
  improvement, deliberately not built yet.
- **AI output is a hypothesis, never truth.** Responses are validated against
  a Pydantic schema; anything malformed, truncated, or schema-violating falls
  back to the baseline. Model output is rendered as text and never executed.
- **Beginner mode by default**: explanations are framed as six educational
  questions (What happened? Where? Why? How to fix? What concept to learn?
  How to prevent?) so first-year students learn debugging while triaging.

## 4. Request flow: analyzing an error group

```mermaid
sequenceDiagram
    participant U as User (web/extension)
    participant B as Backend
    participant AI as Inference server

    U->>B: POST /api/groups/{fp}/analyze
    B-->>U: 202 Accepted + job_id (immediately)
    Note over B: Background task runs
    B->>AI: GET /models (connection check)
    alt server reachable
        B->>AI: POST /chat/completions (prompt with log + parsed facts)
        AI-->>B: JSON explanation
        B->>B: Pydantic schema validation
        alt valid
            B-->>U: source="ai" explanation
        else invalid
            B-->>U: source="baseline" fallback
        end
    else unreachable / timeout
        B-->>U: source="baseline" fallback + hint about the server
    end
```

Analysis is asynchronous (`202` + job polling at `/api/analysis/jobs/{id}`)
because local LLM responses can take 10–60 seconds; the UI never blocks.

## 5. Data model (SQLite)

Two core tables, both in `backend/app/models.py`:

- **ErrorEvent** — one ingested log: source, language, exception type,
  message, category, fingerprint, parsed frames (JSON), status, timestamps,
  optional attached source code.
- **Analysis** — the cached explanation for a fingerprint group: source
  (`ai` or `baseline`), the six educational fields, model name, timestamps.

Groups are *not* a table — they are `ErrorEvent`s grouped by fingerprint at
query time, which keeps duplicate detection trivially correct and avoids a
sync problem. Learning progress (per lesson/exercise) is a small third table.

## 6. Frontend

React + Vite + TypeScript, HashRouter, `@` alias to `src/`. Notable structure:

- `pages/` — one file per route (analyze, history, groups, group-detail,
  dashboard, glossary, learn, settings, examples).
- `components/` — shared UI (analysis display, code block with Shiki
  highlighting, layout).
- `demo/` — the **public demo build**: a second app entry (`demo-app.tsx`)
  selected by `VITE_DEMO === 'true'` and built with `npm run build:demo`.
  It reuses the real components and runs with no backend. Demo analyses are
  generated by `frontend/scripts/generate_demo_data.py`, which runs the
  **actual backend pipeline** and freezes the output into
  `data.generated.ts` — never hand-edited, so the demo stays truthful.
- `src/test/` + `*.test.tsx` — vitest + React Testing Library suite (35
  tests); run with `npm test`, typecheck with `npm run typecheck:test`.

## 7. VS Code extension

`extension/src/` (TypeScript, no bundler at runtime — compiled to `out/`):

- `extension.ts` — activation, command registration.
- `sidebar.ts` / `webviewHtml.ts` — sidebar tree view and a strict-CSP
  webview that renders everything via `textContent` (no HTML injection).
- `analyzer.ts` — HTTP client for the backend; contains no parsing logic.
- `diagnostics.ts` — pushes parsed errors into the Problems panel.
- `paths.ts` — safe file/line navigation (validates paths stay inside the
  workspace before opening anything).
- Source-code attachment is **opt-in**; nothing is sent automatically.
  Shipped as a VSIX via `npx @vscode/vsce package` and published on the
  VS Code Marketplace as `ShervinBabaei2007.traceback-debugger`.

## 8. Configuration

Everything is environment-driven via `backend/.env` (see `.env.example`);
real environment variables win over the file. Key settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `POLYSTRATA_URL` | `http://localhost:8080/v1` | OpenAI-compatible inference server |
| `POLYSTRATA_MODEL` | `qwen4-35b-a3b-ud-q4_k_xl` | Model name to request |
| `AI_TIMEOUT_SECONDS` | `60` | Per-request timeout for AI calls |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | Backend bind address |
| `DATABASE_URL` | `sqlite:///./data/traceback.db` | SQLite location |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Frontend's API base |

Config is read **at import time**, which is why the benchmark suite tests the
offline fallback in a subprocess (it cannot re-point a live process's config).

## 9. Testing strategy

| Layer | Tooling | Count |
| --- | --- | --- |
| Backend (pipeline, API, AI validation, injection, offline) | pytest + real tiny HTTP servers | 58 |
| Frontend (components, pages, demo) | vitest + Testing Library + jsdom | 35 |
| Extension (pure modules + vscode-stubbed modules) | node:test with a `vscode` stub | 39 |
| Pipeline quality | `benchmarks/run_benchmarks.py` (executable + committed logs) | 186 fixtures |
| CI | GitHub Actions: ruff+pytest, tsc+vitest+builds, vsce package | 3 jobs |

The benchmark suite deserves emphasis: the original 21 cases execute
deliberately broken Python/JS programs and capture real tracebacks from
stderr; the v1.2.0 cases are committed logs with recorded upstream sources,
commits, licenses, and expectations declared independently of the parser.
Both are measured against the same manifest. AI accuracy is only measured
against a live server and reported honestly (skipped, never fabricated, when
none is running). See [benchmarks/README.md](../benchmarks/README.md).

## 10. Known architectural trade-offs

- **Single local user**: no accounts, no auth, per-database learning
  progress. This is a deliberate scope decision for a learning tool, not an
  oversight.
- **Groups derived from events**: saves a table, costs a `GROUP BY`-style
  aggregation at query time. Fine at local scale; would need indexing or a
  groups table if event counts grew into the hundreds of thousands.
- **Baseline fallback instead of retries**: when the AI server is down,
  Traceback shows a deterministic knowledge-base explanation rather than
  failing or retrying silently. Predictable beats clever here.
- **Extension has no offline analysis**: it deliberately reuses the backend
  instead of duplicating parsers in TypeScript. If the backend is down, the
  extension shows a clear connection problem — one codebase to fix.