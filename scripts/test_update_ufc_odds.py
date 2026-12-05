"""Tests for scripts/update_ufc_odds.py (no network: a fake opener stands in for The Odds API)."""

import io
import json
import os
import sys
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_ufc_odds as O  # noqa: E402


class Response(io.BytesIO):
    def __init__(self, body, remaining="300"):
        super().__init__(json.dumps(body).encode())
        self.headers = {"x-requests-remaining": remaining, "x-requests-used": "1", "x-requests-last": "1"}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


NOW = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
EVENTS = [{"id": "b1", "commence_time": "2026-12-05T18:00:00Z", "home_team": "Israel Adesanya", "away_team": "Roman Kopylov"}]
ODDS = [{"id": "b1", "commence_time": "2026-12-05T18:00:00Z", "home_team": "Israel Adesanya", "away_team": "Roman Kopylov",
         "bookmakers": [{"key": "fanduel", "title": "FanDuel", "markets": [{"key": "h2h", "last_update": "2026-12-04T11:00:00Z",
                         "outcomes": [{"name": "Israel Adesanya", "price": -180}, {"name": "Roman Kopylov", "price": 150}]}]}]}]


def opener_for(calls, remaining="300", odds=ODDS):
    def opener(request, timeout=30):
        calls.append(request.full_url)
        return Response(EVENTS if "/events" in request.full_url else odds, remaining)
    return opener


class Tests(unittest.TestCase):
    def test_fight_week_only(self):
        self.assertTrue(O.fight_week(EVENTS, NOW))
        self.assertFalse(O.fight_week(EVENTS, datetime(2026, 11, 20, tzinfo=timezone.utc)))
        calls = []
        out = O.run("k", now=datetime(2026, 11, 20, tzinfo=timezone.utc), opener=opener_for(calls), log=lambda *_: None)
        self.assertFalse(out["fetched"])
        self.assertEqual(len(calls), 1)  # only the free bout list

    def test_fetch_merge_and_history(self):
        calls = []
        out = O.run("k", now=NOW, opener=opener_for(calls), log=lambda *_: None)
        self.assertTrue(out["fetched"])
        bout = out["bouts"][0]
        self.assertEqual(bout["books"]["fanduel"]["prices"], [-180, 150])
        self.assertEqual(bout["open"]["fanduel"]["prices"], [-180, 150])
        moved = json.loads(json.dumps(ODDS))
        moved[0]["bookmakers"][0]["markets"][0]["outcomes"][0]["price"] = -200
        later = O.run("k", now=NOW.replace(hour=18), opener=opener_for([], odds=moved), log=lambda *_: None, previous=out)
        bout = later["bouts"][0]
        self.assertEqual(bout["open"]["fanduel"]["prices"], [-180, 150])  # opening price kept
        self.assertEqual(bout["books"]["fanduel"]["prices"], [-200, 150])
        self.assertEqual(len(bout["history"]), 2)
        self.assertNotIn("apiKey=k", json.dumps(later))

    def test_low_quota_stops(self):
        calls = []
        out = O.run("k", now=NOW, opener=opener_for(calls, remaining="10"), log=lambda *_: None, min_remaining=40)
        self.assertFalse(out["fetched"])
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main(verbosity=1)
