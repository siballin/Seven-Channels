#!/usr/bin/env python3
"""Photos for soccer players ESPN has no headshot for (Premier League, La Liga, MLS) -> data/players/soccer-photos.json.

ESPN publishes very few soccer headshots, so missing ones come from Wikimedia Commons, via Wikidata:
  1. exact: the Wikidata item carrying the player's ESPN FC id (P3681);
  2. otherwise: same name (label or alias) AND a current club (member of sports team, no end date) whose name
     matches the player's ESPN club, AND, when both are known, a birth year consistent with ESPN's age.
     Anything ambiguous is left out — a wrong face is worse than initials.
Each photo keeps its Commons author and license for the credit shown with it.
Runs from the Pages workflow after the league player directories; reads data/players/<league>.json.
"""

from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import sys
import time
import unicodedata

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_nba_headshots import claim_values, commons_info, wm_fetch  # noqa: E402
from build_nba_players import WIKIDATA_API, fetch_json  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PLAYERS = ROOT / "data" / "players"
OUT = PLAYERS / "soccer-photos.json"
SPARQL = "https://query.wikidata.org/sparql"
ESPN_FC_PROPERTY = "P3681"  # "ESPN FC player ID"
# Club leagues on Wikidata, including second tiers so promoted clubs are covered.
LEAGUES = {"epl": ["Q9448", "Q19510"], "laliga": ["Q324867", "Q35615"], "mls": ["Q18543"]}
CLUB_NOISE = {"fc", "cf", "afc", "sc", "de", "futbol", "football", "the", "and", "cd", "ud", "rcd", "sd"}


def fold(value):
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text).split())


def club_tokens(name):
    return {token for token in fold(name).split() if token not in CLUB_NOISE and len(token) > 1}


def same_club(espn_team, wikidata_club):
    """ESPN "Manchester City" ~ Wikidata "Manchester City F.C."; "Brighton & Hove Albion" ~ "Brighton & Hove Albion F.C."."""
    a, b = club_tokens(espn_team), club_tokens(wikidata_club)
    if not a or not b:
        return fold(espn_team) == fold(wikidata_club)
    return a <= b or b <= a


def sparql(query, fetcher=None, log=print):
    for attempt in range(4):
        try:
            return fetch_json(SPARQL, {"query": query, "format": "json"}, fetcher, tries=2)
        except Exception as error:  # the query service sometimes allows one request a minute
            if getattr(error, "code", None) not in (429, 500, 502, 503, 504) or attempt == 3 or fetcher:
                raise
            log("  Wikidata query service is busy; waiting 70s")
            time.sleep(70)


def file_name(image_url):
    from urllib.parse import unquote
    return unquote(image_url.rsplit("/Special:FilePath/", 1)[1]).replace("_", " ") if "/Special:FilePath/" in image_url else ""


def by_espn_id(ids, fetcher=None, log=print):
    """{espn id: Commons file} for Wikidata items with this ESPN FC id and an image.

    Uses the regular Wikidata API (search on the statement, then the items' claims) rather than the query service,
    which is often rate-limited: about two requests per 50 players."""
    out = {}
    ids = sorted(ids)
    for start in range(0, len(ids), 40):
        batch = ids[start:start + 40]
        query = "haswbstatement:" + "|".join(f"{ESPN_FC_PROPERTY}={espn}" for espn in batch)
        found = wm_fetch(WIKIDATA_API, {"action": "query", "list": "search", "srsearch": query, "srnamespace": "0", "srlimit": "50", "format": "json"}, fetcher, log)
        items = [hit["title"] for hit in (found.get("query") or {}).get("search") or [] if re.fullmatch(r"Q\d+", hit.get("title", ""))]
        if not items:
            continue
        entities = wm_fetch(WIKIDATA_API, {"action": "wbgetentities", "ids": "|".join(items[:50]), "props": "claims", "format": "json"}, fetcher, log)
        wanted = set(batch)
        for entity in (entities.get("entities") or {}).values():
            espn_ids = [value for value in claim_values(entity, ESPN_FC_PROPERTY) if value in wanted]
            images = claim_values(entity, "P18")
            for espn in espn_ids:
                if images and espn not in out:
                    out[espn] = images[0].replace("_", " ")
    log(f"  ESPN FC ids on Wikidata: {len(out)} of {len(ids)} players have a linked photo")
    return out


def current_squads(league, fetcher=None, log=print):
    """Wikidata players with a current club in the league (or its second tier): names, clubs, birth years, images."""
    values = " ".join(f"wd:{qid}" for qid in LEAGUES[league])
    query = f"""SELECT ?player ?image ?birth ?clubLabel (GROUP_CONCAT(DISTINCT ?name; separator="|") AS ?names) WHERE {{
      VALUES ?league {{ {values} }}
      ?club wdt:P118 ?league .
      ?player p:P54 ?membership ; wdt:P18 ?image .
      ?membership ps:P54 ?club .
      FILTER NOT EXISTS {{ ?membership pq:P582 ?ended . }}
      OPTIONAL {{ ?player wdt:P569 ?birth . }}
      {{ ?player rdfs:label ?name . }} UNION {{ ?player skos:altLabel ?name . }}
      FILTER(LANG(?name) IN ("en", "es", "pt", "fr", "de", "it", "nl", "mul"))
      ?club rdfs:label ?clubLabel . FILTER(LANG(?clubLabel) = "en")
    }} GROUP BY ?player ?image ?birth ?clubLabel"""
    rows = []
    for row in (sparql(query, fetcher, log).get("results") or {}).get("bindings") or []:
        name = file_name(row["image"]["value"])
        if not name:
            continue
        birth = (row.get("birth") or {}).get("value", "")[:4]
        rows.append({"item": row["player"]["value"].rsplit("/", 1)[-1], "file": name, "club": row["clubLabel"]["value"],
                     "birth": int(birth) if birth.isdigit() else None, "names": {fold(item) for item in row["names"]["value"].split("|") if item}})
    return rows


def match_by_name(player, team_name, squads, today=None):
    """The one Wikidata player with this name, at this club, of a consistent age — or None."""
    today = today or date.today()
    key = fold(player["n"])
    candidates = [row for row in squads if key in row["names"] and same_club(team_name, row["club"])]
    if player.get("age"):
        candidates = [row for row in candidates if row["birth"] is None or abs((today.year - row["birth"]) - int(player["age"])) <= 1]
    items = {row["item"] for row in candidates}
    files = {row["file"] for row in candidates}
    return candidates[0]["file"] if len(items) == 1 and len(files) == 1 else None


def build(fetcher=None, log=print, today=None):
    out = {"generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "source": "Wikimedia Commons (matched through Wikidata)", "players": {}}
    for league in LEAGUES:
        path = PLAYERS / f"{league}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text())
        missing = [player for player in data.get("players", []) if not player.get("h") and re.fullmatch(r"\d+", str(player.get("id", "")))]
        if not missing:
            continue
        files = by_espn_id({player["id"] for player in missing}, fetcher, log)
        how = {espn: "ESPN id" for espn in files}
        rest = [player for player in missing if player["id"] not in files]
        if rest:
            try:
                squads = current_squads(league, fetcher, log)
            except Exception as error:  # the query service is optional: exact ESPN id matches still count
                log(f"  {league}: name matching skipped ({error})")
                squads = []
            for player in rest:
                found = match_by_name(player, (data.get("teams", {}).get(str(player.get("t")), {}) or {}).get("name", ""), squads, today)
                if found:
                    files[player["id"]] = found
                    how[player["id"]] = "name and club"
        info = commons_info(set(files.values()), fetcher, log)
        photos = {}
        for espn, name in files.items():
            item = info.get(name.replace("_", " "))
            if item:
                photos[espn] = {**item, "via": how[espn]}
        out["players"][league] = photos
        log(f"{league}: {len(photos)} photos for {len(missing)} players without an ESPN headshot "
            f"({sum(1 for item in photos.values() if item['via'] == 'ESPN id')} by ESPN id)")
    return out


def main():
    try:
        previous = json.loads(OUT.read_text()) if OUT.exists() else None
    except ValueError:
        previous = None
    if previous and "--force" not in sys.argv:
        age = datetime.now(timezone.utc) - datetime.fromisoformat(previous["generatedAt"])
        if age.days < 7:
            print(f"Soccer photos are {age.days} days old; refreshing weekly (--force to rebuild).")
            return 0
    try:
        result = build()
    except Exception as error:
        print(f"Soccer photos couldn't be refreshed: {error}")
        return 0
    OUT.write_text(json.dumps(result, separators=(",", ":"), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
