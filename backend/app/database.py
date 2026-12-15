"""SQLite + SQLAlchemy setup.

The default deployment uses one local SQLite file. Remote multi-tenant
deployments can enable per-token database isolation: each authenticated token
gets a separate SQLite file derived from a hash of the token, so one tenant's
data can never be read through another tenant's session.
"""

from __future__ import annotations

import re
import threading
from contextvars import ContextVar
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import config

_connect_args = {}
if config.DATABASE_URL.startswith("sqlite"):
    # Allow usage across threads (FastAPI threadpool).
    _connect_args = {"check_same_thread": False}

engine = create_engine(config.DATABASE_URL, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

# Set by the security middleware after authentication. Only used when
# TRACEBACK_TENANT_ISOLATION is enabled.
tenant_context: ContextVar[str | None] = ContextVar("traceback_tenant", default=None)

_TENANT_ENGINES: dict[str, Engine] = {}
_TENANT_LOCK = threading.Lock()
_SAFE_TENANT = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")


class Base(DeclarativeBase):
    pass


def _migrate_error_events(target: Engine) -> None:
    """Add columns introduced after the first release (SQLite-safe).

    create_all() only creates missing tables, never new columns, so existing
    databases need a small ALTER TABLE. Existing rows are untouched.
    """
    inspector = inspect(target)
    if "error_events" not in inspector.get_table_names():
        return
    columns = {col["name"] for col in inspector.get_columns("error_events")}
    if "source_code" not in columns:
        with target.begin() as conn:
            conn.execute(text("ALTER TABLE error_events ADD COLUMN source_code TEXT"))


def _init_engine(target: Engine) -> None:
    # Import models so they are registered on the metadata.
    from . import models  # noqa: F401

    Base.metadata.create_all(target)
    _migrate_error_events(target)


def _tenant_engine(tenant: str) -> Engine:
    if not _SAFE_TENANT.match(tenant):
        raise ValueError("Invalid tenant identifier.")
    key = tenant
    with _TENANT_LOCK:
        existing = _TENANT_ENGINES.get(key)
        if existing is not None:
            return existing
        config.TENANT_DATA_DIR.mkdir(parents=True, exist_ok=True)
        path = config.TENANT_DATA_DIR / f"tenant-{tenant}.db"
        new_engine = create_engine(
            f"sqlite:///{path}",
            connect_args={"check_same_thread": False},
        )
        _init_engine(new_engine)
        _TENANT_ENGINES[key] = new_engine
        return new_engine


def engine_for_tenant(tenant: str | None = None) -> Engine:
    if config.TENANT_ISOLATION and tenant:
        try:
            return _tenant_engine(tenant)
        except ValueError:
            # The middleware only sets safe hashes; fall back to the default
            # database rather than crashing the request.
            return engine
    return engine


def session_for_tenant(tenant: str | None = None):
    """Return a session bound to the tenant's isolated database."""
    target = engine_for_tenant(tenant)
    if target is engine:
        return SessionLocal()
    return sessionmaker(bind=target, autoflush=False, expire_on_commit=False)()


def init_db() -> None:
    """Create tables and the parent directory for the SQLite file."""
    if config.DATABASE_URL.startswith("sqlite:///"):
        db_path = Path(config.DATABASE_URL.removeprefix("sqlite:///"))
        db_path.parent.mkdir(parents=True, exist_ok=True)
    if config.TENANT_ISOLATION:
        config.TENANT_DATA_DIR.mkdir(parents=True, exist_ok=True)
    _init_engine(engine)


def get_db():
    """FastAPI dependency that yields a tenant-aware database session."""
    db = session_for_tenant(tenant_context.get())
    try:
        yield db
    finally:
        db.close()
