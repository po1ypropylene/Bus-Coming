"""Replay operator data without accessing live services or rewriting fixtures."""
import json
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from scripts.checks import audit
from scripts.images import capture


class ScriptTests(unittest.TestCase):
    def test_capture_matches_recorded_routes_stops_and_responses(self):
        for kind in ("transit", "stop"):
            path = Path(f"scripts/images/fixtures/readme-{kind}.json")
            expected = json.loads(path.read_bytes())
            with self.subTest(kind=kind), patch.object(
                capture, "download", expected["responses"].__getitem__
            ), patch.object(capture, "now", return_value=expected["capturedAt"]):
                self.assertEqual(capture.capture(kind), expected)

    def test_route_audit_separates_directions_and_reports_sequence_offsets(self):
        responses = json.loads(Path("scripts/images/fixtures/readme-transit.json").read_bytes())[
            "responses"
        ]

        def fetch(url):
            payload = responses[url]["json"]
            if "/route-stop/" in url:
                # The capture only polls the first visit in each direction.
                payload = {"data": payload["data"][:1]}
            return payload, "*"

        with patch.object(audit, "fetch", fetch), redirect_stdout(StringIO()):
            report = audit.citybus("8P")
        self.assertEqual(len(report["directions"]), 2)
        for direction in report["directions"]:
            visit = direction["stops"]["data"][0]
            check = direction["checks"][0]
            rows = [r for r in check["response"]["data"] if r["dir"] == visit["dir"]]
            self.assertEqual(check["strictMatches"], sum(r["seq"] == visit["seq"] for r in rows))
            self.assertEqual(set(check["etaSequences"]), {r["seq"] for r in rows})
