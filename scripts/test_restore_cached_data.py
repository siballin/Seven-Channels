"""Tests for restore_cached_data.py. Run: python3 scripts/test_restore_cached_data.py"""

import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import restore_cached_data as rc  # noqa: E402


def write(folder, files):
    for name, value in files.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value))


def main():
    with tempfile.TemporaryDirectory() as tmp:
        cache, data = Path(tmp) / "cache", Path(tmp) / "data"
        # An older cache must not replace newer committed data or the overrides.
        write(cache, {"index.json": {"generatedAt": "2026-11-01T00:00:00+00:00", "photos": 283}, "overrides.json": {"old": True}, "people/1.json": {"v": "old"}})
        write(data, {"index.json": {"generatedAt": "2026-11-29T00:00:00+00:00", "photos": 1660}, "overrides.json": {"new": True}, "people/1.json": {"v": "new"}})
        assert rc.restore(cache, data, keep=["overrides.json"]).startswith("kept committed data")
        assert json.loads((data / "index.json").read_text())["photos"] == 1660
        assert json.loads((data / "people/1.json").read_text())["v"] == "new"
        # A newer cache is used, except for the kept files.
        write(cache, {"index.json": {"generatedAt": "2026-12-01T00:00:00+00:00", "photos": 1700}, "people/1.json": {"v": "newest"}})
        assert rc.restore(cache, data, keep=["overrides.json"]).startswith("used cache")
        assert json.loads((data / "index.json").read_text())["photos"] == 1700
        assert json.loads((data / "people/1.json").read_text())["v"] == "newest"
        assert json.loads((data / "overrides.json").read_text()) == {"new": True}
        # No cache: nothing happens.
        assert rc.restore(Path(tmp) / "missing", data) == "no usable cache"
    print("restore_cached_data tests passed")


if __name__ == "__main__":
    main()
