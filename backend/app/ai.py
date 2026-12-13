"""Local AI analysis via PolyStrata (OpenAI-compatible API, Qwen4 model).

Design rules:
- HTTP calls are synchronous, wrapped by the caller in a thread (FastAPI
  BackgroundTasks / asyncio.to_thread), with a hard timeout.
- The model response is validated with Pydantic; malformed output falls back
  to the deterministic baseline analysis instead of failing the request.
- AI output is *interpretation only*. Traceback never executes anything the
  model produces; recommendations are displayed as text suggestions.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError

from .config import AI_TIMEOUT_SECONDS, POLYSTRATA_MODEL, POLYSTRATA_URL

logger = logging.getLogger("traceback.ai")

# ---------------------------------------------------------------------------
# Structured response models (what we ask the model to return)
# ---------------------------------------------------------------------------


class AIAnalysis(BaseModel):
    """Validated AI response shape."""

    summary: str = Field(min_length=1, max_length=2000)
    root_causes: list[str] = Field(default_factory=list, max_length=8)
    evidence: list[str] = Field(default_factory=list, max_length=8)
    recommendations: list[str] = Field(default_factory=list, max_length=8)


def basic_analysis(exception_type: str | None, category: str, message: str | None) -> dict:
    """Deterministic analysis used when AI is unavailable or returns junk."""
    causes: list[str] = []
    tips: list[str] = []

    if category == "database":
        causes.append("A database query failed (connection, schema, or constraint issue).")
        tips.append("Check database connectivity and recent schema migrations.")
        tips.append("Inspect the failing query and the rows/keys it references.")
    elif category == "network":
        causes.append("A network operation failed (connection, DNS, or timeout).")
        tips.append("Verify the target service is running and reachable.")
        tips.append("Look for retry/timeout configuration around the failing call.")
    elif category == "configuration":
        causes.append("Missing or invalid configuration (env var, file path, or permission).")
        tips.append("Confirm required environment variables and file paths exist.")
    elif category == "dependency":
        causes.append("A module or package could not be resolved.")
        tips.append("Check installed dependencies against the import/require statement.")
    elif category == "type":
        causes.append("A value was used as the wrong type (often undefined/null).")
        tips.append("Add guards or checks before using the value at the failing line.")
    elif category == "validation":
        causes.append("Input failed validation or an expected key/index was missing.")
        tips.append("Log the offending input at the failure point and validate earlier.")
    else:
        causes.append(f"{exception_type or 'An error'} occurred at the reported location.")
        tips.append("Open the top frame in the stack trace and inspect local state there.")

    if exception_type:
        causes.insert(0, f"Exception raised: {exception_type}.")
    if message:
        causes.append(f"Reported message: {message[:300]}")
    tips.append("Use the stack frames below to reproduce the error with a minimal input.")

    return {
        "summary": basic_summary(exception_type, message, category),
        "root_causes": causes,
        "evidence": ["Deterministic baseline analysis (AI unavailable or response invalid)."],
        "recommendations": tips,
        "source": "baseline",
    }


def basic_summary(exception_type: str | None, message: str | None, category: str) -> str:
    et = exception_type or "Unknown error"
    msg = f": {message[:200]}" if message else ""
    return f"{et}{msg} (category: {category})"


# ---------------------------------------------------------------------------
# Prompting + HTTP
# ---------------------------------------------------------------------------

SYSTEM_PROMPT = (
    "You are a senior debugging assistant for application logs. "
    "Respond ONLY with a JSON object with keys: "
    "summary (string), root_causes (array of strings), "
    "evidence (array of strings), recommendations (array of strings). "
    "Be concrete and reference the stack frames. Do not invent facts not "
    "present in the log. Recommendations must be suggestions for a human "
    "developer; never include commands to execute automatically. "
    "Keep the whole response under 350 words so it is not truncated."
)


def build_prompt(exception_type: str | None, message: str | None, category: str,
                 frames: list[dict], log_excerpt: str) -> str:
    frame_lines = "\n".join(
        f"  - {f.get('file') or '?'}:{f.get('line') or '?'} in {f.get('function') or '<anon>'}"
        for f in frames[:10]
    )
    return (
        f"Analyze this application error.\n\n"
        f"Exception type: {exception_type or 'unknown'}\n"
        f"Message: {message or 'none'}\n"
        f"Category: {category}\n\n"
        f"Stack frames (most recent first):\n{frame_lines or '  - none parsed'}\n\n"
        f"Log excerpt:\n```\n{log_excerpt[:4000]}\n```\n\n"
        "Return the JSON object now."
    )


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
        elif ch in "}]":
            if stack:
                stack.pop()
    if in_string:
        # Truncated inside a string literal: drop the partial element by
        # cutting back to the last structural boundary (comma / open bracket).
        bounds = [candidate_pos for candidate_pos in
                  (text.rfind(","), text.rfind("["), text.rfind("{")) if candidate_pos != -1]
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


def analyze_with_ai(exception_type: str | None, message: str | None, category: str,
                    frames: list[dict], log_excerpt: str) -> dict:
    """Call the local PolyStrata endpoint and validate the response.

    Raises nothing for expected failures: on timeout, connection error, or
    invalid JSON it falls back to `basic_analysis` with source="baseline".
    """
    prompt = build_prompt(exception_type, message, category, frames, log_excerpt)
    payload = {
        "model": POLYSTRATA_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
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
        result = basic_analysis(exception_type, category, message)
        result["evidence"] = [
            "AI server unavailable or timed out; deterministic baseline analysis shown.",
            f"Endpoint: {POLYSTRATA_URL}",
        ]
        return result

    content = (
        data.get("choices", [{}])[0].get("message", {}).get("content", "")
        if isinstance(data, dict) else ""
    )
    parsed = _extract_json(content) if content else None
    if not isinstance(parsed, dict):
        logger.warning("AI returned unparseable content; using baseline.")
        result = basic_analysis(exception_type, category, message)
        result["evidence"] = ["AI response was not valid JSON; deterministic baseline shown."]
        return result

    try:
        analysis = AIAnalysis.model_validate(parsed)
    except ValidationError as exc:
        logger.warning("AI response failed schema validation: %s", exc.errors()[0]["msg"])
        result = basic_analysis(exception_type, category, message)
        result["evidence"] = ["AI response failed schema validation; deterministic baseline shown."]
        return result

    return {
        "summary": analysis.summary,
        "root_causes": analysis.root_causes,
        "evidence": analysis.evidence,
        "recommendations": analysis.recommendations,
        "source": "ai",
        "model": POLYSTRATA_MODEL,
    }


def check_ai_server() -> dict:
    """Health check for the local inference server (used by the dashboard)."""
    try:
        with httpx.Client(timeout=5) as client:
            resp = client.get(f"{POLYSTRATA_URL}/models")
            resp.raise_for_status()
            data = resp.json()
        models = [m.get("id") for m in data.get("data", []) if isinstance(m, dict)]
        return {"available": True, "models": models, "model_in_use": POLYSTRATA_MODEL}
    except (httpx.HTTPError, ValueError) as exc:
        return {"available": False, "models": [], "model_in_use": POLYSTRATA_MODEL,
                "error": str(exc)}
