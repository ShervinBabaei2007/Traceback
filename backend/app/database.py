"""SQLite + SQLAlchemy setup."""

from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

_connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    # Allow usage across threads (FastAPI threadpool).
    _connect_args = {"check_same_thread": False}

engine = create_engine(DATABASE_URL, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def _migrate_error_events() -> None:
    """Add columns introduced after the first release (SQLite-safe).

    create_all() only creates missing tables, never new columns, so existing
    databases need a small ALTER TABLE. Existing rows are untouched.
    """
    inspector = inspect(engine)
    if "error_events" not in inspector.get_table_names():
        return
    columns = {col["name"] for col in inspector.get_columns("error_events")}
    if "source_code" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE error_events ADD COLUMN source_code TEXT"))


def init_db() -> None:
    """Create tables and the parent directory for the SQLite file."""
    if DATABASE_URL.startswith("sqlite:///"):
        db_path = Path(DATABASE_URL.removeprefix("sqlite:///"))
        db_path.parent.mkdir(parents=True, exist_ok=True)
    # Import models so they are registered on the metadata.
    from . import models  # noqa: F401

    Base.metadata.create_all(engine)
    _migrate_error_events()


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
