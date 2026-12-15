"""Unified AI provider abstraction.

One place knows how to talk to every supported AI provider. The rest of the
application only sees a :class:`ProviderConfig` and four operations:
``catalog``, ``discover_models``, ``test_connection`` and
``chat_completion``.

Providers fall into four transport families:

- ``offline``  — no model at all; deterministic baseline analysis.
- ``openai``   — OpenAI's ``/chat/completions`` API and compatible servers
  (Ollama, LM Studio, PolyStrata, llama.cpp, OpenAI, DeepSeek, OpenRouter,
  Groq, and any custom compatible endpoint).
- ``gemini``   — Google's Generative Language API.
- ``anthropic`` — Anthropic's Messages API.

Security rules enforced here:

- API keys are never included in returned dictionaries, error messages, or
  logs. Gemini's query-string key is redacted from every surfaced error.
- Cloud providers require explicit user consent before a request is made.
- The provider catalogue contains metadata only — never credentials.
"""

from __future__ import annotations

import ipaddress
import os
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Catalogue
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ProviderSpec:
    id: str
    label: str
    kind: str
    locality: str
    description: str
    default_base_url: str = ""
    default_model: str = ""
    key_env: tuple[str, ...] = ()
    requires_key: bool = False
    supports_discovery: bool = True


PROVIDER_SPECS: tuple[ProviderSpec, ...] = (
    ProviderSpec(
        id="offline",
        label="Offline (no AI)",
        kind="offline",
        locality="offline",
        description=(
            "Deterministic explanations generated locally with no model and no "
            "network request. Always available."
        ),
    ),
    ProviderSpec(
        id="ollama",
        label="Ollama",
        kind="openai",
        locality="local",
        description="Local models served by Ollama on your machine.",
        default_base_url="http://localhost:11434/v1",
        default_model="llama3.2",
    ),
    ProviderSpec(
        id="lmstudio",
        label="LM Studio",
        kind="openai",
        locality="local",
        description="Local models served by LM Studio's OpenAI-compatible API.",
        default_base_url="http://localhost:1234/v1",
        default_model="local-model",
    ),
    ProviderSpec(
        id="polystrata",
        label="PolyStrata",
        kind="openai",
        locality="local",
        description="PolyStrata with a local Qwen model (the verified setup).",
        default_base_url="http://localhost:8080/v1",
        default_model="qwen4-35b-a3b-ud-q4_k_xl",
    ),
    ProviderSpec(
        id="llamacpp",
        label="llama.cpp server",
        kind="openai",
        locality="local",
        description="llama.cpp's built-in OpenAI-compatible server.",
        default_base_url="http://localhost:8081/v1",
        default_model="local-model",
    ),
    ProviderSpec(
        id="openai",
        label="OpenAI",
        kind="openai",
        locality="cloud",
        description="OpenAI's hosted models. Your log is sent to OpenAI.",
        default_base_url="https://api.openai.com/v1",
        default_model="gpt-4o-mini",
        key_env=("OPENAI_API_KEY",),
        requires_key=True,
    ),
    ProviderSpec(
        id="gemini",
        label="Google Gemini",
        kind="gemini",
        locality="cloud",
        description="Google's Gemini models. Your log is sent to Google.",
        default_base_url="https://generativelanguage.googleapis.com/v1beta",
        default_model="gemini-2.0-flash",
        key_env=("GEMINI_API_KEY", "GOOGLE_API_KEY"),
        requires_key=True,
    ),
    ProviderSpec(
        id="anthropic",
        label="Anthropic",
        kind="anthropic",
        locality="cloud",
        description="Anthropic's Claude models. Your log is sent to Anthropic.",
        default_base_url="https://api.anthropic.com/v1",
        default_model="claude-3-5-haiku-latest",
        key_env=("ANTHROPIC_API_KEY",),
        requires_key=True,
    ),
    ProviderSpec(
        id="deepseek",
        label="DeepSeek",
        kind="openai",
        locality="cloud",
        description="DeepSeek's hosted models. Your log is sent to DeepSeek.",
        default_base_url="https://api.deepseek.com/v1",
        default_model="deepseek-chat",
        key_env=("DEEPSEEK_API_KEY",),
        requires_key=True,
    ),
    ProviderSpec(
        id="openrouter",
        label="OpenRouter",
        kind="openai",
        locality="cloud",
        description="Many hosted models through OpenRouter. Your log is sent to OpenRouter.",
        default_base_url="https://openrouter.ai/api/v1",
        default_model="openai/gpt-4o-mini",
        key_env=("OPENROUTER_API_KEY",),
        requires_key=True,
    ),
    ProviderSpec(
        id="groq",
        label="Groq",
        kind="openai",
        locality="cloud",
        description="Fast hosted inference from Groq. Your log is sent to Groq.",
        default_base_url="https://api.groq.com/openai/v1",
        default_model="llama-3.3-70b-versatile",
        key_env=("GROQ_API_KEY",),
        requires_key=True,
    ),
    ProviderSpec(
        id="custom",
        label="Custom OpenAI-compatible endpoint",
        kind="openai",
        locality="custom",
        description=(
            "Any server that implements the OpenAI chat-completions API. "
            "Local addresses stay on your machine; remote addresses are treated "
            "as cloud providers and require consent."
        ),
        supports_discovery=True,
    ),
)

SPECS_BY_ID = {spec.id: spec for spec in PROVIDER_SPECS}


def catalog() -> list[dict]:
    """Provider metadata for the settings UI. Never contains credentials."""
    return [
        {
            "id": spec.id,
            "label": spec.label,
            "kind": spec.kind,
            "locality": spec.locality,
            "description": spec.description,
            "default_base_url": spec.default_base_url,
            "default_model": spec.default_model,
            "requires_api_key": spec.requires_key,
            "supports_model_discovery": spec.supports_discovery,
            # Environment variable names are metadata, not secret values.
            "api_key_env": list(spec.key_env),
        }
        for spec in PROVIDER_SPECS
    ]


def spec_for(provider: str) -> ProviderSpec | None:
    return SPECS_BY_ID.get(provider)


# ---------------------------------------------------------------------------
# Configuration model
# ---------------------------------------------------------------------------


class ProviderConfig(BaseModel):
    """Effective provider configuration.

    ``api_key`` is deliberately excluded from any public serialisation. The
    backend also never writes it to disk; callers pass it through the API and
    the process keeps it in memory only.
    """

    provider: str = "polystrata"
    base_url: str = ""
    model: str = ""
    api_key: str | None = Field(default=None, exclude=True)
    consent_external: bool = False
    timeout_seconds: float = 60.0


def make_config(
    provider: str,
    base_url: str | None = None,
    model: str | None = None,
    api_key: str | None = None,
    consent_external: bool | None = None,
    timeout_seconds: float | None = None,
) -> ProviderConfig:
    """Build a complete config, filling provider defaults where omitted."""
    spec = spec_for(provider)
    if spec is None:
        raise ValueError(f"Unknown AI provider '{provider}'.")
    return ProviderConfig(
        provider=spec.id,
        base_url=(base_url or spec.default_base_url).rstrip("/"),
        model=model or spec.default_model,
        api_key=api_key,
        consent_external=bool(consent_external),
        timeout_seconds=timeout_seconds if timeout_seconds is not None else 60.0,
    )


def resolve_api_key(config: ProviderConfig) -> str | None:
    """Return the effective API key without ever logging it."""
    if config.api_key and config.api_key.strip():
        return config.api_key.strip()
    spec = spec_for(config.provider)
    if spec:
        for name in (*spec.key_env, "AI_API_KEY"):
            value = os.environ.get(name)
            if value and value.strip():
                return value.strip()
    return None


def key_source(config: ProviderConfig) -> str:
    if config.api_key and config.api_key.strip():
        return "client"
    spec = spec_for(config.provider)
    if spec:
        for name in (*spec.key_env, "AI_API_KEY"):
            if os.environ.get(name, "").strip():
                return "environment"
    return "none"


def is_local_host(host: str) -> bool:
    if not host:
        return False
    if host in {"localhost", "0.0.0.0"} or host.endswith(".localhost"):
        return True
    if host.endswith(".local"):
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return address.is_loopback or address.is_private or address.is_link_local


def locality_for(config: ProviderConfig) -> str:
    """Resolve custom endpoints to local or cloud based on their host."""
    spec = spec_for(config.provider)
    if spec is None:
        return "unknown"
    if spec.locality != "custom":
        return spec.locality
    host = urlparse(config.base_url).hostname or ""
    return "local" if is_local_host(host) else "cloud"


def requires_consent(config: ProviderConfig) -> bool:
    """Cloud (including remote custom endpoints) requires explicit consent."""
    return locality_for(config) == "cloud"


def has_required_key(config: ProviderConfig) -> bool:
    spec = spec_for(config.provider)
    if spec is None or not spec.requires_key:
        return True
    return resolve_api_key(config) is not None


# ---------------------------------------------------------------------------
# Errors and redaction
# ---------------------------------------------------------------------------


class ProviderError(Exception):
    """A provider failure with a machine-readable kind and safe message."""

    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind
        self.message = message


_KEY_QUERY_RE = re.compile(r"([?&]key=)[^&\s]+", re.IGNORECASE)
_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-]+", re.IGNORECASE)


def redact(text: str) -> str:
    """Remove API keys from text that may end up in logs or evidence."""
    redacted = _KEY_QUERY_RE.sub(r"\1***", text)
    redacted = _BEARER_RE.sub(r"\1***", redacted)
    return redacted


def _safe_detail(response: httpx.Response) -> str:
    try:
        return redact(response.text[:300]).strip()
    except Exception:  # pragma: no cover - defensive
        return ""


def _headers(config: ProviderConfig, key: str | None) -> dict[str, str]:
    headers = {"Content-Type": "application/json"}
    spec = spec_for(config.provider)
    if key and spec and spec.kind == "anthropic":
        headers["x-api-key"] = key
        headers["anthropic-version"] = "2023-06-01"
    elif key:
        headers["Authorization"] = f"Bearer {key}"
    return headers


def _auth_hint(config: ProviderConfig) -> str:
    spec = spec_for(config.provider)
    names = ", ".join(spec.key_env) if spec and spec.key_env else "AI_API_KEY"
    return (
        f"No API key is available for {spec.label if spec else config.provider}. "
        f"Add one in Settings (stored in your browser tab only), or set {names} "
        "on the backend."
    )


def _connection_hint(config: ProviderConfig, locality: str) -> str:
    if locality == "local":
        return (
            f"Could not reach {config.base_url or 'the local endpoint'}. "
            "Is the server running? For Ollama run `ollama serve`; for LM Studio "
            "start the local server; for llama.cpp start `llama-server`."
        )
    return (
        f"Could not reach {config.base_url or 'the provider'}. Check the base URL, "
        "your internet connection, and any proxy settings."
    )


# ---------------------------------------------------------------------------
# Model discovery
# ---------------------------------------------------------------------------


def _parse_openai_models(data: Any) -> list[str]:
    models: list[str] = []
    if isinstance(data, dict):
        for item in data.get("data", []) or []:
            if isinstance(item, dict) and isinstance(item.get("id"), str):
                models.append(item["id"])
            elif isinstance(item, str):
                models.append(item)
    return models


def _normalize_gemini_model(name: str) -> str:
    return name.removeprefix("models/")


def discover_models(config: ProviderConfig) -> dict:
    """List models offered by the provider. Never raises for expected failures."""
    spec = spec_for(config.provider)
    locality = locality_for(config)
    base = {
        "provider": config.provider,
        "locality": locality,
        "endpoint": config.base_url,
        "model_in_use": config.model,
        "models": [],
    }
    if spec is None:
        return {
            **base,
            "available": False,
            "error_kind": "config",
            "error": f"Unknown provider '{config.provider}'.",
            "hint": "Choose a supported provider in Settings.",
        }
    if spec.kind == "offline":
        return {**base, "available": True, "models": [], "model_available": True}
    if not config.base_url:
        return {
            **base,
            "available": False,
            "error_kind": "config",
            "error": "No base URL is configured.",
            "hint": "Enter the provider's API base URL, for example http://localhost:11434/v1.",
        }

    key = resolve_api_key(config)
    headers = _headers(config, key)
    timeout = max(1.0, min(config.timeout_seconds, 15.0))
    try:
        with httpx.Client(timeout=timeout) as client:
            if spec.kind == "gemini":
                if not key:
                    return {
                        **base,
                        "available": False,
                        "error_kind": "auth",
                        "error": "Missing API key.",
                        "hint": _auth_hint(config),
                    }
                resp = client.get(f"{config.base_url}/models", params={"key": key}, headers=headers)
            else:
                resp = client.get(f"{config.base_url}/models", headers=headers)
    except httpx.TimeoutException:
        return {
            **base,
            "available": False,
            "error_kind": "timeout",
            "error": "The provider did not answer in time.",
            "hint": "The server may still be loading a model — try again shortly.",
        }
    except httpx.ConnectError:
        return {
            **base,
            "available": False,
            "error_kind": "connection",
            "error": "Could not connect to the provider.",
            "hint": _connection_hint(config, locality),
        }
    except httpx.HTTPError as exc:
        return {
            **base,
            "available": False,
            "error_kind": "error",
            "error": redact(str(exc)),
            "hint": "Check the provider's base URL and your network connection.",
        }

    if resp.status_code in (401, 403):
        return {
            **base,
            "available": False,
            "error_kind": "auth",
            "error": f"The provider rejected the credentials (HTTP {resp.status_code}).",
            "hint": _auth_hint(config),
        }
    if resp.status_code == 404:
        if spec.kind == "anthropic":
            # Older Anthropic deployments have no /models endpoint. The
            # credentials may still be valid; ask the user to pick a model.
            return {
                **base,
                "available": True,
                "models": [],
                "model_available": None,
                "hint": (
                    "This Anthropic endpoint does not expose a model list. "
                    "Enter the model id manually."
                ),
            }
        return {
            **base,
            "available": False,
            "error_kind": "protocol",
            "error": f"GET /models returned 404 for {config.base_url}.",
            "hint": (
                "The server responded but does not look like an OpenAI-compatible "
                "/v1 root. The base URL usually ends in /v1."
            ),
        }
    if resp.status_code >= 400:
        return {
            **base,
            "available": False,
            "error_kind": "http",
            "error": f"GET /models returned HTTP {resp.status_code}. {_safe_detail(resp)}".strip(),
            "hint": (
                "The provider is reachable but rejected the request — check its "
                "status page or your key."
            ),
        }

    try:
        data = resp.json()
    except ValueError:
        return {
            **base,
            "available": False,
            "error_kind": "protocol",
            "error": "The provider returned a non-JSON response.",
            "hint": "This URL probably is not an OpenAI-compatible API root.",
        }

    if spec.kind == "gemini":
        models = [
            _normalize_gemini_model(item.get("name", ""))
            for item in (data.get("models", []) if isinstance(data, dict) else [])
            if isinstance(item, dict) and item.get("name")
        ]
    elif spec.kind == "anthropic":
        models = [
            item.get("id", "")
            for item in (data.get("data", []) if isinstance(data, dict) else [])
            if isinstance(item, dict) and item.get("id")
        ]
    else:
        models = _parse_openai_models(data)

    result = {**base, "available": True, "models": models}
    result["model_available"] = config.model in models if models else None
    if result["model_available"] is False:
        result["hint"] = (
            f"Connected, but the configured model '{config.model}' is not in the "
            "provider's model list. Pick one of the offered models."
        )
    return result


def test_connection(config: ProviderConfig) -> dict:
    """Connection test with actionable, redacted failure details."""
    spec = spec_for(config.provider)
    result = discover_models(config)
    result["requires_consent"] = requires_consent(config)
    result["key_source"] = key_source(config)
    result["provider_label"] = spec.label if spec else config.provider

    if spec is not None and spec.kind == "offline":
        result["hint"] = "Offline mode is ready: no model, no network, deterministic analysis."
        return result

    if spec is not None and spec.requires_key and not has_required_key(config):
        return {
            **result,
            "available": False,
            "error_kind": "auth",
            "error": f"No API key is available for {spec.label}.",
            "hint": _auth_hint(config),
        }
    if requires_consent(config) and not config.consent_external:
        result["hint"] = (
            "Connectivity is fine, but analysis is blocked until you consent to "
            "sending logs and optional source code to this cloud provider."
        )
        result["consent_required"] = True
    return result


# ---------------------------------------------------------------------------
# Chat completion
# ---------------------------------------------------------------------------


def _openai_chat(config: ProviderConfig, key: str | None, system: str, prompt: str) -> str:
    payload = {
        "model": config.model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 1600,
        "stream": False,
    }
    headers = _headers(config, key)
    # OpenRouter likes an identifying referer, but it is optional.
    if config.provider == "openrouter":
        headers.setdefault("HTTP-Referer", "https://github.com/ShervinBabaei2007/Traceback")
        headers.setdefault("X-Title", "Traceback")
    with httpx.Client(timeout=config.timeout_seconds) as client:
        resp = client.post(f"{config.base_url}/chat/completions", json=payload, headers=headers)
    _raise_for_status(config, resp)
    data = resp.json()
    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
    if isinstance(content, list):  # some compatible servers return parts
        content = "".join(
            part.get("text", "") if isinstance(part, dict) else str(part) for part in content
        )
    if not isinstance(content, str) or not content.strip():
        raise ProviderError("protocol", "The provider returned an empty response.")
    return content


def _gemini_chat(config: ProviderConfig, key: str | None, system: str, prompt: str) -> str:
    if not key:
        raise ProviderError("auth", _auth_hint(config))
    model = config.model.removeprefix("models/")
    payload = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1600},
    }
    url = f"{config.base_url}/models/{model}:generateContent"
    with httpx.Client(timeout=config.timeout_seconds) as client:
        resp = client.post(url, params={"key": key}, json=payload)
    _raise_for_status(config, resp)
    data = resp.json()
    candidates = data.get("candidates", []) if isinstance(data, dict) else []
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    content = "".join(part.get("text", "") for part in parts if isinstance(part, dict))
    if not content.strip():
        raise ProviderError("protocol", "Gemini returned an empty response.")
    return content


def _anthropic_chat(config: ProviderConfig, key: str | None, system: str, prompt: str) -> str:
    if not key:
        raise ProviderError("auth", _auth_hint(config))
    payload = {
        "model": config.model,
        "max_tokens": 1600,
        "temperature": 0.2,
        "system": system,
        "messages": [{"role": "user", "content": prompt}],
    }
    headers = _headers(config, key)
    with httpx.Client(timeout=config.timeout_seconds) as client:
        resp = client.post(f"{config.base_url}/messages", json=payload, headers=headers)
    _raise_for_status(config, resp)
    data = resp.json()
    blocks = data.get("content", []) if isinstance(data, dict) else []
    content = "".join(
        block.get("text", "")
        for block in blocks
        if isinstance(block, dict) and block.get("type") == "text"
    )
    if not content.strip():
        raise ProviderError("protocol", "Anthropic returned an empty response.")
    return content


def _raise_for_status(config: ProviderConfig, response: httpx.Response) -> None:
    if response.status_code < 400:
        return
    if response.status_code in (401, 403):
        raise ProviderError(
            "auth",
            f"The provider rejected the credentials (HTTP {response.status_code}).",
        )
    if response.status_code == 429:
        raise ProviderError(
            "rate_limit", "The provider rate-limited the request. Try again shortly."
        )
    raise ProviderError(
        "http",
        f"The provider returned HTTP {response.status_code}: {_safe_detail(response)}".strip(),
    )


def chat_completion(config: ProviderConfig, system: str, prompt: str) -> str:
    """Send one chat completion request through the right transport.

    Raises :class:`ProviderError` for expected failures. The caller turns that
    into the deterministic baseline so users always get an answer.
    """
    spec = spec_for(config.provider)
    if spec is None:
        raise ProviderError("config", f"Unknown provider '{config.provider}'.")
    if spec.kind == "offline":
        raise ProviderError("offline", "Offline mode does not use a model.")
    if requires_consent(config) and not config.consent_external:
        raise ProviderError(
            "consent",
            "Sending logs to a cloud provider requires explicit consent.",
        )
    key = resolve_api_key(config)
    if spec.requires_key and not key:
        raise ProviderError("auth", _auth_hint(config))
    try:
        if spec.kind == "gemini":
            return _gemini_chat(config, key, system, prompt)
        if spec.kind == "anthropic":
            return _anthropic_chat(config, key, system, prompt)
        return _openai_chat(config, key, system, prompt)
    except httpx.TimeoutException as exc:
        raise ProviderError(
            "timeout",
            f"The provider did not answer within {round(config.timeout_seconds)}s.",
        ) from exc
    except httpx.ConnectError as exc:
        raise ProviderError("connection", _connection_hint(config, locality_for(config))) from exc
    except ValueError as exc:
        raise ProviderError("protocol", "The provider returned a non-JSON response.") from exc
    except httpx.HTTPError as exc:
        raise ProviderError("error", redact(str(exc))) from exc
