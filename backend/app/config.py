"""Application configuration.

Reads environment variables with sensible local-first defaults. Secrets are
never required for local use, and AI provider configuration is deliberately
independent of the Traceback backend's own address and storage settings.
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

# Load .env from the project root if present. Real environment variables always
# win (load_dotenv never overrides existing values), so shell exports and
# container env take precedence over the file.
load_dotenv(PROJECT_ROOT / ".env")


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


def _fail(name: str, value: str, expected: str) -> None:
    """Exit with an actionable message instead of a raw ValueError traceback."""
    sys.exit(
        f"Traceback: invalid value for {name}='{value}' — expected {expected}.\n"
        f"Fix it in your environment or in {PROJECT_ROOT / '.env'}, then restart."
    )


def _env_float(name: str, default: str) -> float:
    raw = _env(name, default)
    try:
        return float(raw)
    except ValueError:
        _fail(name, raw, "a number of seconds, e.g. 60")
        return 0.0  # unreachable; _fail exits


def _env_int(name: str, default: str) -> int:
    raw = _env(name, default)
    try:
        return int(raw)
    except ValueError:
        _fail(name, raw, "a whole number, e.g. 8000")
        return 0  # unreachable; _fail exits


def _env_bool(name: str, default: bool) -> bool:
    raw = _env(name, str(default)).strip().lower()
    if raw in {"1", "true", "yes", "on"}:
        return True
    if raw in {"0", "false", "no", "off", ""}:
        return False
    _fail(name, raw, "true or false")
    return False  # unreachable; _fail exits


# --- AI provider defaults (overridable at runtime from Settings) ---
# Legacy PolyStrata variables remain supported so existing .env files keep
# working. New deployments can use the provider-neutral AI_* variables.
AI_PROVIDER = _env("AI_PROVIDER", "polystrata")
AI_BASE_URL = _env("AI_BASE_URL", "")
AI_MODEL = _env("AI_MODEL", "")
AI_API_KEY = _env("AI_API_KEY", "")
AI_CONSENT_EXTERNAL = _env_bool("AI_CONSENT_EXTERNAL", False)
AI_CONFIG_PATH = Path(_env("AI_CONFIG_PATH", str(PROJECT_ROOT / "data" / "ai-config.json")))

POLYSTRATA_URL = _env("POLYSTRATA_URL", "http://localhost:8080/v1")
POLYSTRATA_MODEL = _env("POLYSTRATA_MODEL", "qwen4-35b-a3b-ud-q4_k_xl")
AI_TIMEOUT_SECONDS = _env_float("AI_TIMEOUT_SECONDS", "60")

# --- API server ---
HOST = _env("HOST", "127.0.0.1")
PORT = _env_int("PORT", "8000")

# Extra browser origins allowed by CORS (comma-separated). The local dev
# origins are always allowed; remote deployments normally serve the frontend
# from the same origin as the API and need no extra entries.
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in _env(
        "TRACEBACK_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if origin.strip()
]

# --- Remote deployment security ---
# Empty means "local mode: no authentication". A non-empty token protects every
# /api route. See docs/REMOTE_DEPLOYMENT.md.
AUTH_TOKEN = _env("TRACEBACK_AUTH_TOKEN", "")
REQUIRE_HTTPS = _env_bool("TRACEBACK_REQUIRE_HTTPS", False)
RATE_LIMIT_PER_MINUTE = _env_int("TRACEBACK_RATE_LIMIT_PER_MINUTE", "0")
# When enabled, each distinct auth token gets its own SQLite database file
# under TENANT_DATA_DIR. Requires TRACEBACK_AUTH_TOKEN to be set.
TENANT_ISOLATION = _env_bool("TRACEBACK_TENANT_ISOLATION", False)
TENANT_DATA_DIR = Path(_env("TRACEBACK_TENANT_DATA_DIR", str(PROJECT_ROOT / "data" / "tenants")))

# --- Storage ---
DATABASE_URL = _env("DATABASE_URL", f"sqlite:///{PROJECT_ROOT / 'data' / 'traceback.db'}")

# --- Upload safety ---
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PASTE_CHARS = 500_000  # 500k characters
MAX_SOURCE_CODE_CHARS = 20_000  # 20k characters of optional user source code
