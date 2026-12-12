"""Build the offline fare snapshot and a per-itinerary coverage audit from public data."""
import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
import re
from functools import lru_cache
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


@dataclass(frozen=True)
class Stop:
    id: str
    lat: float
    lng: float
    name: str = ""


def distance(a, b):
    # Local equirectangular distance in metres at Hong Kong's latitude.
    return math.hypot((a.lat - b.lat) * 111200, (a.lng - b.lng) * 103000)


@lru_cache(maxsize=None)
def aliases(name):
    # Joint TD records carry both operator names, e.g. "KMB name/<br>Citybus name".
    parts = re.split(r"/<br\s*/?>", name.casefold())
    parts.extend([part.split(" bbi - ", 1)[1] for part in parts if " bbi - " in part])
    return {part.strip() for part in parts if part.strip()} | {
        part.split(",")[0].strip() for part in parts if "," in part
    }


def closest(stop, candidates):
    if not stop:
        return None
    matches = []
    for candidate in candidates:
        metres = distance(stop, candidate)
        same_name = bool(aliases(stop.name) & aliases(candidate.name))
        if metres <= 45 or (same_name and metres <= 140):
            matches.append((not same_name, metres, candidate.id))
    matches.sort()
    if not matches:
        return None
    if len(matches) > 1 and matches[0][0] == matches[1][0] and matches[1][1] - matches[0][1] < 8:
        return None
    return matches[0][2]


def consensus(values):
    return next(iter(values)) if len(values) == 1 else None


def fare_options(values):
    if not values or None in values:
        return None
    if len(values) == 1:
        return next(iter(values))
    return f"{min(values)}~{max(values)}"


def section_table(values):
    return ",".join(f"{i + 1}:{v if v is not None else '?'}"
                    for i, v in enumerate(values) if i == 0 or values[i - 1] != v)


def td_patterns(root):
    routes = defaultdict(dict)
    metadata = {}
    for feature in read(root / "bus.json")["features"]:
        p = feature["properties"]
        agencies = p["companyCode"].replace("LWB", "KMB").split("+")
        if not set(agencies).intersection(("KMB", "CTB")):
            continue
        key = str(p["routeId"]), str(p["routeSeq"])
        lon, lat = feature["geometry"]["coordinates"]
        routes[key][p["stopSeq"]] = Stop(str(p["stopId"]), lat, lon, p["stopNameE"])
        metadata[key] = agencies, p["routeNameE"]
    fares = defaultdict(lambda: defaultdict(set))
    parser = ET.iterparse(root / "fares.xml", events=("start", "end"))
    _, document = next(parser)
    date = document.attrib["generated"][:10]
    for event, row in parser:
        if event != "end" or row.tag != "FARE":
            continue
        key = row.findtext("ROUTE_ID"), row.findtext("ROUTE_SEQ")
        stops = routes.get(key)
        if stops and int(row.findtext("OFF_SEQ")) == len(stops):
            fares[key][int(row.findtext("ON_SEQ"))].add(float(row.findtext("PRICE")))
        document.clear()
    families = defaultdict(list)
    variants = defaultdict(list)
    for key, visits in routes.items():
        stops = [visits[i] for i in range(1, len(visits) + 1)]
        values = [consensus(fares[key][i]) for i in range(1, len(stops))]
        agencies, number = metadata[key]
        for agency in agencies:
            families[agency, number].append((stops, values))
        if "CTB" in agencies:
            variants[number, tuple(s.id for s in stops)].append((key, values))
    return date, families, variants


def match_operator(provider, stops, patterns):
    evidence = [set() for _ in stops[:-1]]
    exact = []
    for td, values in patterns:
        # Align ordered visits, preserving direction and loops. Prefer a full service
        # match for KMB, whose operator catalogue separates individual service types.
        candidates = list({s.id: s for s in td}.values())
        mapped = [closest(s, candidates) for s in stops]
        ids = [s.id for s in td]
        # A uniquely bracketed stop may have moved slightly or changed names.
        # Require both immediate neighbours and the intervening published stop.
        for i in range(1, len(mapped) - 1):
            if mapped[i] is not None or stops[i] is None or mapped[i - 1] is None or mapped[i + 1] is None:
                continue
            middle = {ids[j] for j in range(1, len(td) - 1)
                      if ids[j - 1] == mapped[i - 1] and ids[j + 1] == mapped[i + 1]
                      and distance(stops[i], td[j]) <= 125}
            mapped[i] = consensus(middle)
        if mapped == ids:
            exact.append(values)
        blocks = SequenceMatcher(None, mapped, ids, autojunk=False).get_matching_blocks()
        aligned = {a + i: b + i for a, b, length in blocks for i in range(length)}
        # A circular timetable spans both operator bounds. Either half may be
        # interleaved with a separate ordinary itinerary in the Citybus list.
        circular_leg = (provider == "CTB" and ids[0] == ids[-1] and len(aligned) >= 4
                        and (aligned.get(0) == 0 or aligned.get(len(stops) - 1) == len(td) - 1)
                        and len(aligned) >= .8 * (max(aligned.values()) - min(aligned.values()) + 1))
        # KMB sometimes relocates the entire terminus. A named circular terminus
        # at both ends plus substantial ordered overlap identifies that service.
        named_loop = (provider == "KMB" and ids[0] == ids[-1] and stops[0] and stops[-1]
                      and aliases(stops[0].name) & aliases(stops[-1].name) & aliases(td[0].name)
                      and len(aligned) >= max(3, .6 * max(len(td), len(stops))))
        if not circular_leg and not named_loop and (
                len(aligned) < min(3, len(stops), len(td))
                or len(aligned) < .65 * min(len(stops), len(td))):
            continue
        if provider == "KMB" and not named_loop and (len(aligned) < .75 * max(len(stops), len(td))
                                  or not (mapped[0] == ids[0] or mapped[-1] == ids[-1]
                                          or len(aligned) >= .9 * max(len(stops), len(td)))):
            continue
        if named_loop:
            aligned[0] = 0
            aligned[len(stops)-1] = len(td)-1
        for i, j in aligned.items():
            if i < len(evidence) and j < len(values):
                evidence[i].add(values[j])
        # A Citybus union itinerary may repeat one variant visit (720 Statue Square).
        # Both copies need nearby aligned stops bracketing that same TD position.
        for i, code in enumerate(mapped[:-1]):
            if i in aligned or code is None or ids.count(code) != 1:
                continue
            j = ids.index(code)
            before = [aligned[n] for n in range(max(0, i - 3), i) if n in aligned]
            after = [aligned[n] for n in range(i + 1, min(len(mapped), i + 4)) if n in aligned]
            if before and after and before[-1] <= j <= after[0] and j < len(values):
                evidence[i].add(values[j])
    if provider == "KMB" and exact:
        return [fare_options(set(v)) for v in zip(*exact)]
    # Every published boarding fare on every same-number pattern is identical,
    # and the itinerary has ordered matches. A relocated stop shares the flat fare.
    published = {v for _, values in patterns for v in values}
    if len(published) == 1 and None not in published and any(evidence):
        return [next(iter(published))] * len(evidence)
    return [fare_options(v) for v in evidence]


def supplement(prices, ids, row):
    # Bind reviewed exceptions to the complete ordered itinerary, including repeats.
    if not row or hashlib.sha256(",".join(ids).encode()).hexdigest() != row["stops_sha256"]:
        return
    for entry in filter(None, row["boarding_fares"].split(",")):
        seq, value = entry.split(":")
        index, fare = int(seq) - 1, float(value)
        if not 0 <= index < len(prices) or not math.isfinite(fare) or fare < 0:
            raise ValueError(f"Invalid supplement: {entry}")
        if prices[index] is None:
            prices[index] = fare
    unknown = " ".join(str(i) for i, value in enumerate(prices, 1) if value is None)
    if unknown and unknown == row["excluded_sequences"]:
        return row["reason"]


def generate(root, output, audit, online=False):
    date, families, variants = td_patterns(root)
    extras = {}
    # Recheck operator prices before carrying them to another TD edition.
    if online or date == "2026-12-08":
        with Path(__file__).with_name("operator-fares.csv").open() as file:
            extras = {row["identity"]: row for row in csv.DictReader(file)}
    holidays = read(root / "holidays.json")["vcalendar"][0]["vevent"]
    lines = [date, ",".join(sorted({day["dtstart"][0] for day in holidays}))]
    report = []
    def emit(provider, number, key, codes, values, holiday=None, source="operator", identity=None, reason=""):
        if len(codes) != len(values) + 1:
            raise ValueError(f"Incorrect fare count on {key}")
        missing = [str(i + 1) for i, v in enumerate(values) if v is None]
        report.append((source, provider, number, identity or key, len(codes), len(values) - len(missing), " ".join(missing), reason if missing else ""))
        if any(v is not None for v in values):
            row = [key, ",".join(codes), section_table(values)]
            if holiday is not None:
                row.append(section_table(holiday))
            lines.append("\t".join(row))

    for (number, ids), candidates in sorted(variants.items()):
        # The app merges timetable records with the same number and ordered stops.
        keys, vectors = zip(*candidates)
        prices = [fare_options(set(v)) for v in zip(*vectors)]
        emit("CTB", number, "TD:" + number, ids, prices, source="TD", identity=" ".join(":".join(k) for k in keys))

    kmb_stops = {s["stop"]: Stop(s["stop"], float(s["lat"]), float(s["long"]), s["name_en"])
                 for s in read(root / "kmbstops.json")["data"]}
    links = defaultdict(list)
    for r in read(root / "kmblinks.json")["data"]:
        links[r["route"], r["bound"], r["service_type"]].append((int(r["seq"]), r["stop"]))
    pending = []
    def process(provider, number, key, visits, coords):
        visits.sort()
        if not visits:
            report.append(("empty", provider, number, key, 0, 0, "", "empty operator stop list"))
            return
        if [s for s, _ in visits] != list(range(1, len(visits) + 1)):
            raise ValueError(f"Non-contiguous operator sequences: {key}")
        ids = [code for _, code in visits]
        prices = match_operator(provider, [coords.get(c) for c in ids], families[provider, number])
        if online and None in prices:
            pending.append((provider, number, key, ids, prices))
            return
        reviewed_gap = supplement(prices, ids, extras.get(key)) if not online else None
        reason = "unmatched operator visits" if families[provider, number] else "no TD operator/number record"
        emit(provider, number, key, ids, prices, reason=reviewed_gap or reason)
    for r in read(root / "kmbroutes.json")["data"]:
        identity = r["route"], r["bound"], r["service_type"]
        process("KMB", r["route"], "KMB:" + ":".join(identity), links[identity], kmb_stops)

    city_stops = {code: Stop(code, *coords) for code, coords in read(root / "city-coordinates.json").items()}
    for r in read(root / "ctbroutes.json")["data"]:
        number = r["route"]
        if number == "50K" and r.get("orig_en") == "Tuen Mun Station" and r["dest_en"] == "Castle Peak Hospital":
            continue  # Citybus E202601564a03, 5 December 2026 only
        for direction in ["outbound", "inbound"]:
            visits = read(root / "ctb" / f"{number}-{direction}.json")["data"]
            process("CTB", number, f"CTB:{number}:{direction[0].upper()}:1",
                    [(int(s["seq"]), s["stop"]) for s in visits], city_stops)
    if online:
        from operator_fares import city_paths, city_prices, kmb_prices

        # Group by number so both Citybus bounds share one search session.
        with ThreadPoolExecutor(max_workers=4) as pool:
            city = {n: pool.submit(city_paths, n) for n in sorted({n for p, n, *_ in pending if p == "CTB"})}
            kmb = {k: pool.submit(kmb_prices, k, [kmb_stops[c].name if c in kmb_stops else "" for c in ids])
                   for p, n, k, ids, _ in pending if p == "KMB" and not n.startswith(("PN", "PB"))}
            for provider, number, key, ids, prices in pending:
                if provider == "KMB" and key not in kmb:
                    # Pet tour ticket notices supersede placeholder stop prices.
                    supplement(prices, ids, extras.get(key))
                else:
                    values = (kmb[key].result() if provider == "KMB" else
                              city_prices(key.split(":")[2], ids, city[number].result()))
                    for i, value in enumerate(values):
                        if prices[i] is None and value is not None:
                            prices[i] = value
                emit(provider, number, key, ids, prices, reason="no verified boarding price")

    for r in read(root / "nlbroutes.json")["routes"]:
        visits = read(root / "nlb" / f"{r['routeId']}.json")["stops"]
        def price(stop, field):
            v = stop.get(field)
            return None if v is None or v == "" else float(v)
        emit("NLB", r["routeNo"], "NLB:" + str(r["routeId"]), [str(s["stopId"]) for s in visits],
             [price(s, "fare") for s in visits[:-1]], [price(s, "fareHoliday") for s in visits[:-1]])
    if extras and not online:
        # Older offline KMB catalogues remain usable until their next refresh.
        current = {line.rsplit("\t", 1)[0] for line in lines}
        for row in Path(__file__).with_name("previous-fares.tsv").read_text().splitlines():
            if row.rsplit("\t", 1)[0] not in current:
                lines.append(row)
    output.write_text("\n".join(lines) + "\n")
    with audit.open("w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["catalogue", "operator", "route", "identity", "stops", "known_boarding_fares", "unknown_sequences", "gap"])
        writer.writerows(report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("directory", "output", "audit"):
        parser.add_argument(arg, type=Path)
    parser.add_argument("--online", action="store_true")
    args = parser.parse_args()
    generate(args.directory, args.output, args.audit, args.online)
