# Jointly operated routes

Joint membership comes from Transport Department open data; there is no route-number allowlist in the application.

## Official source

- [TD bus route dataset](https://data.gov.hk/en-data/dataset/hk-td-tis_23-routes-fares-geojson)
- [CSDI dataset](https://portal.csdi.gov.hk/geoportal/?datasetId=td_rcd_1638844988873_41214)
- [Dataset metadata](https://portal.csdi.gov.hk/geoportal/rest/metadata/item/td_rcd_1638844988873_41214)
- [Public FeatureServer query](https://portal.csdi.gov.hk/server/rest/services/common/td_rcd_1638844988873_41214/FeatureServer/0/query)

GET the query endpoint with these URL-encoded parameters:

```text
f=json
where=COMPANY_CODE IN ('KMB+CTB','LWB+CTB')
outFields=OBJECTID,COMPANY_CODE,ROUTE_NAMEE
returnGeometry=false
orderByFields=OBJECTID
resultOffset=0
resultRecordCount=1000
```

Read `features[].attributes.ROUTE_NAMEE`, deduplicate, and paginate while `exceededTransferLimit` is true. Encoding `+`
correctly is essential. Neither an API key nor a backend proxy is needed. Dataset membership can
precede or lag operator catalogues; only currently available operator records can be paired. The TD route feed is not
itself an ETA feed.

## Lifecycle and storage

`services/joint/catalog.ts` runs inside the existing catalogue worker, independently of the operator downloads. It
persists the normalized membership and successful download timestamp under `td-joint-routes-v1` in the existing
IndexedDB `responses` store. No database version or bookmark schema change is needed. This key is outside operator
checkpoint URL namespaces, so their cleanup does not delete it.

Startup restores the last successful membership. Refresh uses the existing seven-day policy, resume/reconnection checks
and Settings refresh button. Downloads do not block search or ETAs. Settings displays the TD download timestamp and
failures. Empty, malformed, failed or incomplete paginated responses never replace the previous catalogue. On the first
launch without TD data, routes remain separate until valid membership arrives. iOS cannot refresh while it suspends the
app.

## Journey and stop matching

1. TD must explicitly designate the number as KMB+CTB or LWB+CTB. Number equality alone is never sufficient: the
   unrelated KMB and Citybus **2X** remain separate.
2. Pair only KMB's standard service (`service === '1'`) with a unique Citybus journey. Match both translated endpoints
   after punctuation/spacing normalization. When endpoint spelling differs, complete stop data can establish the same
   journey through at least three unambiguous ordered matches covering at least 70% of the longer stop list. Ambiguous
   pairs and special KMB services stay separate.
3. Never equate provider `O`/`I` codes. The live **106** fixture has KMB outbound paired with Citybus inbound; **102**
   uses matching bounds. Both directions are tested.
4. Match stops using unique visits and mutual nearest candidates along the paired journey. The distance threshold is
   60m, or 150m when normalized stop names agree in English or Traditional Chinese. The full KMB name may also
   match the Citybus name before its first comma, which often introduces a road name. This exception applies only
   to stops. Reject alternatives within 10m of the best candidate,
   repeated stop IDs, missing metadata, and matches that cross route order. This is conservative geographic inference,
   not an official provider-stop crosswalk.
5. Preserve each operator's stop ID, bound, service and original sequence for its ETA call. Existing KMB strict
   filtering and Citybus's N8P unique-stop sequence exception remain intact.

`jointPartners` is derived session data on route objects. The search list uses one KMB-led row; either operator filter
includes it. The original route IDs remain indexed so old Citybus and KMB bookmarks continue to resolve without
migration or rewriting. New bookmarks strip derived partners. Stored backup fields never authorize membership: the
current TD catalogue does.

Settings → Joint route stop names selects KMB / LWB (default) or Citybus. The choice sets the
route badge colour and the bilingual names of matched visits, including existing bookmarks.
The optional `jointOperator` preference travels in backups. Names are resolved from the current
snapshots or on-demand Citybus details. Missing or ambiguous matches retain their original names.
Switching preserves bookmark IDs, groups, order and the operator visit used for arrivals. Nearby
lists physical stops under their own operator names, since a stop can serve unrelated routes.

Paired journeys use KMB's standard stop list and order. Citybus can list extra stops that the regular
journey skips. For example, 102 toward Shau Kei Wan has 34 displayed stops. Oi Yin Street is stop 33
and uses Citybus sequence 35. Opening through Citybus retains matched Citybus visit IDs for saved and
nearby selections. Nearby omits Citybus route links outside that itinerary. An unmatched KMB visit uses KMB arrivals with a partial-data notice. This choice
depends on the completeness of KMB's list. Citybus details can load on demand.

## Arrivals and failures

Fetch each matched operator independently and retain successful predictions when a partner fails. Show partial coverage for failures or unmatched stops. Preserve equal-time departures, timed remarks and each operator's identity. See [arrival behavior](REQUIREMENTS-AND-STATUS.md#arrival-correctness-and-presentation) for polling and presentation.

The dated 102/106 captures in `src/services/joint/fixtures/` exercise matching. Event services absent from TD and ambiguous journeys remain separate.
