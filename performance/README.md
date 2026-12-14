# Limo Play performance lab

Run from the repository root in Windows PowerShell with Docker Desktop (Linux containers) and Git. Start the normal API separately to serve the Admin link. Rebuilding the normal API briefly interrupts traffic.

```powershell
docker compose up -d --build api
function Invoke-LimoLab { powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Performance.ps1 @args }
Invoke-LimoLab Start
Invoke-LimoLab Test -Users 5 -Seconds 30
Invoke-LimoLab Test -Users 25 -Seconds 60
Invoke-LimoLab Test -Users 50 -Seconds 60
Invoke-LimoLab Test -Users 100 -Seconds 60
```

On first Start, set a unique Grafana password (12+ characters). On later starts press Enter. Sign in as admin on http://localhost:3000/d/limo-load from the Docker laptop, or follow the link under Sức khỏe hệ thống in /admin. Grafana has a separate login. Keep this stack local. Docker administrators can inspect container environment variables.

Run sequentially. Each Test recreates the isolated API and test accounts. Do not run the old load suite simultaneously. Select one or more Run IDs in Grafana and zoom to the actual test interval for 1-second charts. IDs encode local date/time, commit, dirty working tree if applicable, users, seconds, upstream delay in ms and forced feed refresh (r1). Save the commit and local changes for reproducibility.

Each VU uses a separate seeded session. A cycle loads the feed, alternates search and playlist, likes one item, verifies the profile and sleeps 750 ms. External providers are simulated. Login, video delivery and phone rendering are excluded. Test at equal duration and delay, repeat three times. Stop increasing load if errors or latency exceed thresholds.

| Metric | Gate |
|---|---|
| Overall failed status or invalid response | below 1% |
| Profile failures including cross-user mismatch | zero |
| Feed, favorite, profile P95 | below 700 ms each |
| Playlist P95 | below 1000 ms |
| Search P95 | below 2000 ms |

Use k6 terminal thresholds for pass/fail. InfluxQL percentile rounding can differ from k6. A missing metric is not a pass. The setup request is excluded from custom metrics. For a deliberate slowdown run:

```powershell
Invoke-LimoLab Test -Users 25 -Seconds 60 -Delay 900 -RefreshFeed
Invoke-LimoLab Stop
```

A failed threshold gives a nonzero exit. Stop preserves named volumes. Avoid down -v and volume pruning. History is local and grows over time. No legacy JSON import. To troubleshoot run docker compose -p limoplay-load -f compose.load-test.yml ps or docker logs limoplay-load-grafana-1. Do not expose the fixture or InfluxDB publicly.

See [profiles, 1-1000 VUs, resource monitoring and threshold rationale](THRESHOLDS.md). Ramp is the default. Use -Mode Constant for the original fixed load.

### Reproduce a 300 VU comparison

Start the lab first. Run each line separately and save its run ID.

```powershell
Invoke-LimoLab Test -Mode Constant -Users 300 -Seconds 30 -Delay 15
Invoke-LimoLab Test -Mode Constant -Users 300 -Seconds 30 -Delay 15 -WarmFeed
Invoke-LimoLab Test -Mode Ramp -Users 300 -Seconds 60 -Delay 15
```

The first and third commands start with empty feed and search caches. The second requests the feed once before measurement and adds "-warmfeed" to the run ID. Search stays cold. Compare like for like. Ramp adds a 30 s climb and a 15 s descent. The five-second HTTP timeout and pass criteria apply to all profiles.

Grafana's Cache panel shows per-run Feed and Search hit/miss counts from the isolated API. A request served after waiting for another fill counts as a hit. Search misses count provider load attempts and feed misses count completed fills. Divide hits by hits plus misses per route. Warm-up is excluded. Setup and teardown probes affect HTTP totals only. Interrupted runs may lack the final cache snapshot. Repeated likes of identical metadata do not rewrite the same row. This workload measures a mix of first writes and repeat likes, not sustained unique writes.
