# Traceback Benchmarks

A reproducible benchmark suite that measures how well Traceback's analysis
pipeline actually works, using **deliberately broken Python and JavaScript
programs** as fixtures. The runner executes each broken program, captures its
**real** traceback from stderr, and measures the production pipeline against
expectations declared in a manifest. Nothing is hand-written or fabricated:
if a phase cannot run, the report says so explicitly.

## Running

```bash
# From the repository root (backend venv required):
backend/.venv/bin/python benchmarks/run_benchmarks.py          # deterministic phases
backend/.venv/bin/python benchmarks/run_benchmarks.py --ai     # + live AI accuracy
backend/.venv/bin/python benchmarks/run_benchmarks.py --only js  # filter by fixture id
```

Requirements:

- The backend virtualenv (`backend/.venv`) — the runner imports the real
  `app.parsers`, `app.categorizer`, `app.fingerprint`, and `app.ai` modules.
- `node` on PATH for the JavaScript fixtures (skipped with an honest note if
  missing).
- For `--ai`: a live OpenAI-compatible server at `POLYSTRATA_URL` (default
  `http://localhost:8080/v1`). If it is unreachable, the AI phase is skipped
  and the report states that no AI results are claimed.

Output: a timestamped JSON + Markdown pair in `benchmarks/results/`, plus a
summary on stdout. Committed reports are machine-specific snapshots; re-run
to regenerate for your own machine. **Never copy numbers between machines.**

## Fixtures

`fixtures/manifest.json` declares every fixture: the program to run, the
expected exception, expected category, expected top-frame file, duplicate
group, and AI relevance keywords. Each fixture is a small program with one
clear bug:

| Area | Fixtures |
| --- | --- |
| Python | zero division, NameError, type concat, int("abc"), index out of range, missing key, None attribute, missing file, missing module, syntax error, recursion limit, failed assertion |
| JavaScript | undefined variable, null property access, calling a non-function, unterminated string, stack overflow |
| Duplicates | the same error in two/three directories with different variable names — these **must** fingerprint identically; different errors **must never** collide |

## Evaluation criteria

All criteria are per-fixture and deterministic (except AI, which is
non-deterministic by nature and reported as-is).

1. **Parsing accuracy** — a fixture passes when `parse_log` detects the
   expected language, extracts the exact expected exception type, and finds
   at least one frame with a file and line number. Top-frame *file* detection
   (basename match) is reported separately.
2. **Categorization accuracy** — `categorize(parsed)` must equal the manifest's
   `expected_category` (e.g. `ZeroDivisionError` → `runtime`).
3. **Duplicate detection** — two checks:
   - *Group recall*: every declared duplicate group must produce exactly one
     shared fingerprint across all its members.
   - *Precision*: no two fixtures from different groups may share a
     fingerprint (cross-group collisions must be 0).
4. **Pipeline latency** — wall-clock time of parse + categorize + fingerprint
   per fixture; reported as min/median/mean/max. This is the deterministic
   path only and does not include AI time.
5. **AI diagnostic accuracy** (`--ai` only) — for each fixture,
   `analyze_with_ai` is called with the real parsed data (beginner mode).
   An AI response counts as *relevant* when the expected exception name (case
   insensitive) or at least one fixture keyword appears in
   `summary` / `what_happened` / `why`. Responses that fall back to the
   deterministic baseline are counted separately and never as AI successes.
6. **Offline behavior** — always runs. `analyze_with_ai` is executed in a
   subprocess with `POLYSTRATA_URL` pointed at a dead endpoint (port 9).
   The phase passes only when the call returns cleanly with
   `source == "baseline"`, a non-empty summary, and a fix section — i.e. an
   unreachable server degrades gracefully instead of raising.

## Honesty policy

- Results come only from actually executed runs on the declared machine.
- Skipped phases (no node, no AI server) are labeled as not measured.
- AI numbers are point-in-time: a local LLM is non-deterministic, so re-runs
  may differ. The report records the model and endpoint used.
