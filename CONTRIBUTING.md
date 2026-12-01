# Contributing to Limo Play

Use the [setup instructions](README.md) to run the app on Android. Develop on a
topic branch and open a pull request against `main`. Describe the behaviour
change and the checks performed. Check CI before merging.

| Area | Command | Working directory |
| --- | --- | --- |
| Backend | `python -m pytest -q` after activating the project virtual environment | `backend` |
| Types | `npm run typecheck` | `mobile` |
| Mobile logic | `npm test` | `mobile` |
| Android bundle | `npx --no-install expo export --platform android --output-dir dist-ci` | `mobile` |

The Android bundle check confirms JavaScript and assets build. Device acceptance
covers Expo Go launch, rotation, playback, offline games and preferences.
See [UI v5 review notes](docs/UI_V5_REVIEW.md).

Keep provider credentials in the backend's local environment. Commit only
example environment files. Track Expo dependency upgrades together with
`mobile/package-lock.json`. Coordinate upgrades with the Expo SDK version.

On a successful main-branch run, the **Verified source archive** job attaches
the source ZIP and its SHA-256 checksum to the Actions run. Use the hash to
check downloads. Follow the README from the extracted source package. Android
APK generation uses the separate EAS preview build described in the README.
