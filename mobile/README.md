# Android client

Install the separately submitted ARM64 APK or use the [build instructions](../README.md#building-the-android-apk). An update requires a compatible signing certificate. Use a spare device if the existing installation has a different signature. Uninstalling clears local data.

## Source review

Use Node.js with npm and the Android SDK. From this directory run:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd start
```

The Metro QR opens the development project with a compatible Expo client. The server-pairing QR configures an installed Limo Play app. They serve different purposes.

## Demo sequence

1. Open Discover in standalone mode. Toggle each time chip twice and verify the unfiltered list returns. Reading time is estimated from available text.
2. Open a news item. Change tabs, return and check continuation. Try the in-app browser and external routing separately.
3. Open a playlist and a video. Rotate the phone, test Back and try the provider fallback if embedding is restricted.
4. Start Quick Blocks, disable connectivity, place a shape, undo and resume a round. Reconnect before testing server features.
5. In Settings change language and theme. Restart and check persistence. Use the [backend guide](../backend/README.md) for server pairing and accounts.

Entry points: App.tsx, src/content/HubApp.tsx, src/api.ts, src/ui/AccountProvider.tsx and src/game/blockPuzzle.ts. Never place provider secrets in public Expo variables.
