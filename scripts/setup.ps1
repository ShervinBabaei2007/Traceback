# One-command Traceback setup for Windows (PowerShell 5.1+ or PowerShell 7+).
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#
# Installs backend and frontend dependencies, creates .env from the example,
# prepares the data\ and logs\ directories, and runs a quick sanity check.
# Idempotent: safe to re-run after pulling new changes.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Fail($message) { Write-Host "`nERROR: $message" -ForegroundColor Red; exit 1 }

# --- Prerequisites ----------------------------------------------------------
Step "Checking prerequisites"

$Python = $null
foreach ($candidate in @("python", "py")) {
    if (Get-Command $candidate -ErrorAction SilentlyContinue) {
        # 'py' exists even when no Python is installed; verify it actually runs.
        & $candidate --version *> $null
        if ($LASTEXITCODE -eq 0) { $Python = $candidate; break }
    }
}
if (-not $Python) { Fail "Python not found. Install Python 3.11+ from https://www.python.org/downloads/ (check 'Add python.exe to PATH') and re-run." }

$PyVersion = & $Python -c "import sys; print(sys.version_info[0]*1000 + sys.version_info[1]*100)"
if ([int]$PyVersion -lt 3110) { Fail "Python is too old. Traceback needs 3.11+." }
Write-Host "python:  $(& $Python --version)"

foreach ($tool in @("node", "npm")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Fail "$tool not found. Install Node.js 18+ from https://nodejs.org/ and re-run."
    }
}
$NodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) { Fail "Node.js is too old (found $NodeMajor). Traceback needs 18+." }
Write-Host "node:    $(& node --version)"

# --- Backend ----------------------------------------------------------------
Step "Setting up the backend (Python virtualenv + dependencies)"
if (-not (Test-Path "backend\.venv")) {
    & $Python -m venv backend\.venv
    if ($LASTEXITCODE -ne 0) { Fail "Could not create backend\.venv" }
}
$Pip = "backend\.venv\Scripts\pip.exe"
$Py = "backend\.venv\Scripts\python.exe"
& $Pip install --quiet --upgrade pip
& $Pip install --quiet -r backend\requirements.txt
if ($LASTEXITCODE -ne 0) { Fail "Dependency install failed. Check your network connection and re-run." }

# --- Frontend ---------------------------------------------------------------
Step "Setting up the frontend (npm dependencies)"
Push-Location frontend
if (Test-Path "package-lock.json") {
    & npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { & npm install --no-audit --no-fund }
} else {
    & npm install --no-audit --no-fund
}
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "npm install failed. Check your network connection and re-run." }
Pop-Location

# --- Configuration & directories ---------------------------------------------
Step "Preparing configuration"
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example (all defaults work out of the box)."
} else {
    Write-Host ".env already exists - left untouched."
}
New-Item -ItemType Directory -Force -Path "data", "logs" | Out-Null

# --- Sanity check -------------------------------------------------------------
Step "Sanity check"
Push-Location backend
& .\.venv\Scripts\python.exe -c "from app.main import app; print('backend imports OK')"
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "Backend failed to import. Run 'backend\.venv\Scripts\python.exe -c ""from app.main import app""' to see the full error." }
Pop-Location

Write-Host "`nSetup complete. Start development with:" -ForegroundColor Green
Write-Host "  .\run-dev.ps1        # backend on :8000, frontend on :5173"
Write-Host "`nOr run the pieces separately (see README.md / docs\INSTALLATION.md)."
Write-Host "AI analysis is optional: point POLYSTRATA_URL / POLYSTRATA_MODEL in .env"
Write-Host "at any local OpenAI-compatible server. Without it, baseline analysis works."
