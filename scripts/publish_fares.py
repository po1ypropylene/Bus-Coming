"""Stage a complete data Worker release. A deploy replaces both catalogues."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin

OUTPUT = Path(".citybus-public")
BUNDLED = Path("src/services/fares/snapshot.tsv")
HK = timezone(timedelta(hours=8))
INCREASE = date(2027, 1, 3)
LIMIT = 24 * 1024 * 1024


def read_remote(url, optional=False):
    response = subprocess.run(["curl", "-sSL", "--retry", "2", "--max-time", "90",
                               "--max-filesize", str(LIMIT), "-w", "%{http_code}", url],
                              check=True, stdout=subprocess.PIPE).stdout
    if optional and response[-3:] == b"404":
        return None
    if response[-3:] != b"200":
        raise ValueError(f"Cannot retain {url}")
    return response[:-3]


def retain(url, target, optional=False, include_previous=True):
    raw = read_remote(url, optional)
    if raw is None:
        return None
    manifest = json.loads(raw)
    if (manifest["schemaVersion"] != 1 or manifest["file"] != f"snapshot-{manifest['sha256']}.json"
            or not 0 < manifest["updatedAt"] <= time.time()*1000 + 300000):
        raise ValueError("Invalid remote manifest")
    target.mkdir(exist_ok=True)
    files = {manifest["file"]}
    if include_previous and manifest.get("previousFile"):
        files.add(manifest["previousFile"])
    for name in files:
        match = re.fullmatch(r"snapshot-([a-f0-9]{64})\.json", name)
        if not match:
            raise ValueError("Invalid snapshot path")
        data = read_remote(urljoin(url, name))
        if (hashlib.sha256(data).hexdigest() != match[1]
                or (name == manifest["file"] and len(data) != manifest["bytes"])):
            raise ValueError("Invalid retained snapshot")
        (target / name).write_bytes(data)
    (target / "manifest.json").write_bytes(raw)
    return manifest


def inspect(raw):
    source, holidays, *rows = raw.strip().splitlines()
    date.fromisoformat(source)
    if not re.fullmatch(r"\d{8}(,\d{8})*", holidays):
        raise ValueError("Invalid holiday calendar")
    routes = {}
    visits = Counter()
    for row in rows:
        key, stops, *tables = row.split("\t")
        provider = key.split(":")[0]
        identity = key, stops
        if (identity in routes or len(tables) != (2 if provider == "NLB" else 1)
                or not re.fullmatch(r"(?:(?:KMB|CTB):[A-Z0-9-]+:[OI]:\d+|NLB:\d+|TD:[A-Z0-9-]+)", key)
                or not re.fullmatch(r"[A-Za-z0-9]+(,[A-Za-z0-9]+)+", stops)):
            raise ValueError(f"Invalid fare itinerary {key}")
        count = stops.count(",")
        prices = []
        for table in tables:
            last = 0
            for pair in table.split(","):
                start, value = pair.split(":")
                start = int(start)
                if start <= last or start > count or (not last and start != 1):
                    raise ValueError(f"Invalid section {key}")
                if last:
                    prices.extend([fare] * (start-last))
                last = start
                fare = None
                if value != "?":
                    if not re.fullmatch(r"\d+(?:\.\d+)?(?:~\d+(?:\.\d+)?)?", value):
                        raise ValueError(f"Invalid price {key}")
                    bounds = tuple(map(float, value.split("~")))
                    if not 0 <= bounds[0] <= bounds[-1] <= 500:
                        raise ValueError(f"Invalid fare range {key}")
                    fare = bounds
            prices.extend([fare] * (count+1-last))
        visits[provider] += sum(p is not None for p in prices)
        routes[identity] = prices
    return visits, routes


def validate(raw, baseline):
    if raw[:10] < baseline[:10]:
        raise ValueError("TD source date went backwards")
    old_counts, old = inspect(baseline)
    counts, new = inspect(raw)

    for provider in ("TD", "CTB", "KMB", "NLB"):
        if not counts[provider] or counts[provider] < .98 * old_counts[provider]:
            raise ValueError(f"Coverage regression for {provider}")
    increased = False
    # Ignore genuinely retired paths, but fail if an unchanged path loses a known price.
    for key in old.keys() & new.keys():
        for before, after in zip(old[key], new[key]):
            if before and not after:
                raise ValueError(f"Lost fare for {key[0]}")
            if not before or not after:
                continue
            if any(abs(a-b) > max(5, b*.5) for a, b in
                   [(after[0], before[0]), (after[-1], before[-1])]):
                raise ValueError(f"Review large fare change for {key[0]}: {before} to {after}")
            increased |= after[0] > before[0] or after[-1] > before[-1]
    return increased


def effective_date(raw, previous, today, requested=None):
    increased = validate(raw, previous["raw"])
    source = date.fromisoformat(raw[:10])
    effective = max(source, date.fromisoformat(requested) if requested else source)
    if today < INCREASE and increased:
        effective = max(effective, INCREASE)
    # A second weekly run must not activate the same staged rise early.
    pending = datetime.fromtimestamp(previous["effectiveFrom"]/1000, HK).date()
    if pending > today:
        effective = max(effective, pending)
    return int(datetime.combine(effective, datetime.min.time(), HK).timestamp()*1000)


def publish(target, raw, prior, started, requested=None):
    previous = (json.loads((target / prior["file"]).read_bytes()) if prior else
                {"raw": BUNDLED.read_text(), "effectiveFrom": 0})
    if prior and started < prior["updatedAt"]:
        raise ValueError("Refusing older generation")
    effective = effective_date(raw, previous, datetime.fromtimestamp(started/1000, HK).date(), requested)
    body = json.dumps({"raw": raw, "effectiveFrom": effective}, separators=(",", ":")).encode()
    if len(body) > LIMIT:
        raise ValueError("Fare snapshot too large")
    digest = hashlib.sha256(body).hexdigest()
    name = f"snapshot-{digest}.json"
    manifest = dict(schemaVersion=1, updatedAt=started, file=name, sha256=digest, bytes=len(body))
    if prior:
        manifest["previousFile"] = prior["file"]
    target.mkdir(exist_ok=True)
    (target / name).write_bytes(body)
    (target / "manifest.json").write_text(json.dumps(manifest))


def retain_fares(url, stage, city, include_previous):
    expected = city.get("fareHash")
    manifest = retain(url, stage / "fares", optional=not expected, include_previous=include_previous)
    if expected and manifest["sha256"] != expected:
        raise ValueError("Route and fare manifests describe different releases")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--retain-fares", action="store_true")
    args = parser.parse_args()
    url = os.environ.get("CITYBUS_PREVIOUS_MANIFEST_URL")
    if not url:
        if args.retain_fares:
            print("First route build only. Set CITYBUS_PREVIOUS_MANIFEST_URL before subsequent deployments.")
            return
        raise ValueError("A published route manifest URL is required")
    fare_url = urljoin(url, "fares/manifest.json")
    if args.retain_fares:
        retain_fares(fare_url, OUTPUT, json.loads((OUTPUT / "manifest.json").read_bytes()), True)
        return
    started = int(time.time()*1000)
    work = Path(".catalog-tools")
    work.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        root = Path(tmp)
        stage = root / "release"
        city = retain(url, stage)
        fares = stage / "fares"
        prior = retain_fares(fare_url, stage, city, False)
        inputs = root / "inputs"
        raw = root / "snapshot.tsv"
        subprocess.run([sys.executable, "scripts/fetch-fare-inputs.py", inputs,
                        "--citybus-snapshot", stage / city["file"]], check=True)
        subprocess.run([sys.executable, "scripts/generate-fares.py", inputs, raw,
                        root / "coverage.csv", "--online"], check=True)
        publish(fares, raw.read_text(), prior, started, os.getenv("FARE_EFFECTIVE_DATE"))
        city["fareHash"] = json.loads((fares / "manifest.json").read_bytes())["sha256"]
        print(f"Verified fare edition {raw.read_text()[:10]}, SHA-256 {city['fareHash']}")
        (stage / "manifest.json").write_text(json.dumps(city))
        shutil.copyfile("scripts/catalog-headers.txt", stage / "_headers")
        if OUTPUT.exists():
            shutil.rmtree(OUTPUT)
        stage.rename(OUTPUT)


if __name__ == "__main__":
    main()
