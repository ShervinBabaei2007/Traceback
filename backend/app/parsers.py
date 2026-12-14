"""Stack trace parsing for Python, JavaScript/TypeScript, and Node.js.

Parsers are deterministic and dependency-free. They extract structured frames
from raw log text without executing anything. Each parser is best-effort: if
nothing matches, a single fallback frame is produced so the event is still
stored and analyzable.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Result types
# ---------------------------------------------------------------------------


@dataclass
class Frame:
    file: str | None = None
    function: str | None = None
    line: int | None = None
    column: int | None = None
    raw: str = ""


@dataclass
class ParsedTrace:
    language: str = "unknown"
    exception_type: str | None = None
    message: str | None = None
    frames: list[Frame] = field(default_factory=list)
    severity: str = "medium"
    affected_files: list[str] = field(default_factory=list)

    def frames_as_dicts(self) -> list[dict]:
        return [
            {
                "file": f.file,
                "function": f.function,
                "line": f.line,
                "column": f.column,
                "raw": f.raw.strip(),
            }
            for f in self.frames
        ]


# ---------------------------------------------------------------------------
# Severity heuristics (deterministic keyword rules)
# ---------------------------------------------------------------------------

CRITICAL_EXCEPTIONS = {
    "MemoryError",
    "RecursionError",
    "SystemError",
    "FatalError",
    "OOMKilled",
    "SegmentationFault",
}
WARNING_EXCEPTIONS = {"Warning", "DeprecationWarning", "UserWarning"}


def detect_severity(exception_type: str | None, text: str) -> str:
    lowered = text.lower()
    if exception_type:
        if exception_type in CRITICAL_EXCEPTIONS:
            return "critical"
        if exception_type in WARNING_EXCEPTIONS or exception_type.endswith("Warning"):
            return "low"
    if any(k in lowered for k in ("segfault", "out of memory", "fatal", "panic", "kernel")):
        return "critical"
    if any(k in lowered for k in ("warning", "deprecat")):
        return "low"
    if any(k in lowered for k in ("uncaught", "unhandled", "crash", "unrecoverable")):
        return "high"
    return "medium"


# ---------------------------------------------------------------------------
# Python
# ---------------------------------------------------------------------------

_PY_FILE_LINE_RE = re.compile(r'^File "(?P<file>[^"]+)", line (?P<line>\d+)(?:, in (?P<func>.+))?$')
_PY_EXC_RE = re.compile(
    r"^(?P<type>(?:[A-Za-z_][A-Za-z0-9_]*\.)*[A-Za-z_][A-Za-z0-9_]*)"
    r"(?::(?P<msg>.*))?$"
)
_PY_KNOWN_TYPES = {
    "ValueError",
    "TypeError",
    "KeyError",
    "IndexError",
    "AttributeError",
    "NameError",
    "ImportError",
    "ModuleNotFoundError",
    "RuntimeError",
    "ZeroDivisionError",
    "FileNotFoundError",
    "PermissionError",
    "ConnectionError",
    "TimeoutError",
    "AssertionError",
    "StopIteration",
    "SyntaxError",
    "IndentationError",
    "MemoryError",
    "RecursionError",
    "OSError",
    "IOError",
    "NotImplementedError",
    "UnicodeDecodeError",
    "UnicodeEncodeError",
    "OverflowError",
    "ArithmeticError",
    "LookupError",
    "SystemError",
    "TabError",
    "ReferenceError",
    "Exception",
    "BaseException",
    "SystemExit",
    "KeyboardInterrupt",
    "sqlalchemy.exc.OperationalError",
    "sqlalchemy.exc.IntegrityError",
    "httpx.HTTPError",
    "requests.exceptions.ConnectionError",
    "django.core.exceptions.ImproperlyConfigured",
}


def parse_python(text: str) -> ParsedTrace | None:
    lines = text.splitlines()
    frames: list[Frame] = []
    for line in lines:
        m = _PY_FILE_LINE_RE.match(line.strip())
        if m:
            frames.append(
                Frame(
                    file=m.group("file"),
                    function=m.group("func"),
                    line=int(m.group("line")),
                    raw=line.strip(),
                )
            )
    if not frames:
        return None

    exception_type: str | None = None
    message: str | None = None
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        m = _PY_EXC_RE.match(stripped)
        # Prefer the last exception-looking line (innermost cause) unless it's
        # obviously a code line.
        if (
            m
            and (m.group("type") in _PY_KNOWN_TYPES or "." in m.group("type") or m.group("msg"))
            and not stripped.startswith(("File ", "return", "raise", "await"))
        ):
            exception_type = m.group("type").split(".")[-1]
            message = m.group("msg") or None

    parsed = ParsedTrace(
        language="python",
        exception_type=exception_type,
        message=message,
        frames=frames,
    )
    parsed.severity = detect_severity(exception_type, text)
    parsed.affected_files = sorted({f.file for f in frames if f.file})
    return parsed


# ---------------------------------------------------------------------------
# JavaScript / TypeScript / Node.js
# ---------------------------------------------------------------------------

# JS frames commonly look like:
#   at functionName (/path/to/file.js:10:15)
#   at /path/to/file.js:10:15
#   at Object.<anonymous> (/app/index.ts:3:21)
#   at eval (eval at <anonymous> (/inner.js:2:2), <anonymous>:1:1)
_JS_AT_RE = re.compile(r"^\s*at\s+(?P<rest>\S.*)$")
_JS_POS_RE = re.compile(r"(?P<loc>[^\s()]+):(?P<line>\d+):(?P<col>\d+)")
# Node's syntax errors have no stack; instead the offending location is
# printed on its own line, e.g. "/home/dev/app/src/server.js:7" or
# "C:\Users\dev\app\server.js:7:24". Only JS/TS-style file extensions count,
# so random "text:123" lines are not mistaken for frames.
_JS_FILE_POS_RE = re.compile(
    r"^\s*(?P<loc>\S+?\.(?:js|mjs|cjs|jsx|ts|tsx|mts|cts))"
    r":(?P<line>\d+)(?::(?P<col>\d+))?\s*$"
)
# The prefix group is optional so bare ``Error`` / ``Exception`` lines match
# too; without it the leading ``[A-Z]`` consumed the "E" and no suffix could
# ever match, silently missing the most common JavaScript error type.
_NODE_EXC_RE = re.compile(
    r"^(?P<type>(?:[A-Z][A-Za-z0-9_]*)?(?:Error|Exception))(?::\s*(?P<msg>.*))?$"
)


def _parse_js_frame(line: str) -> Frame | None:
    """Parse one V8-style stack frame line, or return None.

    The location is the *last* ``path:line:col`` on the line, because
    nested shapes like ``eval (eval at ... (/inner.js:2:2), <anonymous>:1:1)``
    put the frame's own position at the end. The function name is the text
    before that position; if it still contains a parenthesis (as in the eval
    shape above) only the part before it is kept.
    """
    m = _JS_AT_RE.match(line)
    if m:
        rest = m.group("rest")
        positions = list(_JS_POS_RE.finditer(rest))
        if not positions:
            return None
        last = positions[-1]
        func = rest[: last.start()].rstrip().rstrip(",")
        if "(" in func:
            func = func.split("(", 1)[0].strip()
        loc = last.group("loc").removeprefix("file://")
        return Frame(
            file=loc,
            function=func or None,
            line=int(last.group("line")),
            column=int(last.group("col")),
            raw=line.strip(),
        )
    # Standalone Node position line (syntax-error style): no function name.
    m = _JS_FILE_POS_RE.match(line)
    if m:
        return Frame(
            file=m.group("loc"),
            function=None,
            line=int(m.group("line")),
            column=int(m.group("col")) if m.group("col") else None,
            raw=line.strip(),
        )
    return None


def parse_javascript(text: str) -> ParsedTrace | None:
    lines = text.splitlines()
    frames: list[Frame] = []
    for line in lines:
        frame = _parse_js_frame(line)
        if frame is not None:
            frames.append(frame)
    if not frames:
        return None

    exception_type: str | None = None
    message: str | None = None
    for line in lines:
        stripped = line.strip()
        m = _NODE_EXC_RE.match(stripped)
        if m and not stripped.startswith("at "):
            exception_type = m.group("type")
            message = m.group("msg") or None

    parsed = ParsedTrace(
        language="javascript",
        exception_type=exception_type,
        message=message,
        frames=frames,
    )
    parsed.severity = detect_severity(exception_type, text)
    parsed.affected_files = sorted({f.file for f in frames if f.file})
    return parsed


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


def detect_language(text: str) -> str:
    """Heuristic language detection used when no parser matched."""
    if re.search(r'^\s*File "[^"]+", line \d+', text, re.MULTILINE):
        return "python"
    if re.search(r"^\s*at\s+.*\(\S+:\d+:\d+\)", text, re.MULTILINE):
        return "javascript"
    if re.search(
        r"^\s*\S+?\.(?:js|mjs|cjs|jsx|ts|tsx|mts|cts):\d+(?::\d+)?\s*$",
        text,
        re.MULTILINE,
    ):
        return "javascript"
    return "unknown"


def parse_log(text: str) -> ParsedTrace:
    """Parse raw log text with the Python, then JS parser.

    Always returns a ParsedTrace; falls back to a synthetic frame so callers
    can rely on a non-empty result.
    """
    for parser in (parse_python, parse_javascript):
        parsed = parser(text)
        if parsed is not None:
            parsed.affected_files = sorted({f.file for f in parsed.frames if f.file})
            return parsed

    # Fallback: unstructured log.
    parsed = ParsedTrace(language=detect_language(text) if text else "unknown")
    parsed.severity = detect_severity(None, text)
    parsed.frames = [Frame(raw=(text.strip().splitlines()[0] if text.strip() else "empty log"))]
    return parsed
