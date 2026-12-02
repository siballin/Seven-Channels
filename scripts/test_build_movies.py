"""Tests for build_movies.py with a fake TMDB. Run: python3 scripts/test_build_movies.py"""

from datetime import date
import io
import json
from pathlib import Path
import sys
import urllib.parse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_movies as bm  # noqa: E402


def movie(movie_id, title, year, votes=500, vote=7.5, popularity=10):
    return {"id": movie_id, "title": title, "original_title": title, "release_date": f"{year}-05-01", "poster_path": f"/{movie_id}.jpg",
            "vote_average": vote, "vote_count": votes, "popularity": popularity, "genre_ids": [18], "original_language": "en"}


POOL = [movie(1, "One", 1994, 30000), movie(2, "Two", 2010, 20000), movie(3, "Three", 1972, 15000)]
CREDITS = {1: {"cast": [{"id": 100, "name": "Star"}], "crew": [{"id": 200, "name": "Auteur", "job": "Director"}, {"id": 300, "name": "Editor X", "job": "Editor"}]},
           2: {"cast": [{"id": 100, "name": "Star"}, {"id": 101, "name": "Once"}], "crew": [{"id": 200, "name": "Auteur", "job": "Director"}]},
           3: {"cast": [{"id": 102, "name": "Classic"}], "crew": [{"id": 201, "name": "Old Master", "job": "Director"}]}}
PEOPLE = {
    101: {"id": 101, "name": "Once", "popularity": 80, "known_for_department": "Acting",
          "movie_credits": {"cast": [{"id": 2, "title": "Two", "release_date": "2010-05-01", "vote_count": 20000}], "crew": []}},
    100: {"id": 100, "name": "Star", "birthday": "1970-01-01", "place_of_birth": "Los Angeles, California, USA", "popularity": 50, "known_for_department": "Acting",
          "movie_credits": {"cast": [{"id": 1, "title": "One", "release_date": "1994-05-01", "vote_count": 30000}, {"id": 2, "title": "Two", "release_date": "2010-05-01", "vote_count": 20000},
                                     {"id": 9, "title": "Nine", "release_date": "2020-01-01", "vote_count": 10}], "crew": []}},
    200: {"id": 200, "name": "Auteur", "birthday": "1960-01-01", "place_of_birth": "London, England, UK", "popularity": 20, "known_for_department": "Directing",
          "movie_credits": {"cast": [], "crew": [{"id": 1, "title": "One", "release_date": "1994-05-01", "vote_count": 1, "job": "Director"},
                                                 {"id": 2, "title": "Two", "release_date": "2010-05-01", "vote_count": 1, "job": "Director"},
                                                 {"id": 2, "title": "Two", "release_date": "2010-05-01", "vote_count": 1, "job": "Writer"}]}},
    201: {"id": 201, "name": "Old Master", "deathday": "1999-01-01", "place_of_birth": "Tokyo, Japan", "popularity": 5, "known_for_department": "Directing",
          "movie_credits": {"cast": [], "crew": [{"id": 3, "title": "Three", "release_date": "1972-05-01", "vote_count": 1, "job": "Director"},
                                                 {"id": 4, "title": "Four", "release_date": "1975-05-01", "vote_count": 1, "job": "Director"}]}},
}
requests = []


class Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def opener(request, timeout=30):
    url = urllib.parse.urlparse(request.full_url)
    assert request.headers["Authorization"] == "Bearer TOKEN"
    path = url.path.replace("/3/", "", 1)
    query = dict(urllib.parse.parse_qsl(url.query))
    requests.append(path)
    if path == "discover/movie" and query.get("vote_count.lte") == "3000":
        data = {"results": [movie(5, "Gem", 2001, 400, 7.8, 3), movie(6, "Hit", 2023, 9000, 7.9, 300)] + POOL, "total_pages": 1}
    elif path == "discover/movie":
        data = {"results": POOL if query.get("page") == "1" else [], "total_pages": 1}
    elif path.startswith("movie/") and path.endswith("/credits"):
        data = CREDITS[int(path.split("/")[1])]
    elif path.startswith("person/") and path != "person/popular":
        data = PEOPLE[int(path.split("/")[1])]
    elif path == "person/popular":
        data = {"results": [{"id": 101, "known_for_department": "Acting"}], "total_pages": 1}
    elif path == "genre/tv/list":
        data = {"genres": [{"id": 18, "name": "Drama"}, {"id": 10765, "name": "Sci-Fi & Fantasy"}]}
    elif path.startswith(("tv/", "trending/tv", "discover/tv")):
        data = {"results": [{"id": 70, "name": "Show", "first_air_date": "2019-04-01", "vote_average": 8.4, "vote_count": 900, "poster_path": "/s.jpg"}], "total_pages": 1}
    elif path == "genre/movie/list":
        data = {"genres": [{"id": 18, "name": "Drama"}]}
    elif path == "watch/providers/movie":
        data = {"results": [{"provider_id": 8, "provider_name": "Netflix", "logo_path": "/n.png", "display_priorities": {"US": 1}}]}
    elif path.startswith("configuration/"):
        data = [{"iso_639_1": "en", "english_name": "English"}] if "languages" in path else [{"iso_3166_1": "US", "english_name": "United States of America"}]
    else:
        data = {"results": [movie(5, "Gem", 2001, 400, 7.8, 3), movie(6, "Hit", 2023, 9000, 7.9, 300)], "total_pages": 1}
    return Response(json.dumps(data).encode())


def main():
    assert bm.birth_country("Los Angeles, California, USA") == "United States"
    assert bm.birth_country("Seoul, South Korea") == "South Korea"
    assert bm.birth_country("London, England, UK") == "United Kingdom"
    assert bm.birth_country("") == "" and bm.birth_country("1950") == ""
    cache = {}
    client = bm.Client("TOKEN", cache, opener, rate=1000, log=lambda *args: None)
    pool = bm.build_pool(client, count_pages=2)
    assert set(pool) == {1, 2, 3}
    actors, directors = bm.build_people(client, pool, popular_pages=1, workers=2, log=lambda *args: None)
    # Actor 100 is top-billed in two pool films; 102 only once and not popular, so skipped; 101 is popular but has too few films.
    assert [person["n"] for person in actors] == ["Star"], actors
    assert actors[0]["mc"] == 3 and actors[0]["c"] == "United States" and actors[0]["fy"] == 1994 and actors[0]["ly"] == 2020
    assert {person["n"] for person in directors} == {"Auteur", "Old Master"}
    auteur = next(person for person in directors if person["n"] == "Auteur")
    assert auteur["mc"] == 2 and auteur["c"] == "United Kingdom"  # writing credit not counted as directing
    assert next(person for person in directors if person["n"] == "Old Master")["dd"] == "1999-01-01"
    # Cached responses are trimmed and reused.
    before = len(requests)
    bm.build_people(client, pool, popular_pages=1, workers=2, log=lambda *args: None)
    assert len(requests) == before, requests[before:]  # everything comes from the cache on a second run
    assert "known_for_department" in cache[next(key for key in cache if key.startswith("person/100"))]["data"]
    assert len(cache[next(key for key in cache if key.startswith("movie/1/credits"))]["data"]["crew"]) == 1  # editor dropped
    home = bm.build_home(client, date(2026, 11, 30))
    sections = {section["key"]: section for section in home["sections"]}
    assert [item["t"] for item in sections["hidden_gems"]["movies"]] == ["Gem"], sections["hidden_gems"]  # popular film excluded
    assert len(home["international"]) == len(bm.INTERNATIONAL) and home["underrated"][0]["decade"] == 1950
    catalog = bm.build_catalog(client)
    assert catalog["genres"] == [{"id": 18, "name": "Drama"}] and catalog["providers"][0]["name"] == "Netflix"
    tv = bm.build_tv(client)
    assert len(tv["sections"]) == 4 + len(bm.TV_REGIONS) and tv["genres"][1]["name"] == "Sci-Fi & Fantasy"
    assert tv["sections"][0]["shows"] == [{"id": 70, "t": "Show", "y": 2019, "d": "2019-04-01", "p": "/s.jpg", "b": "", "va": 8.4, "vc": 900, "l": ""}]
    print("build_movies tests passed")


if __name__ == "__main__":
    main()
