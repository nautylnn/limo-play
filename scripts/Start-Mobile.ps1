[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$LanIp)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$mobilePath = Join-Path $projectRoot 'mobile'
$ipAddress = $null
if (-not [System.Net.IPAddress]::TryParse($LanIp, [ref]$ipAddress) -or
    $ipAddress.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
    throw 'LanIp must be the computer Wi-Fi IPv4 address, for example 192.168.1.25. Do not include http:// or :8000.'
}
$octets = $ipAddress.GetAddressBytes()
$isPrivate = $octets[0] -eq 10 -or ($octets[0] -eq 192 -and $octets[1] -eq 168) -or
    ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31)
if (-not $isPrivate) { throw 'Use a private LAN IPv4 address from ipconfig (10.x.x.x, 192.168.x.x, or 172.16-31.x.x).' }
if (-not (Test-Path -LiteralPath (Join-Path $mobilePath 'node_modules\expo\package.json'))) {
    throw 'Run scripts/Setup.ps1 first.'
}
if (-not (Get-Command npx.cmd -ErrorAction SilentlyContinue)) { throw 'Node.js/npm is missing. Reopen PowerShell after installation.' }

$apiUrl = 'http://{0}:8000' -f $LanIp
# Process environment overrides the template .env, including its emulator URL.
$env:EXPO_PUBLIC_API_URL = $apiUrl
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $LanIp
try {
    $health = Invoke-RestMethod -Uri ($apiUrl + '/api/v2/health') -TimeoutSec 5
    if ($health.mediaReady -ne $true) { Write-Warning 'The backend responded, but HLS media is not ready.' }
} catch {
    Write-Warning ('Backend check failed at ' + $apiUrl + '. Start the backend and verify the Wi-Fi IPv4 address.')
}
Write-Host ('Phone backend check: ' + $apiUrl + '/api/v2/health')
Write-Host 'Keep this terminal open. Scan the QR code using Expo Go on Android.'
Push-Location $mobilePath
try {
    & npx.cmd --no-install expo start --go --lan --clear
    if ($LASTEXITCODE -ne 0) { throw 'Expo stopped with an error. Check the message above.' }
} finally { Pop-Location }
