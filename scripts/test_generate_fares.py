"""Regression checks for the official fare snapshot publisher."""
import runpy
import unittest
from pathlib import Path

publisher = runpy.run_path(str(Path(__file__).with_name("generate-fares.py")))
Stop = publisher["Stop"]
match = publisher["match_operator"]


def stops(codes):
    return [Stop(code, 22 + ord(code) * .001, 114, code) for code in codes]


class MatchingTests(unittest.TestCase):
    def test_exact_service_and_reverse(self):
        regular = (stops("ABCD"), [8, 6, 6])
        special = (stops("ACD"), [9, 4])
        self.assertEqual(match("KMB", stops("ACD"), [regular, special]), [9, 4])
        self.assertEqual(match("CTB", stops("DCBA"), [regular]), [None] * 3)

    def test_operator_union_preserves_published_price_range(self):
        first = (stops("ABCE"), [8, 8, 5])
        second = (stops("ACDE"), [8, 7, 4])
        self.assertEqual(match("CTB", stops("ABCDE"), [first, second]), [8, 8, "5~7", 4])

    def test_missing_coordinates_do_not_shift_sections(self):
        regular = (stops("ABCD"), [8, 6, 4])
        self.assertEqual(match("KMB", [*stops("A"), None, *stops("CD")], [regular]), [8, None, 4])


if __name__ == "__main__":
    unittest.main()
