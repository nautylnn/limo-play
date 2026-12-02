# Limo Play UI v5 review

Imported design: user-supplied `UI_code/index.html`, Figma node 40:3, reviewed 11 November 2026. Original source was read without modification. App work is in this project workspace.

## Start the updated source

Open PowerShell in the folder containing this README, `backend`, `mobile`, and `scripts`. Install updated mobile dependencies once:

```powershell
cd mobile
npm.cmd ci
cd ..
```

Terminal 1, from the project root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
```

Terminal 2, from the same root, replacing the example with the laptop's current Wi-Fi IPv4:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Mobile.ps1 -LanIp 192.168.1.25
```

Keep both terminals open and scan the new QR code with Expo Go SDK 58. Check the backend health URL from the phone first if it cannot load content. Setup for a new machine is in the root README.

## Manual review on Android

All rows below require physical-device review; automated unit tests do not mark them passed.

| Check | Expected outcome |
| --- | --- |
| Discover and categories | Five tabs, compact header/gear, up to three previews per service and up to ten available items per regular category |
| Time budgets | Shared 3/5/10-minute choice; tap again clears; unknown/live excluded; RSS summary estimate explicitly scoped |
| Search | Independent category drafts, scope label, loading/empty/fallback, clear query; missing credentials do not claim full provider search |
| News | Summary/image/source, original page in WebView, Back to summary then list; other news from current catalogue |
| Video | Real official player, app fullscreen/exit, portrait-landscape switch without remounting the foreground player; other videos |
| Music | Artwork/metadata detail then explicit Open in Spotify, with app/browser fallback; no fake elapsed time |
| Game | Place a shape, visit another tab and Settings, then resume with the same moves/score; finish and restart offline after the app loads |
| Settings | Separate page without main tabs, appearance/language dialogs, radio checked states, dialog Back/Close, previous route restored |
| Persistence | Theme/language survive relaunch; System follows actual phone appearance; storage failure leaves session usable |
| Motion | Scroll down hides header faster than bottom tabs; up/top/navigation restores; rail remains available; Reduce Motion removes these animations |
| Accessibility | Both themes, 200% text, TalkBack, keyboard and safe areas; measure smallest game cells rather than assuming 48 dp |

Duration metadata needs actual provider support. Without credentials, sample video/music cards retain unknown durations. A selected time filter can therefore leave those services empty. Clear the filter to browse them. News estimates refer to the received summary, not the publisher's full article.

If `backend/.env` already contains `ITEMS_PER_PROVIDER=6`, change that one setting to `10` to request the new default count, then restart the backend. The app displays available records and does not manufacture ten items. The initial topic catalogue is editorial, not an automatically verified current popularity chart.

## Intentional differences from the HTML reference

- Real API metadata/images replace illustrative titles, view counts and durations.
- Music uses a truthful Spotify handoff instead of the design's simulated timer and Play/Pause/Next.
- News keeps the RSS summary and original-page route instead of copying a full publisher article into native text.
- Quick Blocks is the existing playable game, not the static score/board from the design reference.
- Latest updates remains as a supporting Discover entry. Time filters apply to Discover and regular service lists, not the separate Featured topics/Latest screens or Game.
- System appearance follows the real OS. Light-mode green text is darkened to `#477800` for contrast; the reference icon green remains `#538d00`.

Calculated sRGB contrast for the native green text is approximately 5.31:1 on white and 4.73:1 on `#f0f2f5`. This checks those colour pairs only; TalkBack, font scaling, other colour combinations and physical-device layout still need review.

## Verification record

- TypeScript: `cd mobile; npm.cmd run typecheck`.
- Mobile logic/lifecycle: `npm.cmd test` — 19 tests passed, including duration boundaries, preference hydration/order, stale search, game state, fullscreen routing and explicit Spotify handoff.
- Backend mocked API: `cd backend; .\.venv\Scripts\python.exe -m pytest -q` — 30 tests passed, including optional duration lookup failure, live/upcoming distinction and Spotify track duration.
- Android JavaScript export: Expo SDK 58 export completed with the imported SVG assets. This is a bundle check, not an installed APK or physical playback test.
- PDF: HCMUT template class/logo preserved, revised schema/flows/mockups/traceability, pending user research and physical acceptance stated explicitly.

Record the actual phone/OS/Expo version, steps, expected/actual result and screenshot for each manual issue before submitting. No primary interview responses, performance measurements or 500-user capacity test are claimed.

## Current Release Update (Docker + In-App Browser + APK)

- **Figma UI alignment:** Full alignment across Discover, Settings, News/Music/Video lists, card duration badges, dashed retry states, and pill-free bottom navigation.
- **Zero-key Docker backend + 5-minute reset:** `docker compose up --build` serves Top 10 VnExpress News, Top 10 YouTube News (live VTV24, Thanh Niên, Tuổi Trẻ Atom feeds), and Top 10 Popular Spotify items with automatic 5-minute cache reset, alongside runtime **Docker Server** IP configuration in Settings.
- **In-App Browser & OS Launcher:** Persistent-cookie embedded WebView browser (default for VnExpress, YouTube, Spotify) with Settings/Discover/below-Top-10 open-mode switching between in-app browser and installed phone apps.
- **Dark splash & loading screen:** Branded `#18191a` + `#c6f36c` app icons, splash screen, and initial loading state.
- **Updated automated baseline:** 31 backend tests (`pytest tests -q`), 29 mobile tests (`npm.cmd test`), clean `tsc --noEmit`, `expo export --platform android`, and signed release APK build (`mobile/android/app/build/outputs/apk/release/app-release.apk`). See [README.md](../README.md) for setup and test steps.
