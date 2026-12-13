# Limo Play • Performance acceptance proposal

Use the Start command in README again after upgrading. Existing Grafana users press Enter. A new Start provisions Prometheus and the container metrics datasource. Use one test at a time.

```powershell
Invoke-LimoLab Test -Mode Constant -Users 5 -Seconds 30
Invoke-LimoLab Test -Mode Ramp -Users 25 -Seconds 60
Invoke-LimoLab Test -Mode Spike -Users 50 -Seconds 30
```

Seconds is the peak hold. Ramp (default) adds 30 s rising from one VU and 15 s falling to zero. Spike adds 10 s to reach up to five, 2 s to peak, 3 s back, 15 s recovery, 5 s down. Allow up to 25 s grace for four sequential 5 s requests and think time. The 2 s spike is intentionally shorter than the 5 s request timeout. Use Constant to compare steady loads. The run-wide gate includes ramp periods. A spike can hide a short outage in the aggregate.

Start with 5, 25, 50, 100. Only increase to 250, 500 and 1000 after three stable runs at the prior load. These are exploratory brackets, not demand estimates. Narrow the gap between last pass and first failure. Watch Docker Desktop as well as Grafana. Stop manually on low memory or an unresponsive laptop. k6 evaluates cumulative business errors from 10 s onwards, aborting at 5% or higher. This is a soft guard, not a host resource limiter. Profile errors fail even when overall errors stay low. Exit 99 indicates failed thresholds. Check for missing samples and interrupted iterations.

## Proposed interaction budgets

Following Nielsen's one-second interaction guideline and Google's user-centric SLO process, choose 1 s for common actions. Assume 200 ms for extra mobile network time and 100 ms for app rendering. Allocate 300 ms extra for playlist metadata or 1300 ms extra for search aggregation with loading feedback. These are initial design assumptions. The 700/1000/2000 ms values are HTTP budgets measured from k6, not evidence of phone performance. Percentiles of separate phases do not generally add. Instrument tap to usable content separately. Compare warm/cold cache, Wi-Fi/mobile, three repeated runs, p95/p99 and sample count. Aim for 1000 samples per route to see roughly 50 tail observations. Revisit assumptions with user feedback. k6 samples HTTP duration even for failed calls; read the error gate alongside latency.

Target fewer than one failed call per 100 and zero failed profile validations. Four calls at independent 1% error probability imply about 3.94% journeys with at least one failure. Measure whole journeys separately before promising session reliability. Abort threshold is five times the normal error budget to avoid prolonging severe failures.

## Resource dashboard

Run ID starts with mode and 12-character API container ID. Choose Docker ID separately and narrow the time range to that run. RX/TX in bytes/s and CPU use a 10 s rate window for 2 s samples. CPU 100% equals one logical core. RAM is working set. No data is unknown. Prometheus retains seven days. These collectors see Docker host counters across containers, including unrelated workloads. Local trusted laptop only. No Docker socket, privileged mode or host-facing metrics ports required. Docker Desktop Linux cgroups and eth interfaces assumed. Resource data and run history have different retention periods.

https://sre.google/workbook/implementing-slos/
https://www.nngroup.com/articles/response-times-3-important-limits/
https://grafana.com/docs/k6/latest/using-k6/thresholds/
