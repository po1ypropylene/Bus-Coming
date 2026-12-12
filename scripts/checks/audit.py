"""Inspect live public operator contracts or compare Citybus stop and ETA sequences."""
import argparse
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from urllib.request import Request, urlopen

KMB = "https://data.etabus.gov.hk/v1/transport/kmb"
CTB = "https://rt.data.gov.hk/v2/transport/citybus"
NLB = "https://rt.data.gov.hk/v2/transport/nlb"


def fetch(url):
    request = Request(url, headers={"Origin": "http://localhost:5173"})
    with urlopen(request, timeout=60) as response:
        return json.load(response), response.headers.get("Access-Control-Allow-Origin")


def overview():
    operators, samples = {}, {}
    for provider, url in {
        "KMB": f"{KMB}/route/",
        "CTB": f"{CTB}/route/CTB",
        "NLB": f"{NLB}/route.php?action=list",
    }.items():
        payload, cors = fetch(url)
        rows = payload.get("data", payload.get("routes"))
        letters = sorted({c for row in rows for c in row.get("route", row.get("routeNo"))
                          if "A" <= c <= "Z"})
        operators[provider] = dict(url=url, cors=cors, count=len(rows), letters=letters, example=rows[0])
        print(provider, len(rows), *letters)

    for name, url in {
        "kmbStop": f"{KMB}/stop",
        "kmbRouteStops": f"{KMB}/route-stop/1/outbound/1",
        "citybusStops": f"{CTB}/route-stop/CTB/1/outbound",
        "citybusStop": f"{CTB}/stop/002737",
        "citybusEta": f"{CTB}/eta/CTB/002737/1",
        "nlbStops": f"{NLB}/stop.php?action=list&routeId=1",
        "nlbEta": f"{NLB}/stop.php?action=estimatedArrivals&routeId=1&stopId=1&language=en",
    }.items():
        payload, cors = fetch(url)
        rows = payload.get("data", payload.get("stops", payload.get("estimatedArrivals")))
        sample = dict(url=url, cors=cors, example=payload)
        if isinstance(rows, list):
            sample.update(count=len(rows), example=rows[:2])
        samples[name] = sample
        print(name, "OK", cors)
        if name == "kmbRouteStops" and rows:
            eta_url = f"{KMB}/eta/{rows[0]['stop']}/1/1"
            eta, origin = fetch(eta_url)
            samples["kmbEta"] = dict(url=eta_url, cors=origin, example=eta["data"][:3])
    return dict(operators=operators, samples=samples)


def citybus(number):
    route, _ = fetch(f"{CTB}/route/CTB/{number}")
    directions = []
    for direction in ("inbound", "outbound"):
        stops, _ = fetch(f"{CTB}/route-stop/CTB/{number}/{direction}")
        checks = []
        for stop in stops["data"]:
            eta, _ = fetch(f"{CTB}/eta/CTB/{stop['stop']}/{number}")
            rows = [row for row in eta["data"] if row["dir"] == stop["dir"]]
            sequences = [row["seq"] for row in rows]
            check = dict(stop=stop["stop"], catalogueSequence=stop["seq"],
                         etaSequences=list(dict.fromkeys(sequences)),
                         strictMatches=sequences.count(stop["seq"]),
                         arrivals=sum(bool(row.get("eta")) for row in rows))
            print(direction, check)
            checks.append(dict(check, response=eta))
        directions.append(dict(direction=direction, stops=stops, checks=checks))
    return dict(route=route, directions=directions)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--citybus", metavar="ROUTE")
    number = parser.parse_args().citybus
    report = {"checkedAt": datetime.now(UTC).isoformat()}
    if number is not None:
        if not re.fullmatch("[A-Z0-9]+", number):
            parser.error("Expected a Citybus route number")
        report.update(citybus(number))
        name = f"citybus-{number.lower()}-audit.json"
    else:
        report.update(overview())
        name = "api-audit.json"
    Path("artifacts").mkdir(exist_ok=True)
    Path("artifacts", name).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
