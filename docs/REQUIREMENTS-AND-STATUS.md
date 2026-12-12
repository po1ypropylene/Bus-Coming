# Requirements and implementation status

Last updated: 12 December 2026. This is the current behavior and verification scope; Git retains earlier implementation history. See [development](DEVELOPMENT.md) for architecture and invariants, [setup](SETUP.md) for local/phone testing and
deployment, and [API research](API-RESEARCH.md) for operator contracts and dated observations.

## Implemented behavior

| Area                     | Behavior                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operators                | KMB / Long Win, Citybus and New Lantao Bus; provider-specific route, direction, service and stop identities                                              |
| Languages and appearance | English and Traditional Chinese; Automatic (device), Light and Dark appearance                                                                           |
| Home Screen app          | Standalone manifest, install icons, safe areas, production offline shell and user-controlled app updates                                                 |
| Saved                    | Stop arrival cards, arbitrary named groups, edit/remove and persistent up/down ordering; filtering a group leaves other bookmarks in place               |
| Routes                   | Offline substring search with exact matches first, operator filters, paginated results and direction-specific stop lists                                 |
| Keypad                   | Catalogue-derived letters, reserved space for hidden letters, fixed number/action key positions, disabled invalid digits, clear/backspace and show/hide  |
| Direction switch         | Opens a uniquely matched opposite journey and clears expanded stops; preserves provider/service identities and handles NLB's separate route IDs          |
| Nearby                   | User-triggered location, permission/error state, accuracy and up to 40 closest stops within 1 km; coordinates remain on device                           |
| Settings                 | Language/appearance, provider and TD download status/timestamps, manual refresh, backup export/import, installation and app-update controls              |
| Catalogue downloads      | Automatic worker import, independent atomic provider commits, retry/backoff, resumable checkpoints and usable previous snapshots during refresh          |
| Citybus availability     | Early searchable index and on-demand cached route details before full import completes; optional validated shared snapshot with official-import fallback |
| Joint routes             | Automatic TD membership, conservative journey/stop matching, selectable KMB or Citybus stop names and badges, combined arrivals and preserved bookmarks  |
| Weekly refresh           | Seven-day age checks at launch, resume, reconnection and hourly while active; no promise of execution while iOS suspends the app                         |
| Accessibility            | Keyboard focus, translated labels, reduced motion, at least 44px touch controls, 13px captions and measured theme contrast                               |

Opening a bookmark expands the saved visit and aligns its ETA with the card. Tapping the selected Saved tab, using the route back button or swiping right from the left edge returns to the prior list position and selected group.

Citybus offers a Liquid Glass timetable variant menu only for multiple distinct, safely matched patterns. Automatic selection uses scheduled departures at the origin in Hong Kong time. A manual choice lasts for the open route. When Citybus lists multiple sequences for a single timetable stop and surrounding stops establish the direction, the stop has one arrival list and one save button. Saved visits use the same combined predictions. At a confirmed circular turnaround such as 720 Wing Wo Street, arrivals and saves use the departing Citybus direction. Paired joint journeys follow KMB’s stop list.

## Boarding fares

The [weekly publisher](CITYBUS-SNAPSHOTS.md) schedules route data for Monday 05:00 and fares
for Monday 06:00 Hong Kong time. Settings → Refresh route data checks both. The last verified
fare table remains usable during refresh and after failure, with a bundled fallback on first use.

The 12 December 2026 audit covered 2,341 nonempty operator itineraries. The snapshot has a price
or published range at all 34,368 KMB/Long Win visits, 16,718 of 16,751 Citybus visits and all
1,395 NLB visits before the terminus. The remaining 33 Citybus visits comprise 27 alighting-only
positions and six cancelled stops still in the 795 operator feed. The app preserves the feed's
sequence for ETA matching and leaves those prices blank. All 21,521 boarding visits across 856
distinct TD Citybus paths have published fares. [Per-itinerary results](FARE-COVERAGE.csv).

The expired 50K hospital open day shuttle is excluded from Citybus downloads and removed from
cached route lists, reverse indexes and on-demand details on startup. Saved bookmarks are retained.
Seasonal services remain searchable. Pet bus fares represent one person with one pet.

For 720 the old snapshot required an exact match against a different source’s stop list.
Both operator directions and all five TD paths now have boarding prices. Douglas Street toward
Grand Promenade is $8.7. Some stops around Central have different fares across variants.

Route details show fare changes between boarding stops and boarding fares
beside stop names, including on flat-fare routes. Saved cards show their fare unless
disabled in the card editor. Settings can hide fares throughout the app. Both choices are backed up.
The same-stop table highlights the cheapest known price and differences only while sorted by fare.
Unknown fares sort last and the terminal has a blank fare. The dated reference snapshot works
offline and loads independently of arrivals. See [fare coverage and matching](API-RESEARCH.md#adult-boarding-fares).

## Arrival correctness and presentation

On route stops and Saved cards, **Other routes at this stop** opens a table below the regular three-arrival card. Each row shows the next timed departure for another visit at the same operator stop ID. Visits without a prediction disappear. Tap Route, Destination or Fare to sort. Tap the selected header again to reverse the order. Route numbers sort numerically by default. Destination uses the departure’s published destination when available, falls back to the route destination and breaks ties by route number. Repeated visits retain their sequence for ETA filtering.

At one stop, the table combines KMB service variants when route number, direction, sequence, destination, exact prediction time and remark agree. It opens the lowest matching service number, normally service 1. Different times that round to the same minute stay separate, as do Citybus predictions on joint routes.

Tap anywhere in a row to open the full operator stop list with the exact stop visit expanded and its standard ETA card in view. Keyboard users can activate the route badge. The back arrow, browser Back and a right swipe from the left edge return one route at a time, restoring the table, sort order and tapped row. The app keeps the previous estimates in memory while refreshing. Selecting a tab exits the route stack.

The table needs the operator’s complete local catalogue. While visible, it checks up to four visits concurrently and refreshes 30 seconds after each batch, including when the table is empty. Failed updates retain the last estimate with a warning.

The interface uses neutral surfaces with a blue interaction accent. The bottom navigation, operator filter and route actions use the upstream Liquid Glass package. Operator badges keep their identifying colours.

- Route details prefix the destination heading with **To / 往** in the selected language.
- Regular cards sort supplied predictions chronologically before taking the first three. Equal-time departures remain
  distinct; untimed operator messages are hidden.
- Intervals up to one minute, including negative estimates, display **Due / 就到** at the same size as numeric predictions. Operator refreshes
  determine when predictions disappear. Overdue predictions are not proof that a bus has passed.
- Hong Kong clocks, operator remarks and relative fetch age remain visible. Regular cards use equal-width horizontal
  columns, including different destinations or remarks. Mobile countdowns shrink to fit narrow panels; clocks and
  supplied descriptions remain beneath their prediction, with longer notes wrapping within each column.
- Mixed departure destinations appear automatically. Tap an ETA card to show or hide supplied destinations,
  including when they are all the same. The choice lasts until the card remounts (including language changes); refresh/retry do not toggle it.
  Keyboard activation and English/Traditional Chinese accessibility labels are supported. Missing destinations stay absent.
- Requests run only for visible cards in a focused, visible, online document. For regular cards, after each completed request the next
  check is scheduled in 15 seconds for successful, non-partial results with one or two timed predictions; full cards,
  empty results, partial results and failures use 30 seconds. A 15-second memory cache and request deduplication limit
  automatic calls. Manual refresh/retry bypasses completed cached responses for every matched operator, sharing any
  active request. Automatic callers join an active refresh rather than reuse older cached data. Existing requests may
  finish after focus is lost. Failed, partial,
  offline or older-than-90-second results are explicitly stale; retries preserve known predictions.
- KMB retains exact direction/service/sequence matching. Citybus uses stop identity and direction for unique visits,
  retaining exact sequences for repeated/unknown visits because ETA sequences can differ from catalogue sequences.
  NLB timestamps are parsed as UTC+08:00; `departed` does not mean the bus passed the requested stop.
- No routes, GPS positions, departure destinations or arrival estimates are invented. Missing KMB stop metadata keeps
  an explicit placeholder and original sequence, without entering GPS results. Missing/null ETAs show supplied remarks
  or an unavailable state.

## App versions and updates

`package.json` is the single app-version source. Settings displays the full Semantic Version, and production
service-worker cache identities use the same value. Agents automatically advance patch/minor/major once per
completed shipped change set according to compatibility; see [versioning rules](DEVELOPMENT.md#app-versions).
The UI offers an update after the new worker has downloaded successfully, with activation and reload controlled
by the user. Changes to bundled assets also trigger detection through precache hashes. Backup and database schema
versions remain independent of app release numbers.

## Data preservation

Bookmarks, language and appearance are local to the browser/app, separate from replaceable route snapshots. Older backups and new installations default to Automatic. Legacy palette and glass preferences are ignored for rendering. The favicon and Home Screen icons use the blue brand. Older user data
and backups remain supported. Invalid imports do not overwrite existing data; valid imports merge by bookmark ID with
imported values winning conflicts. Existing positions remain, new IDs append in import order, and imported preferences
are restored. Exports preserve bookmark order.

IndexedDB schema version 2 preserves version-one snapshots and checkpoints while adding Citybus route-index/detail
stores. Refresh failures retain the last good snapshots and successful timestamps. Joint partners are derived from the
current TD catalogue, never trusted from backups or persisted as membership. A bookmark whose exact route/stop sequence
no longer exists shows unavailable and asks the user to save it again. App updates preserve localStorage and IndexedDB.

## Limits and verification

The December maintenance script changes passed build, lint, formatting, 179 app tests,
route publisher fixtures, nine fare tests, two Python replay tests and five image checks.
Production offline and update checks passed in Chromium and simulated WebKit. These checks
used recorded data and did not exercise live publication, Safari capture or a physical iPhone.

Version 1.11.0 passed build, formatting, lint, 179 unit tests, toolchain checks, the Citybus
publisher fixtures and nine Python tests. The app, shared catalogue and fare suites passed 52
cases in Chromium and simulated mobile WebKit, including retention after a bad checksum and
reload. Production offline and update smoke checks passed in both engines. A 12 December
local run of the weekly fare publisher used the live route manifest, TD and operator sources,
produced 3,197 fare rows and passed checksum and coverage checks. No publication was made.
The first scheduled production run, January prices and physical iPhone behavior remain unverified.

Version 1.10.3 passed build, lint, formatting, 177 unit tests, toolchain checks and four fare
publisher tests. Regeneration reproduced both output files byte for byte. Eight fare and Citybus
browser checks passed in Chromium and simulated mobile WebKit, including cleanup of a stale offline
catalogue. Production offline and update checks passed in both engines. Live checks covered KMB
and Citybus route listings and fare gaps. Physical iPhone behavior and network-wide service
operation remain unverified.

Version 1.10.2 passed the production build, lint, formatting, 176 unit tests and toolchain checks.
Six fixture-backed fare checks passed in Chromium and simulated mobile WebKit, including the
expanded stop panel with no fare line. Production offline and update checks passed in both engines.
Physical iPhone and live operator checks were outside this verification.

Version 1.10.1 passed the production build, lint, formatting, 176 unit tests and three publisher
tests. The app, route variant and fare suites passed 70 browser cases in Chromium and simulated
mobile WebKit. The regressions cover the Douglas Street bookmark, the circular timetable and a
cached 720 list predating an additional Statue Square visit. Production offline and update checks
passed in both engines. The audit measures data coverage; physical iPhone behavior and the fares
actually collected on vehicles were not verified.

Version 1.10.0 passed build, lint, formatting, 173 unit tests and toolchain checks. The fare,
app, route variant and accessibility suites passed 69 browser cases in Chromium and simulated
mobile WebKit; the Chromium-only Lighthouse case skipped WebKit. Fare-specific cases exercised
360px and 430px layouts, comparison order, focused navigation, saved preferences and a failed
fare download. Offline and update smoke checks passed in both engines. Physical iPhone behavior
and operator-wide fare accuracy remain unverified.

Version 1.9.4 passed the production build, formatting, lint, 168 unit tests and toolchain checks. Chromium and simulated mobile WebKit passed 22 route variant and joint route cases. Offline and update checks passed in isolation after intermittent WebKit failures. The cached 720 regression verifies the Citybus request and empty response display. The [network audit](CITYBUS-STOP-AUDIT.md) records data sources and remaining unmatched visits. Physical iPhone behavior and live predictions across the network remain unverified.

Version 1.9.3 passed the build, formatting, lint, 162 unit tests and toolchain checks. Chromium and simulated mobile WebKit passed 28 targeted browser cases and the offline and update checks. Fixtures covered combined Citybus predictions, duplicate removal and reopening an alternate saved sequence. Physical iPhone and live ETA checks remain unverified for this change.

Version 1.9.2 passed clean installs, build, lint, formatting, 162 unit tests, toolchain and publisher checks. Chromium and simulated mobile WebKit passed 21 targeted browser cases plus offline and update checks. Lighthouse ran only in Chromium. npm reported zero vulnerabilities.

Using Node 24.22.1 and npm 10.9.2 locally, Wrangler 4.172.1 packaged all 14 app assets in a dry run. The local Worker served the app, navigation fallback, service worker and manifest. The separate catalogue configuration passed a dry run with a placeholder asset. Hosted deployment and physical iPhone behavior remain unverified.

Version 1.9.1 passed the production build, formatting, lint, 162 unit tests and toolchain checks. Chromium and simulated mobile WebKit passed 26 targeted browser cases and the offline and update checks. Live Citybus data confirmed the repeated 720 visit and sequence 14 predictions. Browser tests used fixtures for separate arrivals, saving and reopening. Physical iPhone testing remains outstanding.

Version 1.9.0 passed the production build, formatting, lint, 161 unit tests and toolchain checks. Chromium and simulated mobile WebKit passed 18 targeted browser cases and the production offline smoke check. Fixtures covered switching joint stop names, reopening existing bookmarks, combined arrivals and direction changes. Physical iPhone and live operator checks remain outstanding.

Version 1.8.1 passed the build, lint, formatting, 158 unit tests, toolchain checks and 44 app and joint-route browser cases in Chromium and simulated mobile WebKit. A live KMB stop response confirmed the repeated 171 prediction on 5 December. Fixture tests cover exact matching and opening the regular service. Physical iPhone verification remains outstanding.

Version 1.8.0 passed the build, formatting, lint, 157 unit tests and toolchain checks. The browser suite passed 129 cases across Chromium and simulated mobile WebKit, with the Chromium-only Lighthouse case skipped on WebKit. Ten navigation cases passed again after the final scroll adjustment. Production offline and update checks passed in both engines. Tests used fixtures and simulated edge gestures. Physical iPhone gestures and live operator data remain unverified for this change.

Version 1.7.0 passed the build, formatting, lint, 157 unit tests, toolchain checks and production offline and update checks. Across the full run and a rerun after correcting the save-button test selector, 127 browser cases passed in Chromium and simulated mobile WebKit. The Chromium-only Lighthouse case skipped WebKit. Coverage includes the 320px table, sorting, empty results becoming available, menu keyboard navigation and saved-stop alignment. Physical iPhone and live operator checks remain outstanding.

Version 1.6.0 passed the production build, lint, formatting, 157 unit tests and toolchain checks. The app, arrival replacement and accessibility suites passed 39 cases across Chromium and simulated mobile WebKit, with the Chromium-only Lighthouse case skipped on WebKit. Both browsers also passed the expanded Traditional Chinese Saved check. These checks used fixtures. Physical iPhone and live operator behavior remain unverified for this feature.

- Nearby uses straight-line distance. Routes, stop metadata and online predictions depend on operator coverage. Ambiguous joint stops and timetable variants can have partial or unavailable arrivals.
- Local bookmarks have no cloud sync. Browser eviction or reinstall can remove them. Safari and the installed Home Screen app can use separate storage. Export/import transfers them.
- Physical iPhone checks cover installation, native edge gestures, safe areas, VoiceOver, large text, real GPS permissions and performance. Mobile WebKit automation exercises simulated geometry and input.
- Local production smoke tests exercise offline reload and explicit update activation. Hosting headers, Cloudflare publication and live API availability require separate checks.

Version 1.5.2 fades scrolling content behind the glass and keeps the area below the tab bar clear. Chromium and mobile WebKit pixel tests verify that changing the underlying content leaves the entire bottom strip unchanged in both appearances. Mid-route checks cover hidden tap targets at phone and desktop widths. The Saved regression adds six bookmarks, checks the bottom strip midway and at the end, and verifies the return position. All 156 unit tests and 121 browser cases passed, with the Chromium-only Lighthouse check skipped on WebKit.

The six README screenshots use desktop Safari 27.2 for the app and simulated iPhone frame.
The page and workers replay operator responses recorded on 12 December 2026, including a separate
set of predictions for selected routes at Hiu Tsui Street. The fare manifest returned HTTP 404 during
capture, so the replay preserves that response. The viewport and usable area both measured 393×852
CSS pixels. Each published PNG measures 1533×2904 pixels.
All six images were reviewed on light, dark and checkerboard backgrounds after loading, font and
animation readiness and a three-second settling delay. Safari reported active backdrop blur in both
appearances. All five README image tests passed.

## Route notices and stop suspensions

Expand KMB route notices on KMB routes and matched joint journeys to load current titles and open the original documents. Reopen to retry. This requires network access. Citybus-only and NLB routes have no announcement feed here.

The bundled [verified rule](API-RESEARCH.md#route-notices-and-verified-suspensions) marks Victoria Park on Causeway Road for island-bound 102 and 106 during the published exhibition window. Route and Saved panels show alternatives in place of predictions. Nearby and same-stop comparisons omit suspended visits. The device clock controls activation and expiry, including offline. Bookmarks and catalogues stay intact. New arrangements or early cancellations require a reviewed rule update.

On 12 December 2026, verification covered direction and stop identity, time boundaries, notice filtering, failed requests, retry and expiry on an open route. Chromium and emulated WebKit passed the notice, joint-route, direction and arrival checks plus production offline and upgrade smoke tests. Chromium Lighthouse covered both languages. No physical iPhone validation.
