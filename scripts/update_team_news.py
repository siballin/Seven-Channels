#!/usr/bin/env python3
"""Team news from many outlets (data/team-news/<league>.json) for the team pages: a Google News search per team
(NBA, NFL, MLB, NHL, Premier League, La Liga, MLS), so stories come from local papers, team sites, national outlets
and blogs alike. Each item keeps its outlet name; links go through news.google.com to the outlet. The site merges
these with ESPN's team stories. Refreshed when older than 3 hours; a league that fails keeps its previous file.

Usage: python3 scripts/update_team_news.py [--force] [--league nba]
"""

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sys
import time
from urllib.parse import quote_plus
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
from update_politics_news import plain, when  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "team-news"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; SevenChannelsSports/1.0)", "Accept": "application/rss+xml, application/xml, text/xml, */*"}
# ESPN path and the words added to each team's search so "Kings" or "Barcelona" finds the team, not the city.
LEAGUES = {"nba": ("basketball/nba", "NBA"), "nfl": ("football/nfl", "NFL"), "mlb": ("baseball/mlb", "MLB"), "nhl": ("hockey/nhl", "NHL"),
           "epl": ("soccer/eng.1", "Premier League"), "laliga": ("soccer/esp.1", "LaLiga"), "mls": ("soccer/usa.1", "MLS")}
MAX_ITEMS = 20
MAX_AGE_DAYS = 14
REFRESH_HOURS = 3


def fetch(url):
    with urlopen(Request(url, headers=HEADERS), timeout=30) as response:
        return response.read()


def google_news(query):
    return f"https://news.google.com/rss/search?q={quote_plus(query)}&hl=en-US&gl=US&ceid=US:en"


def team_items(raw, now):
    """Stories from a Google News RSS feed: title without the " - Outlet" suffix, outlet name, link, time."""
    cutoff = now - timedelta(days=MAX_AGE_DAYS)
    out, seen = [], set()
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return out
    for item in root.iter("item"):
        source = plain(item.findtext("source") or "")
        title = plain(item.findtext("title") or "")
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3]
        else:
            title = re.sub(r"\s+-\s+[^-]+$", "", title)
        link = (item.findtext("link") or "").strip()
        stamp = when(item.findtext("pubDate"))
        key = re.sub(r"\W+", " ", title.lower()).strip()
        if not title or not link.startswith("https://news.google.com/") or key in seen or (stamp and stamp < cutoff):
            continue
        seen.add(key)
        out.append({"title": title[:300], "source": source[:80], "url": link[:600], "published": stamp.isoformat(timespec="seconds") if stamp else ""})
    out.sort(key=lambda entry: entry["published"], reverse=True)
    return out[:MAX_ITEMS]


def teams_of(league, fetcher=None):
    url = f"https://site.api.espn.com/apis/site/v2/sports/{LEAGUES[league][0]}/teams?limit=200"
    data = json.loads(fetcher(url) if fetcher else fetch(url))
    return [item.get("team") or {} for item in ((data.get("sports") or [{}])[0].get("leagues") or [{}])[0].get("teams") or []]


def build_league(league, fetcher=None, now=None, log=print):
    now = now or datetime.now(timezone.utc)
    words = LEAGUES[league][1]
    out, failures = {}, 0
    teams = [team for team in teams_of(league, fetcher) if team.get("id") and team.get("displayName")]
    for team in teams:
        query = f'"{team["displayName"]}" {words}'
        try:
            raw = fetcher(google_news(query)) if fetcher else fetch(google_news(query))
            out[str(team["id"])] = team_items(raw, now)
        except Exception as error:
            failures += 1
            log(f"  {league} {team.get('abbreviation')}: {error}")
        if not fetcher:
            time.sleep(0.8)
    if not teams or failures > len(teams) // 3:
        raise RuntimeError(f"{league}: {failures} of {len(teams)} team searches failed")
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
            age = (now - datetime.fromisoformat(json.loads(target.read_text())["generatedAt"])).total_seconds() / 3600
        except (OSError, ValueError, KeyError):
            age = None
        if not args.force and age is not None and age < REFRESH_HOURS:
            print(f"{league}: {age:.1f} hours old; skipping.")
            continue
        try:
            teams = build_league(league, now=now)
        except Exception as error:
            print(f"{league} team news failed, keeping the previous file: {error}", file=sys.stderr)
            continue
        target.write_text(json.dumps({"generatedAt": now.isoformat(timespec="seconds"), "source": "Google News", "teams": teams},
                                     ensure_ascii=False, separators=(",", ":")))
        print(f"{league}: {sum(len(items) for items in teams.values())} stories for {len(teams)} teams")


if __name__ == "__main__":
    main()
