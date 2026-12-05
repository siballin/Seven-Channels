#!/usr/bin/env python3
"""One-off probe (temporary workflow): saves sample responses from the game data sources as test fixtures, so the
builders can be written against real shapes. Secrets are read from the environment and never written out."""

import json
import os
from pathlib import Path
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError

OUT = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "games"
OUT.mkdir(parents=True, exist_ok=True)
UA = "SevenChannelsGames/1.0 (+https://siballin.github.io/Seven-Channels/)"


def save(name, value):
    (OUT / f"{name}.json").write_text(json.dumps(value, ensure_ascii=False, indent=1)[:400000])
    print("saved", name)


def get(url, headers=None, data=None):
    try:
        with urlopen(Request(url, data=data, headers={"User-Agent": UA, "Accept": "application/json", **(headers or {})}), timeout=90) as r:
            return json.loads(r.read().decode("utf-8"))
    except HTTPError as error:
        return {"error": error.code, "body": error.read().decode("utf-8", "replace")[:3000]}
    except Exception as error:  # noqa: BLE001 - a probe records whatever happened
        return {"error": str(error)}


def igdb():
    cid, secret = os.environ.get("TWITCH_CLIENT_ID", ""), os.environ.get("TWITCH_CLIENT_SECRET", "")
    if not cid or not secret:
        save("igdb-error", {"error": "no credentials"})
        return
    tok = get(f"https://id.twitch.tv/oauth2/token?{urlencode({'client_id': cid, 'client_secret': secret, 'grant_type': 'client_credentials'})}", data=b"")
    headers = {"Client-ID": cid, "Authorization": f"Bearer {tok.get('access_token', '')}"}
    q = lambda endpoint, body: get(f"https://api.igdb.com/v4/{endpoint}", headers, body.encode())
    fields = ("id,name,slug,first_release_date,game_type,parent_game,version_parent,dlcs,expansions,remakes,remasters,standalone_expansions,bundles,"
              "alternative_names.name,alternative_names.comment,franchise.name,franchises.name,collections.name,game_engines.name,themes.name,"
              "player_perspectives.name,game_modes.name,keywords.name,multiplayer_modes.*,age_ratings.organization.name,age_ratings.rating_category.rating,"
              "language_supports.language.name,language_supports.language_support_type.name,release_dates.date,release_dates.human,"
              "release_dates.platform.abbreviation,release_dates.release_region.region,release_dates.status.name,release_dates.date_format.format,"
              "external_games.uid,external_games.external_game_source.name,artworks.image_id,screenshots.image_id,videos.video_id,videos.name,hypes,"
              "involved_companies.company.id,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,"
              "involved_companies.porting,involved_companies.supporting,storyline,summary,aggregated_rating,aggregated_rating_count,total_rating,"
              "total_rating_count,url,cover.image_id,platforms.abbreviation,platforms.name,platforms.platform_family.name,genres.name,similar_games,websites.url")
    save("igdb-games", q("games", f"fields {fields}; where id = (1942,119133,26226,1020,7346,136,26472); limit 10;"))
    save("igdb-companies", q("companies", "fields id,name,country,start_date,parent.name,parent.id,logo.image_id,description,websites.url,status.name,changed_company_id.name; where id = (908,70,248,1,51); limit 10;"))
    save("igdb-engines", q("game_engines", "fields id,name,description,companies.name,platforms.abbreviation,logo.image_id,url; limit 5; sort id asc;"))
    save("igdb-events", q("events", "fields id,name,description,start_time,end_time,live_stream_url,event_logo.image_id,event_networks.url,games; sort start_time desc; limit 5;"))
    save("igdb-popularity-types", q("popularity_types", "fields id,name,popularity_source,updated_at; limit 50;"))
    save("igdb-popularity", q("popularity_primitives", "fields game_id,value,popularity_type,calculated_at; sort value desc; where popularity_type = 1; limit 5;"))
    save("igdb-franchises", q("franchises", "fields id,name,games; where id = (25); limit 2;"))
    save("igdb-collections", q("collections", "fields id,name,games,type.name; where id = (3); limit 2;"))


def pcgw():
    base = "https://www.pcgamingwiki.com/w/api.php"
    out = {}
    for table in ("Infobox_game", "Video", "Input", "API", "Audio", "Middleware", "Availability", "VR_support", "Infobox_game_engine", "L10n"):
        out[table] = get(f"{base}?{urlencode({'action': 'cargofields', 'table': table, 'format': 'json'})}")
    save("pcgw-fields", out)
    rows = get(f"{base}?{urlencode({'action': 'cargoquery', 'tables': 'Infobox_game,Video,Input,API', 'join_on': 'Infobox_game._pageID=Video._pageID,Infobox_game._pageID=Input._pageID,Infobox_game._pageID=API._pageID', 'fields': 'Infobox_game._pageName=page,Infobox_game.Steam_AppID,Infobox_game.Engines,Video.Upscaling,Video.Frame_gen,Video.Ray_tracing,Video.HDR,Video.Ultrawidescreen,Video.120_FPS,Input.Controller_support,API.Direct3D_versions,API.Vulkan_versions', 'where': 'Infobox_game.Steam_AppID HOLDS \"1091500\"', 'format': 'json'})}")
    save("pcgw-row", rows)


def wikidata():
    sparql = "https://query.wikidata.org/sparql"
    queries = {
        "count": "SELECT (COUNT(?i) AS ?n) WHERE { ?i wdt:P5794 ?s }",
        "games": "SELECT ?item ?slug ?steam WHERE { ?item wdt:P5794 ?slug . OPTIONAL { ?item wdt:P1733 ?steam } } LIMIT 20",
        "composers": "SELECT ?slug ?p ?pLabel ?mb WHERE { ?item wdt:P5794 ?slug ; wdt:P86 ?p . OPTIONAL { ?p wdt:P434 ?mb } SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 20",
        "consoles": "SELECT ?c ?cLabel ?date WHERE { ?c wdt:P31 wd:Q8076 ; wdt:P577 ?date . SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 20",
    }
    save("wikidata", {k: get(f"{sparql}?{urlencode({'query': v, 'format': 'json'})}", {"Accept": "application/sparql-results+json"}) for k, v in queries.items()})


def others():
    save("steam-players", get("https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=730"))
    save("steam-news", get("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1091500&count=5&maxlength=300"))
    save("cheapshark-game", get("https://www.cheapshark.com/api/1.0/games?id=612"))
    save("cheapshark-deals", get("https://www.cheapshark.com/api/1.0/deals?pageSize=5&sortBy=Deal%20Rating"))
    save("speedrun", get("https://www.speedrun.com/api/v1/games?name=celeste&embed=categories"))


def probe2():
    base = "https://www.pcgamingwiki.com/w/api.php"
    out = {
        "parse": get(f"{base}?{urlencode({'action': 'parse', 'page': 'Cyberpunk 2077', 'prop': 'wikitext', 'format': 'json', 'formatversion': 2})}"),
        "cargoexport": get(f"https://www.pcgamingwiki.com/w/index.php?{urlencode({'title': 'Special:CargoExport', 'tables': 'Video', 'fields': '_pageName,Upscaling,HDR', 'where': '_pageName="Cyberpunk 2077"', 'format': 'json'})}"),
        "appid": get("https://www.pcgamingwiki.com/api/appid.php?appid=1091500"),
    }
    if isinstance(out["parse"].get("parse"), dict):
        out["parse"]["parse"]["wikitext"] = out["parse"]["parse"].get("wikitext", "")[:60000]
    save("pcgw-probe2", out)
    sparql = "https://query.wikidata.org/sparql"
    queries = {
        "pcgw": "SELECT (COUNT(?i) AS ?n) WHERE { ?i wdt:P5794 ?s ; wdt:P6337 ?p }",
        "pcgwSample": "SELECT ?slug ?p WHERE { ?i wdt:P5794 ?slug ; wdt:P6337 ?p } LIMIT 5",
        "consoles": "SELECT ?c ?cLabel ?date ?gen ?genLabel WHERE { ?c wdt:P31/wdt:P279* wd:Q8076 . OPTIONAL { ?c wdt:P571 ?d1 } OPTIONAL { ?c wdt:P577 ?d2 } BIND(COALESCE(?d2, ?d1) AS ?date) OPTIONAL { ?c wdt:P2184 ?gen } FILTER(BOUND(?date)) SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 30",
        "soundtrack": "SELECT ?slug ?st ?rg WHERE { ?i wdt:P5794 ?slug ; wdt:P406 ?st . OPTIONAL { ?st wdt:P436 ?rg } } LIMIT 10",
        "adaptations": "SELECT ?work ?workLabel ?slug ?tmdb ?anilist WHERE { ?g wdt:P5794 ?slug . ?work wdt:P144 ?g . OPTIONAL { ?work wdt:P4947 ?tmdb } OPTIONAL { ?work wdt:P8729 ?anilist } SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 10",
        "company": "SELECT ?c ?igdb ?inception ?hqLabel ?parentLabel WHERE { ?c wdt:P9073 ?igdb . OPTIONAL { ?c wdt:P571 ?inception } OPTIONAL { ?c wdt:P159 ?hq } OPTIONAL { ?c wdt:P749 ?parent } SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 5",
    }
    save("wikidata2", {k: get(f"{sparql}?{urlencode({'query': v, 'format': 'json'})}", {"Accept": "application/sparql-results+json"}) for k, v in queries.items()})


for fn in ((probe2,) if os.environ.get("PROBE2") else (igdb, pcgw, wikidata, others)):
    try:
        fn()
    except Exception as error:  # noqa: BLE001
        print(fn.__name__, "failed", error, file=sys.stderr)
