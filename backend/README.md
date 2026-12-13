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
