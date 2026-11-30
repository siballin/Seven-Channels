#!/usr/bin/env python3
"""Fetch NBA player-prop odds from The Odds API for the prop research views (data/odds/nba-player-props.json).

Runs in GitHub Actions only. The API key comes from the ODDS_API_KEY repository secret (an environment variable in
the workflow); it is never written to any file, log line or the published site. Without a key this exits quietly and
the site shows manual odds entry only.

Credit budget (the free plan has 500 credits a month): each event-odds call costs markets x regions, and up to 10
bookmakers count as one region. Defaults: 2 markets x up to 8 games = at most 16 credits per run, once a day (~480 a
month). The event list itself is free. The run stops early when the remaining quota drops below ODDS_MIN_REMAINING.

Settings (optional repository variables):
  ODDS_MARKETS        comma-separated Odds API market keys   (default player_points,player_points_rebounds_assists)
  ODDS_BOOKMAKERS     comma-separated bookmaker keys, max 10 (default: major US books; Fanatics needs a paid plan)
  ODDS_MAX_EVENTS     games per run                          (default 8)
  ODDS_MIN_REMAINING  stop when fewer credits remain         (default 40)

Line movement: the last quote per game/player/market/book/side is kept in data/odds/cache/last.json (restored from the
Actions cache), so each published quote carries the previous line and price when either changed.
"""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.the-odds-api.com/v4/sports/basketball_nba"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "odds"
CACHE = OUT / "cache" / "last.json"
DEFAULT_MARKETS = "player_points,player_points_rebounds_assists"
DEFAULT_BOOKS = "draftkings,fanduel,betmgm,williamhill_us,espnbet,betrivers,ballybet,betonlineag,bovada,mybookieag"
MARKET_IDS = {
    "player_points": "points", "player_rebounds": "rebounds", "player_assists": "assists", "player_threes": "three-pointers",
    "player_points_rebounds": "points-rebounds", "player_points_assists": "points-assists", "player_rebounds_assists": "rebounds-assists",
    "player_points_rebounds_assists": "pra", "player_steals": "steals", "player_blocks": "blocks", "player_blocks_steals": "steals-blocks",
    "player_turnovers": "turnovers",
}


class QuotaError(Exception):
    pass


def request(path, params, key, opener=urllib.request.urlopen):
    """GET an Odds API path. Returns (json, usage headers). The key is added here and never logged."""
    query = urllib.parse.urlencode({**params, "apiKey": key})
    req = urllib.request.Request(f"{API}{path}?{query}", headers={"User-Agent": "seven-channels-odds/1.0"})
    try:
        with opener(req, timeout=30) as response:
            usage = {name: response.headers.get(f"x-requests-{name}") for name in ("remaining", "used", "last")}
            return json.loads(response.read().decode("utf-8")), usage
    except urllib.error.HTTPError as error:
        if error.code in (401, 429):
            raise QuotaError(f"The Odds API refused the request ({error.code}): check the key and remaining quota.") from None
        raise RuntimeError(f"The Odds API request for {path} failed ({error.code}).") from None


def setting(name, default):
    value = os.environ.get(name, "").strip()
    return value or default


def pick_events(events, now, max_events):
    """Games starting from now to 30 hours ahead (today's slate), soonest first."""
    upcoming = []
    for event in events:
        try:
            start = datetime.fromisoformat(event["commence_time"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        if now - timedelta(minutes=10) <= start <= now + timedelta(hours=30):
            upcoming.append((start, event))
    return [event for _, event in sorted(upcoming, key=lambda item: item[0])][:max_events]


def flatten(event, data):
    """One event-odds response -> flat quote rows labelled with the bookmaker exactly as the API names it."""
    rows = []
    for book in data.get("bookmakers", []):
        for market in book.get("markets", []):
            market_id = MARKET_IDS.get(market.get("key"))
            if not market_id:
                continue
            for outcome in market.get("outcomes", []):
                side = str(outcome.get("name", "")).lower()
                player = outcome.get("description")
                if side not in ("over", "under") or not player or outcome.get("point") is None or outcome.get("price") is None:
                    continue
                rows.append({
                    "eventId": event["id"], "home": event.get("home_team", ""), "away": event.get("away_team", ""),
                    "commence": event.get("commence_time", ""), "player": player, "market": market_id, "book": book.get("key", ""),
                    "bookTitle": book.get("title", book.get("key", "")), "side": side, "line": float(outcome["point"]),
                    "price": int(outcome["price"]), "lastUpdate": market.get("last_update") or book.get("last_update", ""),
                })
    return rows


def attach_movement(rows, last, now_iso):
    """Add `previous` {line, price, seen} when a quote changed since the last run; return the updated memory."""
    memory = dict(last)
    for row in rows:
        key = "|".join([row["eventId"], row["player"], row["market"], row["book"], row["side"]])
        before = last.get(key)
        if before and (before["line"] != row["line"] or before["price"] != row["price"]):
            row["previous"] = {"line": before["line"], "price": before["price"], "updatedAt": before["seen"]}
        elif before and before.get("previous"):
            row["previous"] = before["previous"]
        memory[key] = {"line": row["line"], "price": row["price"], "seen": now_iso, "previous": row.get("previous")}
    # Forget games that started more than two days ago.
    cutoff = (datetime.fromisoformat(now_iso) - timedelta(days=2)).isoformat()
    return {key: value for key, value in memory.items() if value.get("seen", "") >= cutoff}


def run(key, now=None, opener=urllib.request.urlopen, log=print):
    now = now or datetime.now(timezone.utc)
    markets = [item.strip() for item in setting("ODDS_MARKETS", DEFAULT_MARKETS).split(",") if item.strip() in MARKET_IDS]
    books = [item.strip() for item in setting("ODDS_BOOKMAKERS", DEFAULT_BOOKS).split(",") if item.strip()][:10]
    max_events = max(0, min(30, int(setting("ODDS_MAX_EVENTS", "8"))))
    min_remaining = int(setting("ODDS_MIN_REMAINING", "40"))
    events, usage = request("/events", {"dateFormat": "iso"}, key, opener)  # free: doesn't use quota
    chosen = pick_events(events, now, max_events)
    log(f"{len(events)} NBA events listed; fetching props for {len(chosen)} ({len(markets)} markets, {len(books)} books)")
    rows = []
    remaining = None
    for event in chosen:
        if remaining is not None and remaining - len(markets) < min_remaining:
            log(f"Stopping: {remaining} credits left (minimum {min_remaining}).")
            break
        data, usage = request(f"/events/{event['id']}/odds", {"bookmakers": ",".join(books), "markets": ",".join(markets),
                                                                "oddsFormat": "american", "dateFormat": "iso"}, key, opener)
        rows.extend(flatten(event, data))
        try:
            remaining = int(float(usage.get("remaining") or "nan"))
        except ValueError:
            remaining = None
    return rows, usage, chosen, markets


def main():
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key:
        print("ODDS_API_KEY isn't set; skipping live odds (manual odds entry still works on the site).")
        return 0
    now = datetime.now(timezone.utc)
    try:
        last = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    except (OSError, ValueError):
        last = {}
    try:
        rows, usage, events, markets = run(key, now)
    except QuotaError as error:
        print(error)
        return 0
    memory = attach_movement(rows, last, now.isoformat())
    output = {
        "generatedAt": now.isoformat(timespec="seconds"),
        "source": "The Odds API (the-odds-api.com)",
        "note": "Bookmaker names are as The Odds API reports them. Fanatics is only included on paid Odds API plans.",
        "markets": [MARKET_IDS[key_name] for key_name in markets],
        "bookmakers": sorted({row["book"] for row in rows}),
        "events": [{"id": event["id"], "home": event.get("home_team"), "away": event.get("away_team"), "commence": event.get("commence_time")} for event in events],
        "usage": {"remaining": usage.get("remaining"), "used": usage.get("used")},
        "props": rows,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    (OUT / "nba-player-props.json").write_text(json.dumps(output, separators=(",", ":")))
    CACHE.write_text(json.dumps(memory, separators=(",", ":")))
    print(f"Wrote {len(rows)} quotes from {len(output['bookmakers'])} books; {usage.get('remaining')} credits remaining.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
