#!/usr/bin/env python3
"""Fetch UFC moneylines from The Odds API on fight weeks only (data/odds/ufc.json).

Runs in GitHub Actions only, with the ODDS_API_KEY repository secret (an environment variable; never written to any
file, log line or the published site). Without a key this exits quietly.

Credit budget: the bout list (/events) is free. Moneylines (h2h, US region) cost 1 credit per call, and the call is
made only when a bout starts within FIGHT_WEEK_DAYS (3) days, so about 10-12 credits a month alongside the NBA props.
The run stops when the remaining quota is below ODDS_MIN_REMAINING (default 40), protecting the NBA fetch.

Output keeps every bout seen in the last 30 days: the opening prices (first seen), the current prices per book, and a
history of changes ([time, {book: [price A, price B]}]) for line-movement charts. Nothing is estimated between runs.
"""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.the-odds-api.com/v4/sports/mma_mixed_martial_arts"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "odds" / "ufc.json"
FIGHT_WEEK_DAYS = 3
KEEP_DAYS = 30


class QuotaError(Exception):
    pass


def request(path, params, key, opener=urllib.request.urlopen):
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


def fight_week(events, now, days=FIGHT_WEEK_DAYS):
    """True when any bout starts between now and `days` days ahead."""
    horizon = now + timedelta(days=days)
    for event in events:
        try:
            start = datetime.fromisoformat(str(event.get("commence_time", "")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if now - timedelta(hours=6) <= start <= horizon:
            return True
    return False


def merge(previous, data, now_iso):
    """Merge a fresh h2h response into the stored bouts: open prices once, current prices, and change history."""
    bouts = {bout["id"]: bout for bout in (previous or {}).get("bouts", [])}
    for event in data or []:
        fighters = [event.get("home_team"), event.get("away_team")]
        if not all(fighters):
            continue
        bout = bouts.setdefault(event["id"], {"id": event["id"], "commence": event.get("commence_time"), "fighters": fighters, "open": {}, "books": {}, "history": []})
        bout["commence"] = event.get("commence_time") or bout.get("commence")
        snapshot = {}
        for book in event.get("bookmakers", []):
            market = next((m for m in book.get("markets", []) if m.get("key") == "h2h"), None)
            if not market:
                continue
            prices = {o.get("name"): o.get("price") for o in market.get("outcomes", [])}
            pair = [prices.get(fighters[0]), prices.get(fighters[1])]
            if None in pair:
                continue
            snapshot[book["key"]] = pair
            bout["books"][book["key"]] = {"title": book.get("title") or book["key"], "prices": pair, "updated": market.get("last_update") or book.get("last_update")}
            bout["open"].setdefault(book["key"], {"prices": pair, "seen": now_iso})
        last = bout["history"][-1][1] if bout["history"] else None
        if snapshot and snapshot != last:
            bout["history"].append([now_iso, snapshot])
    return bouts


def prune(bouts, now, keep_days=KEEP_DAYS):
    cutoff = now - timedelta(days=keep_days)
    kept = []
    for bout in bouts.values():
        try:
            start = datetime.fromisoformat(str(bout.get("commence", "")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if start >= cutoff:
            kept.append(bout)
    return sorted(kept, key=lambda bout: bout.get("commence") or "")


def run(key, now=None, opener=urllib.request.urlopen, log=print, previous=None, min_remaining=40):
    now = now or datetime.now(timezone.utc)
    now_iso = now.isoformat(timespec="seconds")
    events, usage = request("/events", {"dateFormat": "iso"}, key, opener)  # free
    output = {"generatedAt": now_iso, "source": "The Odds API (US sportsbooks, moneyline)", "bouts": (previous or {}).get("bouts", []), "fetched": False}
    if not fight_week(events, now):
        log("No UFC bout within 3 days: no odds fetched (no credits used).")
        return output
    remaining = int(usage.get("remaining") or 0) if str(usage.get("remaining") or "").isdigit() else None
    if remaining is not None and remaining < min_remaining:
        log(f"Stopping: {remaining} credits left (minimum {min_remaining}).")
        return output
    data, usage = request("/odds", {"regions": "us", "markets": "h2h", "oddsFormat": "american", "dateFormat": "iso"}, key, opener)
    output["bouts"] = prune(merge(previous, data, now_iso), now)
    output["fetched"] = True
    output["remaining"] = usage.get("remaining")
    log(f"Fetched UFC moneylines for {len(output['bouts'])} bouts; {usage.get('remaining')} credits remaining.")
    return output


def main():
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key:
        print("No ODDS_API_KEY: skipping UFC odds.")
        return 0
    previous = None
    try:
        previous = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previous = None
    try:
        output = run(key, previous=previous, min_remaining=int(os.environ.get("ODDS_MIN_REMAINING") or 40))
    except QuotaError as error:
        print(error)
        return 0
    except Exception as error:  # keep the last file
        print(f"UFC odds failed: {error}")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(output, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
