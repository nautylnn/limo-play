[CmdletBinding(DefaultParameterSetName = 'Lan')]
param(
    [Parameter(ParameterSetName = 'Lan')][string]$LanIp,
    [Parameter(Mandatory, ParameterSetName = 'Https')][uri]$HttpsUrl
)

$ErrorActionPreference = 'Stop'

if ($HttpsUrl) {
    if ($HttpsUrl.Scheme -ne 'https' -or $HttpsUrl.UserInfo -or $HttpsUrl.Query -or $HttpsUrl.Fragment -or $HttpsUrl.AbsolutePath -ne '/') {
        throw 'Use the HTTPS origin of your Limo Play server.'
    }
    $server = $HttpsUrl.GetLeftPart([System.UriPartial]::Authority)
} else {
    if (-not $LanIp) {
        $addresses = @(Get-NetIPConfiguration | Where-Object {
            $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up'
        } | ForEach-Object { $_.IPv4Address.IPAddress } | Where-Object {
            $_ -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'
        } | Sort-Object -Unique)
        if ($addresses.Count -ne 1) {
            throw 'Could not select a single LAN address. Run ipconfig and pass -LanIp with the Wi-Fi IPv4 address.'
        }
        $LanIp = $addresses[0]
    }
    $ip = $null
    if (-not [System.Net.IPAddress]::TryParse($LanIp, [ref]$ip) -or $ip.ToString() -ne $LanIp -or
        $LanIp -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)') {
        throw 'Supply a private Wi-Fi IPv4 address.'
    }
    $server = 'http://{0}:8000' -f $LanIp
}

$health = Invoke-RestMethod -Uri "$server/health" -MaximumRedirection 0 -TimeoutSec 5
if ($health.status -ne 'ok' -or $health.service -ne 'Limo Play API') {
    throw 'Start the Limo Play Docker server before creating the pairing QR.'
}
try {
    $pairPage = Invoke-WebRequest -UseBasicParsing -Uri "$server/pair" -MaximumRedirection 0 -TimeoutSec 5
    if ($pairPage.StatusCode -ne 200 -or $pairPage.Content -notmatch 'limoplay://pair\?server=') {
        throw 'Unexpected pairing page.'
    }
} catch {
    throw 'The pairing page is unavailable. Rebuild the backend with docker compose up --build and retry.'
}
$qrFile = & node (Join-Path $PSScriptRoot 'New-PairingQr.cjs') $server
if ($LASTEXITCODE -ne 0) { throw 'Could not generate the QR. Run npm ci in mobile first.' }
Start-Process -FilePath $qrFile -ErrorAction Stop
