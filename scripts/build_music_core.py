#!/usr/bin/env python3
"""Build the shared music database (data/music/) used by both the K-pop channel and Music Lab.

One registry of interconnected entities with stable ids, so the two channels never keep separate copies:
- Artists, groups and idols: their Wikidata id (Q...), from the idol directory (data/idols/, built by build_idols.py).
- Producers and other contributors: the Music Lab profile id when Music Lab tracks them (scripts/music_lab_people.json,
  data/music-lab.json), otherwise their MusicBrainz artist id (Music Lab opens either at #music/person/<id>).
- Releases (release groups), editions/versions (releases) and songs (recordings): MusicBrainz ids.
- Agencies and labels: Wikidata ids where the idol directory has them, otherwise MusicBrainz label ids.

Sources (all free, no keys):
- MusicBrainz web service (core data CC0): each artist's release groups (with genres), every release of them (the
  physical and regional versions), and one lookup per release group's main release with recording and work
  relationships, which carries every track's production, arrangement, engineering, performance and writing credits
  in a single request. Writing credits come from works and production credits from recordings; they are never
  merged, so a composer is never called a producer.
- Cover Art Archive (artwork is linked by release-group id in the page, not downloaded).
- The idol directory and Music Lab snapshot already in the repository (read, never rewritten).

MusicBrainz allows one request per second, so the build keeps everything it fetched in a cache (.cache/music-core,
kept between runs by actions/cache) and spends a per-run request budget: new artists first (groups, then soloists,
then members with their own releases), then new release groups, then a slice of stale artists to find new releases.
Coverage grows run by run; meta.json says how much is done.

Output (data/music/):
- index.json                 artists, contributors, labels and agencies: id, type, names (English, Korean, aliases),
                             image, a few facts, external ids, counts; plus the Music Lab crosswalk
- releases.json              every release group: id, title, type, date, artist ids, genres, track count
- songs.json                 every song (recording): id, title, release group, artist ids, length (for search)
- releases/<xx>.json         release-group detail by the first two hex digits of its id: versions, tracklist, credits
- contributors/<xx>.json     contributor detail: every credit (song, release, role) and their collaborators
- artists/<xx>.json          artist detail: release groups, top contributors by role, genre counts
- graph.json                 weighted edges: artist-contributor and contributor-contributor (shared songs)
- meta.json                  sources, licences, coverage, duplicate/conflict report, generatedAt

Usage: python3 scripts/build_music_core.py [--offline] [--budget N] [--seconds N] [--limit-artists N]
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import glob
import json
import os
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "music"
CACHE = ROOT / ".cache" / "music-core"
IDOLS = ROOT / "data" / "idols"
MUSIC_LAB = ROOT / "data" / "music-lab.json"
MUSIC_LAB_PEOPLE = Path(__file__).resolve().parent / "music_lab_people.json"
MB = "https://musicbrainz.org/ws/2"
USER_AGENT = "SevenChannelsMusicLab/1.0 ( https://github.com/siballin/Seven-Channels )"
SPACING = 1.1
REFRESH_DAYS = 21
MAX_VERSION_PAGES = 4
HANGUL = re.compile(r"[가-힣ᄀ-ᇿ㄰-㆏]")
MBID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

# Same role groups as Music Lab (music-lab-data.js musicLabCategory/musicLabRefineCategory).
ROLES = ["songwriting", "lyrics", "composition", "production", "vocalProduction", "arrangement", "mixing", "mastering",
         "engineering", "programming", "performance", "remix", "other"]


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def is_fresh(stamp, days=REFRESH_DAYS, now=None):
    try:
        then = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return False
    return (now or datetime.now(timezone.utc)) - then < timedelta(days=days)


def category(kind, rel_type, attributes=()):
    value = str(rel_type or "").lower()
    attrs = " ".join(attributes or []).lower()
    if kind == "work":
        if value == "writer":
            return "songwriting"
        if value in ("lyricist", "translator"):
            return "lyrics"
        if value == "composer":
            return "composition"
        if re.search(r"arranger|orchestrator", value):
            return "arrangement"
        return "other"
    if value in ("producer", "production"):
        return "vocalProduction" if "vocal" in attrs else "production"
    if re.search(r"arranger|orchestrator", value):
        return "arrangement"
    if value == "mix":
        return "mixing"
    if value == "mastering":
        return "mastering"
    if value in ("engineer", "audio", "sound", "recording", "balance", "editor", "field recordist"):
        return "engineering"
    if value == "programming":
        return "programming"
    if value in ("vocal", "instrument", "performer", "performing orchestra", "conductor", "chorus master", "concertmaster"):
        return "performance"
    if value == "remixer":
        return "remix"
    return "other"


def role_label(rel_type, attributes=()):
    """'producer' + ['vocal'] -> 'vocal producer'; 'instrument' + ['guitar'] -> 'guitar'."""
    rel_type = str(rel_type or "")
    attrs = [a for a in attributes or [] if a not in ("additional", "co", "assistant", "executive")]
    extra = [a for a in attributes or [] if a in ("additional", "co", "assistant", "executive")]
    if rel_type in ("instrument", "vocal") and attrs:
        base = ", ".join(attrs)
    elif attrs:
        base = f"{' '.join(attrs)} {rel_type}"
    else:
        base = rel_type
    return " ".join(extra + [base]).strip()


FOLD_EXTRA = str.maketrans({"æ": "ae", "Æ": "ae", "ø": "o", "Ø": "o", "ß": "ss", "ł": "l", "Ł": "l", "đ": "d", "œ": "oe"})


def fold(text):
    value = unicodedata.normalize("NFKD", str(text or "").translate(FOLD_EXTRA))
    value = "".join(ch for ch in value if not unicodedata.combining(ch)).lower()
    return re.sub(r"[^\w]+", " ", value, flags=re.UNICODE).strip()


def display_name(name, sort_name):
    """English display for an artist MusicBrainz names in Hangul: 유영진 with sort name 'Yoo, Young-jin' -> 'Yoo Young-jin'."""
    if name and HANGUL.search(name) and sort_name and not HANGUL.search(sort_name):
        parts = [part.strip() for part in sort_name.split(",")]
        return " ".join(parts) if len(parts) == 2 else sort_name
    return name


def parse_day(text):
    """'2021-10-05', '2021-10' or '2021' -> a date (missing parts default to the first)."""
    parts = (str(text or "").split("-") + ["01", "01"])[:3]
    try:
        return datetime(int(parts[0]), int(parts[1] or 1), int(parts[2] or 1))
    except ValueError:
        return None


def mbid_from(url):
    match = re.search(r"musicbrainz\.org/artist/([0-9a-f-]{36})", str(url or ""))
    return match.group(1) if match else ""


def shard_of(identifier):
    text = str(identifier)
    if MBID.match(text):
        return text[:2]
    digits = re.sub(r"\D", "", text)
    return f"{int(digits) % 256:02x}" if digits else "zz"


class Budget(Exception):
    pass


class Client:
    def __init__(self, budget, seconds, offline=False):
        self.budget = budget
        self.deadline = time.monotonic() + seconds
        self.last = 0.0
        self.used = 0
        self.offline = offline

    def left(self):
        return 0 if self.offline else max(0, self.budget - self.used)

    def get(self, path, params):
        if self.offline or self.used >= self.budget or time.monotonic() > self.deadline:
            raise Budget()
        url = f"{MB}/{path}?{urlencode({**params, 'fmt': 'json'})}"
        delay = 2.0
        for attempt in range(6):
            wait = self.last + SPACING - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.last = time.monotonic()
            self.used += 1
            try:
                with urlopen(Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}), timeout=45) as response:
                    return json.loads(response.read().decode("utf-8"))
            except HTTPError as error:
                if error.code == 404:
                    return None
                if error.code not in (429, 500, 502, 503, 504) or attempt == 5:
                    raise
            except (URLError, TimeoutError, ConnectionError, OSError):
                if attempt == 5:
                    raise
            time.sleep(delay)
            delay = min(delay * 1.8, 30)
        return None


# ---------- cache ----------

def cache_path(kind, identifier):
    return CACHE / kind / f"{identifier}.json"


def cache_read(kind, identifier):
    try:
        return json.loads(cache_path(kind, identifier).read_text())
    except (OSError, ValueError):
        return None


def cache_write(kind, identifier, value):
    path = cache_path(kind, identifier)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")))


# ---------- MusicBrainz parsing ----------

def slim_release_group(group):
    genres = sorted(group.get("genres") or [], key=lambda g: -g.get("count", 0))
    return {"id": group.get("id", ""), "title": group.get("title", ""), "type": group.get("primary-type") or "",
            "secondary": group.get("secondary-types") or [], "date": group.get("first-release-date") or "",
            "genres": [g.get("name", "") for g in genres[:6] if g.get("name")],
            "rating": (group.get("rating") or {}).get("value"),
            "artists": [[(c.get("artist") or {}).get("id", ""), c.get("name") or (c.get("artist") or {}).get("name", ""), c.get("joinphrase", "")]
                        for c in group.get("artist-credit") or []]}


def slim_release(release):
    media = release.get("media") or []
    labels = [(info.get("label") or {}).get("name", "") for info in release.get("label-info") or []]
    return {"id": release.get("id", ""), "group": (release.get("release-group") or {}).get("id", ""), "title": release.get("title", ""),
            "version": release.get("disambiguation") or "", "date": release.get("date") or "", "country": release.get("country") or "",
            "status": release.get("status") or "", "packaging": release.get("packaging") or "",
            "formats": sorted({m.get("format") or "" for m in media} - {""}), "tracks": sum(m.get("track-count") or 0 for m in media),
            "labels": [name for name in labels if name], "barcode": release.get("barcode") or ""}


def pick_main_release(releases):
    """The release that stands for a release group: official, Korean or worldwide digital first, then earliest, then fullest."""
    def key(release):
        return (0 if release.get("status") == "Official" else 1,
                0 if release.get("country") in ("KR", "XW") else 1,
                0 if "Digital Media" in release.get("formats", []) else 1,
                release.get("date") or "9999",
                -(release.get("tracks") or 0))
    candidates = [r for r in releases if r.get("id")]
    return min(candidates, key=key) if candidates else None


def credit_ref(relation):
    artist = relation.get("artist") or {}
    return {"id": artist.get("id", ""), "name": artist.get("name", ""), "sort": artist.get("sort-name", ""),
            "credited": relation.get("target-credit") or "", "type": relation.get("type", ""), "attributes": sorted(relation.get("attributes") or [])}


def parse_release_lookup(data):
    """One release with recording/work relationships -> tracks with credits, plus release-group links."""
    tracks = []
    for medium in data.get("media") or []:
        for track in medium.get("tracks") or []:
            recording = track.get("recording") or {}
            credits, writers, links, works = [], [], {}, []
            for relation in recording.get("relations") or []:
                target = relation.get("target-type")
                if target == "artist":
                    credits.append(credit_ref(relation))
                elif target == "work":
                    work = relation.get("work") or {}
                    works.append(work.get("id", ""))
                    for inner in work.get("relations") or []:
                        if inner.get("target-type") == "artist":
                            writers.append(credit_ref(inner))
                        elif inner.get("target-type") == "work" and inner.get("type") in ("based on", "medley", "arrangement"):
                            pass
                elif target == "recording" and relation.get("type") in ("samples material", "remix"):
                    other = relation.get("recording") or {}
                    links.setdefault(relation["type"], []).append({"id": other.get("id", ""), "title": other.get("title", ""),
                                                                  "direction": relation.get("direction", "")})
                elif target == "url":
                    resource = (relation.get("url") or {}).get("resource", "")
                    host = re.sub(r"^https?://(www\.)?", "", resource).split("/")[0]
                    kind = {"youtube.com": "youtube", "music.youtube.com": "youtubeMusic", "open.spotify.com": "spotify",
                            "music.apple.com": "appleMusic"}.get(host)
                    if kind:
                        links.setdefault(kind, resource)
            tracks.append({"disc": medium.get("position") or 1, "pos": track.get("position") or 0, "number": track.get("number") or "",
                           "id": recording.get("id", ""), "title": track.get("title") or recording.get("title", ""),
                           "length": round((track.get("length") or recording.get("length") or 0) / 1000) or None,
                           "artists": [[(c.get("artist") or {}).get("id", ""), c.get("name") or "", c.get("joinphrase", "")] for c in track.get("artist-credit") or recording.get("artist-credit") or []],
                           "video": bool(recording.get("video")), "credits": credits, "writers": writers, "links": links,
                           "works": [w for w in works if w]})
    group_links = {}
    for relation in (data.get("release-group") or {}).get("relations") or []:
        resource = (relation.get("url") or {}).get("resource", "")
        kind = relation.get("type")
        if kind in ("wikidata", "allmusic", "lyrics", "wikipedia", "discogs", "streaming", "free streaming") and resource:
            host = re.sub(r"^https?://(www\.)?", "", resource).split("/")[0]
            name = {"genius.com": "genius", "open.spotify.com": "spotify", "music.apple.com": "appleMusic", "youtube.com": "youtube",
                    "music.youtube.com": "youtubeMusic"}.get(host, kind)
            if name in ("lyrics",):
                continue
            group_links.setdefault(name, resource)
    release_links = {}
    for relation in data.get("relations") or []:
        resource = (relation.get("url") or {}).get("resource", "")
        host = re.sub(r"^https?://(www\.)?", "", resource).split("/")[0]
        name = {"open.spotify.com": "spotify", "music.apple.com": "appleMusic", "music.youtube.com": "youtubeMusic", "youtube.com": "youtube"}.get(host)
        if name:
            release_links.setdefault(name, resource)
    return {"id": data.get("id", ""), "tracks": tracks, "links": {**release_links, **group_links},
            "labels": [(info.get("label") or {}).get("name", "") for info in data.get("label-info") or [] if (info.get("label") or {}).get("name")],
            "labelIds": [(info.get("label") or {}).get("id", "") for info in data.get("label-info") or [] if (info.get("label") or {}).get("id")]}


# ---------- inputs ----------

def load_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def load_idols():
    groups = load_json(IDOLS / "groups.json", {}).get("groups", {})
    people = {}
    for path in sorted(glob.glob(str(IDOLS / "people" / "*.json"))):
        data = load_json(path, {}).get("people", {})
        for person in (data.values() if isinstance(data, dict) else data):
            people[person["id"]] = person
    index = load_json(IDOLS / "index.json", {})
    return groups, people, index


def load_music_lab():
    snapshot = load_json(MUSIC_LAB, {})
    people = snapshot.get("people") or []
    return snapshot, people


def artist_targets(groups, people):
    """Directory artists with a MusicBrainz id, in fetch priority order."""
    targets = []
    for group in groups.values():
        mbid = mbid_from((group.get("links") or {}).get("musicbrainz"))
        if mbid:
            active = not group.get("disbanded")
            targets.append({"id": group["id"], "mbid": mbid, "kind": "group", "name": group.get("name", ""),
                            "priority": (0, 0 if active else 1, -(int((group.get("debut") or "0")[:4] or 0)), 0 if group.get("photo") else 1)})
    for person in people.values():
        mbid = mbid_from((person.get("links") or {}).get("musicbrainz"))
        if not mbid:
            continue
        solo = not person.get("groups")
        targets.append({"id": person["id"], "mbid": mbid, "kind": "person", "name": person.get("name", ""),
                        "priority": (1 if solo else 2, 0, -(int((person.get("debut") or "0")[:4] or 0)), 0 if person.get("photo") else 1)})
    seen = set()
    out = []
    for target in sorted(targets, key=lambda t: t["priority"]):
        if target["mbid"] in seen:
            continue
        seen.add(target["mbid"])
        out.append(target)
    return out


# ---------- fetch ----------

def fetch_artist(client, target, log):
    """Release groups (with genres) and every release (versions) for one artist; cached."""
    groups = []
    offset = 0
    while True:
        data = client.get("release-group", {"artist": target["mbid"], "inc": "genres+ratings+artist-credits", "limit": 100, "offset": offset})
        if data is None:
            break
        groups += [slim_release_group(g) for g in data.get("release-groups") or []]
        offset += 100
        if offset >= (data.get("release-group-count") or 0) or offset >= 400:
            break
    releases = []
    offset = 0
    for _ in range(MAX_VERSION_PAGES):
        data = client.get("release", {"artist": target["mbid"], "inc": "release-groups+labels+media", "limit": 100, "offset": offset})
        if data is None:
            break
        releases += [slim_release(r) for r in data.get("releases") or []]
        offset += 100
        if offset >= (data.get("release-count") or 0):
            break
    entry = {"mbid": target["mbid"], "fetchedAt": now_iso(), "groups": groups, "releases": releases}
    cache_write("artists", target["mbid"], entry)
    log["artists"] += 1
    return entry


def fetch_release(client, release_id, log):
    data = client.get(f"release/{release_id}", {"inc": "recordings+artist-credits+recording-level-rels+work-rels+work-level-rels+artist-rels+url-rels+labels+release-groups+release-group-level-rels+recording-rels"})
    entry = parse_release_lookup(data) if data else {"id": release_id, "tracks": [], "links": {}, "labels": [], "labelIds": [], "missing": True}
    entry["fetchedAt"] = now_iso()
    cache_write("releases", release_id, entry)
    log["releases"] += 1
    return entry


WANTED_TYPES = {"Album", "EP", "Single"}
SKIPPED_SECONDARY = {"Live", "Compilation", "DJ-mix", "Interview", "Audiobook", "Spokenword", "Demo", "Mixtape/Street"}


def wanted_group(group):
    return group.get("type") in WANTED_TYPES and not (set(group.get("secondary") or []) & SKIPPED_SECONDARY)


def crawl(client, targets, log, refresh_share=0.15):
    """Spend the budget: unfetched artists, then missing release lookups (albums/EPs first), then stale artists."""
    artists = {}
    for target in targets:
        cached = cache_read("artists", target["mbid"])
        if cached:
            artists[target["mbid"]] = cached
    try:
        reserve = int(client.left() * refresh_share)
        # New artist lists take at most ~45% of the run, so every run also adds credits (release lookups).
        lists_floor = int(client.left() * 0.55)
        for target in targets:
            if target["mbid"] not in artists and client.left() > max(reserve, lists_floor):
                artists[target["mbid"]] = fetch_artist(client, target, log)
        # Release lookups: newest release groups of each artist first, albums and EPs before singles.
        queue = []
        for target in targets:
            entry = artists.get(target["mbid"])
            if not entry:
                continue
            by_group = defaultdict(list)
            for release in entry["releases"]:
                by_group[release["group"]].append(release)
            for group in entry["groups"]:
                if not wanted_group(group):
                    continue
                main = pick_main_release(by_group.get(group["id"], []))
                if main and not cache_path("releases", main["id"]).exists():
                    queue.append(((0 if group["type"] != "Single" else 1), target["priority"], -(int(group["date"][:4] or 0) if group["date"] else 0), main["id"]))
        for *_, release_id in sorted(queue):
            if client.left() <= reserve // 2:
                break
            fetch_release(client, release_id, log)
        # Stale artists: re-list to catch new releases.
        stale = sorted((entry["fetchedAt"], mbid) for mbid, entry in artists.items() if not is_fresh(entry.get("fetchedAt")))
        for _, mbid in stale:
            target = next((t for t in targets if t["mbid"] == mbid), None)
            if target:
                artists[mbid] = fetch_artist(client, target, log)
    except Budget:
        pass
    return artists


# ---------- assemble ----------

def build(offline=False, budget=2400, seconds=45 * 60, limit_artists=None, log_stream=sys.stdout):
    groups, people, idol_index = load_idols()
    snapshot, lab_people = load_music_lab()
    configured = load_json(MUSIC_LAB_PEOPLE, [])
    targets = artist_targets(groups, people)
    if limit_artists:
        targets = targets[:limit_artists]
    client = Client(budget, seconds, offline=offline)
    log = Counter()
    started = time.monotonic()
    artists_raw = crawl(client, targets, log)
    print(f"music core: {log['artists']} artist lists and {log['releases']} release lookups fetched "
          f"({client.used} requests, {int(time.monotonic() - started)}s)", file=log_stream)

    # Crosswalk: MusicBrainz artist id -> canonical id.
    idol_by_mbid = {t["mbid"]: t["id"] for t in artist_targets(groups, people)}
    lab_by_mbid = {}
    lab_by_qid = {}
    for person in lab_people:
        for key in [person.get("mbid")] + list(person.get("legacyKeys") or []):
            if key and MBID.match(str(key)):
                lab_by_mbid[key] = person["id"]
        if person.get("wikidata"):
            lab_by_qid[person["wikidata"]] = person["id"]
    for entry in configured if isinstance(configured, list) else configured.get("people", []):
        if isinstance(entry, dict) and entry.get("mbid") and entry.get("id"):
            lab_by_mbid.setdefault(entry["mbid"], entry["id"])
    crosswalk = []
    for mbid, qid in idol_by_mbid.items():
        if mbid in lab_by_mbid:
            crosswalk.append({"qid": qid, "lab": lab_by_mbid[mbid], "mbid": mbid})

    def canonical(mbid):
        """Artists in the idol directory keep their Wikidata id; producers keep their Music Lab id; others their MBID."""
        if mbid in idol_by_mbid:
            return idol_by_mbid[mbid]
        if mbid in lab_by_mbid:
            return lab_by_mbid[mbid]
        return mbid

    contributors = {}  # id -> {n, ko, sort, mbid, roles Counter, songs set, artists Counter}
    def contributor(ref):
        cid = canonical(ref["id"])
        node = contributors.get(cid)
        if node is None:
            name = display_name(ref.get("name", ""), ref.get("sort", ""))
            node = contributors[cid] = {"id": cid, "n": name, "ko": ref.get("name", "") if HANGUL.search(ref.get("name", "")) else "",
                                        "mbid": ref["id"], "roles": Counter(), "credits": [], "artists": Counter(), "years": Counter(), "aka": set()}
        if ref.get("credited") and ref["credited"] not in (node["n"], node["ko"]):
            node["aka"].add(ref["credited"])
        return node

    releases_index, songs_index, release_detail, artist_groups = [], [], {}, defaultdict(list)
    label_counter = Counter()
    for target in targets:
        entry = artists_raw.get(target["mbid"])
        if not entry:
            continue
        by_group = defaultdict(list)
        for release in entry["releases"]:
            by_group[release["group"]].append(release)
        for group in entry["groups"]:
            if not wanted_group(group) and group.get("type") not in ("Other",):
                continue
            if group["id"] in release_detail:
                artist_groups[target["id"]].append(group["id"])
                continue
            versions = sorted(by_group.get(group["id"], []), key=lambda r: (r.get("date") or "9999", r.get("country") or ""))
            main = pick_main_release(versions)
            lookup = cache_read("releases", main["id"]) if main else None
            artist_ids = [canonical(a[0]) if a[0] else "" for a in group["artists"]]
            tracks, credit_map = [], {}
            if lookup and not lookup.get("missing"):
                for track in lookup["tracks"]:
                    rows = []
                    for ref in track["credits"]:
                        if not ref["id"]:
                            continue
                        node = contributor(ref)
                        cat = category("recording", ref["type"], ref["attributes"])
                        rows.append([node["id"], cat, role_label(ref["type"], ref["attributes"]), "r"])
                    for ref in track["writers"]:
                        if not ref["id"]:
                            continue
                        node = contributor(ref)
                        cat = category("work", ref["type"], ref["attributes"])
                        rows.append([node["id"], cat, role_label(ref["type"], ref["attributes"]), "w"])
                    seen = set()
                    unique = []
                    for row in rows:
                        key = (row[0], row[1], row[2])
                        if key not in seen:
                            seen.add(key)
                            unique.append(row)
                    year = (group["date"] or "")[:4]
                    for cid, cat, *_ in unique:
                        node = contributors[cid]
                        node["roles"][cat] += 1
                        node["credits"].append([track["id"], group["id"], cat])
                        for aid in artist_ids:
                            if aid:
                                node["artists"][aid] += 1
                        if year:
                            node["years"][year] += 1
                    credit_map[track["id"]] = unique
                    tracks.append([track["disc"], track["pos"], track["id"], track["title"], track["length"],
                                   [[canonical(a[0]) if a[0] else "", a[1], a[2]] for a in track["artists"]], track["links"] or None,
                                   1 if track["video"] else 0])
                    songs_index.append([track["id"], track["title"], group["id"], [canonical(a[0]) for a in track["artists"] if a[0]], track["length"]])
            for label in (lookup or {}).get("labels") or (main or {}).get("labels") or []:
                label_counter[label] += 1
            # A track that was also released as its own single within 45 days is marked as a lead single (inferred).
            singles = []
            if group["type"] in ("Album", "EP") and tracks:
                titles = {fold(t[3]): t[2] for t in tracks}
                for other in entry["groups"]:
                    if other.get("type") == "Single" and other.get("date") and group.get("date"):
                        a_day, b_day = parse_day(other["date"]), parse_day(group["date"])
                        if not a_day or not b_day:
                            continue
                        gap = abs((a_day - b_day).days)
                        rec = titles.get(fold(other["title"]))
                        if rec and gap <= 45 and rec not in singles:
                            singles.append(rec)
            detail = {"id": group["id"], "t": group["title"], "ty": group["type"], "sec": group["secondary"], "d": group["date"],
                      "a": [[canonical(a[0]) if a[0] else "", a[1], a[2]] for a in group["artists"]], "g": group["genres"],
                      "r": group.get("rating"), "rel": (main or {}).get("id", ""), "lab": (lookup or {}).get("labels") or (main or {}).get("labels") or [],
                      "tr": tracks, "cr": credit_map, "lead": singles, "l": (lookup or {}).get("links") or {},
                      "v": [[v["id"], v["version"], v["date"], v["country"], ", ".join(v["formats"]), v["packaging"], ", ".join(v["labels"][:2]), v["status"], v["barcode"]]
                            for v in versions], "fetched": bool(lookup and not lookup.get("missing"))}
            release_detail[group["id"]] = detail
            artist_groups[target["id"]].append(group["id"])
            releases_index.append([group["id"], group["title"], group["type"], group["secondary"], group["date"], [a[0] for a in detail["a"] if a[0]],
                                   group["genres"][:3], len(tracks), 1 if detail["fetched"] else 0, len(versions)])

    # Collaborators: contributors credited on the same songs.
    song_people = defaultdict(set)
    for node in contributors.values():
        for rec, _, _ in node["credits"]:
            song_people[rec].add(node["id"])
    pair_counts = Counter()
    for members in song_people.values():
        members = sorted(members)
        if len(members) > 25:
            continue
        for i, a in enumerate(members):
            for b in members[i + 1:]:
                pair_counts[(a, b)] += 1
    collaborators = defaultdict(Counter)
    for (a, b), count in pair_counts.items():
        collaborators[a][b] = count
        collaborators[b][a] = count

    # Index entities.
    lab_ids = {p["id"]: p for p in lab_people}
    entities = []
    for group in groups.values():
        entities.append({"id": group["id"], "t": "group", "n": group.get("name", ""), "ko": group.get("ko", ""), "aka": group.get("aliases") or [],
                         "img": ((group.get("photo") or {}).get("url") or ""), "d": group.get("debut", ""), "x": group.get("disbanded", ""),
                         "ag": [a.get("name") for a in group.get("agencies") or []][:3], "c": group.get("country") or [],
                         "m": len([m for m in group.get("members") or [] if not m.get("end")]), "mb": mbid_from((group.get("links") or {}).get("musicbrainz")),
                         "rg": len(artist_groups.get(group["id"], [])), "lab": next((x["lab"] for x in crosswalk if x["qid"] == group["id"]), "")})
    for person in people.values():
        entities.append({"id": person["id"], "t": "idol" if person.get("groups") else "soloist", "n": person.get("name", ""), "ko": person.get("ko", ""),
                         "aka": person.get("aliases") or [], "img": ((person.get("photo") or {}).get("url") or ""), "b": person.get("birth", ""),
                         "nat": person.get("nationality") or [], "g": [g.get("id") for g in person.get("groups") or []],
                         "ag": [a.get("name") for a in person.get("agencies") or []][:3], "mb": mbid_from((person.get("links") or {}).get("musicbrainz")),
                         "rg": len(artist_groups.get(person["id"], [])), "lab": next((x["lab"] for x in crosswalk if x["qid"] == person["id"]), ""),
                         "occ": person.get("occupations") or []})
    entity_ids = {e["id"] for e in entities}
    for cid, node in contributors.items():
        if cid in entity_ids:
            # An idol who is also credited (e.g. a member who writes): the idol entity carries the credit counts.
            match = next(e for e in entities if e["id"] == cid)
            match["cr"] = sum(node["roles"].values())
            match["roles"] = dict(node["roles"].most_common())
            continue
        lab = lab_ids.get(cid)
        entities.append({"id": cid, "t": "contributor", "n": (lab or {}).get("name") or node["n"], "ko": node["ko"],
                         "aka": sorted(node["aka"])[:8] + list((lab or {}).get("aliases") or [])[:6], "mb": node["mbid"],
                         "img": ((lab or {}).get("photo") or {}).get("url", "") if lab else "", "lab": cid if lab else "",
                         "cr": sum(node["roles"].values()), "roles": dict(node["roles"].most_common()),
                         "y": [min(node["years"]), max(node["years"])] if node["years"] else []})
    # Music Lab people not credited on any K-pop release yet stay in the registry, so search and links still find them.
    crosswalked = {x["lab"] for x in crosswalk}
    for person in lab_people:
        # Crosswalked people (a Music Lab producer who is also a directory artist) are already the artist's entity.
        if person["id"] not in entity_ids and person["id"] not in contributors and person["id"] not in crosswalked:
            entities.append({"id": person["id"], "t": "contributor", "n": person.get("name", ""), "ko": "", "aka": person.get("aliases") or [],
                             "mb": person.get("mbid", ""), "img": (person.get("photo") or {}).get("url", ""), "lab": person["id"], "cr": 0, "roles": {}, "y": []})

    # Duplicate check: the same folded name on two different entities of the same type is reported, never merged.
    by_name = defaultdict(list)
    for entity in entities:
        by_name[(entity["t"] in ("group",), fold(entity["n"]))].append(entity["id"])
    duplicates = [{"name": key[1], "ids": ids} for key, ids in by_name.items() if len(ids) > 1 and key[1]][:300]

    # Graph: artist-contributor (credits) and contributor-contributor (shared songs), strongest edges only.
    edges = []
    for cid, node in contributors.items():
        for aid, count in node["artists"].most_common(25):
            if aid != cid:
                edges.append([aid, cid, count, "credit"])
        for other, count in collaborators[cid].most_common(15):
            if cid < other and count >= 2:
                edges.append([cid, other, count, "co"])

    # The cache can be smaller than the published data (a fresh cache, or a cache evicted by GitHub): keep the published
    # files until the cache covers at least as much, so the site never loses coverage it already had.
    previous = load_json(OUT / "meta.json", {}).get("coverage") or {}
    fetched_now = sum(1 for t in targets if t["mbid"] in artists_raw)
    credited_now = sum(1 for d in release_detail.values() if d["fetched"])
    if previous and previous.get("artistsFetched", 0) > fetched_now and previous.get("releaseGroupsWithCredits", 0) > credited_now:
        print(f"music core: cache covers {fetched_now} artists / {credited_now} credited releases, fewer than the published "
              f"{previous['artistsFetched']} / {previous['releaseGroupsWithCredits']}; keeping the published data", file=log_stream)
        return {"entities": None, "releases": None, "songs": None, "contributors": None, "kept": True}
    write_outputs(entities, releases_index, songs_index, release_detail, contributors, collaborators, artist_groups, edges,
                  crosswalk, duplicates, targets, artists_raw, label_counter, idol_index, log, client)
    return {"entities": len(entities), "releases": len(releases_index), "songs": len(songs_index), "contributors": len(contributors)}


def dump(path, value, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, ensure_ascii=False, indent=1 if pretty else None, separators=None if pretty else (",", ":"))
    path.write_text(text)


def write_outputs(entities, releases_index, songs_index, release_detail, contributors, collaborators, artist_groups, edges,
                  crosswalk, duplicates, targets, artists_raw, label_counter, idol_index, log, client):
    generated = now_iso()
    tmp = OUT.parent / "music.tmp"
    if tmp.exists():
        import shutil
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    dump(tmp / "index.json", {"generatedAt": generated, "entities": entities, "crosswalk": crosswalk,
                              "labels": [[name, count] for name, count in label_counter.most_common(400)]})
    dump(tmp / "releases.json", {"generatedAt": generated, "fields": ["id", "title", "type", "secondary", "date", "artists", "genres", "tracks", "credited", "versions"],
                                 "releases": sorted(releases_index, key=lambda r: r[4] or "", reverse=True)})
    dump(tmp / "songs.json", {"generatedAt": generated, "fields": ["id", "title", "release", "artists", "length"], "songs": songs_index})
    shards = defaultdict(dict)
    for gid, detail in release_detail.items():
        shards[shard_of(gid)][gid] = detail
    for key, value in shards.items():
        dump(tmp / "releases" / f"{key}.json", value)
    shards = defaultdict(dict)
    for cid, node in contributors.items():
        shards[shard_of(cid)][cid] = {"id": cid, "n": node["n"], "ko": node["ko"], "mb": node["mbid"], "aka": sorted(node["aka"]),
                                      "roles": dict(node["roles"].most_common()), "credits": node["credits"],
                                      "artists": node["artists"].most_common(60), "years": dict(sorted(node["years"].items())),
                                      "co": collaborators[cid].most_common(40)}
    for key, value in shards.items():
        dump(tmp / "contributors" / f"{key}.json", value)
    shards = defaultdict(dict)
    for target in targets:
        aid = target["id"]
        ids = artist_groups.get(aid, [])
        if not ids:
            continue
        top = defaultdict(Counter)
        genres = Counter()
        for gid in ids:
            detail = release_detail.get(gid) or {}
            for genre in detail.get("g") or []:
                genres[genre] += 1
            for rows in (detail.get("cr") or {}).values():
                for cid, cat, *_ in rows:
                    if cid != aid:
                        top[cat][cid] += 1
        shards[shard_of(aid)][aid] = {"id": aid, "mb": target["mbid"], "rg": ids, "genres": genres.most_common(12),
                                      "top": {cat: counter.most_common(12) for cat, counter in top.items()},
                                      "fetchedAt": (artists_raw.get(target["mbid"]) or {}).get("fetchedAt", "")}
    for key, value in shards.items():
        dump(tmp / "artists" / f"{key}.json", value)
    dump(tmp / "graph.json", {"generatedAt": generated, "edges": edges})
    fetched = sum(1 for t in targets if t["mbid"] in artists_raw)
    groups_total = len(release_detail)
    groups_done = sum(1 for d in release_detail.values() if d["fetched"])
    dump(tmp / "meta.json", {
        "generatedAt": generated,
        "sources": [
            {"name": "MusicBrainz", "url": "https://musicbrainz.org/", "license": "CC0 (core data)"},
            {"name": "Cover Art Archive", "url": "https://coverartarchive.org/", "license": "Artwork © its owners; linked, not copied"},
            {"name": "Wikidata", "url": "https://www.wikidata.org/", "license": "CC0"},
            {"name": "Music Lab", "url": "#music", "license": "Seven Channels' own curation"},
        ],
        "coverage": {"artists": len(targets), "artistsFetched": fetched, "releaseGroups": groups_total, "releaseGroupsWithCredits": groups_done,
                     "songs": len(songs_index), "contributors": len(contributors)},
        "run": {"requests": client.used, "artistLists": log["artists"], "releaseLookups": log["releases"]},
        "duplicates": duplicates,
        "crosswalk": len(crosswalk),
    }, pretty=True)
    import shutil
    if OUT.exists():
        shutil.rmtree(OUT)
    tmp.rename(OUT)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="assemble from the cache only")
    parser.add_argument("--budget", type=int, default=int(os.environ.get("MUSIC_CORE_BUDGET", "2400")))
    parser.add_argument("--seconds", type=int, default=int(os.environ.get("MUSIC_CORE_SECONDS", str(45 * 60))))
    parser.add_argument("--limit-artists", type=int, default=None)
    args = parser.parse_args()
    try:
        result = build(offline=args.offline, budget=args.budget, seconds=args.seconds, limit_artists=args.limit_artists)
    except Exception as error:  # keep the previous data on failure
        print(f"music core build failed: {error}", file=sys.stderr)
        raise
    print(f"music core: {result}")


if __name__ == "__main__":
    main()
