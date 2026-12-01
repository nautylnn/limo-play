# Limo Play

Limo Play is an Android entertainment hub for passengers and commuters. It opens on **Discover** and has dedicated **News**, **Music**, **Video**, and **Game** sections. It displays VnExpress RSS summaries and original pages inside the app, opens Spotify from an app-owned music detail, plays eligible YouTube videos through the official embedded player, and includes an offline block puzzle. Settings supports **Vietnamese/English** UI and **Dark/Light/Use device theme** with local persistence.

## What you need

- A Windows laptop with PowerShell, Python **3.11** (including the Windows Python launcher), and npm with **Node.js 24 LTS (24.3+)** recommended. Node.js 22.13+ on the 22.x line and Node.js 26+ are also supported.
- An Android phone with **Expo Go compatible with Expo SDK 58**. See the [Expo Go downloads](https://expo.dev/go) if the phone reports a version mismatch.
- The laptop and phone on the same Wi-Fi network. You need internet access for installation and provider content.

This walkthrough runs the source in Expo Go. It requires no Android Studio, emulator, APK, or provider API keys. The app can show sample cards without credentials.

## 1. Extract and set up the project

If you received a ZIP, extract it first. Open PowerShell in the extracted folder that contains this README and the `backend`, `mobile`, and `scripts` folders. You can open that folder in File Explorer, type `powershell` in the address bar, and press Enter.

```powershell
py -3.11 --version
node --version
npm.cmd --version
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Setup.ps1
```

The setup script installs backend dependencies into `backend\.venv`, installs mobile dependencies, and creates local `.env` files from the templates if needed. Run it on each tester's laptop. The startup scripts use the project's Python environment directly.

## 2. Start the backend in Terminal 1

From the project root, run the following and keep the terminal open.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
```

On the laptop, open [the backend health check](http://127.0.0.1:8000/api/v2/health). A JSON response confirms that the backend is reachable from the laptop. You can inspect the feed at [the catalogue endpoint](http://127.0.0.1:8000/api/v1/feed).

## 3. Find the laptop's Wi-Fi address

Open a second PowerShell window in the project root and run `ipconfig`. Under the **Wireless LAN adapter Wi-Fi** section, find **IPv4 Address**. For example, if it is `192.168.1.25`, open `http://192.168.1.25:8000/api/v2/health` in the phone's browser.

Use your own laptop's address. If the JSON opens on your phone, the phone can reach the backend. If it opens only on the laptop, check the troubleshooting section before continuing.

## 4. Start Expo in Terminal 2

Replace the example IP with your laptop's Wi-Fi IPv4 address.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Mobile.ps1 -LanIp 192.168.1.25
```

Open Expo Go on Android, select **Scan QR code**, and scan the QR code printed in Terminal 2. Keep both terminals open while testing. If you switch Wi-Fi networks and the laptop gets a new IPv4 address, stop Expo with `Ctrl+C`, run the command with the new address, and scan the new QR code.

## 5. Try the current MVP

1. Confirm **Discover** opens first. Select **Tin tức** (News), **Nhạc** (Music), **Video**, and **Game** and check that each opens its own section.
2. Open a news card and check the VnExpress RSS summary. Tap **Đọc bài gốc** (Read original) to load the original VnExpress page inside Limo Play. Android Back returns to the summary and then to the previous list. Open a music card to check Spotify. Spotify may ask you to sign in.
3. Open a YouTube card in portrait and tap **Toàn màn hình** (Fullscreen) above the player. With Android auto-rotate enabled, turn the phone sideways and back. Check that the video stays open. Tap **Thoát toàn màn hình** (Exit fullscreen) or press Android Back once to restore the app controls.
4. Pull down on the catalogue to refresh it. A sample catalogue is expected when provider credentials are absent. A message asking you to retry can indicate a failed feed request.
5. In each category, enter at least two characters and tap **Tìm**. Try `viet nam` in Video or `Top Hits` in Music with the sample data. In News, try a keyword from a current article title, with or without Vietnamese accents. Tap **×** to return to the category catalogue. Switch categories and back to check that each keeps its own query and results.
6. In **Discover**, open **Chủ đề nổi bật**. The editorial catalogue starts with 20 topics. Type `xe buyt` to narrow the list or clear the field to see all topics again. Open one topic and check its reference link and the News, Video, and Music sections. Spotify suggestions for topics such as transport and travel are labelled as contextual music.
7. In **Discover**, open **Mới cập nhật**. After the first backend poll, check the source statuses and dates. YouTube and VnExpress work without credentials. Spotify displays its configuration status until you add credentials. Pull down to read the latest backend snapshot.
8. Open the **Game** tab and type `xep khoi` to find **Xếp khối nhanh** (Quick Blocks). Tap **Chơi ngay**, choose a piece, and tap a dotted square to place it. A full row or column clears and scores bonus points. A round ends after 12 placements or when the remaining pieces cannot fit. Back returns to the Game catalogue, where **Tiếp tục ván** resumes an unfinished round in the same app session. Tap **Ván mới** on the board to restart. The game runs offline once Limo Play is loaded.

9. Tap the **gear** to open Settings. Select Appearance or Language, choose an option and close the dialog. Back returns to the previous screen. Relaunch to check persistence. In device mode, change the phone's light/dark setting and check that Limo Play follows it.
10. Choose **3, 5 or 10 minutes** on Discover, News, Music or Video. Tap the selected option again to clear it. The shared filter includes known-duration items within the budget. Live videos and unknown durations are excluded. News duration estimates cover the **RSS summary only**, not the full original article. Sample video/music cards may have unknown durations, so an empty filtered result is expected without provider metadata. Discover shows up to three items per service; regular lists show up to ten available matches.
11. Open a news/video/music detail and inspect its other catalogue items. Music requires **Open in Spotify** for actual playback; the hub does not simulate a Spotify progress bar or transport controls. Scroll down/up a long list to check collapsing/restoring header and bottom tabs. Wide/short landscape uses a visible rail.

The English specification and design review checklist for this UI revision are in `outputs/Limo_Play_Assignment01_HCMUT_UI_v5.pdf` and `docs/UI_V5_REVIEW.md`. The companion HTML is an illustrative design reference; it does not test native provider playback.

Esports events, private HLS playback, manual YouTube links, and Trip Room are temporarily hidden from the current mobile UI. Older walkthroughs describe those earlier versions.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| PowerShell says the script file does not exist | Run `Get-ChildItem .\scripts` from the folder containing this README. Extract the ZIP first if needed. |
| Python or Node.js is missing | Install the versions listed above, reopen PowerShell, and rerun setup. |
| Phone cannot open the health check | Keep Terminal 1 open, confirm the Wi-Fi IPv4 and port 8000, and verify both devices are on the same Wi-Fi. Check whether Windows Firewall blocks the backend on the private network or whether the router isolates devices. |
| Expo Go says it cannot connect to Expo CLI | Keep Terminal 2 open, confirm both devices are on the same Wi-Fi, and scan the latest QR code. The Expo connection is separate from the backend health check. |
| `Fetch request has been canceled` or the app stays on sample content | Check the health URL and then `/api/v1/feed` from the phone's browser. Restart Expo with the correct Wi-Fi IP if needed. |
| YouTube says the video is unavailable | Try another video card. Availability and embedding are controlled by YouTube and the publisher. |

## Optional provider credentials and development checks

To request live YouTube and Spotify catalogue metadata, configure `YOUTUBE_API_KEY`, `SPOTIFY_CLIENT_ID`, and `SPOTIFY_CLIENT_SECRET` in `backend/.env` and restart the backend. VnExpress uses RSS. Keep actual credentials in the backend and share only the example environment files.

The same credentials enable in-app searches of YouTube videos and Spotify tracks and playlists. Without them, the app labels sample results and offers **Tìm trên YouTube** or **Tìm trên Spotify** to continue on the provider's site. News search covers recent articles from the configured VnExpress RSS feed.

To inspect the search API, open [the interactive API docs](http://127.0.0.1:8000/docs) while the backend is running. Try `GET /api/v1/search` with `category=youtube` and `q=viet nam`. The response contains `items` and a `scope` of `provider`, `rss`, or `demo`.

The editorial catalogue is served by `GET /api/v1/topics`. It includes the review date, summaries, links, and separate search terms for each provider. Opening a topic calls `GET /api/v1/topics/{topic_id}/content`, which runs the three searches in parallel using the same provider cache as category search. A source can return zero matches or sample results independently. Update the editorial selection and its review date in `backend/app/topic_catalog.json`, then restart the backend.

### Configure the latest-content feed

The backend polls when it starts and every 300 seconds after a poll finishes. The latest successful results are kept in memory per source. Failed polls retain those results and report their status. The phone reads `GET /api/v1/latest` every 30 seconds while **Mới cập nhật** is open in the foreground. Pulling down rereads the snapshot, so it does not consume provider quota.

Set these optional values in `backend/.env`, then restart the backend.

| Setting | Default and purpose |
| --- | --- |
| `LATEST_POLL_SECONDS` | `300`. For a short test, set `60`. Supported range is 60–3600 seconds. |
| `LATEST_YOUTUBE_CHANNELS` | `UCvqRdlKsE5Q8mf8YXbdIJLw` (LoL Esports). Comma-separated channel IDs beginning with `UC`, up to eight. |
| `LATEST_SPOTIFY_ARTISTS` | `5dfZ5uSmzR7VQK0udbAVpf` (Sơn Tùng M-TP). Comma-separated artist IDs, up to eight. Also set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. |
| `VNEXPRESS_RSS_URL` | `https://vnexpress.net/rss/tin-moi-nhat.rss`. Select a different feed from the [VnExpress RSS directory](https://vnexpress.net/rss). |

This feed covers a watchlist of channels, artists, and the selected RSS feed. New items appear after their provider publishes them to its feed and the next poll succeeds. Spotify results are recent albums and singles from the configured artists.

Run these checks from the project root after setup.

```powershell
Push-Location .\mobile
npm.cmd run typecheck
npm.cmd test
Pop-Location

Push-Location .\backend
.\.venv\Scripts\python.exe -m pytest tests -q
Pop-Location
```
## Repository workflow

- `mobile/` contains the Expo Android app. `backend/` contains FastAPI, provider adapters and backend tests.
- `scripts/` contains setup, startup and source packaging tools. See [Contributing](CONTRIBUTING.md) for the commands CI runs.
- GitHub Actions runs backend tests, mobile tests, type checking and an Android bundle check. Successful `main` runs attach a source ZIP and SHA-256 checksum under **Actions → run → Artifacts**.

