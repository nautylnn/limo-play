[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendPath = Join-Path $projectRoot 'backend'
$venvPython = Join-Path $backendPath '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) { throw 'Run scripts/Setup.ps1 first.' }

Write-Host 'Starting backend on port 8000. Keep this terminal open. Press Ctrl+C to stop.'
Write-Host 'On this computer: http://127.0.0.1:8000/health and http://127.0.0.1:8000/api/v1/feed'
Write-Host 'On the phone: use http://YOUR_COMPUTER_WIFI_IPV4:8000/health (or enter YOUR_COMPUTER_WIFI_IPV4:8000 in Settings -> Docker Server)'
Push-Location $backendPath
try {
    # One worker is required: room state and signing keys live in memory.
    & $venvPython -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
    if ($LASTEXITCODE -ne 0) { throw 'Backend stopped with an error. Check the message above (for example, port 8000 in use).' }
} finally { Pop-Location }
