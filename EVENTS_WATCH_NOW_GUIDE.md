# Browse Events → Watch Now

This guide describes the earlier SDK 57 increment. Follow the [current README](README.md) to run the SDK 58 app.

Implemented 30 October 2026. This increment adds a curated event directory and
official KICK playback to the existing Android app. The default tab is now
**Browse events**. Independent HLS, YouTube link opening, Discover and Trip Rooms
remain available in their tabs.

## 1. Initial researched catalog

| Item | Type | Sources | Status shown |
| --- | --- | --- | --- |
| European Pro League Dota 2 broadcasts | Channel directory, not a named match | epldota_en1 / epldota_en2 on KICK | Unverified |
| Worlds 2025 Swiss Stage Day 1 highlights | Archived video | YouTube hF9DtDcsR_A | Replay / highlights |
| Worlds 2025 Swiss Stage Day 2 highlights | Archived video | YouTube d9n2gc1xqvI | Replay / highlights |

Sources were found through public search/provider pages; their existence does
not guarantee current playback or embedding permission. No team names, start
times, scores or current LIVE matches were invented. EPL's indexed channel names
are `epldota_en1` and `epldota_en2`; these differ from the older channel slug in
the supplied Liquipedia URL. The app shows canonical provider names explicitly.

Public references:

- https://kick.com/epldota_en1/about
- https://kick.com/epldota_en2
- https://www.youtube.com/watch?v=hF9DtDcsR_A
- https://www.youtube.com/watch?v=d9n2gc1xqvI
- https://help.kick.com/en/articles/8010826-how-to-embed-your-kick-livestream

Search results/provider pages can be cached or outdated. They were not used as
evidence that a broadcast is currently live. In particular, a broadcaster's
online state is separate from whether a named match is in progress.

## 2. Restart backend to load the new routes

Stop the previous backend terminal with Ctrl+C, then:

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\backend"
.\.venv\Scripts\python.exe scripts\validate_events.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Expected validation: `Valid catalog: 3 events, 4 sources`.

On laptop open http://localhost:8000/api/v2/events. You should see three entries,
`mode: curated` and `automaticLiveDetection: false`. If this URL returns 404,
the old backend process is still running or was started from another project.

## 3. Configure your current Wi-Fi IP

Run `ipconfig` and choose the IPv4 under Wireless LAN adapter Wi-Fi. Last checked
IP was `10.128.22.97`; replace it if your current IP differs. Do not use the
VirtualBox/WSL adapter address.

Edit `mobile/.env`:

```dotenv
EXPO_PUBLIC_API_URL=http://10.128.22.97:8000
```

Open `http://YOUR_IP:8000/api/v2/events` in phone Chrome before starting Expo.
This proves phone-to-backend connectivity; laptop-only access is insufficient.

## 4. Restart Expo

Stop the old Expo terminal with Ctrl+C. Then in a new PowerShell terminal:

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\mobile"
$wifiIp = "10.128.22.97"
$env:EXPO_PUBLIC_API_URL = "http://${wifiIp}:8000"
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $wifiIp
npx expo start --go --clear
```

Close the old project in SDK 57 Expo Go, scan the new QR and wait for the update.
No new native dependency was added in this increment. Existing standalone APKs
still need a new build to include changed JavaScript and backend configuration.

## 5. Test Browse → Dota 2 → Watch now

1. App opens Browse events. Select Dota 2.
2. EPL's channel-directory card appears. It says STATUS UNVERIFIED.
3. Tap Watch now. The detail view lists two English KICK sources.
4. Tap Watch now · EPL English 1.
5. Use the official embedded player. The channel can be online, offline or
   inaccessible depending on KICK; the app does not fabricate a live result.
6. Try EPL English 2. Switching source unmounts the previous player.
7. Try Open KICK. It opens the canonical channel outside the embedded player.
8. Tap Back to events. The player is removed and stops.

There is no link entry in this workflow. The source targets already live in the
backend catalog. A channel card is deliberately not presented as a verified match.

KICK's embed uses `https://player.kick.com/CHANNEL?autoplay=false`. A successful
page load is not treated as proof that video is playing or that a channel is
live. No unofficial player-state bridge, source extraction or access-check
bypass is used. KICK may restrict WebViews; the external fallback remains visible.

## 6. Test League of Legends highlights

1. Back to events → League of Legends → Replays.
2. Select a Worlds 2025 highlight card.
3. Choose its YouTube source with Watch replay.
4. Tap Play within the official YouTube player.
5. If embedding fails, read the YouTube error and use Open YouTube.

The device gets video directly from YouTube. Backend supplies metadata only.
No current tournament schedule or YouTube-wide search is implied by these seeds.

## 7. Test filters and failure states

| Action | Expected result |
| --- | --- |
| All games / All statuses | Three researched catalog items |
| Dota 2 / Unverified | EPL channel directory |
| League of Legends / Replays | Two archived highlight videos |
| Search `day 1` | Day 1 highlight only |
| Live | Empty initially; no verified LIVE entry is in the seed catalog |
| Upcoming | Empty initially; no fabricated schedule |
| Unknown search text | Friendly empty-state panel |
| Pull to refresh | Catalog reloads from backend |
| Stop backend, refresh | Error + Retry; last loaded metadata remains visible in memory |
| Invalid JSON in catalog | Backend returns 503 and tells you to run validation |
| Background app / change tab | Embedded player unmounts/stops |

Playback is independent. Two devices may choose different events/sources. Browse
does not open or send commands to Trip Room. Shared HLS playback still requires
an explicit Join in Watch together.

## 8. Add or correct catalog data yourself

The editable file is `backend/app/event_catalog.json`. Back it up before editing.
There is no internet-exposed admin write endpoint. Use Notepad or VS Code:

```powershell
notepad "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\backend\app\event_catalog.json"
```

Each entry has an event ID, game (`dota2`/`lol`), title, tournament, optional teams,
kind (`match`/`channel`/`highlights`), status, reference URL, note and source list.

For each source supply:

| Field | YouTube | KICK |
| --- | --- | --- |
| provider | youtube | kick |
| target | 11-character video ID | Canonical channel slug |
| language | English / Vietnamese / etc. | English / Vietnamese / etc. |
| label | Human-readable source name | Human-readable source name |
| status | replay or unverified unless checked | unverified unless checked |

Example source object (a template, not a claim of a current broadcast):

```json
{
  "id": "my-youtube-source",
  "provider": "youtube",
  "target": "hF9DtDcsR_A",
  "language": "English",
  "label": "YouTube highlights",
  "status": "replay"
}
```

IDs must be unique. Targets are validated and official URLs are constructed by
the backend; arbitrary embed HTML or stream URLs are not accepted.

After editing:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\validate_events.py
```

Fix any validation error before refreshing the phone. The file reloads per API
request, so catalog-only edits do not need a server restart or APK rebuild.

## 9. Status accuracy

Event status and source status are separate. A live channel may be showing a
different match. Do not mark a match LIVE just because its scheduled time passed.

- Unknown: not currently verified.
- Upcoming: requires an explicit timezone-aware `startsAt`.
- Live: requires manual verification and timezone-aware `checkedAt`.
- Finished/replay: match finished or archived video, based on the curated record.
- Source live/offline assertions also require `checkedAt`.

LIVE/offline assertions older than 15 minutes (or future-dated checks) become
unknown/unverified in API responses. An upcoming start time in the past becomes
unknown, never automatically live. `checkedAt` is a manual evidence timestamp,
not a substitute for actual verification. `generatedAt` means catalog response
time, not a live-status check.

## 10. What is needed for fully automatic data?

For automatic match schedules/results you need an authorized esports data API
and its key/terms. For automatic channel status you need the corresponding
provider's official API or supported events. A metadata worker would refresh
and cache data at the permitted rate; phones would read our backend cache.

This increment intentionally does not claim those integrations are connected.
Liquipedia HTML pages are not scraped; LPDB access requires approval and its own
usage rules. Never paste secret API keys into chat or mobile EXPO_PUBLIC variables.
When an integration is selected, its secret belongs in backend `.env` only.

You do not need to supply links for the implemented first version. To tailor
the product, useful input is: preferred games, Vietnamese/English broadcasts,
favorite channels and desired content categories. For automatic data, approved
provider access and a decision about deployment are the remaining prerequisites.

## 11. Code and checks

- `backend/app/events.py`: catalog validation, canonical URLs, status freshness,
  list/detail endpoints, server-side filters.
- `backend/app/event_catalog.json`: persistent curated metadata.
- `mobile/src/content/BrowseScreen.tsx`: game/status/search filters and details.
- `mobile/src/content/events.ts`: pure filter/source-routing functions.
- `mobile/src/content/KickPlayer.tsx`: official KICK player and fallback.
- `mobile/src/content/HubApp.tsx`: navigation and selected provider player.

```powershell
cd mobile
npm test
npm run typecheck
cd ..\backend
.\.venv\Scripts\python.exe -m pytest -q
```

Tests use native mocks for UI logic. Real YouTube/KICK playback, provider access
checks and Android behavior still require the phone checks above.

Expected automated results for this increment: 11 mobile tests and 17 backend
tests pass. Android JavaScript/Hermes export was also verified; this is not a
standalone APK or a physical-device playback test.
