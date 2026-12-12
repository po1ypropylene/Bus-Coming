# Citybus stop audit, 10 December 2026

The audit compared the 1.9.3 and 1.9.4 matchers on the same inputs. Each row counts one visit in a selectable timetable pattern. A stop can appear in several patterns. Patterns offered in both directions count once. The comparison checks whether the app can request arrivals for the correct operator. It cannot establish whether a bus is currently due.

## Coverage

Citybus published 409 route numbers. Both direction lists were checked for each number. There were 690 nonempty directions on 400 numbers and 2,594 distinct stop IDs. Neither direction listed stops for 9C, 43R, 976S, B7X, H0, NT3, ONPA, TCD4 or X55. The app keeps its separate joint itinerary rules for the 90 numbers identified by the Transport Department as joint services.

All route lists and stop IDs came directly from Citybus. The operator returned HTTP 403 during collection and again after a slower retry. Citybus supplied names and coordinates for 1,873 stops. For the other 721, the audit used Citybus records from [HK Bus Crawling](https://github.com/hkbus/hk-bus-crawling) (routeFareList.min.json, Git blob `88800f2117fd0f5d2f6e96eeef22db12ccafbb79`). Every supplemental ID appeared in that dataset’s Citybus lists. On the 1,873 overlapping records, both names agreed and coordinates differed by at most 0.000005 degrees. The supplemental data was used only for this audit.

The timetable and joint register came directly from the Transport Department. The audit did not inspect an individual device or the deployed shared snapshot.

The audit used the app's English and Traditional Chinese timetable importer and variant selection rules. It checked the operator, stop ID, code and route sequence of each linked visit. All linked visits used Citybus identities. The only all-capitals operator name in the combined data was SKYCITY (003816), from the supplemental records. All unresolved labels came from the Transport Department timetable.

## Results

Across 323 selectable patterns on 101 route numbers, 839 of 8,545 visits previously lacked a match. The revised rules restored 405 visits on 63 routes and retained all previously linked visits. Five existing links on 25, 27 and 85A changed from Oxford Court to Braemar Hill Mansions. All 720 and 720P visits now match. The remaining 434 visits span 43 route numbers and 194 distinct timetable stop IDs. These counts describe catalogue matches, not live ETA availability.

The [720 itinerary](https://hkbus.fandom.com/wiki/城巴720線) distinguishes circular and terminating trips at Wing Wo Street. The [27 itinerary](https://hkbus.fandom.com/wiki/城巴27線) places the turn at Braemar Hill, several stops after Citybus starts its inbound list. These references helped interpret the routes. The app uses official data for matching.

## Repeat the audit

Run `node scripts/checks/audit-citybus-stops.mjs path/to/snapshot.json` with a [Citybus snapshot](CITYBUS-SNAPSHOTS.md). The script validates the snapshot, downloads current TD data and runs the app’s matcher. Its JSON output lists uppercase Citybus names separately from unmatched timetable visits. Invalid operator links fail the audit. The script does not modify app storage or poll live arrivals.

## Remaining timetable stops

Each line identifies the route, the Transport Department pattern and the one-based positions shown in the app. The example is the first unresolved stop in that pattern. These visits remain visible with an explanation. Arrivals and saving stay unavailable until the operator visit can be identified.

| Route | Pattern               | Positions        | First unresolved stop                                      |
| ----- | --------------------- | ---------------- | ---------------------------------------------------------- |
| 4     | TD:1000083:493462754  | 9                | WAH FU (SOUTH)                                             |
| 4     | TD:1545:1941928757    | 1                | WAH FU (SOUTH)                                             |
| 4     | TD:1571:1622167136    | 9                | WAH FU (SOUTH)                                             |
| 4     | TD:8254:4241750326    | 5                | WAH FU (SOUTH)                                             |
| 4     | TD:8580:3118340421    | 25               | WAH FU (SOUTH)                                             |
| 9     | TD:1637:2751995649    | 16               | 1 SHEK O ROAD, SHEK O ROAD                                 |
| 9     | TD:8272:878939843     | 2, 6             | SHEK O                                                     |
| 9     | TD:8487:2181254030    | 5                | 4 SHEK O ROAD, SHEK O ROAD                                 |
| 9     | TD:8487:2994759665    | 13, 15           | QUARRY, SHEK O ROAD                                        |
| 9     | TD:8488:3124099632    | 13               | QUARRY, SHEK O ROAD                                        |
| 11    | TD:1000276:1286414805 | 19–31            | PARK GARDEN, TAI HANG DRIVE                                |
| 11    | TD:1495:3854613131    | 19–31            | PARK GARDEN, TAI HANG DRIVE                                |
| 11    | TD:8447:307388608     | 19–31            | PARK GARDEN, TAI HANG DRIVE                                |
| 12    | TD:1749:968999167     | 11–19            | CARITAS CENTRE, CAINE ROAD                                 |
| 12    | TD:1750:2111263940    | 12–26            | CARITAS CENTRE, CAINE ROAD                                 |
| 12A   | TD:1507:1431346552    | 15–16            | STATUE SQUARE, CHATER ROAD                                 |
| 12A   | TD:8483:170031456     | 14–15            | JARDINE HOUSE, CONNAUGHT ROAD CENTRAL                      |
| 12A   | TD:8484:4174835102    | 11–12            | ST. JOHN'S CATHEDRAL, GARDEN ROAD                          |
| 14    | TD:1741:206823421     | 22               | ST. STEPHEN'S COLLEGE PREPARATORY SCHOOL, WONG MA KOK ROAD |
| 14    | TD:1741:3299616400    | 1–2, 4–6         | STANLEY FORT, WONG MA KOK ROAD                             |
| 14    | TD:8108:66145644      | 22–30            | ST. STEPHEN'S COLLEGE PREPARATORY SCHOOL, WONG MA KOK ROAD |
| 14    | TD:8111:2297568018    | 22, 24, 26       | ST. STEPHEN'S COLLEGE, TUNG TAU WAN ROAD                   |
| 14    | TD:8111:4264697253    | 1–2, 4–5, 7–10   | STANLEY FORT, WONG MA KOK ROAD                             |
| 14    | TD:8112:1980879630    | 22–23            | ST. STEPHEN'S COLLEGE, TUNG TAU WAN ROAD                   |
| 14    | TD:8113:920072521     | 22–28, 30–34     | ST. STEPHEN'S COLLEGE PREPARATORY SCHOOL, WONG MA KOK ROAD |
| 20A   | TD:1000405:3130746132 | 1, 37            | HSR WEST KOWLOON STATION                                   |
| 20A   | TD:1000405:812296925  | 1, 38            | KAI TAK CRUISE TERMINAL                                    |
| 20A   | TD:1000406:1415543568 | 1, 39            | KAI TAK CRUISE TERMINAL                                    |
| 20A   | TD:1000406:4036291884 | 1, 38            | HSR WEST KOWLOON STATION                                   |
| 22S   | TD:1000719:3410218334 | 6–15             | KAI TAK HOSPITAL SOP CLINIC BLOCK, SHING CHEONG ROAD       |
| 22S   | TD:1000720:3922248745 | 6–10             | KAI TAK HOSPITAL SOP CLINIC BLOCK, SHING CHEONG ROAD       |
| 25    | TD:1000378:1875289827 | 19–35, 50        | VICTORIA TOWER, TIN HAU TEMPLE ROAD                        |
| 25    | TD:1522:2170684735    | 18–34, 49        | VICTORIA TOWER, TIN HAU TEMPLE ROAD                        |
| 26    | TD:1525:4182809401    | 20–27            | QUEEN STREET                                               |
| 26    | TD:8609:2069235023    | 20–27            | QUEEN STREET                                               |
| 37B   | TD:1538:96961826      | 42–43            | BLOCK 1- 7 CHI FU FA YUEN, CHI FU ROAD                     |
| 37B   | TD:8269:1173522302    | 22–23            | BLOCK 1- 7 CHI FU FA YUEN, CHI FU ROAD                     |
| 38    | TD:1000304:3823143485 | 23               | WAH FU (NORTH)                                             |
| 38    | TD:1000305:1125520843 | 18               | WAH FU (NORTH)                                             |
| 41A   | TD:1763:3109539278    | 20               | BROADWOOD ROAD, TAI HANG ROAD                              |
| 41A   | TD:1764:1750171672    | 28               | BROADWOOD ROAD, TAI HANG ROAD                              |
| 41A   | TD:1764:2663749695    | 37–39            | SUMMIT COURT, TIN HAU TEMPLE ROAD                          |
| 48    | TD:1765:2798868111    | 3, 14–20, 29     | SHAM WAN                                                   |
| 48    | TD:1766:4206909886    | 1, 27            | SHAM WAN                                                   |
| 48    | TD:8386:4094960054    | 1, 12–18, 27     | SHAM WAN                                                   |
| 48    | TD:8387:419179036     | 1                | SHAM WAN                                                   |
| 48    | TD:8388:1053782418    | 3, 14–20, 29     | SHAM WAN                                                   |
| 55    | TD:1000244:1505041225 | 2–3              | WO TIN ESTATE                                              |
| 55    | TD:1000244:359908910  | 13, 20–23        | TUEN MUN ROAD BUS-BUS INTERCHANGE, TUEN MUN ROAD           |
| 55    | TD:1000648:4161978067 | 2–3              | WO TIN ESTATE                                              |
| 55    | TD:1000648:463976554  | 8, 17, 24–27     | KOWLOON BAY STATION, KWUN TONG ROAD                        |
| 70    | TD:1594:3120230961    | 2                | HKICS ICE PLANT & COLD STORAGE, TIN WAN PRAYA ROAD         |
| 73    | TD:1605:2178177918    | 37, 39           | ST. STEPHEN'S COLLEGE, TUNG TAU WAN ROAD                   |
| 73    | TD:8587:1775887920    | 32, 34           | ST. STEPHEN'S COLLEGE, TUNG TAU WAN ROAD                   |
| 73    | TD:8587:55372862      | 30               | WAH FU (NORTH)                                             |
| 78    | TD:1610:3221398856    | 11–14            | WAH KWAI ESTATE                                            |
| 82X   | TD:1632:4228287000    | 9–15             | HEALTHY VILLAGE, KING'S ROAD                               |
| 85    | TD:1631:420566414     | 33–42            | CHEUNG CHUK SHAN COLLEGE, CLOUD VIEW ROAD                  |
| 85A   | TD:8139:1511061437    | 7–13             | CHEUNG CHUK SHAN COLLEGE, CLOUD VIEW ROAD                  |
| 93C   | TD:1789:3571776386    | 6                | HKICS ICE PLANT & COLD STORAGE, TIN WAN PRAYA ROAD         |
| 94A   | TD:1650:1508176501    | 10–11            | TUNG HING HOUSE LEI TUNG ESTATE, LEI TUNG ESTATE ROAD      |
| 95C   | TD:1000493:3668686825 | 8, 19–22, 34     | AP LEI CHAU ESTATE                                         |
| 95C   | TD:1000494:1734893203 | 1, 6, 11–12, 19  | AP LEI CHAU ESTATE                                         |
| 95C   | TD:1000495:1388827567 | 1, 6, 11–12, 19  | AP LEI CHAU ESTATE                                         |
| 95C   | TD:1000496:2744525536 | 1, 6, 17–20, 32  | AP LEI CHAU ESTATE                                         |
| 95C   | TD:1000497:2323025546 | 8, 19–22, 34     | AP LEI CHAU ESTATE                                         |
| 95C   | TD:1652:193098127     | 1, 6, 17–20, 32  | AP LEI CHAU ESTATE                                         |
| 682B  | TD:8182:3699581284    | 7                | YU CHUI COURT, NGAU PEI SHA STREET                         |
| 702   | TD:1596:2265338289    | 18–20            | HEUNG TO MIDDLE SCHOOL, TO YUEN STREET                     |
| 702S  | TD:1598:2873973433    | 4–7, 11          | BANYAN GARDEN, SHAM SHING ROAD                             |
| 702S  | TD:8118:1873952624    | 8                | LAI KOK ESTATE, TONKIN STREET                              |
| 722   | TD:1686:1876388154    | 16–22            | THE LANDMARK, DES VOEUX ROAD CENTRAL                       |
| 722   | TD:1687:3525317777    | 16–23            | THE LANDMARK, DES VOEUX ROAD CENTRAL                       |
| 790   | TD:1000312:306616425  | 6                | WINGS AT SEA LOHAS PARK, WAN O ROAD                        |
| 797   | TD:8794:603201190     | 14–24            | SKYLINE TOWER, KAI WAH STREET                              |
| 797   | TD:8795:971279178     | 14–24            | SKYLINE TOWER, KAI WAH STREET                              |
| 952   | TD:1657:1423381397    | 3–4              | SAM SHING ESTATE, CASTLE PEAK ROAD                         |
| 952   | TD:8161:3934367150    | 3–4              | SAM SHING ESTATE, CASTLE PEAK ROAD                         |
| 962   | TD:1000248:3928831744 | 31, 33–34, 37–38 | CAFETERIA BEACH, CASTLE PEAK ROAD                          |
| 962   | TD:1655:3269467875    | 25, 27–28, 31–32 | CAFETERIA BEACH, CASTLE PEAK ROAD                          |
| 967   | TD:1661:772904566     | 12               | TAI LAM TUNNEL TOLL PLAZA                                  |
| 969   | TD:1000054:3656393301 | 13, 20           | TIN SHUI WAI TOWN CENTRE                                   |
| 969   | TD:1000061:3174781960 | 8                | TAI LAM TUNNEL TOLL PLAZA                                  |
| 969   | TD:1796:3730017763    | 12               | TAI LAM TUNNEL TOLL PLAZA                                  |
| 969C  | TD:8750:1080537365    | 8–9              | VIANNI COVE, TIN KWAI ROAD                                 |
| 970X  | TD:1802:2651548762    | 7–8              | MAPLE STREET, CHEUNG SHA WAN ROAD                          |
| 970X  | TD:8792:2309540779    | 7–8              | MAPLE STREET, CHEUNG SHA WAN ROAD                          |
| A12   | TD:1805:1774943434    | 31               | AIRPORT (TERMINAL 1)                                       |
| A12   | TD:1806:3099905161    | 35               | AIRPORT (TERMINAL 1)                                       |
| A22   | TD:1807:2309801964    | 25               | AIRPORT (TERMINAL 1)                                       |
| A22   | TD:1808:3324562993    | 26               | AIRPORT (TERMINAL 1)                                       |
| A26   | TD:1000459:3746495325 | 25               | AIRPORT (TERMINAL 1)                                       |
| A26   | TD:1000459:617538417  | 18               | ON YAT HOUSE SHUN ON ESTATE, LEE ON ROAD                   |
| A26   | TD:1000460:2583833210 | 25               | AIRPORT (TERMINAL 1)                                       |
| A26   | TD:1000460:668765142  | 20               | ON YAT HOUSE SHUN ON ESTATE, LEE ON ROAD                   |
| A26   | TD:1000462:3080624445 | 26               | AIRPORT (TERMINAL 1)                                       |
| A26   | TD:1000463:3109371417 | 26               | AIRPORT (TERMINAL 1)                                       |
| A28   | TD:1000455:3983602496 | 28               | AIRPORT (TERMINAL 1)                                       |
| A28   | TD:1000456:3370227587 | 29               | AIRPORT (TERMINAL 1)                                       |
| A28   | TD:1000457:305995135  | 29               | AIRPORT (TERMINAL 1)                                       |
| A29   | TD:1000079:2422879390 | 18               | AIRPORT (TERMINAL 1)                                       |
| A29   | TD:1680:4189125667    | 18               | AIRPORT (TERMINAL 1)                                       |
| N796  | TD:8545:825013751     | 19–35            | HONG KONG SCIENCE MUSEUM, CHATHAM ROAD SOUTH               |
| S56   | TD:1000682:3700387221 | 1                | TUNG CHUNG STATION                                         |
| S56   | TD:8324:2468303223    | 1, 21            | TUNG CHUNG STATION                                         |
| S56   | TD:8326:1696871446    | 1                | TUNG CHUNG STATION                                         |
