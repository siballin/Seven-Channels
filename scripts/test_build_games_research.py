"""Tests for scripts/build_games_research.py: PCGamingWiki wikitext parsing, the Wikidata crosswalk, player and price
history points, and Steam patch-note filtering, against fixtures saved from the real sources.
Run: python scripts/test_build_games_research.py"""

import json
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_games_research as R  # noqa: E402

FIX = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "games"


class PCGamingWiki(unittest.TestCase):
    def setUp(self):
        self.text = json.loads((FIX / "pcgw-probe2.json").read_text())["parse"]["parse"]["wikitext"]

    def test_parse(self):
        data = R.parse_pcgw("Cyberpunk 2077", self.text)
        self.assertEqual(data["url"], "https://www.pcgamingwiki.com/wiki/Cyberpunk_2077")
        self.assertEqual(data["video"]["ultrawidescreen"]["state"], "limited")
        self.assertIn("Hor+", data["video"]["ultrawidescreen"]["note"])
        self.assertEqual(data["api"]["Direct3D"], "12")
        self.assertEqual(data["audio"]["subtitles"]["state"], "true")
        self.assertEqual(data["audio"]["closed_captions"]["state"], "false")
        self.assertIn("REDengine", data["engines"][0])
        tiers = data["requirements"][0]["tiers"]
        self.assertEqual(tiers[0]["label"], "Minimum")
        self.assertEqual(tiers[0]["cpu"], ["Intel Core i7-6700", "AMD Ryzen 5 1600"])
        self.assertEqual(tiers[0]["vram"], "6 GB")
        self.assertTrue(any(t["label"] == "RT Minimum" for t in tiers))

    def test_clean(self):
        self.assertEqual(R.clean("Use {{file|a.ini}} [[Foo|bar]]<ref>x</ref> '''now'''"), "Use a.ini bar now")
        self.assertEqual(R.state("true<ref>x</ref>"), "true")


class Crosswalk(unittest.TestCase):
    def test_build(self):
        w1 = json.loads((FIX / "wikidata.json").read_text())
        w2 = json.loads((FIX / "wikidata2.json").read_text())
        parts = {"base": [{"item": "http://www.wikidata.org/entity/Q733561", "slug": "bulletstorm", "pcgw": "Bulletstorm", "rg": ""}],
                 "soundtrack": R.sparql_rows(w2["soundtrack"]), "composer": R.sparql_rows(w1["composers"]), "adaptations": R.sparql_rows(w2["adaptations"])}
        slugs = {"bulletstorm": 10, "destiny": 20, "resident-evil-directors-cut": 30, "the-secret-of-monkey-island": 40}
        cw = R.build_crosswalk(parts, slugs)
        self.assertEqual(cw["games"]["10"]["pcgw"], "Bulletstorm")
        self.assertTrue(cw["games"]["30"]["soundtracks"][0].startswith("22dfecf8"))
        mccartney = cw["people"]["Q2599"]
        self.assertEqual(mccartney["n"], "Paul McCartney")
        self.assertEqual(mccartney["mb"], "ba550d0e-adac-4864-b88b-407cab5e76af")
        self.assertIn(20, mccartney["roles"]["composer"])
        self.assertIn("Q2599", cw["games"]["20"]["credits"]["composer"])
        self.assertNotIn("unrelated", cw["slugs"])


class Series(unittest.TestCase):
    def test_players(self):
        s = R.add_point([], "2026-12-01", 100)
        s = R.add_point(s, "2026-12-01", 150)
        s = R.add_point(s, "2026-12-01", 120)
        s = R.add_point(s, "2026-12-02", 90)
        self.assertEqual(s, [["2026-12-01", 120, 150], ["2026-12-02", 90, 90]])
        long = [[f"d{i}", 1, 1] for i in range(800)]
        self.assertEqual(len(R.add_point(long, "z", 1)), R.HISTORY_DAYS)

    def test_prices(self):
        h = R.price_point([], "2026-12-01", 20.0, "Steam", 40.0)
        h = R.price_point(h, "2026-12-01", 25.0, "GOG", 40.0)
        h = R.price_point(h, "2026-12-01", 15.0, "GOG", 40.0)
        self.assertEqual(h, [["2026-12-01", 15.0, "GOG", 40.0]])

    def test_patch_notes(self):
        items = [{"title": "Patch 2.31 – Hotfix", "feedname": "steam_community_announcements", "date": 1796000000, "url": "https://store.steampowered.com/news/1",
                  "contents": "[b]Fixes[/b] crashes {STEAM_CLAN_IMAGE}/a.png"},
                 {"title": "Community spotlight", "feedname": "steam_community_announcements", "date": 1796000000, "url": "https://x"},
                 {"title": "Update 1.5 out", "feedname": "pcgamer", "date": 1796000000, "url": "https://x"}]
        out = R.parse_news(items)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["version"], "2.31")
        self.assertEqual(out[0]["excerpt"], "Fixes crashes")
        real = json.loads((FIX / "steam-news.json").read_text())["appnews"]["newsitems"]
        self.assertTrue(all("title" in n for n in R.parse_news(real)))


class Prices(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.tmp = Path(tempfile.mkdtemp())
        self.saved = R.CACHE
        R.CACHE = self.tmp

    def tearDown(self):
        import shutil
        R.CACHE = self.saved
        shutil.rmtree(self.tmp)

    class Fake:
        """CheapShark stand-in: app 1 isn't listed (404), app 2 maps to game "20", app 3 returns an empty list."""
        def __init__(self):
            self.calls = []

        def get(self, url, **kwargs):
            self.calls.append(url)
            if url.endswith("/stores"):
                return [{"storeID": "1", "storeName": "Steam", "isActive": 1}]
            if "steamAppID=1&" in url:
                from urllib.error import HTTPError
                raise HTTPError(url, 404, "not found", {}, None)
            if "steamAppID=2&" in url:
                return [{"gameID": "20"}]
            if "steamAppID=3&" in url:
                return []
            if "ids=" in url:
                return {"20": {"info": {"title": "Two"}, "cheapestPriceEver": {"price": "4.99", "date": 1700000000},
                               "deals": [{"storeID": "1", "dealID": "d", "price": "9.99", "retailPrice": "19.99"}]}}
            raise AssertionError(url)

    def test_lookups_cached_and_prices_written(self):
        from collections import defaultdict
        fake, log = self.Fake(), defaultdict(int)
        prices = R.fetch_prices(fake, [1, 2, 3], {2: 200}, {}, log)
        self.assertEqual(prices["20"]["deals"][0][:3], ["Steam", 9.99, 19.99])
        self.assertEqual(prices["20"]["igdb"], 200)
        self.assertEqual(prices["20"]["ever"], [4.99, "2023-11-14"])
        self.assertEqual(len(prices["20"]["history"]), 1)
        lookup = json.loads((self.tmp / "cheapshark-ids.json").read_text())
        self.assertEqual(lookup, {"1": "", "2": "20", "3": ""}, "404 and empty results are remembered")
        self.assertEqual(log["pricesWritten"], 1)
        # Second run: no lookups, the price fetch comes first.
        fake2 = self.Fake()
        R.fetch_prices(fake2, [1, 2, 3], {2: 200}, prices, defaultdict(int))
        self.assertFalse(any("steamAppID" in u for u in fake2.calls))
        self.assertTrue(any("ids=20" in u for u in fake2.calls))

    def test_budget_keeps_known_prices(self):
        from collections import defaultdict
        (self.tmp / "cheapshark-ids.json").write_text(json.dumps({"2": "20"}))
        fake = self.Fake()
        real_get = fake.get
        def get(url, **kwargs):
            if "steamAppID" in url:
                raise R.Budget()
            return real_get(url, **kwargs)
        fake.get = get
        log = defaultdict(int)
        prices = R.fetch_prices(fake, [2, 5], {}, {}, log)
        self.assertIn("20", prices, "known games get a price point before lookups run out of time")
        self.assertEqual(log["priceBudgetStop"], 1)


if __name__ == "__main__":
    unittest.main()
