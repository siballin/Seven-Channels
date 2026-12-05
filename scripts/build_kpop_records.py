#!/usr/bin/env python3
"""Build K-pop records (data/kpop/records.json) from English Wikipedia's documented tables (CC BY-SA 4.0).

What is collected, each row cited with its page:
- Music show winners: Music Bank, Inkigayo, M Countdown, Show! Music Core, Show Champion and The Show, from the
  "List of <show> Chart winners (<year>)" pages: episode, date, artist (with links), song, points where published,
  and the page's own Triple Crown marker (†). Each program's rules differ, so a Triple Crown is only shown where the
  page marks one; win counts and streaks are computed from the rows.
- Grand prizes (Daesang) and other headline awards from each award's winner-list pages (MAMA, Melon Music Awards,
  Golden Disc Awards, Seoul Music Awards, Korean Music Awards, Circle Chart Music Awards). Only winners are listed on
  those pages, so the data is winners; nominations are not inferred.
- Circle (formerly Gaon) Digital and Album Chart number ones by year, and the best-selling albums in South Korea list.
  Figures keep the page's own chart and methodology; nothing is added across charts.
- Survival shows: contestants and final rankings from the shows' contestant tables.

Pages are cached in .cache/kpop-records (kept by actions/cache). Past years rarely change and are refreshed every 60
days; the current and previous year every run. Wikipedia asks for a slow, identified client: requests are spaced and
429 responses are retried after a pause. If Wikipedia fails, the previous records are kept.

Artists are matched to the idol directory (data/idols/) by their Wikipedia link first, then by name, so records link to
artist pages; unmatched names stay as plain text.

Usage: python3 scripts/build_kpop_records.py [--offline] [--years 2012-2026]
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import sys
import time
import unicodedata
import urllib.parse
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_ufc import WikiTables  # noqa: E402  (shared MediaWiki table parser)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "kpop" / "records.json"
CACHE = ROOT / ".cache" / "kpop-records"
IDOLS = ROOT / "data" / "idols"
WIKI_API = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "SevenChannels/1.0 (personal static site; K-pop records; https://github.com/siballin/Seven-Channels)"
PAUSE = float(os.environ.get("KPOP_RECORDS_PAUSE", "2.5"))
MAX_PAGES = int(os.environ.get("KPOP_RECORDS_MAX_PAGES", "260"))

SHOWS = [
    {"id": "music-bank", "name": "Music Bank", "network": "KBS2", "page": "List of Music Bank Chart winners ({year})", "from": 2008, "wiki": "Music_Bank_(TV_series)"},
    {"id": "inkigayo", "name": "Inkigayo", "network": "SBS", "page": "List of Inkigayo Chart winners ({year})", "from": 2010, "wiki": "Inkigayo"},
    {"id": "m-countdown", "name": "M Countdown", "network": "Mnet", "page": "List of M Countdown Chart winners ({year})", "from": 2008, "wiki": "M_Countdown"},
    {"id": "music-core", "name": "Show! Music Core", "network": "MBC", "page": "List of Show! Music Core Chart winners ({year})", "from": 2013, "wiki": "Show!_Music_Core"},
    {"id": "show-champion", "name": "Show Champion", "network": "MBC M", "page": "List of Show Champion Chart winners ({year})", "from": 2012, "wiki": "Show_Champion"},
    {"id": "the-show", "name": "The Show", "network": "SBS M", "page": "List of The Show Chart winners ({year})", "from": 2012, "wiki": "The_Show_(South_Korean_TV_program)"},
]

AWARDS = [
    {"id": "mama", "name": "MAMA Awards", "pages": [("Artist of the Year", "MAMA Award for Artist of the Year", True), ("Song of the Year", "MAMA Award for Song of the Year", True),
                                                     ("Album of the Year", "MAMA Award for Album of the Year", True)]},
    {"id": "melon", "name": "Melon Music Awards", "pages": [("Artist of the Year", "Melon Music Award for Artist of the Year", True), ("Song of the Year", "Melon Music Award for Song of the Year", True),
                                                             ("Album of the Year", "Melon Music Award for Album of the Year", True)]},
    {"id": "golden-disc", "name": "Golden Disc Awards", "pages": [("", "Golden Disc Awards", False)]},
    {"id": "seoul", "name": "Seoul Music Awards", "pages": [("", "Seoul Music Awards", False)]},
    {"id": "korean-music", "name": "Korean Music Awards", "pages": [("", "Korean Music Awards", False)]},
    {"id": "circle", "name": "Circle Chart Music Awards", "pages": [("", "Circle Chart Music Awards", False)]},
]

SURVIVAL = [
    ("Produce 101 (season 1)", "List of Produce 101 contestants", "Produce_101_season_1", "I.O.I"),
    ("Produce 101 Season 2", "List of Produce 101 season 2 contestants", "Produce_101_season_2", "Wanna One"),
    ("Produce 48", "List of Produce 48 contestants", "Produce_48", "Iz*One"),
    ("Produce X 101", "List of Produce X 101 contestants", "Produce_X_101", "X1"),
    ("I-Land", "I-Land", "I-Land", "Enhypen"),
    ("Girls Planet 999", "Girls Planet 999", "Girls_Planet_999", "Kep1er"),
    ("Boys Planet", "Boys Planet", "Boys_Planet", "Zerobaseone"),
    ("I-Land 2", "I-Land 2", "I-Land_2", "Izna"),
    ("R U Next?", "R U Next?", "R_U_Next%3F", "Illit"),
    ("Universe Ticket", "Universe Ticket", "Universe_Ticket", "Unis"),
    ("Sixteen", "Sixteen (TV series)", "Sixteen_(TV_series)", "Twice"),
    ("Idol School", "Idol School (2017 TV series)", "Idol_School_(2017_TV_series)", "Fromis 9"),
    ("Boys Planet 2025", "Boys Planet (season 2)", "Boys_Planet_(season_2)", ""),
    ("Girls Planet 999 / Queendom Puzzle", "Queendom Puzzle", "Queendom_Puzzle", "El7z Up"),
]


class BoldTables(WikiTables):
    """WikiTables that also notes bold text in a cell (award pages bold the winner and list nominees plainly)."""

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if tag in ("b", "strong") and self.cell is not None and not self.skip_tag:
            self.cell["bold"] = True


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def fold(text):
    value = unicodedata.normalize("NFKD", str(text or "").replace("*", "").replace("‐", "-"))
    value = "".join(ch for ch in value if not unicodedata.combining(ch)).lower()
    return re.sub(r"[^\w]+", "", value, flags=re.UNICODE)


class Wiki:
    def __init__(self, offline=False, max_pages=MAX_PAGES):
        self.offline = offline
        self.fetched = 0
        self.max_pages = max_pages
        self.last = 0.0

    def html(self, title, max_age_days):
        """Page HTML from the cache when fresh enough, else from Wikipedia (None when the page doesn't exist)."""
        path = CACHE / "pages" / (re.sub(r"[^\w.-]+", "_", title)[:150] + ".json")
        cached = None
        try:
            cached = json.loads(path.read_text())
        except (OSError, ValueError):
            pass
        if cached:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(cached["fetchedAt"])
            if self.offline or age < timedelta(days=max_age_days) or self.fetched >= self.max_pages:
                return cached.get("html"), cached.get("revid"), cached["fetchedAt"]
        if self.offline or self.fetched >= self.max_pages:
            return None, None, None
        url = f"{WIKI_API}?action=parse&format=json&formatversion=2&redirects=1&prop=text|revid&page={urllib.parse.quote(title)}"
        data = None
        for attempt in range(5):
            wait = self.last + PAUSE - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.last = time.monotonic()
            try:
                with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=60) as response:
                    data = json.loads(response.read().decode("utf-8"))
                break
            except HTTPError as error:
                if error.code == 429 or error.code >= 500:
                    retry = error.headers.get("Retry-After")
                    time.sleep(min(60, int(retry) if retry and retry.isdigit() else 10 * (attempt + 1)))
                    continue
                raise
            except (URLError, TimeoutError, OSError):
                time.sleep(5 * (attempt + 1))
        self.fetched += 1
        if data is None:
            return (cached or {}).get("html"), (cached or {}).get("revid"), (cached or {}).get("fetchedAt")
        if "parse" not in data:
            entry = {"fetchedAt": now_iso(), "html": None, "revid": None}
        else:
            entry = {"fetchedAt": now_iso(), "html": data["parse"]["text"], "revid": data["parse"].get("revid")}
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(entry))
        return entry["html"], entry["revid"], entry["fetchedAt"]

    def tables(self, title, max_age_days):
        html, revid, fetched = self.html(title, max_age_days)
        if not html:
            return None, revid, fetched
        parser = BoldTables()
        parser.feed(html)
        return parser.tables, revid, fetched


def expand(rows):
    """Fill rowspans: each cell with rowspan N is repeated in the next N-1 rows at the same column."""
    out, carry = [], {}
    for row in rows:
        cells, col, source = [], 0, list(row)
        while source or carry.get(col):
            if carry.get(col):
                cell, left = carry[col]
                cells.append(cell)
                if left > 1:
                    carry[col] = (cell, left - 1)
                else:
                    del carry[col]
                col += 1
                continue
            cell = source.pop(0)
            cells.append(cell)
            if cell.get("rowspan", 1) > 1:
                carry[col] = (cell, cell["rowspan"] - 1)
            col += 1
        out.append(cells)
    return out


def clean(text):
    text = re.sub(r"\[\w*\s*\d*\]", "", str(text or ""))
    return re.sub(r"\s+", " ", text).strip().strip('"“”').strip()


def header_map(row):
    names = [fold(cell["text"]) for cell in row]
    def find(*keys):
        for key in keys:
            for index, name in enumerate(names):
                if name.startswith(key):
                    return index
        return None
    return {"episode": find("episode", "ep"), "date": find("date", "airdate", "broadcastdate"), "artist": find("artist", "singer", "winner"),
            "song": find("song", "title"), "points": find("points", "score", "totalpoints", "total")}


MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], 1)}


def parse_date(text, year):
    match = re.search(r"([A-Za-z]+)\s+(\d{1,2})", text or "")
    if match and match.group(1).lower() in MONTHS:
        return f"{year}-{MONTHS[match.group(1).lower()]:02d}-{int(match.group(2)):02d}"
    match = re.search(r"(\d{4})[.-](\d{1,2})[.-](\d{1,2})", text or "")
    if match:
        return f"{match.group(1)}-{int(match.group(2)):02d}-{int(match.group(3)):02d}"
    return ""


def show_rows(tables, year):
    """Winner rows from a show's yearly page."""
    out = []
    for table in tables:
        if "wikitable" not in table.get("class", "") or len(table["rows"]) < 3:
            continue
        head = header_map(table["rows"][0])
        if head["artist"] is None or head["song"] is None or head["date"] is None:
            continue
        for row in expand(table["rows"][1:]):
            if len(row) <= max(i for i in head.values() if i is not None):
                continue
            artist = row[head["artist"]]
            song = row[head["song"]]
            text = clean(artist["text"])
            if not text or text in ("—", "-", "No show", "No winner") or re.search(r"no (show|broadcast|winner|chart)", " ".join(c["text"] for c in row), re.I):
                continue
            joined = " ".join(c["text"] for c in row)
            points = None
            if head["points"] is not None and head["points"] < len(row):
                digits = re.sub(r"[^\d]", "", row[head["points"]]["text"].split("(")[0])
                points = int(digits) if digits and len(digits) < 8 else None
            out.append({"date": parse_date(row[head["date"]]["text"], year), "episode": re.sub(r"[^\d,]", "", clean(row[head["episode"]]["text"])) if head["episode"] is not None else "",
                        "artist": clean(re.sub(r"[†‡*]+", "", artist["text"])), "artistLinks": artist.get("links", [])[:4],
                        "song": clean(re.sub(r"[†‡*]+", "", song["text"])), "songLink": (song.get("links") or [""])[0],
                        "points": points, "tripleCrown": "†" in joined})
    return [row for row in out if row["date"]]


SKIP_HEADINGS = re.compile(r"ceremon|host venue|most (wins|award|grand)|records|references|see also", re.I)


def link_name(link):
    return re.sub(r"\s*\(.*\)$", "", urllib.parse.unquote(link).replace("_", " ")).strip()


def year_rows(tables, award_name, category):
    """Rows from an award's winner-list page. Category pages (category given) bold the winner and list nominees under
    it; main award pages have one table per category under its heading, listing winners only."""
    out = []
    for table in tables or []:
        if "wikitable" not in table.get("class", "") or len(table["rows"]) < 2:
            continue
        heading = table.get("h3") or table.get("h2") or ""
        if not category and SKIP_HEADINGS.search(heading):
            continue
        names = [fold(c["text"]) for c in table["rows"][0]]
        year_col = next((i for i, n in enumerate(names) if n.startswith("year")), None)
        winner_col = next((i for i, n in enumerate(names) if n.startswith(("winner", "artist", "recipient", "nominee", "musician", "group", "solo"))), None)
        work_col = next((i for i, n in enumerate(names) if n.startswith(("song", "album", "work", "record"))), None)
        cat_col = next((i for i, n in enumerate(names) if n.startswith(("category", "award", "prize"))), None)
        if year_col is None or winner_col is None:
            continue
        bold_rows = bool(category) and any(c.get("bold") for r in table["rows"][1:] for c in r)
        for row in expand(table["rows"][1:]):
            if len(row) <= max(year_col, winner_col):
                continue
            year = re.search(r"(19|20)\d{2}", row[year_col]["text"])
            cell = row[winner_col]
            winner = clean(cell["text"])
            if not year or not winner or winner in ("—", "-", "N/A", "Not awarded", "No award"):
                continue
            cat = category or heading
            if cat_col is not None and cat_col < len(row) and clean(row[cat_col]["text"]):
                cat = f"{heading}: {clean(row[cat_col]['text'])}" if not category and heading else clean(row[cat_col]["text"])
            won = bool(cell.get("bold")) if bold_rows else True
            work = clean(row[work_col]["text"]) if work_col is not None and work_col < len(row) else ""
            people = [link for link in cell.get("links", []) if not link.startswith(("File:", "Help:"))]
            # A cell naming several winners ("Ateez, Zerobaseone, ...") becomes one row per linked artist.
            entries = [(link_name(link), [link]) for link in people] if len(people) > 1 and not work else [(winner, people[:4])]
            for name, links in entries:
                out.append({"award": award_name, "category": cat, "year": int(year.group(0)), "winner": name, "won": won, "winnerLinks": links,
                            "work": work, "daesang": bool(re.search(r"daesang|grand prize", cat, re.I)) or bool(category)})
    return out


def number_one_rows(tables, chart, year):
    out = []
    for table in tables or []:
        if "wikitable" not in table.get("class", "") or len(table["rows"]) < 3:
            continue
        names = [fold(c["text"]) for c in table["rows"][0]]
        date_col = next((i for i, n in enumerate(names) if n.startswith(("week", "date", "issue", "chartdate"))), None)
        artist_col = next((i for i, n in enumerate(names) if n.startswith("artist")), None)
        title_col = next((i for i, n in enumerate(names) if n.startswith(("song", "album", "title"))), None)
        if date_col is None or artist_col is None or title_col is None:
            continue
        for row in expand(table["rows"][1:]):
            if len(row) <= max(date_col, artist_col, title_col):
                continue
            artist = clean(row[artist_col]["text"])
            if not artist:
                continue
            out.append({"chart": chart, "week": parse_date(row[date_col]["text"], year) or clean(row[date_col]["text"]),
                        "artist": artist, "artistLinks": row[artist_col].get("links", [])[:4], "title": clean(row[title_col]["text"]), "year": year})
    return out


def best_selling_rows(tables):
    out = []
    for table in tables or []:
        if "wikitable" not in table.get("class", "") or len(table["rows"]) < 3:
            continue
        names = [fold(c["text"]) for c in table["rows"][0]]
        album_col = next((i for i, n in enumerate(names) if n.startswith("album")), None)
        artist_col = next((i for i, n in enumerate(names) if n.startswith("artist")), None)
        sales_col = next((i for i, n in enumerate(names) if n.startswith(("sales", "copies", "certified"))), None)
        year_col = next((i for i, n in enumerate(names) if n.startswith(("year", "released", "release"))), None)
        if album_col is None or artist_col is None or sales_col is None:
            continue
        for row in expand(table["rows"][1:]):
            if len(row) <= max(album_col, artist_col, sales_col):
                continue
            digits = re.sub(r"[^\d]", "", re.split(r"[\[(]", row[sales_col]["text"])[0])
            if not digits:
                continue
            out.append({"album": clean(re.sub(r"[†‡*]+", "", row[album_col]["text"])), "artist": clean(row[artist_col]["text"]), "artistLinks": row[artist_col].get("links", [])[:4],
                        "sales": int(digits), "salesText": clean(row[sales_col]["text"]), "year": clean(row[year_col]["text"]) if year_col is not None and year_col < len(row) else "",
                        "table": table.get("h3") or table.get("h2") or ""})
    return out


def find_header(rows, *groups):
    """The first of the top three rows that has a column for each key group; returns (row index, [column per group])."""
    for index, row in enumerate(rows[:3]):
        names = [fold(c["text"]) for c in row]
        cols = []
        for keys in groups:
            col = next((i for i, n in enumerate(names) if n.startswith(keys)), None)
            cols.append(col)
        if all(c is not None for c in cols[:2]):
            return index, cols
    return None, None


def contestant_rows(tables):
    """Contestants (name, company) from the first contestant table, with final ranks from a 'Result'/'Final' table."""
    contestants, ranks = [], {}
    for table in tables or []:
        if "wikitable" not in table.get("class", "") or len(table["rows"]) < 4:
            continue
        heading = f"{table.get('h2', '')} {table.get('h3', '')}"
        start, cols = find_header(table["rows"], ("name", "contestant", "trainee"), ("company", "agency", "label"), ("rank", "#", "final"))
        if start is None:
            continue
        name_col, company_col, rank_col = cols
        rows = expand(table["rows"][start + 1:])
        if re.search(r"result|final", heading, re.I) and rank_col is not None:
            for row in rows:
                if len(row) <= max(name_col, rank_col):
                    continue
                digits = re.search(r"\d+", row[rank_col]["text"])
                name = clean(re.sub(r"\(.*?\)", "", row[name_col]["text"]))
                if digits and name:
                    ranks[fold(name)] = (int(digits.group(0)), name, clean(row[company_col]["text"]) if company_col is not None and company_col < len(row) else "")
            continue
        if contestants:
            continue
        for row in rows:
            if len(row) <= max(name_col, company_col):
                continue
            name = clean(re.sub(r"\(.*?\)", "", row[name_col]["text"]))
            if not name or len(name) > 60 or re.match(r"^(ep\.?\s*\d+|\d+|#)$", name, re.I):
                continue
            contestants.append({"name": name, "links": row[name_col].get("links", [])[:2], "company": clean(row[company_col]["text"]), "rank": None})
    seen = set()
    unique = []
    for row in contestants:
        if row["name"] not in seen:
            seen.add(row["name"])
            row["rank"] = (ranks.get(fold(row["name"])) or (None,))[0]
            unique.append(row)
    known = {fold(r["name"]) for r in unique}
    for key, (rank, name, company) in ranks.items():
        if key not in known:
            unique.append({"name": name, "links": [], "company": company, "rank": rank})
    return unique


def load_directory():
    """Name and Wikipedia-title index of the idol directory, for linking records to artist pages."""
    groups = json.loads((IDOLS / "groups.json").read_text()).get("groups", {}) if (IDOLS / "groups.json").exists() else {}
    index = json.loads((IDOLS / "index.json").read_text()) if (IDOLS / "index.json").exists() else {}
    by_name, by_wiki = {}, {}
    for group in groups.values():
        for name in [group.get("name"), group.get("ko")] + list(group.get("aliases") or []):
            if name:
                by_name.setdefault(fold(name), group["id"])
        page = (group.get("photo") or {}).get("wikipedia") or ""
        if (group.get("bio") or {}).get("url"):
            title = urllib.parse.unquote(group["bio"]["url"].rsplit("/", 1)[-1])
            by_wiki[title] = group["id"]
    for person in index.get("people") or []:
        for name in [person.get("n"), person.get("k")] + list(person.get("a") or []):
            if name:
                by_name.setdefault(fold(name), person["id"])
    return by_name, by_wiki


def link_artist(text, links, by_name, by_wiki):
    for link in links or []:
        if link in by_wiki:
            return by_wiki[link]
    for link in links or []:
        key = fold(re.sub(r"_\(.*\)$", "", link).replace("_", " "))
        if key in by_name:
            return by_name[key]
    return by_name.get(fold(text), "")


def build(offline=False, years=None):
    wiki = Wiki(offline=offline)
    this_year = datetime.now(timezone.utc).year
    years = years or (2008, this_year)
    by_name, by_wiki = load_directory()
    previous = {}
    try:
        previous = json.loads(OUT.read_text())
    except (OSError, ValueError):
        pass
    sources = []

    def cite(title, revid, fetched):
        sources.append({"page": title, "url": f"https://en.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}", "revid": revid, "fetchedAt": fetched})

    shows = []
    for show in SHOWS:
        wins = []
        for year in range(max(show["from"], years[0]), years[1] + 1):
            title = show["page"].format(year=year)
            max_age = 1 if year >= this_year - 1 else 60
            tables, revid, fetched = wiki.tables(title, max_age)
            if not tables:
                continue
            cite(title, revid, fetched)
            for row in show_rows(tables, year):
                row["artistId"] = link_artist(row["artist"], row["artistLinks"], by_name, by_wiki)
                row["source"] = len(sources) - 1
                wins.append(row)
        wins.sort(key=lambda r: r["date"])
        shows.append({"id": show["id"], "name": show["name"], "network": show["network"], "wiki": f"https://en.wikipedia.org/wiki/{show['wiki']}", "wins": wins})

    awards = []
    for award in AWARDS:
        rows = []
        for category, title, _ in award["pages"]:
            tables, revid, fetched = wiki.tables(title, 7)
            if not tables:
                continue
            cite(title, revid, fetched)
            for row in year_rows(tables, award["name"], category):
                row["winnerId"] = link_artist(row["winner"], row["winnerLinks"], by_name, by_wiki)
                row["source"] = len(sources) - 1
                rows.append(row)
        awards.append({"id": award["id"], "name": award["name"], "wins": sorted(rows, key=lambda r: (-r["year"], r["category"]))})

    charts = {"digital": [], "album": []}
    for year in range(max(2010, years[0]), years[1] + 1):
        for key, label, page in (("digital", "Circle Digital Chart", f"List of Circle Digital Chart number ones of {year}"),
                                 ("album", "Circle Album Chart", f"List of Circle Album Chart number ones of {year}")):
            max_age = 1 if year >= this_year - 1 else 60
            tables, revid, fetched = wiki.tables(page, max_age)
            if not tables and year <= 2022:
                legacy = page.replace("Circle", "Gaon")
                tables, revid, fetched = wiki.tables(legacy, 60)
                page = legacy if tables else page
            if not tables:
                continue
            cite(page, revid, fetched)
            for row in number_one_rows(tables, label, year):
                row["artistId"] = link_artist(row["artist"], row["artistLinks"], by_name, by_wiki)
                row["source"] = len(sources) - 1
                charts[key].append(row)
    tables, revid, fetched = wiki.tables("List of best-selling albums in South Korea", 7)
    best = []
    if tables:
        cite("List of best-selling albums in South Korea", revid, fetched)
        for row in best_selling_rows(tables):
            row["artistId"] = link_artist(row["artist"], row["artistLinks"], by_name, by_wiki)
            row["source"] = len(sources) - 1
            best.append(row)

    survival = []
    for name, page, wiki_title, debut in SURVIVAL:
        tables, revid, fetched = wiki.tables(page, 30)
        if not tables:
            continue
        cite(page, revid, fetched)
        rows = contestant_rows(tables)
        for row in rows:
            # Contestants are matched by name first: their link often points at the group they later joined.
            row["id"] = by_name.get(fold(row["name"])) or ""
        survival.append({"name": name, "wiki": f"https://en.wikipedia.org/wiki/{wiki_title}", "debutGroup": debut,
                         "debutGroupId": by_name.get(fold(debut), "") if debut else "", "contestants": rows, "source": len(sources) - 1})

    result = {"generatedAt": now_iso(), "license": "Text and data from English Wikipedia, CC BY-SA 4.0", "sources": sources,
              "shows": shows, "awards": awards, "charts": charts, "bestSelling": best, "survival": survival,
              "pagesFetched": wiki.fetched}
    # Keep the previous section when a run produced nothing for it (Wikipedia unavailable).
    for key in ("shows", "awards", "bestSelling", "survival"):
        if not result[key] or (key == "shows" and not any(s["wins"] for s in result["shows"])):
            if previous.get(key):
                result[key] = previous[key]
    if not any(result["charts"].values()) and previous.get("charts"):
        result["charts"] = previous["charts"]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    return {"shows": sum(len(s["wins"]) for s in result["shows"]), "awards": sum(len(a["wins"]) for a in result["awards"]),
            "numberOnes": sum(len(v) for v in result["charts"].values()), "bestSelling": len(result["bestSelling"]),
            "survival": len(result["survival"]), "pages": wiki.fetched}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--years", default="")
    args = parser.parse_args()
    years = tuple(int(y) for y in args.years.split("-")) if args.years else None
    print("kpop records:", build(offline=args.offline, years=years))


if __name__ == "__main__":
    main()
