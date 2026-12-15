#!/usr/bin/env python3
"""Author the synthetic coverage fixtures and write them as one JSON blob.

Kept out of generate_fixtures.py so the fixture texts are reviewable on
their own. The generator embeds the result in the manifest.
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "synthetic-fixtures.json"

# Each entry: id -> {text, language, expected_detected, expected_support,
# expected_exception (nullable), expected_top_file (nullable),
# expected_frames_min (nullable), expected_category (nullable),
# group (nullable str), coverage}
FIXTURES = {}


def add(name, *, text, language, expected_detected=True, expected_support=True,
        expected_exception=None, expected_top_file=None, expected_frames_min=None,
        expected_category=None, group=None, coverage):
    FIXTURES[f"syn-{name}"] = dict(
        text=text,
        language=language,
        expected_detected=expected_detected,
        expected_support=expected_support,
        expected_exception=expected_exception,
        expected_top_file=expected_top_file,
        expected_frames_min=expected_frames_min,
        expected_category=expected_category,
        group=group,
        coverage=coverage,
    )


# --- chained exception chains -------------------------------------------------
add("chained-cause", text="""\
Traceback (most recent call last):
  File "/app/report.py", line 40, in <module>
    generate_report()
  File "/app/report.py", line 31, in generate_report
    load_rows()
ValueError: bad row 12
The above exception was the direct cause of the following exception:
Traceback (most recent call last):
  File "/app/report.py", line 44, in <module>
    main()
  File "/app/report.py", line 35, in main
    raise RuntimeError("report generation failed") from exc
RuntimeError: report generation failed
""", language="python", expected_exception="RuntimeError",
    expected_top_file="report.py", expected_frames_min=3,
    expected_category="runtime", coverage="chained exceptions with 'direct cause' phrasing")

# --- multi-error logs: the Python parser reports the LAST exception -----------
add("multiple-errors", text="""\
Traceback (most recent call last):
  File "/app/worker.py", line 12, in process
    connect()
ConnectionRefusedError: connection refused by peer
Traceback (most recent call last):
  File "/app/worker.py", line 20, in process
    parse()
  File "/app/worker.py", line 8, in parse
    return data["missing"]
KeyError: 'missing'
""", language="python", expected_exception="KeyError",
    expected_top_file="worker.py", expected_frames_min=2,
    expected_category="validation",
    coverage="multi-error log; ground truth is the final (reported) exception")

# --- malformed / truncated inputs (graceful degradation, honest FN) ----------
add("malformed-truncated", text="""\
Traceback (most recent call last):
  File "/app/api.py", line 18, in handle
    result = run(
""", language="python", expected_detected=True,
    expected_exception=None, expected_top_file=None, expected_frames_min=None,
    coverage="truncated traceback; expected_detected=True is an honest miss "
             "(the log does contain a real File frame); reported as FN, not hidden")

add("incomplete-log", text="""\
error log started 2026-12-01T09:00:00Z
worker pool warming up
connection to broker lost mid-handshake
""", language="unknown", expected_detected=False,
    expected_exception=None, expected_top_file=None, expected_frames_min=None,
    coverage="log with error words but no parseable traceback")

# --- OS-specific path formats -------------------------------------------------
add("windows-path", text="""\
Traceback (most recent call last):
  File "C:\\Users\\dev\\app\\config_loader.py", line 9, in load
    value = int(raw)
ValueError: invalid literal for int() with base 10: 'abc'
""", language="python", expected_exception="ValueError",
    # The runner compares Path(top.file).name; on Linux a backslash path is
    # not split, so the expected value is the full backslash string.
    expected_top_file="C:\\Users\\dev\\app\\config_loader.py", expected_frames_min=1,
    expected_category="validation", coverage="Windows-style path in traceback")

add("macos-path", text="""\
Traceback (most recent call last):
  File "/Users/dev/Library/Application Support/app/loader.py", line 22, in load
    value = int(raw)
TypeError: int() argument must be a string, not bytes
""", language="python", expected_exception="TypeError",
    expected_top_file="loader.py", expected_frames_min=1,
    expected_category="type", coverage="macOS path with spaces")

add("linux-path", text="""\
Traceback (most recent call last):
  File "/srv/app/venv/lib/python3.12/site-packages/app/loader.py", line 7, in load
    raise OSError("device busy")
OSError: device busy
""", language="python", expected_exception="OSError",
    expected_top_file="loader.py", expected_frames_min=1,
    coverage="long venv path (top frame outside app code)")

# --- unicode in messages and paths -------------------------------------------
add("unicode-chars", text="""\
Traceback (most recent call last):
  File "/app/файл.py", line 3, in <module>
    load("日本語")
ValueError: invalid literal: 日本語
""", language="python", expected_exception="ValueError",
    expected_top_file="файл.py", expected_frames_min=1,
    expected_category="validation", coverage="unicode in path and message")

# --- very long stack -----------------------------------------------------------
_lines = ["Traceback (most recent call last):"]
for i in range(1, 26):
    _lines.append(f'  File "/app/deep/frame_{i}.py", line {i}, in step_{i}')
    _lines.append(f"    step_{i}()")
_lines.append('  File "/app/deep/frame_26.py", line 26, in step_26')
_lines.append("    raise RuntimeError('deep failure')")
_lines.append("RuntimeError: deep failure")
add("very-long-stack", text="\n".join(_lines) + "\n", language="python",
    expected_exception="RuntimeError",
    # Runner's top frame is frames[0] = first File line in the text.
    expected_top_file="frame_1.py",
    expected_frames_min=25, expected_category="runtime",
    coverage="25+ frames (deep recursion shape without RecursionError text)")

# --- duplicate groups: same failure, two renderings --------------------------
add("dup-a", text="""\
Traceback (most recent call last):
  File "/app/svc.py", line 10, in run
    load()
KeyError: 'settings'
""", language="python", expected_exception="KeyError",
    expected_top_file="svc.py", expected_frames_min=1, expected_category="validation",
    group="syn-dup", coverage="duplicate group member A (same failure, two renderings)")

add("dup-b", text="""\
Traceback (most recent call last):
  File "/app/svc.py", line 10, in run
    load()
  File "/app/svc.py", line 4, in load
    cfg = CACHE['settings']
KeyError: 'settings'
""", language="python", expected_exception="KeyError",
    expected_top_file="svc.py", expected_frames_min=2, expected_category="validation",
    group="syn-dup", coverage="duplicate group member B (deeper stack, same top frame)")

# --- near-duplicates: same type/message, different top frame -----------------
add("neardup-a", text="""\
Traceback (most recent call last):
  File "/app/fetch.py", line 8, in fetch_user
    return db.get(uid)
ValueError: invalid user id
""", language="python", expected_exception="ValueError",
    expected_top_file="fetch.py", expected_frames_min=1, expected_category="validation",
    coverage="near-duplicate A (different top frame; must NOT collapse)")

add("neardup-b", text="""\
Traceback (most recent call last):
  File "/app/fetch.py", line 15, in fetch_user_v2
    return cache.get(uid)
ValueError: invalid user id
""", language="python", expected_exception="ValueError",
    expected_top_file="fetch.py", expected_frames_min=1, expected_category="validation",
    coverage="near-duplicate B (same message, different function)")

# --- unsupported stack formats -------------------------------------------------
add("unsupported-java", text="""\
Exception in thread "main" java.lang.NullPointerException
\tat com.example.Service.load(Service.java:42)
\tat com.example.Main.main(Main.java:7)
""", language="java", expected_detected=False, expected_support=False,
    coverage="Java stack format (out of parser scope; must not crash)")

add("unsupported-dotnet", text="""\
Unhandled exception. System.NullReferenceException: Object reference not set.
   at Example.Service.Load() in /src/Service.cs:line 42
   at Program.Main(String[] args) in /src/Program.cs:line 7
""", language="csharp", expected_detected=False, expected_support=False,
    coverage=".NET stack format (out of parser scope; must not crash)")

add("unsupported-go", text="""\
panic: runtime error: index out of range [5] with length 3

goroutine 18 [running]:
main.process(0xc00007e000, 0x3)
\t/app/main.go:31 +0x9d
main.main()
\t/app/main.go:14 +0x38
exit status 2
""", language="go", expected_detected=False, expected_support=False,
    coverage="Go panic with goroutine trace (out of parser scope)")

add("unsupported-rust", text="""\
thread 'main' panicked at src/main.rs:8:5:
index out of bounds: the len is 3 but the index is 7
note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace
""", language="rust", expected_detected=False, expected_support=False,
    coverage="Rust panic without backtrace (out of parser scope)")

add("unsupported-ruby", text="""\
app.rb:12:in `load': undefined method `size' for nil:NilClass (NoMethodError)
\tfrom app.rb:6:in `run'
\tfrom app.rb:2:in `<main>'
""", language="ruby", expected_detected=False, expected_support=False,
    coverage="Ruby exception format (out of parser scope)")

add("unsupported-php", text="""\
PHP Fatal error:  Uncaught TypeError: Argument 1 passed to load() must be of the type string, integer given in /app/src/load.php:12
Stack trace:
#0 /app/src/load.php(12): load(42)
#1 {main}
  thrown in /app/src/load.php on line 12
""", language="php", expected_detected=False, expected_support=False,
    coverage="PHP fatal error format (out of parser scope)")

# --- non-error logs: must stay undetected (false-positive guard) --------------
add("nonerror-header", text="""\
2026-12-01 09:00:00 INFO Starting service
2026-12-01 09:00:01 INFO Listening on port 8080
""", language="unknown", expected_detected=False,
    coverage="plain log with no error content")

add("nonerror-buildlog", text="""\
> build@1.0.0 build
> tsc -p tsconfig.json

src/app.ts(4,7): error TS2345: Argument of type 'string' is not assignable.
npm ERR! code ELIFECYCLE
""", language="unknown", expected_detected=False,
    coverage="build log containing 'error' but no runtime traceback")

add("nonerror-errorword", text="""\
error: failed to fetch dependency metadata
warning: 3 packages are outdated
info: nothing else to report
""", language="unknown", expected_detected=False,
    coverage="log lines starting with 'error' but no traceback structure")

add("nonerror-scan", text="""\
security scan started
no vulnerabilities found in 412 packages
scan completed in 3.2s
""", language="unknown", expected_detected=False,
    coverage="clean scan output")

add("nonerror-pytest-summary", text="""\
=========================== short test summary info ============================
FAILED tests/test_app.py::test_parse - AssertionError: expected 1, got 0
========================= 1 failed, 10 passed in 0.42s =========================
""", language="unknown", expected_detected=False,
    coverage="pytest summary containing 'FAILED' but no traceback frames")

# --- import / dependency errors ----------------------------------------------
add("import-error", text="""\
Traceback (most recent call last):
  File "/app/main.py", line 1, in <module>
    import missing_pkg
ModuleNotFoundError: No module named 'missing_pkg'
""", language="python", expected_exception="ModuleNotFoundError",
    expected_top_file="main.py", expected_frames_min=1, expected_category="dependency",
    coverage="dependency/import failure")

add("syntax-error-log", text="""\
  File "/app/broken.py", line 3
    def f(:
          ^
SyntaxError: invalid syntax
""", language="python", expected_exception="SyntaxError",
    expected_top_file="broken.py", expected_frames_min=1, expected_category="syntax",
    coverage="SyntaxError log without full traceback")


OUT.write_text(json.dumps(FIXTURES, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {len(FIXTURES)} synthetic fixtures -> {OUT}")
