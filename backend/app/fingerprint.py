"""Deterministic fingerprinting for grouping duplicate errors.

A fingerprint is a stable SHA-256 (truncated to 16 hex chars) over the parts
of an error that define its *identity*:

    language | exception_type | normalized message | top frame signature

Normalization rules (all deterministic, no regex surprises):
- Line numbers in messages are replaced with <N> (same error, different
  request => same fingerprint).
- Paths in messages are shortened to the basename to avoid grouping breaks
  caused by different deploy directories.
- Hex addresses / UUIDs / long digit runs are replaced with placeholders.
- The top frame uses file basename + function name only (no line number),
  so a shifted file does not create a new group.

This is intentionally conservative: two errors only group when they look the
same to a human skimming the stack trace header and first frame.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import PurePosixPath, PureWindowsPath

from .parsers import ParsedTrace

_HEX_RUN_RE = re.compile(r"\b0x[0-9a-fA-F]+\b")
_UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
_LONG_DIGITS_RE = re.compile(r"\b\d{4,}\b")
_LINE_NUM_RE = re.compile(r"line\s+\d+", re.IGNORECASE)
_COLON_LINE_RE = re.compile(r":\d+:\d+")
_PATH_RE = re.compile(r"(?:/|[A-Za-z]:\\)[\w./\\-]+\.\w+")


def _shorten_paths(text: str) -> str:
    def repl(m: re.Match) -> str:
        p = m.group(0)
        name = PurePosixPath(p.replace("\\", "/")).name
        if not name:
            name = PureWindowsPath(p).name
        return name or p

    return _PATH_RE.sub(repl, text)


def normalize_message(message: str | None) -> str:
    if not message:
        return ""
    text = message.strip().lower()
    text = _HEX_RUN_RE.sub("<hex>", text)
    text = _UUID_RE.sub("<uuid>", text)
    text = _LONG_DIGITS_RE.sub("<n>", text)
    text = _LINE_NUM_RE.sub("line <n>", text)
    text = _COLON_LINE_RE.sub(":<n>:<n>", text)
    text = _shorten_paths(text)
    # Collapse whitespace.
    return re.sub(r"\s+", " ", text).strip()


def frame_signature(frame_file: str | None, frame_function: str | None) -> str:
    """Stable identity for the top frame: basename + function."""
    if not frame_file and not frame_function:
        return "<unknown>"
    base = ""
    if frame_file:
        cleaned = frame_file.replace("\\", "/").removeprefix("file://")
        base = PurePosixPath(cleaned).name
    return f"{base}:{frame_function or '<anon>'}"


def compute_fingerprint(parsed: ParsedTrace) -> str:
    top = parsed.frames[0] if parsed.frames else None
    identity = "|".join(
        [
            parsed.language or "unknown",
            (parsed.exception_type or "<no-exception>").lower(),
            normalize_message(parsed.message),
            frame_signature(top.file if top else None, top.function if top else None),
        ]
    )
    digest = hashlib.sha256(identity.encode("utf-8")).hexdigest()
    return digest[:16]
