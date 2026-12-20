#!/usr/bin/env python3
"""Player directories for the league player databases (data/players/<league>.json): everyone on a current roster in
the NFL, MLB, NHL, Premier League, La Liga and MLS, from ESPN's public team and roster API. Profiles (bio and
season-by-season stats) load live on the site. Weekly; --force rebuilds now. A league that fails keeps its file.

Usage: python3 scripts/build_league_players.py [--force] [--league nfl]
"""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "players"
USER_AGENT = "SevenChannels/1.0 (personal static site; player directory)"
LEAGUES = {"nfl": "football/nfl", "mlb": "baseball/mlb", "nhl": "hockey/nhl", "cbb": "basketball/mens-college-basketball",
           "wcbb": "basketball/womens-college-basketball", "epl": "soccer/eng.1", "laliga": "soccer/esp.1", "mls": "soccer/usa.1"}
# College leagues list every Division I team only when asked for group 50 (and have 300+ teams, hence the larger limit).
GROUPS = {"cbb": "50", "wcbb": "50"}
REFRESH_DAYS = 6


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


def roster_players(roster):
    athletes = roster.get("athletes") or []
    if athletes and isinstance(athletes[0], dict) and isinstance(athletes[0].get("items"), list):
        return [item for group in athletes for item in group.get("items") or []]
    return athletes


def build_league(league, fetcher=None, log=print):
    base = f"https://site.api.espn.com/apis/site/v2/sports/{LEAGUES[league]}"
    data = fetch_json(f"{base}/teams?limit=500" + (f"&groups={GROUPS[league]}" if league in GROUPS else ""), fetcher)
    teams = [item.get("team") or {} for item in ((data.get("sports") or [{}])[0].get("leagues") or [{}])[0].get("teams") or []]
    out = {"teams": {}, "players": []}
    failures = 0
    for team in teams:
        if not team.get("id"):
            continue
        out["teams"][str(team["id"])] = {"name": team.get("displayName", ""), "abbr": team.get("abbreviation", ""),
                                         "logo": ((team.get("logos") or [{}])[0]).get("href", "")}
        try:
            roster = fetch_json(f"{base}/teams/{team['id']}/roster", fetcher)
        except Exception as error:
            failures += 1
            log(f"  {league} {team.get('abbreviation')}: {error}")
            continue
        for athlete in roster_players(roster):
            if not athlete.get("id") or not athlete.get("displayName"):
                continue
            injury = next((item.get("status") for item in athlete.get("injuries") or [] if item.get("status")), "")
            out["players"].append({"id": str(athlete["id"]), "n": athlete["displayName"], "t": str(team["id"]),
                                   "pos": (athlete.get("position") or {}).get("abbreviation", ""), "j": athlete.get("jersey", ""),
                                   "age": athlete.get("age"), "h": (athlete.get("headshot") or {}).get("href", ""), "inj": injury})
        if not fetcher:
            time.sleep(0.25)
    if not teams or failures > len(teams) // 3:
        raise RuntimeError(f"{league}: {failures} of {len(teams)} rosters failed")
    seen = set()
    out["players"] = sorted((row for row in out["players"] if not (row["id"] in seen or seen.add(row["id"]))), key=lambda row: row["n"])
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--league", choices=sorted(LEAGUES))
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    for league in [args.league] if args.league else LEAGUES:
        target = OUT / f"{league}.json"
        try:
            age = (now - datetime.fromisoformat(json.loads(target.read_text())["generatedAt"])).total_seconds() / 86400
        except (OSError, ValueError, KeyError):
            age = None
        if not args.force and age is not None and age < REFRESH_DAYS:
            print(f"{league}: {age:.1f} days old; skipping.")
            continue
        try:
            data = build_league(league)
        except Exception as error:
            print(f"{league} failed, keeping the previous file: {error}", file=sys.stderr)
            continue
        target.write_text(json.dumps({"generatedAt": now.isoformat(timespec="seconds"), "league": league, **data}, ensure_ascii=False, separators=(",", ":")))
        print(f"{league}: {len(data['players'])} players on {len(data['teams'])} teams")


if __name__ == "__main__":
    main()
