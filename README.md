# Limo Play

Limo Play is an Android passenger entertainment hub built with **Expo (React Native)** and a **FastAPI + Docker** backend. It opens on **Discover** and includes dedicated **News (VnExpress, Thanh Niên, Tuổi Trẻ)**, **Music (YouTube Music)**, **Video (YouTube)**, and **Game (Quick Blocks)** tabs.

## Lecturer handoff · 14 December 2026

**Start with the [step-by-step setup guide](HOW_TO_SETUP.md) or [download the eight-page PDF](docs/HOW_TO_SETUP.pdf).** The classroom APK is supplied separately as `LimoPlay-1.0.3-arm64.apk` (version 1.0.3, code 4, Android debug signing certificate). No Expo Go or Metro is required. To build from a clone see [Android build](#building-the-android-apk).

| Review path | Required setup | Expected outcome |
|---|---|---|
| Guest | Install APK on an ARM64 phone | Browse online media and play Quick Blocks locally |
| User | Connect APK to a reachable backend and register in Settings | Save favourites and choose default categories |
| Admin | Start the same backend, provision an admin and open [the console](http://localhost:8000/admin) | Draft, preview, publish, restore and diagnose |
| Offline design review | Download [Prototype.html](docs/Prototype.html) and open locally | Simulated screens and data, no credentials needed |

From the folder containing `docker-compose.yml`, with Docker Desktop running in Linux container mode:

```powershell
docker compose up -d --build --wait api
Invoke-RestMethod http://localhost:8000/health
docker compose exec api python -m app.manage_admin lecturer_admin
```

Create the administrator only once per volume. Use HTTPS for account operations. For an isolated classroom LAN, follow **sections 2–4 of the setup guide before signing in**. Docker bridge traffic may require the explicit demo setting even if the laptop opens localhost. Never expose demo HTTP authentication to a public network. On the phone enter the laptop's address, not localhost. The QR is optional.

### Reports and evidence

- [Assignment 01 · original v5 specification](docs/Assignment-01.pdf) — 49 pages, compiled from [the archived A01 source](docs/Assignment-01-LaTeX.zip). The original prototype is included in that source package.
- [Assignment 02 · revised specification and implementation](docs/LimoPlay-Final.pdf) — 73 pages. Roles pp. 17–22, Android pp. 23–28, architecture pp. 29–34, APIs pp. 35–40, UX pp. 41–60, traceability pp. 61–65, results pp. 68–69, AI declaration p. 70 and A01 → A02 changes pp. 71–73.
- [Mobile](mobile/README.md) · [Backend and Admin](backend/README.md) · [Load lab](performance/README.md) · [Test rationale](performance/THRESHOLDS.md)

**Verification.** Code snapshot [c503577](https://github.com/nautylnn/limo-play/commit/c503577) passed TypeScript checking, 33 mobile tests and 52 backend tests. The earlier assessment in section 12 used 39 backend tests. That historical 500-VU attempt stopped early with 524 failed requests out of 10,084. The newer concurrency changes have not established sustained capacity.

**Rebuild the report.** Extract the [A02 LaTeX source](docs/LimoPlay-Final-LaTeX.zip), open PowerShell in that folder and run the commands below with pdfLaTeX and TikZ installed. Keep Prototype.html beside the resulting PDF.


```powershell
1..3 | ForEach-Object {
    pdflatex -interaction=nonstopmode -halt-on-error main.tex
    if ($LASTEXITCODE -ne 0) { throw "See main.log" }
}
```

The output is `main.pdf`.

APK SHA-256: `BEFB14E69F85977F4F02481AC90B1157E9762DB64FEE978C1AFA368BF0FF7736`

### Key Features

- **Figma-Aligned Dark & Light UI:** `#18191a` / `#242526` dark mode and `#f0f2f5` / `#ffffff` light mode with `#c6f36c` lime accents, Dark/Light/System theme persistence, and **Vietnamese / English** language switching. Native websites respect each provider's own theme (e.g., news sites remain light; YouTube syncs with the app's Dark/Light setting).
- **Branded Dark Launch & Loading Screen:** Opens on a `#18191a` splash and loading screen while initial content loads (no white flash).
- **Up to 30 News Articles (3 Top Homepage Stories + 27 Newest):** Combines the lead story from VnExpress, Thanh Niên, and Tuổi Trẻ homepages with the newest RSS articles, refreshed every **5 minutes** (`300s`), with Docker-estimated reading times.
- **YouTube video feed:** News, Esports and Sports are default categories. Administrators can publish additional categories and channels. [Verify video time filters](#video-time-filters).
- **YouTube Music Charts, In-App Player & New Releases (12-Hour Reset):** Features **Daily Top 100 Global** and **Daily Top 100 Vietnam** at the top (tapping either can load up to 100 ranked `#1–#100` songs in rank order without extra unrelated videos) plus live **New Releases** from `music.youtube.com/new_releases`, refreshed every **12 hours** (`43200s`). Tapping any song plays it directly inside the app via the embedded official YouTube player with **Previous / Next** and auto-advance controls (plus one-tap **Play on in-app YT Music** fallback for label-restricted tracks).
- **3 / 5 / 10-Minute Time Filter:** Filter Discover and category lists to fit short trips.
- **Instant Website Search Popup:** Searching in News, Music, or Video pops open the corresponding provider search page inside the unified in-app browser (or external app).
- **Unified In-App Browser with Remembered Sign-In:** Opens VnExpress, Thanh Niên, Tuổi Trẻ, YouTube, and YouTube Music inside Limo Play's embedded WebView by default (including article **Read original**) with persistent cookies and storage so account logins are remembered across sessions.
- **OS-Style Launcher & Open-Mode Switch:** Quick-launch icons at the top of **Discover** and below each category's list let you jump directly to VnExpress, Thanh Niên, Tuổi Trẻ, YouTube, or YouTube Music, and switch anytime between **In-app browser** (default) and **Phone apps**.
- **Runtime Docker Server IP & Quick Standalone Fallback:** Lecturers and teammates can configure their computer's Wi-Fi IP in **Settings → Docker Server** (no rebuild needed), and if Docker is unreachable, tap **Switch to standalone** right next to **Retry** on the main screen.
- **Offline Quick Blocks Game with Sound Effects:** Built-in 6×6 block puzzle with bundled sound effects for piece placement, line clears, victory, and game over (plus sound toggle).

---

## Accounts and desktop administration

Guest access is the existing experience. Signed-in users can tap a heart on a
News, Music, or Video card, then reopen or remove the item in **Settings → Account
→ Favorites**. **Content preferences** lists all supported news publishers and
the available Music and Video categories. The selected option becomes the default
filter when opening that tab. Profile data is stored per account in the backend.
The mobile session stays in memory and requires signing in again after app restart.

Open the admin console in a **desktop browser** at `http://localhost:8000/admin`.
It manages Video categories and YouTube channels, Music categories and
YouTube Music playlists, and shows backend CPU average, memory, storage and
request statistics. Category order follows the order in the editor. For
charts, keep the playlist in the `charts` category. Enter the ID in the playlist
URL's `list=` parameter. Enter a channel ID starting with `UC` for video channels.

For an HTTPS installation, use the deployed server's `/admin` page and its HTTPS
address in the app. For a private Wi-Fi classroom demo with Docker and HTTP,
set `ALLOW_INSECURE_LAN_AUTH=true` in `backend/.env` and use temporary, unique
demo passwords. HTTP exposes account traffic to the LAN. The HTTP LAN mode is
off by default and should be disabled when deploying outside the demo.

From the project root, build the service and create your first admin:

```powershell
docker compose up --build -d
docker compose exec api python -m app.manage_admin admin
```

The second command prompts for the password and its confirmation. The app's
registration form creates standard User accounts. A server operator creates
Admin accounts from the command above. Restarting the container retains
catalogue and profile data in the `limoplay-data` volume.

### Publish and verify catalogue changes

1. Open **Danh mục**, then choose Video or Music. Add or edit a category, channel,
   or playlist. Search by title or ID to find a saved entry.
2. Choose **Lưu nháp** to save privately to your admin account. The published
   catalogue still serves the previous revision.
3. Choose **Xem trước và xuất bản**. Review the difference and which categories
   appear on mobile, then confirm. A stale editor must reload the published
   revision and reapply its intended edits.
4. Connect the phone to the same backend and pull to refresh. Use **Lịch sử
   xuất bản** to inspect an older version or restore it as a new revision.

**Nguồn dữ liệu** covers the configured Latest-feed sources and shows retained
data when an upstream refresh fails. **Sức khỏe hệ thống** shows a rolling
15-minute view of the current backend process, in completed 30-second buckets.
The p95 values are histogram estimates. Process metrics reset on restart.
Catalogue drafts and history are stored in the same SQLite volume as the
published catalogue.

The mobile header uses the new Limo Play mark and Discover surfaces a
**Tiếp tục** button after leaving an open article, track, video or playlist.
Resume state lasts for the current app session. Refresh the native resources
with Expo prebuild before building a release APK to pick up the launcher icon.

## Project Structure

```text
limo-play/
├── backend/                  # FastAPI backend, RSS/API adapters, Dockerfile & pytest suite
├── mobile/                   # Expo React Native Android app, on-device fallback & tests
├── scripts/                  # PowerShell setup/dev runners & source release packager
├── docs/
│   ├── Assignment-01.pdf     # Original specification, 49 pages
│   ├── LimoPlay-Final.pdf    # Assignment 02, 73 pages
│   ├── HOW_TO_SETUP.pdf      # Lecturer guide
│   ├── Prototype.html        # Interactive design walkthrough
│   ├── LimoPlay-Final-LaTeX.zip # Complete editable report source
│   ├── UI_V5_REVIEW.md       # UI v5 design review & verification record
│   └── archive/              # Archived guides from earlier MVP phases
├── performance/              # k6 tests, Grafana dashboard and Prometheus settings
├── docker-compose.yml        # Zero-key one-command Docker backend setup
├── CONTRIBUTING.md           # Contribution & CI workflow
└── README.md
```

---

## Quick Start for Lecturers & Teammates (Install APK + Docker Server)

### Step 1 — Install the Android APK on your phone

1. Obtain the submitted ARM64 APK or build `app-release.apk` (from `mobile/android/app/build/outputs/apk/release/app-release.apk` or the shared release file).
2. Transfer it to your Android phone (USB cable, Google Drive, etc.) and tap to install — or install via USB with **USB Debugging** enabled:
   ```powershell
   adb install ".\mobile\android\app\build\outputs\apk\release\app-release.apk"
   ```
3. If Android prompts, allow **"Install unknown apps"** for your file manager/browser, then tap **Install**.

> **Note:** The APK works immediately in **Standalone on-device mode** even without a Docker server running. Follow Steps 2–4 below to test it against your own local Docker backend.

---

### Step 2 — Run your own Docker backend (zero API keys required)

Make sure **Docker Desktop** (Windows/macOS) or **Docker Engine + Compose** (Linux) is running. From the `limo-play/` project root:

```powershell
docker compose up --build
```

The FastAPI server starts on port `8000` with **zero `.env` or API key setup required** and serves:
- **Up to 30 News Articles** (3 top homepage stories + 27 newest RSS stories across VnExpress, Thanh Niên, and Tuổi Trẻ + reading-time estimation, `300s` auto-reset)
- **YouTube channel feeds** with duration lookup for the published RSS catalogue
- **YouTube Music Charts & New Releases** (**Daily Top 100 Global**, **Daily Top 100 Vietnam** with full 100-track ranked API `/api/v1/music/playlist/{playlist_id}`, and live **New Releases** with `43200s` 12-hour reset)

Verify in your computer's browser:
- Health check: `http://127.0.0.1:8000/health` (expect `{"status":"ok","service":"Limo Play API"}`)
- Combined feed: `http://127.0.0.1:8000/api/v1/feed`
- Full ranked Top 100 playlist: `http://127.0.0.1:8000/api/v1/music/playlist/PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0`
- Interactive API docs: `http://127.0.0.1:8000/docs`

Stop the container anytime with `Ctrl+C` or `docker compose down`.

---

### Step 3 — Pair your phone with Docker by QR

Use the updated Limo Play APK. On the same private Wi-Fi as your phone, open another
PowerShell in the project root. Install the Node dependencies once with
`npm.cmd --prefix mobile ci` if needed, then run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Show-PairingQr.ps1
```

1. Scan the QR with the phone camera. Open its pairing page and tap **Open Limo Play**.
2. Check the address displayed in Limo Play and tap **Connect**. The app checks
   `/health` and saves the address after the check succeeds.
3. Reopening the app uses the saved server. If the laptop changes IP, generate
   a fresh QR. If multiple network adapters are active, use `-LanIp YOUR_WIFI_IP`
   on the laptop. Manual Docker settings remain available.

The QR carries only the server address. Pair with a laptop you control on
private Wi-Fi. HTTP here carries public catalogue data and provides no
encryption or server authentication. For an authenticated server address, use a
DNS name with a trusted HTTPS certificate and generate its QR with
`-HttpsUrl https://your-server.example`. Reading and playback progress stays
in the current app session and is never sent to the Docker server.

### Manual fallback — Find your computer's Wi-Fi IPv4 address

Connect your computer and Android phone to the **same private Wi-Fi network** (or a personal mobile hotspot; campus/guest Wi-Fi sometimes blocks device-to-device connections).

- **Windows:** Open PowerShell and run:
  ```powershell
  ipconfig
  ```
  Look under **Wireless LAN adapter Wi-Fi** → **IPv4 Address** (for example `192.168.1.25`). Avoid `127.0.0.1`, `10.0.2.2`, or VPN/virtual adapter IPs.
- **macOS / Linux:** Run `ifconfig` or `ip addr` to find your Wi-Fi IPv4 address.

Confirm your phone can reach Docker by opening `http://<YOUR_WIFI_IP>:8000/health` in Chrome on the phone (e.g. `http://192.168.1.25:8000/health`). If Windows Firewall prompts for Python/Docker network access, allow it on Private networks.

---

### Manual fallback — Connect using Settings

1. Open **Limo Play** on your Android phone.
2. Tap the **Settings (⚙)** icon in the top-right corner → **Docker Server** (`Máy chủ Docker`).
3. Enter your computer's IP and port (e.g. `192.168.1.25:8000`), do not rely on the example placeholder `192.168.1.25:8000`.
4. Tap **Test** (`Kiểm tra`) to confirm `Connected to Limo Play API`, then tap **Save & Connect** (`Lưu & Kết nối`).
5. Pull down on **Discover** to refresh immediately, or switch back anytime via **Settings → Docker Server → Use standalone mode** (or tap **Switch to standalone** on the connection error banner if Docker is offline).

---

## Feature Walkthrough & Evaluation Checklist

| Area | What to try | Expected result |
| --- | --- | --- |
| **Launch screen** | Open the app from cold start | Dark `#18191a` splash with lime `L` badge followed by dark loading view while content loads |
| **Discover & OS Dock** | Inspect top of **Discover** | OS-style **VnExpress**, **Thanh Niên**, **Tuổi Trẻ**, **YouTube**, and **YouTube Music** launcher icons + quick **In-app browser / Phone apps** toggle pill; 3 items per category below |
| **Time filter** | Tap `3 min`, `5 min`, `10 min` on Discover/News/Music/Video | Filters items within duration budget (using Docker reading-time & video/track length); tap again to clear |
| **Category feeds & Top 100 playlists** | Open **News**, **Music**, or **Video** | News shows 30 articles (3 homepage leads + 27 newest); Video offers All and enabled video categories; Music pins **Daily Top 100 Global** and **Daily Top 100 Vietnam** (tapping can load up to 100 ranked `#1–#100` songs without extra recommendations) above live **New Releases** |
| **Search & Direct Links** | Search keywords or paste a `vnexpress.net`, `thanhnien.vn`, `tuoitre.vn`, `youtu.be`, or `music.youtube.com` link | Search opens the website search popup (or filters local results); direct pasted links open without API keys |
| **In-App Browser & Sign-In** | Tap **Read original**, **YouTube**, or **YT Music** (with `In-app browser` active) | Opens inside Limo Play's unified WebView toolbar (`←`, `→`, `↻`, `↗`, `✕`); cookies/storage persist login across sessions; news stays light and YouTube syncs Light/Dark setting |
| **Android Back Flow** | Press hardware Back inside WebView, detail/playlist views, category tabs, or Discover | WebView goes back a page before closing to exact view; track detail backs to its Top 100 playlist → Music tab; Video/News detail backs to its category tab → Discover → *"Press back again to exit"* → exits |
| **Switch to Phone Apps** | Switch mode to **Phone apps** in Settings, Discover dock, or category footer | Tapping launcher icons or **Open in YouTube Music ↗** hands off to installed phone apps / external browser |
| **Featured Topics & Latest** | Open **Featured topics** (`Chủ đề nổi bật`) and **Latest updates** (`Mới cập nhật`) on Discover | 20 curated topics with accent-folded filter; live channel/RSS polling snapshot |
| **Continue reading, listening, or watching** | Open an article, video, or track, switch tabs, then return. Use **Continue** if you used Back first | The app keeps the previous item and its in-app position during the session. Playback requires pressing Play. For original articles, use **Continue original article** after reopening the reader. |
| **Offline Game** | Open **Game** → **Quick Blocks** (`Xếp khối nhanh`) | Place pieces on the 6×6 board offline with placement, clear, win, and game-over sound effects (toggleable). The app bars remain hidden on the board. Use **Game catalogue** to leave and **Continue round** to resume. Undo reverses the last move. |
| **Settings Persistence** | Change Theme (Dark/Light/System), Language (VI/EN), Open mode, or Docker Server; relaunch app | All preferences persist across restarts |

---

### Video time filters

The Docker backend now checks video durations even when the RSS feed contains more than 35 cards. After pulling this fix, run `docker compose up -d --build --wait api` once from the repository root. The installed APK works unchanged. Later channel edits only require publishing in Admin and refreshing the phone.

1. Connect the phone to the Docker server, refresh Discover, then open **Video → All**. Clear any search and active time chip.
2. Select **3**, **5**, then **10 minutes**. Each selection includes videos up to and including 180, 300 or 600 seconds respectively. The category and time filters apply together.
3. Tap the active chip again to clear it. Videos without a confirmed duration and live streams can appear in the unfiltered list. An empty filtered category can be valid if all clips are longer than the time limit or have no usable duration.

If every category is empty with a time chip selected, inspect `http://localhost:8000/api/v1/feed` on the laptop. In the YouTube section check `durationSeconds` and `isLive`. Refresh again if the first request returned partial metadata. See [backend diagnostics and tests](backend/README.md#video-duration-lookup).

## Optional Provider API Keys (`backend/.env`)

The RSS video feed works without a YouTube key. An optional `YOUTUBE_API_KEY` enables batched duration lookups for configured RSS feeds. For provider-backed search, configure only the credentials for the services you use.

1. If `backend/.env` does not exist, copy `backend/.env.example` to it.
2. Fill in `YOUTUBE_API_KEY`, `SPOTIFY_CLIENT_ID`, and `SPOTIFY_CLIENT_SECRET` (plus optional `YOUTUBE_NEWS_CHANNELS`, `VNEXPRESS_RSS_URL`, `CACHE_TTL_SECONDS`).
3. Restart Docker:
   ```powershell
   docker compose up --build
   ```

---

## Local Development Setup (Without Docker)

If you prefer running the Python backend and Expo Go directly on Windows:

1. **Prerequisites:** Python **3.11 or 3.12**, **Node.js 24 LTS** (or `22.13+`), and **Expo Go (SDK 58)** on Android.
2. **One-time setup** from `limo-play/`:
   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Setup.ps1
   ```
3. **Terminal 1 — Start backend:**
   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
   ```
4. **Terminal 2 — Start Expo Go** (substitute your Wi-Fi IPv4):
   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Mobile.ps1 -LanIp 192.168.1.25
   ```
   Scan the QR code in **Expo Go** on Android.

---

## Building the Android APK

For an in-place update, keep `vn.limoplay.entertainment`, use the signing
keystore of the APK already installed, and set `android.versionCode` in
`mobile/app.json` higher than the installed version. The app configuration records the current release version. If you already have generated Android
sources, also make sure the build's native version code has been updated.
Use the same local signing configuration or the same EAS project and
keystore used for the previous APK.

### Option A — Local Windows Build (Android Studio + JDK 17/25)

1. Ensure `ANDROID_HOME` (Android SDK with Build-Tools, NDK, CMake, Platform-Tools) and `JAVA_HOME` (e.g. Android Studio's `jbr`) are set.
2. From `limo-play/mobile/`:
   ```powershell
   npm.cmd ci
   $env:EXPO_PUBLIC_API_MODE = "local"
   npx.cmd expo prebuild --platform android
   Push-Location .\android
   .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a" --no-daemon
   Pop-Location
   ```
3. Output APK: `mobile/android/app/build/outputs/apk/release/app-release.apk`.

> **Windows 260-char path note:** If `ninja.exe` reports `Filename longer than 260 characters` during `:app:buildCMakeRelWithDebInfo`, add `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=220" } }` in `defaultConfig` and `externalNativeBuild { cmake { buildStagingDirectory file("C:/Temp/.lp-cxx") } }` in `android {}` inside `mobile/android/app/build.gradle` before running `gradlew.bat`.

### Option B — Expo EAS Cloud Build

```powershell
cd mobile
npx eas-cli login
npx eas-cli init
npm.cmd run apk
```

---

## Automated Verification

Run these checks from `limo-play/`:

```powershell
# Docker Compose configuration syntax
docker compose config -q

# Mobile TypeScript, unit tests (33 tests), and Android JS bundle export
Push-Location .\mobile
npm.cmd run typecheck
npm.cmd test
$env:EXPO_PUBLIC_API_MODE = "local"
npx.cmd --no-install expo export --platform android --output-dir dist-ci
Remove-Item -Recurse -Force dist-ci
Pop-Location

# Backend pytest suite (52 tests) and event catalog validation
Push-Location .\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-tested.txt
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe .\scripts\validate_events.py
Pop-Location
```

---

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `docker compose up` fails to connect to Docker daemon | Open **Docker Desktop** and wait until it shows *Engine running*, then rerun `docker compose up --build`. |
| **Test** in **Settings → Docker Server** fails | Confirm Docker is running, PC and phone are on the same private Wi-Fi (not campus/guest client-isolated Wi-Fi), Windows Firewall allows port `8000`, and the IP matches `ipconfig`. |
| Phone browser opens `/health`, but app shows old data | Pull down on **Discover** to force refresh, or wait for the 5-minute sync cycle. |
| Google / Spotify sign-in inside WebView is blocked by provider | Tap **`↗`** in the In-App Browser toolbar to complete login/playback in Chrome or the official app. |
| Want to reset back to built-in data without Docker | Open **Settings → Docker Server → Use standalone mode**. |
