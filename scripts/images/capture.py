"""Collect dated operator responses for the Safari documentation renderer."""
import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

BASE = {
    "CTB": "https://rt.data.gov.hk/v2/transport/citybus",
    "KMB": "https://data.etabus.gov.hk/v1/transport/kmb",
}
FARES = "https://bus-coming-data.peterpo.com/fares/manifest.json"
JOINT = ("https://portal.csdi.gov.hk/server/rest/services/common/"
         "td_rcd_1638844988873_41214/FeatureServer/0/query?" + urlencode({
             "f": "json",
             "where": "ROUTE_NAMEE = '118' AND COMPANY_CODE = 'KMB+CTB'",
             "outFields": "OBJECTID,COMPANY_CODE,ROUTE_NAMEE",
             "returnGeometry": "false",
         }))


def now():
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def download(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=25) as response:
                payload = json.load(response)
                return dict(capturedAt=now(), json=payload)
        except HTTPError as error:
            if url == FARES and error.code == 404:
                return dict(capturedAt=now(), status=404)
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def localized(row, field):
    return {lang: row[f"{field}_{lang}"] for lang in ("en", "tc")}


def route(get, provider, number, bound):
    direction = "outbound" if bound == "O" else "inbound"
    city = provider == "CTB"
    key = f"CTB/{number}" if city else f"{number}/{direction}/1"
    row = get(f"{BASE[provider]}/route/{key}")["data"]
    path = f"{key}/{direction}" if city else key
    visits = get(f"{BASE[provider]}/route-stop/{path}")["data"]
    origin, destination = ("dest", "orig") if city and bound == "I" else ("orig", "dest")
    stops = [dict(id=f"{provider}:{v['stop']}", seq=int(v["seq"])) for v in visits]
    return dict(id=f"{provider}:{number}:{bound}:1", number=number, provider=provider,
                bound=bound, service="1", origin=localized(row, origin),
                destination=localized(row, destination), stops=stops)


def transit(get):
    routes = [route(get, provider, number, bound)
              for provider, number in [("CTB", "8P"), ("CTB", "118"), ("KMB", "118")]
              for bound in ("O", "I")]

    def stop(identity):
        provider, code = identity.split(":")
        row = get(f"{BASE[provider]}/stop/{code}")["data"]
        return identity, dict(id=identity, code=code, provider=provider, name=localized(row, "name"),
                              lat=float(row["lat"]), lng=float(row["long"]))

    ids = dict.fromkeys(v["id"] for r in routes for v in r["stops"])
    with ThreadPoolExecutor(max_workers=4) as pool:
        stops = dict(pool.map(stop, ids))
    if not get(JOINT).get("features"):
        raise ValueError("No official 118 joint membership")
    for item in routes:
        provider, number = item["provider"], item["number"]
        # Citybus 118 includes special origins before the KMB origin.
        count = 3 if (provider, number) == ("CTB", "118") else 1
        for visit in item["stops"][:count]:
            code = stops[visit["id"]]["code"]
            key = f"CTB/{code}/{number}" if provider == "CTB" else f"{code}/{number}/1"
            get(f"{BASE[provider]}/eta/{key}")
    get(FARES)
    return dict(routes=routes, stops=stops)


def comparison(get):
    code = "001312"
    numbers = ["8X", "82", "789"]
    routes = [route(get, "CTB", number, "O") for number in numbers]
    for item in routes:
        ids = [v["id"] for v in item["stops"]]
        if f"CTB:{code}" not in ids[1:-1]:
            raise ValueError(f"Expected an intermediate stop on {item['number']}")
    for number in ["8P", "118", *numbers]:
        get(f"{BASE['CTB']}/eta/CTB/{code}/{number}")
    get(f"{BASE['KMB']}/eta/339DE84A73768EDC/118/1")
    return dict(stopId=f"CTB:{code}", routes=routes)


def capture(kind):
    responses = {}

    def get(url):
        result = download(url)
        responses[url] = result
        return result.get("json")

    data = {"transit": transit, "stop": comparison}[kind](get)
    return dict(capturedAt=now(), **data, responses=responses)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=["transit", "stop"])
    kind = parser.parse_args().kind
    target = Path(__file__).with_name("fixtures") / f"readme-{kind}.json"
    target.write_text(json.dumps(capture(kind), indent=4, ensure_ascii=False) + "\n", encoding="utf-8")
