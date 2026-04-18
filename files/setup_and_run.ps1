# ====================== START ======================

$ErrorActionPreference = "Stop"

Write-Host "Starting setup..."

# --------------------------------------------------

# CHECK COMMAND FUNCTION

# --------------------------------------------------

function Check-Command {
param([string]$cmd)
return (Get-Command $cmd -ErrorAction SilentlyContinue) -ne $null
}

# --------------------------------------------------

# CHECK PYTHON

# --------------------------------------------------

if (-not (Check-Command "python")) {
Write-Host "Python not found. Install Python 3.9+ and re-run."
exit 1
}

# --------------------------------------------------

# INSTALL NODE IF MISSING

# --------------------------------------------------

if (-not (Check-Command "npm")) {

```
Write-Host "npm not found. Installing Node.js..."

$nodeUrl = "https://nodejs.org/dist/v20.11.1/node-v20.11.1-x64.msi"
$installer = "$env:TEMP\node_installer.msi"

Invoke-WebRequest -Uri $nodeUrl -OutFile $installer

Start-Process msiexec.exe -Wait -ArgumentList "/i `"$installer`" /quiet /norestart"

$nodePath = "C:\Program Files\nodejs\"

if (Test-Path $nodePath) {
    try {
        $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
        if ($machinePath -notlike "*$nodePath*") {
            [Environment]::SetEnvironmentVariable("Path", "$machinePath;$nodePath", "Machine")
        }
    } catch {
        $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
        if ($userPath -notlike "*$nodePath*") {
            [Environment]::SetEnvironmentVariable("Path", "$userPath;$nodePath", "User")
        }
    }
}

$env:Path += ";C:\Program Files\nodejs\"

Start-Sleep -Seconds 5
```

}

if (-not (Check-Command "npm")) {
Write-Host "Node.js installation failed. Install manually from https://nodejs.org"
exit 1
}

Write-Host "Node.js ready."

# --------------------------------------------------

# PATHS

# --------------------------------------------------

$ROOT = Get-Location
$BACKEND = Join-Path $ROOT "backend"
$FRONTEND = Join-Path $ROOT "frontend"
$FRONTEND_SRC = Join-Path $FRONTEND "src"
$CONFIG = Join-Path $ROOT "config"

# --------------------------------------------------

# CREATE FOLDERS

# --------------------------------------------------

$dirs = @($BACKEND, $FRONTEND, $FRONTEND_SRC, $CONFIG)

foreach ($dir in $dirs) {
if (!(Test-Path $dir)) {
New-Item -ItemType Directory -Path $dir | Out-Null
}
}

# --------------------------------------------------

# SAFE MOVE FUNCTION

# --------------------------------------------------

function Move-Safe {
param($src, $dst)
if (Test-Path $src) {
Move-Item $src $dst -Force
}
}

# --------------------------------------------------

# MOVE FILES

# --------------------------------------------------

Move-Safe ".\main.py" $BACKEND
Move-Safe ".\dataset_loader.py" $BACKEND
Move-Safe ".\forecaster.py" $BACKEND
Move-Safe ".\scaler.py" $BACKEND
Move-Safe ".\gemini_analyst.py" $BACKEND
Move-Safe ".\requirements.txt" $BACKEND

Move-Safe ".\App.jsx" $FRONTEND_SRC
Move-Safe ".\main.jsx" $FRONTEND_SRC
Move-Safe ".\index.html" $FRONTEND
Move-Safe ".\package.json" $FRONTEND
Move-Safe ".\vite.config.js" $FRONTEND

Move-Safe ".\config.env" $CONFIG

# --------------------------------------------------

# COPY CONFIG

# --------------------------------------------------

if (Test-Path "$CONFIG\config.env") {
Copy-Item "$CONFIG\config.env" "$BACKEND\config.env" -Force
}

# --------------------------------------------------

# BACKEND SETUP

# --------------------------------------------------

Set-Location $BACKEND

if (!(Test-Path "venv")) {
python -m venv venv
}

. .\venv\Scripts\Activate.ps1

pip install --upgrade pip
pip install -r requirements.txt

# --------------------------------------------------

# FRONTEND SETUP

# --------------------------------------------------

Set-Location $FRONTEND

if (!(Test-Path "package.json")) {
Write-Host "Frontend files missing"
exit 1
}

npm install

# --------------------------------------------------

# START BACKEND

# --------------------------------------------------

Start-Process powershell -ArgumentList "-NoExit -Command cd '$BACKEND'; .\venv\Scripts\Activate.ps1; python main.py"

Start-Sleep -Seconds 3

# --------------------------------------------------

# START FRONTEND

# --------------------------------------------------

Start-Process powershell -ArgumentList "-NoExit -Command cd '$FRONTEND'; npm run dev"

# --------------------------------------------------

# DONE

# --------------------------------------------------

Set-Location $ROOT

Write-Host "Setup complete"
Write-Host "Frontend: http://localhost:3000"
Write-Host "Backend: http://localhost:8000"

# ====================== END ======================
