# Run Limo Play Streaming MVP

This guide describes the earlier SDK 57 increment. Follow the [current README](README.md) to run the SDK 58 app.

This is the implemented HLS + Trip Room demo, aligned to the core flows in the
Cloud Streaming Business Specification. Use the **Watch together** tab, then
**Join room** to test it. The app now defaults to independent personal playback;
see [NEXT_PHASE_STEP_BY_STEP.md](NEXT_PHASE_STEP_BY_STEP.md) for the latest guide.
The external-provider tab retains the previous YouTube/Spotify/VNExpress catalog.

## 1. Backend (PowerShell terminal A)

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\backend"
```

If `.venv` does not exist, create it once with the separate Python installation
already verified on this machine (not the Zephyr environment):

```powershell
& "C:\Users\Minh Truong\AppData\Local\Programs\Python\Python311\python.exe" -m venv .venv
```

Install and test:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q
```

Start the single-worker demo server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Keep terminal A open. `--no-access-log` keeps signed media credentials out of
access logs. Do not use `--workers 2`: room state and signing keys are in memory.
Avoid `--reload` during two-device tests; a reload resets every room and token.

Check these on the laptop:

- http://localhost:8000/api/v2/health : `mediaReady` must be `true`.
- http://localhost:8000/docs : interactive API contracts.
- http://localhost:8000/demo : browser room controller (video plays in Android).

Both original HLS demos are already included. No API keys, FFmpeg installation,
Spotify account, or external media download is needed for Trip Room playback.

## 2. Configure the Android device

Phone and laptop must use the same private Wi-Fi. Find the laptop Wi-Fi IPv4
address with `ipconfig`. Edit `mobile/.env`:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.10:8000
```

Replace the example IP with your laptop's IP. On an Android emulator use:

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

On the phone browser first open `http://YOUR_LAPTOP_IP:8000/api/v2/health`.
If unreachable, check the IP, same Wi-Fi, network isolation and Windows Firewall
permission for Python on the private network before starting Expo.

This URL controls both HTTP and WebSocket. There is no second WS environment
variable. Expo tunnel exposes Metro only; it does not expose the backend.

## 3. Mobile (PowerShell terminal B)

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\mobile"
npm ci
npm run typecheck
npx expo start --clear
```

Use an Android Expo Go version compatible with SDK 57, then scan the QR code.
The new native dependency is `expo-video`. Previously built APKs must be rebuilt;
Metro reload cannot add a native module to an old APK. `npm ci` installs the
version already pinned in package-lock.json; do not install random player packages.

The welcome screen now displays **Watch privately** and two demo streams. For
shared playback open **Watch together**, enter **LIMO-001** and press **Join room**.
A connection error shows the backend URL and Retry.

## 4. First playback test

1. Open **Watch together**, press **Join room**, then wait for **CONNECTED** and **1 connected devices**.
2. Select **Motion Lab**. The selected media is shared with the room, initially paused.
3. Press **Play room**. Video and a quiet test tone should play.
4. Press **Pause room**, **+10 seconds**, **-10 seconds**, then **Restart**.
5. Select **Color Journey** to test media switching.
6. Mute audio if desired. Mute is local; transport controls affect the whole room.

Use the controls below the player. Native transport controls are disabled so
changes always pass through server version checks. On seek, normal buffering is
expected. This is approximate synchronization, not frame-perfect broadcast.

## 5. Two-client test (one phone is enough)

1. Keep the phone in **LIMO-001**.
2. On the laptop open http://localhost:8000/demo and use the same room code.
3. Both views should show **2 devices** and the same version/item/state.
4. Press Play/Pause/Seek on the laptop. The phone player should follow.
5. Press Pause on the phone. The laptop should display `state: paused`.
6. Open a second browser tab or use a second Android device for another client.
7. Join **LIMO-002** in one client. It starts empty and does not control LIMO-001.

The browser page is a room controller, not a web HLS player. For visible video
on two screens, run the app on two Android devices/emulators.

## 6. Recovery and edge-case checklist

| Test | Expected result |
| --- | --- |
| Turn off phone Wi-Fi (and mobile data) | Connection eventually changes to reconnecting; room controls are disabled; player pauses |
| Restore Wi-Fi | Automatic reconnect and fresh snapshot; item, position and state match the room |
| Return app from background | Reconnect and resync; no background playback is configured |
| Stop backend with Ctrl+C | App retains last catalog/state and retries; no commands are queued offline |
| Restart backend | New device auth; room is empty because this demo uses in-memory storage |
| Different room codes | Playback commands are isolated |
| Rapid controls on two devices | Server rejects an outdated version and sends a fresh snapshot |
| Select YouTube/Spotify tab | Opens provider officially; not broadcast into Trip Room |
| Expired signed media URL | Backend returns 401; player refreshes URLs before expiry and has a Retry action |
| Missing media directory | Health reports mediaReady=false and catalog shows MEDIA MISSING |

Reconnect backoff starts at 1 second and caps at 8 seconds, with an 8-second HTTP
timeout and a 12-second WebSocket watchdog. Do not interpret the BS's proposed
5-second recovery target as a measured guarantee of this LAN demo.

## 7. APK

After changing the backend URL, rebuild the APK:

```powershell
cd mobile
npm run apk
```

This uses the existing EAS preview profile and requires an Expo account/network.
The LAN build plugin enables cleartext only when the configured endpoint is HTTP
on a private/loopback hostname. For cloud deployments set an HTTPS backend URL,
terminate WSS/TLS and rebuild. An APK does not include the Python server.

## Implemented and deferred

Implemented: device-token demo enrollment, channel/catalog API, 15-minute signed
HLS URLs for manifests and segments, two adaptive renditions, HLS player, shared
load/play/pause/seek, up to 8 connections per room, version conflict handling,
idempotent commands, presence, heartbeat snapshots, reconnect, media retry,
backend health, browser controller and automated backend tests.

Deferred from the full BS: operator approval/revocation, production identity and
rate limiting, persistent storage/Redis, CDN, upload/transcoding management,
licensed commercial catalog, host-only controls, durable offline cache,
production telemetry and measured performance/accessibility acceptance. Catalog
retention is in memory only; restarting the app while offline shows no catalog.

Do not publish open-demo enrollment as a production fleet service. Anyone who
can reach this LAN server can enroll and join any known room code. Tokens are
kept in client memory; signed media URLs are bearer capabilities, not DRM.

## Source map

- `backend/app/streaming.py`: auth, catalog, signed HLS and room service.
- `backend/app/room_console.html`: browser test controller.
- `backend/media`: synthetic HLS fixtures (180p/360p).
- `backend/scripts/generate_demo_media.py`: optional regeneration with FFmpeg.
- `backend/tests/test_streaming.py`: multi-client and media security tests.
- `backend/scripts/smoke_streaming.py`: optional live HTTP/WebSocket/FFmpeg test;
  run with `.\.venv\Scripts\python.exe scripts\smoke_streaming.py` while backend runs.
- `mobile/src/content/HubApp.tsx`: navigation, personal mode and Content Router.
- `mobile/src/streaming/TripRoomScreen.tsx`: optional shared room controls.
- `mobile/src/streaming/HlsPlayer.tsx`: native video and state reconciliation.
- `mobile/src/streaming/useTripRoom.ts`: auth, socket, reconnect and commands.
- `mobile/src/streaming/api.ts`: HTTP/WS endpoint configuration.

Official references: [Expo SDK 57 Video](https://docs.expo.dev/versions/v57.0.0/sdk/video/)
and [FastAPI WebSockets](https://fastapi.tiangolo.com/advanced/websockets/).

Dependency note: compatible npm patches were applied without `--force`. npm audit
still reports 5 high-severity findings in the Expo CLI dependency chain
(`node-forge`/`zod`). Do not run `npm audit fix --force`: its suggested downgrade
to Expo 44 breaks this SDK 57 project. Recheck with the next compatible Expo
release before production use.
