# Run the Traceback backend and frontend together for development (Windows).
#
#   .\run-dev.ps1                    # backend on :8000, frontend on :5173
#   .\run-dev.ps1 -BackendPort 9000
#
# Press Ctrl-C once to stop both. Logs go to logs\backend.log and
# logs\frontend.log. PowerShell parity of run-dev.sh.

param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

# --- Prerequisites ----------------------------------------------------------
if (-not (Test-Path "backend\.venv\Scripts\uvicorn.exe")) {
    Write-Host "Backend setup missing. Run:" -ForegroundColor Yellow
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1"
    exit 1
}
if (-not (Test-Path "frontend\node_modules")) {
    Write-Host "Frontend setup missing. Run:" -ForegroundColor Yellow
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1"
    exit 1
}

New-Item -ItemType Directory -Force -Path "logs" | Out-Null

# Vite's dev-server proxy targets VITE_API_BASE_URL, so the frontend keeps
# talking to the backend even on a non-default port.
$env:VITE_API_BASE_URL = "http://127.0.0.1:$BackendPort"

# --- Start both -------------------------------------------------------------
$Backend = Start-Process -FilePath "backend\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort" `
    -WorkingDirectory (Join-Path $Root "backend") `
    -RedirectStandardOutput "logs\backend.log" -RedirectStandardError "logs\backend-err.log" `
    -NoNewWindow -PassThru

$Frontend = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev", "--", "--port", "$FrontendPort" `
    -WorkingDirectory (Join-Path $Root "frontend") `
    -RedirectStandardOutput "logs\frontend.log" -RedirectStandardError "logs\frontend-err.log" `
    -NoNewWindow -PassThru

Write-Host "Backend:  http://127.0.0.1:$BackendPort  (logs\backend.log)"
Write-Host "Frontend: http://localhost:$FrontendPort  (logs\frontend.log)"
Write-Host "Press Ctrl-C to stop both."

try {
    # Show backend log while it starts so failures are visible immediately.
    Start-Sleep -Seconds 3
    if ($Backend.HasExited) {
        Write-Host "`nBackend exited early. Last log lines:" -ForegroundColor Red
        Get-Content "logs\backend.log" -Tail 20
        Get-Content "logs\backend-err.log" -Tail 20 -ErrorAction SilentlyContinue
        exit 1
    }
    Wait-Process -Id $Backend.Id, $Frontend.Id
} finally {
    foreach ($proc in @($Backend, $Frontend)) {
        if ($proc -and -not $proc.HasExited) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host "Stopped backend and frontend."
}
