"""Backend tests: parsers, fingerprinting, categorization, and the API."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import os

# Use an isolated in-memory-ish SQLite DB for tests.
os.environ["DATABASE_URL"] = "sqlite:///./test_traceback.db"

from app.main import app  # noqa: E402

PYTHON_LOG = """Traceback (most recent call last):
  File "/srv/app/api/routes.py", line 42, in get_user
    user = db.query(User).get(user_id)
  File "/srv/app/db.py", line 17, in query
    return self._execute(stmt)
sqlalchemy.exc.OperationalError: (sqlite3.OperationalError) no such table: users
"""

JS_LOG = """TypeError: Cannot read properties of undefined (reading 'map')
    at buildChart (/home/dev/app/src/charts/render.ts:88:23)
    at renderDashboard (/home/dev/app/src/charts/index.ts:12:5)
    at processTicksAndRejections (node:internal/process/task_queues:95:5)
Node.js v20.11.0
"""

NODE_LOG = """node:internal/modules/run_main:123
    throw err;
    ^

ReferenceError: config is not defined
    at loadConfig (/app/config.js:9:11)
    at Object.<anonymous> (/app/server.js:4:1)
"""


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    Path("test_traceback.db").unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# Unit: parsers
# ---------------------------------------------------------------------------


def test_parse_python_trace():
    from app.parsers import parse_python

    parsed = parse_python(PYTHON_LOG)
    assert parsed is not None
    assert parsed.language == "python"
    assert len(parsed.frames) == 2
    assert parsed.frames[0].file == "/srv/app/api/routes.py"
    assert parsed.frames[0].line == 42
    assert parsed.frames[0].function == "get_user"
    assert parsed.exception_type == "OperationalError"
    assert "/srv/app/api/routes.py" in parsed.affected_files


def test_parse_javascript_trace():
    from app.parsers import parse_javascript

    parsed = parse_javascript(JS_LOG)
    assert parsed is not None
    assert parsed.language == "javascript"
    assert parsed.exception_type == "TypeError"
    assert parsed.frames[0].function == "buildChart"
    assert parsed.frames[0].line == 88
    assert parsed.frames[0].column == 23


def test_parse_node_internal_trace():
    from app.parsers import parse_log

    parsed = parse_log(NODE_LOG)
    assert parsed.language == "javascript"
    assert parsed.exception_type == "ReferenceError"


def test_fallback_for_unstructured_log():
    from app.parsers import parse_log

    parsed = parse_log("something went wrong at 3am")
    assert parsed.language == "unknown"
    assert len(parsed.frames) == 1


# ---------------------------------------------------------------------------
# Unit: fingerprinting & categorization
# ---------------------------------------------------------------------------


def test_same_error_different_lines_same_fingerprint():
    from app.fingerprint import compute_fingerprint
    from app.parsers import parse_log

    log_a = PYTHON_LOG
    log_b = PYTHON_LOG.replace("line 42", "line 99").replace(
        "routes.py\", line 42", "routes.py\", line 99"
    )
    # Change line numbers inside the frames text.
    log_b = log_b.replace("line 42,", "line 123,").replace("(user_id)", "(uid)")
    fp_a = compute_fingerprint(parse_log(log_a))
    fp_b = compute_fingerprint(parse_log(log_b))
    assert fp_a == fp_b


def test_different_errors_different_fingerprint():
    from app.fingerprint import compute_fingerprint
    from app.parsers import parse_log

    fp_a = compute_fingerprint(parse_log(PYTHON_LOG))
    fp_b = compute_fingerprint(parse_log(JS_LOG))
    assert fp_a != fp_b


def test_message_normalization_strips_volatile_parts():
    from app.fingerprint import normalize_message

    n = normalize_message("Failed to connect to 0xdeadbeef at /srv/app/x.py:12")
    assert "<hex>" in n
    assert "/srv/app/x.py" not in n
    assert "x.py" in n


def test_categorize_database_error():
    from app.categorizer import categorize
    from app.parsers import parse_log

    assert categorize(parse_log(PYTHON_LOG)) == "database"


def test_categorize_type_error():
    from app.categorizer import categorize
    from app.parsers import parse_log

    assert categorize(parse_log(JS_LOG)) == "type"


def test_categorize_module_not_found_is_dependency_not_network():
    """Regression: 'No module named requests' used to match the word 'request'."""
    from app.categorizer import categorize
    from app.parsers import parse_log

    log = (
        'Traceback (most recent call last):\n'
        '  File "app/main.py", line 3, in <module>\n'
        "    import requests\n"
        "ModuleNotFoundError: No module named 'requests'\n"
    )
    assert categorize(parse_log(log)) == "dependency"


def test_categorize_syntax_error_is_syntax_not_validation():
    from app.categorizer import categorize
    from app.parsers import parse_log

    log = (
        'Traceback (most recent call last):\n'
        '  File "app/x.py", line 1, in <module>\n'
        '    eval("(")\n'
        "SyntaxError: invalid syntax\n"
    )
    assert categorize(parse_log(log)) == "syntax"


def test_categorize_value_error_is_validation_not_database():
    """Regression: the word 'query' in a message used to force 'database'."""
    from app.categorizer import categorize
    from app.parsers import parse_log

    log = (
        'Traceback (most recent call last):\n'
        '  File "app/x.py", line 9, in f\n'
        '    raise ValueError("invalid query parameter")\n'
        'ValueError: invalid query parameter\n'
    )
    assert categorize(parse_log(log)) == "validation"


def test_categorize_real_network_error_still_network():
    from app.categorizer import categorize
    from app.parsers import parse_log

    log = (
        "Traceback (most recent call last):\n"
        '  File "app/x.py", line 9, in f\n'
        '    requests.get("http://example.com")\n'
        "requests.exceptions.ConnectionError: HTTPConnectionPool: Max retries exceeded\n"
    )
    assert categorize(parse_log(log)) == "network"


def test_js_eval_frame_not_concatenated():
    """Regression: nested eval frames used to leak text into the function name."""
    from app.parsers import parse_javascript

    log = (
        "TypeError: Cannot read properties of undefined (reading 'map')\n"
        "    at buildChart (/home/dev/app/src/charts/render.ts:88:23)\n"
        "    at eval (eval at <anonymous> (/home/dev/app/src/index.js:2:2), <anonymous>:1:1)\n"
    )
    parsed = parse_javascript(log)
    assert parsed is not None
    assert parsed.frames[0].function == "buildChart"
    eval_frame = parsed.frames[1]
    assert eval_frame.function == "eval"
    assert "(" not in eval_frame.file
    assert eval_frame.file == "<anonymous>"
    assert eval_frame.line == 1


def test_js_file_only_and_windows_frames():
    from app.parsers import parse_javascript

    log = (
        "TypeError: boom\n"
        "    at /home/dev/app/src/index.js:12:5\n"
        "    at Object.<anonymous> (C:\\Users\\dev\\app\\server.js:4:1)\n"
    )
    parsed = parse_javascript(log)
    assert parsed is not None
    assert parsed.frames[0].file == "/home/dev/app/src/index.js"
    assert parsed.frames[0].function is None
    assert parsed.frames[1].file == "C:\\Users\\dev\\app\\server.js"
    assert parsed.frames[1].function == "Object.<anonymous>"


# ---------------------------------------------------------------------------
# API integration
# ---------------------------------------------------------------------------


def test_create_event_from_paste(client):
    resp = client.post("/api/events", json={"text": PYTHON_LOG})
    assert resp.status_code == 201
    body = resp.json()
    ev = body["event"]
    assert ev["language"] == "python"
    assert ev["category"] == "database"
    assert ev["exception_type"] == "OperationalError"
    assert len(ev["frames"]) == 2
    assert ev["status"] == "open"
    assert body["duplicate_of_existing"] is False

    # Second identical upload should be flagged as a duplicate.
    resp2 = client.post("/api/events", json={"text": PYTHON_LOG})
    assert resp2.json()["duplicate_of_existing"] is True


def test_upload_event(client):
    resp = client.post(
        "/api/events/upload",
        files={"file": ("server.log", NODE_LOG.encode(), "text/plain")},
    )
    assert resp.status_code == 201
    assert resp.json()["event"]["exception_type"] == "ReferenceError"


def test_reject_empty_and_oversized(client):
    assert client.post("/api/events", json={"text": "   "}).status_code == 422
    big = "x" * (500_001)
    assert client.post("/api/events", json={"text": big}).status_code == 422


def test_list_and_search(client):
    resp = client.get("/api/events", params={"q": "OperationalError"})
    assert resp.status_code == 200
    assert resp.json()["total"] >= 1

    resp = client.get("/api/events", params={"category": "type"})
    assert all(e["category"] == "type" for e in resp.json()["events"])


def test_groups_aggregate_duplicates(client):
    resp = client.get("/api/groups")
    groups = resp.json()["groups"]
    py_group = next(g for g in groups if g["exception_type"] == "OperationalError")
    assert py_group["count"] >= 2


def test_status_update_and_filter(client):
    events = client.get("/api/events").json()["events"]
    ev_id = events[0]["id"]
    resp = client.patch(f"/api/events/{ev_id}/status", json={"status": "resolved"})
    assert resp.status_code == 200
    assert resp.json()["status"] == "resolved"

    resp = client.get("/api/events", params={"status": "resolved"})
    assert any(e["id"] == ev_id for e in resp.json()["events"])

    # Invalid status is rejected.
    assert client.patch(f"/api/events/{ev_id}/status", json={"status": "nope"}).status_code == 422


def test_stats_endpoint(client):
    resp = client.get("/api/stats")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_events"] >= 3
    assert data["unique_groups"] >= 1
    assert "events_per_day" in data
    assert len(data["events_per_day"]) == 14


def test_ai_health_endpoint(client):
    resp = client.get("/api/ai/health")
    assert resp.status_code == 200
    data = resp.json()
    assert "available" in data


def test_analysis_job_falls_back_without_server(monkeypatch, client):
    """With no AI server, analysis must still complete using the baseline."""
    import app.ai as ai_module

    monkeypatch.setattr(ai_module, "POLYSTRATA_URL", "http://127.0.0.1:1/v1")
    monkeypatch.setattr(ai_module, "AI_TIMEOUT_SECONDS", 1)

    group = next(
        g for g in client.get("/api/groups").json()["groups"]
        if g["exception_type"] == "OperationalError"
    )
    resp = client.post(f"/api/groups/{group['fingerprint']}/analyze")
    assert resp.status_code == 202
    job_id = resp.json()["job_id"]

    import time

    for _ in range(50):
        job = client.get(f"/api/analysis/jobs/{job_id}").json()
        if job["status"] in ("done", "failed"):
            break
        time.sleep(0.1)
    assert job["status"] == "done"
    assert job["result"]["source"] == "baseline"
    assert job["result"]["summary"]


def test_404s(client):
    assert client.get("/api/events/999999").status_code == 404
    assert client.get("/api/groups/nonexistent").status_code == 404
