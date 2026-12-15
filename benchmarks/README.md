# Traceback Benchmarks

A reproducible benchmark suite for Traceback's deterministic analysis pipeline.
It runs **real programs** and analyzes **real captured logs**, then scores the
production pipeline against expectations declared independently of Traceback's
parser output. Every reported number comes from an executed run on the machine
recorded in the report; skipped phases say so.

The v1.2.0 dataset has **186 cases**:

- **21 original executable fixtures** (preserved unchanged from the first
  release; kept as historical smoke coverage)
- **165 selected log fixtures** added for v1.2.0:
  - 45 JavaScript/browser/Node captures adapted from two MIT-licensed parser
    test suites (59 captured, 14 exact cross-parser duplicates removed)
  - 74 CPython traceback cases adapted from CPython's `test_traceback.py`
    (196 captured, 74 selected across 13 test classes)
  - 20 real stderr captures reproduced from small scenario programs
  - 26 hand-authored synthetic edge cases (malformed logs, non-errors,
    unsupported languages, chained exceptions, Unicode/path variants,
    duplicate / near-duplicate pairs)

This is a **justified smaller dataset** than the original ~500-case target.
BugsInPy, BugsJS, and PyResBugs were investigated but not imported: they
contain reproducible *bugs* and metadata rather than stack traces, BugsInPy has
no license file, and safely reproducing legacy projects was out of scope. The
sources that were legally reusable and directly relevant (CPython, both MIT
stack-parser suites) plus sandbox reproductions supplied the coverage instead.
Case counts were not inflated with trivial variations.

## Running

```bash
# From the repository root (backend venv required):
backend/.venv/bin/python benchmarks/run_benchmarks.py              # deterministic phases
backend/.venv/bin/python benchmarks/run_benchmarks.py --ai         # + live AI relevance
backend/.venv/bin/python benchmarks/run_benchmarks.py --split holdout
backend/.venv/bin/python benchmarks/run_benchmarks.py --only cpython

# Separate live-AI evaluation of a frozen 40-case subset (own report files):
backend/.venv/bin/python benchmarks/run_ai_benchmarks.py --judge
```

Requirements:

- The backend virtualenv (`backend/.venv`) — the runner imports the real
  `app.parsers`, `app.categorizer`, `app.fingerprint`, and `app.ai` modules.
- `node` on PATH for the original JavaScript executable fixtures (skipped with
  an honest note if missing). The 165 log fixtures need no runtime.
- For `--ai`: a live OpenAI-compatible server at `POLYSTRATA_URL`. If it is
  unreachable, the AI phase is skipped and the report says no AI results are
  claimed. The committed v1.2.0 run did **not** run the live AI phase.

Output for each run, written to `benchmarks/results/`:

- `benchmarks-<UTC timestamp>.csv` — one row per case, all raw fields
- `benchmarks-<UTC timestamp>.json` — machine-readable summary + per-case data
- `benchmarks-<UTC timestamp>.md` — human-readable report

Committed reports are machine-specific snapshots. Re-run to regenerate; **never
copy numbers between machines**.

## Dataset layout and attribution

| Path | Contents |
| --- | --- |
| `fixtures/manifest.json` | Every case: id, runner, log file, expectations, group, split, origin, source attribution |
| `fixtures/python/`, `fixtures/javascript/` | Original 21 executable fixtures (unchanged) |
| `fixtures/logs/` | 165 selected static log fixtures |
| `sources/harness/build-log-fixtures.py` | Deterministic generator for the 165 log fixtures + manifest entries |
| `sources/harness/*.py`, `*.mjs` | Collection/probe scripts (source extraction, ground-truth probes) |
| `sources/mit-dump.json` | 59 captured browser/Node stacks extracted from the two MIT suites |
| `sources/cpython-pool.json` | 196 CPython traceback captures; `probe-cpython.json` holds the 74 selected cases + independent ground truth |
| `sources/scenario-captures.json`, `sources/scenarios/` | 20 real stderr captures and the programs that produced them |
| `sources/synthetic-fixtures.json` | 26 synthetic cases with declared expectations |
| `fixtures/vendor/` | Vendored MIT test data + license texts (attribution evidence) |

### External sources

| Source | License | Commit recorded | Use |
| --- | --- | --- | --- |
| [CPython `Lib/test/test_traceback.py`](https://github.com/python/cpython/blob/main/Lib/test/test_traceback.py) | [PSF License](https://docs.python.org/3/license.html) | `b65e6f78f77843018b29ebd4f790712d0259af75` | 74 traceback fixture texts adapted (paths normalized to `/cpython/...`, test method ids preserved as original case ids) |
| [error-stack-parser](https://github.com/stacktracejs/error-stack-parser) | MIT | `9f33c224b5d7b607755eb277f9d51fcdb7287e24` | Captured stacks adapted; license vendored in `fixtures/vendor/error-stack-parser/` |
| [stacktrace-parser](https://github.com/errwischt/stacktrace-parser) | MIT | `0a602699102176ad3fbb2038de38bb8ac5942f26` | Captured stacks adapted; license vendored in `fixtures/vendor/stacktrace-parser/` |
| Traceback scenario programs | MIT (this repository) | `8547ed91b24abe8a08eabff6f82564f9e3832a5d` | 20 stderr captures reproduced locally from small programs |
| Traceback synthetic fixtures | MIT (this repository) | `8547ed91b24abe8a08eabff6f82564f9e3832a5d` | 26 hand-authored cases |

Every manifest entry carries `origin` (`existing` / `adapted` / `reproduced` /
`synthetic`), `source_name`, `source_url`, `source_commit`, and
`original_case_id`. External logs were kept as parser test data; no personal
data is present in the selected captures.

### Ground truth

Expectations were declared independently of Traceback's predictions:

- **CPython:** first `File`-line basename, final exception line, and File-line
  count were extracted from the raw text by a separate regex probe
  (`sources/harness/probe-cpython.py`). Categories follow the documented
  Traceback taxonomy.
- **MIT suites:** exception type and top-frame file come from the captured
  fixture headers/source data. Captures with no exception header (legacy Opera,
  IE9, Firefox 3–60, Safari 6–9, PhantomJS, React Native production formats)
  are declared `expected_support=false`, `expected_detected=false`: the parser
  must not invent an exception type for them.
- **Scenarios:** ground truth comes from the authored program and its captured
  stderr. The Python `ExceptionGroup` format and the Node `uncaughtException`
  ENOENT format are real, documented-supported error classes that Traceback
  does not yet parse; those cases are declared `expected_detected=true` and
  appear as honest false negatives.
- **Synthetic:** expectations are declared in
  `sources/synthetic-fixtures.json`; `syn-malformed-truncated` is intentionally
  a false negative because the log contains a real `File` frame but is cut off
  before the exception line.

## Metric definitions and denominators

A case is **run** when its log is read / program executes. Every check is only
counted when the manifest declares an expectation for it, so different failure
types are never hidden behind one overall pass rate.

| Metric | Definition | Denominator |
| --- | --- | --- |
| Detection accuracy | parser found an exception type **and** ≥1 frame with file/line | all 186 cases |
| False-positive rate | detected on a case declared `expected_detected=false` | cases declared non-error / unsupported (39) |
| False-negative rate | not detected on a case declared `expected_detected=true` | cases declared to contain an error (147) |
| Parsing (exception type) | exact string match | supported cases with a declared `expected_exception` (137) |
| Language detection | exact match | supported cases (153) |
| Frame extraction | top-frame basename / minimum frame count / at least one frame | supported cases with the corresponding expectation |
| Categorization | exact category match | supported cases with a declared category (134) |
| Duplicate group recall | every declared group shares exactly one fingerprint | declared groups (6) |
| Cross-group collisions | one fingerprint shared by members of different groups | all recognized, supported cases |
| Latency | wall clock of `parse_log` → `categorize` → `compute_fingerprint` only | all 186 cases; nearest-rank P95/P99 |
| Unsupported formats | declared unsupported cases that produce no exception type (graceful miss) | declared unsupported cases (33) |
| Offline fallback | `analyze_with_ai` against a dead endpoint returns `source=baseline` with summary + fix | one probe per run |
| AI relevance (`--ai` only) | expected exception name or a declared keyword appears in summary/what_happened/why | attempted cases with an expected exception |

Duplicate groups must not span the dev/holdout split (related cases are kept
together). Unsupported / unparseable logs are excluded from duplicate
precision because they all collapse onto the same placeholder fingerprint —
that is a fallback artifact, not duplicate detection.

## Split

- **Dev:** 151 cases (including the original 21)
- **Holdout:** 35 of the 165 added cases (21.2%), frozen before the final run

Holdout results are reported separately and were **not** used to tune the
parser before the reported run.

## v1.2.0 verified results

Committed report: `results/benchmarks-20261215-012120.{csv,json,md}`.
Environment: Python 3.14.4, Node v26.13.0, Linux x86_64.
Live AI phase: **not run** (no live AI numbers are claimed).

| Metric | Result |
| --- | --- |
| Cases analyzed | 186 / 186 |
| Error detection | **174/186** (FP 0, FN 12; FN rate 8.16% of 147 expected-error cases) |
| Parsing (exception type) | **135/137** |
| Language detection | 142/153 |
| Categorization | **131/134** |
| Top-frame file | 135/145 |
| Minimum frame count | 114/124 |
| At least one frame | 153/153 |
| Unsupported formats handled gracefully | 33/33 |
| Duplicate groups fully detected | **6/6** |
| Cross-group fingerprint collisions | **4** (documented below) |
| Latency (all cases) | median **0.06 ms**, P95 **0.39 ms**, P99 **0.94 ms**, min 0.02 ms, max 3.93 ms |
| Offline fallback | CLEAN baseline (`source=baseline`, 17.8 ms in-process) |
| Dev split | overall pass 136/151; detection 139/151; median 0.07 ms |
| Holdout split | overall pass 34/35; detection 35/35; median 0.04 ms |

### Known failures (reported, not hidden)

1. **Python `ExceptionGroup` / `+ Exception Group Traceback` format** — 9
   CPython captures and 1 scenario. The parser does not recognize the group
   header, so detection/language/top-frame/frame counts fail. One
   `test_exception_group_context_with_context` case is detected but only its
   final context frame is captured (frame-count failure).
2. **Node `uncaughtException` ENOENT format** (`[Error: ENOENT: ...]` with
   `node:internal/...` context) — 1 scenario; not detected.
3. **Truncated traceback** (`syn-malformed-truncated`) — intentional honest
   false negative: a real `File` frame exists but the exception line is
   missing.
4. **Categorization gaps** — `UnboundLocalError` (2 CPython cases, expected
   `type`, actual `other`) and `UnicodeDecodeError` (1 scenario, expected
   `validation`, actual `other`) are not in the exception-type category map.

### Known fingerprint collision groups

Fingerprints intentionally cover language + exception type + normalized
message + top frame; chained-cause structure and caret position are not inputs.
Four CPython pairs/triples therefore collide:

| Fingerprint | Cases |
| --- | --- |
| `a86c98156fd5261b` | `test_cause`, `test_cause_and_context`, `test_context` (KeyError) |
| `98059d9e193a519d` | `test_caret_for_call`, `test_caret_for_call_unicode` (RuntimeError) |
| `428f6a15403b508f` | `test_caret_for_subscript`, `test_secondary_caret_not_elided` (TypeError) |
| `fe5d7af133be5e01` | `test_caret_for_binary_operators`, `test_specialization_variations` (ZeroDivisionError) |

These are **known limitations**, not declared duplicate groups. They are
reported as cross-group collisions and cause the duplicate-precision check to
fail honestly. They could be separated by adding chain structure or source
location to the fingerprint, at the cost of splitting genuine duplicates.

The 3 declared JavaScript pairs (`mit-ie-10`, `mit-chrome-36`,
`mit-node-spaces`) are intentionally different captures of the same error and
do share one fingerprint.

## Historical results

The original 21-case run remains in `results/benchmarks-20261213-192010.{json,md}`
(21/21 parse, 21/21 categorize, 2/2 groups, 0 collisions, median 0.2 ms, live
AI 18/21 relevant with the local Qwen4 model). It is preserved as historical
context and is not comparable to the v1.2.0 dataset.

## AI methodology (`--ai`, embedded in the deterministic report)

The `--ai` phase inside `run_benchmarks.py` calls `analyze_with_ai` with the
real parsed trace in beginner mode, one request per case with a declared
expected exception. Relevance means the expected exception name
(case-insensitive) or at least one declared keyword appears in `summary` /
`what_happened` / `why`. Fallbacks to the deterministic baseline are counted
separately and never as AI successes. Local LLM output is non-deterministic;
reports record the model and endpoint.

## Live AI evaluation (separate report)

`run_ai_benchmarks.py` is a separate, reproducible evaluation of the live model
on a **frozen 40-case subset** (`sources/ai-selection.json`) of the 186-case
dataset. It exists because the deterministic pipeline and the local model are
different systems with different failure modes; their numbers are never mixed
into one score.

### Selection

The subset was fixed in `sources/ai-selection.json` before any AI output was
seen, using declared rules:

- Python and JavaScript cases from all five origins (executable fixtures,
  reproduced scenarios, CPython captures, MIT parser captures, synthetic logs).
- Coverage of runtime, type, validation, syntax, dependency, network,
  database, configuration, resource, and other categories.
- A balance of beginner, intermediate, and advanced cases. Difficulty is a
  reviewer-assigned complexity label (stack depth, chaining, framework noise,
  multi-error structure), **not** a model output.
- Deliberate inclusion of every known limitation family: `ExceptionGroup`,
  Node `uncaughtException` ENOENT, truncated traceback, unsupported legacy
  formats, the four CPython fingerprint-collision clusters, and the
  categorization gaps.

Resulting composition: 29 Python, 10 JavaScript, 1 unsupported/unknown-language
capture; 14 beginner, 12 intermediate, 14 advanced; 15 reproduced scenarios,
9 CPython captures, 6 synthetic cases, 4 executable fixtures, 4 MIT captures,
and 2 JavaScript executable fixtures. Five cases target a known limitation.

### What is measured

Each case is executed or read through the real parser, then sent through the
real `app.ai.analyze_with_ai` client in beginner mode (one request per case,
temperature 0.2, 1600 max tokens, 60 s hard timeout). Automated checks:

| Check | Definition |
| --- | --- |
| Structured response | `source=ai` and all six educational fields plus summary are present after schema validation |
| Exception named | expected exception string appears in the explanation (only when the manifest declares one) |
| Top file named | expected top-frame basename appears in the explanation |
| Educational completeness | summary ≥20 chars, what-happened ≥40, where ≥10, ≥1 cause, ≥2 fix steps, concept ≥15, ≥1 prevention, ≤500 words |
| Causal hedging | every `why` entry is labelled as a hypothesis or explicit uncertainty (likely / possibly / hypothesis / unknown / not provided …), matching the product's "hypotheses, not facts" rule |
| Grounding proxies | the "where" answer must not cite a file or line number absent from the parsed frames, the log text, or the manifest expectation; narrative file references are flagged too |
| Automated pass | all applicable checks above pass |

A manifest top-file expectation ending in `?` (an upstream capture with an
uncertain name) is checked against the name without the marker; a bare `?`
means "unknown" and is not scored. These are **heuristics, not ground truth**.
A grounding flag shows an unverifiable reference; it does not prove the model
invented a file. A passing case is not proof that the explanation is correct.

The runner also probes the offline fallback in a subprocess pointed at a dead
port, and records the resulting `source`, latency, and whether a complete
baseline analysis was returned.

### Model-based qualitative review (not human review)

`--judge` asks the same local model to score each explanation 1–5 on
correctness, relevance, educational quality, and hallucination risk against the
declared expectations and the raw log. This is **model-based evaluation by the
generator itself**, so it carries self-preference bias and is reported as a
secondary signal only. No human has reviewed these outputs; the report says so
and never labels the scores as human verification.

### v1.2.0 live AI results

Committed report: `results/ai-benchmark-20261215-023302.{csv,json,md}`
(final scoring) with the raw live snapshot in
`results/ai-benchmark-20261215-023046.{csv,json,md}` (the raw run predates the
runner's commit; the final report records the commit containing the scoring
code). The final automated checks were re-scored from the raw responses in the
02:11 UTC run after fixing an uncertainty-phrase matcher; **no new inference
calls were made**, and the report says so. Environment: Python 3.14.4, Node v26.13.0, Linux x86_64.
Model: `qwen4-35b-a3b-ud-q4_k_xl` at `http://localhost:8080/v1`, beginner
mode, 0.2 temperature, 1600 max tokens.

| Metric | Result |
| --- | --- |
| Cases attempted | 40 / 40 |
| Schema-valid AI responses | **40/40** (0 baseline fallbacks) |
| Expected exception named | **37/37** |
| Expected top file named | **36/36** |
| Six-question educational completeness | 38/40 (two exceeded 500 words) |
| Causal claims hedged | **40/40** |
| Cases with grounding-proxy flags | 2 (narrative file references only) |
| Automated pass (all proxies) | **38/40** |
| Live latency (one request per case) | median **15.80 s**, P95 **20.81 s**, P99 **21.18 s** (min 12.81 s, max 21.18 s) |
| Offline fallback (dead endpoint) | clean `source=baseline` with summary + fix, 17.3 ms in-process |

Model-based rubric (same model as generator; **not human review**): 39/40
reviewed, 1 judge parse failure after one retry. Mean correctness **4.49**,
relevance **4.97**, educational quality **4.28**, hallucination risk **1.69**
(1 = none). One case scored hallucination risk 4.

### What passed and what actually failed

The automated proxies passed 38/40. The two failures were **conciseness
only**: `js-type-call` (501 words) and `scenario-uncaught_async` (508 words)
exceeded the 500-word beginner budget; both named the right exception and
file and completed all six questions. Both are reported as failures rather
than being rounded away.

The model-based review still found real defects that the automated proxies do
not catch, which is why it is included:

- Invented stack detail in `py-syntax`, `scenario-type_in_promise`, and
  `scenario-uncaught_async` (an `<anon>` frame or a repeated frame that the
  log does not contain).
- A wrong primary hypothesis for `js-type-call` (an undeclared name would
  raise `ReferenceError`, not `TypeError`), even though the correct cause was
  listed lower.
- For CPython's own test-suite captures, the model sometimes treated
  intentionally raised errors as ordinary application bugs.
- One judge call (`mit-esp-OPERA_854`, an unsupported legacy format) returned
  empty or truncated JSON twice; its scores are missing rather than imputed.

No human has reviewed these outputs. The automated checks are proxies, and
the rubric is a self-review by the same model with self-preference bias.

## Limitations

- The dataset is not a random sample of production software; it mixes upstream
  parser fixtures, canonical CPython formatting tests, small reproduced
  scenarios, and synthetic edge cases. Do not claim universal real-world
  accuracy from these numbers.
- `test_traceback.py` captures are formatting-oriented, not representative
  application bugs; they are excellent for parser edge cases.
- The 27 unsupported legacy browser formats are declared misses. Graceful
  degradation is measured; parsing them is not claimed.
- Only one machine/OS/Python/Node combination is recorded. Re-run elsewhere.
- The four fingerprint collisions and the `ExceptionGroup` / Node ENOENT gaps
  are known and intentionally not concealed.
