# Limo Play — Personal Playback and Provider Routing

This guide describes the earlier SDK 57 increment. Follow the [current README](README.md) to run the SDK 58 app.

This guide explains the next implemented increment after the shared HLS demo.
Read a step, perform it, and compare your result with the expected result before
moving on. The project is already created; do not create another Expo project.

## 1. What changed

The app now has four tabs:

| Tab | Purpose | Playback control belongs to |
| --- | --- | --- |
| Watch privately | Native player for Limo Play HLS media | This device only |
| YouTube | Official embedded YouTube player; paste a video link | This device only |
| Discover | Existing YouTube, Spotify and VNExpress catalog | Each official integration |
| Watch together | Optional Trip Room for Limo Play HLS media | Everyone in that demo room |

The default is Watch privately. Opening the app does not join a room or open a
WebSocket. Opening Watch together also does not join until you press Join room.
Changing to another tab disconnects your room socket and unmounts its player.

This increment includes personal playback, provider routing, YouTube embedding,
fallback behavior and test coverage. Host-only controls, saved history/favorites,
database/CDN deployment and 500-user load testing remain later increments.

## 2. Before starting

- Use Android and an Expo Go build compatible with SDK 57.
- Phone and laptop must be on the same Wi-Fi for the backend's HLS media.
- YouTube requires Internet access on the phone; LAN access alone is insufficient.
- New dependencies (`react-native-webview` and `expo-application`) are installed
  and pinned. If you obtain a fresh copy, run `npm ci` in `mobile`.
- Rebuild older standalone APKs before testing these changes. Updating JavaScript
  cannot add new native modules to an APK. Matching SDK 57 Expo Go includes them.

## 3. Start backend — terminal A

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Expected: `Application startup complete.` Keep this terminal open.
If backend is already running, leave it running; no backend API implementation
change is required for personal playback.

Open http://localhost:8000/api/v2/health on the laptop. Expected: `mediaReady: true`.
The server uses one process and in-memory rooms. Restart resets rooms and tokens.

**Understand:** backend makes approved HLS assets available through signed HTTP
URLs. It does not open a video window or render YouTube on the laptop.

## 4. Verify the phone endpoint

Find the current laptop Wi-Fi IPv4 with `ipconfig`. Do not use VirtualBox/WSL IPs.
The last verified configuration was `10.10.200.12`; it can change with Wi-Fi/DHCP.

On phone Chrome open:

```text
http://YOUR_LAPTOP_IP:8000/api/v2/health
```

Expected: JSON with `mediaReady: true`. If it does not open, fix LAN connectivity
before debugging React code. Do not enter `0.0.0.0` or `localhost` on the phone.

Edit `mobile/.env` to match:

```dotenv
EXPO_PUBLIC_API_URL=http://10.10.200.12:8000
```

Replace the example IP when needed. The Android emulator uses `10.0.2.2` instead.

## 5. Start mobile — terminal B

```powershell
cd "C:\Users\Minh Truong\Documents\Codex\2026-09-10\h-y-t-o-1-mvp\mobile"
npm run typecheck
npm test
```

Expected: no TypeScript errors, and 8 passing mobile tests. The test-renderer
deprecation notice is a tool warning, not a failed test.

Stop the old Metro terminal with Ctrl+C first, then run (use your current IP):

```powershell
$env:EXPO_PUBLIC_API_URL="http://10.10.200.12:8000"
$env:REACT_NATIVE_PACKAGER_HOSTNAME="10.10.200.12"
npx expo start --go --clear
```

Close the previous project inside Expo Go and scan the new QR. The session
environment variables explicitly match the saved `.env`; an old terminal can
otherwise keep an earlier value. Later IP changes require updating both.

Expected: header `LIMO PLAY / HUB`, default tab `Watch privately`, and two Limo
Originals. The diagnostic panel shows the actual backend URL loaded by the app.
If you still see only `LIMO PLAY / LIVE`, the phone loaded the previous bundle.

## 6. Test personal HLS playback

1. In Watch privately select Motion Lab.
2. Wait for the video to load. It starts paused; press Play.
3. Try Pause, +10 seconds, -10 seconds and Restart.
4. Use the native seek bar/fullscreen controls if desired.
5. Select Color Journey. The previous native player is released and the new item
   starts paused.

Expected: synthetic video and quiet test audio. The label says `PERSONAL
PLAYBACK`. Controls affect this player only. No room is required.

**Understand:** selecting an item runs `routeContent`. The HLS route mounts
`PersonalHlsPlayer`. It requests a signed URL, then `expo-video` reads HLS
playlists and segments from the backend. Play/Pause/Seek modify the local player;
they do not call `room.command`.

Changing tabs stops the player. Returning keeps the selected item but creates a
new paused player from the beginning. Persistent resume/history is not part of
this increment. Backgrounding the app pauses personal HLS.

## 7. Prove independence with one phone and a laptop

1. On the laptop open http://localhost:8000/demo. It auto-joins LIMO-001.
2. Select Motion Lab in the controller and leave it paused. Record its `version`,
   `itemId` and `positionMs`.
3. On the phone stay in Watch privately. Select Color Journey and press Play.
4. Pause and seek on the phone several times.

Expected: the laptop room remains paused on Motion Lab with the recorded version
and position. `serverTimestamp` can change because it is a heartbeat. The phone
does not count as another room member while watching privately.

Optional: repeat on two phones. Phone A may play Motion Lab while phone B pauses
Color Journey at a different position. No second backend server is needed.

**Review question:** why is the room version unchanged? Because personal controls
never publish room events. Both clients can request different HLS segments from
the same asset server without sharing their player positions.

## 8. Test explicit Join and Leave

1. On the phone open Watch together.
2. Confirm `NOT JOINED`. The laptop controller still has one member.
3. Enter LIMO-001 and press Join room.
4. Wait for CONNECTED. Both views should show two members and the same snapshot.
5. Use the laptop or phone room controls. The phone room player follows.
6. Press Leave room. The phone shows NOT JOINED, releases the player and closes
   the socket. The laptop member count returns to one (allow a short delay).
7. Join again, then switch to Watch privately. This also leaves the room.

Expected: shared controls work only while joined. Leaving one device does not
pause the entire room for the remaining members.

**Understand:** `useTripRoom(roomId, enabled)` skips auth/socket setup while
disabled. Cleanup closes the socket on Leave or tab unmount. This demo still
lets every joined member control playback; host-only authorization is deferred.

## 9. Test YouTube without restreaming it

1. Open the YouTube tab.
2. Press Try official API sample, or paste a real YouTube video link and press
   Open video. Supported forms: watch?v=, youtu.be, shorts/, live/, embed/, or an
   11-character video ID. Use HTTPS links.
3. Tap the Play control inside YouTube's player. There is no forced autoplay.
4. Try the player's normal controls. Playback is independent of Trip Rooms.
5. Use Open YouTube to test the official-app/browser fallback at any time.
6. Try an invalid input, such as `https://example.com/video`.

Expected: valid links route to the official YouTube IFrame player. Invalid input
shows a readable error. YouTube's original controls, branding and ads remain.
No YouTube Data API key is needed to open a known video ID. This is link opening,
not a newly implemented global YouTube search feature.

**Understand:** `youtubeDocument` builds fixed local HTML using the official
IFrame API. WebView uses the installed app identifier as an HTTPS base URL for
YouTube's client-identity requirements. In Expo Go this is the Expo Go package;
in the standalone APK it is your app package. The phone downloads the YouTube
media directly. The laptop is not downloading, converting or relaying it as HLS.

Some videos cannot be embedded, require age/account checks, are region restricted
or are removed. The error message and official fallback are part of this flow.

| YouTube error | Meaning / action |
| --- | --- |
| 100 | Private, removed or unavailable video; choose another or open YouTube |
| 101 / 150 | Owner disabled embedding; use Open YouTube |
| 153 | App identity/Referer rejected; test the standalone APK or use Open YouTube |
| 5 | Embedded playback/device error; retry or use the official app |
| Loading never finishes | Check phone Internet; use Retry or Open YouTube |

Do not remove verification, spoof another app identity, extract media URLs or
disable ads to bypass these errors. An unavailable embed is not a backend HLS
failure. Backgrounding the app unmounts the YouTube WebView; returning loads it
again without background playback.

## 10. Test the Content Router through Discover

Open Discover, then choose cards:

| Card | Expected destination |
| --- | --- |
| YouTube | YouTube tab with the selected video |
| Spotify | Official Spotify app when available, otherwise Spotify web |
| VNExpress | Publisher article in the browser/custom tab |

YouTube cards now go through the same router as a pasted video link. Spotify
audio is not extracted into the HLS player. News links remain on the publisher.
The Discover catalog can display DEMO when provider credentials are absent or a
provider fails; that does not determine whether personal HLS is working.

On Watch privately/YouTube, the diagnostic panel describes the last routing
decision. HLS supports a separate Trip Room; YouTube/Spotify/news do not join
the demo room automatically.

## 11. Read the implementation in this order

1. `mobile/App.tsx`: mounts HubApp and passes Discover card selections to it.
2. `mobile/src/content/HubApp.tsx`: default tab, selected content and navigation.
3. `mobile/src/content/router.ts`: pure provider decision and URL validation.
4. `mobile/src/content/usePersonalCatalog.ts`: auth/catalog fetch; no WebSocket.
5. `mobile/src/content/PersonalHlsPlayer.tsx`: local native playback.
6. `mobile/src/content/YouTubePlayer.tsx` and `youtubeDocument.ts`: official embed,
   app identity, bridge messages and fallback.
7. `mobile/src/streaming/TripRoomScreen.tsx`: explicit Join/Leave UI.
8. `mobile/src/streaming/useTripRoom.ts`: enabled flag, socket setup and cleanup.
9. `backend/app/streaming.py`: signed HLS origin and authoritative room state.

Try explaining these three flows out loud:

```text
Personal: card → router → local HLS player → signed HTTP media
YouTube: link/card → router → official embedded player → YouTube
Together: Join → auth + WebSocket → snapshot → shared HLS player
```

If you can identify where a local player property changes versus where a room
command is sent, you understand the key separation in this increment.

## 12. Automated checks and remaining work

```powershell
cd mobile
npm test
npm run typecheck

cd ..\backend
.\.venv\Scripts\python.exe -m pytest -q
```

Expected: 8 mobile tests and 12 backend tests. Mobile tests mock native modules
and verify URL validation/routing, player independence and socket lifecycle.
They cannot prove device video decoding or YouTube availability. Those require
the manual steps above. Backend tests include a personal-media isolation case.

This is still a LAN classroom MVP: open demo enrollment, in-memory sessions,
8 clients per room, no durable history, no production CDN, and no 500-concurrent-
viewer performance claim. The next meaningful increments are persistence,
host-only room permissions and a cloud deployment with measured load tests.

References:

- https://docs.expo.dev/versions/v57.0.0/sdk/webview/
- https://developers.google.com/youtube/iframe_api_reference
- https://developers.google.com/youtube/terms/required-minimum-functionality
