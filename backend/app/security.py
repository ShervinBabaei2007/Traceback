"""Security middleware for remote Traceback deployments.

Local use keeps the historical zero-config behaviour: bind to 127.0.0.1 and no
token is needed. When Traceback is exposed beyond the local machine, these
middleware checks provide:

- Bearer-token authentication for every /api route (``/health`` stays public).
- Optional HTTPS enforcement (honours ``X-Forwarded-Proto`` behind a proxy).
- A configurable per-client/per-token rate limit.
- Per-token database isolation, activated only when explicitly enabled.
- Conservative security response headers.

None of this replaces correct deployment hygiene: a public instance must set
``TRACEBACK_AUTH_TOKEN`` and serve HTTPS. See docs/REMOTE_DEPLOYMENT.md.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import threading
import time
from collections import deque
from urllib.parse import urlparse

from starlette.requests import Request
from starlette.responses import JSONResponse

from . import config
from .database import tenant_context

logger = logging.getLogger("traceback.security")

_PUBLIC_PATHS = {"/health"}
_RATE_LOCK = threading.Lock()
_RATE_HITS: dict[str, deque[float]] = {}


def _bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    # A custom header avoids accidental logging by proxies that strip
    # Authorization. It is never accepted from a query string.
    token = request.headers.get("x-traceback-token")
    return token.strip() if token else None


def _tenant_id(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()[:32]


def _rate_key(request: Request, token: str | None) -> str:
    if token:
        return "token:" + _tenant_id(token)
    client = request.client.host if request.client else "unknown"
    return "ip:" + client


def _rate_limited(key: str, limit: int) -> tuple[bool, int]:
    """Fixed-window limiter. Returns (limited, retry_after_seconds)."""
    now = time.monotonic()
    window_start = now - 60.0
    with _RATE_LOCK:
        hits = _RATE_HITS.setdefault(key, deque())
        while hits and hits[0] < window_start:
            hits.popleft()
        if len(hits) >= limit:
            retry_after = max(1, int(60 - (now - hits[0])) + 1)
            return True, retry_after
        hits.append(now)
    return False, 0


def _is_https(request: Request) -> bool:
    if request.url.scheme == "https":
        return True
    forwarded = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return forwarded == "https"


def _is_loopback(request: Request) -> bool:
    host = urlparse(str(request.base_url)).hostname or ""
    return host in {"127.0.0.1", "localhost", "::1", "testserver", "testclient"}


def reset_rate_limits() -> None:
    """Test hook: clear the in-memory rate-limit buckets."""
    with _RATE_LOCK:
        _RATE_HITS.clear()


async def security_middleware(request: Request, call_next):
    path = request.url.path

    if path in _PUBLIC_PATHS or request.method == "OPTIONS":
        response = await call_next(request)
        return _add_security_headers(response)

    if config.REQUIRE_HTTPS and not _is_https(request) and not _is_loopback(request):
        return JSONResponse(
            status_code=400,
            content={
                "detail": (
                    "Traceback requires HTTPS on this deployment. Use an HTTPS "
                    "URL, or terminate TLS at a reverse proxy and forward "
                    "X-Forwarded-Proto: https."
                )
            },
        )

    token: str | None = None
    tenant_token = config.AUTH_TOKEN
    if tenant_token:
        presented = _bearer_token(request)
        if not presented or not hmac.compare_digest(presented, tenant_token):
            return JSONResponse(
                status_code=401,
                content={
                    "detail": (
                        "Authentication required. Send 'Authorization: Bearer "
                        "<TRACEBACK_AUTH_TOKEN>' with every API request."
                    )
                },
                headers={"WWW-Authenticate": "Bearer"},
            )
        token = presented

    if config.RATE_LIMIT_PER_MINUTE > 0:
        limited, retry_after = _rate_limited(
            _rate_key(request, token), config.RATE_LIMIT_PER_MINUTE
        )
        if limited:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": (
                        "Rate limit exceeded. Try again shortly, or raise "
                        "TRACEBACK_RATE_LIMIT_PER_MINUTE on your deployment."
                    )
                },
                headers={"Retry-After": str(retry_after)},
            )

    tenant: str | None = None
    if config.TENANT_ISOLATION and token:
        tenant = _tenant_id(token)
    context_token = tenant_context.set(tenant)
    try:
        response = await call_next(request)
    finally:
        tenant_context.reset(context_token)
    return _add_security_headers(response)


def _add_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")
    return response
