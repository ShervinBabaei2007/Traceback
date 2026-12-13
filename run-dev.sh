#!/usr/bin/env bash
# Run the Traceback backend and frontend together for development.
#
#   ./run-dev.sh                 # backend on :8000, frontend on :5173
#   BACKEND_PORT=9000 ./run-dev.sh
#   FRONTEND_PORT=4173 ./run-dev.sh
#
# Press Ctrl-C once to stop both. Logs go to logs/backend.log and
# logs/frontend.log while also being shown here.
set -euo pipefail

cd "$(dirname "$0")"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

# --- Prerequisites ----------------------------------------------------------
if [ ! -x backend/.venv/bin/uvicorn ]; then
  echo "Backend setup missing. Run:"
  echo "  cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt"
  exit 1
fi
if [ ! -d frontend/node_modules ]; then
  echo "Frontend setup missing. Run:"
  echo "  cd frontend && npm install"
  exit 1
fi

mkdir -p logs
: > logs/backend.log
: > logs/frontend.log

# Vite's dev-server proxy targets VITE_API_BASE_URL, so the frontend keeps
# talking to the backend even on a non-default port. (Only localhost origins
# are CORS-allowed, so keep FRONTEND_PORT at 5173 unless you update the
# backend's CORS list.)
export VITE_API_BASE_URL="http://127.0.0.1:${BACKEND_PORT}"

# --- Start both -------------------------------------------------------------
(cd backend && exec .venv/bin/uvicorn app.main:app \
  --host 127.0.0.1 --port "$BACKEND_PORT") > logs/backend.log 2>&1 &
BACKEND_PID=$!

(cd frontend && exec npm run dev -- --port "$FRONTEND_PORT") > logs/frontend.log 2>&1 &
FRONTEND_PID=$!

# Merge both logs into this terminal as they grow.
tail -n +1 -f logs/backend.log logs/frontend.log &
TAIL_PID=$!

cleanup() {
  trap - INT TERM EXIT
  echo "Stopping backend ($BACKEND_PID) and frontend ($FRONTEND_PID)..."
  kill "$TAIL_PID" "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  wait "$BACKEND_PID" "$FRONTEND_PID" "$TAIL_PID" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "Backend:  http://127.0.0.1:${BACKEND_PORT}  (logs/backend.log)"
echo "Frontend: http://localhost:${FRONTEND_PORT}  (logs/frontend.log)"
echo "Press Ctrl-C to stop both."
echo

# Exit (and clean up the other process) as soon as either server stops.
wait -n "$BACKEND_PID" "$FRONTEND_PID"
