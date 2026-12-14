# Limo Play · How to set up
Android Application Development · Lecturer's guide · 14 December 2026

**Nguyễn Đặng Minh Trường · 2353262** and **Lê Minh Hào · 2310846**

## 1. Choose an evaluation route

| Goal | What to use | What to expect |
|---|---|---|
| Explore as Guest | ARM64 phone + submitted APK | Discover, News, Music, Video and Quick Blocks |
| Test personal features | Same APK + reachable backend | A regular account, favourites and default filters |
| Manage content | Desktop browser + same backend | Private draft, publish, restore and diagnostics |
| Rebuild independently | Source ZIP or GitHub + Android tools | A locally signed APK. See section 7. |

**What is included.** Assignment 01 is the original November v5 specification. Assignment 02 is the complete revised report. Its sections 12–14 contain results, AI disclosure and the change log. Open Prototype.html in a browser for a simulated walkthrough. The real application and admin console use the APK and backend.

**Start with the phone.** Use an ARM64 Android phone, preferably Android 10 or newer. The APK declares API 24 as its minimum. Transfer [LimoPlay-1.0.4-arm64.apk](releases/LimoPlay-1.0.4-arm64.apk) by USB or a trusted file share. Check the SHA-256 against [SHA256SUMS.txt](releases/SHA256SUMS.txt) on your computer before installation.

```powershell
Get-FileHash .\LimoPlay-1.0.4-arm64.apk -Algorithm SHA256
```

1. Open the APK in Files. If prompted, allow installation for this file manager only. Install, then turn that permission off again. This classroom release uses an Android debug signing certificate.
2. Launch Limo Play from its icon. No Expo Go, Metro, QR code or laptop is required for Guest mode. Online media still needs Internet access.
3. If a previous installation remembers a server, choose Settings → Docker Server → Use standalone mode. The gear opens Settings. Choose Language → English if needed.
4. On Discover, select 5 minutes and tap it again to clear. Open News and read an original article. Try a playlist in Music and a clip in Video. Provider restrictions may vary. Start Quick Blocks in airplane mode, then restore Wi-Fi.

**Expected outcome.** Guest browsing and the local game work without a Limo Play account. Continue is temporary. A guest does not own a server profile.

---
## 2. Prepare the server on the lecturer's laptop

These instructions use Windows PowerShell. For a full demonstration use an isolated private Wi-Fi network or private hotspot with device-to-device traffic enabled. Connect the phone and computer to it. Do not use public campus Wi-Fi for HTTP credentials.

**Option A · Submitted source.** Extract LimoPlay-Source.zip into a short, writable folder such as D:\LP. Open that folder in File Explorer. Type powershell in the address bar and press Enter. You should see docker-compose.yml, backend and mobile together. If the ZIP is nested, enter the inner folder first. GitHub access is unnecessary for this route.

**Option B · GitHub.** With read access to the [private repository](https://github.com/nautylnn/limo-play), use GitHub Desktop → File → Clone repository → URL, or use the following commands. Choose a new folder. Skip this block if you used Option A.

```powershell
git clone https://github.com/nautylnn/limo-play.git D:\LP
Set-Location D:\LP
git log -1 --oneline
```

**Prerequisites.** Install Docker Desktop with Linux containers and Docker Compose v2.24 or newer. On Windows, enable the WSL 2 engine if required by your installation. Start Docker Desktop and wait for the engine to be ready. Internet access is needed for the first image build. This route needs no provider API keys, local Python or Node.js.

```powershell
Get-Location
Test-Path .\docker-compose.yml
docker version
docker compose version
docker compose config -q
```

Expect True, Docker client and server information, a Compose version and no configuration error. Keep running commands from this folder.

**Choose how to protect login.** A trusted HTTPS backend is preferred. If one is already supplied, use its HTTPS origin on the phone and append /admin on the desktop. The server operator provisions the administrator. Otherwise use the isolated classroom procedure on the next page.

**Access boundary.** The web page can load even when sign-in is blocked. Account operations require an accepted connection. A Docker bridge can cause a local browser to appear as a private network client. Never open the demonstration port to the Internet.

---
## 3. Start Docker and provision the administrator

**Private classroom demo only.** The setting below permits HTTP account traffic from private addresses. HTTP exposes credentials and session tokens to network observers. Use disposable accounts, no real personal data, and a network you control. Skip this setting for HTTPS. Keep the setting false outside the demonstration.

1. In a fresh source folder create the backend environment file once. If one already exists, preserve it. Open it with Notepad.

```powershell
if (!(Test-Path .\backend\.env)) {
    Copy-Item .\backend\.env.example .\backend\.env
}
notepad .\backend\.env
```

2. Find ALLOW_INSECURE_LAN_AUTH and change the existing line to the value below. Add it once if missing. Save as .env, not .env.txt. Leave provider keys empty. Never commit the file.

```text
ALLOW_INSECURE_LAN_AUTH=true
```

3. Start the service. The first build may take several minutes. Wait for a healthy container before opening the console.

```powershell
docker compose up -d --build --wait api
docker compose ps
Invoke-RestMethod http://localhost:8000/health
```

4. Open [the local admin console](http://localhost:8000/admin) on the laptop. Create one administrator in PowerShell. Enter a unique demo password twice when prompted. No characters appear while typing.

```powershell
docker compose exec api python -m app.manage_admin lecturer_admin
```

5. Expect **Administrator created.** On the desktop, sign in as lecturer_admin with the password you just chose. Use 3–32 lowercase letters, digits or underscores for names and 8–128 characters for passwords. No shared default password exists.

**Do this once per data volume.** If the name exists, use its existing password or provision a different test administrator. Registration on the phone cannot create an administrator. Use another account for the passenger.

---
## 4. Connect the installed APK to the same server

**Manual connection is the simplest path.** No Node.js or camera is needed. On the laptop, run the following command.

```powershell
ipconfig
```

1. Find the active Wi-Fi adapter with the default gateway. Copy its IPv4 address. Ignore Docker, WSL, VPN, Bluetooth and disconnected adapters. In this example only, the laptop address is 192.168.1.25.
2. On the phone, open a browser and visit http://192.168.1.25:8000/health with the actual laptop address. Expect JSON. Resolve any connectivity error before entering credentials.
3. In Limo Play, tap the gear → **Docker Server** (Máy chủ Docker). Enter the base URL only, for example http://192.168.1.25:8000. Remove /health, /admin and /api/v1. On a physical phone, localhost points to the phone.
4. Tap **Test** (Kiểm tra), then **Save & Connect** (Lưu & Kết nối). Pull down on Discover. Reopen the APK and verify that the server selection was retained. If the Wi-Fi changes, repeat the address check.
5. The computer must remain awake with Docker running throughout the local account demonstration. The original student's laptop is not required.

**Optional pairing QR.** Install Node.js 24 with npm on the laptop. Run the following from the repository root. Replace the sample IPv4 address. The first command installs dependencies and is only needed once per clean checkout.

```powershell
npm.cmd --prefix mobile ci
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Show-PairingQr.ps1 -LanIp 192.168.1.25
```

Scan with the normal camera. Open the pairing page, tap **Open Limo Play**, check the host and confirm. This QR transfers the server address. It does not install the APK, transfer an account or launch Expo Go. If a browser blocks the app link, use manual pairing above.

**Checkpoint.** Desktop uses localhost:8000/admin. The phone uses the laptop's reachable address on port 8000. Both refer to the same running backend. A green health check alone does not prove account authorization.

---
## 5. Verify Guest, User and account isolation

**Guest.** Before signing in, browse the services. Check that personal favourites are unavailable. In standalone mode the account area prompts for a server connection. Return to the connected mode from section 4.

**User A.** On the phone open Settings → Account → Sign in or create an account → Create a new account. Use reader_one and a new disposable password. Select Create account. Registration signs the new user in. If it already exists, select Already have an account and sign in.

1. Clear the time filter. Open News, tap the heart on a story and note the exact title. Add one track and one video if available.
2. Go to Settings → Account → Favorites (Yêu thích). Reopen the story. Remove one saved item and verify that it disappears. Leave at least one item for comparison.
3. Open Content preferences (Tùy chọn nội dung). Select a publisher such as Tuổi Trẻ, plus one enabled Music and Video category. Reopen each tab and inspect its initial filter. Select All to reset a preference.
4. Close the app completely and reopen. Expect to sign in again. Use reader_one on the same server. Personal data should return. The device theme and language persist independently of login.

**User B.** Sign out and register reader_two with a different demo password. Check that reader_one's saved story and filters are absent. Save a different item. Sign back in as reader_one and compare the two lists. If the phone changes servers, use the account created on that specific backend.

**Negative test.** In a separate private desktop browser window, attempt to use reader_one on the admin console. The account must not receive administrative access. A regular user's credentials can be valid while an admin request is refused. Verify the catalogue remains unchanged.

| Role | Available to the reviewer | Restricted |
|---|---|---|
| Guest | Public content and local game | Private profile and administration |
| User | Own favourites and default categories | Other profiles and editorial writes |
| Admin | Desktop editing, history and diagnostics | No general ability to browse passenger profiles |

---
## 6. Demonstrate the editorial workflow

Keep the admin console and phone on the same backend. Use a fresh classroom database. Clear time filters and select All on the phone. Record the initial revision, playlist title and category. On a fresh database check History first. If there is no restorable entry, publish a baseline edit and record that revision before testing rollback.

1. Open **Danh mục** (Catalogue) → Music. Select an enabled playlist in an enabled category. Keep its existing provider ID. Change only the title to a distinctive test name such as Morning Ride Demo.
2. Select **Lưu nháp** (Save draft). Reopen the editor with the same admin. Confirm the draft is available. Refresh the phone. The public title and revision must still be unchanged. A second admin must not see the private draft.
3. Select **Xem trước và xuất bản** (Preview and publish). Inspect the difference. Confirm publication once and note the new revision. Refresh Music on the phone. Verify the category and playlist. A provider's own page may display its original title. Check the public catalogue and feed if needed.
4. Open **Lịch sử xuất bản** (History). Inspect the earlier saved revision. Choose Restore and confirm. The old content returns under a newer revision. Refresh the phone and verify the result. A discarded draft cannot undo an already published change.
5. For a conflict check, open the same revision in two independent admin sessions. Publish in the first, then submit the stale second edit. Expect a conflict. Reload and compare before retrying.
6. Open Video. A YouTube channel ID starts with UC followed by 22 characters. A playlist ID is the value after list= in a playlist URL. Use existing valid IDs for this demo. Avoid full URLs, duplicates and disabled categories.

**Diagnostics.** Open Nguồn dữ liệu (Sources) and Sức khỏe hệ thống (System health). Inspect freshness, CPU, memory and request latency. A new server needs time to accumulate samples. On an empty filtered video tab, clear the time filter first. Check known, live and unresolved lengths before considering a duration-cache clear. A clear may cause new lookups. It should preserve accounts and the published revision.

**Expected boundary.** The APK receives published changes on refresh. Standalone mode and another backend will not reflect the editor's changes. A saved draft never updates the public catalogue.

---
## 7. Optional rebuild and verification from source

Skip this page when using the submitted APK. Use a fresh checkout in a short path such as D:\LP. Install Node.js 24, npm, a compatible JDK (start with 17), and Android Studio with SDK Platform 37, Build Tools, Platform Tools, CMake and the NDK version requested by Gradle. Accept the SDK licences. Set JAVA_HOME and ANDROID_HOME to the installed directories. Use Linux containers for the separate backend.

```powershell
Set-Location D:\LP
node --version
java -version
Test-Path "$env:ANDROID_HOME\platform-tools\adb.exe"
Set-Location .\mobile
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
$env:EXPO_PUBLIC_API_MODE = "local"
npx.cmd --no-install expo prebuild --platform android --no-install
Set-Location .\android
.\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a" --no-daemon
Get-Item .\app\build\outputs\apk\release\app-release.apk
```

Wait for BUILD SUCCESSFUL. The generated android folder is local build output. Install the resulting APK by copying it to the phone or, with USB debugging and an authorized device, run the following from mobile\android.

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" devices
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r .\app\build\outputs\apk\release\app-release.apk
```

A different signing key prevents an in-place update. Prefer another test device or remove the old classroom installation only if you accept loss of its local settings. The supplied APK uses version 1.0.4, code 5. A fresh build need not have the same file hash.

**Optional backend tests.** With Python 3.12 installed, open another PowerShell at the project root. Use an isolated virtual environment. These tests do not require the admin password.

```powershell
Set-Location .\backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-tested.txt
.\.venv\Scripts\python.exe -m pytest -q
```

---
## 8. Troubleshooting and shutdown

| Symptom | Check and corrective action |
|---|---|
| Docker cannot connect or reports a missing pipe | Start Docker Desktop. Check Linux containers and wait until docker version shows a server. |
| No compose file or missing script | Return to the folder containing docker-compose.yml. Check Get-Location. |
| Port 8000 is in use | Identify the existing process. Stop only a known conflicting test service or reuse the correct running project. |
| Laptop health works but phone times out | Confirm laptop IPv4, shared network, no client isolation and a private firewall rule for TCP 8000 limited to the test subnet. Do not disable the firewall. |
| Account features require HTTPS | Check section 3, the filename and the network. After editing the environment, recreate the API using the command below. Prefer a trusted HTTPS deployment. |
| Wrong password or 401 | Use the correct backend and account. Sign in again after a restart. Repeated attempts may be throttled. |
| 403 after sign-in | Confirm the login has an administrator role and the transport is accepted. Do not promote a passenger account through registration. |
| Draft is visible only on desktop | Publish and refresh. Verify the exact same host, category visibility and filters. |
| Videos or tracks are missing | Remove the time chip, refresh, check Sources and test an unrestricted item. A live or unknown length cannot pass a time filter. |
| Metro error on launch | Install the supplied release APK rather than a development build. No Metro server is needed. |
| C++ path too long | Retry with a fresh checkout near the drive root. Avoid deeply nested Windows paths. |

**Inspect status and logs** from the repository root. Redact addresses and personal data before sharing logs.

```powershell
docker compose ps
docker compose logs --tail 60 api
```

**Finish the demonstration.** Sign out on both devices. Set ALLOW_INSECURE_LAN_AUTH=false in backend/.env. Apply the setting and then stop the service.

```powershell
docker compose up -d --force-recreate --wait api
docker compose down
```

The named volume keeps accounts, drafts and history for the same Compose project. Do not add -v if you want to retain data. For the next private demo, repeat section 3 with the same folder and existing accounts.
