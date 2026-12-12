# Development guide

Read [AGENTS.md](../AGENTS.md) for formatting, versioning, Git and screenshot requirements. See [setup](SETUP.md) for local development and deployment, and [requirements and limits](REQUIREMENTS-AND-STATUS.md) for shipped behavior.

## Module ownership

Keep the entry point in `src/App.tsx`. Compose screens in `app/` and `pages/`, share UI in `components/<feature>/`, and keep state and side effects in `hooks/`. Operator adapters and catalogue normalization belong in `services/`, worker orchestration in `workers/`, and storage boundaries in `storage/`.

## Data and navigation

- Validate stored and imported user data at the same boundary. Merge backups into the latest state after reading the file. Preserve bookmark order, exact visit identity and legacy preferences. Import limits are 10 MB and 1,000 bookmarks.
- Keep user data in `bus-coming-user-v1`. IndexedDB `bus-coming-v1` stores replaceable catalogues and checkpoints. Commit each complete provider generation atomically. Keep old data and successful timestamps on failure.
- Download and normalize off the main thread. Restore the Citybus index and cached details independently. Settings reports operator, joint-membership and timetable downloads separately. Fare editions use an independent verified record in the responses store. Run both Python publisher suites when changing the shared data flow. See [operator contracts](API-RESEARCH.md), [joint matching](JOINT-ROUTES.md) and [shared snapshots](CITYBUS-SNAPSHOTS.md).
- `useRouteNavigation` keeps a session stack for route details. Browser history stores the session and depth. Opening a same-stop row pushes a visit, while switching direction replaces the current route in memory. Back restores the previous page, including the selected variant, expanded tables and tapped row. A tab tap exits the route stack.
- Open a bookmarked route at the saved stop ID and sequence, aligning its ETA with the original panel. Keep the originating list offset through direction changes. A tab tap, route back button or back gesture should restore it. GlassNav reports changed selections. Handle a press and release on the already-selected tab even when the glass control consumes the click. The sticky tab bar occupies its actual height after the content so the last row can scroll above it. Fade scrolling content behind the glass and cover the full width below it, including the home indicator. Mobile search already keeps its content above the bar.
- Use the upstream controls and theme tokens described in [Glass](GLASS.md). Keep native dialog focus, Escape and form submission working. On mobile the route results scroll independently of the search controls, keypad and tab bar.

## App versions

Follow the version policy in [AGENTS.md](../AGENTS.md). Vite injects the package version into Settings and the Workbox cache identity. Keep backup and database schemas independent of app releases.

`useAppUpdate` owns registration. Keep one stable service-worker URL and scope, prompt activation and user-controlled reload. Offer an update only for a waiting replacement or a changed controller. First install and duplicate controller notifications must leave the current page usable.

## Verification

Run formatting, lint, unit tests, build and relevant Playwright checks. Vite development alone does not type-check or register a service worker. For startup, persistence or offline changes run `npm run test:offline`. After version/update wiring changes also run `node scripts/checks/update-smoke.mjs` against the rebuilt app.

Oxlint owns TypeScript lint rules. ESLint checks React, formatting and remaining core rules. `npm test` runs the app unit tests. The publisher workflow runs `npm run typecheck` and `npm run lint` separately. Keep fixture-backed browser tests independent of live operators. Record current verification and outstanding device checks in the status document.

When updating dependencies, verify a clean `npm ci`. The Cloudflare SDK override uses the current FormData implementation to avoid its deprecated DOMException shim. Workbox uses the maintained glob API. Check the publisher and the production precache after changing either override. npm pins install scripts for esbuild and workerd; fsevents ships its macOS binary.

## Maintenance scripts

Run commands from the repository root. Use Python 3.11+ for standalone data tasks. Node scripts use the project's Vite modules, Node fetch fixtures, Playwright browsers or Sharp image processing.

- `scripts/catalog/` builds route and fare releases. Run `npm run catalog:test` for both publishers, including the Python fare suites.
- `scripts/checks/` contains the [operator audits](API-RESEARCH.md) and production browser checks.
- `scripts/images/` contains the Safari renderer, fixtures and icon generator. Run `npm run icons` after changing the favicon SVG.

Run `python3 -m unittest discover -s tests` to replay the audit and capture tools against recorded operator responses.

## Published screenshots

Use installed macOS Safari for both the app and device frame. With Safari remote automation enabled, run `/usr/bin/safaridriver -p 4444` and `npm run dev -- --host 127.0.0.1 --port 4174` in separate terminals, then `node scripts/images/render-readme.mjs`. Restore the previous automation setting afterward.

Fresh public operator data may be collected for screenshots. Save dated responses and replay them in the isolated page and workers so the display stays consistent during capture. Refresh the base fixtures with `python3 scripts/images/capture.py transit` and `node scripts/images/capture-readme-variants.mjs`. The frame and safe areas simulate a phone on desktop Safari.

The light Saved example uses a separate replay clock for Hiu Tsui Street, an intermediate stop on 8P. Refresh its predictions with `python3 scripts/images/capture.py stop`. Render just this view with `node scripts/images/render-readme.mjs --comparison-only`. This targeted fixture includes full stop sequences for fare matching on selected additional routes and both operators for 118. It illustrates the comparison table and is not a complete timetable. The remaining images use the base transit fixture. The light route example shows the open 8P variant menu. Render it alone with `node scripts/images/render-readme.mjs --variants-only`.

Follow the geometry, transparency, settling delay and visual checks in [AGENTS.md](../AGENTS.md). Run `node --test scripts/images/readme-image.test.mjs`. Keep published PNGs under `docs/images/`, temporary captures and audit output under ignored `artifacts/`, and resumable publisher checkpoints under `.citybus-checkpoints/`.
