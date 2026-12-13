"""Deterministic error categorization.

Rules run in priority order; the first match wins. Categories are kept small
and meaningful for a debugging dashboard.
"""
from __future__ import annotations

import re

from .parsers import ParsedTrace

CATEGORIES = [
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
]

# (category, compiled regex list) in priority order.
_RULES: list[tuple[str, re.Pattern]] = [
    ("database", re.compile(
        r"sql|sqlite|postgres|mysql|database|db|query|relation|foreign key|"
        r"constraint|integrityerror|operationalerror|timeout.*connection|"
        r"nosql|mongo|redis|sequelize|prisma|sqlalchemy|cursor", re.IGNORECASE)),
    ("network", re.compile(
        r"connection|dns|socket|timeout|econnrefused|econnreset|etimedout|"
        r"enotfound|http|network|fetch|axios|request|ssl|tls|certificate|"
        r"proxy|502|503|504|gateway", re.IGNORECASE)),
    ("configuration", re.compile(
        r"config|env|environment|missing.*variable|setting|permission denied|"
        r"eacces|eperm|not found.*file|filenotfounderror|no such file|"
        r"port.*in use|address already in use|improperlyconfigured", re.IGNORECASE)),
    ("dependency", re.compile(
        r"modulenotfounderror|importerror|no module named|cannot find module|"
        r"package.*not.*found|require.*not|npm|pip|version conflict|"
        r"incompatible|dependency", re.IGNORECASE)),
    ("authentication", re.compile(
        r"auth|login|token|jwt|session|credential|unauthorized|forbidden|"
        r"401|403|api key|permission", re.IGNORECASE)),
    ("type", re.compile(
        r"typeerror|attributeerror|not a function|undefined is not|"
        r"cannot read propert|is not a constructor|null is not an object|"
        r"referenceerror|cannot set propert", re.IGNORECASE)),
    ("validation", re.compile(
        r"validation|invalid|valueerror|assertionerror|keyerror|indexerror|"
        r"parse|schema|expected|required field", re.IGNORECASE)),
    ("syntax", re.compile(
        r"syntaxerror|syntax error|unexpected token|indentationerror|parse error",
        re.IGNORECASE)),
    ("runtime", re.compile(
        r"runtimeerror|recursionerror|rangeerror|overflow|divide by zero|"
        r"zerodivisionerror|panic|segfault|unhandled|uncaught", re.IGNORECASE)),
    ("resource", re.compile(
        r"memoryerror|out of memory|oom|disk|quota|too many open files|"
        r"resource|leak|file descriptor", re.IGNORECASE)),
]


def categorize(parsed: ParsedTrace) -> str:
    """Return the best-matching category for a parsed trace."""
    haystack = " ".join(
        filter(None, [
            parsed.exception_type,
            parsed.message,
            *(f.raw for f in parsed.frames),
        ])
    )
    for category, pattern in _RULES:
        if pattern.search(haystack):
            return category
    return "other"
