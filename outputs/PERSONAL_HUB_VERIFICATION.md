# Personal Hub increment verification

Date: 27 October 2026. Scope: independent HLS playback, pure provider routing,
official YouTube embedded player and explicit Trip Room Join/Leave.

## Verified

| Check | Result |
| --- | --- |
| Mobile TypeScript | Passed |
| Mobile logic/lifecycle tests | 8 passed |
| Backend tests | 12 passed; one upstream TestClient deprecation notice |
| SDK dependency alignment | `expo install --check`: up to date for SDK 57 |
| Android Metro/Hermes export | Passed; 622 modules, approximately 1.6 MB bundle |
| Git whitespace checks in mobile | Passed; Windows line-ending notices only |

Mobile tests cover official/deceptive YouTube URL parsing, provider routing,
safe external deep links, YouTube client identity and error messages, private
mode as the default, room component unmount on tab switch, no socket before
Join, socket closure on Leave, and two independent personal player instances.
Native modules are mocked in those tests.

Backend tests include a new case proving signed URLs requested by two devices
do not change an existing room's selected item, playback position or version.

## Device checks required

Native HLS controls, audio, fullscreen, app background behavior and actual
YouTube video playback must be checked on Android using
`NEXT_PHASE_STEP_BY_STEP.md`. No physical Android device was controlled during
this implementation. Hermes export is a JavaScript build check, not an APK.

YouTube uses the official IFrame API in a local WebView document. Its HTTPS
base URL derives from the installed app's identifier using expo-application.
Embedding remains subject to provider availability, video permissions, client
identity checks, device support and Internet connectivity. There is an explicit
official-app/browser fallback; arbitrary video embedding is not guaranteed.

## Boundaries

- Private HLS controls are local and do not create/publish WebSocket commands.
- Trip Room is optional and remains a single-worker, in-memory, all-members-
  can-control classroom demo, with 8 connections per room.
- Personal playback stops on tab switch. Durable resume/history/favorites are
  not implemented in this increment.
- Spotify and news retain official external routes; Spotify App Remote is not
  added here. No YouTube media is downloaded or proxied by the backend.
- Production auth, CDN, multi-worker state, host-only permissions and a measured
  500-concurrent-viewer target remain future work.
- react-test-renderer emits a deprecation notice. It is used only in dev tests.
- Dependency installation reported 4 high-severity findings in the existing
  dependency tree. An incompatible forced Expo downgrade was not applied.

Source entry points: `mobile/src/content/HubApp.tsx`, `router.ts`,
`PersonalHlsPlayer.tsx`, `YouTubePlayer.tsx`, `youtubeDocument.ts`, and
`mobile/src/streaming/TripRoomScreen.tsx` / `useTripRoom.ts`.
