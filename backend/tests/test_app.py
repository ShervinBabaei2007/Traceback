"""Backend tests: parsers, fingerprinting, categorization, and the API."""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# Database isolation lives in tests/conftest.py: it pins DATABASE_URL to an
# absolute test database before app modules are imported and removes the file
# after the session.

from app.main import app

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
        'routes.py", line 42', 'routes.py", line 99'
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
        "Traceback (most recent call last):\n"
        '  File "app/main.py", line 3, in <module>\n'
        "    import requests\n"
        "ModuleNotFoundError: No module named 'requests'\n"
    )
    assert categorize(parse_log(log)) == "dependency"


def test_categorize_syntax_error_is_syntax_not_validation():
    from app.categorizer import categorize
    from app.parsers import parse_log

    log = (
        "Traceback (most recent call last):\n"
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
        "Traceback (most recent call last):\n"
        '  File "app/x.py", line 9, in f\n'
        '    raise ValueError("invalid query parameter")\n'
        "ValueError: invalid query parameter\n"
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


def test_js_bare_error_and_exception_lines_are_recognized():
    """Regression: bare ``Error`` / ``Exception`` summary lines must match.

    The old regex required at least one character before the ``Error`` /
    ``Exception`` suffix, so the very common bare ``Error: ...`` line (the
    first character was consumed by ``[A-Z]``) was never recognized.
    """
    from app.parsers import parse_javascript

    bare = parse_javascript(
        "Error: something went wrong\n    at handler (/app/src/handler.js:10:15)\n"
    )
    assert bare is not None
    assert bare.exception_type == "Error"
    assert bare.message == "something went wrong"

    no_message = parse_javascript("Error\n    at /app/src/index.js:2:9\n")
    assert no_message is not None
    assert no_message.exception_type == "Error"
    assert no_message.message is None

    prefixed = parse_javascript("RangeError: out of range\n    at tick (/app/timer.js:3:9)\n")
    assert prefixed is not None
    assert prefixed.exception_type == "RangeError"

    # Lines that only look like an error type must not match.
    assert parse_javascript("Errors: plural\n    at x (/a.js:1:2)\n").exception_type is None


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


def test_health_liveness_endpoint(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_analysis_job_falls_back_without_server(monkeypatch, client):
    """With no AI server, analysis must still complete using the baseline."""
    import app.ai as ai_module

    monkeypatch.setattr(ai_module, "POLYSTRATA_URL", "http://127.0.0.1:1/v1")
    monkeypatch.setattr(ai_module, "AI_TIMEOUT_SECONDS", 1)

    group = next(
        g
        for g in client.get("/api/groups").json()["groups"]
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
    assert client.get("/api/learn/examples/nope").status_code == 404


# ---------------------------------------------------------------------------
# Educational knowledge base (unit)
# ---------------------------------------------------------------------------


def test_knowledge_examples_are_well_formed():
    from app import knowledge

    assert len(knowledge.EXAMPLE_ERRORS) >= 6
    languages = {ex["language"] for ex in knowledge.EXAMPLE_ERRORS}
    assert languages == {"python", "javascript"}
    required = {
        "id",
        "language",
        "title",
        "category",
        "log",
        "what_happened",
        "where",
        "why",
        "fix_steps",
        "before_code",
        "after_code",
        "concept",
        "prevention",
        "hints",
    }
    for ex in knowledge.EXAMPLE_ERRORS:
        assert required <= set(ex), f"example {ex.get('id')} missing fields"
        assert ex["category"] in knowledge.CATEGORY_LESSONS
        assert len(ex["hints"]) == 3  # progressive hints
        # Every example's log must actually parse with the real parsers.
        from app.parsers import parse_log

        parsed = parse_log(ex["log"])
        assert parsed.language == ex["language"], ex["id"]


def test_build_lesson_context_answers_six_questions():
    from app import knowledge
    from app.parsers import parse_log

    context = knowledge.build_lesson_context(parse_log(PYTHON_LOG), "database")
    for key in (
        "what_happened",
        "where_it_happens",
        "why",
        "how_to_fix",
        "code_example",
        "concept_to_learn",
        "how_to_prevent",
        "hints",
    ):
        assert context.get(key), f"missing {key}"
    assert "routes.py" in context["where_it_happens"]


def test_basic_analysis_answers_six_questions():
    from app.ai import basic_analysis

    result = basic_analysis("OperationalError", "database", "no such table: users")
    for key in (
        "what_happened",
        "where_it_happens",
        "why",
        "how_to_fix",
        "code_example",
        "concept_to_learn",
        "how_to_prevent",
        "hints",
        "summary",
    ):
        assert result.get(key), f"missing {key}"
    assert result["source"] == "baseline"


def test_every_category_lesson_has_code_example():
    """Every category must ship an illustrative snippet for the analysis
    UI to render (plan: 'Illustrative code examples showing possible
    corrections')."""
    from app.knowledge import CATEGORY_LESSONS

    assert CATEGORY_LESSONS, "no category lessons defined"
    for category, lesson in CATEGORY_LESSONS.items():
        example = lesson.get("code_example", "")
        assert example.strip(), f"{category} is missing code_example"
        assert len(example) <= 2000, f"{category} code_example too long"


def test_ai_prompt_anti_hallucination_and_modes():
    from app import ai

    # Without source code the prompt must forbid code claims.
    prompt = ai.build_prompt("TypeError", "boom", "type", [], "log text")
    assert "No source code was provided" in prompt

    # With source code it is included and labelled as ground truth.
    prompt = ai.build_prompt(
        "TypeError", "boom", "type", [], "log text", source_code="def f(): return 1"
    )
    assert "ground truth" in prompt
    assert "def f(): return 1" in prompt

    beginner = ai._system_prompt("beginner")
    advanced = ai._system_prompt("advanced")
    assert "first-year" in beginner
    assert "experienced developer" in advanced
    for prompt_text in (beginner, advanced):
        assert "ONLY" in prompt_text  # JSON-only rule
        assert "hypotheses" in prompt_text  # causes must be hypotheses


# ---------------------------------------------------------------------------
# Learning endpoints (API)
# ---------------------------------------------------------------------------


def test_learn_glossary_and_categories(client):
    resp = client.get("/api/learn/glossary")
    assert resp.status_code == 200
    terms = resp.json()["terms"]
    assert len(terms) >= 15
    assert all({"term", "definition"} <= set(t) for t in terms)

    resp = client.get("/api/learn/categories")
    assert resp.status_code == 200
    cats = resp.json()["categories"]
    assert any(c["category"] == "database" for c in cats)


def test_learn_examples_endpoints(client):
    resp = client.get("/api/learn/examples")
    assert resp.status_code == 200
    examples = resp.json()["examples"]
    assert len(examples) >= 6

    resp = client.get(f"/api/learn/examples/{examples[0]['id']}")
    assert resp.status_code == 200
    detail = resp.json()
    assert detail["log"]
    assert detail["before_code"] and detail["after_code"]


def test_event_with_source_code(client):
    resp = client.post(
        "/api/events",
        json={
            "text": JS_LOG,
            "source_code": "function buildChart(data) { return data.items.map(f); }",
        },
    )
    assert resp.status_code == 201
    ev = resp.json()["event"]
    assert ev["has_source_code"] is True
    # List responses stay lean: no full source code.
    assert "source_code" not in ev

    detail = client.get(f"/api/events/{ev['id']}").json()
    assert "data.items.map" in detail["source_code"]


def test_analyze_with_mode_and_source_code(monkeypatch, client):
    from app import ai as ai_module

    monkeypatch.setattr(ai_module, "POLYSTRATA_URL", "http://127.0.0.1:1/v1")
    monkeypatch.setattr(ai_module, "AI_TIMEOUT_SECONDS", 1)

    resp = client.post("/api/events", json={"text": PYTHON_LOG})
    fp = resp.json()["event"]["fingerprint"]

    resp = client.post(
        f"/api/groups/{fp}/analyze",
        json={
            "mode": "advanced",
            "source_code": "def get_user(uid): ...",
        },
    )
    assert resp.status_code == 202
    assert resp.json()["mode"] == "advanced"

    import time

    job_id = resp.json()["job_id"]
    for _ in range(50):
        job = client.get(f"/api/analysis/jobs/{job_id}").json()
        if job["status"] in ("done", "failed"):
            break
        time.sleep(0.1)
    assert job["status"] == "done"
    # Baseline fallback must still answer all six questions.
    result = job["result"]
    for key in (
        "what_happened",
        "where_it_happens",
        "why",
        "how_to_fix",
        "code_example",
        "concept_to_learn",
        "how_to_prevent",
    ):
        assert result.get(key), f"missing {key} in analysis"
    assert result["mode"] == "advanced"


def test_invalid_analyze_mode_rejected(client):
    group = next(g for g in client.get("/api/groups").json()["groups"])
    resp = client.post(f"/api/groups/{group['fingerprint']}/analyze", json={"mode": "expert"})
    assert resp.status_code == 422


def test_progress_record_and_summary(client):
    resp = client.post(
        "/api/learn/progress",
        json={
            "kind": "hint_revealed",
            "detail": {"example_id": "py-zero-division", "level": 2},
        },
    )
    assert resp.status_code == 201

    resp = client.post(
        "/api/learn/progress",
        json={
            "kind": "glossary_viewed",
            "detail": {"term": "stack trace"},
        },
    )
    assert resp.status_code == 201

    resp = client.post("/api/learn/progress", json={"kind": "not_a_kind"})
    assert resp.status_code == 422

    resp = client.get("/api/learn/progress")
    assert resp.status_code == 200
    data = resp.json()
    assert data["counts_by_kind"]["hint_revealed"] >= 1
    assert "stack trace" in data["glossary_terms_viewed"]
    assert data["glossary_size"] >= 15
    assert data["first_activity"] and data["last_activity"]


def test_guided_progress_kinds_recorded(client):
    """Guided-mode interactions are recorded and summarized (issue: guided learning)."""
    before = client.get("/api/learn/progress").json()["guided"]
    kinds = (
        "guided_started",
        "guided_attempt_submitted",
        "guided_solution_revealed",
        "guided_skipped",
    )
    for kind in kinds:
        resp = client.post(
            "/api/learn/progress",
            json={
                "kind": kind,
                "detail": {"fingerprint": "abc123", "category": "runtime_error"},
            },
        )
        assert resp.status_code == 201, kind

    after = client.get("/api/learn/progress").json()["guided"]
    for kind in kinds:
        assert after[kind] == before[kind] + 1, kind


def test_guided_attempt_text_is_capped(client):
    """Attempt text is stored bounded — never executed, never sent anywhere."""
    long_attempt = "x" * 5000
    resp = client.post(
        "/api/learn/progress",
        json={
            "kind": "guided_attempt_submitted",
            "detail": {"fingerprint": "abc123", "attempt": long_attempt},
        },
    )
    assert resp.status_code == 201
    stored = resp.json()["detail"]["attempt"]
    assert len(stored) == 2000


def test_invalid_progress_kind_still_rejected(client):
    resp = client.post("/api/learn/progress", json={"kind": "guided_cheated"})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# Unit: AI connection test (check_ai_server)
# ---------------------------------------------------------------------------


def _free_port() -> int:
    """Grab an unused port (bind then release) to simulate a dead server."""
    import socket

    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _serve(handler_cls):
    """Start a tiny HTTP server in a thread; returns (server, base_url)."""
    import threading
    from http.server import HTTPServer

    srv = HTTPServer(("127.0.0.1", 0), handler_cls)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    host, port = srv.server_address[:2]
    return srv, f"http://{host}:{port}/v1"


def test_ai_health_connection_refused(monkeypatch):
    """A closed port must report a friendly 'connection' error, not raise."""
    from app import ai

    url = f"http://127.0.0.1:{_free_port()}/v1"
    monkeypatch.setattr(ai, "POLYSTRATA_URL", url)
    result = ai.check_ai_server()
    assert result["available"] is False
    assert result["error_kind"] == "connection"
    assert "POLYSTRATA_URL" in result["hint"]


def test_ai_health_non_openai_server(monkeypatch):
    """A server that answers 404 to /models must be flagged as protocol mismatch."""
    from http.server import BaseHTTPRequestHandler

    from app import ai

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(404)
            self.end_headers()

        def log_message(self, *args):
            pass

    srv, url = _serve(Handler)
    try:
        monkeypatch.setattr(ai, "POLYSTRATA_URL", url)
        result = ai.check_ai_server()
        assert result["available"] is False
        assert result["error_kind"] == "protocol"
    finally:
        srv.shutdown()


def test_ai_health_model_mismatch(monkeypatch):
    """Connected server without the configured model -> model_available=False."""
    import json
    from http.server import BaseHTTPRequestHandler

    from app import ai

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps({"data": [{"id": "some-other-model"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    srv, url = _serve(Handler)
    try:
        monkeypatch.setattr(ai, "POLYSTRATA_URL", url)
        result = ai.check_ai_server()
        assert result["available"] is True
        assert result["models"] == ["some-other-model"]
        assert result["model_available"] is False
        assert "POLYSTRATA_MODEL" in result["hint"]
    finally:
        srv.shutdown()
