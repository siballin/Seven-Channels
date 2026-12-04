"""Tests for update_nba_odds.py with a fake Odds API. Run: python3 scripts/test_update_nba_odds.py"""

from datetime import datetime, timezone
import io
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_nba_odds as uo  # noqa: E402

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=timezone.utc)
EVENTS = [{"id": "e1", "commence_time": "2026-12-01T00:00:00Z", "home_team": "Detroit Pistons", "away_team": "Denver Nuggets"},
          {"id": "e2", "commence_time": "2026-12-01T03:00:00Z", "home_team": "Los Angeles Lakers", "away_team": "Boston Celtics"},
          {"id": "old", "commence_time": "2026-11-29T00:00:00Z"}, {"id": "far", "commence_time": "2026-12-05T00:00:00Z"}]
ODDS = {"bookmakers": [{"key": "draftkings", "title": "DraftKings", "markets": [{"key": "player_points", "last_update": "2026-11-30T17:55:00Z", "outcomes": [
    {"name": "Over", "description": "Nikola Jokic", "price": -115, "point": 27.5}, {"name": "Under", "description": "Nikola Jokic", "price": -105, "point": 27.5}]},
    {"key": "player_points_rebounds_assists", "outcomes": [{"name": "Over", "description": "Nikola Jokic", "price": -110, "point": 50.5}]}]}]}


class Response(io.BytesIO):
    def __init__(self, body, remaining):
        super().__init__(json.dumps(body).encode())
        self.headers = {"x-requests-remaining": str(remaining), "x-requests-used": "10", "x-requests-last": "2"}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


calls = []


def opener(req, timeout=30):
    calls.append(req.full_url)
    if "/events?" in req.full_url:
        return Response(EVENTS, 100)
    return Response(ODDS, 100 - 2 * (len(calls) - 1))


def main():
    os.environ.pop("ODDS_MARKETS", None)
    os.environ["ODDS_MIN_REMAINING"] = "40"
    rows, usage, events, markets = uo.run("SECRET", NOW, opener, log=lambda *args: None)
    assert [event["id"] for event in events] == ["e1", "e2"], events  # past and far-off games skipped
    assert len(calls) == 3 and all("apiKey=SECRET" in url for url in calls)
    assert "markets=player_points%2Cplayer_points_rebounds_assists" in calls[1] and "oddsFormat=american" in calls[1]
    assert len(rows) == 6 and rows[0] == {"eventId": "e1", "home": "Detroit Pistons", "away": "Denver Nuggets", "commence": "2026-12-01T00:00:00Z",
                                         "player": "Nikola Jokic", "market": "points", "book": "draftkings", "bookTitle": "DraftKings", "side": "over",
                                         "line": 27.5, "price": -115, "lastUpdate": "2026-11-30T17:55:00Z"}, rows[0]
    assert rows[2]["market"] == "pra"
    # Budget guard: stop before going under the minimum.
    calls.clear()
    os.environ["ODDS_MIN_REMAINING"] = "99"
    rows, *_ = uo.run("SECRET", NOW, opener, log=lambda *args: None)
    assert len(calls) == 2, calls  # events + first game, then stop
    os.environ["ODDS_MIN_REMAINING"] = "40"
    # Movement: a line change and a price change are both recorded as `previous`.
    first = [dict(row) for row in uo.flatten(EVENTS[0], ODDS)]
    memory = uo.attach_movement(first, {}, NOW.isoformat())
    second = [dict(row) for row in uo.flatten(EVENTS[0], ODDS)]
    second[0]["line"] = 28.5
    second[1]["price"] = -120
    uo.attach_movement(second, memory, NOW.isoformat())
    assert second[0]["previous"]["line"] == 27.5 and second[1]["previous"]["price"] == -105 and "previous" not in second[2]
    # Opening line: the first quote seen stays as `open` while the line moves.
    assert second[0]["open"]["line"] == 27.5 and second[1]["open"]["price"] == -105
    # History: per-game files, only changes stored, old games dropped.
    import tempfile
    from datetime import timedelta
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        rows1 = uo.flatten(EVENTS[0], ODDS)
        uo.update_history(rows1, [EVENTS[0]], NOW, folder)
        rows2 = uo.flatten(EVENTS[0], ODDS)
        rows2[0]["line"] = 28.5
        index = uo.update_history(rows2, [EVENTS[0]], NOW + timedelta(days=1), folder)
        data = json.loads((folder / "events" / "e1.json").read_text())
        assert len(data["snapshots"]) == 2 and index["events"]["e1"]["snapshots"] == 2 and index["since"] == NOW.isoformat(timespec="seconds")
        assert data["series"]["Nikola Jokic|points|draftkings|over"] == [[0, 27.5, -115], [1, 28.5, -115]], data["series"]
        assert data["series"]["Nikola Jokic|points|draftkings|under"] == [[0, 27.5, -105]]  # unchanged: nothing added
        uo.update_history(rows2[:1], [EVENTS[0]], NOW + timedelta(days=2), folder)  # under no longer offered
        data = json.loads((folder / "events" / "e1.json").read_text())
        assert data["series"]["Nikola Jokic|points|draftkings|under"] == [[0, 27.5, -105], [2, None, None]], data["series"]
        assert data["series"]["Nikola Jokic|points|draftkings|over"] == [[0, 27.5, -115], [1, 28.5, -115]]
        old = {"id": "e9", "commence_time": "2026-10-01T00:00:00Z", "home_team": "A", "away_team": "B"}
        uo.update_history([{**rows1[0], "eventId": "e9", "commence": old["commence_time"]}], [old], NOW, folder)
        assert "e9" not in json.loads((folder / "index.json").read_text())["events"] and not (folder / "events" / "e9.json").exists()
    assert uo.DEFAULT_BOOKS.split(",")[0] == "fanatics" and len(uo.DEFAULT_BOOKS.split(",")) == 10
    # No key: nothing fetched, nothing written, success.
    os.environ.pop("ODDS_API_KEY", None)
    assert uo.main() == 0
    print("update_nba_odds tests passed")


if __name__ == "__main__":
    main()
