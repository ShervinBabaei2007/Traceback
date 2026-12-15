#!/usr/bin/env python3
"""Materialize the v1.2.0 log-fixture dataset from the collected sources.

Reads only the committed source snapshots under ``benchmarks/sources/`` and
writes:

- ``benchmarks/fixtures/logs/<id>.txt`` — the exact log text to analyze
- 165 new manifest entries appended to ``benchmarks/fixtures/manifest.json``
  (the original 21 executable fixtures are preserved untouched)

Expectations are declared from the upstream sources, not from Traceback's
parser output:

- MIT fixtures: exception type from the captured fixture header / source
  entry, top file and support classification from the fixture text shape
  (legacy pure-stack formats with no exception header are declared
  unsupported and expected to miss gracefully).
- CPython fixtures: ground truth in ``probe-cpython.json`` was extracted
  from the raw traceback text by an independent regex probe (first File-line
  basename, final exception line, File-line count).
- Scenario captures: ground truth declared from the scenario source programs
  and captured stderr; genuine ExceptionGroup / Node ENOENT format gaps are
  declared expected_detected=true (honest false negatives).
- Synthetic fixtures: expectations are declared in
  ``synthetic-fixtures.json``.

The dev/holdout split is deterministic (SHA-256 ordering, ~80/20 per source)
and keeps related cases / duplicate groups in the same split. The four
CPython fingerprint collision clusters are intentionally left ungrouped so
they are reported honestly as cross-group collisions.

Run from the repository root:
    python3 benchmarks/sources/harness/build-log-fixtures.py
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
SOURCES = REPO / "benchmarks" / "sources"
FIXTURES = REPO / "benchmarks" / "fixtures"
LOGS = FIXTURES / "logs"

# Source snapshots read on 2026-12-14 (recorded so results are reproducible).
CPYTHON_COMMIT = "b65e6f78f77843018b29ebd4f790712d0259af75"
ESP_COMMIT = "9f33c224b5d7b607755eb277f9d51fcdb7287e24"
STP_COMMIT = "0a602699102176ad3fbb2038de38bb8ac5942f26"
SCENARIO_COMMIT = "8547ed91b24abe8a08eabff6f82564f9e3832a5d"

MIT_DROP = {
    # Cross-parser duplicates of a kept esp/ entry (same capture text).
    "stp/IE_10",
    "stp/IE_11",
    "stp/OPERA_25",
    "stp/CHROME_15",
    "stp/CHROME_48_EVAL",
    "stp/FIREFOX_3",
    "stp/FIREFOX_7",
    "stp/FIREFOX_14",
    "stp/FIREFOX_31",
    "stp/FIREFOX_43_EVAL",
    "stp/SAFARI_6",
    "stp/SAFARI_7",
    "stp/SAFARI_8",
    "stp/SAFARI_8_EVAL",
}

# Three genuine same-error pairs in the MIT captures. The CPython variants
# that collide by fingerprint are NOT declared groups (known limitation:
# chain structure / caret position are not fingerprint inputs).
MIT_GROUPS = {
    "esp/IE_10": "mit-ie-10",
    "esp/IE_11": "mit-ie-10",
    "esp/CHROME_36": "mit-chrome-36",
    "stp/CHROME_36": "mit-chrome-36",
    "stp/NODE_ANONYM": "mit-node-spaces",
    "stp/NODE_SPACE": "mit-node-spaces",
}

# Exceptions detected among the 45 kept MIT captures, read from each fixture's
# visible header (the source `name` field is null for some bare captures).
MIT_EXPECTED = {
    "esp/OPERA_25": ("TypeError", "type", "file.js"),
    "esp/CHROME_15": ("TypeError", "type", "file.js"),
    "esp/CHROME_36": ("Error", "other", "file.js"),
    "esp/CHROME_46": ("Error", "other", "file.js"),
    "esp/CHROME_48_NESTED_EVAL": ("Error", "other", "<anonymous>"),
    "esp/EDGE_20_NESTED_EVAL": ("Error", "other", "code"),
    "esp/IE_10": ("TypeError", "type", "file.js"),
    "esp/IE_11": ("TypeError", "type", "file.js"),
    "esp/NODE_WITH_SPACES": ("Error", "other", "index.js"),
    "stp/NODE_12": ("Error", "other", "asyncnode.js"),
    "stp/NODE_ANONYM": ("Error", "other", "index.js"),
    "stp/NODE_SPACE": ("Error", "other", "index.js"),
    "stp/CHROME_36": ("Error", "other", "file.js"),
    "stp/CHROME_76": ("Error", "other", "<anonymous>"),
    "stp/CHROME_XX_WEBPACK": (
        "TypeError",
        "type",
        "test.jsx?",
    ),
    "stp/IE_11_EVAL": ("ReferenceError", "type", "code"),
    "stp/CHROME_48_BLOB": (
        "Error",
        "other",
        "abfc40e9-4742-44ed-9dcd-af8f99a29379",
    ),
    "stp/ANDROID_REACT_NATIVE": ("Error", "other", "GpsMonitorScene.js"),
}

CPYTHON_CATEGORY = {
    "KeyboardInterrupt": "other",
    "KeyError": "validation",
    "ValueError": "validation",
    "IndexError": "validation",
    "ValidationError": "validation",
    "ZeroDivisionError": "runtime",
    "RuntimeError": "runtime",
    "RecursionError": "runtime",
    "RangeError": "runtime",
    "OverflowError": "runtime",
    "TypeError": "type",
    "AttributeError": "type",
    "NameError": "type",
    "ReferenceError": "type",
    "UnboundLocalError": "type",
    "MemoryError": "resource",
    "ModuleNotFoundError": "dependency",
    "ImportError": "dependency",
    "OperationalError": "database",
    "IntegrityError": "database",
    "SyntaxError": "syntax",
    "IndentationError": "syntax",
    "OSError": "configuration",
    "Exception": "other",
    "FalseyException": "other",
}

# Scenario expectations declared from the source programs and captured stderr.
# (language, expected_exception, expected_category, expected_top_file, frames_min)
SCENARIOS = {
    "chained_during": ("python", "RuntimeError", "runtime", "chained_during.py", 2),
    "chained_from": ("python", "TypeError", "type", "chained_from.py", 4),
    "deep_recursion": ("python", "RecursionError", "runtime", "deep_recursion.py", 3),
    "econnrefused": ("javascript", "Error", "network", "econnrefused.js", 1),
    "group": ("python", "ExceptionGroup", None, "group.py", 2),
    "group_nested_chained": (
        "python",
        "RuntimeError",
        "runtime",
        "group_nested_chained.py",
        5,
    ),
    "httpx_connect": ("python", "ConnectError", "network", "default.py", 21),
    "note": ("python", "ValueError", "validation", "note.py", 1),
    "pydantic_validation": (
        "python",
        "ValidationError",
        "validation",
        "pydantic_validation.py",
        2,
    ),
    "socket_timeout": ("python", "TimeoutError", "network", "socket_timeout.py", 1),
    "sqlalchemy_operational": (
        "python",
        "OperationalError",
        "database",
        "base.py",
        11,
    ),
    "sqlite_integrity": (
        "python",
        "IntegrityError",
        "database",
        "sqlite_integrity.py",
        1,
    ),
    "sqlite_operational": (
        "python",
        "OperationalError",
        "database",
        "sqlite_operational.py",
        1,
    ),
    "syntax": ("python", "SyntaxError", "syntax", "syntax.py", 1),
    "syntax_error": ("javascript", "SyntaxError", "syntax", "syntax_error.js", 1),
    "throw_in_setTimeout": (
        "javascript",
        "RangeError",
        "runtime",
        "throw_in_setTimeout.js",
        1,
    ),
    "type_in_promise": (
        "javascript",
        "TypeError",
        "type",
        "type_in_promise.js",
        1,
    ),
    "uncaught_async": ("javascript", "Error", None, None, None),
    "unhandled_rejection": (
        "javascript",
        "SyntaxError",
        "syntax",
        "unhandled_rejection.js",
        1,
    ),
    "unicode_decode": (
        "python",
        "UnicodeDecodeError",
        "validation",
        "unicode_decode.py",
        1,
    ),
}

CPYTHON_GROUP_COLLISIONS = {
    "cpython-collision-keyerror": {
        "cpython-CExcReportingTests.test_cause",
        "cpython-CExcReportingTests.test_cause_and_context",
        "cpython-CExcReportingTests.test_context",
    },
    "cpython-collision-caret-call": {
        "cpython-CPythonTracebackErrorCaretTests.test_caret_for_call",
        "cpython-CPythonTracebackErrorCaretTests.test_caret_for_call_unicode",
    },
    "cpython-collision-caret-subscript": {
        "cpython-CPythonTracebackErrorCaretTests.test_caret_for_subscript",
        "cpython-CPythonTracebackErrorCaretTests.test_secondary_caret_not_elided",
    },
    "cpython-collision-caret-binary": {
        "cpython-CPythonTracebackErrorCaretTests.test_caret_for_binary_operators",
        "cpython-CPythonTracebackErrorCaretTests.test_specialization_variations",
    },
}


def log_filename(case_id: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", case_id).strip("_")
    return f"logs/{safe}.txt"


def add_mit_fixtures(entries: list[dict]) -> None:
    data = json.loads((SOURCES / "mit-dump.json").read_text())
    for key, entry in data.items():
        if key in MIT_DROP:
            continue
        case_id = "mit-" + key.replace("/", "-")
        supported = key in MIT_EXPECTED
        if supported:
            exc, category, top_file = MIT_EXPECTED[key]
        else:
            exc, category, top_file = None, None, None
        entries.append(
            {
                "id": case_id,
                "runner": "log",
                "log_file": log_filename(case_id),
                "language": "javascript" if supported else "unknown",
                "expected_detected": supported,
                "expected_support": supported,
                "expected_exception": exc,
                "expected_category": category,
                "expected_top_file": top_file,
                "expected_frames_min": 1 if supported else None,
                "group": MIT_GROUPS.get(key),
                "origin": "adapted",
                "source_name": (
                    "error-stack-parser" if key.startswith("esp/") else "stacktrace-parser"
                ),
                "source_url": (
                    "https://github.com/stacktracejs/error-stack-parser"
                    if key.startswith("esp/")
                    else "https://github.com/errwischt/stacktrace-parser"
                ),
                "source_commit": ESP_COMMIT if key.startswith("esp/") else STP_COMMIT,
                "original_case_id": key,
                "text": entry["text"],
            }
        )


def add_cpython_fixtures(entries: list[dict]) -> None:
    pool = json.loads((SOURCES / "cpython-pool.json").read_text())
    probe = json.loads((SOURCES / "probe-cpython.json").read_text())
    file_re = re.compile(r'^\s*\|?\s*File "(?P<f>[^"]+)", line \d+', re.MULTILINE)
    for key, ground in probe.items():
        case_id = f"cpython-{key}"
        exc = ground["gt_last_exc"]
        frames_min = len(file_re.findall(pool[key]))
        entries.append(
            {
                "id": case_id,
                "runner": "log",
                "log_file": log_filename(case_id),
                "language": "python",
                "expected_detected": True,
                "expected_support": True,
                "expected_exception": exc,
                "expected_category": CPYTHON_CATEGORY.get(exc) if exc else None,
                "expected_top_file": ground["gt_first_file"],
                "expected_frames_min": frames_min,
                "group": None,
                "origin": "adapted",
                "source_name": "cpython-test-traceback",
                "source_url": (
                    "https://github.com/python/cpython/blob/main/Lib/test/test_traceback.py"
                ),
                "source_commit": CPYTHON_COMMIT,
                "original_case_id": key,
                "text": pool[key],
            }
        )


def add_scenario_fixtures(entries: list[dict]) -> None:
    captures = json.loads((SOURCES / "scenario-captures.json").read_text())
    for key, capture in captures.items():
        language, exc, category, top_file, frames_min = SCENARIOS[key]
        case_id = f"scenario-{key}"
        entries.append(
            {
                "id": case_id,
                "runner": "log",
                "log_file": log_filename(case_id),
                "language": language,
                "expected_detected": True,
                "expected_support": True,
                "expected_exception": exc,
                "expected_category": category,
                "expected_top_file": top_file,
                "expected_frames_min": frames_min,
                "group": None,
                "origin": "reproduced",
                "source_name": "traceback-scenarios",
                "source_url": (
                    "https://github.com/ShervinBabaei2007/Traceback/"
                    "tree/main/benchmarks/sources/scenarios"
                ),
                "source_commit": SCENARIO_COMMIT,
                "original_case_id": key,
                "text": capture["stderr"],
            }
        )


def add_synthetic_fixtures(entries: list[dict]) -> None:
    fixtures = json.loads((SOURCES / "synthetic-fixtures.json").read_text())
    for key, item in fixtures.items():
        entries.append(
            {
                "id": key,
                "runner": "log",
                "log_file": log_filename(key),
                "language": item["language"],
                "expected_detected": item["expected_detected"],
                "expected_support": item["expected_support"],
                "expected_exception": item["expected_exception"],
                "expected_category": item["expected_category"],
                "expected_top_file": item["expected_top_file"],
                "expected_frames_min": item["expected_frames_min"],
                "group": item["group"],
                "origin": "synthetic",
                "source_name": "traceback-synthetic",
                "source_url": (
                    "https://github.com/ShervinBabaei2007/Traceback/"
                    "tree/main/benchmarks/sources/harness/build-synthetic.py"
                ),
                "source_commit": SCENARIO_COMMIT,
                "original_case_id": key,
                "coverage": item["coverage"],
                "text": item["text"],
            }
        )


def leakage_key(entry: dict) -> str:
    """Cases that share a key must land in the same split."""
    if entry.get("group"):
        return f"group:{entry['group']}"
    case_id = entry["id"]
    if case_id in MIT_GROUPS:
        return f"group:{MIT_GROUPS[case_id]}"
    for name, members in CPYTHON_GROUP_COLLISIONS.items():
        if case_id in members:
            return name
    if entry["origin"] == "adapted" and entry["source_name"] == "cpython-test-traceback":
        original = entry["original_case_id"]
        if (
            "exception_group" in original
            or "ExceptionGroup" in original
            or "format_exception_group" in original
        ):
            return f"cpython-groups:{original.split('.')[1]}"
        if "caret" in original:
            return "cpython-caret-other"
        return original.split(".")[0]
    if entry["origin"] == "synthetic":
        for prefix in ("syn-neardup-", "syn-unsupported-", "syn-nonerror-"):
            if case_id.startswith(prefix):
                return prefix.rstrip("-")
    if entry["origin"] == "reproduced" and case_id in (
        "scenario-group",
        "scenario-group_nested_chained",
    ):
        return "scenario-groups"
    return f"case:{case_id}"


def assign_splits(entries: list[dict], targets: dict[str, int]) -> None:
    """Deterministically pick ~20% holdout per origin, keeping related cases together."""
    units: dict[str, list[dict]] = defaultdict(list)
    for entry in entries:
        units[leakage_key(entry)].append(entry)

    for origin, target in targets.items():
        origin_units = {
            key: members for key, members in units.items() if members[0]["origin"] == origin
        }
        ordered = sorted(
            origin_units,
            key=lambda key: hashlib.sha256(key.encode()).hexdigest(),
        )
        chosen: set[str] = set()
        count = 0
        for key in ordered:
            if count >= target:
                break
            chosen.add(key)
            count += len(origin_units[key])
        for key, members in origin_units.items():
            split = "holdout" if key in chosen else "dev"
            for member in members:
                member["split"] = split

    for entry in entries:
        entry.setdefault("split", "dev")


def main() -> None:
    manifest_path = FIXTURES / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    # The original 21 executable fixtures are immutable; everything after them
    # is regenerated so the script is idempotent.
    existing = manifest["fixtures"][:21]
    assert len(existing) == 21, f"expected 21 existing fixtures, found {len(existing)}"
    assert all(entry["runner"] in {"python", "node"} for entry in existing)

    new_entries: list[dict] = []
    add_mit_fixtures(new_entries)
    add_cpython_fixtures(new_entries)
    add_scenario_fixtures(new_entries)
    add_synthetic_fixtures(new_entries)
    assert len(new_entries) == 165, f"expected 165 new fixtures, found {len(new_entries)}"

    assign_splits(
        new_entries,
        {
            "adapted": 24,  # 9 MIT + 15 CPython target
            "reproduced": 4,
            "synthetic": 5,
        },
    )

    LOGS.mkdir(parents=True, exist_ok=True)
    for entry in new_entries:
        text = entry.pop("text")
        path = FIXTURES / entry["log_file"]
        path.write_text(text, encoding="utf-8")

    manifest["fixtures"] = existing + new_entries
    manifest["_comment"] = (
        "Benchmark fixtures for Traceback. The first 21 entries are executable "
        "programs (runner: python/node) whose real tracebacks are captured at "
        "runtime; the v1.2.0 log fixtures (runner: log) are committed static "
        "snapshots with source attribution and manifest-declared expectations. "
        "'group' marks fixtures that are the SAME error and must fingerprint "
        "identically; fixtures in different groups must never collide. "
        "'expected_support=false' marks legacy/unsupported formats that must "
        "miss gracefully (no invented exception type)."
    )
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    all_entries = existing + new_entries
    holdout = [e for e in new_entries if e.get("split") == "holdout"]
    print(f"Wrote {len(new_entries)} log fixtures (+21 executable = {len(all_entries)})")
    print(f"Holdout: {len(holdout)} ({(len(holdout) / len(new_entries)):.1%} of new cases)")
    by_origin: dict[str, int] = defaultdict(int)
    by_origin_split: dict[tuple[str, str], int] = defaultdict(int)
    for entry in new_entries:
        by_origin[entry["origin"]] += 1
        by_origin_split[(entry["origin"], entry["split"])] += 1
    print("By origin:", dict(by_origin))
    for (origin, split), count in sorted(by_origin_split.items()):
        print(f"  {origin}/{split}: {count}")


if __name__ == "__main__":
    main()
