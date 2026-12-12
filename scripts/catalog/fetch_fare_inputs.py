"""Collect official fare inputs in a new directory; reruns resume an interrupted download."""
import argparse
import hashlib
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urljoin


def fetch_inputs(root, citybus_snapshot=None, citybus_manifest=None):
    root.mkdir(parents=True, exist_ok=True)

    def download(name, url):
        path = root / name
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".part")
            subprocess.run(["curl", "-fLsS", "--retry", "2", "--max-time", "90", url, "-o", str(tmp)], check=True)
            tmp.replace(path)
        return path

    def read(name, url):
        return json.loads(download(name, url).read_text(encoding="utf-8-sig"))

    kmb = "https://data.etabus.gov.hk/v1/transport/kmb/"
    ctb = "https://rt.data.gov.hk/v2/transport/citybus/"
    nlb = "https://rt.data.gov.hk/v2/transport/nlb/"
    download("bus.json", "https://static.data.gov.hk/td/routes-fares-geojson/JSON_BUS.json")
    download("fares.xml", "https://static.data.gov.hk/td/routes-fares-xml/FARE_BUS.xml")
    download("holidays.json", "https://www.1823.gov.hk/common/ical/en.json")
    for filename, endpoint in [("kmbroutes", "route/"), ("kmblinks", "route-stop"), ("kmbstops", "stop/")]:
        download(filename + ".json", kmb + endpoint)
    routes = read("nlbroutes.json", nlb + "route.php?action=list")["routes"]
    jobs = [(f"nlb/{r['routeId']}.json", nlb + f"stop.php?action=list&routeId={int(r['routeId'])}") for r in routes]
    if citybus_snapshot:
        # Price the exact weekly paths the app downloads, including leading zeros and loops.
        snapshot = json.loads(citybus_snapshot.read_bytes())
        routes = {}
        (root / "ctb").mkdir(exist_ok=True)
        for route in snapshot["routes"]:
            number = route["number"]
            if not re.fullmatch("[A-Z0-9-]+", number):
                raise ValueError("Invalid Citybus route")
            direction = "outbound" if route["bound"] == "O" else "inbound"
            routes[number] = {"route": number}
            data = [{"seq": s["seq"], "stop": s["id"][4:]} for s in route["stops"]]
            (root / "ctb" / f"{number}-{direction}.json").write_text(json.dumps({"data": data}))
        for number in routes:
            for direction in ["outbound", "inbound"]:
                target = root / "ctb" / f"{number}-{direction}.json"
                if not target.exists():
                    target.write_text('{"data":[]}')
        (root / "ctbroutes.json").write_text(json.dumps({"data": list(routes.values())}))
        known = {s["code"]: [s["lat"], s["lng"], s["name"]["en"]] for s in snapshot["stops"].values()}
        (root / "city-coordinates.json").write_text(json.dumps(known))
    else:
        city = read("ctbroutes.json", ctb + "route/CTB")["data"]
        jobs.extend((f"ctb/{r['route']}-{d}.json", ctb + "route-stop/CTB/" + quote(r["route"], safe="") + "/" + d)
                    for r in city for d in ["outbound", "inbound"])
    def fetch(job):
        download(*job)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fetch, jobs))

    if citybus_snapshot:
        return
    known = {}
    if citybus_manifest:
        manifest = read("manifest.json", citybus_manifest)
        snapshot = download("city.json", urljoin(citybus_manifest, manifest["file"]))
        if hashlib.sha256(snapshot.read_bytes()).hexdigest() != manifest["sha256"]:
            raise ValueError("Citybus snapshot checksum mismatch")
        known = {s["code"]: [s["lat"], s["lng"], s["name"]["en"]] for s in json.loads(snapshot.read_bytes())["stops"].values()}
    stops = {s["stop"] for path in (root / "ctb").glob("*.json") for s in json.loads(path.read_bytes())["data"]}
    def coordinates(code):
        s = read(f"ctb-stops/{code}.json", ctb + "stop/" + quote(code))["data"]
        return code, [float(s["lat"]), float(s["long"]), s["name_en"]]
    with ThreadPoolExecutor(max_workers=3) as pool:
        known.update(pool.map(coordinates, sorted(stops - known.keys())))
    (root / "city-coordinates.json").write_text(json.dumps(known))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--citybus-manifest", help="Optional published operator snapshot for stop coordinates")
    parser.add_argument("--citybus-snapshot", type=Path, help="Verified local Citybus catalogue")
    args = parser.parse_args()
    fetch_inputs(args.directory, args.citybus_snapshot, args.citybus_manifest)
