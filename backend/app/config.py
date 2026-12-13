"""Application configuration.

Reads a handful of environment variables with sensible local-first defaults.
No secrets are required: Traceback talks only to a local inference server.
"""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


# --- Local inference (PolyStrata + Qwen4, OpenAI-compatible API) ---
POLYSTRATA_URL = _env("POLYSTRATA_URL", "http://localhost:8080/v1")
POLYSTRATA_MODEL = _env("POLYSTRATA_MODEL", "qwen4-35b-a3b-ud-q4_k_xl")
AI_TIMEOUT_SECONDS = float(_env("AI_TIMEOUT_SECONDS", "60"))

# --- API server ---
HOST = _env("HOST", "127.0.0.1")
PORT = int(_env("PORT", "8000"))

# --- Storage ---
DATABASE_URL = _env("DATABASE_URL", f"sqlite:///{PROJECT_ROOT / 'data' / 'traceback.db'}")

# --- Upload safety ---
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PASTE_CHARS = 500_000  # 500k characters
MAX_SOURCE_CODE_CHARS = 20_000  # 20k characters of optional user source code
