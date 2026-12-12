# Hong Kong bus API research

Use these public contracts and the dated regression fixtures when changing an adapter. Run `npm run audit:apis` for current observations. Use `npm run audit:apis -- --citybus N8P` to compare both directions of a specific Citybus route with its ETA sequences. Reports go under `artifacts/`.

## Sources and scope

- KMB / Long Win: https://data.gov.hk/en-data/dataset/hk-td-tis_21-etakmb
- KMB specification: https://data.etabus.gov.hk/datagovhk/kmb_eta_api_specification.pdf
- KMB dictionary: https://data.etabus.gov.hk/datagovhk/kmb_eta_data_dictionary.pdf
- Citybus: https://data.gov.hk/en-data/dataset/ctb-eta-transport-realtime-eta
- Citybus specification: https://www.citybus.com.hk/datagovhk/bus_eta_api_specifications.pdf
- Citybus dictionary: https://www.citybus.com.hk/datagovhk/bus_eta_data_dictionary.pdf
- NLB: https://data.gov.hk/en-data/dataset/nlb-bus-nlb-bus-service-v2
- NLB specification: https://www.nlb.com.hk/datagovhk/BusServiceOpenAPIDocumentation2.0.pdf

All selected endpoints use public HTTPS GET JSON, without API keys. Company namespaces must remain separate: KMB/LWB share an API; Citybus uses CTB; NLB uses numeric route IDs. New World First Bus services are now in CTB.

## KMB and Long Win

Base: `https://data.etabus.gov.hk/v1/transport/kmb`

| Endpoint                                                   | Purpose                                     |
| ---------------------------------------------------------- | ------------------------------------------- |
| `/route/`                                                  | All direction/service variants              |
| `/stop`                                                    | All stops, bilingual names and coordinates  |
| `/route-stop`                                              | All ordered route/stop relationships        |
| `/route/{route}/{outbound or inbound}/{service_type}`      | One route variant                           |
| `/route-stop/{route}/{outbound or inbound}/{service_type}` | One variant's stop list                     |
| `/stop/{stop_id}`                                          | One stop                                    |
| `/eta/{stop_id}/{route}/{service_type}`                    | Arrivals for selected stop/route            |
| `/stop-eta/{stop_id}`                                      | All arrivals at stop (optional alternative) |
| `/route-eta/{route}/{service_type}`                        | Route-wide arrivals (optional alternative)  |

Use the first three bulk endpoints for initial download. Join by route number, bound (`O`/`I`), service_type and stop ID. Sort sequence numerically. Preserve service variants and repeated stops. ETA must be filtered by direction AND stop sequence, not just route number. Hide untimed rows. Keep remarks attached to timed departures. ISO ETA includes Hong Kong offset. Metadata is updated daily and ETA approximately every minute.

Missing KMB stop metadata retains an explicitly labelled placeholder and its sequence. Exclude it from GPS results. The feed groups KMB and LWB.

On 5 December 2026 at 12:51 HKT, the [KMB stop feed for Prince Edward Station, Flower Market](https://data.etabus.gov.hk/v1/transport/kmb/stop-eta/889F84EBA6D9571A) returned route 171 outbound to South Horizons at sequence 11 under service types 1, 2 and 7. All three records had ETA 12:54:02, data timestamp 12:50:51 and empty remarks. The feed supplies no vehicle identifier to distinguish these records. The compact table groups matching predictions after service filtering.

### Route notices and verified suspensions

On 12 December 2026 the [KMB website announcement request](https://search.kmb.hk/KMBWebSite/Function/FunctionRequest.ashx?action=getAnnounce&route=102&bound=2) allowed cross-origin GET without credentials. This is an undocumented website endpoint. Request KMB bound 1 for O and 2 for I, including when the matched Citybus direction differs. Match the returned route and bound, display the localized title and link only to simple PDF or HTML filenames under KMB's announcement viewer. A notice can appear under both bounds even when only one is affected.

[Notice KBD2612 - 029](https://search.kmb.hk/KMBWebSite/AnnouncementPicture.ashx?url=1796797916_9360_0.pdf) identifies the eastbound Causeway Road suspension from 11 December 2026 at 10:00 until 5 January 2027 at 10:00 HKT. Verified service 1 on KMB 102 I and 106 O (EAFC59DD23C39D5C) and Citybus 102 I and 106 I (001213). Gloucester Road remains an alternative. Around 18:00 the 102 KMB feed still supplied predictions for the affected visit while Citybus returned an empty list.

Only add rules in `src/services/notices.ts` after checking the source document, exact operator visits, service and time window. Provide bilingual alternatives and boundary tests. The announcement JSON has no structured suspension details. Titles, empty responses and sequence gaps cannot authorize a rule.

## Citybus

Base: `https://rt.data.gov.hk/v2/transport/citybus`

| Endpoint                                        | Purpose                              |
| ----------------------------------------------- | ------------------------------------ |
| `/route/CTB`                                    | Complete route catalogue             |
| `/route/CTB/{route}`                            | Route endpoints                      |
| `/route-stop/CTB/{route}/{outbound or inbound}` | Ordered stop IDs for a direction     |
| `/stop/{six_digit_stop_id}`                     | Bilingual stop names and coordinates |
| `/eta/CTB/{stop_id}/{route}`                    | Arrivals for the selected stop/route |
| `/company/CTB`                                  | Company metadata (optional)          |

There is no documented all-stops bulk endpoint in this API. Fetch both directions per route, deduplicate stop IDs, then fetch each stop once. A direction can be empty for a circular/one-way route. Reverse displayed origin/destination for inbound. Keep IDs as strings to preserve leading zeros. Respect HTTP 429 and limit download concurrency.

For a unique stop visit, match stop identity and direction. The September 2026 N8P audit found Citybus ETA sequences offset from the route-stop catalogue. For repeated or unknown visits require the exact sequence. Keep supplied departure destinations and remarks. The public feed lacks a reliable scheduled/live flag. Do not extrapolate predictions from adjacent stops.

### Can a departure be identified as express?

On 5 December 2026 at 22:02:55 HKT the [Huanggang Port B13 feed](https://rt.data.gov.hk/v2/transport/citybus/eta/CTB/003939/B13)
returned the same three outbound times shown in the Citybus app. The app marked 22:10 and 22:20 as express
and listed skipped stops. The 22:30 departure had no such note. All three public rows had the same destination,
bound O, stop sequence 1, empty remarks in all languages and no trip or variant ID. Only the time and arrival
rank differed. Inbound rows at the same stop had sequences 32 and 42. Sequence can vary along different
itineraries but cannot distinguish these departures at their shared origin.

The [TD timetable](https://static.data.gov.hk/td/pt-headway-en/gtfs.zip) checked that evening had only one
outbound stop pattern (39 stops) for B13, route ID 1000730. Other routes including 38 and 788 had multiple
patterns even between identical endpoints. A scheduled pattern, the selected itinerary and arrival rank
cannot establish which stops a particular live bus serves. Citybus's public journey planner uses internal
web requests with session and CAPTCHA handling. No supported per-departure variant interface was verified.

For any route, preserve operator destination and remark text on the individual prediction as today. Leave
unmarked departures unclassified. If Citybus supplies a bilingual note, the existing arrival panel can show
it directly. For a separate feed, require a shared stable trip identifier or an explicit variant on the ETA
with an authoritative pattern mapping. Apply enrichment after visit filtering, retain the original ETA on
missing or ambiguous matches, and test mixed departures on multiple routes in both languages. Avoid inferring
express service from times, shorter stop lists or missing predictions at intermediate stops.

## New Lantao Bus

Base: `https://rt.data.gov.hk/v2/transport/nlb`

| Endpoint                                                                          | Purpose                                         |
| --------------------------------------------------------------------------------- | ----------------------------------------------- |
| `/route.php?action=list`                                                          | Route catalogue; `routeId` identifies a variant |
| `/stop.php?action=list&routeId={id}`                                              | Ordered stops, bilingual names and coordinates  |
| `/stop.php?action=estimatedArrivals&routeId={id}&stopId={id}&language={en or zh}` | English / Traditional Chinese arrivals          |

Preserve `routeId`; `routeNo` alone is ambiguous. Stop array order is the sequence. Names use `_e` and `_c`, unlike the other APIs. ETA field is `estimatedArrivalTime`; parse the timezone-less string explicitly as `+08:00`, including when the phone is abroad. `routeVariantName` and `message` carry useful service information. `departed` means departed from the origin, NOT passed the requested stop; do not filter it out. No synthetic GPS interpretation is made from the confusing `noGPS` field.

## Transport Department data

Use [TD joint membership and matching](JOINT-ROUTES.md) before combining operators. The [headway dataset](https://data.gov.hk/en-data/dataset/hk-td-tis_11-pt-headway-en) supplies static Citybus patterns, calendars and origin departures. Import the English GTFS ZIP and Traditional Chinese route/stop tables in the worker. Respect holiday exceptions, service-day times beyond 24:00 and exclusive frequency end times.

On 9 December 2026 Citybus listed Statue Square (001033) at outbound 720 sequences 14 and 16, and outbound 788 sequence 10. The 720 ETA feed returned sequence 14. When a timetable lists a stop once and neighbouring visits establish the direction, combine the matching Citybus sequences in one arrival panel. Suppress identical predictions echoed across sequences. Either saved sequence opens the same stop.

On 10 December 2026 Citybus listed Wing Wo Street (001185) at outbound 720 sequence 18 and inbound sequence 1. The ETA endpoint returned a successful empty list. The circular timetable lists this stop once at position 13 (TD 8008). When a closed loop changes direction between two uniquely matched adjacent stops and both legs fit, use the departing leg if it starts here. A terminating pattern still uses its arriving direction.

The uppercase Wing Wo Street label came from the unmatched TD timetable row. The app displayed the unavailable message without requesting an ETA. The October fixture reproduces this with only Citybus and TD data. Matching runs against cached catalogues in memory, so existing downloads need no migration. Citybus variant matches and ETA requests require Citybus stop metadata with a matching provider, ID and code.

For a longer stretch listed in both directions, the first inbound sequence can precede the actual turn. Require ordered visits and a unique shorter timetable with the same approach ending at the turn. Route 27 illustrates this at Braemar Hill. On terminating patterns such as 720P, consecutive duplicate final sequences can share predictions within the arriving direction.

Prefer a unique bilingual match within the existing 80 m search radius. On 25, 27 and 85A the TD pin for Braemar Hill Mansions lies closer to Oxford Court. For competing opposite platforms, a matching name and the exact missing sequence between two confirmed neighbours can resolve a single gap. See the [network audit](CITYBUS-STOP-AUDIT.md) for coverage and unresolved cases.

Map TD stops to unambiguous operator visits using ordered route evidence. Keep unmatched stops visible without ETA or save actions. Use the operator ID, direction and original sequence for every matched visit. The dated 720, 2X and 102 fixtures cover multiple patterns, a single pattern and a joint itinerary. A shared stop has no public timetable-to-live trip key.

## Adult boarding fares

The fare snapshot uses the Transport Department’s [bus route and stop sequences](https://static.data.gov.hk/td/routes-fares-geojson/JSON_BUS.json)
and [official section fares](https://static.data.gov.hk/td/routes-fares-xml/FARE_BUS.xml).
Join by TD route ID, route sequence and boarding sequence, taking the price to the final stop.
This represents the adult through fare. Short-trip rebates, concessions and interchange discounts
are outside the displayed price. The Settings date comes from the fare XML generation timestamp.

A selected Citybus timetable pattern uses its exact ordered TD stop IDs. For Saved, the operator
stop list and same-stop comparisons, match the operator and route number, then align ordered stops
using coordinates, names and neighbouring visits. KMB service variants favour exact complete
matches. A Citybus direction can combine ordinary and circular services. The bundle preserves
published alternatives as a range at a shared operator visit. The fare sort uses its lower price.
Older Citybus lists can reuse fares when the only additions are repeat visits and the older list has a unique ordered alignment with the same termini. Other stop-list changes require a new match.

NLB supplies regular and holiday fares for each operator route ID and stop directly through its
[government open-data feed](https://data.gov.hk/en-data/dataset/nlb-bus-nlb-bus-service-v2).
Sundays and [1823 public holidays](https://www.1823.gov.hk/common/ical/en.json) use its holiday table.

### Operator exceptions reviewed on 12 December 2026

The 8 December TD edition uses [supplemental fares](../scripts/catalog/operator-fares.csv) for missing
prices only. Each row requires the operator, route, bound, service and SHA-256 of the comma-joined
ordered stop IDs. Prices use one-based boarding sequences. Recheck the rows before enabling them
for a newer TD edition. [Earlier KMB lists](../scripts/catalog/previous-fares.tsv) preserve exact matches
for cached 278P and 288B itineraries from 11 December.

- Checked the [KMB route list](https://data.etabus.gov.hk/v1/transport/kmb/route/) and
  [KMB stop fares](https://search.kmb.hk/KMBWebSite/Function/FunctionRequest.ashx?action=getstops&route=101R&bound=1&serviceType=1).
  Use AirFare in stop order for the matching service and bound (1 outbound, 2 inbound).
  Check lengths and stop names, allowing truncated names and stop codes. KMB ticket notices
  take priority over placeholder or conflicting values for [regular pet buses](https://kmb.hk/news_detail.html?id=1389&year=2026)
  ($35) and [Christmas night tours](https://e.kmb.hk/news_detail.html?id=1463&year=2026)
  ($56, scheduled through 20 December). These are one-person, one-pet tickets.
- Checked the [Citybus route list](https://rt.data.gov.hk/v2/transport/citybus/route/CTB)
  against [Citybus route search](https://mobile.citybus.com.hk/nwp3/) and its
  [fare listing](https://mobile.citybus.com.hk/nwp3/printout1.php?code=X&l=1).
  Use the adult price at the matching stop ID in the same direction. Exclude alighting-only
  visits and [cancelled 795 stops](https://www.citybus.com.hk/en/uploadedPressRelease/22414_20261127_ENG.pdf#page=4).
  The [50K notice](https://mobile.citybus.com.hk/pdf/E202601564a03.pdf#page=3) limited the
  Tuen Mun Station–Castle Peak Hospital shuttle to 5 December. Review the endpoint exclusion
  in the catalogue and generator if the operator announces another run.

### Weekly fare inputs

The [shared data publisher](CITYBUS-SNAPSHOTS.md#fare-publication-and-offline-recovery) runs the
generator with `--online`. It uses the exact published Citybus stop lists and fetches KMB and
NLB lists afresh. For unmatched KMB visits it verifies bound, service, ordered stop names and
length against the operator stop table. Citybus route search uses a session per route number
and joins adult fares by bound and stop ID with checks for repeated visits and conflicting
prices. The historical supplement is used only for the manually reviewed PB and PN ticket
exceptions on exact itineraries. Recheck these when ticket notices change. New ordinary prices
come from published tables. The [3 January 2027 increase](https://www.info.gov.hk/gia/general/202612/08/P2026120800385.htm)
is a weighted average and cannot determine individual sections. The bundled edition and the CSV
below remain a dated baseline independent of the weekly releases.

### Network audit and reproduction

The [coverage CSV](FARE-COVERAGE.csv) records each checked operator itinerary, TD Citybus path,
missing boarding sequences and source gaps. The TD identity is route ID and route sequence.
Totals count boarding visits before the terminus. Empty operator directions are listed separately.

Using a fresh input directory for each edition, run:

```sh
python3 scripts/catalog/fetch_fare_inputs.py /tmp/bus-fares-YYYY-MM-DD
python3 scripts/catalog/generate_fares.py /tmp/bus-fares-YYYY-MM-DD src/services/fares/snapshot.tsv docs/FARE-COVERAGE.csv
python3 scripts/catalog/test_generate_fares.py
```

A separate comparison with the 8 December [TD timetable ZIP](https://static.data.gov.hk/td/pt-headway-en/gtfs.zip)
matched all 856 distinct Citybus stop patterns. The 55 KMB/Long Win and 30 Citybus route
numbers with stops but no same-operator record in the TD fare edition were also absent from
the timetable under those operators. Counts are per operator and can include a shared number.

The fetcher resumes completed files in that directory. The optional `--citybus-manifest URL`
reuses the app’s checksum-verified operator snapshot for Citybus coordinates and names. Every
route-stop list is still obtained from the operator. The 11 December Citybus collection used this option
and the TD fare edition dated 8 December 2026. KMB routes, links and stops were refreshed on 12 December. See the [implementation status](REQUIREMENTS-AND-STATUS.md#boarding-fares)
for measured coverage and remaining limits.
