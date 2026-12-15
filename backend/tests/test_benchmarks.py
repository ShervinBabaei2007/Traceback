"""Benchmark dataset and runner validation for the v1.2.0 log fixtures.

These tests protect the release contract: the original 21 executable fixtures
stay intact, every selected log case is present and attributable, expected
results are well-formed, duplicate groups are not split across dev/holdout,
and the runner really writes CSV + JSON + Markdown from an executed fixture.
"""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BENCH = ROOT / "benchmarks"
MANIFEST_PATH = BENCH / "fixtures" / "manifest.json"
RUNNER_PATH = BENCH / "run_benchmarks.py"

ORIGINAL_21 = [
    "py-zero-division",
    "py-name-error",
    "py-type-concat",
    "py-value-int",
    "py-index",
    "py-key",
    "py-attribute",
    "py-file-not-found",
    "py-module-not-found",
    "py-syntax",
    "py-recursion",
    "py-assertion",
    "py-dup-a",
    "py-dup-b",
    "js-reference",
    "js-type-null",
    "js-type-call",
    "js-syntax",
    "js-range",
    "js-dup-a",
    "js-dup-b",
]

VALID_CATEGORIES = {
    "database",
    "network",
    "configuration",
    "dependency",
    "authentication",
    "type",
    "validation",
    "runtime",
    "resource",
    "syntax",
    "other",
}


def load_runner():
    spec = importlib.util.spec_from_file_location("traceback_bench_runner", RUNNER_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def manifest_entries():
    return json.loads(MANIFEST_PATH.read_text())["fixtures"]


def test_original_21_executable_fixtures_are_preserved():
    fixtures = manifest_entries()
    assert [entry["id"] for entry in fixtures[:21]] == ORIGINAL_21
    for entry in fixtures[:21]:
        assert entry["runner"] in {"python", "node"}
        assert (BENCH / "fixtures" / entry["file"]).is_file()


def test_manifest_has_186_unique_cases_with_existing_logs():
    fixtures = manifest_entries()
    assert len(fixtures) == 186
    ids = [entry["id"] for entry in fixtures]
    assert len(ids) == len(set(ids))

    log_entries = [entry for entry in fixtures if entry["runner"] == "log"]
    assert len(log_entries) == 165
    for entry in log_entries:
        log_file = BENCH / "fixtures" / entry["log_file"]
        assert log_file.is_file() and log_file.stat().st_size > 0
        assert entry["origin"] in {"adapted", "reproduced", "synthetic"}
        assert entry["source_name"]
        assert entry["source_url"].startswith("https://")
        assert len(entry["source_commit"]) == 40
        assert entry["original_case_id"]


def test_expected_results_are_declared_and_well_formed():
    for entry in manifest_entries():
        assert isinstance(entry.get("expected_detected", True), bool)
        assert isinstance(entry.get("expected_support", True), bool)
        category = entry.get("expected_category")
        if category is not None:
            assert category in VALID_CATEGORIES
        if not entry.get("expected_support", True):
            # Unsupported formats must be declared as expected misses, never
            # as successes, and must not invent an exception type.
            assert entry["expected_detected"] is False
            assert entry.get("expected_exception") is None
        frames_min = entry.get("expected_frames_min")
        if frames_min is not None:
            assert isinstance(frames_min, int) and frames_min >= 1


def test_duplicate_groups_are_intact_within_one_split():
    entries = manifest_entries()
    by_group: dict[str, set[str]] = {}
    for entry in entries:
        if entry.get("group"):
            by_group.setdefault(entry["group"], set()).add(entry.get("split", "dev"))

    assert by_group
    for group, splits in by_group.items():
        assert len(splits) == 1, f"group {group} spans splits {splits}"

    holdout = [entry for entry in entries if entry.get("split") == "holdout"]
    assert (
        0.15
        <= len(holdout) / len([entry for entry in entries if entry.get("origin") != "existing"])
        <= 0.25
    )


def load_ai_runner():
    path = BENCH / "run_ai_benchmarks.py"
    spec = importlib.util.spec_from_file_location("traceback_ai_bench_runner", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_ai_selection_is_frozen_balanced_and_present_in_manifest():
    runner = load_ai_runner()
    selection = runner.load_selection()
    cases = selection["cases"]

    assert 30 <= len(cases) <= 50
    assert len({case["id"] for case in cases}) == len(cases)
    assert {case["difficulty"] for case in cases} == {"beginner", "intermediate", "advanced"}

    languages = {case["entry"].get("language") for case in cases}
    assert {"python", "javascript"} <= languages
    assert any(case["entry"].get("expected_category") for case in cases)

    # Selection is fixed before any AI output exists; a reviewer-assigned
    # difficulty label is not a model output.
    assert all(case["focus"] for case in cases)


def test_ai_selection_covers_declared_known_limitations():
    runner = load_ai_runner()
    cases = runner.load_selection()["cases"]
    focuses = " ".join(case["focus"].lower() for case in cases)

    for limitation in (
        "exceptiongroup",
        "uncaughtexception",
        "truncated",
        "unsupported legacy",
        "fingerprint collision",
        "categorization gap",
    ):
        assert limitation in focuses, f"AI selection does not cover {limitation}"


def test_ai_check_helpers_treat_uncertainty_as_hedged():
    runner = load_ai_runner()

    for text in (
        "Likely: the divisor was zero",
        "Possible: helper holds a string",
        "Hypothesis: the module was not exported",
        "Unknown: whether main catches this error",
        "Cannot be confirmed without the source",
        "Note: the source file was not provided",
    ):
        assert runner.cause_is_hedged(text), text

    assert not runner.cause_is_hedged("The program crashed because x is null.")


def test_ai_expected_file_handles_uncertain_manifest_markers():
    runner = load_ai_runner()

    assert runner.expected_file_basename("test.jsx?") == "test.jsx"
    assert runner.expected_file_basename("?") is None
    assert runner.expected_file_basename(None) is None
    assert runner.expected_file_basename("src/app/main.py") == "main.py"


def test_runner_writes_csv_json_and_markdown(tmp_path):
    result = subprocess.run(
        [
            sys.executable,
            str(RUNNER_PATH),
            "--only",
            "syn-nonerror-scan",
            "--out-dir",
            str(tmp_path),
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, result.stderr

    csv_files = list(tmp_path.glob("benchmarks-*.csv"))
    json_files = list(tmp_path.glob("benchmarks-*.json"))
    md_files = list(tmp_path.glob("benchmarks-*.md"))
    assert len(csv_files) == len(json_files) == len(md_files) == 1

    report = json.loads(json_files[0].read_text())
    assert report["overall"]["cases"] == 1
    assert report["composition"]["total"] == 1
    assert report["offline"]["ran"] is True

    header = csv_files[0].read_text().splitlines()[0].split(",")
    assert "actual_duplicate_group" in header
    assert "failure_reason" in header
    assert "syn-nonerror-scan" in csv_files[0].read_text()
    assert "Traceback benchmark results" in md_files[0].read_text()


def test_malformed_log_is_an_honest_false_negative():
    runner = load_runner()
    entry = next(e for e in manifest_entries() if e["id"] == "syn-malformed-truncated")
    log = (BENCH / "fixtures" / entry["log_file"]).read_text()
    analysis = runner.analyze_trace(log)
    checks = runner.evaluate_case(entry, analysis)

    detection = next(c for c in checks if c["check"] == "detection")
    assert detection["passed"] is False
    assert analysis["exception_type"] is None
    assert runner.is_detected(runner.parsers.parse_log(log)) is False


def test_unsupported_format_misses_gracefully_without_false_positive():
    runner = load_runner()
    entry = next(e for e in manifest_entries() if e["id"] == "mit-esp-OPERA_854")
    log = (BENCH / "fixtures" / entry["log_file"]).read_text()
    analysis = runner.analyze_trace(log)
    checks = {c["check"]: c for c in runner.evaluate_case(entry, analysis)}

    assert analysis["detected"] is False
    assert analysis["exception_type"] is None
    assert checks["graceful_unsupported"]["passed"] is True
    # Declared as a non-detection, and the parser agrees: no false positive.
    assert checks["detection"]["passed"] is True


def test_duplicate_logic_flags_matching_groups_and_cross_group_collisions():
    runner = load_runner()

    def result(case_id, group, fp):
        return {
            "id": case_id,
            "entry": {"group": group, "expected_support": True},
            "run": {"status": "ok", "reason": "", "stderr": ""},
            "analysis": {"exception_type": "TypeError", "fingerprint": fp},
            "checks": [],
        }

    results = [
        result("a1", "pair-a", "same"),
        result("a2", "pair-a", "same"),
        result("b1", "pair-b", "same"),  # collision with pair-a
        result("b2", "pair-b", "same"),
        result("c1", None, "unique-c"),
    ]
    dups = runner.duplicate_analysis(results)

    assert dups["groups_total"] == 2
    assert dups["groups_fully_detected"] == 2
    assert len(dups["cross_group_collisions"]) == 1
    assert dups["cross_group_collision_details"][0]["members"] == [
        "a1",
        "a2",
        "b1",
        "b2",
    ]
    assert dups["pass"] is False
