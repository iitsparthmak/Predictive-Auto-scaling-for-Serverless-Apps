$ROOT     = Split-Path -Parent $MyInvocation.MyCommand.Path
$BACKEND  = "$ROOT\backend"
$FRONTEND = "$ROOT\frontend"
$CONFIG   = "$ROOT\config.env"
$VENV     = "$ROOT\.venv"

Write-Host ""
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "   AutoScale Predictor v2 — Serverless AI Platform  " -ForegroundColor Cyan
Write-Host "  Prophet + Gemini Flash + FastAPI + React/Vite     " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host ""

# Load config.env
if (Test-Path $CONFIG) {
    Get-Content $CONFIG | ForEach-Object {
        if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
            [System.Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim())
        }
    }
    Write-Host "[OK] Config loaded: $CONFIG" -ForegroundColor Green
} else {
    Write-Host "[WARN] config.env not found, using defaults" -ForegroundColor Yellow
}

# Python virtual environment
if (-Not (Test-Path $VENV)) {
    Write-Host "[...] Creating Python virtual environment..." -ForegroundColor Cyan
    python -m venv $VENV
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERR] Failed to create venv. Is Python installed?" -ForegroundColor Red
        exit 1
    }
}

Write-Host "[...] Activating virtual environment..." -ForegroundColor Cyan
& "$VENV\Scripts\Activate.ps1"

# Install Python deps
Write-Host "[...] Installing Python dependencies (first run: 2-3 min)..." -ForegroundColor Cyan
pip install -q -r "$BACKEND\requirements.txt"
Write-Host "[OK] Python dependencies ready" -ForegroundColor Green

# Install Node deps
Write-Host "[...] Installing Node.js dependencies..." -ForegroundColor Cyan
Set-Location $FRONTEND
npm install --silent
Set-Location $ROOT
Write-Host "[OK] Node.js dependencies ready" -ForegroundColor Green

# Start backend
Write-Host "[...] Starting Backend API on port 8000..." -ForegroundColor Cyan
$backendJob = Start-Process `
    -FilePath "$VENV\Scripts\python.exe" `
    -ArgumentList "-m uvicorn main:app --host 0.0.0.0 --port 8000" `
    -WorkingDirectory $BACKEND `
    -PassThru `
    -WindowStyle Minimized

Write-Host "[OK] Backend process started (PID $($backendJob.Id))" -ForegroundColor Green

# Wait for backend to be ready
Write-Host "[...] Waiting for model training to complete..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 50; $i++) {
    Start-Sleep -Seconds 2
    try {
        $res = Invoke-RestMethod -Uri "http://localhost:8000/api/status" -ErrorAction Stop
        if ($res.ready -eq $true) {
            $ready = $true
            Write-Host "[OK] Model ready: $($res.model) on dataset: $($res.dataset)" -ForegroundColor Green
            break
        }
    } catch { }
    $elapsed = $i * 2
    Write-Host "     Waiting... ${elapsed}s elapsed (training model...)"
}

if (-Not $ready) {
    Write-Host "[ERR] Backend failed to start or model training timed out." -ForegroundColor Red
    Write-Host "      TIP: Check Python is installed properly and try again." -ForegroundColor Yellow
    Stop-Process -Id $backendJob.Id -Force -ErrorAction SilentlyContinue
    exit 1
}

# Start frontend
Write-Host "[...] Starting Frontend on port 3000..." -ForegroundColor Cyan
$frontendJob = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList "/c npm run dev" `
    -WorkingDirectory $FRONTEND `
    -PassThru `
    -WindowStyle Minimized

Start-Sleep -Seconds 4
Write-Host "[OK] Frontend started (PID $($frontendJob.Id))" -ForegroundColor Green

Write-Host ""
Write-Host "====================================================" -ForegroundColor Green
Write-Host "   ALL SYSTEMS ONLINE                               " -ForegroundColor Green
Write-Host "====================================================" -ForegroundColor Green
Write-Host ""
Write-Host "   Dashboard  →  http://localhost:3000" -ForegroundColor Cyan
Write-Host "   API Docs   →  http://localhost:8000/docs" -ForegroundColor Cyan
Write-Host ""
Write-Host "   Tabs: Dashboard | Training Lab | Gemini AI | Datasets" -ForegroundColor White
Write-Host ""
Write-Host "   Press Ctrl+C or close this window to stop." -ForegroundColor Yellow
Write-Host ""

# Open browser
Start-Sleep -Seconds 2
Start-Process "http://localhost:3000"

# Keep alive
try {
    Wait-Process -Id $backendJob.Id
} catch {
    Write-Host "" 
    Write-Host "[...] Shutting down..." -ForegroundColor Yellow
    Stop-Process -Id $backendJob.Id  -Force -ErrorAction SilentlyContinue
    Stop-Process -Id $frontendJob.Id -Force -ErrorAction SilentlyContinue
    Write-Host "[OK] All services stopped." -ForegroundColor Green
}