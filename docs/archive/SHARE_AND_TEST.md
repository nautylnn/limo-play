# Limo Play — source test package

Release date: **2 November 2026**. Start with this guide; earlier project guides
may show the author's old folder paths or Wi-Fi addresses.

This package contains the React Native/Expo app, FastAPI backend, event catalog,
automated tests, and two original 90-second HLS demo videos. It does not contain
an APK. Each tester runs the backend and Expo on **their own computer**, then
opens the app in Expo Go on their Android phone. The author's laptop is not
required. No YouTube or Spotify API credentials are required for the bundled
events, HLS videos, or Trip Room tests.

## 1. Before starting

Use a Windows computer and an Android phone connected to the **same private
Wi-Fi network**, with Internet access for installation and YouTube/KICK.

Install:

- **Python 3.11**, with the Windows Python launcher: [Python downloads](https://www.python.org/downloads/).
- **Node.js 24 LTS**: [Node.js downloads](https://nodejs.org/en/download).
- **Expo Go compatible with SDK 58** on Android. Select SDK 58 on the [Expo Go downloads page](https://expo.dev/go) if the store version is incompatible.

You do not need Android Studio, an Android emulator, ADB, or FFmpeg for this route.
The HLS files are included. Installation downloads Python/npm dependencies;
therefore this is not a fully offline installation package.

Extract the ZIP completely, for example to `C:\LimoPlayTest`. Do not run it inside
the ZIP viewer. Open PowerShell **in the extracted project folder**, where
`SHARE_AND_TEST.md`, `backend`, `mobile`, and `scripts` are visible:

```powershell
Set-Location 'C:\LimoPlayTest'
Get-ChildItem
```

Change the path above if you extracted elsewhere. All following commands run
from that project folder.

## 2. Install once

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Setup.ps1
```

This command creates **only this project's** `backend\.venv`, installs the tested
Python dependency snapshot and npm lockfile, copies blank environment templates
if needed, and validates the event catalog. It does not activate or modify any
other Python environment. The execution-policy option applies only to this
PowerShell process; it does not change your machine's saved policy.

If Python 3.11 is installed without the launcher, pass its actual executable:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Setup.ps1 -PythonExe 'C:\Path\To\Python311\python.exe'
```

Wait for `Setup complete`. Run setup again only when you need to reinstall
dependencies. API secrets are optional and belong only in `backend\.env`.

## 3. Terminal 1 — start the backend

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
```

Keep this terminal open. Successful startup says `Application startup complete`.
On the computer, open:

- Health: `http://127.0.0.1:8000/api/v2/health` — expect `mediaReady: true`.
- Events: `http://127.0.0.1:8000/api/v2/events` — expect three initial events.
- API documentation: `http://127.0.0.1:8000/docs`.

`0.0.0.0` is the listening address; do not enter it as the phone's server address.

## 4. Find your computer's Wi-Fi IPv4 address

Open **a second PowerShell terminal** in the same extracted project folder:

```powershell
ipconfig
```

Find the **IPv4 Address** under the active Wi-Fi adapter, for example
`192.168.1.25`. Use your own address. Do not select a VPN/virtual adapter,
`127.0.0.1`, `0.0.0.0`, or the emulator address `10.0.2.2`.

On the phone's Chrome browser, open (substitute your address):

```text
http://192.168.1.25:8000/api/v2/health
```

Continue when the phone can read the JSON. If Windows asks about network access,
allow Python/Node on your trusted private network. Keep both devices on the same
network; guest/campus networks may prevent communication between devices. A
private hotspot can be used instead if it permits communication between clients.

## 5. Terminal 2 — start the mobile app

Substitute the same Wi-Fi IPv4 address:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Mobile.ps1 -LanIp 192.168.1.25
```

This sets both the backend address (port 8000) and Expo's advertised host, then
starts Expo Go mode with a cleared cache. It does not reuse the author's IP.
Keep this terminal open too. In **Expo Go on Android**, select **Scan QR code**
and scan the QR code from this terminal. Do not press `a`; that opens an emulator.

Expo normally uses port 8081 for the app bundle; port 8000 is the backend.
Once the app opens, check that its Connection address matches your computer's IP.
If you change Wi-Fi, stop Terminal 2 with Ctrl+C, find the new IPv4 address, and
rerun this command with the new `-LanIp`. Close the old phone session and scan
the new QR code. The setup step does not need to be repeated.

## 6. Test checklist

Record PASS/FAIL and what happened for each row. Provider playback depends on
the source's availability and embedding restrictions; distinguish a provider
restriction from an app navigation or backend failure.

| Test | Steps | Expected result |
| --- | --- | --- |
| Backend | Open `/api/v2/health` on the phone | JSON loads and `mediaReady` is `true` |
| Event directory | Open Browse events; choose Dota 2 | EPL broadcast entry appears |
| Watch now | Open that entry; select English source 1 or 2 | Official KICK player opens; retry/external fallback remains available |
| YouTube replay | Choose LoL, open a Worlds 2025 highlight, select its source | Official YouTube player opens; unavailable/restricted sources show a recoverable state |
| Honest status | Select Live, then Upcoming | Initial catalog is empty in these filters; channels are not falsely labelled LIVE |
| Empty/search | Search a string with no matches; clear it | Empty state appears; entries return after clearing |
| Personal HLS | Watch privately → select either demo; play/pause/seek | Included demo video plays with independent controls |
| Room connection | Watch together → Join room | Connected state and room snapshot appear |
| Two clients | Two phones scan the same Expo QR; both join the same room code; load a demo and play/pause/seek | Both clients receive the shared playback state |
| Independence | Phone A watches privately; phone B changes a Trip Room | A's personal player is unaffected |
| Recovery | Stop the backend briefly, observe errors, restart it, then Retry/Reconnect or rejoin | Error is visible; the user can recover; room state resets after restart |
| Discover | Open retained Spotify/news cards | Official destination opens through the available app/browser |

Both phones must use **the same backend** for the shared-room test. Two testers
running separate backends have separate rooms even if they type the same code.
The computer browser at `http://127.0.0.1:8000/demo` can act as an additional
room controller, but it does not replace a physical-device playback test.

## 7. Common problems

| Symptom | What to check |
| --- | --- |
| Setup cannot find Python | Install Python 3.11 or pass its full executable path; do not select an unrelated Zephyr environment |
| Dependency download fails | Internet, proxy and the first installation error; retry setup after fixing it |
| Port 8000 already in use | Stop the previous backend you started with Ctrl+C; do not launch duplicate instances |
| Phone cannot open health JSON | Backend running, correct Wi-Fi IPv4, same network, Windows private-network permission, router client isolation |
| QR opens but requests time out | Backend port 8000 must be reachable separately from Expo; restart Start-Mobile with the right `-LanIp` |
| QR itself does not connect | Expo terminal running, Node network access, matching SDK 58 Expo Go, same network |
| Always reconnecting | Backend reachable, correct Connection address, Join pressed, single backend worker; rejoin after a restart |
| YouTube/KICK blocks a video | Try the official external fallback and another source; some sources restrict embedding or are offline |

An Expo tunnel forwards Expo's development server; it does **not** automatically
make this local backend reachable. This package's supported quick-start is LAN
testing. Testing from unrelated networks requires a separately reachable backend
and a configured app address.

## 8. Optional automated checks

From the extracted project root after setup:

```powershell
Push-Location .\backend
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe .\scripts\validate_events.py
Pop-Location
Push-Location .\mobile
npm.cmd run typecheck
npm.cmd test
Pop-Location
```

Expected release baseline: 17 backend tests, 11 mobile tests, valid catalog with
3 events/4 sources, and a successful TypeScript check. These automated tests do
not prove playback on every physical device or provider.

## 9. Scope of this test release

- Event data is curated. There is no automatic real-time match/live detection.
- KICK channels begin unverified; the included LoL highlights are historical
  replays. The app uses official provider players, not a laptop screen relay.
- HLS demos are local synthetic content. Shared rooms control these demos;
  YouTube/KICK playback is not synchronized through Trip Room.
- Trip Room is a single-worker, in-memory classroom MVP (up to 8 connected
  clients per room). Restarting the backend clears rooms and invalidates tokens.
  This is not a tested deployment for 500 users or a public production service.
- Spotify/news retain their existing external-app/browser flow. Provider keys
  enable optional metadata; no personal Spotify login is included in the ZIP.
- Secrets, `node_modules`, `.venv`, Git history, caches, and prior build outputs
  are excluded. Setup recreates local installation folders on the recipient's PC.

## 10. Send useful feedback

Copy `TEST_FEEDBACK_TEMPLATE.md`, fill in the phone model, Android/Expo Go
versions, steps, expected/actual behavior, and a screenshot of any visible error.
Do not send API keys, device access tokens, or signed media URLs.

Reference: [Expo's development-server and same-Wi-Fi instructions](https://docs.expo.dev/get-started/start-developing/).
