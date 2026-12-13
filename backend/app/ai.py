"""Local AI analysis via PolyStrata (OpenAI-compatible API, Qwen4 model).

Design rules:
- HTTP calls are synchronous, wrapped by the caller in a thread (FastAPI
  BackgroundTasks / asyncio.to_thread), with a hard timeout.
- The model response is validated with Pydantic; malformed output falls back
  to the deterministic baseline analysis instead of failing the request.
- AI output is *interpretation only*. Traceback never executes anything the
  model produces; recommendations are displayed as text suggestions.
- The model must only use information present in the log/frames/source code
  it is given. When no source code is provided it must not claim what code
  does; causes are always labelled as hypotheses.
- Every analysis answers the six educational questions (what happened,
  where, why, how to fix, concept to learn, how to prevent). Deterministic
  lesson context from knowledge.py fills any question the model leaves out.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError

from .config import AI_TIMEOUT_SECONDS, MAX_SOURCE_CODE_CHARS, POLYSTRATA_MODEL, POLYSTRATA_URL
from .knowledge import build_lesson_context
from .parsers import Frame, ParsedTrace

logger = logging.getLogger("traceback.ai")

# ---------------------------------------------------------------------------
# Structured response models (what we ask the model to return)
# ---------------------------------------------------------------------------


class AIAnalysis(BaseModel):
    """Validated AI response shape.

    The six educational questions are the primary fields. The legacy fields
    (root_causes/evidence/recommendations) are kept optional so older
    prompts and simple answers still validate.
    """

    summary: str = Field(min_length=1, max_length=2000)
    what_happened: str = Field(default="", max_length=2000)
    where_it_happens: str = Field(default="", max_length=1000)
    why: list[str] = Field(default_factory=list, max_length=8)
    how_to_fix: list[str] = Field(default_factory=list, max_length=8)
    code_example: str = Field(default="", max_length=2000)
    concept_to_learn: str = Field(default="", max_length=1000)
    how_to_prevent: list[str] = Field(default_factory=list, max_length=8)
    # Legacy / optional.
    root_causes: list[str] = Field(default_factory=list, max_length=8)
    evidence: list[str] = Field(default_factory=list, max_length=8)
    recommendations: list[str] = Field(default_factory=list, max_length=8)


# ---------------------------------------------------------------------------
# Deterministic baseline (used when AI is unavailable or returns junk)
# ---------------------------------------------------------------------------


def _lesson_parsed(
    exception_type: str | None, message: str | None, frames: list[dict] | None
) -> ParsedTrace:
    """Rebuild a light ParsedTrace from stored fields for lesson context."""
    parsed = ParsedTrace(exception_type=exception_type, message=message)
    for f in (frames or [])[:3]:
        parsed.frames.append(
            Frame(
                file=f.get("file"),
                function=f.get("function"),
                line=f.get("line"),
                column=f.get("column"),
                raw=f.get("raw", ""),
            )
        )
    return parsed


def basic_analysis(
    exception_type: str | None, category: str, message: str | None, frames: list[dict] | None = None
) -> dict:
    """Deterministic analysis used when AI is unavailable or returns junk."""
    parsed = _lesson_parsed(exception_type, message, frames)
    lesson = build_lesson_context(parsed, category)

    if exception_type:
        lesson["what_happened"] = f"Exception raised: {exception_type}. " + lesson["what_happened"]
    if message:
        lesson["what_happened"] += f" Reported message: {message[:300]}"

    return {
        "summary": basic_summary(exception_type, message, category),
        "what_happened": lesson["what_happened"],
        "where_it_happens": lesson["where_it_happens"],
        "why": lesson["why"],
        "how_to_fix": lesson["how_to_fix"],
        "code_example": lesson["code_example"],
        "concept_to_learn": lesson["concept_to_learn"],
        "how_to_prevent": lesson["how_to_prevent"],
        "hints": lesson["hints"],
        "root_causes": [],
        "evidence": ["Deterministic baseline analysis (AI unavailable or response invalid)."],
        "recommendations": lesson["how_to_fix"],
        "source": "baseline",
        "mode": "beginner",
    }


def basic_summary(exception_type: str | None, message: str | None, category: str) -> str:
    et = exception_type or "Unknown error"
    msg = f": {message[:200]}" if message else ""
    return f"{et}{msg} (category: {category})"


def _fill_gaps(
    result: dict,
    exception_type: str | None,
    category: str,
    message: str | None,
    frames: list[dict] | None,
) -> dict:
    """Fill any of the six questions the model left empty from the
    deterministic lesson context, so every analysis answers all six."""
    lesson = build_lesson_context(_lesson_parsed(exception_type, message, frames), category)
    if not result.get("what_happened"):
        result["what_happened"] = lesson["what_happened"]
    if not result.get("where_it_happens"):
        result["where_it_happens"] = lesson["where_it_happens"]
    if not result.get("why"):
        result["why"] = lesson["why"]
    if not result.get("how_to_fix"):
        result["how_to_fix"] = lesson["how_to_fix"]
    if not result.get("code_example"):
        result["code_example"] = lesson["code_example"]
    if not result.get("concept_to_learn"):
        result["concept_to_learn"] = lesson["concept_to_learn"]
    if not result.get("how_to_prevent"):
        result["how_to_prevent"] = lesson["how_to_prevent"]
    result.setdefault("hints", lesson["hints"])
    return result


# ---------------------------------------------------------------------------
# Prompting + HTTP
# ---------------------------------------------------------------------------

_ANTI_HALLUCINATION_RULES = (
    "Rules you must follow:\n"
    "- Use ONLY information present in the log, stack frames, and any source "
    "code provided below. Never invent file names, function behaviour, or "
    "values.\n"
    "- If no source code was provided, do NOT describe or claim what specific "
    "code does. Say explicitly that the source was not provided and frame "
    "causes as hypotheses to verify.\n"
    "- Present root causes as hypotheses ('likely', 'possibly'), each "
    "confirmable against the code.\n"
    "- Recommendations are suggestions for a human developer; never include "
    "commands to execute automatically.\n"
    "- 'code_example' must be clearly illustrative teaching code; never present "
    "it as the user's real source code.\n"
    "- Respond ONLY with a JSON object, no prose before or after."
)

_BEGINNER_STYLE = (
    "Audience: a first-year computer science student seeing this error for "
    "the first time. Use plain language, define any technical term in a few "
    "words, keep sentences short, and make 'how_to_fix' a gentle step-by-step "
    "list. Keep the whole response under 350 words."
)

_ADVANCED_STYLE = (
    "Audience: an experienced developer. Be concise and technical: precise "
    "root-cause hypotheses tied to specific frames, concrete fix options "
    "with trade-offs. Keep the whole response under 400 words."
)

_JSON_SHAPE = (
    "Return a JSON object with exactly these keys:\n"
    "  summary (string, one or two sentences),\n"
    "  what_happened (string, plain description of the failure),\n"
    "  where_it_happens (string, file/function/line from the stack frames),\n"
    "  why (array of hypothesis strings),\n"
    "  how_to_fix (array of concrete step strings),\n"
    "  code_example (string: a SHORT illustrative code snippet showing a possible "
    "fix; it is generic teaching material, never a quote or claim about the user's "
    "actual file — use empty string if you cannot give a helpful one),\n"
    "  concept_to_learn (string, the underlying CS concept and why it matters),\n"
    "  how_to_prevent (array of strings)."
)


def _system_prompt(mode: str) -> str:
    style = _ADVANCED_STYLE if mode == "advanced" else _BEGINNER_STYLE
    return (
        "You are a senior debugging assistant teaching a beginner-friendly "
        "error analysis.\n\n" + _JSON_SHAPE + "\n\n" + style + "\n\n" + _ANTI_HALLUCINATION_RULES
    )


def build_prompt(
    exception_type: str | None,
    message: str | None,
    category: str,
    frames: list[dict],
    log_excerpt: str,
    source_code: str | None = None,
) -> str:
    frame_lines = "\n".join(
        f"  - {f.get('file') or '?'}:{f.get('line') or '?'} in {f.get('function') or '<anon>'}"
        for f in frames[:10]
    )
    parts = [
        "Analyze this application error.\n",
        f"Exception type: {exception_type or 'unknown'}",
        f"Message: {message or 'none'}",
        f"Category: {category}\n",
        "Stack frames (most recent first):",
        frame_lines or "  - none parsed",
        "\nLog excerpt:",
        "```",
        log_excerpt[:4000],
        "```",
    ]
    if source_code and source_code.strip():
        parts.append(
            "\nSource code provided by the user (this IS ground truth for "
            "what the code does; quote lines from it when relevant):\n"
            "```\n" + source_code[:MAX_SOURCE_CODE_CHARS] + "\n```"
        )
    else:
        parts.append(
            "\nNo source code was provided. Do not claim what the code does; "
            "reason only from the log and frames, and label causes as "
            "hypotheses."
        )
    parts.append("\nReturn the JSON object now.")
    return "\n".join(parts)


def _repair_truncated_json(text: str) -> Any:
    """Try to salvage a JSON object that was cut off mid-stream.

    Strategy: drop any trailing incomplete value, then close open quotes,
    arrays, and objects. Returns None if unrecoverable.
    """
    in_string = False
    escape = False
    stack: list[str] = []
    last_meaningful = ""
    for ch in text:
        if escape:
            escape = False
            continue
        if ch == "\\" and in_string:
            escape = True
            continue
        if ch == '"':
            in_string = not in_string
            last_meaningful = ch
            continue
        if in_string:
            continue
        if not ch.isspace():
            last_meaningful = ch
        if ch in "{[":
            stack.append(ch)
        elif ch in "]}" and stack:
            stack.pop()
    if in_string:
        # Truncated inside a string literal: drop the partial element by
        # cutting back to the last structural boundary (comma / open bracket).
        bounds = [
            candidate_pos
            for candidate_pos in (text.rfind(","), text.rfind("["), text.rfind("{"))
            if candidate_pos != -1
        ]
        if not bounds:
            return None
        candidate = text[: max(bounds)]
    else:
        candidate = text
        if last_meaningful == ",":
            idx = candidate.rfind(",")
            candidate = candidate[:idx]
    candidate = re.sub(r',\s*"[^"]*$', "", candidate.rstrip())
    candidate = candidate.rstrip()
    for opener in reversed(stack):
        candidate += "}" if opener == "{" else "]"
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        return None


def _extract_json(text: str) -> Any:
    """Best-effort extraction of a JSON object from model output."""
    text = text.strip()
    # Strip markdown fences.
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    # Fall back to the first balanced {...} block.
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            pass
    # Last resort: the model may have been truncated mid-JSON.
    return _repair_truncated_json(text)


def analyze_with_ai(
    exception_type: str | None,
    message: str | None,
    category: str,
    frames: list[dict],
    log_excerpt: str,
    mode: str = "beginner",
    source_code: str | None = None,
) -> dict:
    """Call the local PolyStrata endpoint and validate the response.

    Raises nothing for expected failures: on timeout, connection error, or
    invalid JSON it falls back to `basic_analysis` with source="baseline".
    """
    prompt = build_prompt(
        exception_type, message, category, frames, log_excerpt, source_code=source_code
    )
    payload = {
        "model": POLYSTRATA_MODEL,
        "messages": [
            {"role": "system", "content": _system_prompt(mode)},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 1600,
        "stream": False,
    }

    try:
        with httpx.Client(timeout=AI_TIMEOUT_SECONDS) as client:
            resp = client.post(f"{POLYSTRATA_URL}/chat/completions", json=payload)
            resp.raise_for_status()
            data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("PolyStrata request failed: %s", exc)
        result = basic_analysis(exception_type, category, message, frames)
        result["evidence"] = [
            "AI server unavailable or timed out; deterministic baseline analysis shown.",
            f"Endpoint: {POLYSTRATA_URL}",
        ]
        result["mode"] = mode
        return result

    content = (
        data.get("choices", [{}])[0].get("message", {}).get("content", "")
        if isinstance(data, dict)
        else ""
    )
    parsed = _extract_json(content) if content else None
    if not isinstance(parsed, dict):
        logger.warning("AI returned unparseable content; using baseline.")
        result = basic_analysis(exception_type, category, message, frames)
        result["evidence"] = ["AI response was not valid JSON; deterministic baseline shown."]
        result["mode"] = mode
        return result

    try:
        analysis = AIAnalysis.model_validate(parsed)
    except ValidationError as exc:
        logger.warning("AI response failed schema validation: %s", exc.errors()[0]["msg"])
        result = basic_analysis(exception_type, category, message, frames)
        result["evidence"] = ["AI response failed schema validation; deterministic baseline shown."]
        result["mode"] = mode
        return result

    result = {
        "summary": analysis.summary,
        "what_happened": analysis.what_happened,
        "where_it_happens": analysis.where_it_happens,
        "why": analysis.why,
        "how_to_fix": analysis.how_to_fix,
        "code_example": analysis.code_example,
        "concept_to_learn": analysis.concept_to_learn,
        "how_to_prevent": analysis.how_to_prevent,
        "root_causes": analysis.root_causes,
        "evidence": analysis.evidence,
        "recommendations": analysis.recommendations or analysis.how_to_fix,
        "source": "ai",
        "model": POLYSTRATA_MODEL,
        "mode": mode,
    }
    return _fill_gaps(result, exception_type, category, message, frames)


def check_ai_server() -> dict:
    """Connection test for the configured OpenAI-compatible inference server.

    Reports *why* a server is unreachable (not running, wrong URL, timeout,
    or a non-OpenAI-compatible response) with a fix-it hint, and checks
    whether the configured model is actually served. Never raises.
    """
    base = {
        "endpoint": POLYSTRATA_URL,
        "models": [],
        "model_in_use": POLYSTRATA_MODEL,
    }
    try:
        with httpx.Client(timeout=5) as client:
            resp = client.get(f"{POLYSTRATA_URL}/models")
    except httpx.TimeoutException:
        return {
            **base,
            "available": False,
            "error_kind": "timeout",
            "error": f"Timed out contacting {POLYSTRATA_URL}",
            "hint": "The server accepted the connection but did not reply in "
            "time. It may still be loading a model — try again shortly.",
        }
    except httpx.ConnectError:
        return {
            **base,
            "available": False,
            "error_kind": "connection",
            "error": f"Could not connect to {POLYSTRATA_URL}",
            "hint": "Is the inference server running? Check POLYSTRATA_URL in "
            "your .env. In Docker use "
            "http://host.docker.internal:<port>/v1 to reach the host.",
        }
    except httpx.HTTPError as exc:
        return {
            **base,
            "available": False,
            "error_kind": "error",
            "error": str(exc),
            "hint": "Check POLYSTRATA_URL in your .env.",
        }

    if resp.status_code == 404:
        return {
            **base,
            "available": False,
            "error_kind": "protocol",
            "error": f"GET {POLYSTRATA_URL}/models returned 404",
            "hint": "The server responded, but this does not look like an "
            "OpenAI-compatible /v1 root. POLYSTRATA_URL should point "
            "at the API base, e.g. http://localhost:8080/v1.",
        }
    if resp.status_code >= 400:
        return {
            **base,
            "available": False,
            "error_kind": "http",
            "error": f"GET /models returned HTTP {resp.status_code}",
            "hint": "The server is reachable but rejected the request — "
            "check the server's own logs.",
        }

    try:
        data = resp.json()
    except ValueError:
        return {
            **base,
            "available": False,
            "error_kind": "protocol",
            "error": "GET /models did not return JSON",
            "hint": "The server responded with something other than JSON — "
            "it is probably not an OpenAI-compatible server at this URL.",
        }

    models = [m.get("id") for m in data.get("data", []) if isinstance(m, dict)]
    result = {
        **base,
        "models": models,
        "available": True,
        "model_available": POLYSTRATA_MODEL in models if models else None,
    }
    if result["model_available"] is False:
        result["hint"] = (
            f"Connected, but the configured model '{POLYSTRATA_MODEL}' is not "
            "in the server's list of models. Check POLYSTRATA_MODEL in your .env."
        )
    return result
