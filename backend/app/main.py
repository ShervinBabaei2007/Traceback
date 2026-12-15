"""Traceback API — FastAPI application.

Endpoints are grouped: ingestion, history/groups, dashboard stats, AI.
AI analysis runs asynchronously via BackgroundTasks; the client polls the
analysis job. Nothing AI-generated is ever executed by the server.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from . import (
    ai,
    ai_config,
    categorizer,
    config,
    fingerprint,
    knowledge,
    parsers,
    providers,
    security,
)
from .database import get_db, init_db, tenant_context
from .models import AnalysisJob, ErrorEvent, LearningEvent

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("traceback")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        init_db()
    except OSError as exc:
        # Almost always a permissions problem or a bad DATABASE_URL path.
        logger.error(
            "Database initialization failed (%s). The database file or its "
            "directory is not writable. Fix the permissions, point DATABASE_URL "
            "at a writable location (see .env.example), then restart. "
            "Full error: %s",
            type(exc).__name__,
            exc,
        )
        raise
    yield


app = FastAPI(
    title="Traceback",
    version="1.3.0",
    description="Local-first error log analysis and debugging assistant.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Authentication, HTTPS enforcement, rate limiting, tenant isolation, and
# security headers. A no-op for local use (no token configured).
app.middleware("http")(security.security_middleware)


# ---------------------------------------------------------------------------
# Liveness probe
# ---------------------------------------------------------------------------


@app.get("/health")
def health():
    """Minimal liveness endpoint for monitors and load balancers.

    Deliberately cheap: no DB or AI checks — use /api/ai/health for that.
    """
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class PasteRequest(BaseModel):
    text: str = Field(min_length=1, max_length=config.MAX_PASTE_CHARS)
    filename: str | None = Field(default=None, max_length=255)
    # Optional source code the user attaches to help the AI. When absent,
    # analyses must not claim what the code does.
    source_code: str | None = Field(default=None, max_length=config.MAX_SOURCE_CODE_CHARS)


class StatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|resolved|ignored)$")


class AnalyzeRequest(BaseModel):
    """Optional body for POST /api/groups/{fp}/analyze."""

    mode: str = Field(default="beginner", pattern="^(beginner|advanced)$")
    source_code: str | None = Field(default=None, max_length=config.MAX_SOURCE_CODE_CHARS)


class AiConfigUpdate(BaseModel):
    """Non-secret settings plus an optional, in-memory-only API key."""

    provider: str = Field(min_length=1, max_length=40)
    base_url: str | None = Field(default=None, max_length=500)
    model: str | None = Field(default=None, max_length=200)
    # Never persisted, never logged. An empty string clears the session key.
    api_key: str | None = Field(default=None, max_length=4096)
    clear_api_key: bool = False
    consent_external: bool | None = None
    timeout_seconds: float | None = Field(default=None, ge=1, le=600)


class AiTestRequest(BaseModel):
    """Optional ad-hoc provider settings for a connection test."""

    provider: str | None = Field(default=None, max_length=40)
    base_url: str | None = Field(default=None, max_length=500)
    model: str | None = Field(default=None, max_length=200)
    api_key: str | None = Field(default=None, max_length=4096)
    consent_external: bool | None = None
    timeout_seconds: float | None = Field(default=None, ge=1, le=600)


class ProgressRequest(BaseModel):
    """One learning interaction recorded from a real user action."""

    kind: str = Field(
        pattern="^(analyzed|hint_revealed|glossary_viewed|example_completed|"
        r"exercise_completed|mode_changed|guided_started|guided_attempt_submitted|"
        r"guided_solution_revealed|guided_skipped)$"
    )
    detail: dict | None = None


# Student attempts in guided mode are stored locally for progress only. They
# are never executed and never sent to an AI provider; the cap keeps rows small.
MAX_GUIDED_ATTEMPT_CHARS = 2000


def event_to_dict(ev: ErrorEvent) -> dict:
    return {
        "id": ev.id,
        "fingerprint": ev.fingerprint,
        "language": ev.language,
        "exception_type": ev.exception_type,
        "message": ev.message,
        "severity": ev.severity,
        "category": ev.category,
        "frames": ev.frames_json,
        "affected_files": ev.affected_files,
        "raw_log": ev.raw_log,
        "source": ev.source,
        "filename": ev.filename,
        "status": ev.status,
        "analysis": ev.analysis,
        "has_source_code": bool(ev.source_code),
        "created_at": ev.created_at.isoformat() if ev.created_at else None,
    }


def ingest_text(
    text: str, source: str, filename: str | None, db: Session, source_code: str | None = None
) -> ErrorEvent:
    """Parse → categorize → fingerprint → store. Deterministic pipeline."""
    text = text.strip("\ufeff")
    if not text.strip():
        raise HTTPException(status_code=422, detail="Log text is empty.")

    parsed = parsers.parse_log(text)
    category = categorizer.categorize(parsed)
    fp = fingerprint.compute_fingerprint(parsed)

    ev = ErrorEvent(
        fingerprint=fp,
        language=parsed.language,
        exception_type=parsed.exception_type,
        message=parsed.message,
        severity=parsed.severity,
        category=category,
        frames_json=parsed.frames_as_dicts(),
        affected_files=parsed.affected_files,
        raw_log=text[: config.MAX_PASTE_CHARS],
        source=source,
        filename=filename,
        source_code=source_code[: config.MAX_SOURCE_CODE_CHARS] if source_code else None,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


# ---------------------------------------------------------------------------
# Ingestion
# ---------------------------------------------------------------------------


@app.post("/api/events", status_code=201)
def create_event(body: PasteRequest, db: Session = Depends(get_db)):
    """Ingest pasted log text (optionally with attached source code)."""
    ev = ingest_text(
        body.text, source="paste", filename=body.filename, db=db, source_code=body.source_code
    )
    return {"event": event_to_dict(ev), "duplicate_of_existing": _is_duplicate(ev, db)}


def _is_duplicate(ev: ErrorEvent, db: Session) -> bool:
    return (
        db.query(ErrorEvent)
        .filter(ErrorEvent.fingerprint == ev.fingerprint, ErrorEvent.id != ev.id)
        .first()
        is not None
    )


@app.post("/api/events/upload", status_code=201)
async def upload_event(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Ingest an uploaded log file. Safe handling: size cap, text decode only."""
    if file.size is not None and file.size > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 5 MB).")
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 5 MB).")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("utf-8", errors="replace")
    name = (file.filename or "upload.log")[:255]
    ev = ingest_text(text, source="upload", filename=name, db=db)
    return {"event": event_to_dict(ev), "duplicate_of_existing": _is_duplicate(ev, db)}


# ---------------------------------------------------------------------------
# History & groups
# ---------------------------------------------------------------------------


@app.get("/api/events")
def list_events(
    q: str | None = Query(default=None, max_length=200),
    category: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    fingerprint_: str | None = Query(default=None, alias="fingerprint"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    query = db.query(ErrorEvent)
    if fingerprint_:
        query = query.filter(ErrorEvent.fingerprint == fingerprint_)
    if category:
        query = query.filter(ErrorEvent.category == category)
    if severity:
        query = query.filter(ErrorEvent.severity == severity)
    if status:
        query = query.filter(ErrorEvent.status == status)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(
            func.lower(func.coalesce(ErrorEvent.message, "")).like(like)
            | func.lower(func.coalesce(ErrorEvent.exception_type, "")).like(like)
            | func.lower(func.coalesce(ErrorEvent.raw_log, "")).like(like)
        )
    total = query.count()
    events = query.order_by(ErrorEvent.created_at.desc()).offset(offset).limit(limit).all()
    return {"total": total, "events": [event_to_dict(e) for e in events]}


@app.get("/api/events/{event_id}")
def get_event(event_id: int, db: Session = Depends(get_db)):
    ev = db.get(ErrorEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found.")
    data = event_to_dict(ev)
    # Full source code is only returned on the detail endpoint to keep
    # list responses small.
    data["source_code"] = ev.source_code
    return data


@app.patch("/api/events/{event_id}/status")
def update_status(event_id: int, body: StatusUpdate, db: Session = Depends(get_db)):
    ev = db.get(ErrorEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found.")
    ev.status = body.status
    db.commit()
    return event_to_dict(ev)


@app.delete("/api/events/{event_id}", status_code=204)
def delete_event(event_id: int, db: Session = Depends(get_db)):
    ev = db.get(ErrorEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found.")
    db.delete(ev)
    db.commit()


@app.get("/api/groups")
def list_groups(
    q: str | None = Query(default=None, max_length=200),
    category: str | None = None,
    db: Session = Depends(get_db),
):
    """Grouped view: one row per fingerprint with count and metadata."""
    query = db.query(
        ErrorEvent.fingerprint,
        func.count(ErrorEvent.id).label("count"),
        func.max(ErrorEvent.created_at).label("last_seen"),
        func.min(ErrorEvent.created_at).label("first_seen"),
    )
    if category:
        query = query.filter(ErrorEvent.category == category)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(
            func.lower(func.coalesce(ErrorEvent.message, "")).like(like)
            | func.lower(func.coalesce(ErrorEvent.exception_type, "")).like(like)
        )
    query = query.group_by(ErrorEvent.fingerprint)

    rows = query.all()
    groups = []
    for row in rows:
        sample = (
            db.query(ErrorEvent)
            .filter(ErrorEvent.fingerprint == row.fingerprint)
            .order_by(ErrorEvent.created_at.desc())
            .first()
        )
        open_count = (
            db.query(ErrorEvent)
            .filter(ErrorEvent.fingerprint == row.fingerprint, ErrorEvent.status == "open")
            .count()
        )
        groups.append(
            {
                "fingerprint": row.fingerprint,
                "count": row.count,
                "first_seen": row.first_seen.isoformat() if row.first_seen else None,
                "last_seen": row.last_seen.isoformat() if row.last_seen else None,
                "open_count": open_count,
                "exception_type": sample.exception_type,
                "message": sample.message,
                "category": sample.category,
                "severity": sample.severity,
                "language": sample.language,
                "analysis": sample.analysis,
            }
        )
    groups.sort(key=lambda g: (-g["count"], g["last_seen"] or ""))
    return {"groups": groups}


@app.get("/api/groups/{fp}")
def get_group(fp: str, db: Session = Depends(get_db)):
    events = (
        db.query(ErrorEvent)
        .filter(ErrorEvent.fingerprint == fp)
        .order_by(ErrorEvent.created_at.desc())
        .all()
    )
    if not events:
        raise HTTPException(status_code=404, detail="Group not found.")
    sample = events[0]
    return {
        "fingerprint": fp,
        "count": len(events),
        "exception_type": sample.exception_type,
        "message": sample.message,
        "category": sample.category,
        "severity": sample.severity,
        "language": sample.language,
        "analysis": sample.analysis,
        "events": [event_to_dict(e) for e in events],
    }


# ---------------------------------------------------------------------------
# AI analysis (async)
# ---------------------------------------------------------------------------


def _run_analysis_job(job_id: int, payload: dict) -> None:
    """Background task: run AI analysis and store the result on the job."""
    from .database import session_for_tenant

    db = session_for_tenant(payload.get("tenant"))
    try:
        job = db.get(AnalysisJob, job_id)
        if not job:
            return
        job.status = "running"
        db.commit()

        result = ai.analyze_with_ai(
            exception_type=payload["exception_type"],
            message=payload["message"],
            category=payload["category"],
            frames=payload["frames"],
            log_excerpt=payload["log_excerpt"],
            mode=payload.get("mode", "beginner"),
            source_code=payload.get("source_code"),
        )
        job.status = "done"
        job.result = result
        db.commit()

        # Cache the analysis on every event in the group.
        events = db.query(ErrorEvent).filter(ErrorEvent.fingerprint == payload["fingerprint"]).all()
        for ev in events:
            ev.analysis = result
        db.commit()
    except Exception:  # pragma: no cover - defensive
        logger.exception("Analysis job %s failed", job_id)
        job = db.get(AnalysisJob, job_id)
        if job:
            job.status = "failed"
            job.error = "Internal error during analysis."
            db.commit()
    finally:
        db.close()


@app.post("/api/groups/{fp}/analyze", status_code=202)
def analyze_group(
    fp: str,
    background: BackgroundTasks,
    body: AnalyzeRequest | None = None,
    db: Session = Depends(get_db),
):
    """Start an AI analysis job for a group.

    Optional body: {"mode": "beginner"|"advanced", "source_code": "..."}.
    Attaching source code lets the AI reason about actual code; without it
    the AI must only use the log.
    """
    events = (
        db.query(ErrorEvent)
        .filter(ErrorEvent.fingerprint == fp)
        .order_by(ErrorEvent.created_at.desc())
        .all()
    )
    if not events:
        raise HTTPException(status_code=404, detail="Group not found.")
    sample = events[0]

    # Source code can come from the request body or be attached to the event.
    source_code = body.source_code if body and body.source_code else sample.source_code
    mode = body.mode if body else "beginner"

    job = AnalysisJob(fingerprint=fp, status="pending")
    db.add(job)
    # Record the interaction for learning progress (real action only).
    db.add(
        LearningEvent(
            kind="analyzed",
            detail={
                "fingerprint": fp,
                "category": sample.category,
                "mode": mode,
                "has_source_code": bool(source_code),
            },
        )
    )
    db.commit()
    db.refresh(job)

    payload = {
        "fingerprint": fp,
        "exception_type": sample.exception_type,
        "message": sample.message,
        "category": sample.category,
        "frames": sample.frames_json,
        "log_excerpt": sample.raw_log,
        "mode": mode,
        "source_code": source_code,
        # Capture the tenant explicitly so the background task writes to the
        # same isolated database as the request that created it.
        "tenant": tenant_context.get(),
    }
    background.add_task(_run_analysis_job, job.id, payload)
    return {"job_id": job.id, "status": "pending", "mode": mode}


@app.get("/api/analysis/jobs/{job_id}")
def get_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(AnalysisJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return {
        "id": job.id,
        "fingerprint": job.fingerprint,
        "status": job.status,
        "result": job.result,
        "error": job.error,
        "updated_at": job.updated_at.isoformat() if job.updated_at else None,
    }


@app.get("/api/ai/health")
def ai_health():
    """Backward-compatible connection/status endpoint for the active provider."""
    return ai.check_ai_server()


@app.get("/api/ai/providers")
def ai_providers():
    """Catalogue of supported providers. Contains no credentials."""
    return {"providers": providers.catalog(), "offline_available": True}


@app.get("/api/ai/config")
def get_ai_config():
    """Current provider settings, without the API key."""
    return ai_config.public_config()


@app.put("/api/ai/config")
def set_ai_config(body: AiConfigUpdate):
    """Update provider settings.

    The API key, when supplied, is kept in memory for this backend process
    only. It is never stored in the database or the AI config file.
    """
    if providers.spec_for(body.provider) is None:
        raise HTTPException(status_code=422, detail=f"Unknown AI provider '{body.provider}'.")
    try:
        ai_config.update_config(
            body.provider,
            base_url=body.base_url,
            model=body.model,
            api_key=body.api_key,
            clear_api_key=body.clear_api_key,
            consent_external=body.consent_external,
            timeout_seconds=body.timeout_seconds,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ai_config.public_config()


def _config_from_test_request(body: AiTestRequest) -> providers.ProviderConfig:
    current = ai_config.get_config()
    provider = body.provider or current.provider
    spec = providers.spec_for(provider)
    if spec is None:
        raise HTTPException(status_code=422, detail=f"Unknown AI provider '{provider}'.")
    same_provider = provider == current.provider
    return providers.make_config(
        provider,
        base_url=(
            body.base_url
            if body.base_url is not None
            else (current.base_url if same_provider else spec.default_base_url)
        ),
        model=(
            body.model
            if body.model is not None
            else (current.model if same_provider else spec.default_model)
        ),
        api_key=(
            body.api_key
            if body.api_key is not None
            else (current.api_key if same_provider else None)
        ),
        consent_external=(
            body.consent_external
            if body.consent_external is not None
            else (current.consent_external if same_provider else False)
        ),
        timeout_seconds=(
            body.timeout_seconds
            if body.timeout_seconds is not None
            else (current.timeout_seconds if same_provider else config.AI_TIMEOUT_SECONDS)
        ),
    )


@app.post("/api/ai/test")
def test_ai_provider(body: AiTestRequest | None = None):
    """Test connectivity, credentials, and model availability on demand."""
    cfg = _config_from_test_request(body or AiTestRequest())
    return providers.test_connection(cfg)


@app.post("/api/ai/models")
def discover_ai_models(body: AiTestRequest | None = None):
    """Discover models offered by the configured or supplied provider."""
    cfg = _config_from_test_request(body or AiTestRequest())
    return providers.discover_models(cfg)


# ---------------------------------------------------------------------------
# Learning: glossary, category lessons, example errors, progress
# ---------------------------------------------------------------------------


@app.get("/api/learn/glossary")
def learn_glossary():
    """Plain-language definitions of debugging vocabulary."""
    return {"terms": knowledge.glossary_list()}


@app.get("/api/learn/categories")
def learn_categories():
    """Per-category teaching material (what/why/concept/prevention/hints)."""
    return {"categories": knowledge.category_lessons()}


@app.get("/api/learn/examples")
def learn_examples():
    """Built-in example errors for practice (summaries)."""
    return {"examples": knowledge.example_summaries()}


@app.get("/api/learn/examples/{example_id}")
def learn_example_detail(example_id: str):
    """One built-in example error with full explanation and fix."""
    example = knowledge.EXAMPLES_BY_ID.get(example_id)
    if not example:
        raise HTTPException(status_code=404, detail="Example not found.")
    return example


@app.post("/api/learn/progress", status_code=201)
def record_progress(body: ProgressRequest, db: Session = Depends(get_db)):
    """Record one real learning interaction (hint revealed, term viewed, ...)."""
    detail = body.detail
    if detail and isinstance(detail.get("attempt"), str):
        # Guided-mode attempts: store a bounded copy for progress only.
        detail = {**detail, "attempt": detail["attempt"][:MAX_GUIDED_ATTEMPT_CHARS]}
    row = LearningEvent(kind=body.kind, detail=detail)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "kind": row.kind,
        "detail": row.detail,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


@app.get("/api/learn/progress")
def learning_progress(db: Session = Depends(get_db)):
    """Aggregated progress built only from recorded interactions."""
    rows = db.query(LearningEvent).order_by(LearningEvent.created_at).all()

    counts: dict[str, int] = {}
    categories_seen: dict[str, int] = {}
    glossary_terms: set[str] = set()
    examples_completed: set[str] = set()
    exercises_completed: set[str] = set()
    modes_used: set[str] = set()

    for row in rows:
        counts[row.kind] = counts.get(row.kind, 0) + 1
        detail = row.detail or {}
        if row.kind == "analyzed" and detail.get("category"):
            categories_seen[detail["category"]] = categories_seen.get(detail["category"], 0) + 1
        if row.kind == "mode_changed" and detail.get("mode"):
            modes_used.add(detail["mode"])
        if row.kind == "glossary_viewed" and detail.get("term"):
            glossary_terms.add(detail["term"])
        if row.kind == "example_completed" and detail.get("example_id"):
            examples_completed.add(detail["example_id"])
        if row.kind == "exercise_completed" and detail.get("example_id"):
            exercises_completed.add(detail["example_id"])

    total_examples = len(knowledge.EXAMPLE_ERRORS)
    guided_summary = {
        kind: counts.get(kind, 0)
        for kind in (
            "guided_started",
            "guided_attempt_submitted",
            "guided_solution_revealed",
            "guided_skipped",
        )
    }
    return {
        "total_interactions": len(rows),
        "counts_by_kind": counts,
        "categories_seen": categories_seen,
        "glossary_terms_viewed": sorted(glossary_terms),
        "glossary_size": len(knowledge.GLOSSARY),
        "examples_completed": sorted(examples_completed),
        "examples_total": total_examples,
        "exercises_completed": sorted(exercises_completed),
        "modes_used": sorted(modes_used),
        "guided": guided_summary,
        "first_activity": rows[0].created_at.isoformat() if rows else None,
        "last_activity": rows[-1].created_at.isoformat() if rows else None,
    }


# ---------------------------------------------------------------------------
# Dashboard stats
# ---------------------------------------------------------------------------


@app.get("/api/stats")
def stats(db: Session = Depends(get_db)):
    total = db.query(ErrorEvent).count()
    open_count = db.query(ErrorEvent).filter(ErrorEvent.status == "open").count()
    resolved = db.query(ErrorEvent).filter(ErrorEvent.status == "resolved").count()
    ignored = db.query(ErrorEvent).filter(ErrorEvent.status == "ignored").count()
    groups = db.query(ErrorEvent.fingerprint).distinct().count()

    by_category = {
        cat: cnt
        for cat, cnt in db.query(ErrorEvent.category, func.count(ErrorEvent.id))
        .group_by(ErrorEvent.category)
        .all()
    }
    by_severity = {
        sev: cnt
        for sev, cnt in db.query(ErrorEvent.severity, func.count(ErrorEvent.id))
        .group_by(ErrorEvent.severity)
        .all()
    }
    by_language = {
        lang: cnt
        for lang, cnt in db.query(ErrorEvent.language, func.count(ErrorEvent.id))
        .group_by(ErrorEvent.language)
        .all()
    }

    # Events per day for the last 14 days.
    since = datetime.now(UTC) - timedelta(days=13)
    since = since.replace(hour=0, minute=0, second=0, microsecond=0)
    recent_rows = db.query(ErrorEvent.created_at).filter(ErrorEvent.created_at >= since).all()
    per_day: dict[str, int] = {}
    for i in range(14):
        day = (since + timedelta(days=i)).date().isoformat()
        per_day[day] = 0
    for (created_at,) in recent_rows:
        if created_at and created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=UTC)
        if created_at:
            key = created_at.date().isoformat()
            if key in per_day:
                per_day[key] += 1

    top_groups = (
        db.query(ErrorEvent.fingerprint, func.count(ErrorEvent.id).label("count"))
        .group_by(ErrorEvent.fingerprint)
        .order_by(func.count(ErrorEvent.id).desc())
        .limit(5)
        .all()
    )
    top_group_details = []
    for fp, count in top_groups:
        sample = (
            db.query(ErrorEvent)
            .filter(ErrorEvent.fingerprint == fp)
            .order_by(ErrorEvent.created_at.desc())
            .first()
        )
        top_group_details.append(
            {
                "fingerprint": fp,
                "count": count,
                "exception_type": sample.exception_type,
                "message": (sample.message or "")[:120],
                "category": sample.category,
                "severity": sample.severity,
            }
        )

    return {
        "total_events": total,
        "open": open_count,
        "resolved": resolved,
        "ignored": ignored,
        "unique_groups": groups,
        "by_category": by_category,
        "by_severity": by_severity,
        "by_language": by_language,
        "events_per_day": per_day,
        "top_groups": top_group_details,
    }
