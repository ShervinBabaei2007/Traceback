#!/usr/bin/env python3
"""Live AI evaluation for a fixed subset of the Traceback benchmark dataset.

This is intentionally separate from ``run_benchmarks.py``: deterministic
pipeline results and live-model results are different measurements and are
never mixed into one score. This runner:

1. Loads a frozen case list from ``sources/ai-selection.json``.
2. Runs each fixture through the real parser and the real ``app.ai`` client.
3. Records automated correctness/relevance/education/grounding proxies.
4. Optionally asks the same local model to score the explanation on a fixed
   rubric (model-based qualitative review, not human review).
5. Verifies the offline fallback independently.
6. Writes raw per-case CSV, JSON, and a Markdown report.

Nothing is fabricated. If the server is unreachable, the run says so and
exits non-zero; no AI numbers are claimed.

Usage:
    backend/.venv/bin/python benchmarks/run_ai_benchmarks.py --judge
"""

from __future__ import annotations

import argparse
import csv
import json
import platform
import re
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx

BENCH_DIR = Path(__file__).resolve().parent
REPO_ROOT = BENCH_DIR.parent
FIXTURES_DIR = BENCH_DIR / "fixtures"
SOURCES_DIR = BENCH_DIR / "sources"
sys.path.insert(0, str(REPO_ROOT / "backend"))
sys.path.insert(0, str(BENCH_DIR))

import run_benchmarks as rb  # noqa: E402

from app import ai  # noqa: E402

SELECTION_PATH = SOURCES_DIR / "ai-selection.json"
MIN_CASES = 30
MAX_CASES = 50
MAX_BEGINNER_WORDS = 500

FILE_REF_RE = re.compile(
    r"[A-Za-z0-9_./\\-]+\.(?:py|pyw|js|jsx|ts|tsx|java|go|rs|rb|php|cs|c|cpp|h|hpp)\b"
)
LINE_REF_RE = re.compile(r"\bline\s+(\d+)\b", re.IGNORECASE)
HEDGE_RE = re.compile(
    r"\b(likely|possible|possibly|perhaps|may|might|could|appears?|suggests?|"
    r"hypothes[ie]s?|probably|seems?)\b",
    re.IGNORECASE,
)
# Explicit statements that something is unknown/unverified also count as
# appropriately non-committal, e.g. "Unknown: whether main catches this".
UNCERTAINTY_RE = re.compile(
    r"\b(unknown|cannot (?:be )?(?:confirm|confirmed|check|checked|verify|verified)|"
    r"not (?:provided|shown|visible)|no source|unclear|unconfirmed)\b",
    re.IGNORECASE,
)


def cause_is_hedged(text: str) -> bool:
    return bool(HEDGE_RE.search(text) or UNCERTAINTY_RE.search(text))


def expected_file_basename(value: str | None) -> str | None:
    """Normalize a manifest file expectation.

    Some upstream captures carry an uncertain ``?`` marker (``test.jsx?``) or
    an unknown top file (``?``). A bare ``?`` is not an expectation; a trailing
    ``?`` is stripped so the named file can still be checked.
    """
    if not value:
        return None
    cleaned = value.strip().rstrip("?").strip()
    if not cleaned:
        return None
    return rb.frame_basename(cleaned).lower()


REQUIRED_RESPONSE_FIELDS = (
    "summary",
    "what_happened",
    "where_it_happens",
    "why",
    "how_to_fix",
    "concept_to_learn",
    "how_to_prevent",
)


def load_selection(path: Path = SELECTION_PATH) -> dict:
    selection = json.loads(path.read_text())
    cases = selection["cases"]
    if not MIN_CASES <= len(cases) <= MAX_CASES:
        sys.exit(f"selection must contain {MIN_CASES}-{MAX_CASES} cases, found {len(cases)}")
    ids = [case["id"] for case in cases]
    if len(ids) != len(set(ids)):
        sys.exit("selection contains duplicate ids")
    manifest = json.loads((FIXTURES_DIR / "manifest.json").read_text())["fixtures"]
    by_id = {entry["id"]: entry for entry in manifest}
    missing = [case_id for case_id in ids if case_id not in by_id]
    if missing:
        sys.exit(f"selection ids missing from manifest: {missing}")
    selection["cases"] = [{**case, "entry": by_id[case["id"]]} for case in cases]
    return selection


def flatten_text(result: dict, keys: tuple[str, ...]) -> str:
    parts: list[str] = []
    for key in keys:
        value = result.get(key)
        if isinstance(value, list):
            parts.extend(str(item) for item in value)
        elif value:
            parts.append(str(value))
    return "\n".join(parts)


def education_checks(result: dict) -> tuple[bool, dict]:
    text = flatten_text(result, REQUIRED_RESPONSE_FIELDS)
    word_count = len(text.split())
    checks = {
        "summary_present": len(str(result.get("summary") or "").strip()) >= 20,
        "what_happened_substantive": len(str(result.get("what_happened") or "").strip()) >= 40,
        "where_present": len(str(result.get("where_it_happens") or "").strip()) >= 10,
        "why_present": len(result.get("why") or []) >= 1,
        "fix_steps": len(result.get("how_to_fix") or []) >= 2,
        "concept_present": len(str(result.get("concept_to_learn") or "").strip()) >= 15,
        "prevention_present": len(result.get("how_to_prevent") or []) >= 1,
        "within_length_budget": word_count <= MAX_BEGINNER_WORDS,
    }
    return all(checks.values()), {"checks": checks, "word_count": word_count}


def grounding_checks(entry: dict, analysis: dict, log_text: str, result: dict) -> dict:
    """Cheap, explicitly limited hallucination proxies.

    These catch fabricated file/line references in the "where" answer and
    unhedged causal claims. They do NOT prove factual correctness: only a
    human who knows the code can do that. The report says so.
    """
    parsed_files = {
        rb.frame_basename(frame.get("file", "")).lower()
        for frame in analysis.get("frames") or []
        if frame.get("file")
    }
    log_files = {rb.frame_basename(match).lower() for match in FILE_REF_RE.findall(log_text)}
    allowed_files = parsed_files | log_files
    if entry.get("expected_top_file"):
        allowed_files.add(rb.frame_basename(entry["expected_top_file"]).lower())

    where_text = str(result.get("where_it_happens") or "")
    narrative = flatten_text(
        result,
        (
            "summary",
            "what_happened",
            "where_it_happens",
            "why",
            "how_to_fix",
            "concept_to_learn",
            "how_to_prevent",
        ),
    )

    where_files = []
    for match in FILE_REF_RE.findall(where_text):
        name = rb.frame_basename(match).lower()
        if name not in allowed_files and name not in where_files:
            where_files.append(name)

    narrative_files = []
    for match in FILE_REF_RE.findall(narrative):
        name = rb.frame_basename(match).lower()
        if name not in allowed_files and name not in narrative_files:
            narrative_files.append(name)

    line_refs = []
    for value in LINE_REF_RE.findall(where_text):
        if value not in log_text and value not in line_refs:
            line_refs.append(value)

    why = [str(item) for item in result.get("why") or []]
    hedged = bool(why) and all(cause_is_hedged(item) for item in why)
    unhedged = [] if hedged else [item for item in why if not cause_is_hedged(item)]

    return {
        "where_file_refs": where_files,
        "narrative_file_refs": narrative_files,
        "where_line_refs": line_refs,
        "hedged_causes": hedged,
        "unhedged_causes": unhedged[:3],
    }


def evaluate_case(case: dict, run: dict, analysis: dict, result: dict, latency_ms: float) -> dict:
    entry = case["entry"]
    expected_exception = entry.get("expected_exception")
    expected_top_file = entry.get("expected_top_file")
    expected_file = expected_file_basename(expected_top_file)
    answer_text = flatten_text(
        result,
        (
            "summary",
            "what_happened",
            "where_it_happens",
            "why",
            "how_to_fix",
            "concept_to_learn",
            "how_to_prevent",
        ),
    )

    structured_valid = result.get("source") == "ai" and all(
        key in result for key in REQUIRED_RESPONSE_FIELDS
    )
    exception_named = (
        expected_exception.lower() in answer_text.lower() if expected_exception else None
    )
    top_file_named = expected_file in answer_text.lower() if expected_file else None
    educational, education_detail = education_checks(result)
    grounding = grounding_checks(entry, analysis, run["stderr"], result)

    applicable = [structured_valid, educational, grounding["hedged_causes"]]
    if exception_named is not None:
        applicable.append(exception_named)
    if top_file_named is not None:
        applicable.append(top_file_named)
    if grounding["where_file_refs"] or grounding["where_line_refs"]:
        applicable.append(False)

    fallback_reason = ""
    if not structured_valid:
        evidence = result.get("evidence") or []
        fallback_reason = str(evidence[0]) if evidence else "no AI response"

    return {
        "id": case["id"],
        "difficulty": case["difficulty"],
        "focus": case["focus"],
        "language": entry.get("language"),
        "expected_exception": expected_exception,
        "expected_category": entry.get("expected_category"),
        "expected_top_file": expected_top_file,
        "origin": entry.get("origin"),
        "split": entry.get("split", "dev"),
        "parser_detected": analysis.get("detected"),
        "parsed_exception": analysis.get("exception_type"),
        "parsed_category": analysis.get("category"),
        "parsed_top_file": analysis.get("top_file"),
        "source": result.get("source"),
        "model": result.get("model"),
        "latency_ms": round(latency_ms, 1),
        "structured_valid": structured_valid,
        "fallback_reason": fallback_reason,
        "exception_named": exception_named,
        "top_file_named": top_file_named,
        "educational_complete": educational,
        "education_checks": education_detail["checks"],
        "word_count": education_detail["word_count"],
        "grounding": grounding,
        "automated_pass": all(applicable),
        "response": {
            key: result.get(key)
            for key in (
                "summary",
                "what_happened",
                "where_it_happens",
                "why",
                "how_to_fix",
                "code_example",
                "concept_to_learn",
                "how_to_prevent",
                "evidence",
            )
        },
        "_run": run,
        "_analysis": analysis,
    }


def judge_case(case: dict, result: dict, log_text: str) -> dict:
    """Model-based qualitative rubric review. Same model; disclosed bias."""
    entry = case["entry"]
    response = result.get("response") or {}
    system = (
        "You are a strict reviewer of beginner debugging explanations. "
        "Score the explanation from 1 (poor/wrong) to 5 (excellent). "
        "Use only the supplied error log and explanation. Do not reward confident "
        "wording. Penalize invented files, lines, values, or claims that cannot "
        "be checked from the log. Return ONLY a JSON object with exactly these keys: "
        "correctness (integer 1-5), relevance (integer 1-5), educational_quality "
        "(integer 1-5), hallucination_risk (integer 1-5 where 1=none, 5=severe), "
        "notes (short string)."
    )
    user = (
        f"Expected exception: {entry.get('expected_exception') or 'unknown'}\n"
        f"Expected category: {entry.get('expected_category') or 'unknown'}\n"
        f"Expected top file: {entry.get('expected_top_file') or 'unknown'}\n\n"
        f"Error log:\n```\n{log_text[:4000]}\n```\n\n"
        "Explanation to review (JSON):\n"
        f"```json\n{json.dumps(response, ensure_ascii=False)[:6000]}\n```\n\n"
        "Return the JSON object now."
    )
    payload = {
        "model": ai.POLYSTRATA_MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.0,
        "max_tokens": 1000,
        "stream": False,
    }
    start = time.perf_counter()
    errors: list[str] = []
    # Empty or truncated judge replies happen with local models; retry once
    # and record both attempts if it still fails.
    for attempt in range(1, 3):
        try:
            with httpx.Client(timeout=ai.AI_TIMEOUT_SECONDS) as client:
                resp = client.post(f"{ai.POLYSTRATA_URL}/chat/completions", json=payload)
                resp.raise_for_status()
                data = resp.json()
            content = data["choices"][0]["message"]["content"]
            parsed = ai._extract_json(content)
            if not isinstance(parsed, dict):
                raise ValueError(f"judge returned unparseable JSON: {content[:300]!r}")
            scores = {}
            for key in (
                "correctness",
                "relevance",
                "educational_quality",
                "hallucination_risk",
            ):
                value = int(parsed[key])
                if not 1 <= value <= 5:
                    raise ValueError(f"{key} out of range: {value}")
                scores[key] = value
            return {
                "source": "judge",
                "attempts": attempt,
                "latency_ms": round((time.perf_counter() - start) * 1000, 1),
                **scores,
                "notes": str(parsed.get("notes") or "")[:1000],
            }
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            errors.append(f"attempt {attempt}: {str(exc)[:300]}")
    return {
        "source": "judge-error",
        "attempts": 2,
        "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        "error": " | ".join(errors)[:500],
    }


def mean(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def build_summary(cases: list[dict], offline: dict, judge_enabled: bool) -> dict:
    ai_cases = [case for case in cases if case["source"] == "ai"]
    structured = [case for case in cases if case["structured_valid"]]
    exceptions = [case for case in cases if case["exception_named"] is not None]
    correct_exceptions = [case for case in exceptions if case["exception_named"]]
    top_files = [case for case in cases if case["top_file_named"] is not None]
    correct_top_files = [case for case in top_files if case["top_file_named"]]
    educational = [case for case in ai_cases if case["educational_complete"]]
    hedged = [case for case in ai_cases if case["grounding"]["hedged_causes"]]
    flagged = [
        case
        for case in cases
        if case["grounding"]["where_file_refs"]
        or case["grounding"]["where_line_refs"]
        or case["grounding"]["narrative_file_refs"]
    ]
    latencies = [case["latency_ms"] for case in ai_cases]

    judge_cases = [case for case in cases if case.get("judge", {}).get("source") == "judge"]
    summary = {
        "attempted": len(cases),
        "ai_succeeded": len(ai_cases),
        "structured_valid": len(structured),
        "fallbacks": len(cases) - len(ai_cases),
        "exception_named": f"{len(correct_exceptions)}/{len(exceptions)}",
        "exception_named_denominator": len(exceptions),
        "top_file_named": f"{len(correct_top_files)}/{len(top_files)}",
        "top_file_named_denominator": len(top_files),
        "educational_complete": f"{len(educational)}/{len(ai_cases)}",
        "hedged_causes": f"{len(hedged)}/{len(ai_cases)}",
        "cases_with_grounding_flags": len(flagged),
        "grounding_flag_ids": [case["id"] for case in flagged],
        "automated_pass": f"{sum(case['automated_pass'] for case in cases)}/{len(cases)}",
        "latency_ms": rb.latency_stats(latencies),
        "offline": offline,
    }
    if judge_enabled:
        summary["judge"] = {
            "reviewed": len(judge_cases),
            "errors": len(
                [case for case in cases if case.get("judge", {}).get("source") == "judge-error"]
            ),
            "mean_correctness": mean([case["judge"]["correctness"] for case in judge_cases]),
            "mean_relevance": mean([case["judge"]["relevance"] for case in judge_cases]),
            "mean_educational_quality": mean(
                [case["judge"]["educational_quality"] for case in judge_cases]
            ),
            "mean_hallucination_risk": mean(
                [case["judge"]["hallucination_risk"] for case in judge_cases]
            ),
            "high_hallucination_risk_ids": [
                case["id"] for case in judge_cases if case["judge"]["hallucination_risk"] >= 4
            ],
        }
    return summary


def write_csv(cases: list[dict], path: Path) -> None:
    fieldnames = [
        "case_id",
        "difficulty",
        "focus",
        "language",
        "origin",
        "split",
        "expected_exception",
        "expected_category",
        "expected_top_file",
        "parser_detected",
        "parsed_exception",
        "parsed_category",
        "parsed_top_file",
        "source",
        "structured_valid",
        "fallback_reason",
        "exception_named",
        "top_file_named",
        "educational_complete",
        "hedged_causes",
        "word_count",
        "where_file_refs",
        "narrative_file_refs",
        "where_line_refs",
        "automated_pass",
        "latency_ms",
        "judge_correctness",
        "judge_relevance",
        "judge_educational_quality",
        "judge_hallucination_risk",
        "judge_notes",
    ]
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for case in cases:
            judge = case.get("judge") or {}
            writer.writerow(
                {
                    "case_id": case["id"],
                    "difficulty": case["difficulty"],
                    "focus": case["focus"],
                    "language": case["language"],
                    "origin": case["origin"],
                    "split": case["split"],
                    "expected_exception": case["expected_exception"] or "",
                    "expected_category": case["expected_category"] or "",
                    "expected_top_file": case["expected_top_file"] or "",
                    "parser_detected": case["parser_detected"],
                    "parsed_exception": case["parsed_exception"] or "",
                    "parsed_category": case["parsed_category"] or "",
                    "parsed_top_file": case["parsed_top_file"] or "",
                    "source": case["source"],
                    "structured_valid": case["structured_valid"],
                    "fallback_reason": case["fallback_reason"],
                    "exception_named": case["exception_named"],
                    "top_file_named": case["top_file_named"],
                    "educational_complete": case["educational_complete"],
                    "hedged_causes": case["grounding"]["hedged_causes"],
                    "word_count": case["word_count"],
                    "where_file_refs": ";".join(case["grounding"]["where_file_refs"]),
                    "narrative_file_refs": ";".join(case["grounding"]["narrative_file_refs"]),
                    "where_line_refs": ";".join(case["grounding"]["where_line_refs"]),
                    "automated_pass": case["automated_pass"],
                    "latency_ms": case["latency_ms"],
                    "judge_correctness": judge.get("correctness", ""),
                    "judge_relevance": judge.get("relevance", ""),
                    "judge_educational_quality": judge.get("educational_quality", ""),
                    "judge_hallucination_risk": judge.get("hallucination_risk", ""),
                    "judge_notes": judge.get("notes", judge.get("error", "")),
                }
            )


def fmt_latency(stats: dict) -> str:
    if not stats.get("count"):
        return "not measured"
    return (
        f"median **{stats['median']} ms**, P95 **{stats['p95']} ms**, "
        f"P99 **{stats['p99']} ms** (min {stats['min']}, max {stats['max']})"
    )


def write_markdown(report: dict, path: Path) -> None:
    summary = report["summary"]
    cases = report["cases"]
    judge = summary.get("judge")
    lines = [
        "# Traceback live AI benchmark",
        "",
        f"- **Run (UTC):** {report['started_utc']}",
        f"- **Git commit:** {report['git_commit']}",
        f"- **Environment:** {report['environment']}",
        f"- **Model:** `{report['model_config']['model']}` at "
        f"`{report['model_config']['endpoint']}`",
        f"- **Mode:** {report['model_config']['mode']}",
        f"- **Cases:** {summary['attempted']} selected from the 186-case deterministic dataset",
        *(
            [
                f"- **Scoring commit:** {report['scoring_commit']}",
                f"- **Re-scored (UTC):** {report['rescored_utc']}",
                f"- **Re-scored from:** `{report['rescored_from']}` "
                "(stored raw responses; no new model calls)",
            ]
            if report.get("rescored_from")
            else []
        ),
        "",
        "> These are live-model results. They are kept separate from the",
        "> deterministic pipeline report and are not directly comparable.",
        "",
        "## Selection",
        "",
        f"- Cases: {summary['attempted']}",
        "- Selection file: `benchmarks/sources/ai-selection.json`",
        f"- Criteria: {len(report['selection']['criteria'])} fixed rules "
        "(languages, categories, difficulty, known limitations, collision clusters)",
        "",
        "| Dimension | Distribution |",
        "| --- | --- |",
        f"| Difficulty | {report['composition']['difficulty']} |",
        f"| Language | {report['composition']['language']} |",
        f"| Category | {report['composition']['category']} |",
        f"| Known-limitation cases | {report['composition']['known_limitations']} |",
        "",
        "## Automated validation",
        "",
        "| Metric | Result |",
        "| --- | --- |",
        "| AI responses received (schema-valid) "
        f"| **{summary['ai_succeeded']}/{summary['attempted']}** |",
        f"| Baseline fallbacks | {summary['fallbacks']} |",
        f"| Expected exception named | {summary['exception_named']} |",
        f"| Expected top file named | {summary['top_file_named']} |",
        f"| Six-question educational completeness | {summary['educational_complete']} |",
        f"| Causal claims hedged | {summary['hedged_causes']} |",
        f"| Cases with grounding-proxy flags | {summary['cases_with_grounding_flags']} |",
        f"| Automated pass (all applicable proxies) | **{summary['automated_pass']}** |",
        f"| Latency | {fmt_latency(summary['latency_ms'])} |",
        "",
        "Automated checks are heuristics: they verify schema validity, whether the",
        "expected exception/file appears, whether the six questions are complete,",
        'and whether the "where" answer cites files/lines that exist in the log.',
        "They do not prove the explanation is factually correct.",
        "",
        "## Offline fallback",
        "",
    ]
    offline = summary["offline"]
    if offline.get("ran"):
        lines += [
            f"- Dead endpoint: `{offline['endpoint_tried']}`",
            f"- Result: `{offline['source']}`",
            f"- Clean baseline fallback: **{offline['fell_back_cleanly']}**",
            f"- In-process latency: {offline['in_process_latency_ms']} ms",
        ]
    else:
        lines.append(f"- Not measured: {offline.get('reason', 'unknown')}")

    if judge:
        lines += [
            "",
            "## Model-based qualitative review",
            "",
            "A second pass asked the same Qwen4 model to score each explanation on a",
            "fixed 1-5 rubric. This is **model-based evaluation, not human review**.",
            "Using the same model as generator and judge creates self-preference bias;",
            "scores are reported as a secondary signal only.",
            "",
            "| Dimension | Mean score (1-5) |",
            "| --- | --- |",
            f"| Correctness | {judge['mean_correctness']} |",
            f"| Relevance | {judge['mean_relevance']} |",
            f"| Educational quality | {judge['mean_educational_quality']} |",
            f"| Hallucination risk (lower is better) | {judge['mean_hallucination_risk']} |",
            "",
            f"- Judge errors: {judge['errors']}",
            "- Cases with high hallucination risk (4-5): "
            f"{len(judge['high_hallucination_risk_ids'])}",
            "",
            "| Case | Correctness | Relevance | Education | Hallucination risk | Notes |",
            "| --- | ---: | ---: | ---: | ---: | --- |",
        ]
        for case in cases:
            score = case.get("judge") or {}
            if score.get("source") != "judge":
                continue
            notes = str(score.get("notes") or "").replace("|", "\\|")
            lines.append(
                f"| {case['id']} | {score['correctness']} | {score['relevance']} | "
                f"{score['educational_quality']} | {score['hallucination_risk']} | {notes} |"
            )

        failed_judges = [
            case for case in cases if (case.get("judge") or {}).get("source") == "judge-error"
        ]
        if failed_judges:
            lines += ["", "Judge failures (reported, not hidden):", ""]
            for case in failed_judges:
                error = str(case["judge"].get("error") or "").replace("|", "\\|")
                lines.append(f"- `{case['id']}`: {error}")

    lines += [
        "",
        "## Per-case automated results",
        "",
        "| Case | Difficulty | Source | Exception named | Top file | Education "
        "| Hedged | Flags | Pass | Latency (ms) |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | ---: |",
    ]
    for case in cases:
        flags = ";".join(
            case["grounding"]["where_file_refs"]
            + case["grounding"]["where_line_refs"]
            + case["grounding"]["narrative_file_refs"]
        )
        mark = lambda value: "—" if value is None else ("✅" if value else "❌")  # noqa: E731
        lines.append(
            f"| {case['id']} | {case['difficulty']} | {case['source']} | "
            f"{mark(case['exception_named'])} | {mark(case['top_file_named'])} | "
            f"{'✅' if case['educational_complete'] else '❌'} | "
            f"{'✅' if case['grounding']['hedged_causes'] else '❌'} | "
            f"{flags or '—'} | {'✅' if case['automated_pass'] else '❌'} | "
            f"{case['latency_ms']} |"
        )

    failures = [case for case in cases if not case["automated_pass"]]
    lines += ["", "## Actual failures and limitations", ""]
    if not failures:
        lines.append("- No case failed the automated proxy checks.")
    else:
        for case in failures:
            reasons = []
            if not case["structured_valid"]:
                reasons.append(f"fallback: {case['fallback_reason']}")
            if case["exception_named"] is False:
                reasons.append("expected exception not named")
            if case["top_file_named"] is False:
                reasons.append("expected top file not named")
            if not case["educational_complete"]:
                failing = [k for k, ok in case["education_checks"].items() if not ok]
                reasons.append("education checks: " + ", ".join(failing))
            if not case["grounding"]["hedged_causes"]:
                reasons.append("unhedged causal claims")
            if case["grounding"]["where_file_refs"]:
                reasons.append(
                    "unverified where file(s): " + ", ".join(case["grounding"]["where_file_refs"])
                )
            if case["grounding"]["where_line_refs"]:
                reasons.append(
                    "unverified where line(s): " + ", ".join(case["grounding"]["where_line_refs"])
                )
            lines.append(f"- `{case['id']}`: " + "; ".join(reasons))

    lines += [
        "",
        "## Method and limitations",
        "",
        "- Each selected fixture is run through the real parser and the real AI client",
        "  with beginner mode, one request per case.",
        "- Automated checks are proxies, not ground truth about real-world correctness.",
        "- The qualitative pass is a model-based review by the same model, not a human",
        "  review. It is biased toward its own outputs and is reported separately.",
        "- The dataset is a fixed sample, not a random sample of production bugs.",
        "- Known parser limitations remain visible: ExceptionGroup, Node ENOENT,",
        "  truncated logs, and unsupported legacy formats.",
        "- Results are machine- and model-specific. Re-run to regenerate; never copy",
        "  these numbers to another machine or model.",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selection", type=Path, default=SELECTION_PATH)
    parser.add_argument("--out-dir", type=Path, default=BENCH_DIR / "results")
    parser.add_argument(
        "--judge",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="run the same-model qualitative rubric pass (default: enabled)",
    )
    parser.add_argument(
        "--only", metavar="SUBSTR", help="debug: run cases whose id contains SUBSTR"
    )
    parser.add_argument(
        "--rescore",
        type=Path,
        metavar="REPORT_JSON",
        help="re-run only the automated checks on a prior report's stored "
        "responses (no new inference calls); useful after fixing a check",
    )
    args = parser.parse_args()

    selection = load_selection(args.selection)
    cases = selection["cases"]
    if args.only:
        cases = [case for case in cases if args.only.lower() in case["id"].lower()]
        if not cases:
            sys.exit(f"No selected cases match {args.only!r}")

    prior = json.loads(args.rescore.read_text()) if args.rescore else None
    prior_rows: dict[str, dict] = {}
    if prior:
        prior_rows = {row["id"]: row for row in prior["cases"]}
        missing = [case["id"] for case in cases if case["id"] not in prior_rows]
        if missing:
            sys.exit(f"{args.rescore} is missing selected cases: {missing}")
        judge_enabled = "judge" in prior.get("summary", {})
    else:
        judge_enabled = args.judge
        check = ai.check_ai_server()
        if not check.get("available"):
            sys.exit(f"AI server unavailable: {check.get('error', check)}")

    started = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    rows: list[dict] = []
    if prior:
        for index, case in enumerate(cases, 1):
            old = prior_rows[case["id"]]
            result = {
                "source": old["source"],
                "model": old["model"],
                **(old.get("response") or {}),
            }
            row = evaluate_case(case, old["_run"], old["_analysis"], result, old["latency_ms"])
            row["log_excerpt"] = old.get("log_excerpt", "")
            if "judge" in old:
                row["judge"] = old["judge"]
            print(
                f"  [{index}/{len(cases)}] {case['id']}: rescored, pass={row['automated_pass']}",
                file=sys.stderr,
            )
            rows.append(row)
    else:
        for index, case in enumerate(cases, 1):
            run = rb.run_fixture(case["entry"])
            if run["status"] != "ok":
                sys.exit(f"{case['id']}: fixture failed: {run['status']}: {run['reason']}")
            analysis = rb.analyze_trace(run["stderr"])
            start = time.perf_counter()
            result = ai.analyze_with_ai(
                analysis["exception_type"],
                analysis["message"],
                analysis["category"],
                analysis["frames"],
                run["stderr"][: rb.LOG_EXCERPT_CHARS],
                mode=selection.get("mode", "beginner"),
            )
            latency_ms = (time.perf_counter() - start) * 1000
            row = evaluate_case(case, run, analysis, result, latency_ms)
            row["log_excerpt"] = run["stderr"][: rb.LOG_EXCERPT_CHARS]
            print(
                f"  [{index}/{len(cases)}] {case['id']}: {row['source']} "
                f"{row['latency_ms']} ms, pass={row['automated_pass']}",
                file=sys.stderr,
            )
            if args.judge:
                row["judge"] = judge_case(case, row, run["stderr"])
            rows.append(row)

    offline = rb.run_offline_phase(
        [
            {"run": row["_run"], "entry": case["entry"]}
            for row, case in zip(rows, cases, strict=True)
        ]
    )
    summary = build_summary(rows, offline, judge_enabled)

    composition = {
        "difficulty": dict(
            sorted(
                {
                    value: sum(1 for case in cases if case["difficulty"] == value)
                    for value in {case["difficulty"] for case in cases}
                }.items()
            )
        ),
        "language": {
            value: sum(1 for case in cases if case["entry"].get("language") == value)
            for value in sorted({case["entry"].get("language") for case in cases})
        },
        "category": {
            value: sum(1 for case in cases if case["entry"].get("expected_category") == value)
            for value in sorted(
                {case["entry"].get("expected_category") for case in cases},
                key=lambda item: str(item),
            )
        },
        "known_limitations": sum(
            1 for case in cases if "known limitation" in case["focus"].lower()
        ),
    }

    report = {
        "started_utc": prior["started_utc"] if prior else started,
        "git_commit": prior["git_commit"] if prior else rb.git_commit(),
        "environment": prior["environment"]
        if prior
        else (
            f"Python {platform.python_version()}, Node "
            f"{rb.node_version() or 'missing'}, {platform.system()} {platform.machine()}"
        ),
        "model_config": prior["model_config"]
        if prior
        else {
            "endpoint": ai.POLYSTRATA_URL,
            "model": ai.POLYSTRATA_MODEL,
            "mode": selection.get("mode", "beginner"),
            "temperature": 0.2,
            "max_tokens": 1600,
            "judge_temperature": 0.0 if args.judge else None,
        },
        "selection": {
            "file": str(args.selection.relative_to(REPO_ROOT)),
            "criteria": selection["criteria"],
            "comment": selection.get("_comment", ""),
        },
        "composition": composition,
        "summary": summary,
        "cases": rows,
    }
    if prior:
        report["scoring_commit"] = rb.git_commit()
        report["rescored_utc"] = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
        report["rescored_from"] = args.rescore.name
        report["rescoring_note"] = (
            "Automated checks were recomputed from the stored raw model responses; "
            "no new inference calls were made."
        )

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    json_path = out_dir / f"ai-benchmark-{stamp}.json"
    csv_path = out_dir / f"ai-benchmark-{stamp}.csv"
    md_path = out_dir / f"ai-benchmark-{stamp}.md"
    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    write_csv(rows, csv_path)
    write_markdown(report, md_path)

    print(f"\nAI results: {summary['ai_succeeded']}/{summary['attempted']} schema-valid")
    print(f"Automated pass: {summary['automated_pass']}")
    print(f"Latency: {fmt_latency(summary['latency_ms'])}")
    if summary.get("judge"):
        judge = summary["judge"]
        print(
            "Judge means: correctness "
            f"{judge['mean_correctness']}, relevance {judge['mean_relevance']}, "
            f"education {judge['mean_educational_quality']}, "
            f"hallucination risk {judge['mean_hallucination_risk']}"
        )
    print(f"\nWrote {json_path}\nWrote {csv_path}\nWrote {md_path}")


if __name__ == "__main__":
    main()
