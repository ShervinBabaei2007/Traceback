#!/usr/bin/env python3
"""Reproducible benchmark suite for Traceback's analysis pipeline.

Runs every deliberately broken fixture program, captures its REAL traceback,
and measures:

- Stack trace parsing accuracy   (language, exception type, frames)
- Error categorization accuracy  (category matches the manifest expectation)
- Duplicate detection accuracy   (same-error fixtures fingerprint alike,
                                  different-error fixtures never collide)
- Analysis latency               (parse + categorize + fingerprint)
- AI diagnostic accuracy         (--ai only; skipped honestly when no live
                                  server is reachable)
- Offline behavior               (AI server unreachable -> deterministic
                                  baseline fallback, never an error)

Evaluation criteria are defined in benchmarks/README.md. Results are written
to benchmarks/results/ as JSON + Markdown. Nothing is ever fabricated: if a
phase cannot run, the report says so.

Usage:
    python3 benchmarks/run_benchmarks.py            # deterministic phases
    python3 benchmarks/run_benchmarks.py --ai       # + live AI accuracy
    python3 benchmarks/run_benchmarks.py --only js  # filter fixture ids
"""
from __future__ import annotations

import argparse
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


def load_manifest(only: str | None) -> list[dict]:
    manifest = json.loads((FIXTURES_DIR / "manifest.json").read_text())
    fixtures = manifest["fixtures"]
    if only:
        fixtures = [f for f in fixtures if only.lower() in f["id"].lower()]
        if not fixtures:
            sys.exit(f"No fixtures match --only {only!r}")
    return fixtures


def run_fixture(entry: dict) -> dict:
    """Execute the broken program and capture its real traceback."""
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
            cmd, capture_output=True, text=True,
            timeout=FIXTURE_TIMEOUT_SECONDS, cwd=path.parent,
        )
    except subprocess.TimeoutExpired:
        return {"status": "timeout", "reason": "fixture timed out", "stderr": ""}
    stderr = proc.stderr or ""
    if not stderr.strip():
        return {"status": "no-error", "reason": "program produced no traceback", "stderr": ""}
    return {"status": "ok", "reason": "", "stderr": stderr}


def analyze_trace(log: str) -> dict:
    """Run the deterministic pipeline and time it. Returns metrics."""
    start = time.perf_counter()
    parsed = parsers.parse_log(log)
    category = categorizer.categorize(parsed)
    fp = fingerprint.compute_fingerprint(parsed)
    elapsed_ms = (time.perf_counter() - start) * 1000
    top = parsed.frames[0] if parsed.frames else None
    top_file = Path(top.file).name if top and top.file else None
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
        "latency_ms": round(elapsed_ms, 2),
    }


def relevance_ok(entry: dict, result: dict) -> bool:
    """AI output is 'relevant' if it names the error or hits a keyword.

    Criteria (see README): the expected exception name (case-insensitive) OR
    at least one fixture keyword must appear in the explanation text.
    """
    text = " ".join(
        str(result.get(key) or "")
        for key in ("summary", "what_happened", "why")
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
        if res["run"]["status"] != "ok":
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
        per_fixture.append({
            "id": res["id"],
            "source": result.get("source"),
            "relevant": result.get("source") == "ai" and relevance_ok(res["entry"], result),
            "latency_ms": round(latency_ms, 1),
        })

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
        capture_output=True, text=True, timeout=120, env=env,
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
        and data["has_summary"] and data["has_how_to_fix"],
        "in_process_latency_ms": data["latency_ms"],
        "wall_time_ms": round(wall_ms, 1),
    }


def latency_stats(values: list[float]) -> dict:
    if not values:
        return {"count": 0}
    return {
        "count": len(values),
        "min": round(min(values), 1),
        "median": round(statistics.median(values), 1),
        "mean": round(statistics.mean(values), 1),
        "max": round(max(values), 1),
    }


def duplicate_analysis(results: list[dict]) -> dict:
    """Group-level recall + cross-group false-merge check.

    Criteria: every declared duplicate group must share ONE fingerprint
    (recall); no two fixtures from different groups may share a fingerprint
    (precision). Fixtures with group=null are each their own group.
    """
    ran = [r for r in results if r["run"]["status"] == "ok"]

    groups: dict[str, list[dict]] = {}
    for res in ran:
        key = res["entry"]["group"] or f"__unique__{res['id']}"
        groups.setdefault(key, []).append(res)

    group_results = []
    for key, members in groups.items():
        if len(members) < 2:
            continue
        fps = {m["analysis"]["fingerprint"] for m in members}
        group_results.append({
            "group": key,
            "members": [m["id"] for m in members],
            "fingerprints": sorted(fps),
            "all_match": len(fps) == 1,
        })

    # Cross-group collisions: different groups sharing a fingerprint.
    fp_to_groups: dict[str, set[str]] = {}
    for key, members in groups.items():
        for m in members:
            fp_to_groups.setdefault(m["analysis"]["fingerprint"], set()).add(key)
    collisions = sorted(
        fp for fp, keys in fp_to_groups.items() if len(keys) > 1
    )

    declared = sum(1 for g in group_results if g["all_match"])
    return {
        "declared_groups": group_results,
        "groups_fully_detected": declared,
        "groups_total": len(group_results),
        "cross_group_collisions": collisions,
        "pass": declared == len(group_results) and not collisions,
    }


def node_version() -> str:
    node = shutil.which("node")
    if not node:
        return "not installed"
    return subprocess.run(
        ["node", "--version"], capture_output=True, text=True
    ).stdout.strip()


def build_report(results: list[dict], ai_phase: dict, offline: dict,
                 dups: dict, started: str) -> dict:
    ran = [r for r in results if r["run"]["status"] == "ok"]

    def parse_ok(r: dict) -> bool:
        an, entry = r["analysis"], r["entry"]
        return (an["language"] == entry["language"]
                and an["exception_type"] == entry["expected_exception"]
                and an["frame_count"] > 0
                and an["top_line"] is not None)

    parse_pass = [r for r in ran if parse_ok(r)]
    cat_pass = [r for r in ran if r["analysis"]["category"] == r["entry"]["expected_category"]]
    top_file_pass = [
        r for r in ran
        if r["analysis"]["top_file"] == r["entry"]["expected_top_file"]
    ]
    parse_failed = [r["id"] for r in ran if not parse_ok(r)]
    top_file_failed = [
        r["id"] for r in ran if r["analysis"]["top_file"] != r["entry"]["expected_top_file"]
    ]
    cat_failed = [
        {"id": r["id"], "expected": r["entry"]["expected_category"],
         "got": r["analysis"]["category"]}
        for r in ran if r["analysis"]["category"] != r["entry"]["expected_category"]
    ]
    latencies = [r["analysis"]["latency_ms"] for r in ran]

    return {
        "started_utc": started,
        "environment": {
            "python": platform.python_version(),
            "node": node_version(),
            "os": platform.system(),
            "arch": platform.machine(),
        },
        "fixtures_total": len(results),
        "fixtures_ran": len(ran),
        "fixtures_skipped": [
            {"id": r["id"], "reason": r["run"]["reason"]}
            for r in results if r["run"]["status"] != "ok"
        ],
        "parsing": {
            "passed": len(parse_pass),
            "total": len(ran),
            "accuracy": f"{len(parse_pass)}/{len(ran)}",
            "failed": parse_failed,
        },
        "top_file_detection": {
            "passed": len(top_file_pass),
            "total": len(ran),
            "failed": top_file_failed,
        },
        "categorization": {
            "passed": len(cat_pass),
            "total": len(ran),
            "accuracy": f"{len(cat_pass)}/{len(ran)}",
            "failed": cat_failed,
        },
        "duplicates": dups,
        "pipeline_latency_ms": latency_stats(latencies),
        "ai": ai_phase,
        "offline": offline,
        "results": results,
    }


def fmt_ms(stats: dict) -> str:
    if stats.get("count", 0) == 0:
        return "n/a"
    return (f"min {stats['min']} / median {stats['median']} / "
            f"mean {stats['mean']} / max {stats['max']} ms")


def render_markdown(report: dict) -> str:
    lines = [
        "# Traceback benchmark results",
        "",
        f"- **Run (UTC):** {report['started_utc']}",
        f"- **Environment:** Python {report['environment']['python']}, "
        f"Node {report['environment']['node']}, "
        f"{report['environment']['os']} {report['environment']['arch']}",
        f"- **Fixtures:** {report['fixtures_ran']}/{report['fixtures_total']} executed "
        "successfully (real tracebacks captured by running the broken programs)",
        "",
        "> Machine-specific results. Re-run `python3 benchmarks/run_benchmarks.py` "
        "(add `--ai` with a live server) to regenerate for your machine. "
        "Numbers are never copied between machines.",
        "",
        "## Accuracy",
        "",
        "| Metric | Result |",
        "| --- | --- |",
        f"| Parsing (language + exception + frames) "
        f"| **{report['parsing']['accuracy']}** |",
        f"| Top-frame file detection "
        f"| {report['top_file_detection']['passed']}/{report['top_file_detection']['total']} |",
        f"| Categorization | **{report['categorization']['accuracy']}** |",
    ]

    dups = report["duplicates"]
    lines.append(
        f"| Duplicate groups fully detected "
        f"| {dups['groups_fully_detected']}/{dups['groups_total']} |"
    )
    lines.append(
        f"| Cross-group fingerprint collisions "
        f"| {len(dups['cross_group_collisions'])} |"
    )
    lines.append(
        f"| Deterministic pipeline latency "
        f"| {fmt_ms(report['pipeline_latency_ms'])} |"
    )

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
        status = ("CLEAN baseline fallback" if offline["fell_back_cleanly"]
                  else "PROBLEM — see JSON")
        lines.append(
            f"| Offline fallback | {status} "
            f"(source={offline['source']}, {offline['in_process_latency_ms']} ms) |"
        )
    else:
        reason = offline.get("reason", "not run")
        lines.append(f"| Offline fallback | not measured — {reason} |")

    lines += ["", "## Per-fixture results", "",
              "| Fixture | Language | Exception expected → got "
              "| Category expected → got | Parse | Category |",
              "| --- | --- | --- | --- | --- | --- |"]
    for res in report["results"]:
        entry, an, run = res["entry"], res["analysis"], res["run"]
        if run["status"] != "ok":
            lines.append(
                f"| {res['id']} | {entry['language']} | — | — "
                f"| skipped ({run['reason']}) | — |"
            )
            continue
        exc_ok = an["exception_type"] == entry["expected_exception"]
        cat_ok = an["category"] == entry["expected_category"]
        parse_ok = (an["language"] == entry["language"] and exc_ok
                    and an["frame_count"] > 0 and an["top_line"] is not None)
        lines.append(
            f"| {res['id']} | {an['language']} | {entry['expected_exception']} → "
            f"{an['exception_type'] or '∅'} | {entry['expected_category']} → {an['category']} | "
            f"{'✅' if parse_ok else '❌'} | {'✅' if cat_ok else '❌'} |"
        )

    lines += ["", "## Duplicate detection", ""]
    for g in dups["declared_groups"]:
        status = ("✅ all members share one fingerprint" if g["all_match"]
                  else "❌ fingerprints differ")
        lines.append(f"- **{g['group']}** ({', '.join(g['members'])}): {status}")
    if dups["cross_group_collisions"]:
        lines.append(
            f"- ❌ Collisions between different groups: {dups['cross_group_collisions']}"
        )
    else:
        lines.append("- ✅ No fingerprint shared between different error groups.")

    if ai_phase.get("ran"):
        lines += ["", "## Live AI detail", "",
                  "| Fixture | Source | Relevant | Latency (ms) |",
                  "| --- | --- | --- | --- |"]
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
        "1. Each fixture is a deliberately broken program; the runner executes it and",
        "   captures the **real** traceback from stderr (no hand-written logs).",
        "2. The captured log goes through the actual production pipeline:",
        "   `parsers.parse_log` → `categorizer.categorize` → `fingerprint.compute_fingerprint`.",
        "3. Criteria are declared in `fixtures/manifest.json` and explained in",
        "   `benchmarks/README.md`. AI relevance = expected exception name or a",
        "   fixture keyword appears in summary/what_happened/why.",
        "4. The offline check runs `analyze_with_ai` in a subprocess against a dead",
        "   endpoint and requires a clean deterministic baseline (never an error).",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--ai", action="store_true",
                    help="also measure live AI accuracy (skipped honestly if no server)")
    ap.add_argument("--only", metavar="SUBSTR", help="only fixtures whose id contains SUBSTR")
    ap.add_argument("--out-dir", default=str(BENCH_DIR / "results"))
    args = ap.parse_args()

    started = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    fixtures = load_manifest(args.only)

    results = []
    for entry in fixtures:
        run = run_fixture(entry)
        analysis = analyze_trace(run["stderr"]) if run["status"] == "ok" else None
        results.append({"id": entry["id"], "entry": entry, "run": run, "analysis": analysis})
        status = "ok" if run["status"] == "ok" else f"{run['status']}: {run['reason']}"
        print(f"  ran {entry['id']}: {status}", file=sys.stderr)

    dups = duplicate_analysis(results)
    ai_phase = run_ai_phase(results) if args.ai else {
        "ran": False, "reason": "--ai not passed; no live AI results are claimed."}
    offline = run_offline_phase(results)

    report = build_report(results, ai_phase, offline, dups, started)

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    json_path = out_dir / f"benchmarks-{stamp}.json"
    md_path = out_dir / f"benchmarks-{stamp}.md"
    json_path.write_text(json.dumps(report, indent=2))
    md_path.write_text(render_markdown(report))

    print(f"\nParsing:        {report['parsing']['accuracy']}")
    print(f"Categorization: {report['categorization']['accuracy']}")
    print(f"Duplicates:     {dups['groups_fully_detected']}/{dups['groups_total']} groups, "
          f"{len(dups['cross_group_collisions'])} collisions")
    print(f"Pipeline:       {fmt_ms(report['pipeline_latency_ms'])}")
    print(f"AI:             {ai_phase.get('accuracy', 'not run')}")
    offline_status = ("clean fallback" if offline.get("fell_back_cleanly")
                      else "see report")
    print(f"Offline:        {offline_status}")
    print(f"\nWrote {json_path}\nWrote {md_path}")


if __name__ == "__main__":
    main()
