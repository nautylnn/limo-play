# Contributing to Limo Play

Use the [setup instructions](README.md) to install the APK, run the Docker backend, and develop on Android. Develop on a topic branch and open a pull request against `main`. Describe the behaviour change and the checks performed. Check CI before merging.

| Area | Command | Working directory |
| --- | --- | --- |
| Docker | `docker compose config -q` | repo root |
| Backend | `python -m pytest tests -q` after activating `backend/.venv` | `backend` |
| Types | `npm.cmd run typecheck` | `mobile` |
| Mobile logic | `npm.cmd test` | `mobile` |
| Android bundle | `npx --no-install expo export --platform android --output-dir dist-ci` | `mobile` |

The Android bundle check confirms JavaScript and assets build. Device acceptance covers the installed APK (or Expo Go launch), Docker server connection, In-App Browser sign-in/handoff, rotation, offline Quick Blocks, and preference persistence. See [UI v5 review notes](docs/UI_V5_REVIEW.md).

Keep provider credentials in `backend/.env` only — never commit real `.env` files or embed API secrets in distributed APKs. Commit only `.env.example` files and track Expo dependency upgrades together with `mobile/package-lock.json`.

On a successful `main`-branch run, the **Verified source archive** job attaches the source ZIP and its SHA-256 checksum to the Actions run. Android APK builds are supported locally via Gradle (`assembleRelease`) or via Expo EAS preview builds (`npm.cmd run apk`) as described in [README.md](README.md).
