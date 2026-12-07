#!/usr/bin/env python3
"""Build data/games-research/: the research layer of the Video Games hub, on top of the IGDB catalog.

Sources (all free; no keys):
- Wikidata (CC0): IGDB slug (P5794) -> QID, Steam app id, PCGamingWiki page (P6337), soundtrack MusicBrainz release
  groups (P406 -> P436, or P436 on the game), credits (composer P86, director P57, screenwriter P58, producer P162,
  designer P287, voice actor P725) with MusicBrainz artist ids (P434), and adaptations both ways (P144 "based on")
  to films/series (TMDB P4947/P4983) and anime (AniList P8729).
- PCGamingWiki (CC BY-NC-SA 3.0, attributed per page): system requirements, video (ultrawide, HDR, upscaling,
  frame generation, ray tracing, high frame rate, FOV, colour-blind modes), input (controller, remapping), graphics
  APIs, audio (subtitles, captions) and the issue headings, parsed from each page's wikitext through the MediaWiki API.
- Steam Web API (no key): current players per app, kept as our own daily history (Steam only), and official
  announcements per app filtered to patches and updates.
- CheapShark: current best deals and cheapest-ever prices for popular PC games, kept as a daily price history.

Everything is cached in .cache/games-research between runs with a per-run time budget, so coverage grows.
Output files keep their previous contents when a part fails.

Run: python scripts/build_games_research.py [--offline] [--seconds N]
"""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "games-catalog"
STEAM = ROOT / "data" / "steam.json"
OUT = ROOT / "data" / "games-research"
CACHE = ROOT / ".cache" / "games-research"
USER_AGENT = "SevenChannelsGames/1.0 (+https://siballin.github.io/Seven-Channels/; research builder)"
SPARQL = "https://query.wikidata.org/sparql"
PCGW = "https://www.pcgamingwiki.com/w/api.php"
SHARDS = 64
PCGW_REFRESH_DAYS = 30
PCGW_PER_RUN = int(os.environ.get("GAMES_PCGW_PAGES", "450"))
PLAYER_APPS = int(os.environ.get("GAMES_PLAYER_APPS", "1500"))
NEWS_APPS = int(os.environ.get("GAMES_NEWS_APPS", "400"))
PRICE_APPS = int(os.environ.get("GAMES_PRICE_APPS", "250"))
HISTORY_DAYS = 730
CREDIT_PROPS = {"composer": "P86", "director": "P57", "writer": "P58", "producer": "P162", "designer": "P287", "voice": "P725"}


class Budget(Exception):
    pass


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def today():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def dump(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")))


class Client:
    def __init__(self, seconds, offline=False):
        self.deadline = time.monotonic() + seconds
        self.offline = offline
        self.last = {}

    def get(self, url, spacing=0.25, accept="application/json", tries=3, timeout=90):
        if self.offline or time.monotonic() > self.deadline:
            raise Budget()
        host = url.split("/")[2]
        for attempt in range(tries):
            wait = self.last.get(host, 0) + spacing - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.last[host] = time.monotonic()
            try:
                with urlopen(Request(url, headers={"User-Agent": USER_AGENT, "Accept": accept}), timeout=timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except HTTPError as error:
                if error.code in (429, 500, 502, 503, 504) and attempt < tries - 1:
                    time.sleep(min(60, 5 * (attempt + 1)))
                    continue
                raise
            except (URLError, TimeoutError, OSError):
                if attempt == tries - 1:
                    raise
                time.sleep(4 * (attempt + 1))
        return None


# ---------- catalog ----------

def load_catalog():
    """{igdbId: detail} plus slug and Steam maps and popularity order, from data/games-catalog."""
    index = load_json(CATALOG / "index.json", {})
    details = {}
    for shard in range(index.get("shards", SHARDS)):
        for gid, d in load_json(CATALOG / f"details-{shard:02d}.json", {}).items():
            details[int(gid)] = d
    by_slug = {d["slug"]: gid for gid, d in details.items() if d.get("slug")}
    by_steam = {d["steam"]: gid for gid, d in details.items() if d.get("steam")}
    # Popularity: IGDB visits rank (index column 5) first, then rating count.
    rows = index.get("games") or []
    rank = {row[0]: (row[5] if len(row) > 5 and row[5] else 10 ** 6) for row in rows}
    order = sorted(details, key=lambda gid: (rank.get(gid, 10 ** 6), -(details[gid].get("ratingCount") or 0)))
    return details, by_slug, by_steam, order


# ---------- Wikidata ----------

def sparql_rows(data):
    return [{k: v.get("value", "") for k, v in row.items()} for row in ((data or {}).get("results") or {}).get("bindings") or []]


def qid(uri):
    return uri.rsplit("/", 1)[-1] if uri else ""


WIKIDATA_QUERIES = {
    "base": "SELECT ?item ?slug ?pcgw ?rg WHERE { ?item wdt:P5794 ?slug . OPTIONAL { ?item wdt:P6337 ?pcgw } OPTIONAL { ?item wdt:P436 ?rg } }",
    "soundtrack": "SELECT ?slug ?st ?rg WHERE { ?item wdt:P5794 ?slug ; wdt:P406 ?st . ?st wdt:P436 ?rg }",
    "adaptations": ("SELECT ?slug ?work ?workLabel ?tmdb ?tmdbtv ?anilist ?dir WHERE { ?g wdt:P5794 ?slug . { ?work wdt:P144 ?g . BIND(\"from\" AS ?dir) } "
                    "UNION { ?g wdt:P144 ?work . BIND(\"to\" AS ?dir) } OPTIONAL { ?work wdt:P4947 ?tmdb } OPTIONAL { ?work wdt:P4983 ?tmdbtv } "
                    "OPTIONAL { ?work wdt:P8729 ?anilist } FILTER(BOUND(?tmdb) || BOUND(?tmdbtv) || BOUND(?anilist)) "
                    "SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } }"),
}
for role, prop in CREDIT_PROPS.items():
    WIKIDATA_QUERIES[role] = (f"SELECT ?slug ?p ?pLabel ?mb WHERE {{ ?item wdt:P5794 ?slug ; wdt:{prop} ?p . OPTIONAL {{ ?p wdt:P434 ?mb }} "
                              f"SERVICE wikibase:label {{ bd:serviceParam wikibase:language \"en\". }} }}")


def fetch_wikidata(client, log):
    cached = load_json(CACHE / "wikidata.json", {})
    out = dict(cached.get("parts") or {})
    for name, query in WIKIDATA_QUERIES.items():
        try:
            data = client.get(f"{SPARQL}?{urlencode({'query': query, 'format': 'json'})}", spacing=2.0, accept="application/sparql-results+json", timeout=120)
            out[name] = sparql_rows(data)
            log["wikidata"] += 1
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, Budget) as error:
            print(f"games research: Wikidata {name} unavailable ({error}); keeping {len(out.get(name, []))} cached rows", file=sys.stderr)
    dump(CACHE / "wikidata.json", {"at": now_iso(), "parts": out})
    return out


def build_crosswalk(parts, by_slug):
    """Games keyed by IGDB id; people keyed by QID with their credited catalog games by role."""
    games, people = {}, {}
    for row in parts.get("base", []):
        gid = by_slug.get(row.get("slug"))
        if not gid:
            continue
        g = games.setdefault(str(gid), {"qid": qid(row.get("item"))})
        if row.get("pcgw"):
            g["pcgw"] = row["pcgw"]
        if re.fullmatch(r"[0-9a-f-]{36}", row.get("rg", "")):
            g.setdefault("soundtracks", [])
            if row["rg"] not in g["soundtracks"]:
                g["soundtracks"].append(row["rg"])
    for row in parts.get("soundtrack", []):
        gid = by_slug.get(row.get("slug"))
        if gid and re.fullmatch(r"[0-9a-f-]{36}", row.get("rg", "")):
            g = games.setdefault(str(gid), {})
            g.setdefault("soundtracks", [])
            if row["rg"] not in g["soundtracks"]:
                g["soundtracks"].append(row["rg"])
    for role in CREDIT_PROPS:
        for row in parts.get(role, []):
            gid = by_slug.get(row.get("slug"))
            pid = qid(row.get("p"))
            label = row.get("pLabel", "")
            if not gid or not pid or not label or re.fullmatch(r"Q\d+", label):
                continue
            person = people.setdefault(pid, {"n": label, "roles": {}})
            if re.fullmatch(r"[0-9a-f-]{36}", row.get("mb", "")):
                person["mb"] = row["mb"]
            credited = person["roles"].setdefault(role, [])
            if gid not in credited:
                credited.append(gid)
            g = games.setdefault(str(gid), {})
            g.setdefault("credits", {}).setdefault(role, [])
            if pid not in g["credits"][role]:
                g["credits"][role].append(pid)
    for row in parts.get("adaptations", []):
        gid = by_slug.get(row.get("slug"))
        if not gid:
            continue
        item = {"qid": qid(row.get("work")), "title": row.get("workLabel", ""), "dir": row.get("dir", "from")}
        for key in ("tmdb", "tmdbtv", "anilist"):
            if row.get(key):
                item[key] = row[key]
        g = games.setdefault(str(gid), {})
        if item not in g.setdefault("adaptations", []):
            g["adaptations"].append(item)
    for g in games.values():
        if "voice" in g.get("credits", {}):
            g["credits"]["voice"] = g["credits"]["voice"][:40]
    return {"games": games, "people": people, "slugs": {slug: gid for slug, gid in by_slug.items() if str(gid) in games}}


# ---------- PCGamingWiki ----------

TEMPLATE_RE = re.compile(r"\{\{\s*([^|{}]+?)\s*\n?\|")


def template_body(text, name):
    """The parameter text of the first {{name|...}} template, matching nested braces."""
    m = re.search(r"\{\{\s*" + re.escape(name) + r"\s*\n?\|", text, re.I)
    if not m:
        return ""
    depth, i = 2, m.end()
    while i < len(text) and depth:
        if text.startswith("{{", i):
            depth += 2
            i += 2
            continue
        if text.startswith("}}", i):
            depth -= 2
            i += 2
            continue
        i += 1
    return text[m.end():i - 2]


def params(body):
    """Top-level |key = value pairs (values keep nested templates; refs and markup are cleaned by clean())."""
    out, depth, key, buf = {}, 0, None, []
    parts, current = [], []
    i = 0
    while i < len(body):
        if body.startswith("{{", i) or body.startswith("[[", i):
            depth += 1
            current.append(body[i:i + 2])
            i += 2
            continue
        if body.startswith("}}", i) or body.startswith("]]", i):
            depth -= 1
            current.append(body[i:i + 2])
            i += 2
            continue
        if body[i] == "|" and depth == 0:
            parts.append("".join(current))
            current = []
        else:
            current.append(body[i])
        i += 1
    parts.append("".join(current))
    for part in parts:
        if "=" in part:
            k, v = part.split("=", 1)
            out[k.strip().lower()] = v.strip()
    return out


def clean(value):
    text = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", value or "", flags=re.S)
    text = re.sub(r"\{\{(?:term|code|file|p)\|([^{}|]*)[^{}]*\}\}", r"\1", text)
    text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\[https?://\S+ ([^\]]+)\]", r"\1", text)
    text = re.sub(r"'''?|<[^>]+>", "", text)
    return re.sub(r"\s+", " ", text).strip()


STATE_WORDS = {"true", "false", "limited", "hackable", "unknown", "n/a", "always on", "complete", "partial"}


def state(value):
    v = clean(value).lower()
    return v if v in STATE_WORDS else ("true" if v.startswith("true") else v[:40])


def parse_requirements(text):
    out = []
    for m in re.finditer(r"\{\{\s*System requirements\s*\n?\|", text, re.I):
        body = params(template_body(text[m.start():], "System requirements"))
        family = clean(body.get("osfamily", ""))
        tiers = []
        for prefix, label in (("min", "Minimum"), ("rec", "Recommended"), ("alt1", ""), ("alt2", ""), ("alt3", ""), ("alt4", "")):
            tier = {"label": clean(body.get(f"{prefix}title", "")) or label}
            for field, key in (("tgt", "target"), ("os", "os"), ("ram", "ram"), ("hd", "storage"), ("vram", "vram"), ("dx", "directx")):
                if clean(body.get(f"{prefix}{field}", "")):
                    tier[key] = clean(body[f"{prefix}{field}"])
            for field, key in (("cpu", "cpu"), ("gpu", "gpu")):
                values = [clean(body.get(f"{prefix}{field}{n}", "")) for n in ("", "2", "3")]
                if any(values):
                    tier[key] = [v for v in values if v]
            if len(tier) > 1 and tier["label"]:
                tiers.append(tier)
        if tiers:
            out.append({"os": family or "Windows", "tiers": tiers})
    return out


def parse_pcgw(page, wikitext):
    """The fields the Performance Lab shows, with PCGamingWiki's own states (true/false/limited/hackable/unknown)."""
    video = params(template_body(wikitext, "Video"))
    inputs = params(template_body(wikitext, "Input"))
    api = params(template_body(wikitext, "API"))
    audio = params(template_body(wikitext, "Audio"))
    info = template_body(wikitext, "Infobox game")
    out = {"page": page, "url": f"https://www.pcgamingwiki.com/wiki/{page.replace(' ', '_')}", "at": today()}
    fields = {
        "video": (video, ("ultrawidescreen", "4k ultra hd", "hdr", "upscaling", "frame gen", "ray tracing", "120 fps", "60 fps", "fov", "borderless windowed", "color blind", "vsync")),
        "input": (inputs, ("controller support", "full controller", "controller remap", "key remap", "steam deck prompts", "dualsense adaptive trigger support", "controller hotplug")),
        "audio": (audio, ("subtitles", "closed captions", "surround sound", "separate volume", "mute on focus lost")),
    }
    for group, (values, keys) in fields.items():
        section = {}
        for key in keys:
            if values.get(key):
                entry = {"state": state(values[key])}
                note = clean(values.get(f"{key} notes", ""))
                if note:
                    entry["note"] = note[:300]
                section[key.replace(" ", "_")] = entry
        if section:
            out[group] = section
    apis = {}
    for key, label in (("direct3d versions", "Direct3D"), ("vulkan versions", "Vulkan"), ("opengl versions", "OpenGL"), ("metal support", "Metal")):
        if clean(api.get(key, "")) and clean(api[key]).lower() not in ("false", ""):
            apis[label] = clean(api[key])[:40]
    if apis:
        out["api"] = apis
    engines = re.findall(r"\{\{Infobox game/row/engine\|([^|}]+)", info)
    if engines:
        out["engines"] = sorted(set(e.strip() for e in engines))[:4]
    reqs = parse_requirements(wikitext)
    if reqs:
        out["requirements"] = reqs[:3]
    issues = {}
    for heading, key in (("Issues unresolved", "unresolved"), ("Issues fixed", "fixed")):
        m = re.search(r"==\s*" + heading + r"\s*==(.*?)(?:\n==[^=]|\Z)", wikitext, re.S)
        if m:
            titles = [clean(t) for t in re.findall(r"\n===\s*(.+?)\s*===", m.group(1))]
            if titles:
                issues[key] = titles[:12]
    if issues:
        out["issues"] = issues
    return out


def fetch_pcgw(client, crosswalk, order, log):
    """Parse PCGamingWiki pages for catalog games with a P6337 link, most popular first, within the per-run budget."""
    pages = {gid: g["pcgw"] for gid, g in crosswalk["games"].items() if g.get("pcgw")}
    stale_before = time.time() - PCGW_REFRESH_DAYS * 86400
    fetched = 0
    tech = {}
    for gid in [str(g) for g in order if str(g) in pages]:
        page = pages[gid]
        path = CACHE / "pcgw" / f"{re.sub(r'[^A-Za-z0-9]+', '_', page)[:120]}.json"
        cached = load_json(path, None)
        fresh = cached and cached.get("fetched", 0) > stale_before
        if not fresh and fetched < PCGW_PER_RUN:
            try:
                data = client.get(f"{PCGW}?{urlencode({'action': 'parse', 'page': page, 'prop': 'wikitext', 'format': 'json', 'formatversion': 2, 'redirects': 1})}", spacing=1.1)
                text = ((data or {}).get("parse") or {}).get("wikitext", "")
                cached = {"fetched": time.time(), "data": parse_pcgw(((data or {}).get("parse") or {}).get("title", page), text) if text else None}
                dump(path, cached)
                fetched += 1
                log["pcgw"] += 1
            except Budget:
                pass
            except (HTTPError, URLError, TimeoutError, OSError, ValueError) as error:
                log["pcgwErrors"] += 1
                if log["pcgwErrors"] > 25:
                    print(f"games research: PCGamingWiki stopped after repeated errors ({error})", file=sys.stderr)
                    fetched = PCGW_PER_RUN
        if cached and cached.get("data"):
            tech[gid] = cached["data"]
    return tech


# ---------- Steam players and news ----------

def steam_apps(details, order, library, limit):
    apps = [a for a in library]
    for gid in order:
        appid = details[gid].get("steam")
        if appid and appid not in apps:
            apps.append(appid)
        if len(apps) >= limit:
            break
    return apps


def add_point(series, day, count):
    """[[day, latest, peak]]: one point per day, the latest reading and the day's highest; capped at HISTORY_DAYS."""
    series = [p for p in series if isinstance(p, list) and len(p) == 3]
    if series and series[-1][0] == day:
        series[-1] = [day, count, max(series[-1][2], count)]
    else:
        series.append([day, count, count])
    return series[-HISTORY_DAYS:]


def fetch_players(client, apps, previous, log):
    history = dict(previous)
    day = today()
    for appid in apps:
        try:
            data = client.get(f"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={appid}", spacing=0.12, tries=2, timeout=30)
        except Budget:
            break
        except (HTTPError, URLError, TimeoutError, OSError, ValueError):
            log["playerErrors"] += 1
            continue
        count = ((data or {}).get("response") or {}).get("player_count")
        if isinstance(count, int):
            history[str(appid)] = add_point(history.get(str(appid), []), day, count)
            log["players"] += 1
    return history


PATCH_RE = re.compile(r"\b(patch|hotfix|update|version|v\d+\.\d+|changelog|release notes|fix(es|ed)?)\b", re.I)
VERSION_RE = re.compile(r"\b(?:v(?:ersion)?\.?\s?)?(\d+\.\d+(?:\.\d+){0,2}[a-z]?)\b", re.I)


def parse_news(items):
    out = []
    for item in items or []:
        title = (item.get("title") or "").strip()
        if not title or item.get("feedname") not in ("steam_community_announcements", None) or not PATCH_RE.search(title):
            continue
        text = re.sub(r"\[/?[a-z0-9*]+[^\]]*\]|<[^>]+>|\{STEAM_CLAN_IMAGE\}\S*", " ", item.get("contents") or "")
        text = re.sub(r"\s+", " ", text).strip()
        version = VERSION_RE.search(title)
        url = item.get("url") or ""
        out.append({"title": title[:160], "date": (datetime.fromtimestamp(item["date"], timezone.utc).strftime("%Y-%m-%d") if isinstance(item.get("date"), int) and item["date"] > 0 else ""),
                    "url": url if url.startswith("https://") else "", "version": version.group(1) if version else "", "excerpt": text[:280]})
    return out[:8]


def fetch_patches(client, apps, previous, log):
    patches = dict(previous)
    for appid in apps:
        try:
            data = client.get(f"https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?{urlencode({'appid': appid, 'count': 20, 'maxlength': 600, 'feeds': 'steam_community_announcements'})}", spacing=0.2, tries=2, timeout=30)
        except Budget:
            break
        except (HTTPError, URLError, TimeoutError, OSError, ValueError):
            log["newsErrors"] += 1
            continue
        items = parse_news(((data or {}).get("appnews") or {}).get("newsitems"))
        if items:
            patches[str(appid)] = items
            log["patches"] += 1
    return patches


# ---------- CheapShark ----------

def price_point(history, day, price, store, retail):
    history = [p for p in history if isinstance(p, list) and len(p) == 4]
    if history and history[-1][0] == day:
        if price < history[-1][1]:
            history[-1] = [day, price, store, retail]
    else:
        history.append([day, price, store, retail])
    return history[-HISTORY_DAYS:]


PRICE_LOOKUPS_PER_RUN = int(os.environ.get("GAMES_PRICE_LOOKUPS", "80"))


def fetch_prices(client, apps, by_steam, previous, log):
    """CheapShark prices: first a batched price fetch for games whose CheapShark id is already known (so every run
    records a point even if time runs short), then up to PRICE_LOOKUPS_PER_RUN new Steam-app lookups. Apps CheapShark
    doesn't list (empty result or 404) are remembered as "" and not looked up again."""
    prices = dict(previous)
    stores = {}
    try:
        stores = {s["storeID"]: s["storeName"] for s in client.get("https://www.cheapshark.com/api/1.0/stores", spacing=1.0) or [] if s.get("isActive")}
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, Budget) as error:
        print(f"games research: CheapShark stores unavailable ({error})", file=sys.stderr)
    day = today()
    lookup = load_json(CACHE / "cheapshark-ids.json", {})

    def error_seen(error):
        log["priceErrors"] += 1
        log[f"priceError:{getattr(error, 'code', type(error).__name__)}"] += 1

    def fetch_batch(ids):
        """Returns False if the time budget stopped it."""
        for start in range(0, len(ids), 25):
            chunk = ids[start:start + 25]
            try:
                data = client.get(f"https://www.cheapshark.com/api/1.0/games?ids={','.join(cid for _a, cid in chunk)}", spacing=2.5, tries=3)
            except Budget:
                log["priceBudgetStop"] = 1
                return False
            except (HTTPError, URLError, TimeoutError, OSError, ValueError) as error:
                error_seen(error)
                continue
            for appid, cid in chunk:
                game = (data or {}).get(cid) or {}
                deals = sorted(game.get("deals") or [], key=lambda d: float(d.get("price") or 1e9))
                if not deals:
                    continue
                best = deals[0]
                record = prices.get(cid) or {}
                ever = game.get("cheapestPriceEver") or {}
                ever_day = datetime.fromtimestamp(ever["date"], timezone.utc).strftime("%Y-%m-%d") if isinstance(ever.get("date"), int) and ever["date"] > 0 else ""
                prices[cid] = {
                    "title": (game.get("info") or {}).get("title", ""), "steam": appid, "igdb": by_steam.get(appid),
                    "deals": [[stores.get(d["storeID"], d["storeID"]), float(d["price"]), float(d.get("retailPrice") or 0), d.get("dealID", "")] for d in deals[:8]],
                    "ever": [float(ever["price"]), ever_day] if ever.get("price") and ever_day else None,
                    "history": price_point(record.get("history", []), day, float(best["price"]), stores.get(best["storeID"], best["storeID"]), float(best.get("retailPrice") or 0)),
                }
                log["pricesWritten"] += 1
        return True

    known = [(appid, lookup[str(appid)]) for appid in apps if lookup.get(str(appid))]
    if not fetch_batch(known):
        return prices
    found, lookups = [], 0
    for appid in apps:
        key = str(appid)
        if key in lookup:
            continue
        if lookups >= PRICE_LOOKUPS_PER_RUN:
            break
        lookups += 1
        try:
            result = client.get(f"https://www.cheapshark.com/api/1.0/games?steamAppID={appid}&limit=1", spacing=2.5, tries=3)
            lookup[key] = result[0]["gameID"] if result else ""
            if lookup[key]:
                found.append((appid, lookup[key]))
        except Budget:
            log["priceBudgetStop"] = 1
            break
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, KeyError, IndexError) as error:
            error_seen(error)
            if getattr(error, "code", None) == 404:
                lookup[key] = ""  # CheapShark doesn't list this app; don't ask again
            elif getattr(error, "code", None) == 429:
                time.sleep(30)
    dump(CACHE / "cheapshark-ids.json", lookup)
    log["cheapsharkIds"] = sum(1 for v in lookup.values() if v)
    fetch_batch(found)
    return prices


# ---------- assemble ----------

def build(offline=False, seconds=1800, log_stream=sys.stdout):
    client = Client(seconds, offline=offline)
    log = defaultdict(int)
    details, by_slug, by_steam, order = load_catalog()
    if not details:
        print("games research: no catalog yet; nothing to do", file=log_stream)
        return {"skipped": True}
    library = [g[0] for g in (load_json(STEAM, {}).get("games") or []) if isinstance(g, list) and isinstance(g[0], int)]
    parts = fetch_wikidata(client, log)
    crosswalk = build_crosswalk(parts, by_slug)
    # Prices, player counts and patch notes are daily series, so they run first; PCGamingWiki is cached and grows
    # within its own per-run cap, so it takes whatever time is left.
    prev_prices = load_json(CACHE / "prices.json", {}) or load_json(OUT / "prices.json", {}).get("games", {})
    prices = fetch_prices(client, steam_apps(details, order, [], PRICE_APPS), by_steam, prev_prices, log)
    dump(CACHE / "prices.json", prices)
    prev_players = load_json(CACHE / "players.json", {}) or load_json(OUT / "players.json", {}).get("apps", {})
    players = fetch_players(client, steam_apps(details, order, library, PLAYER_APPS), prev_players, log)
    dump(CACHE / "players.json", players)
    prev_patches = load_json(OUT / "patches.json", {}).get("apps", {})
    patches = fetch_patches(client, steam_apps(details, order, library, NEWS_APPS), prev_patches, log)
    tech = fetch_pcgw(client, crosswalk, order, log)
    print(f"games research: {dict(log)}", file=log_stream)
    write(crosswalk, tech, players, patches, prices, log)
    return {"games": len(crosswalk["games"]), "people": len(crosswalk["people"]), "tech": len(tech), "players": len(players), "patches": len(patches), "prices": len(prices)}


def write(crosswalk, tech, players, patches, prices, log):
    generated = now_iso()
    previous = load_json(OUT / "meta.json", {}).get("coverage", {})
    coverage = {"crosswalkGames": len(crosswalk["games"]), "people": len(crosswalk["people"]), "tech": len(tech), "playerApps": len(players),
                "patchApps": len(patches), "priceGames": len(prices)}
    keep = {key for key in coverage if previous.get(key, 0) > coverage[key] * 1.5 and coverage[key] < previous.get(key, 0)}
    OUT.mkdir(parents=True, exist_ok=True)
    if "crosswalkGames" not in keep:
        dump(OUT / "crosswalk.json", {"generatedAt": generated, "source": "Wikidata (CC0)", "games": crosswalk["games"], "slugs": crosswalk["slugs"]})
    if "people" not in keep:
        dump(OUT / "people.json", {"generatedAt": generated, "source": "Wikidata (CC0)", "people": crosswalk["people"]})
    if "tech" not in keep and tech:
        shards = defaultdict(dict)
        for gid, data in tech.items():
            shards[int(gid) % SHARDS][gid] = data
        for shard in range(SHARDS):
            dump(OUT / "tech" / f"{shard:02d}.json", shards.get(shard, {}))
    if "playerApps" not in keep and players:
        dump(OUT / "players.json", {"generatedAt": generated, "source": "Steam Web API (current players; Steam only)", "apps": players})
    if "patchApps" not in keep and patches:
        dump(OUT / "patches.json", {"generatedAt": generated, "source": "Steam announcements", "apps": patches})
    if "priceGames" not in keep and prices:
        dump(OUT / "prices.json", {"generatedAt": generated, "source": "CheapShark (USD, US region; daily snapshots)", "games": prices})
    (OUT / "meta.json").write_text(json.dumps({"generatedAt": generated, "coverage": {k: (previous.get(k) if k in keep else v) for k, v in coverage.items()},
                                               "kept": sorted(keep), "run": dict(log),
                                               "sources": [{"name": "Wikidata", "license": "CC0"}, {"name": "PCGamingWiki", "license": "CC BY-NC-SA 3.0", "url": "https://www.pcgamingwiki.com/"},
                                                           {"name": "Steam Web API", "url": "https://steamcommunity.com/dev"}, {"name": "CheapShark", "url": "https://www.cheapshark.com/"}]}, indent=1))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--seconds", type=int, default=int(os.environ.get("GAMES_RESEARCH_SECONDS", "1800")))
    args = parser.parse_args()
    print("games research:", build(offline=args.offline, seconds=args.seconds))


if __name__ == "__main__":
    main()
