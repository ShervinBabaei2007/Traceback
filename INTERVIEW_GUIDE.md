# Interview Guide — Traceback

A local-first debugging assistant **and educational platform**: it ingests error logs, parses and groups them **deterministically**, and optionally explains root causes with a **local** Qwen4 model served by PolyStrata (OpenAI-compatible API). No log or source code ever leaves the machine. Analyses are framed as six educational questions with a beginner-friendly mode by default, aimed at first-year CS students learning to debug.

This guide covers the architecture, the algorithms, the reasoning behind key decisions, honest trade-offs, and 21 interview questions with answers.

---

## 1. Architecture at a glance

```
Frontend (Vite + React 18 + TS strict)
  TanStack Query · React Router · Tailwind + shadcn/ui
  Recharts · Shiki syntax highlighting · Learn pages
        │  HTTP (JSON)
        ▼
Backend (FastAPI + Pydantic + SQLAlchemy + SQLite)
  Deterministic pipeline:  parse → categorize → fingerprint → store
  Async AI:                BackgroundTask + AnalysisJob table + polling
  Knowledge base:          glossary · category lessons · practice errors
        │                                    │ (only for AI analysis)
        ▼                                    ▼
  SQLite (ErrorEvent,           PolyStrata @ localhost:8080/v1
          AnalysisJob,          Qwen4 (OpenAI-compatible chat API)
          LearningEvent)
```

**Request flow for one error:**

1. `POST /api/events` (paste, optionally with source code) or `POST /api/events/upload` (file, 5 MB cap, text-decode only).
2. `parsers.parse_log()` → language, exception type, message, frames, severity.
3. `categorizer.categorize()` → one of 11 categories.
4. `fingerprint.compute_fingerprint()` → 16-hex-char group id; event upserted into a group.
5. Frontend redirects to the group page; user clicks **Analyze with AI** (beginner or advanced mode).
6. `POST /api/groups/{fp}/analyze` → creates an `AnalysisJob` row (status `pending`), enqueues a FastAPI `BackgroundTask`.
7. Frontend polls `GET /api/analysis/jobs/{id}` every 1.5 s until `done`/`failed`.
8. Worker calls PolyStrata with a hard timeout; result is JSON-extracted, repaired if truncated, validated with Pydantic, and stored — or the deterministic baseline is stored instead.

**Key files**

| File | Role |
|---|---|
| `backend/app/parsers.py` | Python/JS/Node trace parsers, language detection, severity heuristics |
| `backend/app/categorizer.py` | Exception-type map + word-boundary message rules → category |
| `backend/app/fingerprint.py` | Message normalization + SHA-256 fingerprint |
| `backend/app/ai.py` | PolyStrata client, six-question prompts, JSON extraction/repair, validation, baseline fallback |
| `backend/app/knowledge.py` | Glossary, category lessons, practice errors, prompt context |
| `backend/app/main.py` | FastAPI routes, ingestion pipeline, async job worker, stats, `/api/learn/*` |
| `backend/app/models.py` | `ErrorEvent`, `AnalysisJob`, `LearningEvent` SQLAlchemy models |
| `frontend/src/pages/*` | Dashboard, Analyze, History, Groups, GroupDetail, Learn, Glossary, Examples |
| `frontend/src/components/analysis-panel.tsx` | Job polling + six-question rendering + mode tabs + hints |

---

## 2. The algorithms

### 2.1 Stack trace parsing (`parsers.py`)

Two deterministic, dependency-free regex parsers tried in order — Python first, then JavaScript/Node:

- **Python**: `^File "(file)", line N(, in func)?$` captures frames; the exception line is matched with a dotted-name regex (`sqlalchemy.exc.OperationalError: ...`) and filtered against a known-types set *or* requires a dotted name / message so code lines like `return` are not mistaken for exceptions. The **last** exception-looking line wins (innermost cause in chained tracebacks).
- **JavaScript/Node**: `at func (file:line:col)` plus the file-only variant `at file:line:col`; `file://` prefixes stripped; a dedicated `_JS_FILE_POS_RE` also captures Node syntax-error location lines (`/path/file.js:3`) as frames; exception types matched as `[A-Z]...Error|Exception`.
- **Fallback**: if neither parser matches, `detect_language()` still labels the log (Python/JS patterns), and a synthetic single frame holds the first line — the event is *always* stored and analyzable, never rejected.
- **Severity heuristics** (keyword rules, no AI): exception-type sets (`MemoryError`, `RecursionError`, `OOMKilled` → critical; `*Warning` → low) plus text keywords (`segfault`, `out of memory`, `panic` → critical; `uncaught`, `unhandled`, `crash` → high; default medium).

Why regex and not an AST/library: trace formats are wildly heterogeneous, regexes are transparent, testable, and cannot execute anything. The fallback frame guarantees the pipeline never dead-ends.

### 2.2 Categorization (`categorizer.py`)

A two-step deterministic strategy:

1. **Exception-type lookup first**: a direct map (`OperationalError` → database, `ModuleNotFoundError` → dependency, …). Exception types are the strongest signal a log carries, so when one is present the categorizer trusts it — this alone gets the right category almost every time.
2. **Word-boundary message rules** only when no type maps: regexes with `\b` boundaries so common words like "request" or "query" cannot trigger a wrong category on their own. First match wins; else `other`.

The haystack is `exception_type + message + all frame raw lines`. 11 categories tuned for a debugging dashboard: database, network, configuration, dependency, authentication, type, validation, runtime, resource, syntax, other. Where rule ordering still matters (e.g., `database` before `network` so a DB connection timeout isn't labeled "network"), the order is encoded as documentation and covered by tests.

### 2.3 Fingerprinting / dedup (`fingerprint.py`)

The identity of an error is:

```
language | exception_type | normalized message | top-frame signature
```

hashed with **SHA-256, truncated to 16 hex chars**.

Message normalization (all deterministic):

- lowercase, collapse whitespace
- `0x…` addresses → `<hex>`; UUIDs → `<uuid>`; digit runs ≥ 4 → `<n>`
- `line 42` → `line <n>`; `:12:34` → `:<n>:<n>`
- file paths shortened to basename (deploy-dir changes don't split groups)

Top-frame signature uses **basename + function only — no line number**, so a file edited above the error doesn't create a new group.

Design goal: two errors group iff they look the same *to a human skimming the trace header and first frame*. Verified in both directions by tests: the same error at different lines/paths groups together; different exceptions or different top frames do not.

### 2.4 AI integration (`ai.py`) — validate, repair, fall back

The AI is the *reasoning* layer; everything else is deterministic. Three layers of defense:

1. **Prompt discipline**: the system prompt demands *only* a JSON object with the six educational questions (`summary`, `what_happened`, `where_it_happens`, `why[]`, `how_to_fix[]`, `concept_to_learn`, `how_to_prevent[]`) plus optional legacy fields; forbids inventing facts, forbids executable commands, and requires the model to say so when it cannot tell where something happens without the source code. A beginner style (plain language, no jargon without definition) or an advanced style (technical, evidence-focused) is selected per request. `temperature=0.2`, `max_tokens=1600`. Category-specific teaching context from `knowledge.py` is injected into the prompt so the model builds on vetted explanations.
2. **Extraction & repair** (`_extract_json`): strip markdown fences → `json.loads` → else first balanced `{…}` block → else `_repair_truncated_json`, a small hand-written parser that tracks string/escape state and a bracket stack, drops a trailing incomplete element, and closes open `"`/`]`/`}`. This rescues responses cut off by `max_tokens`.
3. **Schema validation**: the result must satisfy the Pydantic `AIAnalysis` model (string bounds, list lengths ≤ 8). Legacy fields (`root_causes`/`evidence`/`recommendations`) are optional so analyses cached before the redesign still validate. Anything else — server down, timeout, garbage JSON, schema violation — falls back to `basic_analysis()`: a deterministic, category-aware baseline clearly labeled `source: "baseline"`.

The job worker runs the synchronous `httpx` call inside a FastAPI `BackgroundTask` with a hard timeout (`AI_TIMEOUT_SECONDS`, default 60 s), so the HTTP request never blocks on inference. `/api/ai/health` probes `/v1/models` (5 s timeout) and powers the sidebar indicator.

**Anti-hallucination invariant:** the UI labels AI-suggested causes as *hypotheses* and never claims to know how a user's code behaves unless the user attached the source code. AI output is stored and rendered as *text only*. Traceback never executes model-generated commands; recommendations are suggestions for a human.

### 2.5 Learning layer (`knowledge.py`, `LearningEvent`)

- **Static content, zero model cost**: the glossary (24 terms), category lessons, and 8 practice errors live in `knowledge.py` as plain data, served by `/api/learn/*`. They are curated, testable, and identical for every user — no LLM involved in teaching basics.
- **Progress from real interactions only**: the frontend fires `POST /api/learn/progress` (fire-and-forget, failures never block the UI) when a user completes an example, views a glossary term, reveals a hint, runs an analysis, or switches mode. `GET /api/learn/progress` aggregates those `LearningEvent` rows into completion counts, categories seen, and modes used. No fabricated streaks or fake gamification — the numbers are literally what happened.
- **Practice flow by design**: read the log → guess → reveal hints one at a time → only then the worked explanation and labeled before/after code. The "before/after" snippets are explicitly marked illustrative, never presented as the user's code.

---

## 3. Key technical decisions & rationale

| Decision | Rationale |
|---|---|
| Deterministic pipeline first, AI only for reasoning | Grouping/dedup/categorization must be reproducible and testable; LLMs are nondeterministic and expensive for tasks regex does perfectly. |
| SQLite + SQLAlchemy, no server | Local-first, zero-ops, single file; SQLAlchemy keeps the door open to Postgres without touching query code. |
| Async AI via `BackgroundTasks` + job table + polling | Inference takes 10–60 s; a synchronous request would tie up a worker and confuse the UX. Polling is simpler than WebSockets and survives refreshes (job state is in the DB). |
| Baseline fallback instead of error states | The app is useful with the AI server *off*; degradation is invisible to the user except an honest `Baseline` badge. |
| Beginner mode as the default | The target audience is first-year students; plain language with progressive hints is the safe default, and advanced mode is opt-in. |
| Educational content as curated data, not LLM output | Glossary/lessons/practice errors are vetted, testable, free, and identical every run — the LLM is reserved for reasoning about *this specific* error. |
| AI causes labeled as hypotheses | Never let model output masquerade as verified fact; the UI keeps "what the log proves" separate from "what the model infers". |
| Fire-and-forget progress recording | Learning stats must never block or break the UI; a failed POST is invisible, and the aggregate recomputes from stored events. |
| Shiki `core` build with JS regex engine | No WASM binary, no ~200-language bundle — only python/js/ts/json/bash grammars load, on demand. Dual themes via CSS variables avoid re-highlighting on theme switch. |
| Hand-written shadcn-style primitives (cva) instead of the shadcn CLI | Full control over the token set, no CLI/network dependency, smaller surface. |
| Tailwind v3.4 (not v4) | v4's CSS-first config was pre-release at build time; v3 is the stable, well-documented choice for the `dark:` class strategy. |
| Fingerprint excludes line numbers in the top frame | Line shifts from edits are the most common source of false "new issue" splits in real tools (Sentry does the same). |
| Uploads: size cap + text decode, no disk writes | Attack-surface minimization; the only persisted artifact is the SQLite row. Source code is capped (20k chars) and stored in the same row. |
| `127.0.0.1` default bind, no auth | The threat model is "developer's own machine"; documented loudly in the README. |
| Pydantic on both edges | Request validation (length caps, status enum) and AI response validation use the same tool — one mental model. |

---

## 4. Trade-offs (the honest part)

- **Regex parsers vs. real parsers**: covers common Python/JS/Node formats; Rust backtraces, Go panics, or minified JS without sourcemaps fall back to unstructured storage. Mitigation: the fallback never loses data — raw log is always stored and shown.
- **Conservative fingerprinting**: top-frame + normalized message can merge two genuinely different bugs that share a header (e.g., two `KeyError: 'id'` in different modules would group if the top frame function name is also identical — rare but possible). Chosen over Sentry-style "include more frames" because over-splitting is more annoying than over-merging for a local tool.
- **Baseline analysis is generic**: category-level hints, not per-error insight. Accepted because a wrong AI guess is worse than a vague but honest fallback.
- **Polling vs. WebSockets/SSE**: polling adds up to 1.5 s latency and some idle requests; in exchange, zero connection-state bugs and refresh-resilient UX.
- **Truncated-JSON repair is best-effort**: it can only salvage structurally closeable output; if it fails, baseline kicks in. A `response_format: json_object` server-side constraint would be the proper fix but PolyStrata support isn't guaranteed.
- **No frontend tests**: backend tests cover the analysis pipeline, API, and learn endpoints (the risky logic); frontend is covered by strict TS + production build. Known gap, listed in `DEVELOPMENT_PROGRESS.md`.
- **Learning progress is per-database**: no accounts, so no cross-device sync, streaks, or spaced repetition. For a single local learner this is the right scope; multi-user would need auth, which the local-first threat model deliberately avoids.
- **Progress events can be lost**: recording is fire-and-forget, so an event fired while the backend is down is simply not counted. Accepted — re-firing with retries would add complexity for a stat that is informational only.
- **Bundle size**: the main chunk is ~930 kB raw / ~188 kB gzip (Recharts is the bulk); Shiki language chunks lazy-load on demand. Code-splitting the learn pages and charts is the documented next step.

---

## 5. Twenty-one interview questions (with answers)

**Q1. Why is fingerprinting deterministic (SHA-256) instead of using the LLM to detect duplicates?**
A: Dedup runs on *every* ingestion and must be reproducible, fast, and free. An LLM would be slow, nondeterministic, and could merge or split groups differently between runs. The LLM is reserved for reasoning that actually needs it — explaining root causes.

**Q2. Walk me through your fingerprint algorithm.**
A: I concatenate `language | exception_type | normalized message | top-frame signature`, where normalization lowercases and replaces volatile tokens (hex addresses, UUIDs, long digit runs, line numbers, paths→basename) with placeholders. The top frame uses basename + function, deliberately excluding line numbers. SHA-256 truncated to 16 hex chars. Tests verify same-error-different-line groups together and different errors don't.

**Q3. What happens when the AI server is down?**
A: The job completes with a deterministic baseline analysis (`source: "baseline"`) generated from the error's category and exception type. The UI shows a "Baseline" badge explaining why. The app is fully functional without the AI — it's an enhancement, not a dependency.

**Q4. How do you handle an LLM that returns malformed or truncated JSON?**
A: Three-stage defense: strip markdown fences and try `json.loads`; fall back to the first balanced `{...}` block; finally a hand-written repair pass that tracks string/escape state and a bracket stack, drops the trailing incomplete element, and closes open brackets. Whatever survives must still pass Pydantic validation; anything that fails becomes the baseline. I never trust model output.

**Q5. Why Pydantic for AI responses?**
A: It gives me schema enforcement (types, length bounds), clear error messages, and one validation tool used consistently on both API request and AI response edges. If the model omits `summary` or returns 50 recommendations, validation catches it deterministically.

**Q6. Why background jobs + polling for AI analysis instead of a synchronous endpoint?**
A: Local inference takes 10–60 seconds. A synchronous request risks timeouts and blocks the UX. The job row persists state, so a page refresh resumes polling; the design would survive a switch to WebSockets without changing the data model.

**Q7. How do you prevent the AI from being a security risk?**
A: The model's output is treated as untrusted text: Pydantic-validated, stored, and rendered as plain text — never executed, never used to build commands. The system prompt explicitly forbids executable commands. Uploads are size-capped and text-decoded; the API binds to 127.0.0.1 with no network exposure.

**Q8. Why SQLite instead of Postgres?**
A: Local-first, zero-ops requirement. One file, no daemon, trivially portable. SQLAlchemy abstracts the dialect, so moving to Postgres is a connection-string change if the tool ever grows beyond one machine.

**Q9. Explain your language detection strategy.**
A: Parse-then-label: I try the Python parser, then the JS parser; whichever produces frames wins and sets the language. If neither matches, `detect_language()` scans for signature patterns (`File "...", line N` vs `at ...(file:line:col)`) purely for labeling. Unrecognized logs are stored with `unknown` language and a synthetic frame — data is never lost.

**Q10. How does your categorizer avoid misclassification?**
A: Two-step strategy. First it looks the exception type up in a direct map (`OperationalError` → database, `ModuleNotFoundError` → dependency) — the type is the strongest signal and usually decisive. Only when no type matches does it fall back to word-boundary message rules, so common words like "request" can't trigger a category on their own. It's deterministic, unit-tested, and says `other` rather than guessing.

**Q11. What are the limitations of regex-based stack trace parsing?**
A: Custom formatters, exotic languages (Rust, Go), and minified JS without sourcemaps won't parse into frames. The mitigation is architectural: parsing is best-effort and the raw log is always stored and displayed with syntax highlighting, so a parse failure degrades to "unstructured but visible" rather than data loss.

**Q12. Why did you skip line numbers in the fingerprint's frame signature?**
A: Because editing a file above the error shifts line numbers and would spawn a duplicate group for the same bug. Sentry made the same call. The trade-off is slightly coarser grouping, which I accept because over-splitting is the more annoying failure mode for triage.

**Q13. How do you test something that depends on an LLM?**
A: I test the contract, not the model. The AI module's failure paths (server down, bad JSON, schema violation) are exercised with an unreachable endpoint and asserted to produce the baseline. The happy path was verified once live against the real PolyStrata/Qwen4 endpoint via an end-to-end smoke test, and the response shape is pinned by the Pydantic model.

**Q14. Why TanStack Query instead of Redux or plain fetch?**
A: The app is server-state-heavy: lists, groups, stats, and a pollable job. TanStack Query gives caching, invalidation (`invalidateQueries(['group'])` after a status change), and `refetchInterval` for the job poller out of the box, with far less boilerplate than a Redux slice per resource.

**Q15. How do you handle dark mode?**
A: Tailwind's `dark:` class strategy with a ThemeProvider that persists the choice to localStorage and defaults to the system preference (`prefers-color-scheme`). All colors come from CSS custom-property tokens (shadcn convention), so components never hardcode colors — one token swap flips the whole app. The Shiki highlighter participates via dual-theme CSS variables: both themes are rendered once and `.dark` selects which is visible, so switching themes never re-highlights code.

**Q16. What would you do next with more time?**
A: In priority order: code-split the learn pages and dashboard charts (biggest bundle win), add vitest + React Testing Library for the frontend, extend parsers to Rust/Go, add JSON/CSV export of history, spaced repetition for the practice examples, and a "strict fingerprint" mode that includes more frames. All are listed in `DEVELOPMENT_PROGRESS.md`.

**Q17. Why is the baseline analysis per-category rather than per-exception?**
A: Categories are the stable, tested abstraction (11 vs hundreds of exception types) and produce genuinely useful hints ("check migrations" for database errors). Per-exception baselines would be a maintenance burden with marginal benefit, since the AI handles specifics when available.

**Q18. How do you keep the API safe given there's no auth?**
A: The threat model is explicitly single-user-local: default bind is `127.0.0.1`, the README warns against network exposure, uploads are capped and text-only, and all inputs go through Pydantic validation with length limits (e.g., 200 KB log cap, status enum). No secrets are stored; the only outbound call is to the local inference server.

**Q19. Explain the async job lifecycle end to end.**
A: `POST /api/groups/{fp}/analyze` inserts an `AnalysisJob` (`pending`) and enqueues a `BackgroundTask`, returning the job id immediately. The worker runs the AI call in a thread with a hard timeout, then writes `done` + validated result or `failed` + error, updating the group's cached analysis. The frontend polls every 1.5 s while `pending`/`running`, stops on terminal status, and invalidates the group query so the panel re-renders.

**Q20. If you had to defend one architectural choice hardest, which and why?**
A: The strict separation: deterministic core, AI as a validated, optional, fallback-protected layer. It means the product's value (grouping, triage, history) never depends on model availability or quality, the AI can be swapped or removed without touching the core, and every AI failure mode is a *tested* path with a graceful result rather than an outage. That's what makes "local-first" a real property instead of a marketing word.

**Q21. How do you keep an AI-teaching product from teaching wrong things confidently?**
A: Three guardrails. First, the basics (glossary, category lessons, practice errors) are curated static content — the model never authors them. Second, the prompt forbids inventing facts and requires the model to admit when it can't tell where something happens without the source code; when no source is attached, the UI says so and never claims to know the user's code behavior. Third, AI-suggested causes render as *hypotheses*, visually distinct from what the deterministic parser actually extracted from the log. The student always sees which parts are proven and which are inferred.

---

## 6. Quick facts for recall

- **Stack**: React 18 + TS (strict) + Vite + Tailwind 3.4 + TanStack Query + React Router + Recharts + Shiki (core build, JS regex engine) + sonner ‖ FastAPI + Pydantic v2 + SQLAlchemy 2 + SQLite + httpx ‖ TypeScript VS Code extension (no analysis logic — HTTP client only).
- **Testing**: 58 backend tests (pytest, real tiny HTTP servers for AI), 35 frontend tests (vitest + Testing Library), 41 extension tests (node:test with a vscode stub); ruff lint; GitHub Actions CI runs all three plus production builds and VSIX packaging.
- **Benchmarks**: `benchmarks/` has 186 cases — 21 executable py/js programs plus 165 attributed logs (CPython, MIT parser suites, scenarios, synthetic). The verified deterministic v1.2.0 run: 174/186 detection (0 false positives, 12 false negatives), 135/137 exception parsing, 131/134 categorization, 6/6 declared duplicate groups, 4 reported cross-group collisions, median 0.06 ms. Failures (mostly Python `ExceptionGroup`) are documented. Live AI accuracy is measured separately and was not run for v1.2.0.
- **AI**: PolyStrata `http://localhost:8080/v1`, model `qwen4-35b-a3b-ud-q4_k_xl`, six-question schema (what/where/why/fix/concept/prevent) with beginner/advanced modes; baseline fallback verified via tests.
- **Fingerprint**: `sha256(language|exception|norm_message|frame_sig)[:16]`.
- **Categories**: database, network, configuration, dependency, authentication, type, validation, runtime, resource, syntax, other.
- **Severities**: critical / high / medium / low via deterministic keyword + exception-type rules.
- **Learning content**: 24 glossary terms, per-category lessons, 8 practice errors (5 Python, 3 JavaScript); progress from `LearningEvent` rows only.
- **Endpoints**: events (POST/GET/PATCH/DELETE), upload, groups (list/detail/analyze), analysis jobs (poll), AI health, stats, learn (glossary/categories/examples/example/progress).
- **Safety**: never executes AI output; AI causes labeled as hypotheses; 127.0.0.1-only; text-only uploads; source code capped at 20k chars and local-only; Pydantic on every edge.
