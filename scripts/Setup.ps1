[CmdletBinding()]
param([string]$PythonExe)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    throw 'Install Node.js 24 LTS, reopen PowerShell, and run Setup.ps1 again.'
}
& node -e "const [major,minor] = process.versions.node.split('.').map(Number); if (!((major === 22 && minor >= 13) || (major === 24 && minor >= 3) || major >= 26)) process.exit(1);"
if ($LASTEXITCODE -ne 0) { throw 'Use Node.js 22.13+ (22.x), 24.3+ (24.x), or 26+. Node.js 24 LTS is recommended.' }

# Resolve Python explicitly; never use an unrelated active environment's python.
if (-not $PythonExe) {
    if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
        throw 'Install Python 3.11 with the Windows Python launcher, or pass -PythonExe with its full path.'
    }
    $pythonResult = & py -3.11 -c 'import sys; print(sys.executable)'
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.11 was not found. Install it and rerun setup.' }
    $PythonExe = ($pythonResult | Select-Object -Last 1).Trim()
}
if (-not (Test-Path -LiteralPath $PythonExe -PathType Leaf)) { throw 'PythonExe must point to a Python 3.11 executable.' }
& $PythonExe -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)'
if ($LASTEXITCODE -ne 0) { throw 'This test package uses Python 3.11. Select a Python 3.11 installation.' }

$backendPath = Join-Path $projectRoot 'backend'
$venvPath = Join-Path $backendPath '.venv'
$venvPython = Join-Path $venvPath 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
    if (Test-Path -LiteralPath $venvPath) { throw 'backend/.venv exists but is incomplete. Rename that folder, then retry.' }
    & $PythonExe -m venv $venvPath
    if ($LASTEXITCODE -ne 0) { throw 'Could not create backend/.venv.' }
}
& $venvPython -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)'
if ($LASTEXITCODE -ne 0) { throw 'Existing backend/.venv is not Python 3.11. Rename it and retry.' }
& $venvPython -m pip install -r (Join-Path $backendPath 'requirements-tested.txt')
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed. Check Internet access and the error above.' }

foreach ($folder in @('backend', 'mobile')) {
    $targetFolder = Join-Path $projectRoot $folder
    $envPath = Join-Path $targetFolder '.env'
    if (-not (Test-Path -LiteralPath $envPath)) {
        Copy-Item -LiteralPath (Join-Path $targetFolder '.env.example') -Destination $envPath
    }
}

Push-Location (Join-Path $projectRoot 'mobile')
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Mobile dependency installation failed. Check Internet access and the error above.' }
} finally { Pop-Location }

& $venvPython (Join-Path $backendPath 'scripts\validate_events.py')
if ($LASTEXITCODE -ne 0) { throw 'The event catalog did not validate.' }
Write-Host ''
Write-Host 'Setup complete. Open SHARE_AND_TEST.md for the two terminal commands.' -ForegroundColor Green
Write-Host 'Do not activate another Python environment. These scripts use backend/.venv directly.'
