#!/usr/bin/env python3
"""Build the Movies snapshot (data/movies/) from TMDB in GitHub Actions.

The TMDB API Read Access Token comes from the TMDB_TOKEN repository secret (an environment variable in the workflow);
it is never written to a file or log. Without it, only data/movies/config.json is written (so the site knows whether a
live proxy is configured) and the site falls back to the existing Wikidata features.

Outputs (compact JSON, loaded on demand by movies-db.js):
  config.json             proxy URL (TMDB_PROXY_URL variable, the Supabase function), image base, snapshot date
  home.json               discovery rows: trending, popular, top rated, upcoming, now playing, hidden gems,
                          international cinema, underrated by decade
  catalog.json            genres, US streaming providers, languages, countries
  tv.json                 TV browse rows (trending, popular, top rated, on the air, Korean/British/Japanese/Spanish) + TV genres
  movies.json             a pool of ~2,500 widely seen films (for search and filtering without the live API)
  people/actors.json      actor directory (popular now + top-billed cast of the pool)
  people/directors.json   director directory (directors of the pool)

TMDB asks that nothing be cached longer than 6 months; responses cached between runs (data/movies/cache, restored
from the Actions cache) are refreshed after 30 days. Requests are paced well below TMDB's ~40 requests/second.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.themoviedb.org/3"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "movies"
CACHE_FILE = OUT / "cache" / "responses.json"
MAX_AGE = 30 * 24 * 3600
INTERNATIONAL = [
    ("ko", "Korean cinema", {"with_original_language": "ko"}),
    ("ja", "Japanese cinema", {"with_original_language": "ja"}),
    ("hk", "Hong Kong cinema", {"with_origin_country": "HK"}),
    ("fr", "French cinema", {"with_original_language": "fr"}),
    ("cn", "Chinese-language cinema", {"with_original_language": "zh"}),
    ("in", "Indian cinema", {"with_origin_country": "IN"}),
    ("es", "Spanish-language cinema", {"with_original_language": "es"}),
    ("it", "Italian cinema", {"with_original_language": "it"}),
    ("de", "German cinema", {"with_original_language": "de"}),
    ("nordic", "Nordic cinema", {"with_original_language": "sv|da|no|fi|is"}),
]
COUNTRY_ALIASES = {
    "usa": "United States", "us": "United States", "u s a": "United States", "u s": "United States", "united states of america": "United States",
    "uk": "United Kingdom", "u k": "United Kingdom", "england": "United Kingdom", "scotland": "United Kingdom", "wales": "United Kingdom",
    "northern ireland": "United Kingdom", "great britain": "United Kingdom", "west germany": "Germany", "east germany": "Germany",
    "south korea": "South Korea", "korea": "South Korea", "republic of korea": "South Korea", "ussr": "Soviet Union",
    "soviet union": "Soviet Union", "russian federation": "Russia", "people s republic of china": "China", "prc": "China",
    "hong kong": "Hong Kong", "british hong kong": "Hong Kong", "czechoslovakia": "Czechoslovakia", "czech republic": "Czechia",
}


class Client:
    def __init__(self, token, cache, opener=urllib.request.urlopen, rate=25.0, log=print):
        self.token, self.cache, self.opener, self.log = token, cache, opener, log
        self.lock = threading.Lock()
        self.interval = 1.0 / rate
        self.next_at = 0.0
        self.requests = 0

    def get(self, path, params=None, max_age=MAX_AGE, trim=None):
        query = urllib.parse.urlencode(sorted((params or {}).items()))
        key = f"{path}?{query}"
        hit = self.cache.get(key)
        if hit and time.time() - hit["at"] < max_age:
            return hit["data"]
        for attempt in range(4):
            with self.lock:  # pace requests across threads
                wait = self.next_at - time.time()
                self.next_at = max(time.time(), self.next_at) + self.interval
            if wait > 0:
                time.sleep(wait)
            request = urllib.request.Request(f"{API}/{path}{'?' + query if query else ''}",
                                             headers={"Authorization": f"Bearer {self.token}", "Accept": "application/json"})
            try:
                with self.opener(request, timeout=30) as response:
                    data = json.loads(response.read().decode("utf-8"))
                if trim and data is not None:
                    data = trim(data)  # keep the cache small: only the fields this builder uses
                self.requests += 1
                with self.lock:
                    self.cache[key] = {"at": time.time(), "data": data}
                return data
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return None
                if error.code == 401:
                    raise RuntimeError("TMDB rejected the token (401). Check the TMDB_TOKEN secret.") from None
                if error.code == 429 or error.code >= 500:
                    time.sleep(2 * (attempt + 1))
                    continue
                raise RuntimeError(f"TMDB request {path} failed ({error.code}).") from None
            except (urllib.error.URLError, TimeoutError):
                time.sleep(2 * (attempt + 1))
        return None


def year_of(value):
    try:
        return int(str(value or "")[:4])
    except ValueError:
        return None


def compact_movie(movie):
    return {"id": movie["id"], "t": movie.get("title") or movie.get("original_title") or "", "ot": movie.get("original_title") or "",
            "y": year_of(movie.get("release_date")), "d": movie.get("release_date") or "", "p": movie.get("poster_path") or "",
            "b": movie.get("backdrop_path") or "", "va": round(movie.get("vote_average") or 0, 1), "vc": movie.get("vote_count") or 0,
            "pop": round(movie.get("popularity") or 0, 1), "g": movie.get("genre_ids") or [g["id"] for g in movie.get("genres", [])],
            "l": movie.get("original_language") or ""}


def birth_country(place):
    """Country from TMDB's free-text birthplace (its last comma-separated part), normalized; '' when unclear."""
    if not place:
        return ""
    last = place.split(",")[-1].strip().strip(".")
    key = " ".join("".join(ch.lower() if ch.isalnum() else " " for ch in last).split())
    if not key or any(ch.isdigit() for ch in key):
        return ""
    return COUNTRY_ALIASES.get(key, last[:40])


def trim_credits(data):
    return {"cast": [{"id": member["id"], "name": member.get("name", "")} for member in (data.get("cast") or [])[:5]],
            "crew": [{"id": member["id"], "name": member.get("name", ""), "job": "Director"} for member in data.get("crew") or [] if member.get("job") == "Director"]}


def trim_person(data):
    keep = ("id", "name", "profile_path", "popularity", "birthday", "deathday", "place_of_birth", "known_for_department")
    credit = lambda item, extra: {key: item.get(key) for key in ("id", "title", "original_title", "release_date", "vote_count", *extra)}
    credits = data.get("movie_credits") or {}
    return {**{key: data.get(key) for key in keep},
            "movie_credits": {"cast": [credit(item, ()) for item in credits.get("cast", [])],
                              "crew": [credit(item, ("job",)) for item in credits.get("crew", []) if item.get("job") == "Director"]}}


def pages(client, path, params, count):
    results = []
    for page in range(1, count + 1):
        data = client.get(path, {**params, "page": page}, max_age=20 * 3600)
        if not data:
            break
        results.extend(data.get("results", []))
        if page >= (data.get("total_pages") or 0):
            break
    return results


EXCLUDED_GENRES = "99,10402,10770"  # Documentary, Music, TV Movie


def weighted_score(movie, prior_votes=500, prior_mean=6.8):
    """Bayesian average: ratings with few votes are pulled toward a typical score."""
    votes = movie.get("vote_count") or 0
    return (votes * (movie.get("vote_average") or 0) + prior_votes * prior_mean) / (votes + prior_votes)


def rank(movies):
    unique = {movie["id"]: movie for movie in movies if movie.get("id")}
    return sorted(unique.values(), key=weighted_score, reverse=True)


def build_home(client, today):
    discover = lambda params, count=1: pages(client, "discover/movie", {"include_adult": "false", **params}, count)
    month_ahead = (today + timedelta(days=90)).isoformat()
    sections = [
        ("trending_week", "Trending this week", pages(client, "trending/movie/week", {}, 2)),
        ("trending_day", "Trending today", pages(client, "trending/movie/day", {}, 1)),
        ("popular", "Popular this week", pages(client, "movie/popular", {"region": "US"}, 2)),
        ("top_rated", "Highly rated films", pages(client, "movie/top_rated", {}, 2)),
        ("now_playing", "In theaters", pages(client, "movie/now_playing", {"region": "US"}, 1)),
        ("upcoming", "Upcoming releases", discover({"primary_release_date.gte": today.isoformat(), "primary_release_date.lte": month_ahead,
                                                    "region": "US", "with_release_type": "2|3", "sort_by": "popularity.desc"}, 2)),
    ]
    # Curated rows leave out documentaries, concert films and TV movies (fan-voted concert films otherwise top them)
    # and rank by a vote-weighted score, so a 9.3 from 180 votes doesn't outrank an 8.4 from 2,000.
    curated = {"without_genres": EXCLUDED_GENRES}
    gems = discover({**curated, "vote_average.gte": "7.2", "vote_count.gte": "150", "vote_count.lte": "3000", "sort_by": "vote_average.desc"}, 6)
    gems = rank([movie for movie in gems if (movie.get("vote_average") or 0) >= 7.2 and 150 <= (movie.get("vote_count") or 0) <= 3000
                 and (movie.get("popularity") or 0) <= 25])[:40]
    sections.append(("hidden_gems", "Hidden gems", gems))
    international = []
    for key, label, params in INTERNATIONAL:
        rows = rank(discover({**params, **curated, "vote_count.gte": "300", "sort_by": "vote_average.desc"}, 3))
        international.append({"key": key, "label": label, "params": params, "movies": [compact_movie(movie) for movie in rows[:40]]})
    decades = []
    for start in range(1950, (today.year // 10) * 10, 10):
        rows = rank(discover({**curated, "primary_release_date.gte": f"{start}-01-01", "primary_release_date.lte": f"{start + 9}-12-31",
                              "vote_average.gte": "7.0", "vote_count.gte": "100", "vote_count.lte": "1500", "sort_by": "vote_average.desc"}, 2))
        decades.append({"decade": start, "movies": [compact_movie(movie) for movie in rows[:20]]})
    return {"sections": [{"key": key, "label": label, "movies": [compact_movie(movie) for movie in rows if movie.get("id")][:40]}
                         for key, label, rows in sections],
            "international": international, "underrated": decades}


def compact_show(show):
    return {"id": show["id"], "t": show.get("name") or show.get("original_name") or "", "y": year_of(show.get("first_air_date")),
            "d": show.get("first_air_date") or "", "p": show.get("poster_path") or "", "b": show.get("backdrop_path") or "",
            "va": round(show.get("vote_average") or 0, 1), "vc": show.get("vote_count") or 0, "l": show.get("original_language") or ""}


TV_EXCLUDED_GENRES = "10763,10764,10767"  # News, Reality, Talk
TV_REGIONS = [("ko", "Korean dramas", {"with_original_language": "ko"}), ("gb", "British TV", {"with_origin_country": "GB"}),
              ("ja", "Japanese TV", {"with_original_language": "ja", "without_genres": f"16,{TV_EXCLUDED_GENRES}"}),
              ("es", "Spanish-language TV", {"with_original_language": "es"})]


def build_tv(client):
    """TV browse rows (the Movies & TV channel's TV Shows tab) and the TV genre list."""
    quality = {"vote_count.gte": "200", "sort_by": "vote_average.desc", "without_genres": TV_EXCLUDED_GENRES}
    sections = [("trending", "Trending shows", pages(client, "trending/tv/week", {}, 2)),
                ("popular", "Popular shows", pages(client, "tv/popular", {}, 2)),
                ("top_rated", "Top rated shows", rank(pages(client, "discover/tv", quality, 2))),
                ("on_air", "On the air this week", pages(client, "tv/on_the_air", {}, 1))]
    for key, label, params in TV_REGIONS:
        sections.append((key, label, rank(pages(client, "discover/tv", {**quality, **params}, 2))))
    genres = (client.get("genre/tv/list") or {}).get("genres", [])
    return {"genres": [{"id": genre["id"], "name": genre["name"]} for genre in genres],
            "sections": [{"key": key, "label": label, "shows": [compact_show(show) for show in rows if show.get("id")][:40]} for key, label, rows in sections]}


def build_pool(client, count_pages=125):
    """Widely seen films across eras: most voted overall, plus the most voted per decade."""
    pool = {}
    for movie in pages(client, "discover/movie", {"sort_by": "vote_count.desc", "include_adult": "false"}, count_pages // 2):
        pool[movie["id"]] = movie
    for start in range(1920, 2030, 10):
        for movie in pages(client, "discover/movie", {"sort_by": "vote_count.desc", "include_adult": "false",
                                                      "primary_release_date.gte": f"{start}-01-01", "primary_release_date.lte": f"{start + 9}-12-31"}, 6):
            pool.setdefault(movie["id"], movie)
    return pool


def build_people(client, pool, popular_pages=25, workers=8, log=print):
    credits = {}
    with ThreadPoolExecutor(workers) as executor:
        for movie_id, data in zip(pool, executor.map(lambda movie_id: client.get(f"movie/{movie_id}/credits", trim=trim_credits), pool)):
            credits[movie_id] = data or {}
    actor_ids, director_ids = {}, {}
    for movie_id, data in credits.items():
        for member in (data.get("cast") or [])[:5]:
            actor_ids[member["id"]] = actor_ids.get(member["id"], 0) + 1
        for member in data.get("crew") or []:
            if member.get("job") == "Director":
                director_ids[member["id"]] = director_ids.get(member["id"], 0) + 1
    # Actors billed in the top five of at least two pool films, plus whoever is popular on TMDB right now.
    actor_ids = {person_id: count for person_id, count in actor_ids.items() if count >= 2}
    for person in pages(client, "person/popular", {}, popular_pages):
        if person.get("known_for_department") == "Acting":
            actor_ids.setdefault(person["id"], 0)
    directors = list(director_ids)
    wanted = list(dict.fromkeys(list(actor_ids) + directors))
    log(f"{len(pool)} films, {len(actor_ids)} actors, {len(directors)} directors; fetching {len(wanted)} profiles")
    details = {}
    with ThreadPoolExecutor(workers) as executor:
        for person_id, data in zip(wanted, executor.map(lambda person_id: client.get(f"person/{person_id}", {"append_to_response": "movie_credits"}, trim=trim_person), wanted)):
            if data:
                details[person_id] = data

    def entry(person, role):
        movie_credits = person.get("movie_credits") or {}
        if role == "actor":
            films = [credit for credit in movie_credits.get("cast", []) if credit.get("release_date")]
        else:
            films = [credit for credit in movie_credits.get("crew", []) if credit.get("job") == "Director" and credit.get("release_date")]
        unique = {credit["id"]: credit for credit in films}
        years = sorted(year for year in (year_of(credit.get("release_date")) for credit in unique.values()) if year)
        known = sorted(unique.values(), key=lambda credit: -(credit.get("vote_count") or 0))[:3]
        return {"id": person["id"], "n": person.get("name", ""), "p": person.get("profile_path") or "", "pop": round(person.get("popularity") or 0, 1),
                "b": person.get("birthday") or "", "dd": person.get("deathday") or "", "bp": person.get("place_of_birth") or "",
                "c": birth_country(person.get("place_of_birth")), "mc": len(unique), "fy": years[0] if years else None, "ly": years[-1] if years else None,
                "k": [[credit["id"], credit.get("title") or credit.get("original_title") or ""] for credit in known]}

    actors = [entry(details[person_id], "actor") for person_id in actor_ids if person_id in details]
    directors_out = [entry(details[person_id], "director") for person_id in directors if person_id in details]
    actors = sorted([person for person in actors if person["mc"] >= 3], key=lambda person: -person["pop"])
    directors_out = sorted([person for person in directors_out if person["mc"] >= 2], key=lambda person: -person["pop"])
    return actors, directors_out


def build_catalog(client):
    genres = (client.get("genre/movie/list") or {}).get("genres", [])
    providers = (client.get("watch/providers/movie", {"watch_region": "US"}) or {}).get("results", [])
    providers = sorted(providers, key=lambda provider: (provider.get("display_priorities", {}).get("US", provider.get("display_priority", 999))))[:60]
    languages = client.get("configuration/languages") or []
    countries = client.get("configuration/countries") or []
    return {"genres": [{"id": genre["id"], "name": genre["name"]} for genre in genres],
            "providers": [{"id": provider["provider_id"], "name": provider["provider_name"], "logo": provider.get("logo_path") or ""} for provider in providers],
            "languages": sorted([{"code": language["iso_639_1"], "name": language.get("english_name") or language["iso_639_1"]} for language in languages], key=lambda item: item["name"]),
            "countries": sorted([{"code": country["iso_3166_1"], "name": country.get("english_name") or country["iso_3166_1"]} for country in countries], key=lambda item: item["name"])}


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))


def main():
    now = datetime.now(timezone.utc)
    OUT.mkdir(parents=True, exist_ok=True)
    token = os.environ.get("TMDB_TOKEN", "").strip()
    proxy = os.environ.get("TMDB_PROXY_URL", "").strip()
    if proxy and not proxy.startswith("https://"):
        proxy = ""
    config = {"generatedAt": now.isoformat(timespec="seconds"), "proxy": proxy, "imageBase": "https://image.tmdb.org/t/p/", "snapshot": bool(token)}
    if not token:
        write(OUT / "config.json", config)
        print("TMDB_TOKEN isn't set: wrote config.json only (Movies uses its Wikidata features until a token is added).")
        return 0
    try:
        cache = json.loads(CACHE_FILE.read_text()) if CACHE_FILE.exists() else {}
    except (OSError, ValueError):
        cache = {}
    cache = {key: value for key, value in cache.items() if time.time() - value.get("at", 0) < 180 * 24 * 3600}  # 6-month ceiling
    client = Client(token, cache)
    today = date.today()
    catalog = build_catalog(client)
    home = build_home(client, today)
    tv = build_tv(client)
    pool = build_pool(client)
    actors, directors = build_people(client, pool)
    stamp = now.isoformat(timespec="seconds")
    write(OUT / "catalog.json", {"generatedAt": stamp, **catalog})
    write(OUT / "home.json", {"generatedAt": stamp, **home})
    write(OUT / "tv.json", {"generatedAt": stamp, **tv})
    write(OUT / "movies.json", {"generatedAt": stamp, "movies": [compact_movie(movie) for movie in sorted(pool.values(), key=lambda movie: -(movie.get("vote_count") or 0))]})
    write(OUT / "people" / "actors.json", {"generatedAt": stamp, "people": actors})
    write(OUT / "people" / "directors.json", {"generatedAt": stamp, "people": directors})
    write(OUT / "config.json", config)
    write(CACHE_FILE, cache)
    print(f"Movies snapshot: {len(pool)} films, {len(actors)} actors, {len(directors)} directors, {sum(len(row["shows"]) for row in tv["sections"])} shows; {client.requests} TMDB requests.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
