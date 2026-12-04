#!/usr/bin/env python3
"""NBA prop-research data from ESPN box scores (data/nba-props/), built daily in the publish workflow.

Every completed regular-season game's box score is fetched once and cached (data/nba-props/cache/), so a daily run
only reads the new games. From them:

- defense.json   what each team allows per game (points, rebounds, assists, threes made and attempted, steals,
                 blocks, turnovers), pace and defensive rating, season and last 10 games, with league ranks
                 (1 = allows the fewest), and the same per position group (G, F, C by the box score's listed
                 position). Everything is measured from box scores; nothing is estimated.
- teams/<id>.json each game's starters and the players listed out or did-not-play (with ESPN's reason), for
                 starter/bench and teammate-absence splits.
- slate.json     today's games and, for each rotation player on those teams, their current-season game lines
                 (minutes, starter, points, rebounds, assists, threes made/attempted, field-goal attempts, steals,
                 blocks, turnovers) so the site can work out averages and hit rates for any line.

Usage: python3 scripts/build_nba_props.py [--max-new 400]
"""

from datetime import date, datetime, timedelta, timezone
import argparse
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "nba-props"
CACHE = OUT / "cache"
SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
USER_AGENT = "SevenChannels/1.0 (personal static site; NBA prop research)"
EASTERN = ZoneInfo("America/New_York")
# Per-player game line, in this order (compact rows keep the files small).
LINE = ["min", "pts", "reb", "ast", "fg3m", "fg3a", "fga", "stl", "blk", "tov"]
ALLOWED = ["pts", "reb", "ast", "fg3m", "fg3a", "stl", "blk", "tov"]
# Stats allowed to each position group (G, F, C), indexed into a box-score player row [id, name, group, starter, *LINE].
GROUP_STATS = {"pts": 5, "reb": 6, "ast": 7, "fg3m": 8, "stl": 11, "blk": 12}


def fetch_json(url, fetcher=None, tries=3):
    if fetcher:
        return fetcher(url)
    for attempt in range(tries):
        try:
            with urlopen(Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}), timeout=40) as response:
                return json.load(response)
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(3 * (attempt + 1))


def number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def made_attempted(value):
    parts = str(value or "").split("-")
    if len(parts) != 2:
        return None, None
    return number(parts[0]), number(parts[1])


def minutes(value):
    text = str(value or "").strip()
    if ":" in text:
        whole, seconds = text.split(":", 1)
        return round((number(whole) or 0) + (number(seconds) or 0) / 60, 1)
    return number(text)


def position_group(abbreviation):
    """G, F or C from ESPN's listed position (PG/SG/G -> G, SF/PF/F -> F, C -> C; G-F -> G, F-C -> F)."""
    text = str(abbreviation or "").upper()
    if not text:
        return ""
    first = text.split("-")[0]
    if first in ("PG", "SG", "G"):
        return "G"
    if first in ("SF", "PF", "F"):
        return "F"
    if first == "C":
        return "C"
    return ""


def player_line(labels, stats):
    """{min, pts, reb, ast, fg3m, fg3a, fga, stl, blk, tov} from a box-score row (labels like MIN, FG, 3PT, REB, PTS)."""
    cells = dict(zip(labels, stats))
    fgm, fga = made_attempted(cells.get("FG"))
    fg3m, fg3a = made_attempted(cells.get("3PT"))
    line = {"min": minutes(cells.get("MIN")), "pts": number(cells.get("PTS")), "reb": number(cells.get("REB")), "ast": number(cells.get("AST")),
            "fg3m": fg3m, "fg3a": fg3a, "fga": fga, "stl": number(cells.get("STL")), "blk": number(cells.get("BLK")), "tov": number(cells.get("TO"))}
    return line if all(value is not None for value in line.values()) else None


def parse_game(summary, event_id):
    """A compact game from an ESPN summary, or None when the box score is incomplete."""
    competition = ((summary.get("header") or {}).get("competitions") or [{}])[0]
    competitors = competition.get("competitors") or []
    if len(competitors) != 2 or not (competition.get("status") or {}).get("type", {}).get("completed"):
        return None
    score = {str(item["team"]["id"]): number(item.get("score")) for item in competitors if item.get("team")}
    home = {str(item["team"]["id"]): item.get("homeAway") == "home" for item in competitors if item.get("team")}
    abbr = {str(item["team"]["id"]): item["team"].get("abbreviation", "") for item in competitors if item.get("team")}
    teams = {}
    for team_box in (summary.get("boxscore") or {}).get("teams") or []:
        team_id = str((team_box.get("team") or {}).get("id", ""))
        stats = {stat.get("name"): stat.get("displayValue") for stat in team_box.get("statistics") or []}
        fgm, fga = made_attempted(stats.get("fieldGoalsMade-fieldGoalsAttempted"))
        fg3m, fg3a = made_attempted(stats.get("threePointFieldGoalsMade-threePointFieldGoalsAttempted"))
        ftm, fta = made_attempted(stats.get("freeThrowsMade-freeThrowsAttempted"))
        totals = {"pts": score.get(team_id), "reb": number(stats.get("totalRebounds")), "oreb": number(stats.get("offensiveRebounds")),
                  "ast": number(stats.get("assists")), "fg3m": fg3m, "fg3a": fg3a, "fga": fga, "fta": fta,
                  "stl": number(stats.get("steals")), "blk": number(stats.get("blocks")),
                  "tov": number(stats.get("totalTurnovers")) if stats.get("totalTurnovers") is not None else number(stats.get("turnovers"))}
        if team_id and all(value is not None for value in totals.values()):
            teams[team_id] = {"home": home.get(team_id, False), "abbr": abbr.get(team_id, ""), **totals, "players": [], "out": []}
    for player_box in (summary.get("boxscore") or {}).get("players") or []:
        team_id = str((player_box.get("team") or {}).get("id", ""))
        group = (player_box.get("statistics") or [{}])[0]
        labels = group.get("labels") or []
        if team_id not in teams:
            continue
        for athlete in group.get("athletes") or []:
            info = athlete.get("athlete") or {}
            athlete_id = str(info.get("id", ""))
            if not athlete_id:
                continue
            name = info.get("displayName", "")
            if athlete.get("didNotPlay") or not athlete.get("stats"):
                teams[team_id]["out"].append([athlete_id, name, str(athlete.get("reason") or "Did not play")[:60]])
                continue
            line = player_line(labels, athlete.get("stats"))
            if not line:
                continue
            teams[team_id]["players"].append([athlete_id, name, position_group((info.get("position") or {}).get("abbreviation")),
                                              1 if athlete.get("starter") else 0, *[line[key] for key in LINE]])
    if len(teams) != 2 or not all(team["players"] for team in teams.values()):
        return None
    ids = list(teams)
    for own, other in ((ids[0], ids[1]), (ids[1], ids[0])):
        teams[own]["opp"] = other
    when = competition.get("date") or (summary.get("header") or {}).get("competitions", [{}])[0].get("date", "")
    return {"id": str(event_id), "date": when, "teams": teams}


def possessions(team):
    return team["fga"] - team["oreb"] + team["tov"] + 0.44 * team["fta"]


def game_minutes(team):
    total = sum(row[4] for row in team["players"])
    return max(48.0, total / 5) if total else 48.0


def season_dates(fetcher=None):
    """(first day of the regular season or season start, the league's season year) from today's scoreboard."""
    data = fetch_json(f"{SITE}/scoreboard", fetcher)
    league = (data.get("leagues") or [{}])[0]
    season = league.get("season") or {}
    start = (season.get("startDate") or "")[:10]
    return start, season.get("year")


def collect_games(start, today, cache, fetcher=None, max_new=400, log=print):
    """Fill the cache with every completed regular-season game from start to yesterday."""
    dates = cache.setdefault("dates", {})
    games = cache.setdefault("games", {})
    new = 0
    day = date.fromisoformat(start)
    while day < today:
        key = day.strftime("%Y%m%d")
        if not dates.get(key, {}).get("final"):
            try:
                board = fetch_json(f"{SITE}/scoreboard?dates={key}", fetcher)
            except Exception as error:
                log(f"  scoreboard {key}: {error}")
                day += timedelta(days=1)
                continue
            events = [event for event in board.get("events") or [] if (event.get("season") or {}).get("type") == 2]
            done = [event for event in events if ((event.get("status") or {}).get("type") or {}).get("completed")]
            dates[key] = {"ids": [str(event["id"]) for event in done], "final": len(done) == len(events)}
            if not fetcher:
                time.sleep(0.15)
        for event_id in dates[key]["ids"]:
            if event_id in games or new >= max_new:
                continue
            try:
                game = parse_game(fetch_json(f"{SITE}/summary?event={event_id}", fetcher), event_id)
            except Exception as error:
                log(f"  summary {event_id}: {error}")
                game = None
            if game:
                games[event_id] = game
                new += 1
            if not fetcher:
                time.sleep(0.2)
        day += timedelta(days=1)
    return new


def rank(values, team_id):
    """1 = fewest allowed among the teams with a value."""
    ordered = sorted(values, key=lambda pair: pair[1])
    return next((index + 1 for index, (key, _) in enumerate(ordered) if key == team_id), None)


WINDOWS = ("season", "last10", "home", "away")


def build_defense(games, generated):
    per_team = {}
    for game in sorted(games.values(), key=lambda item: item["date"]):
        for team_id, team in game["teams"].items():
            opponent = game["teams"][team["opp"]]
            poss = (possessions(team) + possessions(opponent)) / 2
            row = {"date": game["date"], "opp": opponent["abbr"], "home": bool(team["home"]), **{key: opponent[key] for key in ALLOWED}, "poss": poss,
                   "minutes": game_minutes(team)}
            for group in ("G", "F", "C"):
                rows = [player for player in opponent["players"] if player[2] == group]
                for stat, index in GROUP_STATS.items():
                    row[f"{group}_{stat}"] = sum(player[index] for player in rows)
            per_team.setdefault(team_id, {"abbr": team["abbr"], "rows": []})["rows"].append(row)

    def summarize(rows):
        count = len(rows)
        if not count:
            return {"games": 0}
        out = {key: round(sum(row[key] for row in rows) / count, 1) for key in ALLOWED}
        poss = sum(row["poss"] for row in rows)
        out["pace"] = round(sum(row["poss"] * 48 / row["minutes"] for row in rows) / count, 1)
        out["drtg"] = round(100 * sum(row["pts"] for row in rows) / poss, 1) if poss else None
        for group in ("G", "F", "C"):
            for stat in GROUP_STATS:
                out[f"{group}_{stat}"] = round(sum(row[f"{group}_{stat}"] for row in rows) / count, 1)
        out["games"] = count
        return out

    teams = {}
    for team_id, data in per_team.items():
        rows = data["rows"]
        teams[team_id] = {"abbr": data["abbr"], "season": summarize(rows), "last10": summarize(rows[-10:]),
                          "home": summarize([row for row in rows if row["home"]]), "away": summarize([row for row in rows if not row["home"]])}
    keys = ALLOWED + ["pace", "drtg"] + [f"{group}_{stat}" for group in ("G", "F", "C") for stat in GROUP_STATS]
    for window in WINDOWS:
        for key in keys:
            values = [(team_id, team[window][key]) for team_id, team in teams.items() if team[window].get(key) is not None]
            for team_id, team in teams.items():
                team[window].setdefault("ranks", {})[key] = rank(values, team_id)
    league = {key: round(sum(team["season"][key] for team in teams.values() if team["season"].get(key) is not None) / max(1, len(teams)), 1) for key in keys}
    for team in teams.values():  # windows with no games (e.g. no home games yet) carry no ranks
        for window in WINDOWS:
            if not team[window].get("games"):
                team[window].pop("ranks", None)
    return {"generatedAt": generated, "source": "ESPN box scores", "teams": teams, "league": league,
            "note": "Per game allowed to opponents; ranks 1–30 where 1 allows the fewest (or plays slowest, for pace). Position groups use ESPN's listed position. "
                    "Windows: season, last10, home (the team's home games) and away."}


def build_team_logs(games):
    out = {}
    for game in sorted(games.values(), key=lambda item: item["date"]):
        for team_id, team in game["teams"].items():
            out.setdefault(team_id, {"abbr": team["abbr"], "games": []})["games"].append({
                "id": game["id"], "date": game["date"], "opp": game["teams"][team["opp"]]["abbr"], "home": team["home"],
                "starters": [player[0] for player in team["players"] if player[3]],
                "played": [player[0] for player in team["players"]],
                "out": team["out"],
            })
    return out


def build_slate(games, board, generated, min_minutes=12.0):
    """Today's games and each rotation player's current-season lines (latest team only, so traded players show once)."""
    events = [event for event in board.get("events") or [] if (event.get("season") or {}).get("type") in (2, 3)]
    slate_games, team_ids = [], set()
    for event in events:
        competition = (event.get("competitions") or [{}])[0]
        sides = {item.get("homeAway"): item for item in competition.get("competitors") or []}
        if "home" not in sides or "away" not in sides:
            continue
        home, away = sides["home"]["team"], sides["away"]["team"]
        slate_games.append({"id": str(event["id"]), "date": event.get("date", ""), "status": ((event.get("status") or {}).get("type") or {}).get("shortDetail", ""),
                            "home": {"id": str(home["id"]), "abbr": home.get("abbreviation", ""), "name": home.get("displayName", "")},
                            "away": {"id": str(away["id"]), "abbr": away.get("abbreviation", ""), "name": away.get("displayName", "")}})
        team_ids |= {str(home["id"]), str(away["id"])}
    players = {}
    for game in sorted(games.values(), key=lambda item: item["date"]):
        for team_id, team in game["teams"].items():
            opponent = game["teams"][team["opp"]]
            for row in team["players"]:
                entry = players.setdefault(row[0], {"id": row[0], "name": row[1], "pos": row[2], "lines": []})
                entry["team"] = team_id
                entry["lines"].append([game["date"][:10], opponent["abbr"], 1 if team["home"] else 0, row[3], *row[4:]])
    out = []
    for entry in players.values():
        recent = entry["lines"][-10:]
        if entry["team"] not in team_ids or not recent or sum(line[4] for line in recent) / len(recent) < min_minutes:
            continue
        out.append(entry)
    out.sort(key=lambda entry: entry["name"])
    return {"generatedAt": generated, "games": slate_games, "columns": ["date", "opp", "home", "starter", *LINE], "players": out}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-new", type=int, default=400, help="box scores to fetch in one run (the cache keeps the rest)")
    args = parser.parse_args()
    (OUT / "teams").mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE / "games.json"
    try:
        cache = json.loads(cache_file.read_text())
    except (OSError, ValueError):
        cache = {}
    now = datetime.now(timezone.utc)
    today = now.astimezone(EASTERN).date()
    try:
        start, year = season_dates()
        if cache.get("season") != year:
            cache = {"season": year}
        new = collect_games(start, today, cache, max_new=args.max_new)
    except Exception as error:
        print(f"NBA prop data: ESPN unavailable ({error}); keeping the previous files", file=sys.stderr)
        return
    cache_file.write_text(json.dumps(cache, separators=(",", ":")))
    games = cache.get("games", {})
    if not games:
        print("NBA prop data: no completed games yet")
        return
    generated = now.isoformat(timespec="seconds")
    (OUT / "defense.json").write_text(json.dumps(build_defense(games, generated), separators=(",", ":")))
    for team_id, data in build_team_logs(games).items():
        (OUT / "teams" / f"{team_id}.json").write_text(json.dumps({"generatedAt": generated, **data}, separators=(",", ":")))
    try:
        board = fetch_json(f"{SITE}/scoreboard?dates={today.strftime('%Y%m%d')}")
    except Exception as error:
        print(f"  today's scoreboard: {error}", file=sys.stderr)
        board = {}
    slate = build_slate(games, board, generated)
    slate["date"] = today.isoformat()
    (OUT / "slate.json").write_text(json.dumps(slate, separators=(",", ":")))
    print(f"NBA prop data: {len(games)} games ({new} new), {len(slate['games'])} on today's slate, {len(slate['players'])} rotation players")


if __name__ == "__main__":
    main()
