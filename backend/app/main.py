"""Traceback API — FastAPI application.

Endpoints are grouped: ingestion, history/groups, dashboard stats, AI.
AI analysis runs asynchronously via BackgroundTasks; the client polls the
analysis job. Nothing AI-generated is ever executed by the server.
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from . import ai, categorizer, config, fingerprint, parsers
from .database import get_db, init_db
from .models import AnalysisJob, ErrorEvent

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("traceback")

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Traceback", version="1.0.0",
              description="Local-first error log analysis and debugging assistant.",
              lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                   "http://localhost:4173", "http://127.0.0.1:4173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class PasteRequest(BaseModel):
    text: str = Field(min_length=1, max_length=config.MAX_PASTE_CHARS)
    filename: str | None = Field(default=None, max_length=255)


class StatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|resolved|ignored)$")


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
        "created_at": ev.created_at.isoformat() if ev.created_at else None,
    }


def ingest_text(text: str, source: str, filename: str | None, db: Session) -> ErrorEvent:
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
    """Ingest pasted log text."""
    ev = ingest_text(body.text, source="paste", filename=body.filename, db=db)
    return {"event": event_to_dict(ev), "duplicate_of_existing": _is_duplicate(ev, db)}


def _is_duplicate(ev: ErrorEvent, db: Session) -> bool:
    return db.query(ErrorEvent).filter(
        ErrorEvent.fingerprint == ev.fingerprint, ErrorEvent.id != ev.id
    ).first() is not None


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
    return event_to_dict(ev)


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
        groups.append({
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
        })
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
    from .database import SessionLocal

    db = SessionLocal()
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
        )
        job.status = "done"
        job.result = result
        db.commit()

        # Cache the analysis on every event in the group.
        events = (
            db.query(ErrorEvent)
            .filter(ErrorEvent.fingerprint == payload["fingerprint"])
            .all()
        )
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
def analyze_group(fp: str, background: BackgroundTasks, db: Session = Depends(get_db)):
    events = (
        db.query(ErrorEvent)
        .filter(ErrorEvent.fingerprint == fp)
        .order_by(ErrorEvent.created_at.desc())
        .all()
    )
    if not events:
        raise HTTPException(status_code=404, detail="Group not found.")
    sample = events[0]

    job = AnalysisJob(fingerprint=fp, status="pending")
    db.add(job)
    db.commit()
    db.refresh(job)

    payload = {
        "fingerprint": fp,
        "exception_type": sample.exception_type,
        "message": sample.message,
        "category": sample.category,
        "frames": sample.frames_json,
        "log_excerpt": sample.raw_log,
    }
    background.add_task(_run_analysis_job, job.id, payload)
    return {"job_id": job.id, "status": "pending"}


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
    return ai.check_ai_server()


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
        .group_by(ErrorEvent.category).all()
    }
    by_severity = {
        sev: cnt
        for sev, cnt in db.query(ErrorEvent.severity, func.count(ErrorEvent.id))
        .group_by(ErrorEvent.severity).all()
    }
    by_language = {
        lang: cnt
        for lang, cnt in db.query(ErrorEvent.language, func.count(ErrorEvent.id))
        .group_by(ErrorEvent.language).all()
    }

    # Events per day for the last 14 days.
    since = datetime.now(timezone.utc) - timedelta(days=13)
    since = since.replace(hour=0, minute=0, second=0, microsecond=0)
    recent_rows = (
        db.query(ErrorEvent.created_at)
        .filter(ErrorEvent.created_at >= since)
        .all()
    )
    per_day: dict[str, int] = {}
    for i in range(14):
        day = (since + timedelta(days=i)).date().isoformat()
        per_day[day] = 0
    for (created_at,) in recent_rows:
        if created_at and created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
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
        top_group_details.append({
            "fingerprint": fp,
            "count": count,
            "exception_type": sample.exception_type,
            "message": (sample.message or "")[:120],
            "category": sample.category,
            "severity": sample.severity,
        })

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
