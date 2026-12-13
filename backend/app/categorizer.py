"""Deterministic error categorization.

Two-step strategy, simplest signal first:

1. Exception-type lookup — if we know the exception (e.g. ``TypeError``),
   a direct map gives the right category almost every time.
2. Message rules — only used when the exception type is unknown or not in
   the map. Rules run in priority order; the first match wins.

Rules use word boundaries (``\\b``) and specific phrases so common words
like "request" or "query" cannot trigger the wrong category on their own.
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

# Step 1: exception type -> category. Keys are the bare type name that the
# parser stores (dots are stripped, e.g. "sqlalchemy.exc.OperationalError"
# becomes "OperationalError").
EXCEPTION_TYPE_CATEGORIES: dict[str, str] = {
    # database
    "OperationalError": "database",
    "IntegrityError": "database",
    "DatabaseError": "database",
    "ProgrammingError": "database",
    # dependency
    "ModuleNotFoundError": "dependency",
    "ImportError": "dependency",
    # type / name problems
    "TypeError": "type",
    "AttributeError": "type",
    "NameError": "type",
    "ReferenceError": "type",
    # validation
    "ValueError": "validation",
    "KeyError": "validation",
    "IndexError": "validation",
    "AssertionError": "validation",
    "ValidationError": "validation",
    # syntax
    "SyntaxError": "syntax",
    "IndentationError": "syntax",
    "TabError": "syntax",
    # runtime
    "RuntimeError": "runtime",
    "ZeroDivisionError": "runtime",
    "RecursionError": "runtime",
    "RangeError": "runtime",
    "OverflowError": "runtime",
    # resource
    "MemoryError": "resource",
    # network
    "ConnectionError": "network",
    "ConnectionRefusedError": "network",
    "ConnectionResetError": "network",
    "ConnectionAbortedError": "network",
    "TimeoutError": "network",
    # configuration / filesystem
    "FileNotFoundError": "configuration",
    "PermissionError": "configuration",
    "NotADirectoryError": "configuration",
    "IsADirectoryError": "configuration",
}

# Step 2: message patterns, most specific first. Every pattern uses word
# boundaries or multi-word phrases on purpose.
_RULES: list[tuple[str, re.Pattern]] = [
    (
        "syntax",
        re.compile(
            r"\b(?:syntaxerror|indentationerror|taberror)\b"
            r"|syntax error|invalid syntax|unexpected token"
            r"|unexpected end of (?:input|statement)",
            re.IGNORECASE,
        ),
    ),
    (
        "dependency",
        re.compile(
            r"\b(?:modulenotfounderror|importerror|packagenotfounderror)\b"
            r"|no module named|module not found|cannot find module|cannot find package"
            r"|package[^.\n]{0,40}not (?:found|installed)"
            r"|npm err!|err_module_not_found|version conflict"
            r"|incompatible (?:version|package)",
            re.IGNORECASE,
        ),
    ),
    (
        "database",
        re.compile(
            r"\b(?:sql|sqlite|sqlalchemy|postgres|postgresql|mysql|mariadb"
            r"|mongodb|redis|nosql|sequelize|prisma|database)\b"
            r"|\b(?:integrityerror|operationalerror)\b|foreign key"
            r"|constraint violation|no such table|deadlock|\bdb\b",
            re.IGNORECASE,
        ),
    ),
    (
        "network",
        re.compile(
            r"\b(?:econnrefused|econnreset|etimedout|enotfound|eai_again"
            r"|socketerror|networkerror|dnserror)\b"
            r"|connection (?:refused|reset|timed out|failed|closed|aborted)"
            r"|failed to connect|could not connect|network is (?:unreachable|down)"
            r"|\bdns\b|getaddrinfo|name or service not known|\bsocket\b|\bssl\b|\btls\b"
            r"|certificate|proxy|bad gateway|gateway time?out|\btimeout\b|timed out"
            r"|fetch failed|broken pipe",
            re.IGNORECASE,
        ),
    ),
    (
        "authentication",
        re.compile(
            r"\b(?:unauthorized|unauthenticated|forbidden)\b"
            r"|authentication|authorization|invalid (?:credentials|token|api key|password)"
            r"|expired (?:token|session)|login failed|access denied|\bapi key\b|\bjwt\b",
            re.IGNORECASE,
        ),
    ),
    (
        "configuration",
        re.compile(
            r"\b(?:filenotfounderror|permissionerror|notadirectoryerror|isadirectoryerror"
            r"|improperlyconfigured)\b"
            r"|permission denied|\beacces(?:s)?\b|\beperm\b|no such file"
            r"|file or directory not found|path[^.\n]{0,40}not found"
            r"|address already in use|port[^.\n]{0,30}(?:in use|already)"
            r"|environment variable|\benv var\b|is not set|configuration"
            r"|read-only file system|not a directory",
            re.IGNORECASE,
        ),
    ),
    (
        "resource",
        re.compile(
            r"\bmemoryerror\b|out of memory|\boom\b|oom-kill|cannot allocate memory"
            r"|no space left on device|disk (?:full|quota)|too many open files"
            r"|file descriptor|resource (?:limit|exhausted)",
            re.IGNORECASE,
        ),
    ),
    (
        "type",
        re.compile(
            r"\b(?:typeerror|attributeerror|nameerror|referenceerror)\b"
            r"|is not a function|undefined is not|null is not"
            r"|cannot read propert(?:y|ies)|cannot set propert"
            r"|is not a constructor|not subscriptable|not callable|not iterable"
            r"|unsupported operand type|cannot unpack|is not defined"
            r"|has no attribute|no attribute",
            re.IGNORECASE,
        ),
    ),
    (
        "validation",
        re.compile(
            r"\b(?:valueerror|keyerror|indexerror|assertionerror|validationerror"
            r"|jsondecodeerror)\b"
            r"|validation|invalid (?:input|value|argument|format|literal)"
            r"|required field|is required|missing required"
            r"|json (?:decode|parse)|unexpected keyword|unhashable",
            re.IGNORECASE,
        ),
    ),
    (
        "runtime",
        re.compile(
            r"\b(?:runtimeerror|recursionerror|rangeerror|zerodivisionerror"
            r"|overflowerror|systemerror)\b"
            r"|divide by zero|maximum recursion depth|too many levels of recursion"
            r"|segfault|segmentation fault|\bpanic\b|uncaught|unhandled|stack overflow",
            re.IGNORECASE,
        ),
    ),
]


def categorize(parsed: ParsedTrace) -> str:
    """Return the best-matching category for a parsed trace."""
    # Step 1: the exception type is the most reliable signal we have.
    if parsed.exception_type:
        mapped = EXCEPTION_TYPE_CATEGORIES.get(parsed.exception_type)
        if mapped:
            return mapped

    # Step 2: fall back to message patterns. We include raw frame lines
    # because unstructured logs often only have those.
    haystack = " ".join(
        filter(
            None,
            [
                parsed.exception_type,
                parsed.message,
                *(f.raw for f in parsed.frames),
            ],
        )
    )
    for category, pattern in _RULES:
        if pattern.search(haystack):
            return category
    return "other"
