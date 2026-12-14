# Troubleshooting

Common problems and their fixes, ordered by how often they come up. If your
issue isn't here, open a [bug report](https://github.com/ShervinBabaei2007/Traceback/issues/new/choose)
with the details from the template.

## Setup and startup

### `./scripts/setup.sh` fails on Python or Node

The script checks versions up front. Requirements: **Python 3.11+** and
**Node.js 18+**. Check with `python3 --version` and `node --version`, then
re-run the script. On Windows use `scripts/setup.ps1` in PowerShell.

### Port 8000 already in use

Something else is bound to the backend port. Either stop it, or change
`PORT` in `backend/.env` (and `VITE_API_BASE_URL` in the frontend env to
match). The frontend dev server itself uses 5173; if that's taken, Vite will
pick the next free port and print it.

### Docker: frontend not reachable on port 8081

The Compose stack maps the frontend to **8081** on purpose (8080 belongs to
the inference server in the default setup). Open `http://localhost:8081`.
If even that fails, check `docker compose ps` and `docker compose logs
frontend`.

### The database is empty / I lost my history

Traceback stores everything in SQLite at `data/traceback.db` (path configurable
via `DATABASE_URL`). The file is created automatically on first start. If you
deleted it, history is gone — there is no cloud backup by design.

## Backend and API

### `GET /health` fails

Make sure the backend is running (`./run-dev.sh` or
`cd backend && .venv/bin/uvicorn app.main:app --port 8000`) and that no
firewall rule blocks `127.0.0.1:8000`. Check the terminal for startup errors
— config problems (bad `DATABASE_URL`, missing directory) are printed there.

### The frontend shows "Cannot connect to backend"

- Is the backend running? Try `curl http://127.0.0.1:8000/health`.
- Is `VITE_API_BASE_URL` correct in the frontend's environment? The browser
  talks to the backend directly, so the URL must be reachable *from the
  browser*, not just from the backend host (matters for Docker/WSL setups).
- CORS is restricted to `localhost:5173` and `localhost:4173` by default
  (hardcoded in `backend/app/main.py`). If you serve the frontend elsewhere,
  adjust the `allow_origins` list there consciously — do not widen CORS
  casually.

## AI analysis

### "AI server not reachable" / analyses always say baseline

This is the most common issue. Work through it in order:

1. **Is the inference server running?** The default is
   `http://localhost:8080/v1`. Try `curl http://localhost:8080/v1/models`.
2. **Check the URL and model in `backend/.env`** (`POLYSTRATA_URL`,
   `POLYSTRATA_MODEL`). The model name must exactly match what the server
   serves — a mismatch makes the server return 404s.
3. **Use the connection test**: the web app's Settings page and the VS Code
   extension both call `/api/ai/health`, which reports *why* the server is
   unreachable (not running / wrong URL / timeout / not
   OpenAI-compatible) and whether the configured model is served.
4. **Docker users**: from inside a container, `localhost` is the container,
   not your host. Use `http://host.docker.internal:8080/v1` (or the host's
   LAN IP). See `docker-compose.yml` comments.
5. **Timeouts**: slow first responses while a model loads are normal. Raise
   `AI_TIMEOUT_SECONDS` if your hardware needs it.

Remember: **Traceback works fully without an AI server.** Every analysis falls
back to a deterministic baseline explanation from the built-in knowledge base.
Nothing is broken — you just don't get model-generated prose.

### Ollama / LM Studio / llama.cpp instead of PolyStrata

Point `POLYSTRATA_URL` at any OpenAI-compatible `/v1` endpoint and set
`POLYSTRATA_MODEL` to the served model name. These are documented as
*expected* compatibility — only PolyStrata (Qwen4) has been live-tested by
the project authors. If a provider misbehaves, please open an issue with the
server's `/v1/models` output.

### AI explanations look wrong or irrelevant

AI output is a **hypothesis**, not ground truth. It is schema-validated and
labeled, and never executed. If a response is malformed, Traceback shows the
baseline instead. Report persistently bad explanations with the model name —
prompt and validation improvements are welcome contributions.

## VS Code extension

### "Backend not connected" in the extension

The extension is a thin client: it needs the Traceback backend running and
the URL in its settings (`traceback.backendUrl`) to be correct. Default is
`http://127.0.0.1:8000`. The connection indicator in the sidebar shows status.

### Installing the extension

Install from the VS Code Marketplace (search **Traceback Debugger**, or
`code --install-extension ShervinBabaei2007.traceback-debugger`). You can
also build the VSIX yourself with `cd extension && npm run package`
(requires Node), then in VS Code: Extensions → `...` → **Install from
VSIX...**.

### File/line navigation opens the wrong file

Navigation is deliberately conservative: it only opens files inside your
workspace, and it matches the top stack frame's file name against workspace
files. If your project has duplicate basenames in different directories,
Traceback cannot always know which one you meant — it picks the closest
match and says so.

## Demo mode

### The demo site shows "demo" everywhere

That's intentional. The demo build (`npm run build:demo`, served from GitHub
Pages) runs without a backend and shows pre-generated analyses **clearly
labeled as demos**. Use the real app for your own logs.

### Demo data looks stale

Demo analyses are regenerated by running
`frontend/scripts/generate_demo_data.py` (needs the backend venv) and
rebuilding. Never hand-edit `data.generated.ts`.

## Benchmarks

### JS fixtures skipped: "node not installed"

Install Node.js 18+ and re-run. Python fixtures still run; the report says
honestly which ones were skipped.

### `--ai` phase reports "not reachable"

Expected when no inference server is running — the benchmark never fabricates
AI results. Start your server and re-run with `--ai` to measure live accuracy.

### Numbers differ from the committed report

Normal. Committed reports are machine-specific snapshots (the report header
records Python/Node versions and OS). AI numbers additionally vary between
runs because local LLMs are non-deterministic. Re-run to generate your own.

## Still stuck?

1. Check backend terminal output and browser dev console (F12).
2. Run the test suites — if they pass, your environment is the difference:
   `cd backend && .venv/bin/python -m pytest tests/ -q`,
   `cd frontend && npm test`, `cd extension && npm test`.
3. Open an issue with: OS, Python/Node versions, the exact error, and what
   you expected. Logs with secrets redacted are very welcome.