# Development setup and deployment

Use Node 22.19+ on the 22.x line or Node 24.11+, and npm. Run `npm ci` followed by `npm run dev`, or use the shared WebStorm run configuration. Open the displayed local URL. Settings shows provider download progress. Configure the [shared Citybus catalogue](CITYBUS-SNAPSHOTS.md) to avoid a full per-device crawl.

## Browser and iPhone checks

Install test browsers with `npx playwright install chromium webkit`, then run `npm run test:e2e`. The mobile WebKit profile uses a 440×956 CSS viewport at 3×. See the [development guide](DEVELOPMENT.md) for production and screenshot checks.

For phone layout checks, open the Vite LAN URL on the same Wi-Fi network. Geolocation and Home Screen offline caching require trusted HTTPS. For local HTTPS set `BUS_HTTPS_KEY` and `BUS_HTTPS_CERT` to PEM files for the reachable LAN address. Trust the issuing CA on the phone and keep private keys outside Git.

In Safari use Share → Add to Home Screen with **Open as Web App** enabled. Launch online once before testing offline. Safari and the installed app can have separate storage. Transfer bookmarks with Settings export/import. Inspect the connected phone through Safari's Develop menu.

## Production hosting

For Cloudflare Workers Builds, use `npm run build` followed by `npx wrangler deploy`. The root
`wrangler.jsonc` serves the built `dist/` as static assets and handles client-side navigation.
This keeps Wrangler from automatically installing a Vite plugin and rebuilding the app during
deployment. Check the package locally with `npx wrangler deploy --dry-run` after building.
The shared route and fare publisher uses its own configuration in `cloudflare/citybus.wrangler.jsonc`.

Run `npm run build`. Use `npm run preview` for local checks. Publish the complete `dist/` at the root of the authorized HTTPS origin. The production build includes the service worker.

Revalidate `/sw.js`, `/index.html`, `/` and the manifest with `Cache-Control: no-cache`. Serve `/sw.js` as JavaScript. Hashed assets can use `public, max-age=31536000, immutable`. Deploy atomically and retain previous hashed assets during rollout.

## Updating the installed iPhone app

Open the installed app online. Settings → **Check for app updates** downloads the new worker. Tap **Update and reload** when ready. Save pending edits first. For clients predating the updater, allow the download to finish, close every window of the installed app and reopen it. If the old build persists, check hosting cache headers. Preserve website data and bookmarks throughout.
