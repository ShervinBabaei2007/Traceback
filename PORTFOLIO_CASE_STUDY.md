# Portfolio Case Study — Traceback

> A truthful, self-contained account of what Traceback is, why it exists, how
> it was built, what was actually measured, and what remains unfinished. Every
> number here comes from a committed test run or benchmark report — nothing is
> estimated or invented. Updated 2026-12-15 after the v1.2.0 live-model
> evaluation and Marketplace release.
>
> **Important:** the live-model results are a one-machine snapshot, and the
> quality rubric is a same-model self-review — **not human review**. The
> deterministic pipeline results and the live-AI results are kept separate.

## 0. How to use this document with an AI assistant

This file is written to be pasted into Claude (or another assistant) as the
single source of truth for a portfolio page, resume bullets, interview prep,
architecture explanation, or launch copy.

**Rules the assistant must follow**

- Use only the facts and numbers in this document. Do not invent users,
  downloads, testimonials, adoption, accuracy, or human review.
- Keep three result classes separate:
  1. **Deterministic pipeline** — parsing, categorization, fingerprinting.
  2. **Live local-model run** — one Qwen4 snapshot on one machine.
  3. **Model-based rubric** — the same model scoring its own output.
- Say “measured on one development machine” when quoting latency or AI
  results. The environment was Python 3.14.4, Node v26.13.0, Linux x86_64;
  CI uses Python 3.12 and Node 22.
- Do not describe the rubric as human evaluation. Do not turn “38/40
  automated checks” into “95% accurate” without the context that the two
  misses were length-budget failures.
- Do not claim cross-platform testing, production readiness, or users. Only
  Linux was used for the committed measurements.
- Disclose that the project was built with an AI coding assistant under human
  direction. Do not hide or overstate that assistance.
- If a detail is missing, say so or ask — do not fill the gap.

**Copy-paste prompt**

```text
You are helping me present my project "Traceback" in my software engineering
portfolio. Read the entire case study below and treat it as the only source
of truth. Do not invent users, adoption, testimonials, accuracy, or human
review. Keep deterministic benchmark results separate from the live
local-model results and the same-model rubric. State that measurements are
one-machine snapshots. Prioritize the engineering problem, architecture,
trade-offs, verification, and honest limitations over a feature list.

Produce one of the following (ask me which one if I did not say):
1. A portfolio project page with a title, two-paragraph summary, highlights,
   tech stack, results table, and a "what I'd improve next" section.
2. Three resume bullets grounded only in verified functionality.
3. A five-minute interview walkthrough with likely questions and answers.
4. A launch post that is enthusiastic but factually precise.

Use exact numbers from the document. If you need a detail that is not
present, ask instead of inventing it.
```

## 1. Project fact sheet

| Field | Detail |
| --- | --- |
| Project | **Traceback** — local-first debugging assistant and learning platform |
| One-liner | Parses Python/JavaScript stack traces deterministically, groups duplicates, and explains errors through six educational questions using a local LLM. |
| Role | Creator and primary engineer: requirements, architecture, product decisions, verification, and release. Implementation and tests were drafted with an AI coding assistant under human direction. |
| Backend | Python, FastAPI, SQLAlchemy, SQLite |
| Frontend | React, Vite, TypeScript (strict) |
| Extension | TypeScript VS Code extension; thin HTTP client with no analysis logic |
| AI runtime | Qwen4 35B-A3B (Q4_K_XL) served locally by PolyStrata via an OpenAI-compatible API |
| Interfaces | Web app, backend-free demo build, VS Code extension |
| Verification | **180 automated tests** (76 backend, 49 frontend, 55 extension) plus a **186-case deterministic benchmark** and a **40-case live-model benchmark** |
| Release | **v1.2.0**, published on GitHub and the VS Code Marketplace |
| Repository | <https://github.com/ShervinBabaei2007/Traceback> |
| Marketplace | <https://marketplace.visualstudio.com/items?itemName=ShervinBabaei2007.traceback-debugger> |
| License | MIT |
| Status | Working local-first application. No adoption, download, retention, or testimonial metrics are tracked or claimed. |

## 2. The problem: errors are where beginners quit

Stack traces are the first wall every programming student hits. A Python
traceback is a wall of file paths and an exception name; a JavaScript error is
often a single cryptic line. Beginners can typically answer *what* the error
is called, but not:

- **where** it actually originated (the top frame is buried under framework
  code),
- **why** it happened in terms they understand,
- **how** to fix it without copy-pasting someone else's answer,
- and whether the error they are seeing is the *same* one a classmate saw.

Cloud AI tools can explain errors, but they require pasting logs — and often
source code — into a third-party server. For students working on private or
university-held code, that is a real barrier, and it teaches the wrong habit:
that debugging means uploading your work.

## 3. What Traceback is and why it exists

Traceback is a **local-first debugging assistant and learning platform**. It
ingests error logs, parses and groups them deterministically, and — when the
user asks — explains them with a **local** language model (Qwen4 served by
PolyStrata's OpenAI-compatible API). Parsing, grouping, storage, and inference
all stay on the machine: no telemetry, no cloud account.

The educational layer is the point, not a garnish. Every AI analysis is framed
as six questions — *What happened? Where? Why? How do I fix it? What concept
should I learn? How do I prevent it?* — with a beginner-friendly mode by
default. The app also ships a glossary (24 terms), category lessons, and 8
practice errors with progressive hints.

**v1.2.0 added** an optional **guided mode** (off by default) that turns an
analysis into hints and questions while always allowing the user to skip
straight to the solution. It also added a separate live-model benchmark and a
Marketplace release; the benchmark is documented in section 10.

**Feedback-driven, not community-coded:** after the public release, feedback
on Reddit — a product designer asked how the product stops people from
skipping explanations, and another commenter asked for more than 21 benchmark
cases plus raw CSV data — was recorded as GitHub issues #1 and #2 and drove
this release. No external code contributions are claimed.

**Intended impact (intent, not outcome):** help beginner CS students build a
mental model of stack traces instead of memorizing fixes, and give them an AI
debugging experience that respects privacy. No user studies, download counts,
retention metrics, or testimonials are claimed.

## 4. Architecture

Three processes on one machine (full diagrams in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- **Backend** — FastAPI + SQLAlchemy + SQLite. The deterministic pipeline
  (`parsers.py` → `categorizer.py` → `fingerprint.py`) runs on every ingested
  log *before* any AI is involved. AI explanations are cached per fingerprint
  group and produced by async background jobs; the UI polls, so no request
  blocks for the model.
- **Frontend** — React + Vite + TypeScript (strict). Analyze, history, groups,
  dashboard, and learn pages; light/dark themes; accessible components.
- **VS Code extension** — TypeScript, a thin HTTP client of the backend. It
  contains **zero analysis logic**: one implementation of
  parsing/categorizing/fingerprinting serves the web app, the extension, and
  the benchmarks.

A second build variant, the **public demo**, runs the whole UI in the browser
with no backend. Its example analyses are generated by the *real* backend
pipeline (`frontend/scripts/generate_demo_data.py`) and frozen into a
generated TypeScript file. The demo cannot drift from the truth and is never
hand-edited.

Data flow:

```text
raw log → parse → categorize → fingerprint → SQLite
                                              │
                                   user asks for AI analysis
                                              ▼
                              async job → local OpenAI-compatible model
                                              ▼
                         JSON repair → Pydantic validation → explanation
                                              │
                              invalid / timeout / offline
                                              ▼
                                labeled deterministic baseline
```

## 5. Deterministic core + AI layer

The core design rule: **the AI explains; it never decides.**

1. **Parsing** (regex-based, no code execution): language detection,
   exception type, message, and stack frames for Python tracebacks and
   JavaScript/TypeScript/Node stack traces. Unstructured logs fall back to
   safe storage instead of failing.
2. **Categorization**: exception-type lookup first, then word-boundary message
   rules → 11 categories (database, network, configuration, dependency, …).
3. **Fingerprinting**: `sha256(language | exception | normalized message |
   basename:function)[:16]`. Message normalization shortens paths, hex
   addresses, UUIDs, and long digit runs, so *the same error seen on two
   machines* fingerprints identically. Grouping is reproducible and testable
   without any model.
4. **AI layer**: an OpenAI-compatible client with a six-question prompt
   (beginner/advanced), JSON extraction with truncation repair, and **Pydantic
   schema validation on every response**. Malformed, truncated, or
   schema-violating output — or an unreachable server — falls back to a
   deterministic baseline built from the knowledge base. AI output is rendered
   as text, labeled as a hypothesis, and **never executed**.

A connection test (`/api/ai/health`) reports *why* a server is unreachable
(not running / wrong URL / timeout / not OpenAI-compatible) and whether the
configured model is actually served, with fix-it hints.

**Evaluation is deliberately split.** The deterministic benchmark measures
parsing, categorization, fingerprinting, and graceful handling without any
model. A separate runner measures the real local model on a frozen subset.
Their numbers are never blended, and the AI report labels the quality rubric
as model-based rather than human.

## 6. Technical challenges and how they were solved

- **LLMs return broken JSON.** Local models truncate mid-JSON under load.
  Solution: extract the JSON block, attempt a bounded repair for truncation,
  validate against a Pydantic schema, and fall back to the baseline on any
  failure. The user always gets *something* useful, clearly labeled.
- **AI calls take 15–60 seconds.** Solution: async analysis jobs
  (`202 Accepted` + polling) so no request blocks; a hard timeout from
  `AI_TIMEOUT_SECONDS` bounds every call. The measured live run had a median
  of 15.8 s per request.
- **Testing code that imports `vscode`.** The extension's sidebar/diagnostics
  modules cannot run outside VS Code. Solution: a minimal runtime stub at
  `extension/test/stubs/vscode/`, copied into the test output tree, plus typed
  accessors — **55 tests** run under plain `node --test`.
- **jsdom and `localStorage`.** Node 22+'s experimental storage getter
  shadows jsdom's, leaving `localStorage` undefined in tests. Solution: an
  in-memory Storage polyfill in the test setup — found by the tests, fixed
  once, documented.
- **Keeping demo data truthful.** Hand-written demo analyses would drift from
  real behavior. Solution: a generator that runs the actual backend and
  freezes the output; CI builds the demo so regressions surface.
- **Testing the offline path.** Backend config is read at import time, so the
  live process cannot be re-pointed at a dead server. Solution: the benchmark
  runs the offline check in a subprocess with `POLYSTRATA_URL` set to a dead
  port.
- **Benchmark contamination.** Choosing cases after seeing model output would
  bias the result. The 40-case selection is committed as
  `benchmarks/sources/ai-selection.json`; its header states that it was fixed
  before any AI output was seen, and difficulty labels are reviewer-assigned,
  not model output.
- **A check matcher that was too strict.** The first scoring pass did not
  recognize uncertainty phrases such as “Possible:” as hedging. Solution:
  fix the matcher, then re-score the *stored* model responses with
  `--rescore` — no new inference calls. The final report records both the raw
  run commit and the scoring commit, so provenance is unambiguous.
- **Publishing without stored credentials.** Solution: a tag-triggered GitHub
  Actions workflow verifies the tag against `extension/package.json`, runs
  tests, publishes with `vsce publish --oidc`, and attaches the VSIX to the
  GitHub release. v1.2.0 shipped this way.

## 7. VS Code extension and Marketplace release

The extension (`extension/`, MIT) delivers: a sidebar with recent errors and a
connection indicator; commands to analyze the selection, a pasted log, or a
log file; **Problems-panel integration** (parsed errors appear with the
explanation as the message); context-menu actions; progressive hints and
concept explanations; beginner/advanced modes; error history; and an
onboarding flow. Two safety decisions matter:

- The webview renders **all** content via `textContent` under a strict
  Content-Security-Policy — no backend HTML is ever injected.
- File/line navigation only opens files **inside the workspace**, and
  source-code attachment is opt-in; nothing is sent automatically.

It packages as an installable VSIX and is published on the VS Code
Marketplace as **Traceback Debugger**
(`ShervinBabaei2007.traceback-debugger`). **v1.2.0 is live** (published
2026-12-15), with a matching GitHub release and VSIX; the Marketplace version
was confirmed through the Marketplace API after propagation.

## 8. Local-first privacy decisions

- The API binds to `127.0.0.1` and has **no authentication** — single user,
  single machine. SECURITY.md says plainly: do not expose it.
- The only outbound HTTP request is to the user's own inference server.
- Uploads are size-capped (5 MB files, 500k-character pastes, 20k characters
  of attached source), decoded as text only, and stored locally in SQLite.
- Prompt-injection hardening: log content is treated as untrusted data in
  prompts; the system prompt restricts the model to information present in
  the log.
- The trade-off is explicit: no auth means no multi-user or network deployment
  without added infrastructure. That is a scope decision, not an oversight.

## 9. Testing methodology

| Layer | Tooling | Count |
| --- | --- | --- |
| Backend (pipeline, API, AI validation, injection, offline, benchmark contract) | pytest + real tiny HTTP servers | **76** |
| Frontend (components, pages, demo, guided flow) | vitest + React Testing Library + jsdom | **49** |
| Extension (pure modules + vscode-stubbed modules) | node:test | **55** |
| **Total automated tests** | | **180** |
| Deterministic pipeline quality | 186 fixtures, CSV/JSON/Markdown reports | **186 cases** |
| Live-model evaluation | frozen 40-case subset + same-model rubric | **40 cases** |

CI (GitHub Actions) runs the three suites plus ruff lint/format checks,
frontend typechecks, production builds (app + demo), and VSIX packaging. The
current local runs are **76 backend**, **49 frontend**, and **55 extension**
tests passing, with ruff clean.

AI-server tests use **real** local HTTP servers rather than mocks, so
connection refusals, timeouts, protocol mismatches, and malformed responses are
exercised end-to-end. Backend tests cover malicious inputs, prompt injection,
schema violations, truncation, and offline behavior.

The deterministic benchmark keeps a **151/35 dev/holdout split**: 35 cases were
frozen and not used while tuning. Each case declares its own expectations
independently of the parser, and every run writes per-case CSV in addition to
JSON and Markdown.

The live-model runner:

1. loads the frozen selection,
2. runs each fixture through the real parser and `app.ai.analyze_with_ai`,
3. validates the response schema,
4. checks exception naming, top-file naming, six-question completeness,
   causal hedging, and grounding proxies,
5. records latency and an offline fallback probe,
6. optionally asks the **same model** for a 1–5 rubric score.

The rubric is explicitly a model-based self-review with self-preference bias.
It is included because it catches defects the automated heuristics miss — not
as a substitute for human evaluation.

## 10. Measured benchmark results

Both reports were produced on the same development machine: Python 3.14.4,
Node v26.13.0, Linux x86_64.

### 10.1 Deterministic pipeline

Source: `benchmarks/results/benchmarks-20261215-012120.{csv,json,md}`.

| Metric | Result |
| --- | --- |
| Dataset | **186 cases** — 21 executable programs, 74 CPython traceback tests, 45 MIT-licensed browser/Node captures, 20 reproduced scenarios, 26 synthetic edge cases |
| Error detection | **174/186** (0 false positives, 12 false negatives) |
| Parsing (exception type) | **135/137** |
| Categorization | **131/134** |
| Top-frame file | **135/145** |
| Language detection | **142/153** |
| Duplicate groups fully detected | **6/6** |
| Cross-group fingerprint collisions | **4** (documented CPython collisions) |
| Unsupported legacy formats | **33/33** rejected gracefully |
| Pipeline latency (parse + categorize + fingerprint) | median **0.06 ms**, P95 **0.39 ms**, P99 **0.94 ms** |
| Holdout (35 frozen cases) | detection **35/35**, overall pass **34/35** |
| Offline fallback | clean deterministic baseline, 17.8 ms in-process |

The 12 false negatives are disclosed, not hidden: 10 Python `ExceptionGroup`
captures (a real format Traceback does not parse yet), 1 Node
`uncaughtException` ENOENT capture, and 1 intentionally truncated log. The
four collisions come from CPython pairs that differ only in chain structure or
caret position, which the fingerprint intentionally ignores.
`UnboundLocalError` and `UnicodeDecodeError` are also miscategorized in three
cases (reported as `other`).

### 10.2 Live local-model evaluation

Source: `benchmarks/results/ai-benchmark-20261215-023401.{csv,json,md}` (final
scoring) with the raw snapshot in
`ai-benchmark-20261215-023046.{csv,json,md}`. The final checks were re-scored
from the stored raw responses after a matcher fix; **no new inference calls
were made**.

**Configuration:** `qwen4-35b-a3b-ud-q4_k_xl` at
`http://localhost:8080/v1`, beginner mode, temperature 0.2, 1600 max tokens,
one request per case.

**Frozen selection:** 40 cases — 29 Python, 10 JavaScript, 1 unsupported /
unknown-language capture; 14 beginner, 12 intermediate, 14 advanced. Five
cases deliberately target known parser limitations (two `ExceptionGroup`
captures, the Node ENOENT capture, an intentionally truncated log, and an
unsupported legacy format); one more covers a known categorization gap, and
three are fingerprint-collision clusters.

| Metric | Result |
| --- | --- |
| Schema-valid responses | **40/40** (0 baseline fallbacks) |
| Expected exception named | **37/37** |
| Expected top file named | **36/36** |
| Six-question educational completeness | **38/40** |
| Causal claims hedged | **40/40** |
| Cases with grounding-proxy flags | 2 (narrative references only) |
| Automated pass (all heuristic checks) | **38/40** |
| Latency (one request per case) | median **15.80 s**, P95 **20.81 s**, P99 **21.18 s** |
| Offline fallback (dead endpoint) | clean `source=baseline` with summary + fix, 17.7 ms in-process |
| Model-based rubric reviewed | **39/40** (1 judge parse failure after one retry) |
| Mean correctness / relevance / education / hallucination risk | **4.49 / 4.97 / 4.28 / 1.69** (risk: 1 = none) |

### 10.3 What actually failed

The two automated failures were **conciseness only**:

- `js-type-call` — 501 words.
- `scenario-uncaught_async` — 508 words.

Both exceeded the 500-word beginner budget; both named the right exception and
completed all six questions, and `js-type-call` also named the expected top
file. They are reported as failures rather than rounded away.

The model-based review found defects the automated proxies do not catch:

- Invented an `<anon>` stack frame not present in the log in five cases:
  `py-syntax`, `scenario-type_in_promise`, `scenario-uncaught_async`,
  `cpython-TracebackCases.test_bad_indentation`, and
  `cpython-CExcReportingTests.test_exception_group_basic`. The promise case
  also invented a repeated frame.
- A wrong primary hypothesis for `js-type-call`: an undeclared name would
  raise `ReferenceError`, not `TypeError`, although the correct cause was
  listed lower.
- For CPython's own test-suite captures, the model sometimes treated
  intentionally raised errors as ordinary application bugs.
- One judge call (`mit-esp-OPERA_854`, an unsupported legacy format) returned
  empty or truncated JSON twice; its scores are **missing**, not imputed.

No human has reviewed these outputs.

### 10.4 What these results do not prove

- **The live run is one snapshot**, not a general accuracy guarantee. Local
  model output is non-deterministic across sampling, hardware, and versions.
- **The rubric is self-review.** The same model generated and scored the
  answers, so it carries self-preference bias. It is not human evaluation.
- **The automated checks are proxies.** They check schema validity, naming,
  completeness, hedging, and grounding heuristics — not factual truth.
- **The dataset has known gaps** (12 false negatives, 4 collisions, 33
  unsupported legacy formats). They are reported rather than removed.
- **No user study or adoption evidence exists.** The educational impact is an
  intended outcome, not a measured one.

## 11. Design decisions and trade-offs

- **Regex parsers, not execution.** Safe (never runs user code) and covers
  common formats; exotic formats degrade to unstructured storage. An
  execution-based approach was rejected on safety grounds.
- **Extension reuses the backend** instead of duplicating logic in TypeScript.
  Cost: the extension needs the backend running. Benefit: one codebase to fix,
  and identical behavior everywhere.
- **Groups derived from events** (no groups table). Saves a sync problem at
  local scale; would need indexing if event counts grew far beyond local use.
- **Baseline fallback, not silent retries.** Predictable beats clever: the
  user always sees a labeled explanation and a hint about the server.
- **Conservative fingerprinting.** Tuned toward “never miss a duplicate” over
  “never over-merge.” The known cost is four documented cross-group
  collisions in the benchmark.
- **Separate AI report.** Deterministic numbers stay authoritative; live-model
  numbers never get blended into them.
- **Frozen AI selection.** The selection file records that the 40 cases were
  fixed before outputs were seen, and difficulty labels are reviewer-assigned.
  The report preserves both the raw-run and scoring commits.
- **Re-score instead of re-run** when a check matcher changes. The raw model
  responses are preserved, the scoring code is recorded, and no new inference
  is implied.
- **OIDC release, no stored secret.** The tag workflow verifies the version,
  tests, publishes, and creates the release with the VSIX attached.

## 12. Known limitations and future work

Honest gaps (also in CHANGELOG/README):

- Parser coverage is common-format Python/JS/Node only (no Rust/Go/minified).
- Python `ExceptionGroup` and Node `uncaughtException` ENOENT are not parsed;
  both appear in the false-negative set.
- Four CPython fingerprint collisions remain because chain structure and caret
  position are not fingerprint inputs.
- 27 legacy browser/runtime formats from the MIT corpus are declared
  unsupported (33 unsupported cases overall, all handled gracefully).
- The live-model results are one local snapshot; no human review, no
  cross-machine reproducibility claim.
- Two live answers exceeded the 500-word budget; the rubric found invented
  `<anon>` frame details in five cases and one wrong primary cause.
- No history export, no diffing between re-analyses, no per-user accounts.
- Ollama/LM Studio/llama.cpp support is *expected* compatibility, not verified;
  only PolyStrata + Qwen4 was live-tested.
- Windows setup scripts were written but not runtime-tested during
  development.
- The main frontend bundle still triggers a size warning; learn pages could
  be code-split.
- No adoption, download, retention, or user-study metrics are claimed.

Future improvements, in the order I would tackle them: a strict fingerprint
mode (more frames in the hash), `ExceptionGroup` and Node ENOENT parsing,
JSON/CSV export, bundle code-splitting, a human evaluation of AI output, a
Windows/macOS CI matrix, and a verified pass over the other inference
providers.

## 13. How AI was used (accurate attribution)

Traceback was built **with an AI coding assistant** (an agentic coding tool
operating under human direction). The author set the requirements,
architecture, product decisions, benchmark criteria, and release scope; the
AI assistant drafted and refactored code, tests, and documentation under that
direction. The author reviewed the work and authorized the release. Every
measured claim above is backed by committed tests, lint, CI, or benchmark
reports — the AI assistance changed *who typed*, not *what was verified*.

The live-model benchmark follows the same principle: the product treats model
output as a labeled hypothesis, and the portfolio treats the model-based
rubric as self-review rather than human truth.

## 14. Portfolio-ready summaries

### 14.1 Short version

Traceback is a local-first debugging assistant and learning platform for
beginner programmers. It parses Python and JavaScript stack traces
deterministically, categorizes errors, groups duplicates with a SHA-256
fingerprint, and uses a local Qwen4 model to explain failures through six
educational questions. The AI never decides: parsing and grouping are
deterministic, model output is schema-validated, and a dead or malformed AI
server falls back to a labeled baseline analysis. Traceback ships as a
React/TypeScript web app, a FastAPI backend, and a VS Code extension published
on the Marketplace. It is validated by 180 automated tests and a reproducible
186-case benchmark (174/186 detection, 135/137 exception parsing, 6/6
duplicate groups, median 0.06 ms). A separate 40-case live-model run produced
40/40 schema-valid explanations, named 37/37 expected exceptions, and passed
38/40 automated checks on one local machine. Built with an AI coding assistant
under human direction; every claim traces to committed tests, CI, or reports.

### 14.2 Longer version

Traceback is a local-first debugging assistant and learning platform for
beginner programmers. The problem is not that errors are hard to find; it is
that a stack trace answers “what” but not “where, why, how do I fix it, what
concept should I learn, and how do I prevent it.” Cloud AI tools can explain
errors, but they require uploading logs and often source code. Traceback keeps
the whole loop local: a FastAPI/SQLite backend parses Python and JavaScript
traces, categorizes errors, and groups duplicates with a SHA-256 fingerprint; a
React/TypeScript web app and a VS Code extension expose the same analysis.
Only when the user asks does a local Qwen4 model generate a six-question
explanation. The AI explains, it never decides: deterministic code handles
parsing and grouping, every model response is Pydantic-validated, and a dead
or malformed server falls back to a labeled baseline. Engineering work
included async job handling for 15–60-second inference, prompt-injection
hardening, workspace-contained file navigation, and a demo generated by the
real pipeline. Verification is reproducible: 180 automated tests, a 186-case
benchmark (174/186 detection, 135/137 parsing, 131/134 categorization, 6/6
duplicate groups, median 0.06 ms), and a separate 40-case live-model run
(40/40 schema-valid, 37/37 exceptions, 36/36 top files, 38/40 automated
checks, median 15.8 s). The live run is a one-machine snapshot, and its rubric
is a same-model self-review, not human evaluation. v1.2.0 is published on the
VS Code Marketplace.

## 15. Resume bullets (verified functionality only)

1. Built **Traceback**, a local-first debugging assistant and learning
   platform (FastAPI + React/TypeScript + a TypeScript VS Code extension) that
   parses and groups Python/JavaScript stack traces deterministically and
   explains errors in plain English using a local LLM — no log data leaves the
   machine.
2. Designed a SHA-256 fingerprinting pipeline that matched **6/6** declared
   duplicate groups across machines, with **4 documented cross-group
   collisions**, validated by a reproducible **186-case** benchmark
   (**174/186** detection, **135/137** exception parsing, **131/134**
   categorization, median **0.06 ms**).
3. Integrated a local OpenAI-compatible inference server with Pydantic schema
   validation, async job processing, and a deterministic fallback: malformed
   model output or a dead server degrades to a labeled baseline analysis
   instead of failing.
4. Evaluated the real local Qwen4 model on a frozen **40-case** subset:
   **40/40** schema-valid responses, **37/37** expected exceptions, **36/36**
   expected top files, **38/40** automated checks, median **15.8 s** per
   request, and a labeled same-model rubric (**not human review**).
5. Shipped **v1.2.0** to the VS Code Marketplace and GitHub releases, backed
   by **180 automated tests**, CI for backend/frontend/extension, and
   committed CSV/JSON/Markdown benchmark reports.

## 16. Interview walkthrough: questions and accurate answers

**STAR outline (about 60 seconds)**

- **Situation:** beginner programmers can read an exception name but not the
  frames, cause, fix, or duplicate history; cloud AI tools require uploading
  private logs.
- **Task:** build a local-first tool that explains errors educationally
  without letting the model become the source of truth.
- **Action:** deterministic parse → categorize → fingerprint pipeline; local
  Qwen4 with schema validation, async jobs, and baseline fallback; web app,
  demo, and VS Code extension on one backend; reproducible benchmarks and
  release automation.
- **Result:** 180 automated tests; 186-case benchmark with 174/186 detection,
  135/137 parsing, 6/6 duplicate groups, median 0.06 ms; 40-case live run with
  40/40 schema-valid answers, 37/37 expected exceptions, 36/36 top files,
  38/40 automated checks, median 15.8 s; v1.2.0 live on the Marketplace.

**“What is Traceback?”**

A local-first debugging assistant and learning platform. It parses a stack
trace deterministically, groups duplicates, and uses a local model to explain
the error through six educational questions. The web app, demo, and VS Code
extension all use the same backend.

**“Why local-first?”**

Privacy and habit formation. Students often work on private or university-held
code; asking them to upload logs teaches the wrong debugging habit. Everything
runs on their machine, and the only outbound request is to their own inference
server.

**“How does duplicate grouping work?”**

A SHA-256 fingerprint over language, exception type, a normalized message, and
the top frame's basename and function. Normalization removes paths, hex
addresses, UUIDs, and long digit runs. The benchmark matched all 6 declared
groups, but there are 4 documented cross-group collisions where different
CPython errors share the same fingerprint inputs.

**“How do you test a system with an LLM in it?”**

In layers. Deterministic parsing, categorization, and fingerprinting have
their own 186-case benchmark. The AI layer is tested with real local HTTP
servers for schema violations, truncation, timeouts, and offline fallback. The
live model is measured separately on a frozen 40-case subset, and the rubric
is labeled model-based, not human review.

**“What did the live benchmark actually show?”**

On one machine, 40/40 responses were schema-valid with zero fallbacks; 37/37
expected exceptions and 36/36 expected top files were named; 38/40 automated
checks passed. Both check failures were answers over the 500-word beginner
budget, not naming or completeness failures; the rubric separately found a
wrong primary cause in one of those cases. Median latency was 15.8 seconds.

**“What failed, and what did you do about it?”**

The rubric found invented `<anon>` frame details in five cases and a wrong
primary cause in one. One judge call returned unparseable JSON twice and is reported
as missing rather than imputed. I also found a scoring matcher that did not
recognize “Possible:” as hedging; I fixed the matcher and re-scored the stored
responses without making new model calls.

**“What was the hardest engineering problem?”**

Keeping the AI useful without letting it become the source of truth. The model
can be slow and can return broken JSON. The solution was deterministic
parsing/grouping, async jobs with a hard timeout, schema validation, and a
labeled baseline fallback. The product promise is “you always get something
useful,” not “the model is always right.”

**“What would you improve next?”**

A strict fingerprint mode, `ExceptionGroup` and Node ENOENT parsing, export,
bundle splitting, a human evaluation of AI output, a Windows/macOS CI matrix,
and verified support for other inference providers.

**“How was AI used in building this?”**

As an implementation assistant under human direction. I set the requirements,
architecture, product decisions, benchmark criteria, and release scope; the
assistant drafted code, tests, and docs. Verification is independent: tests,
CI, and committed reports. The AI assistance changed who typed, not what was
verified.

## 17. LinkedIn launch post

> 🚀 **Traceback v1.2.0 is live** — an open-source, local-first debugging
> assistant and learning platform for beginner CS students, now on the VS Code
> Marketplace.
>
> Paste a Python or JavaScript error, and Traceback parses the stack trace,
> categorizes it, and groups duplicates with a deterministic fingerprint — then
> explains what happened, why, and how to fix it using a **local** Qwen4 model.
> Your logs and code never leave your machine: no cloud, no telemetry, no
> account.
>
> What's inside:
> 🔍 Deterministic parse → categorize → fingerprint pipeline (the AI explains;
> it never decides)
> 🎓 Six-question educational analyses, a 24-term glossary, and 8 practice
> errors with progressive hints
> 🧭 Optional guided mode that never blocks the answer
> 🧩 A VS Code extension with Problems-panel integration
> 🧪 **180 automated tests** + a **186-case** benchmark with committed CSV,
> JSON, and Markdown results (174/186 detection, 135/137 parsing, 131/134
> categorization, median 0.06 ms on my dev machine)
> 🤖 A separate **40-case live-model** evaluation: 40/40 schema-valid, 37/37
> expected exceptions, 36/36 top files, 38/40 automated checks, median 15.8 s
> — a one-machine snapshot, with a same-model rubric clearly labeled as
> **not human review**
> 🌐 A backend-free public demo build you can run locally
>
> Built with an AI coding assistant under human direction — and held to the
> same standard the product holds AI to: every claim is backed by a committed
> test or benchmark report.
>
> Feedback and contributions welcome! Repo:
> https://github.com/ShervinBabaei2007/Traceback
>
> #OpenSource #LocalAI #Debugging #ComputerScienceEducation #VSCode
> #Extensions #TypeScript #Python #React

## 18. Demo video script (60–90 seconds)

**0:00–0:10 — The problem**
*(On screen: a raw Python traceback in an editor, then a blank cloud-AI form.)*
VO: “Every programming student hits this wall: an error message that answers
almost none of the questions that matter. And the AI tools that can explain it
want your code.”

**0:10–0:25 — What Traceback is**
*(Screen: Traceback landing page or demo, then the Analyze page.)*
VO: “This is Traceback — a local-first debugging assistant and learning
platform. Paste an error, and it parses the stack trace, categorizes it, and
groups duplicates — all deterministically, all on your machine.”

**0:25–0:45 — The analysis**
*(Screen: paste a ZeroDivisionError log → group page → click Analyze →
six-question panel fills in; beginner mode.)*
VO: “The explanation is framed as six learning questions: what happened,
where, why, how to fix it, what concept to learn, and how to prevent it.
Beginner mode by default — it teaches debugging instead of just handing over
an answer.”

**0:45–1:00 — Duplicate grouping + honesty**
*(Screen: two nearly identical logs landing in one group; then the AI-server
card showing baseline fallback with the server off.)*
VO: “The same error from two machines fingerprints into one group. And if the
local AI server is down, Traceback doesn't fail — it falls back to a
clearly-labeled deterministic explanation.”

**1:00–1:15 — VS Code extension**
*(Screen: extension sidebar, Problems panel entry, click-to-navigate.)*
VO: “There's also a VS Code extension: analyze your selection, see
explanations in the Problems panel, and jump safely to the failing line.”

**1:15–1:30 — Close**
*(Screen: repo page, benchmark table from the README.)*
VO: “Traceback is open source, tested with 180 automated tests, a 186-case
benchmark suite with raw CSV results, and a separate live-model evaluation.
The repo is in the description — feedback welcome.”

*(Total ≈ 85 seconds at a normal speaking pace.)*

## 19. Canonical links and reproduction commands

**Links**

- Repository: <https://github.com/ShervinBabaei2007/Traceback>
- Marketplace: <https://marketplace.visualstudio.com/items?itemName=ShervinBabaei2007.traceback-debugger>
- v1.2.0 release: <https://github.com/ShervinBabaei2007/Traceback/releases/tag/v1.2.0>
- Benchmark methodology: [benchmarks/README.md](benchmarks/README.md)
- Deterministic report: `benchmarks/results/benchmarks-20261215-012120.{csv,json,md}`
- Live AI report: `benchmarks/results/ai-benchmark-20261215-023401.{csv,json,md}`
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Security model: [SECURITY.md](SECURITY.md)

**Commands**

```bash
# Run the app locally
./run-dev.sh

# Backend tests + lint
(cd backend && .venv/bin/python -m pytest tests/ -q)
(cd backend && .venv/bin/python -m ruff check app tests)

# Frontend tests
(cd frontend && npm test)

# Extension tests
(cd extension && npm test)

# Deterministic benchmark
backend/.venv/bin/python benchmarks/run_benchmarks.py

# Live-model benchmark (requires PolyStrata at http://localhost:8080/v1)
backend/.venv/bin/python benchmarks/run_ai_benchmarks.py --judge

# Re-score a stored raw AI report without new inference
backend/.venv/bin/python benchmarks/run_ai_benchmarks.py \
  --rescore benchmarks/results/ai-benchmark-20261215-023046.json
```
