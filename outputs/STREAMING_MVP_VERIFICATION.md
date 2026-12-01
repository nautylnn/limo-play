# Limo Play Streaming MVP verification

Verified on 26 October 2026 with Node 24.15.0 and Python 3.11.4 in the project's
own backend `.venv`. Zephyr's interpreter was not used.

| Check | Result |
| --- | --- |
| `python -m pytest -q` | 11 passed; one upstream TestClient deprecation warning |
| `npm run typecheck` | Passed |
| `npx expo install --check` | Dependencies are up to date for SDK 57 |
| Android Metro/Hermes export | Passed, 606 modules, 1.5 MB bytecode bundle |
| Android prebuild | Passed; native manifest has landscape and LAN cleartext configuration |
| Live HLS origin | Master, both variants, and signed segments returned successfully |
| FFmpeg actual decode through HTTP | Passed for both 180p and 360p |
| Two live WebSocket connections | Load, Play, Seek and Pause returned identical snapshots |
| Browser controller UI | Two tabs displayed 2 members, matching version 4 and paused position 20000 ms |

Automated backend coverage includes authentication, catalog, signed manifests
and segments, expired/tampered media tokens, cross-asset access, path traversal,
room-code validation, two-client updates, reconnect snapshots, idempotency,
version conflicts, invalid commands, room isolation and invalid WebSocket auth.

The temporary verification server used 127.0.0.1:8765. Normal usage uses port 8000
as described in `RUN_STREAMING_MVP.md`.

## Not yet verified on hardware

No Android device/emulator was available for an interactive native playback test.
Android compilation to APK and physical-device playback/audio, Wi-Fi recovery,
background lifecycle, accessibility and latency still need the manual checks in
the run guide. A successful JavaScript/Hermes export is not an APK build.

## Known implementation limits

- This is a LAN demo with open device enrollment, in-memory rooms and one worker.
- Server restart resets room state and signing keys; clients re-enroll on retry.
- Local signed media delivery stands in for the BS's production CDN.
- Video synchronization uses periodic snapshots and seeks when drift exceeds
  1.25 seconds. It is not frame accurate.
- Catalog is retained in memory only, not in durable offline storage.
- npm audit still reports 5 high findings in the Expo CLI dependency chain after
  compatible patches; the incompatible suggested Expo 44 downgrade was not used.
- YouTube/Spotify/VNExpress remain independent official-provider handoffs.

See `RUN_STREAMING_MVP.md` for setup and acceptance tests.
