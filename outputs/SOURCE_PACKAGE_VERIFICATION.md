# Source package verification — 2 November 2026

Distribution: portable source ZIP for Windows + Android / Expo Go SDK 57.
Entry point: `SHARE_AND_TEST.md`.

## Checks before packaging

- Backend: 17 tests passed.
- Mobile: 11 tests passed.
- TypeScript: `npm run typecheck` passed.
- Event catalog: 3 events, 4 sources; validator passed.
- Python dependency environment: `pip check` passed. Exact installed versions
  are recorded in `backend/requirements-tested.txt` for Python 3.11.
- PowerShell launch scripts passed syntax parsing.
- A separately extracted copy successfully ran `Setup.ps1` using Windows
  PowerShell 5.1, an explicit Python 3.11 executable, a fresh local virtual
  environment, and `npm ci` (476 packages installed). The extracted copy then
  passed all 17 backend tests, all 11 mobile tests, and TypeScript checking using
  its own newly installed dependencies.
- The mobile launch script rejected a loopback address under Windows PowerShell
  5.1, preventing that address from being used as the phone's backend host.
- Source ZIP uses explicit allowed paths and extensions. It excludes actual
  `.env` files, Python/npm installations, caches, Git history, signing material,
  working renders, and previous build outputs.
- The packager rereads the ZIP, checks CRCs and each file's SHA-256, and verifies
  that every referenced bundled HLS playlist/segment is present. It emits a
  SHA-256 checksum alongside the ZIP and a file manifest inside it.

## Limits

Automated checks do not establish current availability of YouTube/KICK sources
or successful playback on the recipient's phone. Testers must complete the
physical-device checklist. This release is source code, not an APK, a deployed
backend, or an offline dependency installer. Native Android export was checked
in the preceding event-directory increment; no app player code changed during
this packaging task.

Harmless upstream deprecation warnings were emitted by Starlette's HTTPX test
client and React's test renderer. All tests completed successfully.

`npm ci` also reported 14 dependency audit advisories (2 low, 9 moderate, 3 high)
in the locked dependency tree. This packaging task preserves the existing
dependency lockfile; it does not apply forced upgrades or claim security
certification for a public deployment.
