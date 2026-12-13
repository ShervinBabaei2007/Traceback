#!/usr/bin/env bash
# One-command Traceback setup for Linux and macOS (Git Bash on Windows also works).
#
#   ./scripts/setup.sh
#
# Installs backend and frontend dependencies, creates .env from the example,
# prepares the data/ and logs/ directories, and runs a quick sanity check.
# Idempotent: safe to re-run after pulling new changes.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

step() { printf '\n==> %s\n' "$1"; }
fail() { printf '\nERROR: %s\n' "$1" >&2; exit 1; }

# --- Prerequisites ----------------------------------------------------------
step "Checking prerequisites"

command -v python3 >/dev/null 2>&1 || fail "python3 not found. Install Python 3.11+ (https://www.python.org/downloads/) and re-run."
python3 - <<'EOF' || fail "Python is too old. Traceback needs 3.11+."
import sys
sys.exit(0 if sys.version_info >= (3, 11) else 1)
EOF
echo "python3: $(python3 --version)"

command -v node >/dev/null 2>&1 || fail "node not found. Install Node.js 18+ (https://nodejs.org/) and re-run."
command -v npm >/dev/null 2>&1 || fail "npm not found (it ships with Node.js). Re-run after installing Node."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || fail "Node.js is too old (found $NODE_MAJOR). Traceback needs 18+."
echo "node:    $(node --version)"

# --- Backend ----------------------------------------------------------------
step "Setting up the backend (Python virtualenv + dependencies)"
if [ ! -d backend/.venv ]; then
  python3 -m venv backend/.venv || fail "Could not create backend/.venv. On Debian/Ubuntu you may need: sudo apt install python3-venv"
fi
backend/.venv/bin/pip install --quiet --upgrade pip
backend/.venv/bin/pip install --quiet -r backend/requirements.txt \
  || fail "Dependency install failed. Check your network connection and re-run."

# --- Frontend ---------------------------------------------------------------
step "Setting up the frontend (npm dependencies)"
if [ -f frontend/package-lock.json ]; then
  (cd frontend && npm ci --no-audit --no-fund) || (cd frontend && npm install --no-audit --no-fund) \
    || fail "npm install failed. Check your network connection and re-run."
else
  (cd frontend && npm install --no-audit --no-fund) || fail "npm install failed. Check your network connection and re-run."
fi

# --- Configuration & directories ---------------------------------------------
step "Preparing configuration"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example (all defaults work out of the box)."
else
  echo ".env already exists — left untouched."
fi
mkdir -p data logs

# --- Sanity check -------------------------------------------------------------
step "Sanity check"
(cd backend && .venv/bin/python -c "from app.main import app; print('backend imports OK')") \
  || fail "Backend failed to import. Run 'cd backend && .venv/bin/python -c \"from app.main import app\"' to see the full error."

printf '\n%s\n' "Setup complete. Start development with:"
printf '  ./run-dev.sh        # backend on :8000, frontend on :5173\n'
printf '\nOr run the pieces separately (see README.md / docs/INSTALLATION.md).\n'
printf 'AI analysis is optional: point POLYSTRATA_URL / POLYSTRATA_MODEL in .env\n'
printf 'at any local OpenAI-compatible server. Without it, baseline analysis works.\n'
