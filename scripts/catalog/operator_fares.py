"""Read public boarding prices only for gaps left by TD's ordered itineraries."""
import json
import re
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote


def fetch(url, jar=None):
    cookies = ["-b", str(jar), "-c", str(jar)] if jar else []
    return subprocess.check_output(["curl", "-fsSL", "--retry", "2", "--max-time", "30",
                                    *cookies, url]).decode("utf-8-sig")


def kmb_prices(key, names, get=fetch):
    _, number, bound, service = key.split(":")
    url = ("https://search.kmb.hk/KMBWebSite/Function/FunctionRequest.ashx?action=getstops"
           f"&route={quote(number)}&bound={1 if bound == 'O' else 2}&serviceType={quote(service)}")
    rows = json.loads(get(url))["data"]["routeStops"]
    if len(rows) != len(names):
        return []
    for row, name in zip(rows, names):
        if (row["Route"].strip() != number or str(row["ServiceType"]) != service
                or str(row["Bound"]) != ("1" if bound == "O" else "2")):
            return []
        # The site appends platform codes and truncates long names.
        actual = row["EName"].strip().upper()
        expected = name.strip().upper()
        if not actual or (expected and expected not in actual and actual not in expected):
            return []
    return [float(row["AirFare"]) for row in rows[:-1]]


def city_paths(number, get=fetch):
    # Citybus search results use session-local indexes, including prefix matches.
    with tempfile.TemporaryDirectory() as tmp:
        def page(query):
            return get("https://mobile.citybus.com.hk/nwp3/" + query, Path(tmp) / "cookies")

        search = page(f"routesearch.php?rtype=1&skey={quote(number)}&l=1")
        variants = set()
        for lid in set(re.findall(r"showvariance1\('(\d+)'", search)):
            result = page(f"getvariance.php?lid={lid}&l=1&cur=2")
            variants.update(re.findall(r"showroute1\('([^']+)'", result))
        paths = []
        for info in sorted(variants):
            if f"***{number}-" not in info:
                continue
            bound = re.search(r"\*\*\*([OI])\|\|", info)
            if not bound:
                continue
            html = page("getstopinroute.php?l=1&cur=2&info=" + quote(info))
            stops = re.findall(r'slist(\d+)-\d+" title="([^"]+)', html)
            paths.append((bound[1], stops))
        return paths


def city_prices(bound, ids, paths):
    prices = [set() for _ in ids[:-1]]
    for direction, path in paths:
        if direction != bound or len(path) < 2:
            continue
        codes = [code for code, _ in path]
        if len(set(ids) & set(codes)) < min(3, len(ids), len(path)):
            continue
        for j, (code, title) in enumerate(path):
            match = re.search(r"Adult (\d+(?:\.\d+)?)", title)
            if not match:
                continue
            for i, visit in enumerate(ids[:-1]):
                if visit != code:
                    continue
                if ids.count(code) > 1 or codes.count(code) > 1:
                    if not ((i and j and ids[i-1] == codes[j-1])
                            or (j+1 < len(codes) and ids[i+1] == codes[j+1])):
                        continue
                prices[i].add(float(match[1]))
    return [next(iter(values)) if len(values) == 1 else None for values in prices]
