#!/usr/bin/env python3
"""Build the game catalog used by Video Games lookup, time to beat and critic scores.

Source: IGDB (owned by Twitch). Requires a Twitch application's credentials in TWITCH_CLIENT_ID and
TWITCH_CLIENT_SECRET (repository secrets in GitHub Actions). Without them the script exits without
changing anything, and the page offers manual entry only.

Output (data/games-catalog/):
- index.json: compact rows [id, name, release year, cover image id, game type, popularity rank, platform families,
  Steam app id, franchise id] for search-as-you-type and filters (the first four columns are unchanged).
- details-NN.json: per-game details (platforms, genres, release date, critic score, time to beat, alternative names,
  franchises, engines, themes, perspectives, modes, keywords, multiplayer, age ratings, languages, per-platform
  release dates, companies with roles, artwork, screenshots, videos, DLC/remake links), split into shards by id.
- companies.json, engines.json, franchises.json: the companies, engines and series/franchises the catalog uses,
  with the catalog games they developed, published, power or contain.
- events.json: IGDB's showcase and event calendar (past year and upcoming).
- platforms.json: platforms with generation, family, first release date and catalog counts (for History).
- facets.json: compact per-game filter data (genres, themes, perspectives, modes, engines, developers, publishers,
  scores, time to beat, keywords, up to three alternative titles) for filtering and alias search.
- popularity.json: IGDB popularity lists (visits, want to play, playing, Steam 24h peak, most wishlisted upcoming).

Games are included when people have rated or anticipated them (enough ratings, critic reviews or
pre-release hype), which keeps the catalog to games people are likely to look up.
"""

from collections import defaultdict
from datetime import datetime, timezone
import json
import os
import re
from pathlib import Path
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

OUTPUT = Path(__file__).resolve().parents[1] / "data" / "games-catalog"
API = "https://api.igdb.com/v4"
USER_AGENT = "SevenChannelsGames/1.0 (+https://siballin.github.io/Seven-Channels/)"
SHARDS = 64
PAGE = 500
# IGDB allows 4 requests per second.
REQUEST_GAP = 0.3
# Main games, DLC, expansions, standalone expansions, remakes, remasters, expanded games and ports; skips bundles,
# mods, episodes and seasons.
GAME_TYPES = "(0,1,2,4,8,9,10,11)"
GAME_TYPE_NAMES = {0: "Main game", 1: "DLC", 2: "Expansion", 3: "Bundle", 4: "Standalone expansion", 5: "Mod", 6: "Episode", 7: "Season",
                   8: "Remake", 9: "Remaster", 10: "Expanded game", 11: "Port", 12: "Fork", 13: "Pack", 14: "Update"}
BASE_FIELDS = ("id,name,first_release_date,cover.image_id,platforms.abbreviation,platforms.name,genres.name,"
               "aggregated_rating,aggregated_rating_count,total_rating,total_rating_count,hypes,url,"
               "summary,screenshots.image_id,videos.video_id,similar_games,websites.url,"
               "involved_companies.company.name,involved_companies.developer,involved_companies.publisher")
EXTRA_FIELDS = (",slug,game_type,parent_game,dlcs,expansions,remakes,remasters,standalone_expansions,alternative_names.name,"
                "alternative_names.comment,franchise.name,franchises.name,collections.name,game_engines.name,themes.name,"
                "player_perspectives.name,game_modes.name,keywords.name,multiplayer_modes.*,age_ratings.organization.name,"
                "age_ratings.rating_category.rating,language_supports.language.name,language_supports.language_support_type.name,"
                "release_dates.date,release_dates.human,release_dates.platform.abbreviation,release_dates.release_region.region,"
                "release_dates.status.name,external_games.uid,external_games.external_game_source.name,artworks.image_id,"
                "videos.name,involved_companies.company.id,involved_companies.porting,involved_companies.supporting,storyline,"
                "platforms.platform_family.name")
POPULARITY_TYPES = {1: "visits", 2: "wantToPlay", 3: "playing", 5: "steamPeak24h", 10: "mostWishlistedUpcoming"}


def utc_day(ts):
    """A unix time as YYYY-MM-DD, or "" when IGDB sends an out-of-range value (e.g. a placeholder year 0)."""
    try:
        return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d") if isinstance(ts, (int, float)) else ""
    except (ValueError, OverflowError, OSError):
        return ""


def utc_iso(ts):
    try:
        return datetime.fromtimestamp(ts, timezone.utc).isoformat() if isinstance(ts, (int, float)) else ""
    except (ValueError, OverflowError, OSError):
        return ""


def token(client_id, secret):
    query = urlencode({"client_id": client_id, "client_secret": secret, "grant_type": "client_credentials"})
    request = Request(f"https://id.twitch.tv/oauth2/token?{query}", data=b"", headers={"User-Agent": USER_AGENT}, method="POST")
    with urlopen(request, timeout=60) as response:
        return json.loads(response.read())["access_token"]


class Igdb:
    def __init__(self, client_id, access_token):
        self.headers = {"Client-ID": client_id, "Authorization": f"Bearer {access_token}", "User-Agent": USER_AGENT,
                        "Accept": "application/json"}
        self.last = 0.0

    def query(self, endpoint, body):
        wait = self.last + REQUEST_GAP - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        request = Request(f"{API}/{endpoint}", data=body.encode("utf-8"), headers=self.headers, method="POST")
        for attempt in range(4):
            self.last = time.monotonic()
            try:
                with urlopen(request, timeout=120) as response:
                    return json.loads(response.read())
            except HTTPError as error:
                # IGDB answers heavy queries with 429/5xx under load; back off and retry before giving up.
                if error.code in (429, 500, 502, 503, 504) and attempt < 3:
                    time.sleep(5 * (attempt + 1))
                    continue
                raise


def fetch_games(igdb, fields=None):
    """Every catalog game. The extended field set falls back to the original one if IGDB rejects it, so a field
    rename upstream can't cost the deploy its catalog."""
    if fields is None:
        try:
            return fetch_games(igdb, BASE_FIELDS + EXTRA_FIELDS)
        except Exception as error:  # noqa: BLE001 - logged, then the base fields are used
            print(f"Game catalog: extended fields failed ({error}); using the base fields", file=sys.stderr)
            return fetch_games(igdb, BASE_FIELDS)
    where = f"(total_rating_count >= 5 | aggregated_rating_count >= 2 | hypes >= 5) & game_type = {GAME_TYPES}"
    # The extended field set expands many nested objects, so it's fetched in smaller pages (IGDB times out on 500).
    page = PAGE if fields == BASE_FIELDS else 100
    games, offset = [], 0
    while True:
        batch = igdb.query("games", f"fields {fields}; where {where}; sort id asc; limit {page}; offset {offset};")
        games += batch
        if len(batch) < page:
            return games
        offset += page


def fetch_by_ids(igdb, endpoint, fields, ids):
    out = []
    ids = sorted(set(ids))
    for start in range(0, len(ids), PAGE):
        chunk = ",".join(str(i) for i in ids[start:start + PAGE])
        out += igdb.query(endpoint, f"fields {fields}; where id = ({chunk}); limit {PAGE};")
    return out


def fetch_related(igdb, games):
    """Companies, engines, events and popularity lists for the catalog. Each part fails on its own."""
    related = {"companies": [], "engines": [], "events": [], "popularity": {}, "platforms": []}
    company_ids = {c["company"]["id"] for g in games for c in g.get("involved_companies") or [] if isinstance((c.get("company") or {}).get("id"), int)}
    engine_ids = {e["id"] for g in games for e in g.get("game_engines") or [] if isinstance(e.get("id"), int)}
    parts = {
        "companies": lambda: fetch_by_ids(igdb, "companies", "id,name,country,start_date,parent.id,parent.name,logo.image_id,description,websites.url,status.name,changed_company_id.id,changed_company_id.name", company_ids),
        "engines": lambda: fetch_by_ids(igdb, "game_engines", "id,name,description,companies.id,companies.name,platforms.abbreviation,logo.image_id,url", engine_ids),
        "platforms": lambda: igdb.query("platforms", "fields id,name,abbreviation,alternative_name,generation,platform_family.name,platform_type.name,platform_logo.image_id,summary,versions.name,versions.platform_version_release_dates.date; limit 500;"),
        "events": lambda: igdb.query("events", f"fields id,name,description,start_time,end_time,live_stream_url,event_logo.image_id,event_networks.url,games; where start_time > {int(time.time()) - 400 * 86400}; sort start_time asc; limit 500;"),
    }
    for key, fn in parts.items():
        try:
            related[key] = fn()
        except Exception as error:  # noqa: BLE001
            print(f"Game catalog: {key} unavailable ({error})", file=sys.stderr)
    for type_id, name in POPULARITY_TYPES.items():
        try:
            rows = igdb.query("popularity_primitives", f"fields game_id,value; where popularity_type = {type_id}; sort value desc; limit {PAGE};")
            related["popularity"][name] = [[r["game_id"], r["value"]] for r in rows if isinstance(r.get("game_id"), int)]
        except Exception as error:  # noqa: BLE001
            print(f"Game catalog: popularity {name} unavailable ({error})", file=sys.stderr)
    return related


def fetch_time_to_beat(igdb, ids):
    """Seconds to finish: hastily (main story), normally (main plus extras), completely (completionist)."""
    times = {}
    ids = sorted(ids)
    for start in range(0, len(ids), PAGE):
        chunk = ",".join(str(game_id) for game_id in ids[start:start + PAGE])
        for row in igdb.query("game_time_to_beats", f"fields game_id,hastily,normally,completely,count; where game_id = ({chunk}); limit {PAGE};"):
            times[row["game_id"]] = row
    return times


def hours(seconds):
    return round(seconds / 3600, 1) if isinstance(seconds, (int, float)) and seconds > 0 else None


STORE_HOSTS = [
    ("Steam", ("store.steampowered.com",)), ("GOG", ("gog.com", "www.gog.com")), ("Epic", ("store.epicgames.com", "www.epicgames.com")),
    ("PlayStation", ("store.playstation.com",)), ("Xbox", ("www.xbox.com", "xbox.com", "www.microsoft.com", "apps.microsoft.com")),
    ("Nintendo", ("www.nintendo.com", "nintendo.com")), ("itch.io", ("itch.io",)),
]


def store_name(url):
    host = (re.match(r"https://([^/]+)", url or "") or [None, ""])[1].lower()
    for name, hosts in STORE_HOSTS:
        if host in hosts or (name == "itch.io" and host.endswith(".itch.io")):
            return name
    return ""


def extras(game):
    """Game page details: summary, screenshots, trailer, similar games, developer/publisher and store links."""
    out = {}
    summary = re.sub(r"\s+", " ", game.get("summary") or "").strip()
    if summary:
        out["summary"] = summary if len(summary) <= 700 else summary[:697].rsplit(" ", 1)[0] + "…"
    shots = [shot["image_id"] for shot in game.get("screenshots") or [] if re.fullmatch(r"[a-z0-9]+", shot.get("image_id", ""))][:4]
    if shots:
        out["screenshots"] = shots
    video = next((v["video_id"] for v in game.get("videos") or [] if re.fullmatch(r"[A-Za-z0-9_-]{11}", v.get("video_id", ""))), "")
    if video:
        out["video"] = video
    similar = [g for g in game.get("similar_games") or [] if isinstance(g, int)][:8]
    if similar:
        out["similar"] = similar
    companies = game.get("involved_companies") or []
    for key, role in (("developers", "developer"), ("publishers", "publisher")):
        names = sorted({c["company"]["name"] for c in companies if c.get(role) and (c.get("company") or {}).get("name")})[:3]
        if names:
            out[key] = names
    stores = {}
    for site in game.get("websites") or []:
        url = site.get("url", "")
        name = store_name(url)
        if name and name not in stores:
            stores[name] = url
    if stores:
        out["stores"] = stores
    out.update(more(game))
    return out


def names(items, limit=12):
    return [i["name"] for i in items or [] if isinstance(i, dict) and i.get("name")][:limit]


def pairs(items, limit=12):
    return [[i["id"], i["name"]] for i in items or [] if isinstance(i, dict) and isinstance(i.get("id"), int) and i.get("name")][:limit]


def ids(values, limit=40):
    return [v for v in values or [] if isinstance(v, int)][:limit]


PLATFORM_FAMILY = {"PlayStation": "ps", "Xbox": "xb", "Nintendo": "ns", "Sega": "sega", "Linux": "pc"}


def platform_families(game):
    out = set()
    for p in game.get("platforms") or []:
        fam = ((p.get("platform_family") or {}).get("name")) or ""
        abbr = p.get("abbreviation") or p.get("name") or ""
        if fam in PLATFORM_FAMILY:
            out.add(PLATFORM_FAMILY[fam])
        elif abbr in ("PC", "Mac", "Linux", "PC (Microsoft Windows)", "Win"):
            out.add("pc")
        elif abbr in ("iOS", "Android"):
            out.add("mobile")
        elif "Arcade" in abbr:
            out.add("arcade")
        elif re.search(r"PS|PlayStation|PSP|Vita", abbr):
            out.add("ps")
        elif re.search(r"Xbox|XONE|X360|Series", abbr):
            out.add("xb")
        elif re.search(r"Switch|Wii|NES|SNES|N64|NGC|GB|3DS|DS", abbr):
            out.add("ns")
    return sorted(out)


def steam_appid(game):
    for e in game.get("external_games") or []:
        if ((e.get("external_game_source") or {}).get("name")) == "Steam" and str(e.get("uid") or "").isdigit():
            return int(e["uid"])
    return None


def more(game):
    """The extended IGDB fields (absent when the base field set was used)."""
    out = {}
    if game.get("slug"):
        out["slug"] = game["slug"]
    if isinstance(game.get("game_type"), int):
        out["type"] = game["game_type"]
    if isinstance(game.get("parent_game"), int):
        out["parent"] = game["parent_game"]
    for key, field in (("dlcs", "dlcs"), ("expansions", "expansions"), ("remakes", "remakes"), ("remasters", "remasters"), ("standalone", "standalone_expansions")):
        if ids(game.get(field)):
            out[key] = ids(game.get(field))
    alts = []
    for alt in game.get("alternative_names") or []:
        name = (alt.get("name") or "").strip()
        if name and name not in alts and name != game.get("name"):
            alts.append(name)
    if alts:
        out["alt"] = alts[:10]
    series = pairs(([game["franchise"]] if isinstance(game.get("franchise"), dict) else []) + (game.get("franchises") or []), 4)
    if series:
        out["franchises"] = [list(x) for x in dict((p[0], p) for p in series).values()]
    for key, field, limit in (("collections", "collections", 4), ("engines", "game_engines", 4)):
        if pairs(game.get(field), limit):
            out[key] = pairs(game.get(field), limit)
    for key, field, limit in (("themes", "themes", 8), ("perspectives", "player_perspectives", 4), ("modes", "game_modes", 6), ("keywords", "keywords", 15)):
        if names(game.get(field), limit):
            out[key] = names(game.get(field), limit)
    multi = {}
    for m in game.get("multiplayer_modes") or []:
        for field, key in (("onlinemax", "onlineMax"), ("offlinemax", "localMax"), ("onlinecoopmax", "onlineCoopMax"), ("offlinecoopmax", "localCoopMax")):
            if isinstance(m.get(field), int) and m[field] > multi.get(key, 0):
                multi[key] = m[field]
        for field, key in (("campaigncoop", "campaignCoop"), ("splitscreen", "splitscreen"), ("dropin", "dropIn"), ("lancoop", "lanCoop")):
            if m.get(field):
                multi[key] = True
    if multi:
        out["multiplayer"] = multi
    ages = []
    for a in game.get("age_ratings") or []:
        org, rating = (a.get("organization") or {}).get("name"), (a.get("rating_category") or {}).get("rating")
        if org and rating and [org, rating] not in ages:
            ages.append([org, rating])
    if ages:
        out["ages"] = ages[:8]
    langs = {}
    for l in game.get("language_supports") or []:
        name, kind = (l.get("language") or {}).get("name"), (l.get("language_support_type") or {}).get("name")
        if name and kind:
            langs.setdefault(name, set()).add(kind.lower()[:1])  # a(udio) s(ubtitles) i(nterface)
    if langs:
        out["languages"] = [[name, "".join(sorted(kinds))] for name, kinds in sorted(langs.items())][:40]
    releases = []
    for r in sorted(game.get("release_dates") or [], key=lambda r: r.get("date") or 9e12):
        platform = (r.get("platform") or {}).get("abbreviation") or ""
        day = utc_day(r.get("date"))
        human = r.get("human") or ""
        row = [platform, day, human if human and not re.fullmatch(r"[A-Z][a-z]{2} \d{2}, \d{4}", human) else "", (r.get("release_region") or {}).get("region") or "", (r.get("status") or {}).get("name") or ""]
        if row not in releases:
            releases.append(row)
    if releases:
        out["releases"] = releases[:24]
    appid = steam_appid(game)
    if appid:
        out["steam"] = appid
    companies = []
    for c in game.get("involved_companies") or []:
        company = c.get("company") or {}
        if not isinstance(company.get("id"), int) or not company.get("name"):
            continue
        roles = "".join(code for code, field in (("d", "developer"), ("p", "publisher"), ("o", "porting"), ("s", "supporting")) if c.get(field))
        companies.append([company["id"], company["name"], roles])
    if companies:
        out["companies"] = companies[:16]
    art = [a["image_id"] for a in game.get("artworks") or [] if re.fullmatch(r"[a-z0-9]+", a.get("image_id", ""))][:6]
    if art:
        out["artworks"] = art
    shots = [shot["image_id"] for shot in game.get("screenshots") or [] if re.fullmatch(r"[a-z0-9]+", shot.get("image_id", ""))][:8]
    if len(shots) > 4:
        out["screenshots"] = shots
    videos = [[v["video_id"], (v.get("name") or "")[:80]] for v in game.get("videos") or [] if re.fullmatch(r"[A-Za-z0-9_-]{11}", v.get("video_id", ""))][:8]
    if len(videos) > 1 or (videos and videos[0][1]):
        out["videos"] = videos
    if isinstance(game.get("hypes"), int) and game["hypes"]:
        out["hypes"] = game["hypes"]
    story = re.sub(r"\s+", " ", game.get("storyline") or "").strip()
    if story:
        out["storyline"] = story if len(story) <= 1200 else story[:1197].rsplit(" ", 1)[0] + "…"
    families = platform_families(game)
    if families:
        out["families"] = families
    return out


def build(games, times, popularity=None):
    index, shards = [], defaultdict(dict)
    visits = {gid: rank for rank, (gid, _v) in enumerate((popularity or {}).get("visits", []), 1)}
    for game in games:
        name = (game.get("name") or "").strip()
        if not name:
            continue
        released = game.get("first_release_date")
        date = utc_day(released)
        cover = (game.get("cover") or {}).get("image_id", "")
        row = [game["id"], name, int(date[:4]) if date else None, cover]
        extra = more(game)
        series = (extra.get("franchises") or extra.get("collections") or [[None]])[0][0]
        row += [extra.get("type", 0), visits.get(game["id"]), " ".join(extra.get("families", [])), extra.get("steam"), series]
        index.append(row)
        ttb = times.get(game["id"]) or {}
        detail = {
            "name": name, "released": date, "cover": cover,
            "platforms": sorted({p.get("abbreviation") or p.get("name") for p in game.get("platforms") or [] if p.get("abbreviation") or p.get("name")}),
            "genres": sorted({g["name"] for g in game.get("genres") or [] if g.get("name")}),
            "url": game.get("url", ""),
        }
        detail.update(extras(game))
        if isinstance(game.get("aggregated_rating"), (int, float)) and game.get("aggregated_rating_count"):
            detail["criticScore"] = round(game["aggregated_rating"])
            detail["criticCount"] = game["aggregated_rating_count"]
        if isinstance(game.get("total_rating"), (int, float)) and game.get("total_rating_count"):
            detail["rating"] = round(game["total_rating"])
            detail["ratingCount"] = game["total_rating_count"]
        beat = {key: hours(ttb.get(field)) for key, field in (("main", "hastily"), ("extra", "normally"), ("complete", "completely"))}
        if any(beat.values()):
            detail["timeToBeat"] = {key: value for key, value in beat.items() if value} | {"submissions": ttb.get("count", 0)}
        shards[game["id"] % SHARDS][str(game["id"])] = detail
    index.sort(key=lambda row: row[1].casefold())
    return index, shards


def related_outputs(index, shards, related):
    """companies.json, engines.json, franchises.json, events.json and popularity.json from the catalog and IGDB."""
    details = {int(gid): d for shard in shards.values() for gid, d in shard.items()}
    developed, published, by_engine, series = defaultdict(list), defaultdict(list), defaultdict(list), {}
    for gid, d in details.items():
        for cid, _name, roles in d.get("companies", []):
            if "d" in roles:
                developed[cid].append(gid)
            if "p" in roles:
                published[cid].append(gid)
        for eid, _name in d.get("engines", []):
            by_engine[eid].append(gid)
        for sid, name in d.get("franchises", []) + d.get("collections", []):
            group = series.setdefault(sid, {"id": sid, "name": name, "games": []})
            if gid not in group["games"]:
                group["games"].append(gid)
    date_of = lambda gid: details.get(gid, {}).get("released") or "9999"
    companies = {}
    for c in related.get("companies", []):
        if not isinstance(c.get("id"), int):
            continue
        cid = c["id"]
        desc = re.sub(r"\s+", " ", c.get("description") or "").strip()
        companies[str(cid)] = {
            "name": c.get("name", ""), "country": c.get("country"), "founded": utc_day(c.get("start_date")),
            "parent": [c["parent"]["id"], c["parent"].get("name", "")] if isinstance((c.get("parent") or {}).get("id"), int) else None,
            "renamedTo": [c["changed_company_id"]["id"], c["changed_company_id"].get("name", "")] if isinstance((c.get("changed_company_id") or {}).get("id"), int) else None,
            "logo": (c.get("logo") or {}).get("image_id", ""), "status": (c.get("status") or {}).get("name", ""),
            "about": desc if len(desc) <= 900 else desc[:897].rsplit(" ", 1)[0] + "…",
            "site": next((w["url"] for w in c.get("websites") or [] if str(w.get("url", "")).startswith("http")), ""),
            "developed": sorted(developed.get(cid, []), key=date_of), "published": sorted(published.get(cid, []), key=date_of),
        }
    for cid in set(developed) | set(published):  # companies IGDB didn't return still get their catalog games
        if str(cid) not in companies:
            name = next((n for d in details.values() for i, n, _r in d.get("companies", []) if i == cid), "")
            companies[str(cid)] = {"name": name, "developed": sorted(developed.get(cid, []), key=date_of), "published": sorted(published.get(cid, []), key=date_of)}
    subsidiaries = defaultdict(list)
    for cid, c in companies.items():
        if c.get("parent"):
            subsidiaries[str(c["parent"][0])].append(int(cid))
    for cid, kids in subsidiaries.items():
        if cid in companies:
            companies[cid]["subsidiaries"] = sorted(kids)
    engines = {}
    for e in related.get("engines", []):
        if isinstance(e.get("id"), int):
            desc = re.sub(r"\s+", " ", e.get("description") or "").strip()
            engines[str(e["id"])] = {"name": e.get("name", ""), "about": desc[:900], "companies": pairs(e.get("companies"), 8),
                                     "platforms": sorted({p.get("abbreviation") for p in e.get("platforms") or [] if p.get("abbreviation")}),
                                     "logo": (e.get("logo") or {}).get("image_id", ""), "games": sorted(by_engine.get(e["id"], []), key=date_of)}
    for eid, games in by_engine.items():
        if str(eid) not in engines:
            name = next((n for d in details.values() for i, n in d.get("engines", []) if i == eid), "")
            engines[str(eid)] = {"name": name, "games": sorted(games, key=date_of)}
    franchises = sorted(({**g, "games": sorted(g["games"], key=date_of)} for g in series.values() if len(g["games"]) >= 2), key=lambda g: -len(g["games"]))
    events = []
    for ev in related.get("events", []):
        if not utc_iso(ev.get("start_time")) or not ev.get("name"):
            continue
        events.append({"id": ev["id"], "name": ev["name"], "start": utc_iso(ev["start_time"]),
                       "end": utc_iso(ev.get("end_time")),
                       "about": (ev.get("description") or "")[:500], "stream": ev.get("live_stream_url") or "", "logo": (ev.get("event_logo") or {}).get("image_id", ""),
                       "links": [n["url"] for n in ev.get("event_networks") or [] if str(n.get("url", "")).startswith("https://")][:4],
                       "games": [g for g in ev.get("games") or [] if g in details][:60]})
    platforms = []
    counts = defaultdict(int)
    for d in details.values():
        for name in d.get("platforms", []):
            counts[name] += 1
    for pl in related.get("platforms", []):
        if not pl.get("name"):
            continue
        dates = sorted(d for d in (utc_day(r.get("date")) for v in pl.get("versions") or [] for r in v.get("platform_version_release_dates") or []) if d)
        platforms.append({"id": pl["id"], "name": pl["name"], "abbr": pl.get("abbreviation") or "", "generation": pl.get("generation"), "family": (pl.get("platform_family") or {}).get("name", ""),
                          "type": (pl.get("platform_type") or {}).get("name", ""), "logo": (pl.get("platform_logo") or {}).get("image_id", ""), "released": dates[0] if dates else "",
                          "about": (pl.get("summary") or "")[:600], "games": counts.get(pl.get("abbreviation") or "", 0) + (counts.get(pl["name"], 0) if pl["name"] != pl.get("abbreviation") else 0)})
    platforms.sort(key=lambda p: (p["released"] or "9999", p["name"]))
    return {"companies": companies, "engines": engines, "franchises": franchises, "events": events, "popularity": related.get("popularity", {}), "platforms": platforms}


def facets(shards):
    """facets.json: compact per-game filter data (dictionary-coded) so the database can filter all games at once:
    [id, genres, themes, perspectives, modes, engines, developers, publishers, critic, rating, ttbMain, keywords]."""
    dicts = {key: {} for key in ("genres", "themes", "perspectives", "modes", "keywords")}
    code = lambda key, values: [dicts[key].setdefault(v, len(dicts[key])) for v in values]
    rows = []
    for shard in shards.values():
        for gid, d in shard.items():
            rows.append([int(gid), code("genres", d.get("genres", [])), code("themes", d.get("themes", [])), code("perspectives", d.get("perspectives", [])),
                         code("modes", d.get("modes", [])), [e[0] for e in d.get("engines", [])], [c[0] for c in d.get("companies", []) if "d" in c[2]],
                         [c[0] for c in d.get("companies", []) if "p" in c[2]], d.get("criticScore"), d.get("rating"), (d.get("timeToBeat") or {}).get("main"),
                         code("keywords", d.get("keywords", [])[:8]), [a for a in d.get("alt", []) if len(a) <= 60][:3]])
    rows.sort()
    return {key: list(values) for key, values in dicts.items()} | {"rows": rows}


def write_related(outputs, now):
    for name, value in outputs.items():
        if not value:
            continue  # keep the previous file when a part came back empty
        (OUTPUT / f"{name}.json").write_text(json.dumps({"generatedAt": now, "source": "IGDB", name: value}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def write(index, shards, now):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    meta = {"generatedAt": now, "count": len(index), "shards": SHARDS, "source": "IGDB", "sourceUrl": "https://www.igdb.com/"}
    (OUTPUT / "index.json").write_text(json.dumps({**meta, "games": index}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    for shard in range(SHARDS):
        (OUTPUT / f"details-{shard:02d}.json").write_text(json.dumps(shards.get(shard, {}), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def main():
    client_id = os.environ.get("TWITCH_CLIENT_ID", "").strip()
    secret = os.environ.get("TWITCH_CLIENT_SECRET", "").strip()
    access_token = os.environ.get("IGDB_ACCESS_TOKEN", "").strip()  # optional: a ready-made app token instead of the secret
    if not client_id or not (secret or access_token):
        print("Game catalog skipped: set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET to build it.")
        return
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    try:
        igdb = Igdb(client_id, access_token or token(client_id, secret))
        games = fetch_games(igdb)
        if len(games) < 1000:
            raise ValueError(f"only {len(games)} games returned")
        times = fetch_time_to_beat(igdb, [game["id"] for game in games])
        related = fetch_related(igdb, games)
        index, shards = build(games, times, related.get("popularity"))
    except Exception as error:
        print(f"Game catalog refresh failed; keeping the previous catalog: {error}", file=sys.stderr)
        return
    write(index, shards, now)
    try:
        outputs = related_outputs(index, shards, related)
        outputs["facets"] = facets(shards)
    except Exception as error:  # noqa: BLE001 - the catalog itself is already written
        print(f"Game catalog extras failed: {error}", file=sys.stderr)
        return
    write_related(outputs, now)
    print(f"Game catalog extras: {len(outputs['companies'])} companies, {len(outputs['engines'])} engines, {len(outputs['franchises'])} franchises, "
          f"{len(outputs['events'])} events, {len(outputs['platforms'])} platforms, popularity lists {sorted(outputs['popularity'])}")
    print(f"Game catalog: {len(index)} games, {sum(1 for shard in shards.values() for game in shard.values() if 'timeToBeat' in game)} with time to beat")


if __name__ == "__main__":
    main()
