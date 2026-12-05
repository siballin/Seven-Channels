"""Tests for scripts/build_anime.py against real AniList, AnimeThemes and Wikidata samples (tests/fixtures/anime):
parsing, studio vs other companies, staff role groups and episode credits, franchises, themes, crosswalk, and an
offline build from a fake cache (including keeping published data when the cache is smaller).
Run: python scripts/test_build_anime.py"""

import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_anime as A  # noqa: E402

FIX = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "anime"


def load(name):
    return json.loads((FIX / f"{name}.json").read_text())


class Parsing(unittest.TestCase):
    def test_media(self):
        m = A.slim_media(load("anilist-media-1")["data"]["Media"])
        self.assertEqual(m["romaji"], "Cowboy Bebop")
        self.assertEqual(m["native"], "カウボーイビバップ")
        self.assertEqual(m["start"], "1998-04-03")
        self.assertEqual(m["season"], "SPRING")
        main = [s for s in m["studios"] if s[3]]
        self.assertEqual(main[0][1], "Sunrise")
        self.assertEqual(main[0][2], 1, "Sunrise is an animation studio")
        self.assertTrue(any(s[1] == "Bandai Visual" and s[2] == 0 for s in m["studios"]), "Bandai Visual is not an animation studio")
        self.assertIn(["ADAPTATION", m["relations"][2][1], "MANGA", "MANGA"], m["relations"])
        self.assertEqual(m["trailer"], "OhNwckCLzis")
        self.assertTrue(all(len(t) == 4 for t in m["tags"]))

    def test_detail(self):
        detail, people, characters = A.slim_detail(load("anilist-media-1")["data"]["Media"])
        roles = dict((people[pid]["n"], role) for pid, role in detail["staff"])
        self.assertEqual(roles["Shinichirou Watanabe"], "Director")
        self.assertEqual(roles["Youko Kanno"], "Music")
        spike = next(c for c in characters.values() if c["n"] == "Spike Spiegel")
        cast = next(row for row in detail["cast"] if row[0] == spike["id"])
        langs = {people[pid]["n"]: lang for pid, lang, _ in cast[2]}
        self.assertEqual(langs["Kouichi Yamadera"], "Japanese")
        self.assertEqual(langs["Steven Blum"], "English")
        self.assertTrue(detail["episodes"][0][0].startswith("Episode 1"))
        self.assertTrue(detail["recs"])

    def test_roles(self):
        self.assertEqual(A.role_group("Director"), "director")
        self.assertEqual(A.role_group("Series Composition"), "composition")
        self.assertEqual(A.role_group("Key Animation (eps 1, 3-5)"), "keyAnimation")
        self.assertEqual(A.role_group("Animation Director (ep 12)"), "animationDirector")
        self.assertEqual(A.role_group("Episode Director (ep 4)"), "episodeDirector")
        self.assertEqual(A.role_group("Music"), "music")
        self.assertEqual(A.role_group("Theme Song Performance (OP)"), "music")
        self.assertEqual(A.role_group("Character Design"), "characterDesign")
        self.assertEqual(A.role_episodes("Key Animation (eps 1, 3-5)"), [1, 3, 4, 5])
        self.assertEqual(A.role_episodes("Director"), [])

    def test_dates_and_shards(self):
        self.assertEqual(A.fuzzy_date({"year": 2023, "month": 9, "day": None}), "2023-09")
        self.assertEqual(A.fuzzy_date({"year": None}), "")
        self.assertEqual(A.shard_of(154587), f"{154587 % 256:02x}")

    def test_themes(self):
        sample = {"anime": [{"resources": [{"site": "AniList", "external_id": 1}], "animethemes": [
            {"type": "OP", "sequence": 1, "slug": "OP1", "song": {"title": "Tank!", "artists": [{"name": "The Seatbelts", "artistsong": {"as": None}}]},
             "animethemeentries": [{"episodes": "1-25", "spoiler": False, "nsfw": False, "videos": [{"basename": "CowboyBebop-OP1.webm"}]}]}]}]}
        themes = A.parse_themes(sample)
        self.assertEqual(themes[1][0]["song"], "Tank!")
        self.assertEqual(themes[1][0]["artists"][0][0], "The Seatbelts")
        self.assertEqual(themes[1][0]["video"], "https://animethemes.moe/video/CowboyBebop-OP1.webm")

    def test_sparql(self):
        rows = A.sparql_rows(load("wikidata-media"))
        self.assertTrue(any(r.get("tmdbMovie") for r in rows))
        self.assertTrue(all(r["anilist"].isdigit() for r in rows))

    def test_franchises(self):
        media = {1: {"id": 1, "type": "ANIME", "start": "1998-04", "popularity": 100, "romaji": "A", "english": "", "relations": [["SIDE_STORY", 2, "ANIME", "MOVIE"], ["ADAPTATION", 3, "MANGA", "MANGA"]]},
                 2: {"id": 2, "type": "ANIME", "start": "2001-09", "popularity": 50, "romaji": "A Movie", "english": "", "relations": [["PARENT", 1, "ANIME", "TV"]]},
                 3: {"id": 3, "type": "MANGA", "start": "1997-11", "popularity": 10, "romaji": "A manga", "english": "", "relations": []},
                 4: {"id": 4, "type": "ANIME", "start": "2010", "popularity": 5, "romaji": "B", "english": "", "relations": [["CHARACTER", 1, "ANIME", "TV"]]}}
        groups = A.build_franchises(media)
        self.assertEqual(len(groups), 1)
        self.assertEqual(groups[0]["members"], [3, 1, 2], "release order")
        self.assertEqual(groups[0]["id"], 1, "named after the most popular anime")


class OfflineBuild(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.saved = (A.OUT, A.CACHE, A.ANIME_PAGES, A.MANGA_PAGES)
        A.OUT, A.CACHE = self.tmp / "out" / "anime", self.tmp / "cache"
        A.ANIME_PAGES, A.MANGA_PAGES = 1, 1
        page = load("anilist-page")["data"]["Page"]["media"]
        bebop = load("anilist-media-1")["data"]["Media"]
        frieren = load("anilist-media-154587")["data"]["Media"]
        A.cache_write("catalog-ANIME-1", {"at": A.now_iso(), "media": [A.slim_media(m) for m in page + [bebop, frieren]]})
        A.cache_write("catalog-MANGA-1", {"at": A.now_iso(), "media": [A.slim_media(m) for m in load("anilist-manga")["data"]["Page"]["media"]]})
        for raw in (bebop, frieren):
            detail, people, characters = A.slim_detail(raw)
            A.cache_write(f"detail-{raw['id']}", {"at": A.now_iso(), "detail": detail, "people": people, "characters": characters})
        A.cache_write("crosswalk", {"at": A.now_iso(), "media": {"1": {"qid": "Q12345", "tmdbTv": "30991"}}, "staff": {}, "studios": {"14": {"qid": "Q1", "founded": "1972-09-01"}}})
        A.cache_write("themes", {"at": A.now_iso(), "map": {"1": [{"type": "OP", "seq": 1, "song": "Tank!", "artists": [["The Seatbelts", ""]], "episodes": "1-25", "spoiler": False, "nsfw": False, "slug": "OP1", "video": ""}]}})

    def tearDown(self):
        A.OUT, A.CACHE, A.ANIME_PAGES, A.MANGA_PAGES = self.saved
        shutil.rmtree(self.tmp)

    def test_build(self):
        with open(os.devnull, "w") as quiet:
            result = A.build(offline=True, log_stream=quiet)
        self.assertGreaterEqual(result["details"], 2)
        index = json.loads((A.OUT / "index.json").read_text())
        fields = index["fields"]
        rows = [dict(zip(fields, r)) for r in index["media"]]
        ids = [r["id"] for r in rows]
        self.assertEqual(len(ids), len(set(ids)), "each title once")
        bebop = next(r for r in rows if r["id"] == 1)
        self.assertEqual(bebop["english"], "Cowboy Bebop")
        sunrise = next(s for s in index["studios"] if s[1] == "Sunrise")
        self.assertEqual(sunrise[4], "1972-09-01")
        detail = json.loads((A.OUT / "media" / f"{A.shard_of(1)}.json").read_text())["1"]
        self.assertEqual(detail["media"]["romaji"], "Cowboy Bebop")
        people = json.loads((A.OUT / "people.json").read_text())
        kanno = next(p for p in people["people"] if p[1] == "Youko Kanno")
        credits = json.loads((A.OUT / "people" / f"{A.shard_of(kanno[0])}.json").read_text())[str(kanno[0])]
        self.assertIn([1, "Music"], credits["credits"])
        themes = json.loads((A.OUT / "themes.json").read_text())["themes"]
        self.assertEqual(themes["1"][0]["song"], "Tank!")
        graph = json.loads((A.OUT / "graph.json").read_text())["edges"]
        self.assertTrue(any(kind == "director-studio" for *_x, kind in graph))
        meta = json.loads((A.OUT / "meta.json").read_text())
        self.assertGreaterEqual(meta["coverage"]["animeWithDetails"], 2)
        # A smaller cache keeps the published data.
        meta["coverage"].update({"anime": 99999, "animeWithDetails": 99999})
        (A.OUT / "meta.json").write_text(json.dumps(meta))
        with open(os.devnull, "w") as quiet:
            A.build(offline=True, log_stream=quiet)
        self.assertEqual(json.loads((A.OUT / "meta.json").read_text())["coverage"]["anime"], 99999)
        # Fewer detailed titles alone is enough to keep it (the main deploy once replaced 1,032 with 315).
        meta["coverage"].update({"anime": 1, "animeWithDetails": 99999})
        (A.OUT / "meta.json").write_text(json.dumps(meta))
        with open(os.devnull, "w") as quiet:
            A.build(offline=True, log_stream=quiet)
        self.assertEqual(json.loads((A.OUT / "meta.json").read_text())["coverage"]["animeWithDetails"], 99999)


if __name__ == "__main__":
    unittest.main()
