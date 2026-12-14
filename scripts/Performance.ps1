param(
 [ValidateSet('Start','Test','Stop')][string]$Action='Start',
 [ValidateRange(1,1000)][int]$Users=10,
 [ValidateRange(15,300)][int]$Seconds=30,
 [ValidateRange(0,4000)][int]$Delay=15,
 [ValidateSet('Constant','Ramp','Spike')][string]$Mode='Ramp',
 [switch]$WarmFeed,
 [switch]$RefreshFeed
)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
$oldPassword=$env:LP_GRAFANA_PASSWORD
$oldDelay=$env:LOAD_PROVIDER_DELAY_MS
try {
 $env:LP_GRAFANA_PASSWORD=[guid]::NewGuid().ToString('N')
 $env:LOAD_PROVIDER_DELAY_MS="$Delay"
 $stack=@('compose','-p','limoplay-load','-f','compose.load-test.yml','-f','compose.performance.yml')
 if($Action -eq 'Stop'){docker @stack down; if($LASTEXITCODE){throw 'Stop failed'}; return}
 if($Action -eq 'Start'){
   $secret=Read-Host 'Grafana admin password (first start only, 12+ characters, Enter if already configured)' -AsSecureString
   if($secret.Length -ge 12){$env:LP_GRAFANA_PASSWORD=[System.Net.NetworkCredential]::new('admin',$secret).Password}
   elseif($secret.Length -or !(docker volume ls -q --filter name=^limoplay-load_performance-ui$)){throw 'Use 12+ characters on first start'}
   docker @stack up -d --wait influx grafana prometheus networkstats cadvisor
   if($LASTEXITCODE){throw 'Dashboard startup failed'}
   Write-Host 'http://localhost:3000/d/limo-load'
   return
 }
 if(!(docker @stack ps --status running -q prometheus) -or !(docker @stack ps --status running -q influx)){throw 'Run Start first'}
 docker @stack up -d --build --force-recreate --wait api
 if($LASTEXITCODE){throw 'Test API startup failed'}
 $rev=git rev-parse --short HEAD
 if((git status --porcelain)){$rev="$rev-dirty"}
 $refresh=[int]$RefreshFeed.IsPresent
 $apiId=(docker @stack ps -q api).Substring(0,12)
 $run="$Mode-$apiId-$(Get-Date -Format yyyyMMdd-HHmmss)-$rev-${Users}vu-${Seconds}s-${Delay}ms-r$refresh"
 if($WarmFeed){$run+="-warmfeed"}
 docker @stack ps --format 'table {{.Service}}\t{{.ID}}'
 Write-Host "Run ID $run"
 docker @stack run --rm --no-deps -e "WARM_FEED=$([int]$WarmFeed.IsPresent)" -e "MODE=$Mode" -e "USERS=$Users" -e "SECONDS_TEST=$Seconds" -e "DELAY=$Delay" -e "REFRESH=$refresh" -e "RUN_ID=$run" k6
 if($LASTEXITCODE){throw "k6 exit $LASTEXITCODE - review thresholds and logs for $run"}
} finally {
 $env:LP_GRAFANA_PASSWORD=$oldPassword
 $env:LOAD_PROVIDER_DELAY_MS=$oldDelay
 Pop-Location
}
