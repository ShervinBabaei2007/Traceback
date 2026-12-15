#!/usr/bin/env python3
"""Reproducible benchmark suite for Traceback's analysis pipeline.

Two fixture kinds are supported:

1. Executable fixtures (``runner: python`` / ``node``): a deliberately broken
   program is executed and its REAL traceback is captured from stderr.
2. Static log fixtures (``runner: log``): a captured or constructed log file
   is analyzed directly. Used for malformed, truncated, non-error, and
   unsupported-format cases that cannot be produced by running a program.

Measured (see benchmarks/README.md for definitions and denominators):

- Error detection accuracy, false-positive and false-negative rates
- Stack trace parsing accuracy   (language, exception type, frames)
- Error categorization accuracy  (category matches the manifest expectation)
- Stack frame extraction         (top frame file, minimum frame count)
- Duplicate detection accuracy   (same-error fixtures fingerprint alike,
                                  different-error fixtures never collide)
- Analysis latency               (parse + categorize + fingerprint;
                                  median/P95/P99/min/max)
- AI diagnostic accuracy         (--ai only; skipped honestly when no live
                                  server is reachable)
- Offline behavior               (AI server unreachable -> deterministic
                                  baseline fallback, never an error)

Results are reported for the whole dataset and separately for the ``dev``
and frozen ``holdout`` splits. Outputs written to benchmarks/results/:
raw per-case CSV, machine-readable JSON summary, and a Markdown report.
Nothing is ever fabricated: if a phase cannot run, the report says so.

Usage:
    python3 benchmarks/run_benchmarks.py            # deterministic phases
    python3 benchmarks/run_benchmarks.py --ai       # + live AI accuracy
    python3 benchmarks/run_benchmarks.py --only js  # filter fixture ids
    python3 benchmarks/run_benchmarks.py --split holdout   # one split only
"""

from __future__ import annotations

import argparse
import csv
import json
import platform
import shutil
import statistics
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

BENCH_DIR = Path(__file__).resolve().parent
REPO_ROOT = BENCH_DIR.parent
FIXTURES_DIR = BENCH_DIR / "fixtures"
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app import ai, categorizer, fingerprint, parsers  # noqa: E402

FIXTURE_TIMEOUT_SECONDS = 30
LOG_EXCERPT_CHARS = 4000

# Offline check: port 9 (discard) refuses connections immediately on any
# normal machine, so the fallback path is exercised without a real server.
DEAD_AI_URL = "http://127.0.0.1:9/v1"

OFFLINE_PROBE = r"""
import json, sys, time
sys.path.insert(0, sys.argv[1])
from app import ai, categorizer, parsers
log = sys.stdin.read()
parsed = parsers.parse_log(log)
category = categorizer.categorize(parsed)
start = time.perf_counter()
result = ai.analyze_with_ai(
    parsed.exception_type, parsed.message, category,
    parsed.frames_as_dicts(), log[:4000], mode="beginner",
)
elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
print(json.dumps({
    "source": result.get("source"),
    "latency_ms": elapsed_ms,
    "has_summary": bool(result.get("summary")),
    "has_how_to_fix": bool(result.get("how_to_fix")),
}))
"""


def load_manifest(only: str | None, split: str | None) -> list[dict]:
    manifest = json.loads((FIXTURES_DIR / "manifest.json").read_text())
    fixtures = manifest["fixtures"]
    if split:
        fixtures = [f for f in fixtures if f.get("split", "dev") == split]
        if not fixtures:
            sys.exit(f"No fixtures in split {split!r}")
    if only:
        fixtures = [f for f in fixtures if only.lower() in f["id"].lower()]
        if not fixtures:
            sys.exit(f"No fixtures match --only {only!r}")
    return fixtures


def run_fixture(entry: dict) -> dict:
    """Produce the log text to analyze for one fixture.

    Executable fixtures are run and their real stderr captured; static log
    fixtures are read from disk. Both paths return the same shape.
    """
    if entry["runner"] == "log":
        path = FIXTURES_DIR / entry["log_file"]
        try:
            log_text = path.read_text(encoding="utf-8")
        except OSError as exc:
            return {"status": "error", "reason": f"cannot read log file: {exc}", "stderr": ""}
        return {"status": "ok", "reason": "", "stderr": log_text}

    path = FIXTURES_DIR / entry["file"]
    if entry["runner"] == "python":
        cmd = [sys.executable, str(path)]
    else:
        node = shutil.which("node")
        if node is None:
            return {"status": "skipped", "reason": "node not installed", "stderr": ""}
        cmd = [node, str(path)]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=FIXTURE_TIMEOUT_SECONDS,
            cwd=path.parent,
        )
    except subprocess.TimeoutExpired:
        return {"status": "timeout", "reason": "fixture timed out", "stderr": ""}
    stderr = proc.stderr or ""
    if not stderr.strip():
        return {"status": "no-error", "reason": "program produced no traceback", "stderr": ""}
    return {"status": "ok", "reason": "", "stderr": stderr}


def analyze_trace(log: str) -> dict:
    """Run the deterministic pipeline and time it. Returns metrics.

    Latency covers the deterministic pipeline only: parse -> categorize ->
    fingerprint. No database, network, or AI work is included.
    """
    start = time.perf_counter()
    parsed = parsers.parse_log(log)
    category = categorizer.categorize(parsed)
    fp = fingerprint.compute_fingerprint(parsed)
    elapsed_ms = (time.perf_counter() - start) * 1000
    top = parsed.frames[0] if parsed.frames else None
    top_file = frame_basename(top.file) if top and top.file else None
    return {
        "language": parsed.language,
        "exception_type": parsed.exception_type,
        "message": parsed.message,
        "category": category,
        "fingerprint": fp,
        "frames": parsed.frames_as_dicts(),
        "frame_count": len(parsed.frames),
        "top_file": top_file,
        "top_line": top.line if top else None,
        "detected": is_detected(parsed),
        "latency_ms": round(elapsed_ms, 2),
    }


def frame_basename(path: str) -> str:
    """Basename for POSIX, Windows, and URL-style frame paths.

    ``pathlib.Path(...).name`` only splits the host OS separator, so a Windows
    path captured on Linux would be returned whole. Tracebacks are portable
    data, so split on both separators explicitly.
    """
    return path.replace("\\", "/").rstrip("/").rsplit("/", 1)[-1]


def is_detected(parsed) -> bool:
    """A trace counts as 'detected' when the parsers recognised a real one.

    Definition (documented in benchmarks/README.md): the parser produced an
    exception type AND at least one frame carrying a file or line number.
    The unstructured fallback frame (raw text only, no exception type) does
    not count, so non-error and unsupported logs are honest misses, not
    false detections.
    """
    if parsed.exception_type is None:
        return False
    return any(f.file or f.line for f in parsed.frames)


# ---------------------------------------------------------------------------
# Per-case evaluation
# ---------------------------------------------------------------------------


def evaluate_case(entry: dict, analysis: dict) -> list[dict]:
    """Check one analyzed case against its independently declared expectations.

    Every check declares itself 'applicable' only when the manifest provides
    an expectation for it, so different failure types are never hidden behind
    a single pass rate. Returns a list of {check, passed, expected, actual}.
    """
    checks: list[dict] = []

    def add(name: str, applicable: bool, expected, actual) -> None:
        if applicable:
            checks.append(
                {
                    "check": name,
                    "passed": expected == actual,
                    "expected": expected,
                    "actual": actual,
                }
            )

    expected_detected = entry.get("expected_detected", True)
    add("detection", True, expected_detected, analysis["detected"])

    supported = entry.get("expected_support", True)
    if not supported:
        # Unsupported formats must fail gracefully: no invented exception
        # type and no crash. This is the false-positive guard for formats
        # outside Traceback's documented parsing scope.
        add("graceful_unsupported", True, None, analysis["exception_type"])

    if supported:
        add("language", True, entry["language"], analysis["language"])
        if entry.get("expected_exception"):
            add("exception_type", True, entry["expected_exception"], analysis["exception_type"])
        add("has_frames", True, True, analysis["frame_count"] > 0)
        if entry.get("expected_frames_min") is not None:
            add(
                "frame_count_min",
                True,
                True,
                analysis["frame_count"] >= entry["expected_frames_min"],
            )
        if entry.get("expected_top_file"):
            add("top_file", True, entry["expected_top_file"], analysis["top_file"])
        if entry.get("expected_category"):
            add("category", True, entry["expected_category"], analysis["category"])

    return checks


def case_passed(checks: list[dict]) -> bool:
    return all(c["passed"] for c in checks)


def failure_reason(checks: list[dict]) -> str:
    failed = [c for c in checks if not c["passed"]]
    return "; ".join(
        f"{c['check']}: expected {c['expected']!r}, got {c['actual']!r}" for c in failed
    )


def relevance_ok(entry: dict, result: dict) -> bool:
    """AI output is 'relevant' if it names the error or hits a keyword.

    Criteria (see README): the expected exception name (case-insensitive) OR
    at least one fixture keyword must appear in the explanation text.
    """
    text = " ".join(
        str(result.get(key) or "") for key in ("summary", "what_happened", "why")
    ).lower()
    if entry["expected_exception"].lower() in text:
        return True
    return any(kw.lower() in text for kw in entry.get("ai_keywords", []))


def run_ai_phase(results: list[dict]) -> dict:
    """Measure live AI accuracy + latency. Never raises; reports honestly."""
    check = ai.check_ai_server()
    if not check.get("available"):
        return {
            "ran": False,
            "reason": f"AI server not reachable ({check.get('error_kind', 'unknown')}); "
            "AI accuracy phase skipped. No AI results are claimed.",
        }

    per_fixture = []
    for res in results:
        if res["run"]["status"] != "ok" or not res["entry"].get("expected_exception"):
            continue
        parsed_kwargs = res["analysis"]
        start = time.perf_counter()
        result = ai.analyze_with_ai(
            parsed_kwargs["exception_type"],
            parsed_kwargs["message"],
            parsed_kwargs["category"],
            parsed_kwargs["frames"],
            res["run"]["stderr"][:LOG_EXCERPT_CHARS],
            mode="beginner",
        )
        latency_ms = (time.perf_counter() - start) * 1000
        per_fixture.append(
            {
                "id": res["id"],
                "source": result.get("source"),
                "relevant": result.get("source") == "ai" and relevance_ok(res["entry"], result),
                "latency_ms": round(latency_ms, 1),
            }
        )

    ai_results = [r for r in per_fixture if r["source"] == "ai"]
    relevant = [r for r in ai_results if r["relevant"]]
    latencies = [r["latency_ms"] for r in ai_results]
    return {
        "ran": True,
        "model": ai.POLYSTRATA_MODEL,
        "endpoint": ai.POLYSTRATA_URL,
        "fixtures_attempted": len(per_fixture),
        "ai_succeeded": len(ai_results),
        "fell_back_to_baseline": len(per_fixture) - len(ai_results),
        "relevant": len(relevant),
        "accuracy": f"{len(relevant)}/{len(per_fixture)}",
        "latency_ms": latency_stats(latencies),
        "per_fixture": per_fixture,
    }


def run_offline_phase(results: list[dict]) -> dict:
    """Verify the deterministic fallback when the AI server is unreachable.

    Runs in a subprocess so POLYSTRATA_URL can be pointed at a dead port
    without affecting this process's config.
    """
    sample = next((r for r in results if r["run"]["status"] == "ok"), None)
    if sample is None:
        return {"ran": False, "reason": "no successfully-run fixture to probe with"}

    import os

    env = {**os.environ, "POLYSTRATA_URL": DEAD_AI_URL}
    start = time.perf_counter()
    proc = subprocess.run(
        [sys.executable, "-c", OFFLINE_PROBE, str(REPO_ROOT / "backend")],
        input=sample["run"]["stderr"][:LOG_EXCERPT_CHARS],
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
    )
    wall_ms = (time.perf_counter() - start) * 1000
    if proc.returncode != 0:
        return {
            "ran": False,
            "reason": f"probe failed (exit {proc.returncode}): {proc.stderr.strip()[-300:]}",
        }
    data = json.loads(proc.stdout.strip().splitlines()[-1])
    return {
        "ran": True,
        "endpoint_tried": DEAD_AI_URL,
        "source": data["source"],
        "fell_back_cleanly": data["source"] == "baseline"
        and data["has_summary"]
        and data["has_how_to_fix"],
        "in_process_latency_ms": data["latency_ms"],
        "wall_time_ms": round(wall_ms, 1),
    }


# ---------------------------------------------------------------------------
# Aggregate metrics
# ---------------------------------------------------------------------------


def percentile(values: list[float], pct: float) -> float | None:
    """Nearest-rank percentile (documented method; no numpy dependency)."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, min(len(ordered), round(pct / 100 * len(ordered))))
    return round(ordered[rank - 1], 2)


def latency_stats(values: list[float]) -> dict:
    if not values:
        return {"count": 0}
    return {
        "count": len(values),
        "min": round(min(values), 2),
        "median": round(statistics.median(values), 2),
        "p95": percentile(values, 95),
        "p99": percentile(values, 99),
        "mean": round(statistics.mean(values), 2),
        "max": round(max(values), 2),
    }


def duplicate_analysis(results: list[dict]) -> dict:
    """Group-level recall + cross-group false-merge check.

    Criteria: every declared duplicate group must share ONE fingerprint
    (recall); no two fixtures from different groups may share a fingerprint
    (precision). Fixtures with group=null are each their own group.

    Fixtures declared unsupported (expected_support=false) are excluded:
    the fingerprinter emits one shared placeholder identity for any log it
    cannot parse, so including them would measure the placeholder rather
    than duplicate detection. Fixtures the parser could not recognize
    (exception_type is None) are excluded for the same reason: every
    unparseable log collapses onto the identical placeholder identity
    (``unknown|<no-exception>||<unknown>``), which is a fingerprinter
    fallback artifact, not duplicate detection. Both exclusions are
    documented in benchmarks/README.md (duplicate-metric denominators).
    """
    ran = [
        r
        for r in results
        if r["run"]["status"] == "ok"
        and r["entry"].get("expected_support", True)
        and r["analysis"]["exception_type"] is not None
    ]

    groups: dict[str, list[dict]] = {}
    for res in ran:
        key = res["entry"]["group"] or f"__unique__{res['id']}"
        groups.setdefault(key, []).append(res)

    group_results = []
    for key, members in groups.items():
        if len(members) < 2:
            continue
        fps = {m["analysis"]["fingerprint"] for m in members}
        group_results.append(
            {
                "group": key,
                "members": [m["id"] for m in members],
                "fingerprints": sorted(fps),
                "all_match": len(fps) == 1,
            }
        )

    # Cross-group collisions: different groups sharing a fingerprint.
    fp_to_groups: dict[str, set[str]] = {}
    for key, members in groups.items():
        for m in members:
            fp_to_groups.setdefault(m["analysis"]["fingerprint"], set()).add(key)
    collisions = sorted(fp for fp, keys in fp_to_groups.items() if len(keys) > 1)
    collision_details = []
    for fp in collisions:
        members = sorted(m["id"] for m in ran if m["analysis"]["fingerprint"] == fp)
        collision_details.append(
            {
                "fingerprint": fp,
                "groups": sorted(fp_to_groups[fp]),
                "members": members,
            }
        )

    declared = sum(1 for g in group_results if g["all_match"])
    return {
        "declared_groups": group_results,
        "groups_fully_detected": declared,
        "groups_total": len(group_results),
        "cross_group_collisions": collisions,
        "cross_group_collision_details": collision_details,
        "pass": declared == len(group_results) and not collisions,
    }


def detection_stats(results: list[dict]) -> dict:
    """Detection accuracy plus false-positive / false-negative rates.

    Denominators (documented): false-positive rate uses all cases expected
    NOT to contain an error; false-negative rate uses all cases expected to
    contain one. Cases that could not run are excluded and reported as such.
    """
    ran = [r for r in results if r["run"]["status"] == "ok"]
    expected_error = [r for r in ran if r["entry"].get("expected_detected", True)]
    expected_nonerror = [r for r in ran if not r["entry"].get("expected_detected", True)]

    true_positive = sum(1 for r in expected_error if r["analysis"]["detected"])
    false_negative = len(expected_error) - true_positive
    false_positive = sum(1 for r in expected_nonerror if r["analysis"]["detected"])
    true_negative = len(expected_nonerror) - false_positive

    return {
        "total": len(ran),
        "correct": true_positive + true_negative,
        "accuracy": f"{true_positive + true_negative}/{len(ran)}",
        "true_positive": true_positive,
        "false_negative": false_negative,
        "false_positive": false_positive,
        "true_negative": true_negative,
        "false_positive_rate": (
            round(false_positive / len(expected_nonerror), 4) if expected_nonerror else None
        ),
        "false_negative_rate": (
            round(false_negative / len(expected_error), 4) if expected_error else None
        ),
        "false_positive_ids": [r["id"] for r in expected_nonerror if r["analysis"]["detected"]],
        "false_negative_ids": [r["id"] for r in expected_error if not r["analysis"]["detected"]],
    }


def check_stats(results: list[dict], name: str) -> dict:
    """Aggregate one named check across all evaluated cases."""
    applicable = 0
    passed = 0
    failed: list[dict] = []
    for res in results:
        for check in res["checks"]:
            if check["check"] != name:
                continue
            applicable += 1
            if check["passed"]:
                passed += 1
            else:
                failed.append(
                    {"id": res["id"], "expected": check["expected"], "actual": check["actual"]}
                )
    return {
        "passed": passed,
        "total": applicable,
        "accuracy": f"{passed}/{applicable}" if applicable else "n/a",
        "failed": failed,
    }


def unsupported_stats(results: list[dict]) -> dict:
    ran = [r for r in results if r["run"]["status"] == "ok"]
    unsupported = [r["id"] for r in ran if not r["entry"].get("expected_support", True)]
    graceful = [
        r["id"]
        for r in ran
        if not r["entry"].get("expected_support", True) and r["analysis"]["exception_type"] is None
    ]
    return {
        "count": len(unsupported),
        "ids": unsupported,
        "handled_gracefully": len(graceful),
    }


def composition_stats(results: list[dict]) -> dict:
    """Dataset composition by origin, source, language, and split."""

    def tally(key_fn) -> dict:
        counts: dict[str, int] = {}
        for res in results:
            key = str(key_fn(res["entry"]))
            counts[key] = counts.get(key, 0) + 1
        return dict(sorted(counts.items()))

    return {
        "total": len(results),
        "by_origin": tally(lambda e: e.get("origin", "existing")),
        "by_source": tally(lambda e: e.get("source_name", "traceback-benchmark")),
        "by_language": tally(lambda e: e.get("language", "unknown")),
        "by_split": tally(lambda e: e.get("split", "dev")),
    }


def build_split_report(results: list[dict]) -> dict:
    """Metrics for one slice of results (whole dataset or one split)."""
    ran = [r for r in results if r["run"]["status"] == "ok"]
    latencies = [r["analysis"]["latency_ms"] for r in ran]
    return {
        "cases": len(results),
        "ran": len(ran),
        "not_run": [
            {"id": r["id"], "status": r["run"]["status"], "reason": r["run"]["reason"]}
            for r in results
            if r["run"]["status"] != "ok"
        ],
        "overall_passed": sum(1 for r in ran if case_passed(r["checks"])),
        "detection": detection_stats(results),
        "parsing": check_stats(results, "exception_type"),
        "language_detection": check_stats(results, "language"),
        "frame_extraction": {
            "top_file": check_stats(results, "top_file"),
            "frame_count_min": check_stats(results, "frame_count_min"),
            "has_frames": check_stats(results, "has_frames"),
        },
        "categorization": check_stats(results, "category"),
        "graceful_unsupported": check_stats(results, "graceful_unsupported"),
        "unsupported_formats": unsupported_stats(results),
        "pipeline_latency_ms": latency_stats(latencies),
    }


def node_version() -> str:
    node = shutil.which("node")
    if not node:
        return "not installed"
    return subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip()


def build_report(
    results: list[dict], ai_phase: dict, offline: dict, dups: dict, started: str, git_commit: str
) -> dict:
    splits = {}
    for split in ("dev", "holdout"):
        slice_results = [r for r in results if r["entry"].get("split", "dev") == split]
        if slice_results:
            splits[split] = build_split_report(slice_results)

    return {
        "started_utc": started,
        "git_commit": git_commit,
        "environment": {
            "python": platform.python_version(),
            "node": node_version(),
            "os": platform.system(),
            "arch": platform.machine(),
        },
        "composition": composition_stats(results),
        "overall": build_split_report(results),
        "splits": splits,
        "duplicates": dups,
        "ai": ai_phase,
        "offline": offline,
        "results": results,
    }


# ---------------------------------------------------------------------------
# CSV export (raw per-case results, one row per case)
# ---------------------------------------------------------------------------

CSV_FIELDS = [
    "case_id",
    "source_name",
    "source_url",
    "source_commit",
    "original_case_id",
    "language",
    "origin",
    "dataset_split",
    "runner",
    "expected_detected",
    "detected",
    "expected_error_type",
    "actual_error_type",
    "expected_category",
    "actual_category",
    "expected_stack_frames",
    "actual_stack_frames",
    "expected_top_file",
    "actual_top_file",
    "expected_duplicate_group",
    "actual_duplicate_group",
    "latency_ms",
    "passed",
    "failure_reason",
]


def write_csv(results: list[dict], path: Path) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for res in results:
            entry, run = res["entry"], res["run"]
            analysis = res["analysis"]
            ran = run["status"] == "ok" and analysis is not None
            writer.writerow(
                {
                    "case_id": res["id"],
                    "source_name": entry.get("source_name", "traceback-benchmark"),
                    "source_url": entry.get("source_url", ""),
                    "source_commit": entry.get("source_commit", ""),
                    "original_case_id": entry.get("original_case_id", ""),
                    "language": entry.get("language", ""),
                    "origin": entry.get("origin", "existing"),
                    "dataset_split": entry.get("split", "dev"),
                    "runner": entry["runner"],
                    "expected_detected": entry.get("expected_detected", True),
                    "detected": analysis["detected"] if ran else "",
                    "expected_error_type": entry.get("expected_exception") or "",
                    "actual_error_type": analysis["exception_type"] or "" if ran else "",
                    "expected_category": entry.get("expected_category") or "",
                    "actual_category": analysis["category"] if ran else "",
                    "expected_stack_frames": entry.get("expected_frames_min", ""),
                    "actual_stack_frames": analysis["frame_count"] if ran else "",
                    "expected_top_file": entry.get("expected_top_file") or "",
                    "actual_top_file": analysis["top_file"] or "" if ran else "",
                    "expected_duplicate_group": entry.get("group") or "",
                    "actual_duplicate_group": (analysis["fingerprint"] if ran else ""),
                    "latency_ms": analysis["latency_ms"] if ran else "",
                    "passed": case_passed(res["checks"]) if ran else "",
                    "failure_reason": failure_reason(res["checks"]) if ran else run["reason"],
                }
            )


# ---------------------------------------------------------------------------
# Markdown report
# ---------------------------------------------------------------------------


def fmt_ms(stats: dict) -> str:
    if stats.get("count", 0) == 0:
        return "n/a"
    return (
        f"median {stats['median']} / p95 {stats['p95']} / p99 {stats['p99']} / "
        f"min {stats['min']} / max {stats['max']} ms"
    )


def fmt_split_table(split: str, report: dict) -> list[str]:
    det = report["detection"]
    lines = [
        f"### {split.capitalize()} split",
        "",
        f"- Cases: {report['ran']}/{report['cases']} analyzed",
        f"- Overall pass (all applicable checks): **{report['overall_passed']}/{report['ran']}**",
        f"- Detection: {det['accuracy']} "
        f"(FP rate {det['false_positive_rate']}, FN rate {det['false_negative_rate']})",
        f"- Parsing (exception type): {report['parsing']['accuracy']}",
        f"- Categorization: {report['categorization']['accuracy']}",
        f"- Top-frame file: {report['frame_extraction']['top_file']['accuracy']}",
        f"- Latency: {fmt_ms(report['pipeline_latency_ms'])}",
        "",
    ]
    return lines


def render_markdown(report: dict) -> str:
    overall = report["overall"]
    det = overall["detection"]
    comp = report["composition"]
    lines = [
        "# Traceback benchmark results",
        "",
        f"- **Run (UTC):** {report['started_utc']}",
        f"- **Git commit:** {report['git_commit']}",
        f"- **Environment:** Python {report['environment']['python']}, "
        f"Node {report['environment']['node']}, "
        f"{report['environment']['os']} {report['environment']['arch']}",
        f"- **Cases:** {overall['ran']}/{overall['cases']} analyzed",
        "",
        "## Dataset composition",
        "",
        "- By origin: " + ", ".join(f"{k}={v}" for k, v in comp["by_origin"].items()),
        "- By language: " + ", ".join(f"{k}={v}" for k, v in comp["by_language"].items()),
        "- By split: " + ", ".join(f"{k}={v}" for k, v in comp["by_split"].items()),
        f"- Unsupported formats: {overall['unsupported_formats']['count']} "
        f"({overall['unsupported_formats']['handled_gracefully']} handled gracefully)",
        "",
        "> Machine-specific results. Re-run `python3 benchmarks/run_benchmarks.py` "
        "to regenerate for your machine. Numbers are never copied between machines.",
        "",
        "## Accuracy",
        "",
        "| Metric | Result |",
        "| --- | --- |",
        f"| Error detection | **{det['accuracy']}** "
        f"(FP {det['false_positive']}, FN {det['false_negative']}) |",
        f"| Parsing (exception type) | **{overall['parsing']['accuracy']}** |",
        f"| Language detection | {overall['language_detection']['accuracy']} |",
        f"| Categorization | **{overall['categorization']['accuracy']}** |",
        f"| Top-frame file detection | {overall['frame_extraction']['top_file']['accuracy']} |",
        "| Duplicate groups fully detected "
        f"| {report['duplicates']['groups_fully_detected']}/"
        f"{report['duplicates']['groups_total']} |",
        f"| Cross-group fingerprint collisions "
        f"| {len(report['duplicates']['cross_group_collisions'])} |",
        f"| Deterministic pipeline latency | {fmt_ms(overall['pipeline_latency_ms'])} |",
    ]

    ai_phase = report["ai"]
    if ai_phase.get("ran"):
        lines.append(
            f"| AI diagnostic accuracy (live) | **{ai_phase['accuracy']} relevant** "
            f"({ai_phase['ai_succeeded']}/{ai_phase['fixtures_attempted']} AI responses, "
            f"model {ai_phase['model']}) |"
        )
        lines.append(f"| AI latency | {fmt_ms(ai_phase['latency_ms'])} |")
    else:
        reason = ai_phase.get("reason", "not run")
        lines.append(f"| AI diagnostic accuracy | not measured — {reason} |")

    offline = report["offline"]
    if offline.get("ran"):
        status = "CLEAN baseline fallback" if offline["fell_back_cleanly"] else "PROBLEM — see JSON"
        lines.append(
            f"| Offline fallback | {status} "
            f"(source={offline['source']}, {offline['in_process_latency_ms']} ms) |"
        )
    else:
        lines.append(f"| Offline fallback | not measured — {offline.get('reason', 'not run')} |")

    lines += ["", "## Dev vs holdout", ""]
    for split, split_report in report["splits"].items():
        lines += fmt_split_table(split, split_report)

    # The full per-case table lives in the CSV; Markdown lists only failures
    # and unsupported cases so the report stays readable at ~500 cases.
    lines += [
        "",
        "## Failed cases",
        "",
        "| Case | Split | Origin | Failure |",
        "| --- | --- | --- | --- |",
    ]
    failures = 0
    for res in report["results"]:
        if res["run"]["status"] != "ok":
            lines.append(
                f"| {res['id']} | {res['entry'].get('split', 'dev')} "
                f"| {res['entry'].get('origin', 'existing')} "
                f"| not run: {res['run']['status']} — {res['run']['reason']} |"
            )
            failures += 1
        elif not case_passed(res["checks"]):
            lines.append(
                f"| {res['id']} | {res['entry'].get('split', 'dev')} "
                f"| {res['entry'].get('origin', 'existing')} "
                f"| {failure_reason(res['checks'])} |"
            )
            failures += 1
    if failures == 0:
        lines.append("| — | — | — | no failures 🎉 |")

    lines += ["", "## Duplicate detection", ""]
    dups = report["duplicates"]
    for g in dups["declared_groups"]:
        status = (
            "✅ all members share one fingerprint" if g["all_match"] else "❌ fingerprints differ"
        )
        lines.append(f"- **{g['group']}** ({len(g['members'])} members): {status}")
    if dups["cross_group_collisions"]:
        lines.append(
            f"- ❌ Cross-group fingerprint collisions: {len(dups['cross_group_collisions'])}"
        )
        for detail in dups.get("cross_group_collision_details", []):
            lines.append(
                f"  - `{detail['fingerprint']}`: " + ", ".join(f"`{m}`" for m in detail["members"])
            )
    else:
        lines.append("- ✅ No fingerprint shared between different error groups.")

    if ai_phase.get("ran"):
        lines += [
            "",
            "## Live AI detail",
            "",
            "| Fixture | Source | Relevant | Latency (ms) |",
            "| --- | --- | --- | --- |",
        ]
        for r in ai_phase["per_fixture"]:
            mark = "✅" if r["relevant"] else "❌"
            lines.append(f"| {r['id']} | {r['source']} | {mark} | {r['latency_ms']} |")
    else:
        reason = ai_phase.get("reason", "not run")
        lines += ["", "## Live AI detail", "", f"Not measured: {reason}"]

    lines += [
        "",
        "## Method",
        "",
        "1. Executable fixtures are deliberately broken programs; the runner executes",
        "   them and captures the **real** traceback from stderr. Static log fixtures",
        "   (malformed, truncated, non-error, unsupported formats) are read from disk.",
        "2. Each log goes through the actual production pipeline:",
        "   `parsers.parse_log` → `categorizer.categorize` → `fingerprint.compute_fingerprint`.",
        "3. Latency covers the deterministic pipeline only — no database, network, or",
        "   AI work. Percentiles use the nearest-rank method.",
        "4. Criteria are declared in `fixtures/manifest.json` and explained in",
        "   `benchmarks/README.md` (methodology, metric denominators, attribution).",
        "5. The offline check runs `analyze_with_ai` in a subprocess against a dead",
        "   endpoint and requires a clean deterministic baseline (never an error).",
        "",
    ]
    return "\n".join(lines)


def git_commit() -> str:
    try:
        return (
            subprocess.run(
                ["git", "rev-parse", "HEAD"],
                capture_output=True,
                text=True,
                cwd=REPO_ROOT,
                timeout=10,
            ).stdout.strip()
            or "unknown"
        )
    except OSError:
        return "unknown"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--ai",
        action="store_true",
        help="also measure live AI accuracy (skipped honestly if no server)",
    )
    ap.add_argument("--only", metavar="SUBSTR", help="only fixtures whose id contains SUBSTR")
    ap.add_argument(
        "--split",
        choices=["dev", "holdout"],
        help="only fixtures in this dataset split (default: both)",
    )
    ap.add_argument("--out-dir", default=str(BENCH_DIR / "results"))
    args = ap.parse_args()

    started = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    fixtures = load_manifest(args.only, args.split)

    results = []
    for i, entry in enumerate(fixtures, 1):
        run = run_fixture(entry)
        analysis = analyze_trace(run["stderr"]) if run["status"] == "ok" else None
        checks = evaluate_case(entry, analysis) if analysis else []
        results.append(
            {
                "id": entry["id"],
                "entry": entry,
                "run": run,
                "analysis": analysis,
                "checks": checks,
            }
        )
        if i % 50 == 0 or i == len(fixtures):
            print(f"  … {i}/{len(fixtures)} fixtures processed", file=sys.stderr)

    dups = duplicate_analysis(results)
    ai_phase = (
        run_ai_phase(results)
        if args.ai
        else {"ran": False, "reason": "--ai not passed; no live AI results are claimed."}
    )
    offline = run_offline_phase(results)

    report = build_report(results, ai_phase, offline, dups, started, git_commit())

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    json_path = out_dir / f"benchmarks-{stamp}.json"
    md_path = out_dir / f"benchmarks-{stamp}.md"
    csv_path = out_dir / f"benchmarks-{stamp}.csv"
    json_path.write_text(json.dumps(report, indent=2))
    md_path.write_text(render_markdown(report))
    write_csv(results, csv_path)

    overall = report["overall"]
    det = overall["detection"]
    print(
        f"\nDetection:      {det['accuracy']} "
        f"(FP {det['false_positive']}, FN {det['false_negative']})"
    )
    print(f"Parsing:        {overall['parsing']['accuracy']}")
    print(f"Categorization: {overall['categorization']['accuracy']}")
    print(
        f"Duplicates:     {dups['groups_fully_detected']}/{dups['groups_total']} groups, "
        f"{len(dups['cross_group_collisions'])} collisions"
    )
    print(f"Pipeline:       {fmt_ms(overall['pipeline_latency_ms'])}")
    for split, split_report in report["splits"].items():
        print(
            f"  {split}: pass {split_report['overall_passed']}/{split_report['ran']}, "
            f"detection {split_report['detection']['accuracy']}"
        )
    print(f"AI:             {ai_phase.get('accuracy', 'not run')}")
    offline_status = "clean fallback" if offline.get("fell_back_cleanly") else "see report"
    print(f"Offline:        {offline_status}")
    print(f"\nWrote {json_path}\nWrote {md_path}\nWrote {csv_path}")


if __name__ == "__main__":
    main()
