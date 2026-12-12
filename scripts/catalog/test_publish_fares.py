"""Offline publisher regression checks."""
import json
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

from operator_fares import city_paths, city_prices, kmb_prices
from publish_fares import HK, effective_date, publish, retain, retain_fares, validate

RAW = """2026-12-08
20270101
KMB:1:O:1\tA,B,C\t1:7,2:5
CTB:2:I:1\t01,02\t1:8
TD:2\t11,12\t1:8
NLB:3\t3,4\t1:5\t1:9
"""


class PublisherTests(unittest.TestCase):
    def test_early_increase_stays_pending_across_runs(self):
        old = {"raw": RAW, "effectiveFrom": 0}
        changed = RAW.replace("1:7", "1:7.5")
        midnight = int(datetime(2027, 1, 3, tzinfo=HK).timestamp()*1000)
        self.assertEqual(effective_date(changed, old, date(2026, 12, 21)), midnight)
        pending = {"raw": changed, "effectiveFrom": midnight}
        self.assertEqual(effective_date(changed, pending, date(2026, 12, 28)), midnight)
        self.assertEqual(effective_date(changed, old, date(2027, 1, 4), "2027-01-03"), midnight)

    def test_rejects_bad_price_missing_service_and_older_data(self):
        for broken in [RAW.replace("1:7", "1:70"), RAW.replace("1:7", "1:nan"),
                       RAW.replace("2:5", "2:?"), RAW.replace("12-08", "12-01")]:
            with self.assertRaises(ValueError):
                validate(broken, RAW)

    def test_retain_current_and_previous_and_reject_corruption(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            baseline = root / "baseline"
            baseline.write_text(RAW)
            with patch("publish_fares.BUNDLED", baseline):
                publish(root, RAW, None, 1797048000000)
            prior = json.loads((root / "manifest.json").read_bytes())
            publish(root, RAW.replace("1:7", "1:7.5"), prior, 1797048001000)
            def fetch(url, optional=False):
                return (root / url.split("/")[-1]).read_bytes()
            target = root / "copy"
            with patch("publish_fares.read_remote", fetch):
                manifest = retain("https://data.example/manifest.json", target)
                self.assertTrue((target / prior["file"]).exists())
                self.assertTrue((target / manifest["file"]).exists())
                (root / manifest["file"]).write_text("corrupt")
                with self.assertRaises(ValueError):
                    retain("https://data.example/manifest.json", target)

    def test_route_job_cannot_erase_previously_published_fares(self):
        with tempfile.TemporaryDirectory() as temp:
            city = {"fareHash": "a"*64}
            with patch("publish_fares.read_remote", side_effect=ValueError("HTTP 404")) as read:
                with self.assertRaises(ValueError):
                    retain_fares("https://data.example/fares/manifest.json", Path(temp), city, True)
                read.assert_called_once_with("https://data.example/fares/manifest.json", False)
            with patch("publish_fares.retain", return_value={"sha256": "b"*64}):
                with self.assertRaises(ValueError):
                    retain_fares("https://data.example/fares/manifest.json", Path(temp), city, True)

    def test_operator_direction_and_service(self):
        def get(url, jar):
            if "routesearch" in url:
                return "showvariance1('1',true)"
            if "getvariance" in url:
                return "showroute1('1||CTB***1-ABC-1***O||',true)"
            return 'slist01-1" title="AAdult 8.5 Child 4.3" slist02-2" title="BAlighting only"'
        paths = city_paths("1", get)
        self.assertEqual(city_prices("O", ["01", "02"], paths), [8.5])
        self.assertEqual(city_prices("I", ["01", "02"], paths), [None])
        def kmb(url):
            return json.dumps({"data": {"routeStops": [
                dict(Route="1", Bound="1", ServiceType="2", EName=name, AirFare="7")
                for name in ["A", "B"]]}})
        self.assertEqual(kmb_prices("KMB:1:O:2", ["A", "B"], kmb), [7])
        self.assertEqual(kmb_prices("KMB:1:O:1", ["A", "B"], kmb), [])
        self.assertEqual(kmb_prices("KMB:1:O:2", ["B", "A"], kmb), [])


if __name__ == "__main__":
    unittest.main()
