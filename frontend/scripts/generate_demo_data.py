#!/usr/bin/env python3
"""Generate static demo data for the public demo mode (Phase 2).

Everything in the demo must be truthful: instead of hand-writing analyses,
this script runs the REAL backend pipeline over the built-in example errors —
parser -> categorizer -> fingerprinter -> deterministic baseline analysis —
and freezes the actual output into a TypeScript module.

Regenerate from the repository root:

    PYTHONPATH=backend backend/.venv/bin/python frontend/scripts/generate_demo_data.py

Output: frontend/src/demo/data.generated.ts (committed; review diffs).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app.ai import basic_analysis  # noqa: E402
from app.categorizer import categorize  # noqa: E402
from app.fingerprint import compute_fingerprint  # noqa: E402
from app.knowledge import EXAMPLE_ERRORS  # noqa: E402
from app.parsers import parse_log  # noqa: E402

OUT = REPO_ROOT / "frontend" / "src" / "demo" / "data.generated.ts"


def frame_to_dict(frame) -> dict:
    return {
        "file": frame.file,
        "function": frame.function,
        "line": frame.line,
        "column": frame.column,
        "raw": frame.raw,
    }


def analyze_example(example: dict) -> dict:
    parsed = parse_log(example["log"])
    category = categorize(parsed)
    fingerprint = compute_fingerprint(parsed)
    analysis = basic_analysis(
        parsed.exception_type,
        category,
        parsed.message,
        [frame_to_dict(f) for f in parsed.frames],
    )
    return {
        "id": example["id"],
        "title": example["title"],
        "language": example["language"],
        "category": category,
        "log": example["log"],
        "exception_type": parsed.exception_type,
        "message": parsed.message,
        "fingerprint": fingerprint,
        "severity": parsed.severity,
        "frames": [frame_to_dict(f) for f in parsed.frames],
        "exercise": {
            "what_happened": example["what_happened"],
            "where": example["where"],
            "why": example["why"],
            "fix_steps": example["fix_steps"],
            "before_code": example["before_code"],
            "after_code": example["after_code"],
            "concept": example["concept"],
            "prevention": example["prevention"],
        },
        "hints": example["hints"],
        "baseline_analysis": analysis,
    }


# Two logs of the same error from different machines / shifted line numbers:
# they MUST produce the same fingerprint. A third, genuinely different error
# must not. These are computed by the real fingerprinter, not asserted by hand.
FINGERPRINT_LOG_A = """Traceback (most recent call last):
  File "/home/ada/project/report.py", line 12, in average_score
    return total / len(scores)
ZeroDivisionError: division by zero
"""

FINGERPRINT_LOG_B = """Traceback (most recent call last):
  File "C:\\Users\\bob\\code\\report.py", line 15, in average_score
    return total / len(scores)
ZeroDivisionError: division by zero
"""

FINGERPRINT_LOG_DIFFERENT = """Traceback (most recent call last):
  File "report.py", line 12, in average_score
    return total / len(scores)
TypeError: unsupported operand type(s) for -: 'int' and 'NoneType'
"""


def fingerprint_demo() -> dict:
    def fp(text: str) -> dict:
        parsed = parse_log(text)
        return {
            "log": text,
            "fingerprint": compute_fingerprint(parsed),
            "exception_type": parsed.exception_type,
            "message": parsed.message,
        }

    a, b, different = fp(FINGERPRINT_LOG_A), fp(FINGERPRINT_LOG_B), fp(FINGERPRINT_LOG_DIFFERENT)
    assert a["fingerprint"] == b["fingerprint"], "demo variant A and B must group"
    assert a["fingerprint"] != different["fingerprint"], "different error must not group"
    return {"same_group": [a, b], "different": different}


def ts(value: object, indent: int = 0) -> str:
    return json.dumps(value, indent=2, ensure_ascii=False)


def main() -> None:
    examples = [analyze_example(ex) for ex in EXAMPLE_ERRORS]
    demo = fingerprint_demo()

    content = f"""// AUTO-GENERATED — do not edit by hand.
// Regenerate: PYTHONPATH=backend backend/.venv/bin/python frontend/scripts/generate_demo_data.py
//
// Every analysis below was produced by the REAL Traceback pipeline
// (parser -> categorizer -> fingerprinter -> deterministic baseline).
// No AI server was involved, and no user data is included.
// The public demo labels all of this content as demo data.

export interface DemoFrame {{
  file: string | null
  function: string | null
  line: number | null
  column: number | null
  raw: string
}}

export interface DemoBaselineAnalysis {{
  summary: string
  what_happened: string
  where_it_happens: string
  why: string[]
  how_to_fix: string[]
  code_example: string
  concept_to_learn: string
  how_to_prevent: string[]
  hints: string[]
  root_causes: string[]
  evidence: string[]
  recommendations: string[]
  source: 'baseline'
  mode: string
}}

export interface DemoExample {{
  id: string
  title: string
  language: string
  category: string
  log: string
  exception_type: string | null
  message: string | null
  fingerprint: string
  severity: string
  frames: DemoFrame[]
  exercise: {{
    what_happened: string
    where: string
    why: string
    fix_steps: string[]
    before_code: string
    after_code: string
    concept: string
    prevention: string
  }}
  hints: string[]
  baseline_analysis: DemoBaselineAnalysis
}}

export interface DemoFingerprintEntry {{
  log: string
  fingerprint: string
  exception_type: string | null
  message: string | null
}}

export const DEMO_EXAMPLES: DemoExample[] = {ts(examples)}

export const DEMO_FINGERPRINT_DEMO: {{
  same_group: DemoFingerprintEntry[]
  different: DemoFingerprintEntry
}} = {ts(demo)}

export const DEMO_NOTE =
  'Demo mode: all analyses on this page were pre-generated by the real Traceback ' +
  'pipeline (deterministic baseline — no AI server) and are shown exactly as the ' +
  'application produces them. Nothing you type here is sent anywhere.'
"""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(content, encoding="utf-8")
    print(f"wrote {OUT} ({len(examples)} examples, fingerprints verified)")


if __name__ == "__main__":
    main()