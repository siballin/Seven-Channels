#!/usr/bin/env python3
"""Build the anime hub data (data/anime/) from free, documented sources.

Sources:
- AniList GraphQL API (https://anilist.co, free for non-commercial use): anime and manga records (titles in romaji,
  English and Japanese, synonyms, format, status, season, dates, episodes, chapters, volumes, genres, tags with spoiler
  flags, source material, studios with the animation-studio flag, relations, scores, popularity, rankings, trailers,
  cover and banner image URLs, streaming episode titles, external and streaming links, airing schedule), staff with
  their credited roles (including episode-specific credits such as "Key Animation (ep 5)"), characters and their voice
  actors by language. Scores are AniList's and are labelled as such; nothing is mixed with other providers.
- AnimeThemes API (https://animethemes.moe): opening and ending themes with song titles, artists, sequence and episode
  ranges, linked to animethemes.moe. Skipped when the API is unavailable (the page then asks it live).
- Wikidata SPARQL (CC0): crosswalk from AniList ids to TMDB movie/TV, IGDB and MusicBrainz ids (anime films share the
  Movies channel's TMDB records; composers and performers resolve to the shared music database), and studio founding
  dates. Only documented links are used; nothing is matched by name.

AniList runs a reduced rate limit, so requests are paced (~28 a minute), retried after 429 with its Retry-After, and the
run spends a request budget. Everything fetched is kept in .cache/anime (actions/cache), so coverage grows day by day:
catalog pages first, then details (staff and characters) for the most popular titles, newest seasons first.

Output (data/anime/):
- index.json          anime and manga rows for the directory, seasons, search; plus studios
- people.json         staff and voice-actor rows (search, directory)
- characters.json     character rows (search, encyclopedia)
- media/<xx>.json     details by AniList id (xx = id mod 256 in hex)
- people/<xx>.json    a person's credits (staff roles, voice roles)
- chars/<xx>.json     character details; descriptions keep AniList's ~!spoiler!~ markers for the page to hide
- franchises.json     connected titles from AniList relations, with release order
- schedule.json       episodes airing in the next 14 days (AniList airing times)
- themes.json         openings and endings (AnimeThemes)
- crosswalk.json      Wikidata links: TMDB, IGDB, MusicBrainz, Wikidata ids
- graph.json          weighted edges: director-studio, staff co-credits, composer-director, voice co-casts
- meta.json           sources, licences, coverage, generatedAt

Usage: python3 scripts/build_anime.py [--offline] [--budget N] [--seconds N]
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "anime"
CACHE = ROOT / ".cache" / "anime"
ANILIST = "https://graphql.anilist.co"
ANIMETHEMES = "https://api.animethemes.moe"
SPARQL = "https://query.wikidata.org/sparql"
USER_AGENT = "SevenChannels/1.0 (personal static site; anime hub; https://github.com/siballin/Seven-Channels)"
SPACING = float(os.environ.get("ANIME_SPACING", "2.15"))
MAX_PAGES = 100   # AniList refuses pages past the 5,000th entry of a query
ANIME_PAGES = min(MAX_PAGES, int(os.environ.get("ANIME_CATALOG_PAGES", "100")))   # 50 per page, by popularity
MANGA_PAGES = min(MAX_PAGES, int(os.environ.get("ANIME_MANGA_PAGES", "60")))
EXTRA_STAFF_TOP = int(os.environ.get("ANIME_EXTRA_STAFF_TOP", "300"))  # most popular titles get full staff lists
DETAIL_REFRESH_DAYS = 45
CATALOG_REFRESH_HOURS = 20

MEDIA_FIELDS = """id idMal type format status season seasonYear episodes duration chapters volumes countryOfOrigin source isAdult
  title { romaji english native } synonyms startDate { year month day } endDate { year month day }
  coverImage { extraLarge large color } bannerImage genres tags { id name rank isMediaSpoiler isGeneralSpoiler category }
  averageScore meanScore popularity favourites trending siteUrl trailer { id site }
  studios { edges { isMain node { id name isAnimationStudio } } }
  nextAiringEpisode { airingAt episode }
  relations { edges { relationType node { id type format } } }"""
DETAIL_FIELDS = """id description(asHtml: false) rankings { rank type allTime season year context }
  externalLinks { site url type language } streamingEpisodes { title thumbnail url site }
  staff(perPage: 50, page: $staffPage, sort: RELEVANCE) { pageInfo { hasNextPage } edges { role node { id name { full native alternative } image { medium } primaryOccupations } } }
  characters(perPage: 25, sort: [ROLE, RELEVANCE]) { edges { role node { id name { full native alternative } image { medium } description gender favourites }
    voiceActorRoles { roleNotes voiceActor { id name { full native } image { medium } languageV2 } } } }
  recommendations(perPage: 12, sort: RATING_DESC) { nodes { rating mediaRecommendation { id } } }
  stats { scoreDistribution { score amount } statusDistribution { status amount } }
  airingSchedule(perPage: 50) { nodes { airingAt episode } }"""
STAFF_PAGE_FIELDS = """id staff(perPage: 50, page: $staffPage, sort: RELEVANCE) { pageInfo { hasNextPage } edges { role node { id name { full native alternative } image { medium } primaryOccupations } } }"""


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def hours_since(stamp):
    try:
        return (datetime.now(timezone.utc) - datetime.fromisoformat(stamp)).total_seconds() / 3600
    except (TypeError, ValueError):
        return 1e9


def shard_of(identifier):
    return f"{int(identifier) % 256:02x}"


def fuzzy_date(value):
    """AniList {year, month, day} -> 'YYYY-MM-DD', 'YYYY-MM' or 'YYYY' (or '')."""
    if not value or not value.get("year"):
        return ""
    parts = [f"{value['year']:04d}"]
    if value.get("month"):
        parts.append(f"{value['month']:02d}")
        if value.get("day"):
            parts.append(f"{value['day']:02d}")
    return "-".join(parts)


ROLE_GROUPS = [
    ("director", re.compile(r"^(chief |series )?director\b|^director\b", re.I)),
    ("episodeDirector", re.compile(r"episode director|unit director", re.I)),
    ("storyboard", re.compile(r"storyboard", re.I)),
    ("composition", re.compile(r"series composition|script|screenplay|scenario", re.I)),
    ("original", re.compile(r"original (creator|story|work)|original character design|^original", re.I)),
    ("characterDesign", re.compile(r"character design", re.I)),
    ("animationDirector", re.compile(r"animation director|chief animation", re.I)),
    ("keyAnimation", re.compile(r"key animation|2nd key", re.I)),
    ("artDirector", re.compile(r"art director|art design|background art", re.I)),
    ("photography", re.compile(r"director of photography|photography|compositing|cg director", re.I)),
    ("music", re.compile(r"^music\b|composer|insert song|theme song|music director|music producer", re.I)),
    ("sound", re.compile(r"sound director|sound effects|sound", re.I)),
    ("editing", re.compile(r"^edit", re.I)),
    ("producer", re.compile(r"producer", re.I)),
]


def role_group(role):
    """'Key Animation (eps 5, 12)' -> 'keyAnimation'; music roles (incl. theme song performance) -> 'music'."""
    text = str(role or "")
    for name, pattern in ROLE_GROUPS:
        if pattern.search(text):
            return name
    return "other"


def role_episodes(role):
    """Episode numbers named in a role string: 'Key Animation (eps 1, 3-5)' -> [1, 3, 4, 5]."""
    match = re.search(r"\(eps?\s*([^)]*)\)", str(role or ""), re.I)
    if not match:
        return []
    out = []
    for part in re.split(r"[,\s]+", match.group(1)):
        span = re.match(r"^(\d+)-(\d+)$", part)
        if span:
            a, b = int(span.group(1)), int(span.group(2))
            if 0 < a <= b and b - a < 200:
                out.extend(range(a, b + 1))
        elif part.isdigit():
            out.append(int(part))
    return sorted(set(out))


class Budget(Exception):
    pass


class Client:
    def __init__(self, budget, seconds, offline=False):
        self.budget = budget
        self.deadline = time.monotonic() + seconds
        self.used = 0
        self.last = 0.0
        self.offline = offline

    def left(self):
        return 0 if self.offline else max(0, self.budget - self.used)

    def _pace(self):
        wait = self.last + SPACING - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        self.last = time.monotonic()

    def gql(self, query, variables):
        if self.offline or self.used >= self.budget or time.monotonic() > self.deadline:
            raise Budget()
        body = json.dumps({"query": query, "variables": variables}).encode()
        for attempt in range(6):
            self._pace()
            self.used += 1
            try:
                req = Request(ANILIST, data=body, headers={"User-Agent": USER_AGENT, "Content-Type": "application/json", "Accept": "application/json"})
                with urlopen(req, timeout=60) as response:
                    data = json.loads(response.read().decode("utf-8"))
                if data.get("errors") and not data.get("data"):
                    message = data["errors"][0].get("message", "")
                    if "Not Found" in message:
                        return None
                    raise RuntimeError(f"AniList error: {message}")
                return data.get("data")
            except HTTPError as error:
                if error.code == 404:
                    return None
                if error.code == 400:
                    try:
                        detail = json.loads(error.read().decode("utf-8"))
                        message = "; ".join(e.get("message", "") for e in detail.get("errors", []))
                    except (ValueError, OSError):
                        message = ""
                    raise RuntimeError(f"AniList rejected the query (400): {message or 'no detail'}") from None
                if error.code in (429, 500, 502, 503, 504) and attempt < 5:
                    retry = error.headers.get("Retry-After")
                    time.sleep(min(90, int(retry) + 1 if retry and retry.isdigit() else 10 * (attempt + 1)))
                    continue
                raise
            except (URLError, TimeoutError, OSError):
                if attempt == 5:
                    raise
                time.sleep(5 * (attempt + 1))
        return None

    def get(self, url, accept="application/json", tries=4):
        if self.offline:
            raise Budget()
        for attempt in range(tries):
            self._pace()
            try:
                with urlopen(Request(url, headers={"User-Agent": USER_AGENT, "Accept": accept}), timeout=90) as response:
                    return json.loads(response.read().decode("utf-8"))
            except HTTPError as error:
                if error.code in (429, 500, 502, 503, 504) and attempt < tries - 1:
                    time.sleep(15 * (attempt + 1))
                    continue
                raise
            except (URLError, TimeoutError, OSError):
                if attempt == tries - 1:
                    raise
                time.sleep(10)
        return None


# ---------- cache ----------

def cache_read(name):
    try:
        return json.loads((CACHE / f"{name}.json").read_text())
    except (OSError, ValueError):
        return None


def cache_write(name, value):
    path = CACHE / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")))


# ---------- parsing ----------

def slim_media(m):
    """An AniList media record (catalog fields) -> compact dict."""
    studios = []
    for edge in (m.get("studios") or {}).get("edges") or []:
        node = edge.get("node") or {}
        if node.get("id"):
            studios.append([node["id"], node.get("name", ""), 1 if node.get("isAnimationStudio") else 0, 1 if edge.get("isMain") else 0])
    title = m.get("title") or {}
    cover = m.get("coverImage") or {}
    return {
        "id": m["id"], "mal": m.get("idMal"), "type": m.get("type"), "format": m.get("format"), "status": m.get("status"),
        "season": m.get("season"), "year": m.get("seasonYear") or (m.get("startDate") or {}).get("year"),
        "episodes": m.get("episodes"), "duration": m.get("duration"), "chapters": m.get("chapters"), "volumes": m.get("volumes"),
        "country": m.get("countryOfOrigin"), "source": m.get("source"), "adult": bool(m.get("isAdult")),
        "romaji": title.get("romaji") or "", "english": title.get("english") or "", "native": title.get("native") or "",
        "synonyms": [s for s in (m.get("synonyms") or []) if s][:8], "start": fuzzy_date(m.get("startDate")), "end": fuzzy_date(m.get("endDate")),
        "cover": cover.get("large") or cover.get("extraLarge") or "", "coverXL": cover.get("extraLarge") or "", "color": cover.get("color") or "",
        "banner": m.get("bannerImage") or "", "genres": m.get("genres") or [],
        "tags": [[t["name"], t.get("rank") or 0, 1 if (t.get("isMediaSpoiler") or t.get("isGeneralSpoiler")) else 0, t.get("category") or ""] for t in m.get("tags") or [] if t.get("name")],
        "score": m.get("averageScore"), "mean": m.get("meanScore"), "popularity": m.get("popularity") or 0, "favourites": m.get("favourites") or 0,
        "trending": m.get("trending") or 0, "trailer": (m.get("trailer") or {}).get("id") if (m.get("trailer") or {}).get("site") == "youtube" else "",
        "studios": studios, "next": [(m.get("nextAiringEpisode") or {}).get("airingAt"), (m.get("nextAiringEpisode") or {}).get("episode")] if m.get("nextAiringEpisode") else None,
        "relations": [[e.get("relationType"), (e.get("node") or {}).get("id"), (e.get("node") or {}).get("type"), (e.get("node") or {}).get("format")]
                      for e in (m.get("relations") or {}).get("edges") or [] if (e.get("node") or {}).get("id")],
    }


def slim_detail(d):
    """Detail fields (staff, characters, links...) -> compact dict; people and characters returned separately."""
    people, characters = {}, {}
    staff = []
    for edge in (d.get("staff") or {}).get("edges") or []:
        node = edge.get("node") or {}
        if not node.get("id"):
            continue
        people[node["id"]] = person_row(node)
        staff.append([node["id"], edge.get("role") or ""])
    cast = []
    for edge in (d.get("characters") or {}).get("edges") or []:
        node = edge.get("node") or {}
        if not node.get("id"):
            continue
        name = node.get("name") or {}
        characters[node["id"]] = {"id": node["id"], "n": name.get("full") or "", "native": name.get("native") or "", "alt": [a for a in name.get("alternative") or [] if a][:5],
                                  "img": (node.get("image") or {}).get("medium") or "", "desc": (node.get("description") or "")[:4000], "gender": node.get("gender") or "",
                                  "fav": node.get("favourites") or 0}
        voices = []
        for role in edge.get("voiceActorRoles") or node.get("voiceActorRoles") or []:
            va = role.get("voiceActor") or {}
            if va.get("id"):
                people.setdefault(va["id"], person_row(va))
                people[va["id"]]["lang"] = va.get("languageV2") or people[va["id"]].get("lang", "")
                voices.append([va["id"], va.get("languageV2") or "", role.get("roleNotes") or ""])
        cast.append([node["id"], edge.get("role") or "", voices])
    detail = {
        "id": d["id"], "desc": (d.get("description") or "")[:6000],
        "rankings": [[r.get("rank"), r.get("type"), 1 if r.get("allTime") else 0, r.get("season"), r.get("year"), r.get("context")] for r in d.get("rankings") or []][:8],
        "links": [[l.get("site"), l.get("url"), l.get("type"), l.get("language")] for l in d.get("externalLinks") or [] if l.get("url")],
        "episodes": [[e.get("title") or "", e.get("thumbnail") or "", e.get("url") or "", e.get("site") or ""] for e in d.get("streamingEpisodes") or []][:400],
        "staff": staff, "staffMore": bool(((d.get("staff") or {}).get("pageInfo") or {}).get("hasNextPage")),
        "cast": cast,
        "recs": [[(n.get("mediaRecommendation") or {}).get("id"), n.get("rating") or 0] for n in (d.get("recommendations") or {}).get("nodes") or [] if n.get("mediaRecommendation")],
        "scores": [[s.get("score"), s.get("amount")] for s in ((d.get("stats") or {}).get("scoreDistribution") or [])],
        "statuses": [[s.get("status"), s.get("amount")] for s in ((d.get("stats") or {}).get("statusDistribution") or [])],
        "airing": [[n.get("airingAt"), n.get("episode")] for n in (d.get("airingSchedule") or {}).get("nodes") or []],
    }
    return detail, people, characters


def person_row(node):
    name = node.get("name") or {}
    return {"id": node["id"], "n": name.get("full") or "", "native": name.get("native") or "", "alt": [a for a in name.get("alternative") or [] if a][:5],
            "img": (node.get("image") or {}).get("medium") or "", "occ": node.get("primaryOccupations") or [], "lang": node.get("languageV2") or ""}


def parse_themes(data):
    """AnimeThemes /anime response -> {anilistId: [{type, seq, song, artists, episodes, video}]}."""
    out = {}
    for anime in (data or {}).get("anime") or []:
        ids = [int(r["external_id"]) for r in anime.get("resources") or [] if str(r.get("site", "")).lower() == "anilist" and str(r.get("external_id", "")).isdigit()]
        if not ids:
            continue
        themes = []
        for theme in anime.get("animethemes") or []:
            song = theme.get("song") or {}
            entries = theme.get("animethemeentries") or []
            first = entries[0] if entries else {}
            video = ""
            for entry in entries:
                for v in entry.get("videos") or []:
                    if v.get("basename"):
                        video = f"https://animethemes.moe/video/{v['basename']}"
                        break
                if video:
                    break
            themes.append({"type": theme.get("type") or "", "seq": theme.get("sequence") or 1, "song": song.get("title") or "",
                           "artists": [[a.get("name") or "", (a.get("artistsong") or {}).get("as") or ""] for a in song.get("artists") or []],
                           "episodes": first.get("episodes") or "", "spoiler": bool(first.get("spoiler")), "nsfw": bool(first.get("nsfw")),
                           "slug": theme.get("slug") or "", "video": video})
        for aid in ids:
            out[aid] = themes
    return out


def sparql_rows(data):
    return [{k: v.get("value", "") for k, v in row.items()} for row in ((data or {}).get("results") or {}).get("bindings") or []]


def build_franchises(media):
    """Connected components over anime/manga relations (excluding loose links like CHARACTER/OTHER), release-ordered."""
    strong = {"PREQUEL", "SEQUEL", "PARENT", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY", "COMPILATION", "CONTAINS", "SOURCE", "ADAPTATION"}
    adjacency = defaultdict(set)
    edges = []
    for m in media.values():
        for rel, other, _type, _fmt in m.get("relations") or []:
            if rel in strong and other in media:
                adjacency[m["id"]].add(other)
                adjacency[other].add(m["id"])
                edges.append([m["id"], other, rel])
    seen, groups = set(), []
    for start in sorted(adjacency):
        if start in seen:
            continue
        stack, comp = [start], []
        while stack:
            node = stack.pop()
            if node in seen:
                continue
            seen.add(node)
            comp.append(node)
            stack.extend(adjacency[node] - seen)
        if len(comp) < 2:
            continue
        ordered = sorted(comp, key=lambda i: (media[i].get("start") or "9999", i))
        anime = [i for i in ordered if media[i].get("type") == "ANIME"]
        root = max(anime or ordered, key=lambda i: media[i].get("popularity") or 0)
        title = media[root].get("english") or media[root].get("romaji")
        groups.append({"id": root, "title": title, "members": ordered, "edges": [e for e in edges if e[0] in comp]})
    return sorted(groups, key=lambda g: -sum(media[i].get("popularity") or 0 for i in g["members"]))


# ---------- fetching ----------

def fetch_catalog(client, kind, pages, log):
    """Popularity-ordered catalog pages (cached; refreshed when older than CATALOG_REFRESH_HOURS)."""
    rows = {}
    query = "query ($page: Int, $type: MediaType) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(type: $type, sort: POPULARITY_DESC, isAdult: false) { " + MEDIA_FIELDS + " } } }"
    for page in range(1, min(pages, MAX_PAGES) + 1):
        name = f"catalog-{kind}-{page}"
        cached = cache_read(name)
        if cached and hours_since(cached.get("at")) < CATALOG_REFRESH_HOURS:
            for m in cached["media"]:
                rows[m["id"]] = m
            continue
        try:
            data = client.gql(query, {"page": page, "type": kind})
        except Budget:
            if cached:
                for m in cached["media"]:
                    rows[m["id"]] = m
            continue
        media = [slim_media(m) for m in ((data or {}).get("Page") or {}).get("media") or []]
        cache_write(name, {"at": now_iso(), "media": media})
        log["catalog"] += 1
        for m in media:
            rows[m["id"]] = m
        if not ((data or {}).get("Page") or {}).get("pageInfo", {}).get("hasNextPage"):
            break
    return rows


def fetch_seasons(client, log):
    """Every anime of the last three years and the next two seasons (season browser), cached per season."""
    rows = {}
    seasons = ["WINTER", "SPRING", "SUMMER", "FALL"]
    now = datetime.now(timezone.utc)
    index = now.year * 4 + (now.month - 1) // 3
    query = "query ($page: Int, $season: MediaSeason, $year: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(type: ANIME, season: $season, seasonYear: $year, isAdult: false, sort: POPULARITY_DESC) { " + MEDIA_FIELDS + " } } }"
    for i in range(index + 2, index - 12, -1):
        year, season = divmod(i, 4)
        name = f"season-{year}-{seasons[season]}"
        cached = cache_read(name)
        current = i >= index - 1
        if cached and (not current or hours_since(cached.get("at")) < CATALOG_REFRESH_HOURS):
            for m in cached["media"]:
                rows[m["id"]] = m
            continue
        media = []
        try:
            for page in range(1, 6):
                data = client.gql(query, {"page": page, "season": seasons[season], "year": year})
                media += [slim_media(m) for m in ((data or {}).get("Page") or {}).get("media") or []]
                if not ((data or {}).get("Page") or {}).get("pageInfo", {}).get("hasNextPage"):
                    break
        except Budget:
            # A season cut short by the budget isn't cached as complete; the previous copy (if any) is used instead.
            for m in (cached or {}).get("media") or []:
                rows[m["id"]] = m
            continue
        cache_write(name, {"at": now_iso(), "media": media})
        log["seasons"] += 1
        for m in media:
            rows[m["id"]] = m
    return rows


def fetch_details(client, media, log):
    """Staff, characters, links and stats per title: airing and newest first, then by popularity; refreshed every 45 days
    (airing titles weekly). The most popular titles also get their full staff list (episode credits)."""
    query = "query ($id: Int, $staffPage: Int) { Media(id: $id) { " + DETAIL_FIELDS + " } }"
    staff_query = "query ($id: Int, $staffPage: Int) { Media(id: $id) { " + STAFF_PAGE_FIELDS + " } }"
    anime = [m for m in media.values() if m["type"] == "ANIME"]
    by_pop = sorted(anime, key=lambda m: -(m.get("popularity") or 0))
    top_ids = {m["id"] for m in by_pop[:EXTRA_STAFF_TOP]}
    order = sorted(anime, key=lambda m: (0 if m.get("status") == "RELEASING" else 1, -(m.get("popularity") or 0)))
    order += sorted([m for m in media.values() if m["type"] == "MANGA"], key=lambda m: -(m.get("popularity") or 0))[:400]
    try:
        for m in order:
            cached = cache_read(f"detail-{m['id']}")
            max_age = 7 * 24 if m.get("status") == "RELEASING" else DETAIL_REFRESH_DAYS * 24
            if cached and hours_since(cached.get("at")) < max_age:
                continue
            data = client.gql(query, {"id": m["id"], "staffPage": 1})
            if not data or not data.get("Media"):
                continue
            detail, people, characters = slim_detail(data["Media"])
            page = 2
            while detail["staffMore"] and m["id"] in top_ids and page <= 6:
                more = client.gql(staff_query, {"id": m["id"], "staffPage": page})
                extra, more_people, _ = slim_detail({"id": m["id"], **(more or {}).get("Media", {})})
                detail["staff"] += extra["staff"]
                people.update(more_people)
                detail["staffMore"] = extra["staffMore"]
                page += 1
            cache_write(f"detail-{m['id']}", {"at": now_iso(), "detail": detail, "people": people, "characters": characters})
            log["details"] += 1
    except Budget:
        pass


def fetch_schedule(client, log):
    start = int(time.time())
    query = "query ($from: Int, $to: Int, $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) { airingAt episode media { id isAdult } } } }"
    rows = []
    try:
        for page in range(1, 12):
            data = client.gql(query, {"from": start, "to": start + 14 * 86400, "page": page})
            items = ((data or {}).get("Page") or {}).get("airingSchedules") or []
            rows += [[i["media"]["id"], i["airingAt"], i["episode"]] for i in items if i.get("media") and not i["media"].get("isAdult")]
            if not ((data or {}).get("Page") or {}).get("pageInfo", {}).get("hasNextPage"):
                break
        cache_write("schedule", {"at": now_iso(), "rows": rows})
        log["schedule"] += 1
    except Budget:
        pass
    cached = cache_read("schedule")
    return (cached or {}).get("rows", rows)


def fetch_themes(client, ids, log):
    """AnimeThemes for the given AniList ids, 25 per request; cached; skipped politely if the API is unavailable."""
    themes = cache_read("themes") or {"at": "", "map": {}}
    known = themes["map"]
    if hours_since(themes.get("at")) < 72 and known:
        todo = [i for i in ids if str(i) not in known][:1000]
    else:
        todo = list(ids)[:3000]
    fetched = 0
    for start in range(0, len(todo), 25):
        chunk = todo[start:start + 25]
        url = f"{ANIMETHEMES}/anime?" + urlencode({"filter[has]": "resources", "filter[site]": "AniList", "filter[external_id]": ",".join(map(str, chunk)),
                                                   "include": "animethemes.animethemeentries.videos,animethemes.song.artists,resources", "page[size]": "25"})
        try:
            data = client.get(url, tries=3)
        except Budget:
            break
        except (HTTPError, URLError, TimeoutError, OSError) as error:
            print(f"anime: AnimeThemes unavailable ({error}); keeping {len(known)} cached entries", file=sys.stderr)
            break
        parsed = parse_themes(data)
        for aid in chunk:
            known[str(aid)] = parsed.get(aid, [])
        fetched += 1
    if fetched:
        themes = {"at": now_iso(), "map": known}
        cache_write("themes", themes)
        log["themes"] += fetched
    return {int(k): v for k, v in known.items() if v}


def fetch_crosswalk(client, log):
    cached = cache_read("crosswalk")
    if cached and hours_since(cached.get("at")) < 24 * 6:
        return cached
    out = {"at": now_iso(), "media": {}, "staff": {}, "studios": {}}
    queries = {
        "media": """SELECT ?item ?anilist ?tmdbMovie ?tmdbTv ?igdb ?mbrg WHERE { ?item wdt:P8729 ?anilist .
          OPTIONAL { ?item wdt:P4947 ?tmdbMovie } OPTIONAL { ?item wdt:P4983 ?tmdbTv } OPTIONAL { ?item wdt:P5794 ?igdb } OPTIONAL { ?item wdt:P436 ?mbrg } }""",
        "staff": """SELECT ?item ?anilist ?mb WHERE { ?item wdt:P11227 ?anilist . OPTIONAL { ?item wdt:P434 ?mb } }""",
        "studios": """SELECT ?item ?anilist ?founded ?website WHERE { ?item wdt:P15095 ?anilist . OPTIONAL { ?item wdt:P571 ?founded } OPTIONAL { ?item wdt:P856 ?website } }""",
    }
    try:
        for key, query in queries.items():
            data = client.get(f"{SPARQL}?" + urlencode({"query": query, "format": "json"}), accept="application/sparql-results+json")
            for row in sparql_rows(data):
                if not row.get("anilist", "").isdigit():
                    continue
                qid = row.get("item", "").rsplit("/", 1)[-1]
                entry = out[key].setdefault(row["anilist"], {"qid": qid})
                for field, name in (("tmdbMovie", "tmdbMovie"), ("tmdbTv", "tmdbTv"), ("igdb", "igdb"), ("mbrg", "mbrg"), ("mb", "mb"), ("founded", "founded"), ("website", "website")):
                    if row.get(field):
                        entry[name] = row[field][:10] if field == "founded" else row[field]
        cache_write("crosswalk", out)
        log["crosswalk"] += 1
        return out
    except (HTTPError, URLError, TimeoutError, OSError, Budget, ValueError) as error:
        print(f"anime: Wikidata crosswalk unavailable ({error})", file=sys.stderr)
        return cached or out


# ---------- assemble ----------

def load_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def build(offline=False, budget=1250, seconds=45 * 60, log_stream=sys.stdout):
    client = Client(budget, seconds, offline=offline)
    log = Counter()
    media = {}
    media.update(fetch_catalog(client, "ANIME", ANIME_PAGES, log))
    media.update(fetch_seasons(client, log))
    media.update(fetch_catalog(client, "MANGA", MANGA_PAGES, log))
    schedule = fetch_schedule(client, log)
    fetch_details(client, media, log)
    themes = fetch_themes(client, [m["id"] for m in sorted(media.values(), key=lambda x: -(x.get("popularity") or 0)) if m["type"] == "ANIME"], log)
    crosswalk = fetch_crosswalk(client, log)
    print(f"anime: {dict(log)} ({client.used} AniList requests)", file=log_stream)

    details, people, characters = {}, {}, {}
    for mid in media:
        cached = cache_read(f"detail-{mid}")
        if not cached:
            continue
        details[mid] = cached["detail"]
        for pid, row in cached["people"].items():
            people.setdefault(int(pid), row)
            if row.get("lang"):
                people[int(pid)]["lang"] = row["lang"]
        for cid, row in cached["characters"].items():
            characters.setdefault(int(cid), row)

    # Credits per person and per character.
    credits = defaultdict(list)       # person -> [[mediaId, role]]
    voices = defaultdict(list)        # person -> [[mediaId, characterId, language]]
    char_media = defaultdict(list)    # character -> [[mediaId, role]]
    char_voices = defaultdict(list)   # character -> [[personId, language, mediaId]]
    for mid, d in details.items():
        for pid, role in d["staff"]:
            credits[pid].append([mid, role])
        for cid, role, vas in d["cast"]:
            char_media[cid].append([mid, role])
            for pid, lang, _notes in vas:
                voices[pid].append([mid, cid, lang])
                char_voices[cid].append([pid, lang, mid])

    # Studios.
    studios = {}
    for m in media.values():
        for sid, name, anim, main in m.get("studios") or []:
            s = studios.setdefault(sid, {"id": sid, "n": name, "anim": anim, "media": []})
            s["media"].append([m["id"], main])
    for sid, info in (crosswalk.get("studios") or {}).items():
        if int(sid) in studios:
            studios[int(sid)].update({k: v for k, v in info.items() if k in ("founded", "website", "qid")})

    # Graph: director-studio, composer-director, staff co-credits on the same title, voice co-casts.
    edges = Counter()
    for mid, d in details.items():
        directors = [pid for pid, role in d["staff"] if role_group(role) == "director"]
        composers = [pid for pid, role in d["staff"] if role_group(role) == "music" and re.match(r"^music$", role.strip(), re.I)]
        main_studios = [sid for sid, _n, anim, main in media[mid].get("studios") or [] if main and anim]
        for pid in directors:
            for sid in main_studios:
                edges[(f"p{pid}", f"s{sid}", "director-studio")] += 1
            for cid in composers:
                if cid != pid:
                    edges[(f"p{pid}", f"p{cid}", "composer-director")] += 1
        key_staff = sorted({pid for pid, role in d["staff"] if role_group(role) in ("director", "composition", "characterDesign", "music", "artDirector", "animationDirector", "original")})
        for i, a in enumerate(key_staff):
            for b in key_staff[i + 1:]:
                edges[(f"p{a}", f"p{b}", "co")] += 1
        cast = sorted({pid for _cid, _r, vas in d["cast"] for pid, lang, _n in vas if lang == "Japanese"})[:20]
        for i, a in enumerate(cast):
            for b in cast[i + 1:]:
                edges[(f"p{a}", f"p{b}", "cast")] += 1
    graph = [[a, b, n, kind] for (a, b, kind), n in edges.items() if n >= (1 if kind == "director-studio" else 2)]

    franchises = build_franchises(media)
    write(media, details, people, credits, voices, characters, char_media, char_voices, studios, franchises, schedule, themes, crosswalk, graph, log, client, log_stream)
    return {"media": len(media), "details": len(details), "people": len(people), "characters": len(characters), "franchises": len(franchises), "themes": len(themes)}


def write(media, details, people, credits, voices, characters, char_media, char_voices, studios, franchises, schedule, themes, crosswalk, graph, log, client, log_stream):
    generated = now_iso()
    coverage = {"anime": sum(1 for m in media.values() if m["type"] == "ANIME"), "manga": sum(1 for m in media.values() if m["type"] == "MANGA"),
                "animeWithDetails": sum(1 for mid in details if media.get(mid, {}).get("type") == "ANIME"), "people": len(people), "characters": len(characters),
                "themes": len(themes), "crosswalkMedia": len(crosswalk.get("media") or {}), "crosswalkStaff": len(crosswalk.get("staff") or {})}
    previous = load_json(OUT / "meta.json", {}).get("coverage") or {}
    # Keep the published files when this run's cache holds fewer titles or fewer detailed titles (a fresh cache on a
    # new branch or runner must not replace a fuller snapshot).
    if previous.get("anime", 0) > coverage["anime"] or previous.get("animeWithDetails", 0) > coverage["animeWithDetails"]:
        print(f"anime: cache covers {coverage['anime']} titles / {coverage['animeWithDetails']} with details, fewer than the published "
              f"{previous['anime']} / {previous['animeWithDetails']}; keeping the published data", file=log_stream)
        return
    tmp = OUT.parent / "anime.tmp"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)

    def dump(name, value):
        path = tmp / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")))

    media_fields = ["id", "mal", "type", "format", "status", "season", "year", "episodes", "duration", "chapters", "volumes", "country", "source",
                    "romaji", "english", "native", "synonyms", "start", "end", "cover", "color", "genres", "tags", "score", "popularity", "favourites",
                    "trending", "studios", "next", "banner", "trailer", "franchise"]
    franchise_of = {}
    for f in franchises:
        for mid in f["members"]:
            franchise_of.setdefault(mid, f["id"])
    rows = []
    for m in sorted(media.values(), key=lambda x: -(x.get("popularity") or 0)):
        row = dict(m)
        row["tags"] = [[t[0], t[1], t[2]] for t in m["tags"][:12]]
        row["studios"] = [[s[0], s[2], s[3]] for s in m["studios"]]
        row["franchise"] = franchise_of.get(m["id"])
        rows.append([row.get(f) for f in media_fields])
    studio_rows = [[s["id"], s["n"], s["anim"], len(s["media"]), s.get("founded", "")] for s in sorted(studios.values(), key=lambda s: -len(s["media"]))]
    dump("index.json", {"generatedAt": generated, "fields": media_fields, "media": rows, "studios": studio_rows})
    dump("people.json", {"generatedAt": generated, "fields": ["id", "name", "native", "alt", "image", "occupations", "language", "credits", "voices"],
                         "people": [[p["id"], p["n"], p["native"], p["alt"], p["img"], p["occ"][:3], p.get("lang", ""), len(credits.get(pid, [])), len(voices.get(pid, []))]
                                    for pid, p in sorted(people.items(), key=lambda kv: -(len(credits.get(kv[0], [])) + len(voices.get(kv[0], []))))]})
    dump("characters.json", {"generatedAt": generated, "fields": ["id", "name", "native", "alt", "image", "favourites", "media"],
                             "characters": [[c["id"], c["n"], c["native"], c["alt"], c["img"], c["fav"], [m[0] for m in char_media.get(cid, [])][:6]]
                                            for cid, c in sorted(characters.items(), key=lambda kv: -kv[1].get("fav", 0))]})
    shards = defaultdict(dict)
    for mid, d in details.items():
        shards[shard_of(mid)][str(mid)] = {**d, "media": media.get(mid)}
    for key, value in shards.items():
        dump(f"media/{key}.json", value)
    shards = defaultdict(dict)
    for pid, p in people.items():
        shards[shard_of(pid)][str(pid)] = {**p, "credits": credits.get(pid, []), "voices": voices.get(pid, []), "mb": (crosswalk.get("staff") or {}).get(str(pid), {}).get("mb", ""),
                                           "qid": (crosswalk.get("staff") or {}).get(str(pid), {}).get("qid", "")}
    for key, value in shards.items():
        dump(f"people/{key}.json", value)
    shards = defaultdict(dict)
    for cid, c in characters.items():
        shards[shard_of(cid)][str(cid)] = {**c, "media": char_media.get(cid, []), "voices": char_voices.get(cid, [])}
    for key, value in shards.items():
        dump(f"chars/{key}.json", value)
    dump("studios.json", {"generatedAt": generated, "studios": {str(k): v for k, v in studios.items()}})
    dump("franchises.json", {"generatedAt": generated, "franchises": franchises})
    dump("schedule.json", {"generatedAt": generated, "source": "AniList airing schedule", "rows": schedule})
    dump("themes.json", {"generatedAt": generated, "source": "AnimeThemes (animethemes.moe)", "themes": {str(k): v for k, v in themes.items()}})
    dump("crosswalk.json", {"generatedAt": generated, "media": crosswalk.get("media") or {}, "staff": crosswalk.get("staff") or {}})
    dump("graph.json", {"generatedAt": generated, "edges": graph})
    (tmp / "meta.json").write_text(json.dumps({
        "generatedAt": generated,
        "sources": [
            {"name": "AniList", "url": "https://anilist.co/", "license": "AniList API terms (non-commercial use); scores are AniList's"},
            {"name": "AnimeThemes", "url": "https://animethemes.moe/", "license": "AnimeThemes API; videos linked, not copied"},
            {"name": "Wikidata", "url": "https://www.wikidata.org/", "license": "CC0"},
        ],
        "coverage": coverage, "run": {"requests": client.used, **dict(log)},
    }, indent=1))
    if OUT.exists():
        shutil.rmtree(OUT)
    tmp.rename(OUT)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--budget", type=int, default=int(os.environ.get("ANIME_BUDGET", "1250")))
    parser.add_argument("--seconds", type=int, default=int(os.environ.get("ANIME_SECONDS", str(45 * 60))))
    args = parser.parse_args()
    print("anime:", build(offline=args.offline, budget=args.budget, seconds=args.seconds))


if __name__ == "__main__":
    main()
