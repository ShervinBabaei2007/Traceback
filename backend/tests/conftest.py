"""Shared pytest fixtures/helpers for backend tests."""

import os
import socket
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

# Use an isolated SQLite DB for all tests (imported before any test module).
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_traceback.db")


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
