"""Tests for build_nba_props.py with canned ESPN responses. Run: python3 scripts/test_build_nba_props.py"""

from datetime import date
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_nba_props as bp  # noqa: E402

LABELS = ["MIN", "FG", "3PT", "FT", "OREB", "DREB", "REB", "AST", "STL", "BLK", "TO", "PF", "+/-", "PTS"]


def player(pid, name, pos, starter, minutes, fg, three, reb, ast, stl, blk, tov, pts):
    return {"athlete": {"id": pid, "displayName": name, "position": {"abbreviation": pos}}, "starter": starter,
            "stats": [str(minutes), fg, three, "0-0", "1", str(reb - 1), str(reb), str(ast), str(stl), str(blk), str(tov), "2", "+3", str(pts)]}


def team_stats(fg, three, ft, reb, oreb, ast, stl, blk, tov):
    names = {"fieldGoalsMade-fieldGoalsAttempted": fg, "threePointFieldGoalsMade-threePointFieldGoalsAttempted": three,
             "freeThrowsMade-freeThrowsAttempted": ft, "totalRebounds": reb, "offensiveRebounds": oreb, "assists": ast,
             "steals": stl, "blocks": blk, "totalTurnovers": tov}
    return [{"name": key, "displayValue": str(value)} for key, value in names.items()]


def summary(event_id, home, away, home_score, away_score, home_players, away_players, day):
    return {
        "header": {"competitions": [{"date": f"{day}T00:00Z", "status": {"type": {"completed": True}},
                                     "competitors": [{"homeAway": "home", "score": str(home_score), "team": {"id": home[0], "abbreviation": home[1]}},
                                                     {"homeAway": "away", "score": str(away_score), "team": {"id": away[0], "abbreviation": away[1]}}]}]},
        "boxscore": {
            "teams": [{"team": {"id": home[0]}, "statistics": team_stats("40-85", "12-34", "18-22", 44, 10, 25, 8, 5, 12)},
                      {"team": {"id": away[0]}, "statistics": team_stats("38-90", "14-40", "10-14", 40, 12, 22, 7, 3, 14)}],
            "players": [{"team": {"id": home[0]}, "statistics": [{"labels": LABELS, "athletes": home_players}]},
                        {"team": {"id": away[0]}, "statistics": [{"labels": LABELS, "athletes": away_players}]}],
        },
    }


DEN = ("7", "DEN")
TOR = ("28", "TOR")
BOS = ("2", "BOS")
JOKIC = lambda pts, reb, ast: player("3112335", "Nikola Jokic", "C", True, "36:30", "11-18", "1-3", reb, ast, 2, 1, 3, pts)
MURRAY = lambda pts: player("3936299", "Jamal Murray", "PG", True, 34, "9-20", "3-8", 4, 6, 1, 0, 2, pts)
SUB = player("4", "Bench Guy", "SF", False, 8, "1-4", "0-2", 2, 1, 0, 0, 1, 3)
OUT = {"athlete": {"id": "5", "displayName": "Hurt Guy"}, "didNotPlay": True, "reason": "INACTIVE - INJURY/ILLNESS", "stats": []}
OPP = lambda pid, pos, pts: player(pid, f"Opp {pid}", pos, True, 30, "8-16", "2-6", 5, 4, 1, 1, 2, pts)

SUMMARIES = {
    "g1": summary("g1", DEN, TOR, 118, 105, [JOKIC(30, 12, 9), MURRAY(22), SUB, OUT], [OPP("t1", "PG", 25), OPP("t2", "C", 20)], "2026-11-27"),
    "g2": summary("g2", BOS, DEN, 110, 112, [OPP("b1", "SG", 30), OPP("b2", "PF", 18)], [JOKIC(24, 15, 11), MURRAY(18), SUB], "2026-11-29"),
}


def fetcher(url):
    if url.endswith("/scoreboard"):
        return {"leagues": [{"season": {"year": 2027, "startDate": "2026-11-27T08:00Z"}}]}
    if "scoreboard?dates=" in url:
        key = url.rsplit("=", 1)[1]
        ids = {"20261127": ["g1"], "20261129": ["g2"]}.get(key, [])
        today = [{"id": "g3", "date": "2026-11-30T00:00Z", "season": {"type": 2}, "status": {"type": {"completed": False, "shortDetail": "7:00 PM"}},
                  "competitions": [{"competitors": [{"homeAway": "home", "team": {"id": "7", "abbreviation": "DEN", "displayName": "Denver Nuggets"}},
                                                    {"homeAway": "away", "team": {"id": "2", "abbreviation": "BOS", "displayName": "Boston Celtics"}}]}]}]
        if key == "20261130":
            return {"events": today}
        return {"events": [{"id": event_id, "season": {"type": 2}, "status": {"type": {"completed": True}}} for event_id in ids]
                + [{"id": "pre", "season": {"type": 1}, "status": {"type": {"completed": True}}}]}
    if "summary?event=" in url:
        return SUMMARIES[url.rsplit("=", 1)[1]]
    raise AssertionError(url)


def main():
    assert bp.position_group("PG") == "G" and bp.position_group("F-C") == "F" and bp.position_group("C") == "C" and bp.position_group("") == ""
    assert bp.minutes("36:30") == 36.5 and bp.minutes("34") == 34.0
    cache = {}
    new = bp.collect_games("2026-11-27", date(2026, 11, 30), cache, fetcher, log=lambda *args: None)
    assert new == 2 and set(cache["games"]) == {"g1", "g2"}, cache  # preseason game skipped
    assert cache["dates"]["20261127"]["final"]
    g1 = cache["games"]["g1"]["teams"]
    jokic = next(row for row in g1["7"]["players"] if row[0] == "3112335")
    assert jokic[:4] == ["3112335", "Nikola Jokic", "C", 1] and jokic[4:] == [36.5, 30, 12, 9, 1, 3, 18, 2, 1, 3], jokic
    assert g1["7"]["out"] == [["5", "Hurt Guy", "INACTIVE - INJURY/ILLNESS"]] and g1["7"]["home"] and g1["7"]["opp"] == "28"
    # A second run reads nothing new.
    assert bp.collect_games("2026-11-27", date(2026, 11, 30), cache, fetcher, log=lambda *args: None) == 0

    defense = bp.build_defense(cache["games"], "now")
    den = defense["teams"]["7"]["season"]
    assert den["games"] == 2 and den["pts"] == round((105 + 110) / 2, 1), den   # allowed to Toronto and Boston
    assert den["G_pts"] == round((25 + 30) / 2, 1) and den["C_pts"] == 10.0 and den["F_pts"] == 9.0, den  # by position group
    poss = ((90 - 12 + 14 + 0.44 * 14) + (85 - 10 + 12 + 0.44 * 22)) / 2
    assert abs(den["drtg"] - round(100 * (105 + 110) / (2 * poss), 1)) < 0.2, den
    assert defense["teams"]["2"]["season"]["ranks"]["pts"] in (1, 2, 3)
    # Position groups cover threes, steals and blocks too; home/away windows split the games (DEN: home g1, away g2).
    assert den["G_fg3m"] == 2.0 and den["G_stl"] == 1.0 and den["C_stl"] == 0.5 and den["C_blk"] == 0.5, den
    assert defense["teams"]["7"]["home"]["games"] == 1 and defense["teams"]["7"]["home"]["pts"] == 105.0
    assert defense["teams"]["7"]["away"]["pts"] == 110.0 and "ranks" in defense["teams"]["7"]["away"]
    assert defense["teams"]["28"]["home"] == {"games": 0}  # Toronto only played away

    logs = bp.build_team_logs(cache["games"])
    assert logs["7"]["games"][0]["starters"] == ["3112335", "3936299"] and logs["7"]["games"][0]["out"][0][0] == "5"

    slate = bp.build_slate(cache["games"], fetcher("…/scoreboard?dates=20261130"), "now")
    assert [game["id"] for game in slate["games"]] == ["g3"]
    names = [entry["name"] for entry in slate["players"]]
    assert "Nikola Jokic" in names and "Bench Guy" not in names and "Opp t1" not in names, names  # rotation players on today's teams only
    jokic_lines = next(entry for entry in slate["players"] if entry["name"] == "Nikola Jokic")["lines"]
    assert jokic_lines[1][:4] == ["2026-11-29", "BOS", 0, 1] and jokic_lines[1][5:8] == [24, 15, 11], jokic_lines
    print("build_nba_props tests passed")


if __name__ == "__main__":
    main()
