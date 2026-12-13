# Installing Traceback

Traceback runs entirely on your machine. There is nothing to sign up for and
no account required. Pick one of the three paths below.

- [Quick setup (recommended)](#quick-setup-recommended)
- [Manual installation](#manual-installation)
- [Docker (optional)](#docker-optional)
- [Connecting a local AI server (optional)](#connecting-a-local-ai-server-optional)
- [Troubleshooting](#troubleshooting)

## Quick setup (recommended)

**Linux / macOS** (Git Bash on Windows also works):

```bash
./scripts/setup.sh
./run-dev.sh
```

**Windows** (PowerShell 5.1+ or PowerShell 7+):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
.\run-dev.ps1
```

Both scripts are idempotent — re-run them after pulling changes. They install
dependencies, create `.env` from `.env.example` (never overwriting an existing
one), prepare `data/` and `logs/`, and finish with a backend import sanity
check.

Then open **http://localhost:5173**.

### Requirements

| Tool | Version | Notes |
|---|---|---|
| Python | 3.11+ | Tested on 3.14 |
| Node.js | 18+ | Tested on 26; ships with npm |

Nothing else is required. An AI server is **optional** — see below.

## Manual installation

### Backend

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Run the API (defaults: 127.0.0.1:8000, SQLite at <project root>/data/traceback.db)
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Windows equivalent:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The database is created automatically on first start (tables + parent
directory). No migration step is needed.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api to the backend
```

Production build (served same-origin, e.g. behind a reverse proxy):

```bash
npm run build      # outputs to dist/
npm run preview
```

### Static public demo build (no backend needed)

```bash
npm run build:demo
npx vite preview --outDir dist
```

This renders the offline public demo (pre-generated sample analyses) and works
from any static host, including GitHub Pages.

### Deploying the demo to GitHub Pages (exact steps)

The demo build uses **relative asset paths** (`base: './'` in demo mode), so it
works correctly on a GitHub Pages *project* site such as
`https://<user>.github.io/Traceback/` — no extra configuration needed.

**Before publishing anything, review the build yourself and get explicit
approval if this is someone else's repository or organization.**

1. Build the demo output:

   ```bash
   cd frontend
   npm ci
   npm run build:demo        # outputs to frontend/dist-demo
   ```

2. Verify it locally before uploading:

   ```bash
   npx vite preview --outDir dist-demo
   # open the printed URL; the demo must work fully offline (no backend)
   ```

3. Publish `dist-demo` as the `gh-pages` branch. Dependency-free approach —
   push the build output from a scratch repository:

   ```bash
   rm -rf /tmp/traceback-gh-pages
   cp -r frontend/dist-demo /tmp/traceback-gh-pages
   cd /tmp/traceback-gh-pages
   git init -b gh-pages
   git add -A
   git commit -m "Deploy demo build"
   git remote add origin https://github.com/<user>/Traceback.git
   git push origin gh-pages
   ```

   (If a `gh-pages` branch already exists with previous deployments, use
   `git push --force origin gh-pages` — this **replaces** the old deployment.)

4. Enable Pages: on GitHub open **Settings → Pages** and set
   *Source: Deploy from a branch*, *Branch: `gh-pages`*, folder */ (root)*.
   After a minute the demo is live at `https://<user>.github.io/Traceback/`.

Alternative: GitHub Actions deployment (Settings → Pages → Source:
GitHub Actions) also works — it needs a small workflow file that uploads
`frontend/dist-demo` with `actions/upload-pages-artifact`. The branch method
above needs no workflow and is easier to audit by hand.

**What is (and is not) deployed:** the demo contains only pre-generated sample
analyses, clearly labelled as demo data. No user logs, no database, and no AI
inference leave your machine — the static site cannot access your local
Traceback backend.

## Docker (optional)

Docker is optional — the direct installation above is the recommended default.
The images contain **no AI models** and nothing is downloaded automatically at
runtime; AI analysis still talks to a server you run yourself.

```bash
docker compose up --build
```

- Frontend: http://localhost:8081 (nginx serves the static build and proxies
  `/api` to the backend — no CORS configuration needed)
- Backend API: http://localhost:8000 (also published for direct use)
- The SQLite database persists in `./data/` on the host.

Port 8080 is intentionally not used by the frontend container because that is
the conventional port for a local inference server.

To point the containerized backend at an AI server running on your host:

```bash
POLYSTRATA_URL=http://host.docker.internal:8080/v1 docker compose up --build
```

(`host.docker.internal` resolves on macOS/Windows natively; on Linux the
compose file maps it via `extra_hosts`.)

## Connecting a local AI server (optional)

AI analysis is opt-in. Without an AI server, Traceback still parses,
categorizes, fingerprints, and explains every error using its deterministic
baseline analysis built from a curated knowledge base.

With an AI server, set two variables in `.env` (copied from `.env.example`):

```bash
POLYSTRATA_URL=http://localhost:8080/v1   # any OpenAI-compatible /v1 endpoint
POLYSTRATA_MODEL=<model-id>               # the model your server exposes
```

Provider compatibility status (honest about what was actually tested):

| Provider | Endpoint (typical) | Status |
|---|---|---|
| **PolyStrata** (Qwen4) | `http://localhost:8080/v1` | **Verified** — the project's primary setup; end-to-end analysis tested against a live server (Dec 2026) |
| **Ollama** | `http://localhost:11434/v1` | Expected to work — implements the same OpenAI-compatible `/v1` API; not tested in this project |
| **LM Studio** | `http://localhost:1234/v1` | Expected to work — same note |
| **llama.cpp server** | `http://localhost:8080/v1` | Expected to work — same note |

Traceback only uses the standard OpenAI chat-completions API
(`POST /v1/chat/completions`, `GET /v1/models`), so anything implementing
that surface should work. Verify yours with the built-in connection test
(see below) rather than assuming.

Checking connectivity:

- The sidebar shows a live AI indicator (auto-checked every 30 s): green
  when connected, amber when unreachable **or** when the configured model
  is missing from the server's model list.
- **Settings → Local AI server** shows the endpoint, the configured model,
  the models the server actually offers, and a **Test connection** button.
  Failures come with a fix-it hint (server not running, wrong `/v1` base
  URL, model name mismatch, timeout).
- `GET http://127.0.0.1:8000/api/ai/health` reports the same for scripts.

Requests time out after `AI_TIMEOUT_SECONDS` (default 60) and fall back to
baseline analysis — an unreachable server never blocks the app, and a
malformed model response is schema-validated and rejected in favor of the
baseline too.

## Troubleshooting

### `python3: command not found` / `node: command not found`

Install the missing tool (see the requirements table) and re-run the setup
script. On Windows, make sure the installers added them to your `PATH`.

### `Could not create backend/.venv` (Linux)

On Debian/Ubuntu the venv module is a separate package:

```bash
sudo apt install python3-venv
```

### `npm ci` / `npm install` fails

Check your network connection (or corporate proxy) and re-run. If a previous
install was interrupted, delete `frontend/node_modules` and re-run.

### Port already in use

- Backend (`:8000`): `BACKEND_PORT=9000 ./run-dev.sh`, or pass
  `--port 9000` to uvicorn manually. Update `VITE_API_BASE_URL` in `.env` to
  match if you run the frontend separately.
- Frontend (`:5173`): `FRONTEND_PORT=5174 ./run-dev.sh`. Note the backend only
  CORS-allows `localhost`/`127.0.0.1` on ports 5173 and 4173, so with a custom
  frontend port run through the dev proxy (as `run-dev.sh` does) or add the
  origin in `backend/app/main.py`.
- Docker (`:8081`, `:8000`): change the host-side port in `docker-compose.yml`.

### Database errors on startup

The backend creates `data/traceback.db` automatically. If startup fails with a
database error, the log line says exactly what happened — it is almost always
a permissions problem or a bad `DATABASE_URL`. Point it at a writable location:

```bash
DATABASE_URL=sqlite:////absolute/path/to/data/traceback.db
```

### AI indicator stays offline

1. Confirm the server is running and its `/v1` URL matches `POLYSTRATA_URL`.
2. `curl http://127.0.0.1:8000/api/ai/health` shows what the backend sees.
3. In Docker, `localhost` inside the container is the container itself — use
   `http://host.docker.internal:8080/v1` instead.
4. Long responses can exceed `AI_TIMEOUT_SECONDS`; raise it if your machine is
   slow. Traceback falls back to baseline analysis when this happens.

### Everything is local — where is my data?

SQLite database: `<project root>/data/traceback.db` (or your `DATABASE_URL`).
Logs of the dev runner: `logs/`. Nothing is sent anywhere except (optionally)
your local AI server.
