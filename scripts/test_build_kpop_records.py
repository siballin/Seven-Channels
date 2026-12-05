"""Tests for scripts/build_kpop_records.py (Wikipedia table parsing) and scripts/update_kpop_youtube.py (pure helpers).
Run: python scripts/test_build_kpop_records.py"""

import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_kpop_records as R  # noqa: E402
import update_kpop_youtube as Y  # noqa: E402

SHOW_HTML = """
<h2>Chart history</h2>
<table class="wikitable sortable"><tbody>
<tr><th>Episode</th><th>Date</th><th>Artist</th><th>Song</th><th>Points</th></tr>
<tr><td>1,250</td><td>January 5</td><td rowspan="2"><a href="/wiki/G-Dragon">G-Dragon</a></td><td rowspan="2">"Home Sweet Home" †</td><td>5,807</td></tr>
<tr><td>1,251</td><td>January 12</td><td>5,418</td></tr>
<tr><td>1,252</td><td>January 19</td><td colspan="3">No show was held</td></tr>
<tr><td>1,253</td><td>January 26</td><td><a href="/wiki/Aespa">Aespa</a></td><td>"Whiplash"</td><td>9,000 (avg)</td></tr>
</tbody></table>
"""

AWARD_HTML = """
<h2>Winners and nominees</h2>
<table class="wikitable"><tbody>
<tr><th>Year</th><th>Artist</th></tr>
<tr><th rowspan="3"><a href="/wiki/2025_MAMA_Awards">2025</a></th><td><b><a href="/wiki/G-Dragon">G-Dragon</a></b></td></tr>
<tr><td><a href="/wiki/Aespa">Aespa</a></td></tr>
<tr><td><a href="/wiki/Jennie_(singer)">Jennie</a></td></tr>
</tbody></table>
"""

MAIN_AWARD_HTML = """
<h2>Ceremonies</h2>
<table class="wikitable"><tbody><tr><th>Edition</th><th>Year</th><th>Venue</th></tr><tr><td>1</td><td>1990</td><td>Seoul</td></tr></tbody></table>
<h2>Grand Prize (Daesang)</h2>
<table class="wikitable"><tbody>
<tr><th>Year</th><th>Winners</th></tr>
<tr><td>2024</td><td><a href="/wiki/NewJeans">NewJeans</a>, <a href="/wiki/Seventeen_(South_Korean_band)">Seventeen</a></td></tr>
</tbody></table>
<h2>Rookie of the Year</h2>
<table class="wikitable"><tbody><tr><th>Year</th><th>Winners</th></tr><tr><td>2024</td><td><a href="/wiki/Illit">Illit</a></td></tr></tbody></table>
"""


def tables(html):
    parser = R.BoldTables()
    parser.feed(html)
    return parser.tables


class Shows(unittest.TestCase):
    def test_rows(self):
        rows = R.show_rows(tables(SHOW_HTML), 2025)
        self.assertEqual([r["date"] for r in rows], ["2025-01-05", "2025-01-12", "2025-01-26"])
        self.assertEqual(rows[1]["artist"], "G-Dragon", "rowspan fills the second week")
        self.assertEqual(rows[0]["song"], "Home Sweet Home")
        self.assertTrue(rows[0]["tripleCrown"])
        self.assertFalse(rows[2]["tripleCrown"])
        self.assertEqual(rows[0]["points"], 5807)
        self.assertEqual(rows[2]["points"], 9000)
        self.assertEqual(rows[0]["episode"], "1,250")

    def test_expand(self):
        cells = [[{"text": "a", "rowspan": 2}, {"text": "b"}], [{"text": "c"}]]
        self.assertEqual([[c["text"] for c in row] for row in R.expand(cells)], [["a", "b"], ["a", "c"]])


class Awards(unittest.TestCase):
    def test_category_page_winner_vs_nominees(self):
        rows = R.year_rows(tables(AWARD_HTML), "MAMA Awards", "Artist of the Year")
        self.assertEqual([(r["winner"], r["won"]) for r in rows], [("G-Dragon", True), ("Aespa", False), ("Jennie", False)])
        self.assertTrue(all(r["year"] == 2025 for r in rows))
        self.assertTrue(rows[0]["daesang"])

    def test_main_page(self):
        rows = R.year_rows(tables(MAIN_AWARD_HTML), "Seoul Music Awards", "")
        self.assertEqual([(r["winner"], r["category"], r["daesang"]) for r in rows],
                         [("NewJeans", "Grand Prize (Daesang)", True), ("Seventeen", "Grand Prize (Daesang)", True), ("Illit", "Rookie of the Year", False)])
        self.assertTrue(all(r["won"] for r in rows))


class Linking(unittest.TestCase):
    def test_link_artist(self):
        by_name = {R.fold("Aespa"): "Q1", R.fold("IU"): "Q2"}
        by_wiki = {"IU_(entertainer)": "Q2"}
        self.assertEqual(R.link_artist("IU", ["IU_(entertainer)"], by_name, by_wiki), "Q2")
        self.assertEqual(R.link_artist("aespa", [], by_name, by_wiki), "Q1")
        self.assertEqual(R.link_artist("Aespa", ["Aespa_(group)"], by_name, by_wiki), "Q1")
        self.assertEqual(R.link_artist("Unknown", [], by_name, by_wiki), "")

    def test_dates(self):
        self.assertEqual(R.parse_date("March 4", 2025), "2025-03-04")
        self.assertEqual(R.parse_date("2024.11.02", 2025), "2024-11-02")
        self.assertEqual(R.parse_date("—", 2025), "")


class YouTubeHelpers(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(Y.classify("aespa 에스파 'Whiplash' MV"), "mv")
        self.assertEqual(Y.classify("NewJeans (뉴진스) 'Supernatural' Official MV"), "mv")
        self.assertEqual(Y.classify("SEVENTEEN 'MAESTRO' Dance Practice"), "practice")
        self.assertEqual(Y.classify("IVE 'REBEL HEART' MV Teaser"), "teaser")
        self.assertEqual(Y.classify("[Special Stage] Stray Kids"), "performance")
        self.assertEqual(Y.classify("Behind the scenes vlog"), "other")

    def test_refs(self):
        self.assertEqual(Y.channel_ref("https://www.youtube.com/channel/UC9GtSLeksfK4yuJ_g1lgQbg"), ("id", "UC9GtSLeksfK4yuJ_g1lgQbg"))
        self.assertEqual(Y.channel_ref("https://www.youtube.com/@aespa"), ("handle", "aespa"))
        self.assertIsNone(Y.channel_ref("https://example.com"))
        self.assertEqual(Y.video_id("https://www.youtube.com/watch?v=jWQx2f-CErU"), "jWQx2f-CErU")
        self.assertEqual(Y.video_id("https://youtu.be/jWQx2f-CErU"), "jWQx2f-CErU")

    def test_history(self):
        history = Y.add_point([["2026-01-01", 10, 1]], "2026-01-02", 20, 2)
        history = Y.add_point(history, "2026-01-02", 25, 3)
        self.assertEqual(history, [["2026-01-01", 10, 1], ["2026-01-02", 25, 3]])
        long = [[f"d{i:04d}", i, 0] for i in range(400)]
        self.assertEqual(len(Y.add_point(long, "z", 1, 0)), Y.HISTORY_DAYS)


class YouTubeErrors(unittest.TestCase):
    def error(self, code, body):
        import io
        from urllib.error import HTTPError
        return HTTPError("https://example.com", code, "error", {}, io.BytesIO(json.dumps(body).encode()))

    def test_reasons(self):
        bad_key = self.error(400, {"error": {"message": "API key not valid.", "errors": [{"reason": "badRequest"}], "details": [{"reason": "API_KEY_INVALID"}]}})
        self.assertEqual(Y.youtube_error(bad_key)[0], "API_KEY_INVALID")
        disabled = self.error(403, {"error": {"message": "YouTube Data API v3 has not been used in project 1", "errors": [{"reason": "accessNotConfigured"}]}})
        self.assertEqual(Y.youtube_error(disabled), ("accessNotConfigured", "YouTube Data API v3 has not been used in project 1"))
        missing = self.error(404, {"error": {"errors": [{"reason": "playlistNotFound"}]}})
        self.assertEqual(Y.youtube_error(missing)[0], "playlistNotFound")
        self.assertNotIn("playlistNotFound", Y.FATAL_REASONS)


if __name__ == "__main__":
    unittest.main()
