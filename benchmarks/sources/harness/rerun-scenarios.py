#!/usr/bin/env python3
"""Re-run the 20 scenario sources and capture FULL stderr for fixture logs.

Python scenarios run under backend/.venv so framework dependencies
(pydantic, httpx, sqlalchemy) are importable. JS scenarios run under node.

Sanitization (applied to captured text):
  - /home/linuxbabaeishervin  -> /home/bench        (venv paths, home dir)
  - /tmp/opencode/scenarios   -> /app/scenarios     (stable, repo-neutral)

Output: /tmp/opencode/scenario-captures.json
  { "<name>": {"exit": int, "stderr": str, "stdout": str, "timeout": bool} }
"""
import json
import subprocess
from pathlib import Path

SCENARIOS = Path("/tmp/opencode/scenarios")
PY = "/home/linuxbabaeishervin/Projects/Traceback/backend/.venv/bin/python"
HOME = "/home/linuxbabaeishervin"
SANITIZE = [
    (HOME, "/home/bench"),
    ("/tmp/opencode/scenarios", "/app/scenarios"),
]

captures: dict[str, dict] = {}

for src in sorted(SCENARIOS.iterdir()):
    name = src.stem
    if src.suffix == ".py":
        cmd = [PY, str(src)]
    elif src.suffix == ".js":
        cmd = ["node", str(src)]
    else:
        continue

    timed_out = False
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        exit_code, out, err = proc.returncode, proc.stdout, proc.stderr
    except subprocess.TimeoutExpired as exc:
        timed_out = True
        exit_code = None
        out = (exc.stdout or b"").decode(errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        err = (exc.stderr or b"").decode(errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")

    for old, new in SANITIZE:
        out = out.replace(old, new)
        err = err.replace(old, new)

    captures[name] = {"exit": exit_code, "stderr": err, "stdout": out, "timeout": timed_out}
    first_err_line = err.splitlines()[0] if err.strip() else "(no stderr)"
    print(f"{name:28s} exit={exit_code} timeout={timed_out} stderr_lines={len(err.splitlines())} :: {first_err_line[:90]}")

Path("/tmp/opencode/scenario-captures.json").write_text(json.dumps(captures, indent=1))
print("\nwrote /tmp/opencode/scenario-captures.json")
