import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import site_snapshots as snapshots


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.data = root / "data"
        self.cache = root / ".snapshots"
        self.tar = root / "artifact.tar"
        self.data.mkdir()
        # The archive always uses the relative directory name "data".
        from contextlib import chdir
        self.enterContext(chdir(root))

    def archive(self, names):
        with tarfile.open(self.tar, "w") as archive:
            for name in names:
                entry = tarfile.TarInfo(name)
                body = b'{"generatedAt":"2025"}'
                entry.size = len(body)
                archive.addfile(entry, io.BytesIO(body))

    def test_seed_and_reuse(self):
        self.archive(["./data/nba-props/slate.json", "data/nba-props/cache/private.json",
                      "data/nba-props/fake.js", "data/nba-props/../../out.json",
                      "data/sportslogos/img/logo.png", "index.html"])
        with patch.object(snapshots, "last_publish", return_value=self.tar):
            snapshots.restore("sports")
        self.assertEqual({str(p.relative_to(self.data)) for p in self.data.rglob("*") if p.is_file()},
                         {"nba-props/slate.json", "sportslogos/img/logo.png"})
        self.assertFalse((self.cache / "out.json").exists())
        slate = self.data / "nba-props/slate.json"
        slate.write_text('{"new":true}')
        snapshots.save("sports")
        slate.unlink()
        with patch.object(snapshots, "last_publish", side_effect=AssertionError):
            snapshots.restore("sports")
        self.assertTrue(json.loads(slate.read_text())["new"])

    def test_keep_newer_idols_and_overrides(self):
        self.archive(["data/idols/index.json", "data/idols/overrides.json", "data/movies/home.json"])
        (self.data / "idols").mkdir()
        (self.data / "idols/index.json").write_text('{"generatedAt":"2026"}')
        overrides = self.data / "idols/overrides.json"
        overrides.write_text('{"custom":true}')
        with patch.object(snapshots, "last_publish", return_value=self.tar):
            snapshots.restore("guide")
        self.assertEqual(snapshots.generated_at(self.data / "idols/index.json"), "2026")
        self.assertTrue(json.loads(overrides.read_text())["custom"])
        self.assertTrue((self.data / "movies/home.json").exists())

    def test_bad_refresh_preserves_prior_snapshot(self):
        news = self.data / "channel-news.json"
        news.write_text('{"ok":true}')
        snapshots.save("news")
        for value in ("broken", None):
            if value:
                news.write_text(value)
            else:
                news.unlink()
            with self.assertRaises(ValueError):
                snapshots.save("news")
            snapshots.restore("news")
            self.assertTrue(json.loads(news.read_text())["ok"])


if __name__ == "__main__":
    unittest.main()
