# FastAPI and desktop administration

Use Docker Desktop with Linux containers. Run commands from the repository root. For a classroom HTTP account demo only, add ALLOW_INSECURE_LAN_AUTH=true to backend/.env before startup. Use unique throwaway credentials on a trusted LAN. Disable this option after testing and recreate the API. Prefer HTTPS outside the lab.

```powershell
docker compose up -d --build --wait api
Invoke-RestMethod http://localhost:8000/health
docker compose exec api python -m app.manage_admin admin
ipconfig
```

Create the admin only once. Open http://localhost:8000/admin on the laptop. On the phone test http://LAN-IP:8000/health with the laptop Wi-Fi IPv4 address. Enter that server in Settings or follow the [QR guide](../README.md#step-3--pair-your-phone-with-docker-by-qr). Do not enter localhost on the phone.

## Review roles

- Guest: browse content without a Limo Play account.
- User: register in the mobile app, like a card, open Settings > Account > Favorites and choose a default publisher or category. Verify a second user has independent data.
- Admin: save a playlist rename as a draft. Refresh Music with filters cleared. The old name should remain. Preview, publish, refresh and verify. Restore the prior version and refresh again. New Releases is system-managed. Review CPU and request trends in System Health.

Open the [isolated lab](../performance/README.md) separately for Grafana. Its login differs from the app admin. Do not point test scripts at real accounts.

## Maintenance

Use docker compose logs --tail 80 api to diagnose failures. Use docker compose stop api to pause. Keep the limoplay-data volume for account and catalogue persistence. Review app/access.py, app/account_store.py, app/catalog_management.py, app/admin_web and tests/test_access.py. For local tests see [verification](../README.md#automated-verification).

## Video duration lookup

For the RSS video feed, the backend deduplicates missing video IDs per request and reuses known durations for up to six hours in a process-local cache of up to 2,048 IDs. Restarting clears RAM. A second cache in video-durations.sqlite3 on the API data volume retains ID and duration metadata for up to 30 days from the original lookup (existing seven-day entries receive a one-time 23-day extension), capped at 5,000 entries by least recent access. Expiry cleanup runs on startup, on writes and daily. Unresolved cards get up to three background retries with 2, 10 and 30 second delays. Reload the phone feed to see updates. In Admin > System Health, review coverage and disk hits or clear both layers. Clearing rows may leave reusable space inside the SQLite file. Removing the Docker volume destroys stored data including accounts. With a YouTube key, the backend requests up to 50 IDs per API call. Without a key, or for unresolved IDs, it checks watch-page metadata with up to eight concurrent probes per lookup. API-confirmed live and upcoming videos skip fallback.

The five-second enrichment budget applies to the duration step only. A partial response keeps the cards available for unfiltered browsing. Provider HTML changes, slow responses and unavailable metadata can reduce coverage. Never treat an unknown length as zero.

The historical report covers 39 backend tests. The video filter suite includes three additional cases in [test_video_durations.py](tests/test_video_durations.py) covering 60-card feeds with and without a simulated API key, batching, cache reuse, live and upcoming content, and failed probes. From the backend directory with test dependencies installed, run:

```powershell
python -m pytest tests/test_video_durations.py -q
```

YouTube HTTP 429 pauses watch-page probes for the numeric Retry-After interval (minimum 60 seconds, default 15 minutes). Admin shows the remaining wait.

### Concurrency and startup

SEARCH_CACHE_ENTRIES bounds the LRU to 512 keys by default (1–2048). This accommodates 300 distinct active terms with room for other categories. Measure memory and hit rates with real payloads before increasing it. SEARCH_CONCURRENCY defaults to 8 concurrent upstream search loads per API process (1–64). Duplicate keys share a load. Articles share an RSS snapshot. This is an initial tuning value, not a provider quota. A shared HTTP client closes at shutdown. WARM_FEED=true opts into background feed loading at startup. The default is cold. Pass environment variables into the API container to override settings.

The public catalogue snapshot is invalidated after local publish/restore and rechecked after 500 ms for other writers. SQLite uses a local writable directory with WAL and FULL synchronization. Keep the database and its sidecar files together and use a SQLite-aware backup. A dedicated worker queues session checks, profile reads and favorite writes. Transactions have exclusive access to the connection. No user profile or session is cached.

Favorite updates arriving within 2 ms share one commit in groups of up to 32. Account limits are evaluated separately. The response waits for the commit. A database error rolls back the batch. These limits bound group size and the collection interval, not the total queue latency.
