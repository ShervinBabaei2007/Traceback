"""Application configuration.

Reads a handful of environment variables with sensible local-first defaults.
No secrets are required: Traceback talks only to a local inference server.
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


# --- Local inference (PolyStrata + Qwen4, OpenAI-compatible API) ---
POLYSTRATA_URL = _env("POLYSTRATA_URL", "http://localhost:8080/v1")
POLYSTRATA_MODEL = _env("POLYSTRATA_MODEL", "qwen4-35b-a3b-ud-q4_k_xl")
AI_TIMEOUT_SECONDS = _env_float("AI_TIMEOUT_SECONDS", "60")

# --- API server ---
HOST = _env("HOST", "127.0.0.1")
PORT = _env_int("PORT", "8000")

# --- Storage ---
DATABASE_URL = _env("DATABASE_URL", f"sqlite:///{PROJECT_ROOT / 'data' / 'traceback.db'}")

# --- Upload safety ---
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PASTE_CHARS = 500_000  # 500k characters
MAX_SOURCE_CODE_CHARS = 20_000  # 20k characters of optional user source code
