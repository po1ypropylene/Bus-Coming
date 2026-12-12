# Shared Citybus and fare catalogues

The app can download a complete Citybus catalogue from Cloudflare Static Assets instead of repeating thousands of
operator requests on every device. A separate, assets-only Worker named `bus-coming-citybus-data` serves the files.
The same Worker hosts weekly fare snapshots for all operators. The publisher deploys data separately from the app.
No KV, R2, paid Worker plan or Cloudflare Cron Trigger is required.

## Set up publishing

1. Push the [route and fare workflow](../.github/workflows/route-fare-catalogs.yml) to the GitHub repository's default branch. Scheduled workflows run from that branch.
2. In Cloudflare, create a scoped API token with **Account → Workers Scripts → Edit**, restricted to the account that
   will host the data Worker. Copy the account ID from the dashboard. Do not put the token in source or chat.
3. In GitHub **Settings → Secrets and variables → Actions**, add repository secrets `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`. Add repository variable `CITYBUS_PUBLISH_ENABLED` with value `true`.
4. Run **Actions → Publish route and fare catalogues → Run workflow** with **routes**. This first collection still takes time, but only the
   publisher performs it. A failed crawl never reaches the deployment step. The first deployment creates the separate
   data Worker; its name is in `cloudflare/citybus.wrangler.jsonc` and can be changed before enabling the workflow.
5. Find the data Worker's HTTPS address in Cloudflare. Add GitHub variable `CITYBUS_MANIFEST_URL`, for example
   `https://bus-coming-citybus-data.YOUR-SUBDOMAIN.workers.dev/manifest.json`. Subsequent runs retain the previous
   snapshot file so clients holding its manifest can finish downloading it during a deployment.
   Run the same workflow with **fares** to bootstrap fare data, or wait for its scheduled run.
6. Set `VITE_CITYBUS_CATALOG_URL` to that same manifest URL in your **application build environment**. This is a public
   URL, not a secret. It must be present when Vite builds; setting it only as a runtime Worker binding has no effect.
   For Cloudflare Git-connected Workers Builds (build command `npm run build`, deploy command
   `npx wrangler deploy`), open the **app Worker → Settings → Builds → Production**. Scroll to the **Variables and
   secrets** section inside Builds and add a plain-text build variable named
   `VITE_CITYBUS_CATALOG_URL`, with the complete manifest URL from step 5 as its value. Save it, then trigger a new
   production build (for example, retry the latest production build or push a new commit to `main`). Merely redeploying
   previously built files does not incorporate the variable. Keep the existing build/deploy commands. This variable
   belongs to the app Worker's build settings; it is separate from the general runtime Variables and Secrets section
   and from GitHub's `CITYBUS_MANIFEST_URL`. A separate custom data domain is optional.
7. Check the manifest returns JSON, and its referenced snapshot returns JSON with `Access-Control-Allow-Origin: *`.
   On a new browser profile, Settings should reach Citybus **Ready offline** after the shared download. On an existing
   profile, use manual data refresh. Verify a Citybus route, saved stop and offline search without clearing user data.

The two Monday jobs request **05:00 Hong Kong time for routes** and **06:00 for fares** (Sunday
21:00 and 22:00 UTC). Both support manual runs. GitHub may delay scheduled starts. A shared
concurrency group serializes publications. Each job verifies and retains the other catalogue and
its previous file because each deployment replaces all assets. The root manifest contains the
current fare hash after bootstrap. Missing or mismatched retained data then stops publication.
A failed fare generation gets up to three attempts two minutes apart. A failed job leaves the
deployed assets intact. Check the Actions log before retrying a persistent validation failure.
It has a 90-minute job timeout. GitHub standard runners are free for public repositories; private repositories consume
included Actions minutes. Public scheduled workflows can be disabled after 60 days without repository activity.
Check GitHub run failures and periodically check the manifest timestamp. The client rejects snapshots at least seven days old. For routes it can use the official importer.
For fares it keeps the last verified offline edition or the bundled baseline.

## Local generation and manual publication

Install Python 3.11+ and curl alongside the Node version in [setup](SETUP.md#run-locally) and run `npm ci`. Run `npm run catalog:test` for isolated route and fare publisher fixture checks. Run
`npm run catalog:generate` to collect data into `.citybus-public/`. The generator bundles
the app's existing Citybus normalizer with Vite, so route identity and stop normalization stay consistent. It limits
concurrency to four and retries with backoff/Retry-After handling. Successful raw responses are saved in
`.citybus-checkpoints/`; a retry within 24 hours resumes that interrupted generation. Completed generations clear their
checkpoints; subsequent runs fetch the operator again. Checkpoints are ignored by Git and are local to a runner:
GitHub retries on a new runner start from scratch. These raw files contain public operator data only.

For every subsequent publication, set `CITYBUS_PREVIOUS_MANIFEST_URL` to the deployed manifest URL before generating.
A 404 allows first publication; other failures to retrieve/verify the previous generation stop publication.
Never manually deploy output from a failed run. Run `npm run fares:generate` with the same variable to stage a fare publication from the
published routes. Check both manifests in `.citybus-public/` before manual deployment. Use the
same deploy command for either job. The generated route manifest retains its collection time
when the fare job runs. The fare manifest retains its collection time when the route job runs.

Authenticate Wrangler with `npx wrangler login` on your machine, then use `npm run catalog:deploy`. Alternatively supply
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` through your secure environment. Tokens are publisher-only and never
included in the browser build. Use the workflow for routine updates; avoid competing manual deployments while it runs.
To disable publishing, set `CITYBUS_PUBLISH_ENABLED=false` or disable the workflow. To return clients to direct operator
imports, remove `VITE_CITYBUS_CATALOG_URL`, rebuild and redeploy the app. Neither operation resets IndexedDB or
bookmarks.

## Contract and failure behavior

`manifest.json` contains schema version 1, the collection-start timestamp in milliseconds, a content-addressed snapshot
filename, SHA-256 and UTF-8 byte length. Snapshots contain normalized Citybus routes/stops and schema version 1. The
client validates timestamps, identities, names, coordinates, sequence ordering, references, byte count and hash, and
rebuilds the reverse stop index. Repeated stop visits and leading-zero stop IDs remain intact. Empty upstream directions
are omitted by the existing normalization. The timestamp records collection time, not an invented operator revision.

The app checks on launch, hourly while visible, on resume and reconnect when a Monday publication is due. It also checks on manual refresh. It reuses an equal/newer local snapshot without
fetching the body, and atomically commits validated replacements to the existing IndexedDB snapshot store. It never
clears bookmarks, preferences or databases. Missing, corrupt, stale or incompatible shared data falls back to the
existing official importer, including early search, on-demand details and checkpoint resumption. If both sources fail,
the previous snapshot remains usable and the existing bilingual refresh error is shown. A storage failure propagates
without starting another network crawl. Settings shows a bilingual warning if a fare refresh fails.

Static snapshot files have long-lived immutable caching; the manifest revalidates. Both are CORS-enabled. The data
Worker has no executable request handler and no HTML fallback. Generation refuses files larger than 24 MiB, below
Cloudflare's 25 MiB per-asset limit. One previous snapshot is retained on each publication. Very old manifest URLs may
404 after later releases; clients safely retry through the official importer.

## Fare publication and offline recovery

The app derives `fares/manifest.json` relative to `VITE_CITYBUS_CATALOG_URL`. No separate domain,
token or app build variable is needed. With that variable unset the app uses bundled prices.
Each versioned JSON body contains the fare TSV and an `effectiveFrom` timestamp in milliseconds.
The worker verifies the manifest, byte length, SHA-256, providers, ordered sections and prices
before writing a single IndexedDB responses record. A slower tab cannot overwrite a newer
publication. This record is separate from operator checkpoints and survives offline restarts.
A delayed publication stays due until a new collection reaches the app. Settings → Refresh route
data checks both catalogues immediately. The displayed date is the TD source date.

The publisher reads the verified Citybus paths and fetches current KMB, NLB, TD and holiday
inputs. See [fare matching](API-RESEARCH.md#adult-boarding-fares). It rejects a regressing TD date,
a drop of more than 2% in known visit counts per source, lost known prices on matching paths
and changes exceeding both $5 and 50% on those paths. Check the upstream records if a guard
trips. For a known future edition set `FARE_EFFECTIVE_DATE` (YYYY-MM-DD) when generating.
The publisher defers detected increases on matching paths before 3 January 2027 until that date,
including across repeat publications. The app keeps the active edition alongside a pending one
and switches at Hong Kong midnight even offline. If prices first appear after the effective date,
they reach devices after the next successful publication and refresh.
