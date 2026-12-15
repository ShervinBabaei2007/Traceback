#!/usr/bin/env python3
"""Build the CPython fixture pool: one canonical full-traceback text per PASSED test.

Rules:
- only tests whose recorded outcome is "passed"
- candidate texts must contain at least one complete frame line
  (File "...", line N) and end with a non-indented summary line
- canonical text per test = longest candidate (deduplicated by content)
- sanitize /tmp/opencode/datasets/test_traceback.py -> /cpython/Lib/test/test_traceback.py

Output: /tmp/opencode/cpython-pool.json  {test_name: {"text":..., "type":...}}
"""
import json
import re
from collections import Counter
from pathlib import Path

d = json.load(open("/tmp/opencode/cpython-captures.json"))
outcomes = d["summary"]["outcomes"]
captures = d["captures"]

FRAME_RE = re.compile(r'File "[^"]+", line \d+')
SRC = "/tmp/opencode/datasets/test_traceback.py"
DST = "/cpython/Lib/test/test_traceback.py"

# exception-summary lines look like: ValueError: msg  |  KeyboardInterrupt  |  SyntaxError: ...
SUMMARY_RE = re.compile(r"^[A-Za-z_][\w.]*(?::|$)")


def is_complete(text: str) -> bool:
    if not FRAME_RE.search(text):
        return False
    # ExceptionGroup format ends with a "+---" divider; the group summary line
    # ("| ExceptionGroup: ...") is the meaningful terminal line instead.
    if "Exception Group Traceback" in text:
        return True
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return False
    last = lines[-1]
    # summary line must be flush-left (not a frame, not source echo, not caret)
    if last.startswith((" ", "\t", "^", "~", "+")):
        return False
    return bool(SUMMARY_RE.match(last))


pool: dict[str, str] = {}
seen_texts: dict[str, str] = {}  # text -> first test that claimed it
skipped_dup = 0

for test in sorted(captures):
    if outcomes.get(test) != "passed":
        continue
    candidates = [t for t in captures[test] if is_complete(t)]
    if not candidates:
        continue
    best = max(candidates, key=len)
    best = best.replace(SRC, DST)
    if best in seen_texts:
        skipped_dup += 1
        continue
    seen_texts[best] = test
    pool[test] = best

print(f"passed tests with captures: {sum(1 for t in captures if outcomes.get(t)=='passed')}")
print(f"pool size (unique canonical texts): {len(pool)}")
print(f"duplicate texts skipped: {skipped_dup}")

# exception-type distribution of pool
def exc_type(text: str) -> str:
    m = re.findall(r"^([A-Za-z_][\w.]*(?:Error|Exception|Interrupt|Exit|Iteration|Warning|Group|Return))\b", text, re.M)
    # last flush-left summary line determines the type
    lines = [ln for ln in text.splitlines() if ln.strip()]
    last = lines[-1]
    m2 = re.match(r"^([A-Za-z_][\w.]*)", last)
    return m2.group(1) if m2 else "?"

dist = Counter(exc_type(t) for t in pool.values())
for k, v in dist.most_common():
    print(f"  {k:30s} {v}")

Path("/tmp/opencode/cpython-pool.json").write_text(json.dumps(pool, indent=1))
print("wrote /tmp/opencode/cpython-pool.json")
