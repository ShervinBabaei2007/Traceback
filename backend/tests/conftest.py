"""Shared pytest fixtures/helpers for backend tests."""

import os
import socket
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

# Use an isolated SQLite DB for all tests (imported before any test module).
# Override unconditionally: a DATABASE_URL leaked from the shell environment
# (e.g. the dev database) would otherwise bind the SQLAlchemy engine to real
# data before any test module can override it, and duplicate-detection
# assertions would then depend on stale rows. Start from a clean file every
# run so results are deterministic.
_TEST_DB = Path(__file__).resolve().parent.parent / "test_traceback.db"
_TEST_DB.unlink(missing_ok=True)
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"

_TEST_AI_CONFIG = Path(__file__).resolve().parent.parent / "test_ai_config.json"
_TEST_AI_CONFIG.unlink(missing_ok=True)
os.environ["AI_CONFIG_PATH"] = str(_TEST_AI_CONFIG)
# Keep tests hermetic: no provider keys or consent from the developer shell.
for _name in (
    "AI_PROVIDER",
    "AI_BASE_URL",
    "AI_MODEL",
    "AI_API_KEY",
    "AI_CONSENT_EXTERNAL",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "ANTHROPIC_API_KEY",
    "DEEPSEEK_API_KEY",
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
    "TRACEBACK_AUTH_TOKEN",
):
    os.environ.pop(_name, None)


@pytest.fixture(scope="session", autouse=True)
def _remove_test_db():
    """Delete the test database after the session so reruns start clean."""
    yield
    _TEST_DB.unlink(missing_ok=True)
    _TEST_AI_CONFIG.unlink(missing_ok=True)


@pytest.fixture(autouse=True)
def _reset_runtime_state():
    """Reset in-memory AI config and rate-limit buckets between tests."""
    from app import ai_config, security

    ai_config.reset_to_env()
    security.reset_rate_limits()
    _TEST_AI_CONFIG.unlink(missing_ok=True)
    yield
    ai_config.reset_to_env()
    security.reset_rate_limits()
    _TEST_AI_CONFIG.unlink(missing_ok=True)


def free_port() -> int:
    """Grab an unused port (bind then release) to simulate a dead server."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def serve(handler_cls: type[BaseHTTPRequestHandler]) -> tuple[HTTPServer, str]:
    """Start a tiny HTTP server in a thread; returns (server, base_url)."""
    srv = HTTPServer(("127.0.0.1", 0), handler_cls)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    host, port = srv.server_address[:2]
    return srv, f"http://{host}:{port}/v1"
