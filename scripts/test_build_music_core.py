"""Tests for scripts/build_music_core.py: role mapping (composers are never producers), names, release picking, parsing a
MusicBrainz release lookup, and an offline build from a fake cache that checks the Music Lab crosswalk and that no
duplicate producer profile is created. Run: python scripts/test_build_music_core.py"""

import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_music_core as M  # noqa: E402

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "music"


class Roles(unittest.TestCase):
    def test_categories(self):
        self.assertEqual(M.category("work", "composer"), "composition")
        self.assertEqual(M.category("work", "lyricist"), "lyrics")
        self.assertEqual(M.category("work", "writer"), "songwriting")
        self.assertEqual(M.category("recording", "producer"), "production")
        self.assertEqual(M.category("recording", "producer", ["vocal"]), "vocalProduction")
        self.assertEqual(M.category("recording", "arranger"), "arrangement")
        self.assertEqual(M.category("recording", "mix"), "mixing")
        self.assertEqual(M.category("recording", "vocal", ["background vocals"]), "performance")
        self.assertEqual(M.category("recording", "editor"), "engineering")
        # A composer credit on a work never becomes production.
        self.assertNotEqual(M.category("work", "composer"), "production")

    def test_labels(self):
        self.assertEqual(M.role_label("producer", ["vocal"]), "vocal producer")
        self.assertEqual(M.role_label("instrument", ["guitar", "bass"]), "guitar, bass")
        self.assertEqual(M.role_label("producer", ["co"]), "co producer")
        self.assertEqual(M.role_label("composer"), "composer")


class Names(unittest.TestCase):
    def test_display(self):
        self.assertEqual(M.display_name("유영진", "Yoo, Young-jin"), "Yoo Young-jin")
        self.assertEqual(M.display_name("Kenzie", "Kenzie"), "Kenzie")
        self.assertEqual(M.display_name("유영진", "유영진"), "유영진")

    def test_fold_and_shards(self):
        self.assertEqual(M.fold("Ænergy!"), "aenergy")
        self.assertEqual(M.shard_of("b51c672b-85e0-48fe-8648-470a2422229f"), "b5")
        self.assertEqual(M.shard_of("Q300"), f"{300 % 256:02x}")

    def test_parse_day(self):
        self.assertEqual(M.parse_day("2021-10").month, 10)
        self.assertEqual(M.parse_day("2021").day, 1)
        self.assertIsNone(M.parse_day("soon"))


class Releases(unittest.TestCase):
    def test_pick_main(self):
        data = json.loads((FIXTURES / "mb-releases-aespa.json").read_text())
        slim = [M.slim_release(r) for r in data["releases"]]
        savage = [r for r in slim if r["title"] == "Savage"]
        self.assertTrue(savage[0]["version"])
        main = M.pick_main_release(savage)
        self.assertEqual(main["country"], "KR")
        self.assertEqual(M.pick_main_release([]), None)

    def test_parse_lookup(self):
        data = json.loads((FIXTURES / "mb-release-savage.json").read_text())
        parsed = M.parse_release_lookup(data)
        first = parsed["tracks"][0]
        self.assertEqual(first["title"], "ænergy")
        self.assertEqual(first["length"], 149)
        types = {(c["type"], c["name"]) for c in first["credits"]}
        self.assertIn(("arranger", "유영진"), types)
        writers = {(w["type"], w["name"]) for w in first["writers"]}
        self.assertIn(("composer", "Jess Corazza"), writers)
        self.assertIn(("lyricist", "유영진"), writers)
        self.assertIn("wikidata", parsed["links"])
        self.assertNotIn("lyrics", parsed["links"])


class OfflineBuild(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.saved = (M.OUT, M.CACHE, M.IDOLS, M.MUSIC_LAB, M.MUSIC_LAB_PEOPLE)
        idols = self.tmp / "idols"
        (idols / "people").mkdir(parents=True)
        group_mbid = "b51c672b-85e0-48fe-8648-470a2422229f"
        (idols / "groups.json").write_text(json.dumps({"groups": {"Q100877982": {
            "id": "Q100877982", "name": "Aespa", "ko": "에스파", "debut": "2020-11", "disbanded": "", "aliases": [],
            "agencies": [{"name": "SM Entertainment"}], "country": ["South Korea"], "members": [], "links": {"musicbrainz": f"https://musicbrainz.org/artist/{group_mbid}"}}}}))
        (idols / "people" / "00.json").write_text(json.dumps({"people": {}}))
        (idols / "index.json").write_text(json.dumps({"people": [], "groups": []}))
        yoo = "9f6a7d7c-0000-4000-8000-000000000001"
        lab = self.tmp / "music-lab.json"
        lab.write_text(json.dumps({"people": [{"id": "yoo-young-jin", "name": "Yoo Young-jin", "mbid": yoo, "aliases": ["유영진"]},
                                              {"id": "kenzie", "name": "Kenzie", "mbid": "9f6a7d7c-0000-4000-8000-000000000002"}]}))
        cache = self.tmp / "cache"
        release = json.loads((FIXTURES / "mb-release-savage.json").read_text())
        # Point the fixture's 유영진 credits at the Music Lab person's MBID.
        text = json.dumps(release)
        for rel in release["media"][0]["tracks"][0]["recording"]["relations"]:
            if (rel.get("artist") or {}).get("name") == "유영진":
                text = text.replace(rel["artist"]["id"], yoo)
        release = json.loads(text)
        parsed = M.parse_release_lookup(release)
        parsed["fetchedAt"] = M.now_iso()
        (cache / "releases").mkdir(parents=True)
        (cache / "releases" / f"{release['id']}.json").write_text(json.dumps(parsed))
        (cache / "artists").mkdir(parents=True)
        (cache / "artists" / f"{group_mbid}.json").write_text(json.dumps({"mbid": group_mbid, "fetchedAt": M.now_iso(),
            "groups": [{"id": release["release-group"]["id"], "title": "Savage", "type": "EP", "secondary": [], "date": "2021-10-05", "genres": ["k-pop"],
                        "artists": [[group_mbid, "aespa", ""]]}],
            "releases": [{"id": release["id"], "group": release["release-group"]["id"], "title": "Savage", "version": "P.O.S ver.", "date": "2021-10-05",
                          "country": "KR", "status": "Official", "packaging": "", "formats": ["CD"], "tracks": 6, "labels": ["SM"], "barcode": ""}]}))
        M.OUT, M.CACHE, M.IDOLS, M.MUSIC_LAB, M.MUSIC_LAB_PEOPLE = self.tmp / "out" / "music", cache, idols, lab, self.tmp / "none.json"
        self.yoo = yoo

    def tearDown(self):
        M.OUT, M.CACHE, M.IDOLS, M.MUSIC_LAB, M.MUSIC_LAB_PEOPLE = self.saved
        shutil.rmtree(self.tmp)

    def test_build(self):
        with open(os.devnull, "w") as quiet:
            result = M.build(offline=True, log_stream=quiet)
        self.assertEqual(result["releases"], 1)
        index = json.loads((M.OUT / "index.json").read_text())
        ids = [e["id"] for e in index["entities"]]
        self.assertEqual(len(ids), len(set(ids)), "every entity appears once")
        # The Music Lab producer keeps their Music Lab id; no second profile under their MBID.
        self.assertIn("yoo-young-jin", ids)
        self.assertNotIn(self.yoo, ids)
        yoo = next(e for e in index["entities"] if e["id"] == "yoo-young-jin")
        self.assertEqual(yoo["lab"], "yoo-young-jin")
        self.assertGreater(yoo["roles"].get("arrangement", 0), 0)
        self.assertGreater(yoo["roles"].get("lyrics", 0), 0)
        self.assertNotIn("production", yoo["roles"], "the fixture has no producer credit for him")
        # Music Lab people without K-pop credits stay findable.
        self.assertIn("kenzie", ids)
        # The release detail keeps credits per song with their source (recording or work).
        shard = json.loads((M.OUT / "releases" / f"{M.shard_of(index and json.loads((M.OUT / 'releases.json').read_text())['releases'][0][0])}.json").read_text())
        detail = next(iter(shard.values()))
        rows = next(iter(detail["cr"].values()))
        self.assertTrue(any(r[0] == "yoo-young-jin" and r[3] == "w" for r in rows))
        self.assertEqual(detail["a"][0][0], "Q100877982")
        self.assertEqual(detail["v"][0][1], "P.O.S ver.")
        meta = json.loads((M.OUT / "meta.json").read_text())
        self.assertEqual(meta["coverage"]["releaseGroupsWithCredits"], 1)
        contributor = json.loads((M.OUT / "contributors" / f"{M.shard_of('yoo-young-jin')}.json").read_text())["yoo-young-jin"]
        # A smaller cache than the published data keeps the published files.
        meta["coverage"].update({"artistsFetched": 999, "releaseGroupsWithCredits": 999})
        (M.OUT / "meta.json").write_text(json.dumps(meta))
        with open(os.devnull, "w") as quiet:
            again = M.build(offline=True, log_stream=quiet)
        self.assertTrue(again.get("kept"))
        self.assertEqual(json.loads((M.OUT / "meta.json").read_text())["coverage"]["artistsFetched"], 999)
        self.assertTrue(contributor["credits"])
        self.assertEqual(contributor["artists"][0][0], "Q100877982")


if __name__ == "__main__":
    unittest.main()
