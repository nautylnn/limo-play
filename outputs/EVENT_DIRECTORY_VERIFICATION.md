# Event directory verification — 30 October 2026

Implemented: default Browse events tab; game/status/text filtering; event details;
source/language selection; Watch now/replay; official YouTube/KICK players with
external fallbacks; persistent curated JSON catalog; list/detail API; source
validation and expiring manual live assertions. No scraping or automatic live
status integration is enabled.

## Checks

- Backend: 17 tests passed, including catalog filters, detail/404, invalid JSON,
  duplicate IDs, source target validation, stale LIVE and elapsed schedules.
- Mobile: 11 tests passed. New UI test selects Dota 2, opens details and dispatches
  the KICK source without any typed URL. Native modules are mocked.
- TypeScript: passed.
- Android Metro/Hermes export: passed; 625 modules, approximately 1.6 MB bundle.
- Catalog validator: 3 events, 4 sources.
- Existing HLS, room isolation and personal-player tests continue to pass.

## Data and boundaries

Publicly indexed EPL channels and Worlds 2025 YouTube highlights seed the catalog.
The supplied Liquipedia page was protected by human verification; it was not
scraped. Source provenance is recorded per entry. Search/indexed metadata is not
evidence of current playback or live status. No current teams/scores/schedules
were fabricated. LIVE/Upcoming filters initially return no entries.

Current official-provider playback was not verified on a physical Android phone.
KICK may show offline/access checks or reject WebView playback; Open KICK remains
available. YouTube embedding is subject to video permissions and app identity.
Hermes export is not an APK build. The project has not been tested at 500 users.

Catalog edits reload on each request; run scripts/validate_events.py before
refreshing the app. There is no publicly exposed admin mutation endpoint.
For genuine automatic schedules/live detection, an authorized data API/provider
integration and its credentials/usage rules are still needed.

See EVENTS_WATCH_NOW_GUIDE.md for restart and phone tests. Existing backend must
be restarted once to load the newly added /api/v2/events routes.
