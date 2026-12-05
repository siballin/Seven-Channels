"""Tests for scripts/build_ufc.py: parsing, fighter resolution, records, UFC Stats career formulas, Elo, the walk-forward
model (no future data) and the Wikipedia parsers. Run: python scripts/test_build_ufc.py"""

import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ufc as U  # noqa: E402

EVENTS = """EVENT,URL,DATE,LOCATION
UFC 2: Night,http://ufcstats.com/event-details/bbbbbbbbbbbbbbbb,"February 1, 2020","Las Vegas, Nevada, USA"
UFC 1: Day,http://ufcstats.com/event-details/aaaaaaaaaaaaaaaa,"January 1, 2020","Abu Dhabi, United Arab Emirates"
"""
RESULTS = """EVENT,BOUT,OUTCOME,WEIGHTCLASS,METHOD,ROUND,TIME,TIME FORMAT,REFEREE,DETAILS,URL
UFC 1: Day,Alpha One vs. Bravo Two,W/L,Lightweight Bout,KO/TKO ,2,1:30,3 Rnd (5-5-5),Herb Dean,Punch to Head At Distance ,http://ufcstats.com/fight-details/1111111111111111
UFC 1: Day,Mike Davis vs. Delta Four,L/W,Lightweight Bout,Decision - Split ,3,5:00,3 Rnd (5-5-5),Jason Herzog,Judge A 29 - 28.Judge B 28 - 29.Judge C 28 - 29.,http://ufcstats.com/fight-details/2222222222222222
UFC 2: Night,Alpha One vs. Delta Four,W/L,UFC Lightweight Title Bout,Submission ,1,0:45,5 Rnd (5-5-5-5-5),Herb Dean,Rear Naked Choke,http://ufcstats.com/fight-details/3333333333333333
UFC 2: Night,Bravo Two vs. Unknown Person,NC/NC,Heavyweight Bout,Overturned ,1,2:00,3 Rnd (5-5-5),Marc Goddard,,http://ufcstats.com/fight-details/4444444444444444
"""
STATS = """EVENT,BOUT,ROUND,FIGHTER,KD,SIG.STR.,SIG.STR. %,TOTAL STR.,TD,TD %,SUB.ATT,REV.,CTRL,HEAD,BODY,LEG,DISTANCE,CLINCH,GROUND
UFC 1: Day,Alpha One vs. Bravo Two,Round 1,Alpha One,0.0,10 of 20,50%,12 of 22,1 of 2,50%,1.0,0.0,1:00,6 of 14,2 of 3,2 of 3,8 of 17,1 of 2,1 of 1
UFC 1: Day,Alpha One vs. Bravo Two,Round 1,Bravo Two,0.0,5 of 20,25%,5 of 20,0 of 3,0%,0.0,0.0,0:00,3 of 15,1 of 2,1 of 3,5 of 20,0 of 0,0 of 0
UFC 1: Day,Alpha One vs. Bravo Two,Round 2,Alpha One,1.0,6 of 10,60%,6 of 10,0 of 0,---,0.0,0.0,0:30,4 of 7,1 of 2,1 of 1,6 of 10,0 of 0,0 of 0
UFC 1: Day,Alpha One vs. Bravo Two,Round 2,Bravo Two,0.0,2 of 6,33%,2 of 6,0 of 1,0%,0.0,0.0,0:00,1 of 4,1 of 1,0 of 1,2 of 6,0 of 0,0 of 0
"""
DETAILS = """FIRST,LAST,NICKNAME,URL
Alpha,One,The First,http://ufcstats.com/fighter-details/a000000000000001
Bravo,Two,,http://ufcstats.com/fighter-details/b000000000000002
Delta,Four,,http://ufcstats.com/fighter-details/d000000000000004
Mike,Davis,,http://ufcstats.com/fighter-details/e000000000000005
Mike,Davis,,http://ufcstats.com/fighter-details/f000000000000006
"""
TOTT = '''FIGHTER,HEIGHT,WEIGHT,REACH,STANCE,DOB,URL
Alpha One,"5' 10""",155 lbs.,"72.0""",Orthodox,"Jan 01, 1990",http://ufcstats.com/fighter-details/a000000000000001
Bravo Two,"6' 0""",155 lbs.,--,Southpaw,"Feb 02, 1992",http://ufcstats.com/fighter-details/b000000000000002
Delta Four,--,155 lbs.,--,,,http://ufcstats.com/fighter-details/d000000000000004
Mike Davis,"5' 9""",155 lbs.,--,Orthodox,,http://ufcstats.com/fighter-details/e000000000000005
Mike Davis,"6' 4""",265 lbs.,--,Orthodox,,http://ufcstats.com/fighter-details/f000000000000006
'''


def dataset():
    folder = tempfile.mkdtemp()
    for name, text in (("ufc_event_details", EVENTS), ("ufc_fight_results", RESULTS), ("ufc_fight_stats", STATS),
                       ("ufc_fighter_details", DETAILS), ("ufc_fighter_tott", TOTT)):
        with open(os.path.join(folder, f"{name}.csv"), "w", encoding="utf-8") as handle:
            handle.write(text)
    raw = U.UfcStatsDataset(folder).load()
    fighters, names = U.build_fighters(raw)
    fights, events = U.build_fights(raw, fighters, names)
    return fighters, names, fights, events


class Parsing(unittest.TestCase):
    def test_helpers(self):
        self.assertEqual(U.of_pair("10 of 20"), (10, 20))
        self.assertEqual(U.of_pair("---"), (0, 0))
        self.assertEqual(U.count("1.0"), 1)
        self.assertEqual(U.count(""), 0)
        self.assertEqual(U.parse_height("5' 10\""), 70)
        self.assertEqual(U.parse_inches("72.0\""), 72.0)
        self.assertIsNone(U.parse_inches("--"))
        self.assertEqual(U.fight_seconds("3 Rnd (5-5-5)", 2, "1:30"), 390)
        self.assertEqual(U.fight_seconds("1 Rnd + OT (12-3)", 2, "3:00"), 900)
        self.assertEqual(U.fight_seconds("No Time Limit", 1, "16:00"), 960)
        self.assertEqual(U.division_of("UFC Women's Strawweight Title Bout"), "Women's Strawweight")
        self.assertEqual(U.division_of("Light Heavyweight Bout"), "Light Heavyweight")
        self.assertEqual(U.title_of("UFC Interim Featherweight Title Bout"), "interim")
        self.assertEqual(U.title_of("Ultimate Fighter 33 Welterweight Tournament Title Bout"), "")
        self.assertEqual(U.method_of("Decision - Split "), ("DEC", "Decision (split)"))
        self.assertEqual(U.method_of("TKO - Doctor's Stoppage")[0], "KO")
        self.assertEqual(U.method_of("Overturned")[0], "NC")
        self.assertEqual(U.fold("José Aldo Jr."), "jose aldo")

    def test_fights_and_resolution(self):
        fighters, names, fights, events = dataset()
        # Oldest first; inside an event the CSV lists the main event first, so bouts run in reverse CSV order.
        self.assertEqual([f["id"] for f in fights], ["2222222222222222", "1111111111111111", "4444444444444444", "3333333333333333"])
        davis = next(f for f in fights if f["id"] == "2222222222222222")
        self.assertEqual(davis["a"], "e000000000000005")  # the lightweight Mike Davis, not the heavyweight
        self.assertEqual(davis["judges"][0], {"judge": "Judge A", "scores": [29, 28]})
        unknown = next(f for f in fights if f["id"] == "4444444444444444")
        self.assertTrue(unknown["b"].startswith("n-"))
        self.assertEqual(unknown["method"], "NC")
        title = next(f for f in fights if f["id"] == "3333333333333333")
        self.assertEqual((title["title"], title["scheduled"], title["seconds"]), ("title", 5, 45))
        self.assertEqual(events["aaaaaaaaaaaaaaaa"]["date"], "2020-01-01")


class Aggregates(unittest.TestCase):
    def test_records_rates_and_elo(self):
        fighters, names, fights, events = dataset()
        result = U.process(fights, fighters, "2020-03-01")
        alpha = result["state"]["a000000000000001"]
        self.assertEqual(alpha["rec"], [2, 0, 0, 0])
        self.assertEqual(dict(alpha["wins"]), {"KO": 1, "SUB": 1})
        self.assertEqual((alpha["titleWins"], alpha["streak"]), (1, 2))
        rates = U.rates(alpha["agg"])
        # Only the first fight has statistics: 390 s, 16 of 30 sig. strikes landed, opponent 7 of 26.
        self.assertAlmostEqual(rates["slpm"], 16 / 6.5, places=3)
        self.assertAlmostEqual(rates["sapm"], 7 / 6.5, places=3)
        self.assertAlmostEqual(rates["strAcc"], 16 / 30, places=3)
        self.assertAlmostEqual(rates["strDef"], 1 - 7 / 26, places=3)
        self.assertAlmostEqual(rates["tdAvg"], 1 * 15 / 6.5, places=3)
        self.assertAlmostEqual(rates["tdDef"], 1 - 0 / 4, places=3)
        self.assertAlmostEqual(rates["ctrlShare"], 90 / 390, places=3)
        # Elo: 1500 vs 1500, KO win with K=40 x 1.1 -> +22.
        first = next(f for f in fights if f["id"] == "1111111111111111")
        self.assertEqual(first["eloAfter"], [1522.0, 1478.0])
        # No contests don't move ratings.
        nc = next(f for f in fights if f["id"] == "4444444444444444")
        self.assertEqual(nc["eloBefore"], nc["eloAfter"])
        # Pre-fight features never include the fight itself.
        feature = next(f for f in result["features"] if f["fight"] == "3333333333333333")
        self.assertEqual(feature["a"]["n"], 1)
        self.assertEqual(feature["a"]["elo"], 1522.0)

    def test_elo_layoff_shrink(self):
        state = {"elo": 1700.0}
        shrunk = state["elo"] - (state["elo"] - U.ELO_START) * U.ELO_LAYOFF_SHRINK
        self.assertEqual(shrunk, 1680.0)


class Model(unittest.TestCase):
    def test_walk_forward_has_no_leakage_and_metrics(self):
        # Synthetic fights where the higher Elo wins 80% of the time; each test year only sees earlier fights.
        import random
        rng = random.Random(4)
        features = []
        for index in range(3000):
            year = 2000 + index // 200
            gap = rng.uniform(-300, 300)
            p = U.elo_expected(1500 + gap, 1500)
            y = 1 if rng.random() < p else 0
            side = {"elo": 1500 + gap, "n": 3, "age": None, "reach": None, "form": 0, "slpm": None, "sapm": None, "tdAvg": None, "tdDef": None, "statFights": 0}
            other = {**side, "elo": 1500}
            features.append({"fight": str(index), "date": f"{year}-06-01", "y": y, "a": side, "b": other, "method": "DEC", "division": "Lightweight",
                             "aWinsMethod": {}, "bWinsMethod": {}, "aLossMethod": {}, "bLossMethod": {}})
        model = U.train_model(features, first_test_year=2004)
        years = [row["year"] for row in model["backtest"]["yearly"]]
        self.assertEqual(years[0], 2004)
        self.assertLess(model["backtest"]["model"]["brier"], 0.25)
        self.assertGreater(model["weights"][0], 0)
        m = U.metrics([(0.8, 1), (0.2, 0), (0.6, 0)])
        self.assertAlmostEqual(m["brier"], (0.04 + 0.04 + 0.36) / 3, places=4)
        self.assertAlmostEqual(m["accuracy"], 2 / 3, places=4)

    def test_method_distribution_sums_to_one(self):
        dist = U.method_distribution({"KO": 4}, {"KO": 2, "DEC": 1}, {"KO": 0.33, "SUB": 0.2, "DEC": 0.47})
        self.assertAlmostEqual(sum(dist.values()), 1.0)
        self.assertGreater(dist["KO"], 0.33)


class Wikipedia(unittest.TestCase):
    def test_bonuses(self):
        text = """==Bonus awards==
The following fighters received $50,000 bonuses.<ref>x</ref>
*'''Fight of the Night:''' [[Tony Ferguson]] vs. [[Anthony Pettis]]
*'''Performance of the Night:''' Navajo Stirling, Amir Albazi and [[John Mitchell (fighter)|John Mitchell]]
==See also=="""
        out = U.parse_bonuses(text)
        self.assertEqual(out["fotn"], [["Tony Ferguson", "Anthony Pettis"]])
        self.assertEqual(out["potn"], ["John Mitchell"])
        plain = U.parse_bonuses("==Bonus awards==\n*Fight of the Night: No bonus awarded.\n*Performance of the Night: A B, C D and E F\n")
        self.assertEqual(plain, {"fotn": [], "potn": ["A B", "C D", "E F"]})

    def test_tables_parser_skips_hidden_text(self):
        parser = U.WikiTables()
        parser.feed('<h2>Men\'s media rankings</h2><h3>Lightweight</h3><table class="wikitable"><tr><th>Rank</th><th>ISO</th><th>Fighter</th><th>Record</th></tr>'
                    '<tr><td>C</td><td><a href="/wiki/United_States">x</a></td><td><a href="/wiki/Justin_Gaethje">Justin Gaethje</a><sup>[1]</sup></td><td>28–5<style>.x{}</style></td></tr></table>')
        rankings = U.parse_rankings(parser.tables)
        self.assertEqual(rankings["Lightweight"], [{"rank": 0, "name": "Justin Gaethje", "wiki": "Justin_Gaethje", "country": "United States", "record": "28-5"}])


if __name__ == "__main__":
    unittest.main(verbosity=1)
