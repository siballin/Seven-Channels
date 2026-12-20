"""Tests for build_league_players.py with canned ESPN responses. Run: python3 scripts/test_build_league_players.py"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_league_players as lp  # noqa: E402


def fetcher(url):
    if url.endswith("/teams?limit=500") or url.endswith("/teams?limit=500&groups=50"):
        return {"sports": [{"leagues": [{"teams": [{"team": {"id": "12", "displayName": "Kansas City Chiefs", "abbreviation": "KC", "logos": [{"href": "https://a.espncdn.com/kc.png"}]}},
                                                   {"team": {"id": "6", "displayName": "Dallas Cowboys", "abbreviation": "DAL"}}]}]}]}
    if url.endswith("/teams/12/roster"):  # grouped by position (NFL, MLB, NHL)
        return {"athletes": [{"position": "offense", "items": [{"id": "1", "displayName": "Zed Quarterback", "position": {"abbreviation": "QB"}, "jersey": "15", "age": 30,
                                                                "headshot": {"href": "https://a.espncdn.com/1.png"}, "injuries": [{"status": "Questionable"}]}]},
                             {"position": "defense", "items": [{"id": "2", "displayName": "Al Linebacker", "position": {"abbreviation": "LB"}}]}]}
    if url.endswith("/teams/6/roster"):  # flat (soccer, college basketball); a traded player appears once
        return {"athletes": [{"id": "1", "displayName": "Zed Quarterback", "position": {"abbreviation": "QB"}}, {"id": "3", "displayName": "Bo Kicker", "position": {"abbreviation": "K"}}]}
    raise AssertionError(url)


def main():
    data = lp.build_league("nfl", fetcher, log=lambda *args: None)
    assert data["teams"]["12"] == {"name": "Kansas City Chiefs", "abbr": "KC", "logo": "https://a.espncdn.com/kc.png"}, data["teams"]
    assert [row["n"] for row in data["players"]] == ["Al Linebacker", "Bo Kicker", "Zed Quarterback"], data["players"]
    zed = next(row for row in data["players"] if row["id"] == "1")
    assert zed == {"id": "1", "n": "Zed Quarterback", "t": "12", "pos": "QB", "j": "15", "age": 30, "h": "https://a.espncdn.com/1.png", "inj": "Questionable"}, zed
    # College leagues ask ESPN for every Division I team (group 50).
    asked = []
    lp.build_league("wcbb", lambda url: (asked.append(url), fetcher(url))[1], log=lambda *args: None)
    assert asked[0] == "https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/teams?limit=500&groups=50", asked[0]
    print("build_league_players tests passed")


if __name__ == "__main__":
    main()
