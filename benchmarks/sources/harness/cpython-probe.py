#!/usr/bin/env python3
"""Probe: run CPython's test_traceback.py under unittest, capturing the real
traceback text produced by each test via patched traceback formatters.

Safe: runs CPython's own stdlib test suite on the local interpreter.
No network, no personal files beyond what the tests themselves use (tempfiles).
"""
import importlib.util
import inspect
import io
import json
import re
import sys
import traceback
import unittest
from pathlib import Path

SRC = Path("/tmp/opencode/datasets/test_traceback.py")
OUT = Path("/tmp/opencode/cpython-captures.json")

ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")

recordings: list[tuple[str, str]] = []
current = {"test": None}


def strip_ansi(text: str) -> str:
    return ANSI_RE.sub("", text)


orig_format_exception = traceback.format_exception
orig_format_exc = traceback.format_exc
orig_format_exception_only = traceback.format_exception_only
orig_te_format = traceback.TracebackException.format
orig_ss_format = traceback.StackSummary.format


def rec(text: str) -> None:
    if current["test"] and text.strip():
        recordings.append((current["test"], strip_ansi(text)))


def format_exception(*args, **kwargs):
    out = orig_format_exception(*args, **kwargs)
    rec("".join(out))
    return out


def format_exc(*args, **kwargs):
    out = orig_format_exc(*args, **kwargs)
    rec(out)
    return out


def format_exception_only(*args, **kwargs):
    out = orig_format_exception_only(*args, **kwargs)
    rec("".join(out))
    return out


def te_format(self, *args, **kwargs):
    lines = list(orig_te_format(self, *args, **kwargs))
    rec("".join(lines))
    return iter(lines)


def ss_format(self, *args, **kwargs):
    out = orig_ss_format(self, *args, **kwargs)
    rec("".join(out))
    return out


traceback.format_exception = format_exception
traceback.format_exc = format_exc
traceback.format_exception_only = format_exception_only
traceback.TracebackException.format = te_format
traceback.StackSummary.format = ss_format

spec = importlib.util.spec_from_file_location("test_traceback_probe", SRC)
mod = importlib.util.module_from_spec(spec)
sys.modules["test_traceback_probe"] = mod
spec.loader.exec_module(mod)

test_classes = []
for name in sorted(dir(mod)):
    obj = getattr(mod, name)
    if (inspect.isclass(obj) and issubclass(obj, unittest.TestCase)
            and obj not in (unittest.TestCase,)
            and obj.__module__ == mod.__name__):
        test_classes.append(obj)

print(f"test classes: {[c.__name__ for c in test_classes]}", file=sys.stderr)

outcomes: dict[str, str] = {}
for cls in test_classes:
    methods = [m for m in dir(cls) if m.startswith("test")]
    for method_name in methods:
        key = f"{cls.__name__}.{method_name}"
        current["test"] = key
        before = len(recordings)
        try:
            suite = unittest.TestSuite([cls(method_name)])
            result = unittest.TextTestRunner(stream=io.StringIO(), verbosity=0).run(suite)
            if result.errors:
                outcome = "error"
            elif result.failures:
                outcome = "fail"
            elif result.skipped:
                outcome = "skipped"
            else:
                outcome = "passed"
        except Exception as exc:  # noqa: BLE001 - probe collects everything
            outcome = f"crash:{type(exc).__name__}"
        new = recordings[before:]
        outcomes[key] = outcome
        if new:
            # attach captures to this test only
            for _, text in new:
                outcomes.setdefault("_caps", {})
        current["test"] = None

# Re-run is wasteful; instead rebuild captures keyed by test from recordings.
# recordings already appended in order; simpler: map by scanning again is wrong.
# We stored nothing per-test above, so redo attribution by re-running quickly is
# not acceptable. Instead: we appended (key, text) tuples, so group them.
by_test: dict[str, list[str]] = {}
for key, text in recordings:
    by_test.setdefault(key, []).append(text)

full_frame_re = re.compile(r'File "[^"]+", line \d+')
summary = {
    "tests_run": len(outcomes) - ("_caps" in outcomes),
    "outcomes": {k: v for k, v in outcomes.items() if k != "_caps"},
    "tests_with_captures": len(by_test),
}
full = {k: v for k, v in by_test.items() if any(full_frame_re.search(t) for t in v)}
summary["tests_with_full_tracebacks"] = len(full)

OUT.write_text(json.dumps({
    "summary": summary,
    "captures": {k: v for k, v in by_test.items()},
}, indent=1))

print(json.dumps(summary, indent=1))
print("\nsample full-traceback captures:")
shown = 0
for key, texts in full.items():
    if shown >= 3:
        break
    text = max(texts, key=len)
    print("=" * 30, key)
    print(text[:500])
    shown += 1