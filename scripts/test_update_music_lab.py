import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import update_music_lab as lab

RECORDING = {
    "id": "rec-1", "title": "BO$$", "length": 171000, "first-release-date": "2014-07-07",
    "artist-credit": [{"name": "Fifth Harmony", "joinphrase": "", "artist": {"id": "fh", "name": "Fifth Harmony"}}],
    "releases": [
        {"id": "comp", "title": "Hits 2014", "status": "Official", "date": "2014-05-01",
         "release-group": {"id": "rg-comp", "primary-type": "Album", "secondary-types": ["Compilation"], "title": "Hits 2014"}},
        {"id": "single", "title": "BO$$", "status": "Official", "date": "2014-07-07",
         "release-group": {"id": "rg-single", "primary-type": "Single", "secondary-types": [], "title": "BO$$"}},
        {"id": "album", "title": "Reflection", "status": "Official", "date": "2015-01-30",
         "release-group": {"id": "rg-album", "primary-type": "Album", "secondary-types": [], "title": "Reflection"}},
    ],
    "relations": [
        {"target-type": "artist", "type": "producer", "attributes": [], "artist": {"id": "tp", "name": "Tayla Parx"}},
        {"target-type": "artist", "type": "mix", "attributes": ["assistant"], "artist": {"id": "mc", "name": "Maddox Chhim"}},
        {"target-type": "url", "type": "free streaming", "url": {"resource": "https://open.spotify.com/track/abc"}},
        {"target-type": "url", "type": "free streaming", "url": {"resource": "https://www.youtube.com/watch?v=xyz"}},
        {"target-type": "work", "type": "performance", "work": {"id": "w1", "title": "BO$$", "relations": [
            {"target-type": "artist", "type": "writer", "attributes": [], "artist": {"id": "tp", "name": "Tayla Parx"}},
            {"target-type": "artist", "type": "composer", "attributes": [], "artist": {"id": "rr", "name": "Ricky Reed"}},
        ]}},
    ],
}


class MusicLabTests(unittest.TestCase):
    def test_recording_keeps_writing_and_production_apart(self):
        parsed = lab.parse_recording(RECORDING, "2026-11-14T00:00:00+00:00")
        self.assertEqual([(c["type"], c["name"]) for c in parsed["credits"]], [("producer", "Tayla Parx"), ("mix", "Maddox Chhim")])
        self.assertEqual(parsed["credits"][1]["attributes"], ["assistant"])
        # Work-level credits are writers/composers only, tagged with their work.
        self.assertEqual([(w["type"], w["name"], w["work"]) for w in parsed["writers"]],
                         [("writer", "Tayla Parx", "w1"), ("composer", "Ricky Reed", "w1")])
        self.assertEqual(parsed["works"], ["w1"])
        self.assertEqual(parsed["links"], {"spotify": "https://open.spotify.com/track/abc", "youtube": "https://www.youtube.com/watch?v=xyz"})
        self.assertEqual(parsed["artists"], [{"id": "fh", "name": "Fifth Harmony", "join": ""}])

    def test_release_prefers_official_album_over_single_and_compilation(self):
        release = lab.pick_release(RECORDING["releases"])
        self.assertEqual((release["id"], release["group"]["id"], release["group"]["type"]), ("album", "rg-album", "Album"))
        self.assertIsNone(lab.pick_release([]))

    def test_canonical_recording_skips_versions(self):
        recordings = [
            {"id": "remix", "title": "BO$$ (Remix)", "first-release-date": "2014-01-01"},
            {"id": "inst", "title": "BO$$ instrumental", "first-release-date": "2014-02-01"},
            {"id": "mv", "title": "BO$$", "video": True, "first-release-date": "2014-03-01"},
            {"id": "live", "title": "BO$$", "disambiguation": "live", "first-release-date": "2014-04-01"},
            {"id": "late", "title": "BO$$", "first-release-date": "2015-01-01"},
            {"id": "orig", "title": "BO$$", "first-release-date": "2014-07-07"},
        ]
        self.assertEqual(lab.pick_canonical(recordings)["id"], "orig")
        # With only versions available, the earliest one still stands for the song.
        self.assertEqual(lab.pick_canonical(recordings[:2])["id"], "remix")
        self.assertIsNone(lab.pick_canonical([]))

    def test_person_links_and_credits(self):
        relations = [
            {"target-type": "url", "type": "wikidata", "url": {"resource": "https://www.wikidata.org/wiki/Q435807"}},
            {"target-type": "url", "type": "free streaming", "url": {"resource": "https://open.spotify.com/artist/1"}},
            {"target-type": "url", "type": "social network", "url": {"resource": "https://www.instagram.com/x/"}},
            {"target-type": "work", "type": "lyricist", "attributes": [], "work": {"id": "w2", "title": "Song"}},
            {"target-type": "recording", "type": "producer", "attributes": ["co"], "recording": {"id": "r2", "title": "Song"}},
            {"target-type": "release", "type": "producer", "release": {"id": "x"}},
        ]
        self.assertEqual(lab.person_links(relations), {"wikidata": "https://www.wikidata.org/wiki/Q435807",
                                                      "spotify": "https://open.spotify.com/artist/1", "instagram": "https://www.instagram.com/x/"})
        self.assertEqual(lab.person_credits(relations), [
            {"kind": "work", "type": "lyricist", "attributes": [], "id": "w2", "title": "Song"},
            {"kind": "recording", "type": "producer", "attributes": ["co"], "id": "r2", "title": "Song"},
        ])

    def test_build_reuses_fresh_details_and_marks_missing_people(self):
        now = datetime(2026, 11, 14, tzinfo=timezone.utc)
        previous = {"recordings": {"r2": {"id": "r2", "title": "Song", "fetchedAt": "2026-11-10T00:00:00+00:00"}},
                    "works": {"w2": {"id": "w2", "recording": "r2", "fetchedAt": "2026-11-10T00:00:00+00:00"}}}
        artist = {"id": "p1", "name": "Person", "relations": [
            {"target-type": "work", "type": "writer", "attributes": [], "work": {"id": "w2", "title": "Song"}},
            {"target-type": "recording", "type": "producer", "attributes": [], "recording": {"id": "r2", "title": "Song"}}]}
        calls = []
        def fake_get(url, mb=True):
            calls.append(url)
            return artist if "/artist/" in url else {"release-groups": [{"id": "g1", "title": "Debut", "primary-type": "Album"}]}
        client = lab.Client()
        with patch.object(client, "get", side_effect=fake_get):
            people, recordings, works, complete = lab.build(client, [{"name": "Person", "mbid": "p1"}, {"name": "Nobody", "mbid": None, "note": "none"}], previous, now)
        self.assertTrue(complete)
        self.assertEqual(len(calls), 2)  # artist + release groups; the song details were fresh
        # Someone without a MusicBrainz ID still gets a profile ("unlinked" = incomplete coverage), with a stable id.
        self.assertEqual([p["status"] for p in people], ["ok", "unlinked"])
        self.assertEqual([p["id"] for p in people], ["person", "nobody"])
        self.assertEqual(people[0]["releaseGroups"][0]["id"], "g1")
        self.assertEqual(set(recordings), {"r2"})

    def test_display_name_uses_configured_alias(self):
        person = {"name": "藤田織也", "aliases": ["Fujita Kenya", "Kenya Fujita"]}
        lab.apply_display_name(person, "Kenya Fujita")
        self.assertEqual((person["name"], person["mbName"], person["aliases"]), ("Kenya Fujita", "藤田織也", ["藤田織也", "Fujita Kenya"]))
        other = {"name": "Kiddo AI", "aliases": ["Amanda Ibanez"]}
        lab.apply_display_name(other, "Kiddo A.I.")
        self.assertEqual((other["name"], other["aliases"]), ("Kiddo AI", ["Kiddo A.I.", "Amanda Ibanez"]))

    def test_budget_marks_snapshot_incomplete(self):
        client = lab.Client(budget=0)
        people, recordings, works, complete = lab.build(client, [{"name": "Person", "mbid": "p1"}], {}, datetime.now(timezone.utc))
        self.assertFalse(complete)
        self.assertEqual(people[0]["status"], "stale")


    def test_identity_ids_legacy_keys_and_teams(self):
        now = datetime(2026, 11, 14, tzinfo=timezone.utc)
        artist = {"id": "11111111-1111-1111-1111-111111111111", "name": "Duo", "type": "Group", "relations": []}
        # The previous snapshot keyed people by MusicBrainz ID; its photo is reused under the new stable id.
        previous = {"people": [{"key": artist["id"], "mbid": artist["id"], "name": "Duo", "photo": {"url": "https://x/y.jpg"}},
                               {"key": "dem-jointz", "mbid": None, "name": "Dem Jointz", "bio": {"text": "Old bio"}}]}
        client = lab.Client()
        with patch.object(client, "get", side_effect=lambda url, mb=True: artist if "/artist/" in url else {}):
            people, *_ = lab.build(client, [{"name": "Duo", "mbid": artist["id"], "kind": "team"},
                                            {"name": "Dem Jointz", "mbid": None, "discogs": [123], "aliases": ["Dem Jointz Beats"], "website": "https://example.com"}], previous, now)
        duo, dem = people
        self.assertEqual((duo["id"], duo["key"], duo["kind"], duo["kindSource"]), ("duo", "duo", "team", "config"))
        self.assertEqual(duo["legacyKeys"], [artist["id"]])
        self.assertEqual((dem["id"], dem["status"], dem["mbid"]), ("dem-jointz", "unlinked", None))
        self.assertEqual(dem["discogsUrls"], ["https://www.discogs.com/artist/123"])
        self.assertIn("Dem Jointz Beats", dem["aliases"])
        self.assertEqual(dem["links"]["homepage"], "https://example.com")
        self.assertEqual(dem["bio"]["text"], "Old bio")
        self.assertEqual(dem["legacyKeys"], [])

    def test_credited_as_name_is_kept_apart(self):
        relation = {"type": "producer", "attributes": [], "target-credit": "Taylor Parks", "artist": {"id": "tp", "name": "Tayla Parx"}}
        self.assertEqual(lab.person_ref(relation), {"type": "producer", "attributes": [], "id": "tp", "name": "Taylor Parks", "artistName": "Tayla Parx"})

    def test_first_seen_is_kept_across_refreshes(self):
        now = datetime(2026, 11, 14, tzinfo=timezone.utc)
        artist = {"id": "p1", "name": "Person", "relations": [{"target-type": "recording", "type": "producer", "attributes": [], "recording": {"id": "rec-1", "title": "BO$$"}}]}
        previous = {"recordings": {"rec-1": {"id": "rec-1", "fetchedAt": "2026-01-01T00:00:00+00:00", "firstSeen": "2025-06-01T00:00:00+00:00"}}}
        client = lab.Client()
        with patch.object(client, "get", side_effect=lambda url, mb=True: artist if "/artist/" in url else RECORDING if "/recording/" in url else {}):
            _, recordings, _, _ = lab.build(client, [{"name": "Person", "mbid": "p1"}], previous, now)
        self.assertEqual(recordings["rec-1"]["firstSeen"], "2025-06-01T00:00:00+00:00")
        self.assertEqual(recordings["rec-1"]["fetchedAt"], now.isoformat(timespec="seconds"))


class IdentityTests(unittest.TestCase):
    def test_ids_are_stable_unique_and_never_look_like_mbids(self):
        import music_lab_identity as mi
        people = [{"name": "Teddy Park"}, {"name": "Teddy Park"}, {"name": "250"}, {"name": "Andreas Öberg", "id": "kept"}]
        self.assertEqual(mi.add_ids(people), 3)
        self.assertEqual([p["id"] for p in people], ["teddy-park", "teddy-park-2", "p-250", "kept"])
        self.assertEqual(mi.add_ids(people), 0)  # safe to run again
        self.assertEqual(mi.validate(people), [])
        people.append({"name": "Bad", "id": "11111111-1111-1111-1111-111111111111"})
        self.assertTrue(mi.validate(people))

    def test_repository_config_is_valid(self):
        import json
        import music_lab_identity as mi
        people = json.loads(mi.PEOPLE.read_text(encoding="utf-8"))
        self.assertEqual(mi.validate(people), [])
        self.assertTrue(all(p.get("id") for p in people))


class CuratedTests(unittest.TestCase):
    def test_unsourced_entries_are_dropped(self):
        import music_lab_curated as cur
        data = {"producers": {"teddy-park": {
            "credits": [{"title": "Song", "artist": "Artist", "role": "Vocal director", "category": "vocalProduction",
                         "source": {"url": "https://label.example/credits", "type": "label", "quote": "Vocal Directed by Teddy"}},
                        {"title": "No source", "artist": "Artist", "role": "Producer", "category": "production"}],
            "startHere": [{"title": "Song", "artist": "Artist", "why": "Shows the signature drum programming."}, {"title": "No why", "artist": "A"}],
            "interviews": [{"title": "Studio session", "url": "https://video.example/1", "kind": "studio session", "timestamp": "12:30"}, {"title": "http only", "url": "http://x"}],
            "milestones": [{"date": "2016", "text": "Formed a team", "source": {"url": "https://news.example/a"}}]}},
            "disputes": [{"song": "S", "artist": "A", "person": "teddy-park", "claims": [{"role": "Producer", "source": {"url": "https://a"}}]}]}
        cleaned, problems = cur.clean(data)
        entry = cleaned["producers"]["teddy-park"]
        self.assertEqual([c["title"] for c in entry["credits"]], ["Song"])
        self.assertEqual(entry["credits"][0]["source"]["quote"], "Vocal Directed by Teddy")
        self.assertEqual(len(entry["startHere"]), 1)
        self.assertEqual(entry["interviews"][0]["timestamp"], "12:30")
        self.assertEqual(len(entry["interviews"]), 1)
        self.assertEqual(cleaned["disputes"], [])  # a dispute needs two sourced claims
        self.assertGreaterEqual(len(problems), 4)

    def test_repository_curated_file_is_valid(self):
        import json
        import music_lab_curated as cur
        data = json.loads((Path(__file__).resolve().parent / "music_lab_curated.json").read_text(encoding="utf-8"))
        _, problems = cur.clean(data)
        self.assertEqual(problems, [])


if __name__ == "__main__":
    unittest.main()
