"""Runtime AI provider settings.

Non-secret settings (provider, base URL, model, consent flag, timeout) are
persisted to a small JSON file so the choice survives a restart. API keys are
**never** written to that file: they live in process memory for the current
session, or come from environment variables in self-hosted deployments.

The Traceback backend address is intentionally not stored here — backend
configuration stays independent from AI provider configuration.
"""

from __future__ import annotations

import json
import os
import threading
from typing import Any

from . import config, providers

_LOCK = threading.RLock()
_RUNTIME: providers.ProviderConfig | None = None
_RUNTIME_KEY: str | None = None
_PERSISTED: providers.ProviderConfig | None = None


def _explicit_env_provider() -> bool:
    return bool(os.environ.get("AI_PROVIDER", "").strip())


def _env_config() -> providers.ProviderConfig:
    provider = config.AI_PROVIDER
    spec = providers.spec_for(provider)
    if spec is None:
        provider = "polystrata"
        spec = providers.spec_for(provider)
    base_url = config.AI_BASE_URL
    model = config.AI_MODEL
    if provider == "polystrata":
        base_url = base_url or config.POLYSTRATA_URL
        model = model or config.POLYSTRATA_MODEL
    return providers.make_config(
        provider,
        base_url=base_url or (spec.default_base_url if spec else ""),
        model=model or (spec.default_model if spec else ""),
        api_key=config.AI_API_KEY or None,
        consent_external=config.AI_CONSENT_EXTERNAL,
        timeout_seconds=config.AI_TIMEOUT_SECONDS,
    )


def _read_persisted() -> providers.ProviderConfig | None:
    path = config.AI_CONFIG_PATH
    try:
        raw = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    provider = data.get("provider")
    if not isinstance(provider, str) or providers.spec_for(provider) is None:
        return None
    return providers.make_config(
        provider,
        base_url=data.get("base_url") if isinstance(data.get("base_url"), str) else None,
        model=data.get("model") if isinstance(data.get("model"), str) else None,
        # Keys are never read from this file even if someone hand-edits one in.
        api_key=None,
        consent_external=bool(data.get("consent_external")),
        timeout_seconds=(
            float(data["timeout_seconds"])
            if isinstance(data.get("timeout_seconds"), (int, float))
            else config.AI_TIMEOUT_SECONDS
        ),
    )


def _persist(cfg: providers.ProviderConfig) -> None:
    """Write non-secret settings atomically. Never includes the API key."""
    payload = {
        "provider": cfg.provider,
        "base_url": cfg.base_url,
        "model": cfg.model,
        "consent_external": cfg.consent_external,
        "timeout_seconds": cfg.timeout_seconds,
    }
    path = config.AI_CONFIG_PATH
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        # Configuration persistence is best-effort; the in-memory value still
        # applies for this process.
        pass


def _load() -> None:
    global _PERSISTED
    _PERSISTED = _read_persisted()


_load()


def get_config() -> providers.ProviderConfig:
    """Return the effective config: runtime > explicit env > persisted > env."""
    with _LOCK:
        if _RUNTIME is not None:
            return _RUNTIME.model_copy(update={"api_key": _RUNTIME_KEY})
        if _explicit_env_provider():
            return _env_config()
        if _PERSISTED is not None:
            return _PERSISTED.model_copy(update={"api_key": None})
        return _env_config()


def has_explicit_config() -> bool:
    with _LOCK:
        return (
            _RUNTIME is not None
            or _PERSISTED is not None
            or _explicit_env_provider()
            or bool(os.environ.get("AI_BASE_URL", "").strip())
        )


def update_config(
    provider: str,
    *,
    base_url: str | None = None,
    model: str | None = None,
    api_key: str | None = None,
    clear_api_key: bool = False,
    consent_external: bool | None = None,
    timeout_seconds: float | None = None,
) -> providers.ProviderConfig:
    """Update runtime settings and persist the non-secret parts.

    ``api_key=None`` keeps an existing key when the provider is unchanged;
    an empty string or ``clear_api_key=True`` removes it.
    """
    global _RUNTIME, _RUNTIME_KEY
    spec = providers.spec_for(provider)
    if spec is None:
        raise ValueError(f"Unknown AI provider '{provider}'.")
    with _LOCK:
        current = get_config()
        same_provider = current.provider == provider
        resolved_base = (
            base_url or (current.base_url if same_provider else spec.default_base_url)
        ).rstrip("/")
        resolved_model = model or (current.model if same_provider else spec.default_model)
        resolved_consent = (
            current.consent_external if consent_external is None else bool(consent_external)
        )
        resolved_timeout = (
            timeout_seconds
            if timeout_seconds is not None
            else (current.timeout_seconds if same_provider else config.AI_TIMEOUT_SECONDS)
        )

        if clear_api_key:
            new_key = None
        elif api_key is not None:
            new_key = api_key.strip() or None
        elif same_provider:
            new_key = _RUNTIME_KEY
        else:
            new_key = None

        _RUNTIME = providers.make_config(
            provider,
            base_url=resolved_base,
            model=resolved_model,
            api_key=None,
            consent_external=resolved_consent,
            timeout_seconds=resolved_timeout,
        )
        _RUNTIME_KEY = new_key
        _persist(_RUNTIME)
        return _RUNTIME.model_copy(update={"api_key": _RUNTIME_KEY})


def public_config() -> dict[str, Any]:
    """Serialisable settings for the UI. Contains no secrets."""
    cfg = get_config()
    spec = providers.spec_for(cfg.provider)
    locality = providers.locality_for(cfg)
    return {
        "provider": cfg.provider,
        "label": spec.label if spec else cfg.provider,
        "kind": spec.kind if spec else "unknown",
        "locality": locality,
        "base_url": cfg.base_url,
        "model": cfg.model,
        "has_api_key": providers.resolve_api_key(cfg) is not None,
        "key_source": providers.key_source(cfg),
        "consent_external": cfg.consent_external,
        "requires_consent": providers.requires_consent(cfg),
        "timeout_seconds": cfg.timeout_seconds,
        "configured": has_explicit_config(),
        "offline_available": True,
    }


def reset_to_env() -> None:
    """Test/administration hook: forget runtime and persisted settings."""
    global _RUNTIME, _RUNTIME_KEY, _PERSISTED
    with _LOCK:
        _RUNTIME = None
        _RUNTIME_KEY = None
        _PERSISTED = None
