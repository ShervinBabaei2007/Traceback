"""Probe parser behavior for the 74 selected CPython captures.

Computes text-derived ground truth (first File line basename, last exception
line) and compares against actual parser output.
"""
import json
import re
import sys
from pathlib import Path

REPO = Path("/home/linuxbabaeishervin/Projects/Traceback")
sys.path.insert(0, str(REPO / "backend"))

from app import parsers, categorizer  # noqa: E402

POOL = json.loads((REPO / "benchmarks/sources/cpython-pool.json").read_text())

SELECTION = {
    "CExcReportingTests": [
        "test_KeyboardInterrupt_at_first_line_of_frame",
        "test_cause",
        "test_cause_and_context",
        "test_cause_recursive",
        "test_context",
        "test_context_suppression",
        "test_exception_angle_bracketed_filename",
        "test_exception_group_basic",
        "test_exception_group_cause",
        "test_exception_group_context_with_context",
        "test_exception_group_nested",
        "test_exception_group_with_multiple_notes",
        "test_exception_group_with_notes",
        "test_exception_group_wrapped_naked",
        "test_simple",
        "test_syntax_error_no_lineno",
        "test_syntax_error_offset_at_eol",
        "test_syntax_error_various_offsets",
    ],
    "CPythonDelattrSuggestionFormattingTests": [
        "test_suggestions_for_same_name",
        "test_do_not_trigger_for_small_names",
    ],
    "CPythonGetattrSuggestionFormattingTests": [
        "test_suggestions_invalid_args",
    ],
    "CPythonSuggestionFormattingTests": [
        "test_attribute_error_inside_nested_getattr",
        "test_attribute_error_with_bad_name",
        "test_cross_language_levenshtein_fallback",
        "test_getattr_nested_ignores_private_attributes",
        "test_import_from_error_bad_suggestions_do_not_trigger_for_small_names",
        "test_import_from_error_with_bad_name",
        "test_import_from_suggestions",
        "test_name_error_bad_suggestions_do_not_trigger_for_small_names",
        "test_name_error_for_stdlib_modules",
        "test_name_error_suggestions",
        "test_name_error_suggestions_from_builtins",
        "test_name_error_with_bad_property",
        "test_name_error_with_custom_exceptions",
        "test_unbound_local_error_does_not_match",
        "test_unbound_local_error_with_instance",
    ],
    "CPythonTracebackErrorCaretTests": [
        "test_basic_caret",
        "test_byte_offset_multiline",
        "test_byte_offset_wide_chars_subscript",
        "test_byte_offset_with_emojis_term_highlight",
        "test_byte_offset_with_wide_characters_middle",
        "test_caret_exception_group",
        "test_caret_for_binary_operators",
        "test_caret_for_binary_operators_multiline",
        "test_caret_for_binary_operators_multiline_with_unicode",
        "test_caret_for_call",
        "test_caret_for_call_unicode",
        "test_caret_for_subscript",
        "test_caret_for_subscript_multiline",
        "test_caret_for_subscript_unicode",
        "test_caret_in_type_annotation",
        "test_caret_multiline_expression",
        "test_caret_multiline_expression_syntax_error",
        "test_decorator_application_lineno_correct",
        "test_line_with_unicode",
        "test_many_lines",
        "test_memory_error",
        "test_multiline_method_call_a",
        "test_secondary_caret_not_elided",
        "test_specialization_variations",
        "test_traceback_very_long_line",
    ],
    "LimitTests": ["test_format_exception"],
    "TestColorizedTraceback": ["test_colorized_traceback"],
    "TestFallbackTracebackFormat": ["test_traceback_format"],
    "TestTracebackException": [
        "test_dont_swallow_cause_or_context_of_falsey_exception",
        "test_long_context_chain",
        "test_print",
    ],
    "TestTracebackException_ExceptionGroups": [
        "test_dont_swallow_subexceptions_of_falsey_exceptiongroup",
        "test_exception_group_format",
    ],
    "TestTracebackFormat": ["test_recursive_traceback"],
    "TracebackCases": [
        "test_bad_indentation",
        "test_caret",
        "test_format_exception_group_syntax_error_with_custom_values",
        "test_nocaret",
    ],
}

_FILE_RE = re.compile(r'^\s*\|?\s*File "(?P<file>[^"]+)", line \d+', re.MULTILINE)


def first_file_basename(text: str) -> str | None:
    m = _FILE_RE.search(text)
    if not m:
        return None
    # POSIX-style basename (captures are all POSIX paths here)
    return m.group("file").replace("\\", "/").rstrip("/").split("/")[-1] or None


def last_exception_line(text: str) -> str | None:
    """Best-effort text-derived ground truth for the raised exception."""
    candidates = []
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith(("File ", "+", "|", "~", "^")):
            continue
        m = re.match(r"^(?P<t>(?:[A-Za-z_][A-Za-z0-9_]*\.)*[A-Za-z_][A-Za-z0-9_]*)(?::(?P<m>.*))?$", s)
        if m and (m.group("m") or "." in m.group("t") or m.group("t")[0].isupper()):
            candidates.append(m.group("t").split(".")[-1])
    return candidates[-1] if candidates else None


results = {}
count = 0
for cls, methods in SELECTION.items():
    for meth in methods:
        key = f"{cls}.{meth}"
        count += 1
        assert key in POOL, f"MISSING FROM POOL: {key}"
        text = POOL[key]
        parsed = parsers.parse_log(text)
        cat = categorizer.categorize(parsed)
        top = parsed.frames[0] if parsed.frames else None
        from pathlib import Path as P
        top_file = P(top.file).name if top and top.file else None
        detected = parsed.exception_type is not None and any(f.file or f.line for f in parsed.frames)
        results[key] = {
            "language": parsed.language,
            "exception_type": parsed.exception_type,
            "category": cat,
            "frame_count": len(parsed.frames),
            "top_file": top_file,
            "detected": detected,
            "gt_first_file": first_file_basename(text),
            "gt_last_exc": last_exception_line(text),
            "is_group_fmt": "+ Exception Group Traceback" in text,
        }

assert count == 74, f"selection size {count} != 74"
out = Path("/tmp/opencode/probe-cpython.json")
out.write_text(json.dumps(results, indent=1))

# Print compact table
print(f"{'test':70s} {'lang':10s} {'type':22s} {'cat':12s} {'fr':>3s} {'top':24s} {'det':5s} GT-file / GT-exc")
for key, r in results.items():
    short = key.split(".", 1)[1]
    flag = ""
    if r["gt_first_file"] and r["top_file"] != r["gt_first_file"]:
        flag += f" FILE-MISMATCH(gt={r['gt_first_file']})"
    if r["gt_last_exc"] and r["exception_type"] != r["gt_last_exc"]:
        flag += f" TYPE-MISMATCH(gt={r['gt_last_exc']})"
    print(
        f"{short:70s} {str(r['language']):10s} {str(r['exception_type']):22s} "
        f"{str(r['category']):12s} {r['frame_count']:3d} {str(r['top_file']):24s} "
        f"{str(r['detected']):5s}{flag}"
    )

print()
print("group-format captures:", sum(1 for r in results.values() if r["is_group_fmt"]))
print("detected:", sum(1 for r in results.values() if r["detected"]))
print("mismatches:", sum(1 for line in json.dumps(results).splitlines() if "MISMATCH" in line))
