#!/usr/bin/env python3
"""Build the UFC hub's data (data/ufc/) from free sources.

Sources (each behind its own provider, so any one can be replaced):
  * UfcStatsDataset - github.com/Greco1899/scrape_ufc_stats (GPL-3.0): a daily scrape of ufcstats.com with every UFC
    event, fight result, round-by-round fight statistics and each fighter's tale of the tape. Downloaded at build time;
    only derived JSON is published, with credit.
  * WikipediaUfc    - en.wikipedia.org (CC BY-SA): official UFC rankings (the "media rankings" tables), champion
    lineages, the Hall of Fame, event attendance and bonus awards.
  * EspnMma         - ESPN's public site API: upcoming cards (segments, start times), ESPN athlete ids for portraits,
    and fighter bios (country, gym, fighting style).

Nothing is invented: a value the sources don't have is left out (null), and every output carries its sources and a
generated-at time. Custom numbers (Elo, style scores, the prediction model) are documented in data/ufc/model.json and
labelled as Seven Channels' own on the site.

Usage: python scripts/build_ufc.py [--offline] [--source-dir DIR]
  --offline     skip network providers (Wikipedia, ESPN) and keep their previous output from data/ufc when present
  --no-espn     skip ESPN only
  --source-dir  read the dataset CSVs from a directory instead of downloading them (tests, local runs)
Environment: UFC_ESPN_BIO_LIMIT (fighter bios fetched per run, default 80), UFC_WIKI_EVENT_LIMIT (event pages read
for bonuses per run, default 30).
"""

from __future__ import annotations

import csv
import io
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "ufc")
DATASET = "https://raw.githubusercontent.com/Greco1899/scrape_ufc_stats/main/"
DATASET_FILES = ("ufc_event_details", "ufc_fight_results", "ufc_fight_stats", "ufc_fighter_details", "ufc_fighter_tott")
USER_AGENT = "SevenChannels/1.0 (+https://siballin.github.io/Seven-Channels/; UFC hub data build)"
ESPN_SITE = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc"
ESPN_WEB = "https://site.web.api.espn.com/apis/common/v3/sports/mma"
WIKI_API = "https://en.wikipedia.org/w/api.php"

DIVISIONS = ["Women's Strawweight", "Women's Flyweight", "Women's Bantamweight", "Women's Featherweight",
             "Light Heavyweight", "Heavyweight", "Middleweight", "Welterweight", "Lightweight", "Featherweight",
             "Bantamweight", "Flyweight", "Catch Weight", "Open Weight"]
DIVISION_ORDER = ["Heavyweight", "Light Heavyweight", "Middleweight", "Welterweight", "Lightweight", "Featherweight",
                  "Bantamweight", "Flyweight", "Women's Featherweight", "Women's Bantamweight", "Women's Flyweight",
                  "Women's Strawweight"]
DIVISION_LIMIT = {"Heavyweight": 265, "Light Heavyweight": 205, "Middleweight": 185, "Welterweight": 170, "Lightweight": 155,
                  "Featherweight": 145, "Bantamweight": 135, "Flyweight": 125, "Women's Featherweight": 145,
                  "Women's Bantamweight": 135, "Women's Flyweight": 125, "Women's Strawweight": 115}

# Stat columns kept per fighter per fight/round (landed and attempted pairs unpacked).
STAT_KEYS = ["kd", "sigL", "sigA", "totL", "totA", "tdL", "tdA", "sub", "rev", "ctrl", "headL", "headA", "bodyL", "bodyA",
             "legL", "legA", "disL", "disA", "cliL", "cliA", "gndL", "gndA"]

# Elo (documented in model.json and on the site).
ELO_START = 1500.0
ELO_K_NEW = 40.0          # a fighter's first 5 UFC fights
ELO_K = 24.0
ELO_NEW_FIGHTS = 5
ELO_FINISH_MULTIPLIER = 1.1
ELO_LAYOFF_DAYS = 548     # about 18 months
ELO_LAYOFF_SHRINK = 0.10  # pull 10% back toward 1500 after a long layoff

STYLE_MIN_FIGHTS = 5


def log(message: str) -> None:
    print(f"[ufc] {message}", flush=True)


# ---------------------------------------------------------------- parsing helpers

FOLD_EXTRA = str.maketrans({"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D", "ß": "ss", "æ": "ae", "Æ": "AE", "ı": "i", "œ": "oe"})


def fold(name: str) -> str:
    """Accent-free, lower-case, punctuation-free name key; drops Jr./Sr./II/III suffixes."""
    text = str(name or "").translate(FOLD_EXTRA)
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-z0-9 ]+", " ", text.lower().replace("-", " ").replace("'", ""))
    text = re.sub(r"\b(jr|sr|ii|iii|iv)\b", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def url_id(url: str) -> str:
    match = re.search(r"/([0-9a-f]{16})/?$", str(url or "").strip())
    return match.group(1) if match else ""


def of_pair(text: str) -> tuple[int, int]:
    match = re.match(r"\s*(\d+)\s+of\s+(\d+)", str(text or ""))
    return (int(match.group(1)), int(match.group(2))) if match else (0, 0)


def count(text) -> int:
    """'1.0' / '1' / '' -> 1 / 1 / 0 (the dataset writes counts as floats)."""
    try:
        return int(float(str(text).strip()))
    except (TypeError, ValueError):
        return 0


def clock_seconds(text: str) -> int | None:
    match = re.match(r"\s*(\d+):(\d{2})\s*$", str(text or ""))
    return int(match.group(1)) * 60 + int(match.group(2)) if match else None


def parse_date(text: str) -> str:
    for fmt in ("%B %d, %Y", "%b %d, %Y"):
        try:
            return datetime.strptime(str(text).strip(), fmt).date().isoformat()
        except ValueError:
            continue
    return ""


def parse_height(text: str) -> float | None:
    match = re.match(r"\s*(\d+)'\s*(\d+)", str(text or ""))
    return int(match.group(1)) * 12 + int(match.group(2)) if match else None


def parse_inches(text: str) -> float | None:
    match = re.match(r"\s*(\d+(?:\.\d+)?)", str(text or "").replace('"', ""))
    return float(match.group(1)) if match and float(match.group(1)) > 0 else None


def parse_pounds(text: str) -> int | None:
    match = re.match(r"\s*(\d+)", str(text or ""))
    return int(match.group(1)) if match else None


def round_lengths(fmt: str) -> list[int] | None:
    """'3 Rnd (5-5-5)' -> [5, 5, 5] minutes; '1 Rnd + OT (12-3)' -> [12, 3]; 'No Time Limit' -> None."""
    match = re.search(r"\(([\d-]+)\)", str(fmt or ""))
    return [int(part) for part in match.group(1).split("-") if part] if match else None


def fight_seconds(fmt: str, end_round: int, end_time: str) -> int | None:
    """Fight length in seconds: all completed rounds plus the time into the last one."""
    clock = clock_seconds(end_time)
    if clock is None or not end_round:
        return None
    lengths = round_lengths(fmt)
    if lengths is None:
        return clock if end_round == 1 else None
    return sum(minutes * 60 for minutes in lengths[: max(0, end_round - 1)]) + clock


def scheduled_rounds(fmt: str) -> int | None:
    match = re.match(r"\s*(\d+)\s+Rnd", str(fmt or ""))
    return int(match.group(1)) if match else None


def division_of(weight_class: str) -> str:
    text = str(weight_class or "")
    for name in DIVISIONS:
        if name.lower() in text.lower():
            return name
    return "Catch Weight" if "catch" in text.lower() else "Open Weight" if "open" in text.lower() else ""


def title_of(weight_class: str) -> str:
    """'title' for an undisputed UFC title fight, 'interim' for an interim one, '' otherwise (tournament finals aren't titles)."""
    text = str(weight_class or "")
    if not re.search(r"^UFC .*(Title|Championship) Bout", text):
        return ""
    return "interim" if "Interim" in text else "title"


def method_of(method: str) -> tuple[str, str]:
    """(category, label): category is KO, SUB, DEC, DQ, NC or OTHER."""
    text = re.sub(r"\s+", " ", str(method or "")).strip()
    low = text.lower()
    if low.startswith("ko/tko") or "doctor" in low:
        return "KO", "KO/TKO" if "doctor" not in low else "TKO (doctor's stoppage)"
    if low.startswith("submission"):
        return "SUB", "Submission"
    if low.startswith("decision"):
        kind = text.split("-", 1)[1].strip() if "-" in text else ""
        return "DEC", f"Decision ({kind.lower()})" if kind else "Decision"
    if low == "dq":
        return "DQ", "Disqualification"
    if low in ("overturned", "could not continue"):
        return "NC", "No contest" if low == "overturned" else "Could not continue"
    return "OTHER", text or "Other"


# ---------------------------------------------------------------- dataset provider

class UfcStatsDataset:
    """Reads the six Greco1899/scrape_ufc_stats CSVs (from a directory or the GitHub raw URLs)."""

    def __init__(self, source_dir: str | None = None):
        self.source_dir = source_dir

    def _read(self, name: str) -> list[dict]:
        if self.source_dir:
            with open(os.path.join(self.source_dir, f"{name}.csv"), encoding="utf-8") as handle:
                text = handle.read()
        else:
            text = http_text(f"{DATASET}{name}.csv", timeout=120)
        return [{key.strip(): (value or "").strip() for key, value in row.items() if key} for row in csv.DictReader(io.StringIO(text))]

    def load(self) -> dict:
        return {name: self._read(name) for name in DATASET_FILES}


def http_text(url: str, timeout: int = 30, attempts: int = 3) -> str:
    last = None
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json, text/csv, */*"})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read().decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError) as error:
            last = error
            if isinstance(error, urllib.error.HTTPError) and error.code in (400, 403, 404):
                break
            if isinstance(error, urllib.error.HTTPError) and error.code == 429:
                retry = error.headers.get("Retry-After") if error.headers else None
                time.sleep(min(60, int(retry)) if retry and retry.isdigit() else 10 * (attempt + 1))
                continue
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Request failed: {url} ({last})")


def http_json(url: str, timeout: int = 30) -> dict:
    return json.loads(http_text(url, timeout=timeout))


# ---------------------------------------------------------------- normalization

def build_fighters(raw: dict) -> tuple[dict, dict]:
    """Fighters keyed by UFC Stats id, plus a folded-name index (name -> [ids])."""
    fighters: dict[str, dict] = {}
    for row in raw["ufc_fighter_details"]:
        fid = url_id(row.get("URL"))
        if not fid:
            continue
        name = " ".join(part for part in (row.get("FIRST"), row.get("LAST")) if part).strip()
        fighters[fid] = {"id": fid, "name": name, "nick": row.get("NICKNAME") or None}
    for row in raw["ufc_fighter_tott"]:
        fid = url_id(row.get("URL"))
        if not fid:
            continue
        entry = fighters.setdefault(fid, {"id": fid, "name": row.get("FIGHTER", ""), "nick": None})
        if row.get("FIGHTER"):
            entry["name"] = row["FIGHTER"]
        entry["height"] = parse_height(row.get("HEIGHT"))
        entry["weight"] = parse_pounds(row.get("WEIGHT"))
        entry["reach"] = parse_inches(row.get("REACH"))
        entry["stance"] = row.get("STANCE") or None
        entry["dob"] = parse_date(row.get("DOB")) or None
    names: dict[str, list[str]] = defaultdict(list)
    for fid, entry in fighters.items():
        names[fold(entry["name"])].append(fid)
    return fighters, names


def resolve_fighter(name: str, division: str, names: dict, fighters: dict, extra: dict) -> str:
    """UFC Stats id for a name on a bout. Shared names are told apart by weight class; names the tale-of-the-tape
    file doesn't list get a stable 'n-<name>' id (no bio)."""
    key = fold(name)
    ids = names.get(key) or []
    if not ids:
        compact = key.replace(" ", "")
        ids = [fid for other, group in names.items() if other.replace(" ", "") == compact for fid in group]
    if len(ids) == 1:
        return ids[0]
    if len(ids) > 1:
        limit = DIVISION_LIMIT.get(division)
        if limit:
            ranked = sorted(ids, key=lambda fid: abs((fighters[fid].get("weight") or limit) - limit))
            return ranked[0]
        return sorted(ids)[0]
    fid = "n-" + key.replace(" ", "-")
    if fid not in extra:
        extra[fid] = {"id": fid, "name": name.strip(), "nick": None}
    return fid


def build_fights(raw: dict, fighters: dict, names: dict) -> tuple[list, dict]:
    """Fights (oldest first) with both fighters' results and per-round statistics, plus events by id."""
    events: dict[str, dict] = {}
    event_by_name: dict[str, str] = {}
    for row in raw["ufc_event_details"]:
        eid = url_id(row.get("URL"))
        if not eid:
            continue
        events[eid] = {"id": eid, "name": row.get("EVENT", "").strip(), "date": parse_date(row.get("DATE")), "location": row.get("LOCATION") or None, "fights": []}
        event_by_name.setdefault(row.get("EVENT", "").strip(), eid)

    stats: dict[tuple, dict] = defaultdict(dict)
    for row in raw["ufc_fight_stats"]:
        key = (row.get("EVENT", "").strip(), row.get("BOUT", "").strip())
        round_match = re.match(r"Round (\d+)", row.get("ROUND", ""))
        if not round_match:
            continue
        values = [count(row.get("KD"))]
        values += [*of_pair(row.get("SIG.STR.")), *of_pair(row.get("TOTAL STR.")), *of_pair(row.get("TD"))]
        values += [count(row.get("SUB.ATT")), count(row.get("REV.")), clock_seconds(row.get("CTRL")) or 0]
        for column in ("HEAD", "BODY", "LEG", "DISTANCE", "CLINCH", "GROUND"):
            values += [*of_pair(row.get(column))]
        stats[key].setdefault(fold(row.get("FIGHTER")), {})[int(round_match.group(1))] = values

    extra: dict[str, dict] = {}
    fights = []
    order_in_event: Counter = Counter()
    for row in raw["ufc_fight_results"]:
        event_name = row.get("EVENT", "").strip()
        eid = event_by_name.get(event_name)
        bout = row.get("BOUT", "").strip()
        if not eid or " vs. " not in bout:
            continue
        name_a, name_b = (part.strip() for part in bout.split(" vs. ", 1))
        division = division_of(row.get("WEIGHTCLASS"))
        a = resolve_fighter(name_a, division, names, fighters, extra)
        b = resolve_fighter(name_b, division, names, fighters, extra)
        outcome = row.get("OUTCOME", "")
        result_a, _, result_b = outcome.partition("/")
        category, label = method_of(row.get("METHOD"))
        if result_a == "NC":
            category = "NC" if category != "NC" else category
        end_round = int(row["ROUND"]) if str(row.get("ROUND", "")).isdigit() else None
        fmt = row.get("TIME FORMAT", "")
        details = row.get("DETAILS", "")
        judges = []
        if category == "DEC":
            for judge, left, right in re.findall(r"([A-Z][^.0-9]*?)\s+(\d+)\s*-\s*(\d+)\.", details):
                judges.append({"judge": judge.strip(), "scores": [int(left), int(right)]})
        round_stats = stats.get((event_name, bout), {})
        fight = {
            "id": url_id(row.get("URL")) or f"{eid}-{order_in_event[eid]}",
            "event": eid, "date": events[eid]["date"], "order": order_in_event[eid],
            "a": a, "b": b, "ra": result_a, "rb": result_b,
            "division": division, "title": title_of(row.get("WEIGHTCLASS")), "bout": row.get("WEIGHTCLASS", ""),
            "method": category, "label": label, "detail": details if category in ("KO", "SUB", "DQ", "OTHER", "NC") else "",
            "judges": judges, "round": end_round, "time": row.get("TIME") or "", "format": fmt,
            "scheduled": scheduled_rounds(fmt), "seconds": fight_seconds(fmt, end_round or 0, row.get("TIME", "")),
            "referee": row.get("REFEREE") or None,
            "stats": {"a": round_stats.get(fold(name_a), {}), "b": round_stats.get(fold(name_b), {})},
        }
        order_in_event[eid] += 1
        fights.append(fight)
        events[eid]["fights"].append(fight["id"])
    fighters.update(extra)
    fights.sort(key=lambda fight: (fight["date"], fight["event"], -fight["order"]))
    return fights, events


def totals(rounds: dict) -> list[int] | None:
    if not rounds:
        return None
    out = [0] * len(STAT_KEYS)
    for values in rounds.values():
        for index, value in enumerate(values):
            out[index] += value
    return out


# ---------------------------------------------------------------- records, aggregates, Elo

def empty_agg() -> dict:
    return {"fights": 0, "statFights": 0, "seconds": 0, "statSeconds": 0, **{key: 0 for key in STAT_KEYS},
            **{f"o_{key}": 0 for key in STAT_KEYS}}


def add_agg(agg: dict, mine: list[int] | None, theirs: list[int] | None, seconds: int | None) -> None:
    agg["fights"] += 1
    agg["seconds"] += seconds or 0
    if mine is None or theirs is None or seconds is None:
        return
    agg["statFights"] += 1
    agg["statSeconds"] += seconds
    for index, key in enumerate(STAT_KEYS):
        agg[key] += mine[index]
        agg[f"o_{key}"] += theirs[index]


def rates(agg: dict) -> dict:
    """UFC Stats' career statistics from summed fight stats (per minute / per 15 minutes / percentages)."""
    minutes = agg["statSeconds"] / 60 if agg["statSeconds"] else 0
    def ratio(a: float, b: float) -> float | None:
        return round(a / b, 4) if b else None
    return {
        "slpm": ratio(agg["sigL"], minutes), "sapm": ratio(agg["o_sigL"], minutes),
        "strAcc": ratio(agg["sigL"], agg["sigA"]), "strDef": round(1 - agg["o_sigL"] / agg["o_sigA"], 4) if agg["o_sigA"] else None,
        "tdAvg": ratio(agg["tdL"] * 15, minutes), "tdAcc": ratio(agg["tdL"], agg["tdA"]),
        "tdDef": round(1 - agg["o_tdL"] / agg["o_tdA"], 4) if agg["o_tdA"] else None,
        "subAvg": ratio(agg["sub"] * 15, minutes), "kdAvg": ratio(agg["kd"] * 15, minutes),
        "ctrlShare": ratio(agg["ctrl"], agg["statSeconds"]),
        "diff": round((agg["sigL"] - agg["o_sigL"]) / minutes, 4) if minutes else None,
        "head": ratio(agg["headL"], agg["sigL"]), "body": ratio(agg["bodyL"], agg["sigL"]), "leg": ratio(agg["legL"], agg["sigL"]),
        "distance": ratio(agg["disL"], agg["sigL"]), "clinch": ratio(agg["cliL"], agg["sigL"]), "ground": ratio(agg["gndL"], agg["sigL"]),
    }


def elo_expected(a: float, b: float) -> float:
    return 1 / (1 + 10 ** ((b - a) / 400))


def days_between(first: str, second: str) -> int | None:
    try:
        return (date.fromisoformat(second) - date.fromisoformat(first)).days
    except (TypeError, ValueError):
        return None


def age_on(dob: str | None, day: str) -> float | None:
    if not dob or not day:
        return None
    days = days_between(dob, day)
    return round(days / 365.25, 2) if days is not None else None


def process(fights: list, fighters: dict, today: str) -> dict:
    """Walk the fights in order: records, streaks, career aggregates, Elo, pre-fight features for the model."""
    state = {fid: {"rec": [0, 0, 0, 0], "wins": Counter(), "losses": Counter(), "agg": empty_agg(), "elo": ELO_START,
                   "eloPeak": ELO_START, "eloHistory": [], "n": 0, "last": None, "first": None, "streak": 0, "bestStreak": 0,
                   "form": [], "opp": [], "titleWins": 0, "titleFights": 0, "divisions": Counter(), "fightIds": []}
             for fid in fighters}
    features = []
    for fight in fights:
        a, b = fight["a"], fight["b"]
        sa, sb = state[a], state[b]
        day = fight["date"]
        # Long layoffs pull the rating back toward the start value before the fight.
        for s in (sa, sb):
            gap = days_between(s["last"], day) if s["last"] else None
            if gap is not None and gap > ELO_LAYOFF_DAYS:
                s["elo"] = s["elo"] - (s["elo"] - ELO_START) * ELO_LAYOFF_SHRINK
        decided = fight["ra"] in ("W", "L", "D") and fight["method"] != "NC"
        pre = {fid: snapshot_features(state[fid], fighters[fid], day) for fid in (a, b)}
        fight["eloBefore"] = [round(sa["elo"], 1), round(sb["elo"], 1)]
        if decided:
            features.append({"fight": fight["id"], "date": day, "y": 1 if fight["ra"] == "W" else 0 if fight["ra"] == "L" else 0.5,
                             "a": pre[a], "b": pre[b], "method": fight["method"], "division": fight["division"],
                             "aWinsMethod": dict(sa["wins"]), "bWinsMethod": dict(sb["wins"]),
                             "aLossMethod": dict(sa["losses"]), "bLossMethod": dict(sb["losses"])})
            score_a = 1.0 if fight["ra"] == "W" else 0.0 if fight["ra"] == "L" else 0.5
            expected = elo_expected(sa["elo"], sb["elo"])
            multiplier = ELO_FINISH_MULTIPLIER if fight["method"] in ("KO", "SUB") and score_a != 0.5 else 1.0
            ka = (ELO_K_NEW if sa["n"] < ELO_NEW_FIGHTS else ELO_K) * multiplier
            kb = (ELO_K_NEW if sb["n"] < ELO_NEW_FIGHTS else ELO_K) * multiplier
            sa["elo"] += ka * (score_a - expected)
            sb["elo"] += kb * ((1 - score_a) - (1 - expected))
        fight["eloAfter"] = [round(sa["elo"], 1), round(sb["elo"], 1)]
        ta, tb = totals(fight["stats"]["a"]), totals(fight["stats"]["b"])
        for fid, s, mine, theirs, result, opp, side in ((a, sa, ta, tb, fight["ra"], b, 0), (b, sb, tb, ta, fight["rb"], a, 1)):
            index = {"W": 0, "L": 1, "D": 2}.get(result, 3)
            s["rec"][index] += 1
            if result == "W":
                s["wins"][fight["method"]] += 1
                s["streak"] = s["streak"] + 1 if s["streak"] >= 0 else 1
            elif result == "L":
                s["losses"][fight["method"]] += 1
                s["streak"] = s["streak"] - 1 if s["streak"] <= 0 else -1
            s["bestStreak"] = max(s["bestStreak"], s["streak"])
            if result in ("W", "L", "D"):
                s["form"].append(result)
            add_agg(s["agg"], mine, theirs, fight["seconds"])
            s["n"] += 1
            s["first"] = s["first"] or day
            s["last"] = day
            s["eloPeak"] = max(s["eloPeak"], s["elo"])
            s["eloHistory"].append([day, round(s["elo"], 1)])
            s["opp"].append(fight["eloBefore"][1 - side])
            s["divisions"][fight["division"]] += 1
            s["fightIds"].append(fight["id"])
            s.setdefault("recent", []).append((mine, theirs, fight["seconds"]))
            if fight["title"]:
                s["titleFights"] += 1
                if result == "W":
                    s["titleWins"] += 1
            s["lastDivision"] = fight["division"] if fight["division"] not in ("Catch Weight", "Open Weight", "") else s.get("lastDivision")
    return {"state": state, "features": features}


def analytics(fights: list, fighters: dict) -> dict:
    """Outcome rates by reach gap, age gap and layoff (decided fights where both values are known)."""
    def bucket_rows(pairs, edges, label):
        rows = []
        for low, high in zip(edges[:-1], edges[1:]):
            group = [won for value, won in pairs if low <= value < high]
            if group:
                rows.append({"bucket": label(low, high), "from": low, "to": high, "n": len(group), "winRate": round(sum(group) / len(group), 4)})
        return rows
    reach, age, layoff = [], [], []
    last_fight: dict[str, str] = {}
    for fight in fights:
        a, b = fighters.get(fight["a"], {}), fighters.get(fight["b"], {})
        decided = fight["ra"] in ("W", "L") and fight["method"] != "NC"
        if decided:
            a_won = 1 if fight["ra"] == "W" else 0
            if a.get("reach") and b.get("reach") and a["reach"] != b["reach"]:
                longer_won = a_won if a["reach"] > b["reach"] else 1 - a_won
                reach.append((abs(a["reach"] - b["reach"]), longer_won))
            age_a, age_b = age_on(a.get("dob"), fight["date"]), age_on(b.get("dob"), fight["date"])
            if age_a is not None and age_b is not None and age_a != age_b:
                younger_won = a_won if age_a < age_b else 1 - a_won
                age.append((abs(age_a - age_b), younger_won))
            for fid, won in ((fight["a"], a_won), (fight["b"], 1 - a_won)):
                if fid in last_fight:
                    gap = days_between(last_fight[fid], fight["date"])
                    if gap is not None:
                        layoff.append((gap, won))
        last_fight[fight["a"]] = last_fight[fight["b"]] = fight["date"]
    return {
        "reach": bucket_rows(reach, [0, 2, 4, 6, 8, 100], lambda lo, hi: f"{lo}-{hi}\u2033 longer" if hi < 100 else f"{lo}\u2033+ longer"),
        "age": bucket_rows(age, [0, 2, 4, 6, 8, 100], lambda lo, hi: f"{lo}-{hi} yrs younger" if hi < 100 else f"{lo}+ yrs younger"),
        "layoff": bucket_rows(layoff, [0, 90, 180, 365, 730, 100000], lambda lo, hi: f"{lo}-{hi} days off" if hi < 100000 else f"{lo}+ days off"),
        "note": "Share of decided UFC fights won by the fighter with the longer reach / the younger fighter, and win rate by days since the previous UFC fight.",
    }


def snapshot_features(s: dict, fighter: dict, day: str) -> dict:
    """What was known about a fighter before a fight (no later information)."""
    r = rates(s["agg"])
    recent = s["form"][-3:]
    return {"elo": s["elo"], "n": s["n"], "age": age_on(fighter.get("dob"), day), "reach": fighter.get("reach"),
            "height": fighter.get("height"), "form": recent.count("W") - recent.count("L"),
            "slpm": r["slpm"], "sapm": r["sapm"], "tdAvg": r["tdAvg"], "tdDef": r["tdDef"], "strAcc": r["strAcc"],
            "statFights": s["agg"]["statFights"], "layoff": days_between(s["last"], day) if s["last"] else None}


# ---------------------------------------------------------------- prediction model (walk-forward)

MODEL_FEATURES = ["elo", "reach", "age", "form", "slpm", "sapm", "tdAvg", "tdDef", "n"]


def feature_vector(a: dict, b: dict) -> list[float]:
    """Antisymmetric differences (A minus B); missing values count as no difference."""
    def diff(key: str, scale: float, minimum_fights: int = 0) -> float:
        va, vb = a.get(key), b.get(key)
        if va is None or vb is None:
            return 0.0
        if minimum_fights and (a.get("statFights", 0) < minimum_fights or b.get("statFights", 0) < minimum_fights):
            return 0.0
        return (va - vb) / scale
    return [diff("elo", 100), diff("reach", 3), -diff("age", 3), diff("form", 1), diff("slpm", 1, 2), -diff("sapm", 1, 2),
            diff("tdAvg", 1, 2), diff("tdDef", 0.2, 2), math.copysign(math.log1p(abs(a["n"] - b["n"])), a["n"] - b["n"]) if a["n"] != b["n"] else 0.0]


def sigmoid(value: float) -> float:
    if value < -35:
        return 1e-15
    if value > 35:
        return 1 - 1e-15
    return 1 / (1 + math.exp(-value))


def fit_logistic(rows: list[list[float]], labels: list[float], l2: float = 1.0, iterations: int = 12) -> list[float]:
    """No-intercept L2 logistic regression by Newton's method (an antisymmetric model: p(A beats B) = 1 - p(B beats A))."""
    size = len(rows[0])
    weights = [0.0] * size
    for _ in range(iterations):
        gradient = [l2 * w for w in weights]
        hessian = [[l2 if i == j else 0.0 for j in range(size)] for i in range(size)]
        for x, y in zip(rows, labels):
            p = sigmoid(sum(w * v for w, v in zip(weights, x)))
            g = p - y
            h = p * (1 - p)
            for i in range(size):
                if x[i] == 0.0:
                    continue
                gradient[i] += g * x[i]
                hx = h * x[i]
                row_i = hessian[i]
                for j in range(size):
                    if x[j] != 0.0:
                        row_i[j] += hx * x[j]
        step = solve(hessian, gradient)
        weights = [w - s for w, s in zip(weights, step)]
        if max(abs(s) for s in step) < 1e-6:
            break
    return weights


def solve(matrix: list[list[float]], vector: list[float]) -> list[float]:
    size = len(vector)
    m = [row[:] + [vector[i]] for i, row in enumerate(matrix)]
    for col in range(size):
        pivot = max(range(col, size), key=lambda r: abs(m[r][col]))
        m[col], m[pivot] = m[pivot], m[col]
        if abs(m[col][col]) < 1e-12:
            continue
        for r in range(size):
            if r != col:
                factor = m[r][col] / m[col][col]
                for c in range(col, size + 1):
                    m[r][c] -= factor * m[col][c]
    return [m[i][size] / m[i][i] if abs(m[i][i]) > 1e-12 else 0.0 for i in range(size)]


def metrics(pairs: list[tuple[float, float]]) -> dict:
    """Accuracy, Brier score, log loss and 10-bin calibration for (probability, outcome) pairs."""
    if not pairs:
        return {"n": 0}
    n = len(pairs)
    brier = sum((p - y) ** 2 for p, y in pairs) / n
    loss = -sum(y * math.log(max(p, 1e-12)) + (1 - y) * math.log(max(1 - p, 1e-12)) for p, y in pairs) / n
    accuracy = sum(1 for p, y in pairs if (p > 0.5 and y == 1) or (p < 0.5 and y == 0) or p == 0.5 and y == 0.5) / n
    bins = []
    for index in range(10):
        low, high = index / 10, (index + 1) / 10
        group = [(p, y) for p, y in pairs if low <= p < high or (index == 9 and p == 1)]
        if group:
            bins.append({"from": low, "to": high, "n": len(group), "predicted": round(sum(p for p, _ in group) / len(group), 4),
                         "actual": round(sum(y for _, y in group) / len(group), 4)})
    return {"n": n, "accuracy": round(accuracy, 4), "brier": round(brier, 4), "logLoss": round(loss, 4), "calibration": bins}


METHODS = ("KO", "SUB", "DEC")


def method_distribution(winner_wins: dict, loser_losses: dict, base: dict, smoothing: float = 6.0) -> dict:
    """P(method | this fighter wins): the winner's win methods and the loser's loss methods, shrunk toward the base rates."""
    counts = {m: winner_wins.get(m, 0) + loser_losses.get(m, 0) for m in METHODS}
    total = sum(counts.values())
    raw = {m: (counts[m] + smoothing * base[m]) / (total + smoothing) for m in METHODS}
    norm = sum(raw.values()) or 1
    return {m: raw[m] / norm for m in METHODS}


def train_model(features: list, first_test_year: int = 2010) -> dict:
    """Walk-forward backtest: for each year, fit on every earlier fight and predict that year's fights."""
    rows = [f for f in features if f["y"] in (0, 1)]
    years = sorted({int(f["date"][:4]) for f in rows if f["date"]})
    model_pairs, elo_pairs, method_hits = [], [], {"model": [], "base": []}
    yearly = []
    weights = None
    for year in [y for y in years if y >= first_test_year]:
        train = [f for f in rows if int(f["date"][:4]) < year]
        test = [f for f in rows if int(f["date"][:4]) == year]
        if len(train) < 500 or not test:
            continue
        x, y = [], []
        for f in train:
            vector = feature_vector(f["a"], f["b"])
            x.append(vector)
            y.append(f["y"])
            x.append([-v for v in vector])
            y.append(1 - f["y"])
        weights = fit_logistic(x, y)
        base = Counter(f["method"] for f in train if f["method"] in METHODS)
        base_total = sum(base.values()) or 1
        base_rates = {m: base[m] / base_total for m in METHODS}
        year_pairs = []
        for f in test:
            p = sigmoid(sum(w * v for w, v in zip(weights, feature_vector(f["a"], f["b"]))))
            pe = elo_expected(f["a"]["elo"], f["b"]["elo"])
            model_pairs.append((p, f["y"]))
            elo_pairs.append((pe, f["y"]))
            year_pairs.append((p, f["y"]))
            if f["method"] in METHODS:
                winner_is_a = f["y"] == 1
                dist = method_distribution(f["aWinsMethod"] if winner_is_a else f["bWinsMethod"],
                                           f["bLossMethod"] if winner_is_a else f["aLossMethod"], base_rates)
                method_hits["model"].append(-math.log(max(dist[f["method"]], 1e-12)))
                method_hits["base"].append(-math.log(max(base_rates[f["method"]], 1e-12)))
        yearly.append({"year": year, **{k: v for k, v in metrics(year_pairs).items() if k != "calibration"}})
    final_x, final_y = [], []
    for f in rows:
        vector = feature_vector(f["a"], f["b"])
        final_x += [vector, [-v for v in vector]]
        final_y += [f["y"], 1 - f["y"]]
    final = fit_logistic(final_x, final_y) if final_x else None
    model_metrics = metrics(model_pairs)
    elo_metrics = metrics(elo_pairs)
    method_model = sum(method_hits["model"]) / len(method_hits["model"]) if method_hits["model"] else None
    method_base = sum(method_hits["base"]) / len(method_hits["base"]) if method_hits["base"] else None
    base_all = Counter(f["method"] for f in rows if f["method"] in METHODS)
    total_all = sum(base_all.values()) or 1
    return {
        "features": MODEL_FEATURES, "weights": [round(w, 5) for w in final] if final else None,
        "scales": {"elo": 100, "reach": 3, "age": 3, "form": 1, "slpm": 1, "sapm": 1, "tdAvg": 1, "tdDef": 0.2},
        "backtest": {"method": "walk-forward by year: each year's fights are predicted by a model fitted only on earlier fights",
                     "from": first_test_year, "model": model_metrics, "elo": elo_metrics, "coinFlipBrier": 0.25, "yearly": yearly},
        "validated": bool(model_metrics.get("n")) and model_metrics["brier"] < elo_metrics["brier"],
        "methods": {"baseRates": {m: round(base_all[m] / total_all, 4) for m in METHODS}, "smoothing": 6.0,
                    "logLossModel": round(method_model, 4) if method_model else None, "logLossBase": round(method_base, 4) if method_base else None,
                    "validated": bool(method_model and method_base and method_model < method_base)},
    }


# ---------------------------------------------------------------- style scores

STYLE_INPUTS = {
    "volume": ("Volume striker", "Significant strikes landed per minute (SLpM)."),
    "counter": ("Counterstriker", "Low output relative to the division, high striking defense and a positive strike differential."),
    "power": ("Power puncher", "Knockdowns per 15 minutes and share of wins by KO/TKO."),
    "pressure": ("Pressure fighter", "Total strike output plus the share of significant strikes landed in the clinch."),
    "offWrestler": ("Offensive wrestler", "Takedowns landed per 15 minutes and takedown accuracy."),
    "defWrestler": ("Defensive wrestler", "Takedown defense."),
    "submission": ("Submission specialist", "Submission attempts per 15 minutes and share of wins by submission."),
    "control": ("Control grappler", "Share of fight time spent in control."),
}


def percentile_ranks(values: dict) -> dict:
    """Value -> percentile (0-100) within the group; ties share the average rank."""
    items = sorted((v, k) for k, v in values.items() if v is not None)
    n = len(items)
    out = {}
    index = 0
    while index < n:
        end = index
        while end + 1 < n and items[end + 1][0] == items[index][0]:
            end += 1
        rank = (index + end) / 2
        for position in range(index, end + 1):
            out[items[position][1]] = round(100 * rank / (n - 1), 1) if n > 1 else 50.0
        index = end + 1
    return out


def style_scores(entries: dict) -> dict:
    """Seven Channels style scores: percentiles within each division for fighters with 5+ UFC fights with statistics."""
    by_division = defaultdict(list)
    for fid, entry in entries.items():
        if entry["agg"]["statFights"] >= STYLE_MIN_FIGHTS and entry.get("division"):
            by_division[entry["division"]].append(fid)
    scores: dict[str, dict] = {}
    for division, ids in by_division.items():
        if len(ids) < 10:
            continue
        raw = {}
        for fid in ids:
            e = entries[fid]
            r = e["rates"]
            wins = sum(e["wins"].values()) or 1
            minutes = e["agg"]["statSeconds"] / 60 or 1
            raw[fid] = {
                "slpm": r["slpm"], "strDef": r["strDef"], "diff": r["diff"], "kdAvg": r["kdAvg"], "koShare": e["wins"].get("KO", 0) / wins,
                "output": e["agg"]["totA"] / minutes, "clinch": r["clinch"], "tdAvg": r["tdAvg"], "tdAcc": r["tdAcc"], "tdDef": r["tdDef"],
                "subAvg": r["subAvg"], "subShare": e["wins"].get("SUB", 0) / wins, "ctrl": r["ctrlShare"],
            }
        pct = {key: percentile_ranks({fid: raw[fid][key] for fid in ids}) for key in raw[ids[0]]}
        for fid in ids:
            p = {key: pct[key].get(fid) for key in pct}
            def avg(*keys):
                values = [p[k] for k in keys if p.get(k) is not None]
                return round(sum(values) / len(values), 1) if values else None
            out = {
                "volume": p["slpm"],
                "counter": avg("strDef", "diff") if p["slpm"] is not None and p["slpm"] < 50 and (raw[fid]["diff"] or 0) > 0 else None,
                "power": avg("kdAvg", "koShare"), "pressure": avg("output", "clinch"), "offWrestler": avg("tdAvg", "tdAcc"),
                "defWrestler": p["tdDef"], "submission": avg("subAvg", "subShare"), "control": p["ctrl"],
            }
            core = [v for k, v in out.items() if k in ("volume", "defWrestler", "offWrestler", "submission") and v is not None]
            labels = [STYLE_INPUTS[k][0] for k, v in out.items() if v is not None and v >= 80]
            if len(core) == 4 and min(core) >= 45 and not labels:
                labels = ["Well-rounded"]
            scores[fid] = {"scores": out, "labels": labels}
    return scores


# ---------------------------------------------------------------- history

def history(fights: list, fighters: dict, state: dict, events: dict) -> dict:
    finishes = [f for f in fights if f["method"] in ("KO", "SUB") and f["seconds"] and f["ra"] in ("W", "L")]
    def finish_row(f):
        winner = f["a"] if f["ra"] == "W" else f["b"]
        loser = f["b"] if f["ra"] == "W" else f["a"]
        return {"fight": f["id"], "event": f["event"], "date": f["date"], "winner": winner, "loser": loser, "seconds": f["seconds"],
                "round": f["round"], "time": f["time"], "detail": f["detail"]}
    fastest_ko = [finish_row(f) for f in sorted((f for f in finishes if f["method"] == "KO"), key=lambda f: (f["seconds"], f["date"]))[:25]]
    fastest_sub = [finish_row(f) for f in sorted((f for f in finishes if f["method"] == "SUB"), key=lambda f: (f["seconds"], f["date"]))[:25]]

    def top(key, limit=25, minimum=1):
        rows = [(value, fid) for fid in fighters if (value := key(state[fid])) is not None and value >= minimum]
        rows.sort(key=lambda item: (-item[0], fighters[item[1]]["name"]))
        return [{"fighter": fid, "value": value} for value, fid in rows[:limit]]

    pairs = defaultdict(list)
    for f in fights:
        pairs[tuple(sorted((f["a"], f["b"])))].append(f["id"])
    rivalries = [{"fighters": list(pair), "fights": ids} for pair, ids in pairs.items() if len(ids) >= 2]
    rivalries.sort(key=lambda r: (-len(r["fights"]), r["fighters"]))

    years = defaultdict(lambda: {"events": set(), "fights": 0, "KO": 0, "SUB": 0, "DEC": 0, "titleFights": 0, "other": 0})
    for f in fights:
        if not f["date"]:
            continue
        y = years[f["date"][:4]]
        y["events"].add(f["event"])
        y["fights"] += 1
        y[f["method"] if f["method"] in ("KO", "SUB", "DEC") else "other"] += 1
        if f["title"]:
            y["titleFights"] += 1
    year_rows = [{"year": int(year), "events": len(v["events"]), "fights": v["fights"], "KO": v["KO"], "SUB": v["SUB"], "DEC": v["DEC"],
                  "other": v["other"], "titleFights": v["titleFights"], "finishRate": round((v["KO"] + v["SUB"]) / v["fights"], 4) if v["fights"] else None}
                 for year, v in sorted(years.items())]
    return {
        "fastestKO": fastest_ko, "fastestSub": fastest_sub,
        "mostWins": top(lambda s: s["rec"][0], minimum=5), "mostFights": top(lambda s: s["n"], minimum=5),
        "mostFinishes": top(lambda s: s["wins"].get("KO", 0) + s["wins"].get("SUB", 0), minimum=3),
        "mostKO": top(lambda s: s["wins"].get("KO", 0), minimum=3), "mostSub": top(lambda s: s["wins"].get("SUB", 0), minimum=3),
        "longestStreak": top(lambda s: s["bestStreak"], minimum=4), "mostTitleWins": top(lambda s: s["titleWins"], minimum=2),
        "rivalries": rivalries[:40], "years": year_rows,
    }


# ---------------------------------------------------------------- outputs

def compact_stats(values: list[int] | None) -> list[int] | None:
    return list(values) if values else None


def write_json(path: str, data, pretty: bool = False) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, separators=None if pretty else (",", ":"), indent=1 if pretty else None)


def load_json(path: str, default=None):
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return default


def r1(value, digits=1):
    return round(value, digits) if isinstance(value, (int, float)) else value


# ---------------------------------------------------------------- Wikipedia provider

class WikiTables(HTMLParser):
    """Tables from MediaWiki HTML with each cell's text and /wiki/ links, under the nearest h2/h3 heading."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.stack, self.cell = [], [], None
        self.h2 = self.h3 = ""
        self.heading_tag, self.heading_text = None, ""
        self.skip_tag, self.skip_depth = None, 0  # inside a hidden element (style, script, footnote marks, display:none)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.skip_tag:
            if tag == self.skip_tag:
                self.skip_depth += 1
            return
        if tag in ("style", "script", "sup") or "display:none" in (attrs.get("style") or "").replace(" ", ""):
            if tag not in ("br", "img", "meta", "link", "hr", "input"):
                self.skip_tag, self.skip_depth = tag, 1
            return
        if tag in ("h2", "h3"):
            self.heading_tag, self.heading_text = tag, ""
        elif tag == "table":
            self.stack.append({"h2": self.h2, "h3": self.h3, "class": attrs.get("class") or "", "rows": []})
        elif tag == "tr" and self.stack:
            self.stack[-1]["rows"].append([])
        elif tag in ("td", "th") and self.stack and self.stack[-1]["rows"]:
            span = re.match(r"\d+", attrs.get("rowspan") or "1")
            self.cell = {"text": "", "links": [], "rowspan": int(span.group(0)) if span else 1}
        elif tag == "a" and self.cell is not None and (attrs.get("href") or "").startswith("/wiki/"):
            self.cell["links"].append(urllib.parse.unquote(attrs["href"][6:]).split("#")[0])
        elif tag == "br" and self.cell is not None:
            self.cell["text"] += " "

    def handle_endtag(self, tag):
        if self.skip_tag:
            if tag == self.skip_tag:
                self.skip_depth -= 1
                if self.skip_depth == 0:
                    self.skip_tag = None
            return
        if tag in ("h2", "h3") and self.heading_tag == tag:
            text = re.sub(r"\s+", " ", self.heading_text).strip()
            if tag == "h2":
                self.h2, self.h3 = text, ""
            else:
                self.h3 = text
            self.heading_tag = None
        elif tag in ("td", "th") and self.cell is not None and self.stack and self.stack[-1]["rows"]:
            self.cell["text"] = re.sub(r"\s+", " ", self.cell["text"]).strip()
            self.stack[-1]["rows"][-1].append(self.cell)
            self.cell = None
        elif tag == "table" and self.stack:
            self.tables.append(self.stack.pop())

    def handle_data(self, data):
        if self.skip_tag:
            return
        if self.heading_tag:
            self.heading_text += data
        if self.cell is not None:
            self.cell["text"] += data


class WikipediaUfc:
    def __init__(self, pause: float = 2.0):
        self.pause = pause

    def page_html(self, title: str) -> str:
        url = f"{WIKI_API}?action=parse&format=json&formatversion=2&redirects=1&prop=text&page={urllib.parse.quote(title)}"
        data = http_json(url, timeout=60)
        time.sleep(self.pause)
        if "parse" not in data:
            raise RuntimeError(f"Wikipedia page unavailable: {title}")
        return data["parse"]["text"]

    def page_wikitext(self, title: str) -> str:
        url = f"{WIKI_API}?action=parse&format=json&formatversion=2&redirects=1&prop=wikitext&page={urllib.parse.quote(title)}"
        data = http_json(url, timeout=60)
        time.sleep(self.pause)
        return data.get("parse", {}).get("wikitext", "")

    def tables(self, title: str) -> list:
        parser = WikiTables()
        parser.feed(self.page_html(title))
        return parser.tables


def wiki_name(cell: dict) -> str:
    return re.sub(r"\s*\(.*?\)\s*", " ", re.sub(r"\[.*?\]", "", cell["text"])).strip()


def parse_rankings(tables: list) -> dict:
    """Official UFC rankings (Wikipedia's 'media rankings' tables) by division, plus men's and women's pound-for-pound."""
    out = {}
    for table in tables:
        if "media rankings" not in table["h2"].lower() or "wikitable" not in table["class"]:
            continue
        women = table["h2"].lower().startswith("women")
        name = table["h3"]
        if "pound-for-pound" in name.lower():
            key = "Women's Pound-for-Pound" if women else "Men's Pound-for-Pound"
        else:
            key = f"Women's {name.replace(chr(8217), chr(39)).replace(chr(39) + 's ', '').replace('Women' + chr(39) + 's ', '')}" if women and not name.startswith("Women") else name.replace(chr(8217), chr(39))
        rows = []
        for row in table["rows"]:
            if len(row) < 4:
                continue
            rank = row[0]["text"].strip()
            if not (rank.isdigit() or rank in ("C", "IC")):
                continue
            fighter = row[2]
            rows.append({"rank": 0 if rank == "C" else -1 if rank == "IC" else int(rank), "name": wiki_name(fighter),
                         "wiki": fighter["links"][0] if fighter["links"] else None,
                         "country": (row[1]["links"][0].replace("_", " ") if row[1]["links"] else None),
                         "record": row[3]["text"].replace("–", "-") or None})
        if rows:
            out[key] = rows
    return out


def parse_champions(tables: list) -> dict:
    """Current champions and each division's lineage (reigns with dates, days and defenses) from List of UFC champions."""
    current = []
    for table in tables:
        if table["h3"] in ("Men", "Women") and "current" in table["h2"].lower():
            for row in table["rows"][1:]:
                if len(row) >= 4:
                    division = row[0]["text"].strip()
                    division = f"Women's {division}" if table["h3"] == "Women" and not division.startswith("Women") else division
                    current.append({"division": division, "name": wiki_name(row[1]), "since": row[2]["text"], "defenses": int(row[3]["text"]) if row[3]["text"].isdigit() else None})
    lineages = {}
    for table in tables:
        title = table["h3"]
        if not title.endswith("Championship") or "history" not in table["h2"].lower():
            continue
        division = title.replace(" Championship", "")
        reigns, notes = [], []
        for row in table["rows"][1:]:
            if len(row) == 1:
                text = row[0]["text"]
                if reigns and text:
                    reigns[-1].setdefault("notes", []).append(text[:300])
                continue
            if len(row) < 5:
                continue
            number = row[0]["text"].strip()
            match = re.match(r"(.+?)\s+(?:def\.|defeated)\s+(.+)", row[1]["text"])
            champion = (match.group(1) if match else row[1]["text"]).strip()
            opponent = match.group(2).strip() if match else None
            interim = "interim" in row[1]["text"].lower() or number.lower().startswith("int")
            days = re.search(r"([\d,]+)\s*days?", row[4]["text"])
            defense_text = row[5]["text"] if len(row) > 5 else ""
            defenses = len(re.findall(r"(?:^|\s)\d+\.\s*def\.", defense_text))
            champion = re.sub(r"\s+(promoted|was promoted|elevated|awarded).*$", "", re.sub(r"\s*\(.*?\)", "", champion), flags=re.I).strip()
            reigns.append({"number": number, "champion": champion, "opponent": opponent,
                           "event": re.sub(r"\s{2,}", " ", row[2]["text"]).strip(), "date": row[3]["text"].strip(),
                           "days": int(days.group(1).replace(",", "")) if days else None, "defenses": defenses, "interim": interim,
                           "defenseList": [d.strip() for d in re.split(r"(?=\b\d+\.\s*def\.)", defense_text) if d.strip()][:20]})
        if reigns:
            lineages[division] = reigns
    return {"current": current, "lineages": lineages}


def parse_hall_of_fame(tables: list) -> list:
    """Hall of Fame inductees by wing (pioneer, modern, contributors, fight, community award), by column header."""
    out = []
    for table in tables:
        wing = table["h3"] or table["h2"]
        if "wikitable" not in table["class"] or not table["rows"] or not re.search(r"wing|award", wing, re.I):
            continue
        header = [cell["text"].lower() for cell in table["rows"][0]]
        def col(*names):
            return next((header.index(n) for n in names if n in header), None)
        name_col, date_col, event_col, iso_col = col("name", "fight"), col("date of induction"), col("event of induction"), col("iso")
        note_col = len(header) - 1
        for row in table["rows"][1:]:
            if name_col is None or len(row) <= max(name_col, note_col):
                continue
            inducted = row[date_col]["text"] if date_col is not None else ""
            year = re.search(r"(19|20)\d{2}", inducted)
            out.append({"wing": wing, "name": wiki_name(row[name_col]), "fight": "fight" in header[name_col],
                        "date": inducted or None, "year": int(year.group(0)) if year else None,
                        "event": row[event_col]["text"] if event_col is not None else None,
                        "country": row[iso_col]["links"][0].replace("_", " ") if iso_col is not None and row[iso_col]["links"] else None,
                        "note": row[note_col]["text"][:240] or None})
    return out


def parse_event_list(tables: list) -> dict:
    """Past events (number, Wikipedia title, date, venue, location, attendance) and scheduled ones."""
    past, scheduled = [], []
    for table in tables:
        if "wikitable" not in table["class"]:
            continue
        header = [cell["text"].lower() for cell in table["rows"][0]] if table["rows"] else []
        if "event" not in header or "date" not in header:
            continue
        index = {name: header.index(name) for name in header}
        for row in table["rows"][1:]:
            if len(row) < len(header) - 1:
                continue
            def cell(name):
                position = index.get(name)
                return row[position] if position is not None and position < len(row) else {"text": "", "links": []}
            event = cell("event")
            when = None
            for fmt in ("%b %d, %Y", "%B %d, %Y"):
                try:
                    when = datetime.strptime(cell("date")["text"].strip(), fmt).date().isoformat()
                    break
                except ValueError:
                    continue
            attendance = re.sub(r"[^\d]", "", cell("attendance")["text"]) if "attendance" in index else ""
            entry = {"name": event["text"], "wiki": event["links"][0] if event["links"] else None, "date": when,
                     "venue": cell("venue")["text"] or None, "location": cell("location")["text"] or None,
                     "attendance": int(attendance) if attendance else None}
            (past if "attendance" in index else scheduled).append(entry)
    return {"past": past, "scheduled": scheduled}


def parse_bonuses(wikitext: str) -> dict:
    """Bonus awards from an event page's wikitext: Fight of the Night pairs and performance bonuses (Performance,
    Knockout or Submission of the Night). 'No bonus awarded' lines are skipped."""
    section = re.search(r"==\s*Bonus awards\s*==(.*?)(?:\n==[^=]|\Z)", wikitext, re.S | re.I)
    if not section:
        return {}
    out = {"fotn": [], "potn": []}
    for line in section.group(1).splitlines():
        plain = re.sub(r"<ref[^>]*/>|<ref.*?</ref>", "", line).replace("'" * 3, "").replace("'" * 2, "")
        low = plain.lower()
        kind = "fotn" if "fight of the night" in low else "potn" if re.search(r"(performance|knockout|submission) of the night", low) else None
        if not kind or "no bonus" in low:
            continue
        body = re.sub(r"^.*?of the night\W*?:", "", plain, count=1, flags=re.I)
        names = [re.sub(r"\s*\(.*?\)$", "", link.split("|")[-1]).strip() for link in re.findall(r"\[\[([^\]]+)\]\]", body)]
        if not names:
            names = [part.strip(" .*'") for part in re.split(r",|\band\b|\s+vs\.?\s+", body)]
        names = [name for name in names if name and len(name) < 60 and not re.search(r"\$|bonus|award", name, re.I)]
        if kind == "fotn" and len(names) >= 2:
            out["fotn"].append(names[:2])
        elif kind == "potn":
            out["potn"].extend(names)
    return out if out["fotn"] or out["potn"] else {}


# ---------------------------------------------------------------- ESPN provider

class EspnMma:
    def scoreboard(self, dates: str | None = None) -> dict:
        return http_json(f"{ESPN_SITE}/scoreboard" + (f"?dates={dates}" if dates else ""), timeout=40)

    def fightcenter(self, event_id: str) -> dict:
        return http_json(f"{ESPN_WEB}/ufc/fightcenter/{event_id}", timeout=40)

    def athlete(self, athlete_id: str) -> dict:
        return http_json(f"{ESPN_WEB}/athletes/{athlete_id}", timeout=30)


def espn_competitions(board: dict) -> list:
    """(event id, date, [(espn id, name), (espn id, name)], competition id) for every bout on a scoreboard."""
    out = []
    for event in board.get("events", []):
        for competition in event.get("competitions", []):
            people = [(str(c.get("id") or c.get("athlete", {}).get("id") or ""), c.get("athlete", {}).get("displayName", "")) for c in competition.get("competitors", [])]
            if len(people) == 2:
                out.append({"event": str(event.get("id")), "date": (competition.get("date") or event.get("date") or "")[:10], "people": people,
                            "competition": str(competition.get("id"))})
    return out


def map_espn_ids(competitions: list, fights: list, fighters: dict, previous: dict) -> dict:
    """UFC Stats id -> ESPN athlete id, from bouts matched by both names and a date within two days."""
    mapping = dict(previous or {})
    by_pair = defaultdict(list)
    for fight in fights:
        names = tuple(sorted((fold(fighters[fight["a"]]["name"]), fold(fighters[fight["b"]]["name"]))))
        by_pair[names].append(fight)
    for comp in competitions:
        names = tuple(sorted(fold(person[1]) for person in comp["people"]))
        for fight in by_pair.get(names, []):
            gap = days_between(fight["date"], comp["date"])
            if gap is None or abs(gap) > 2:
                continue
            for espn_id, name in comp["people"]:
                fid = fight["a"] if fold(fighters[fight["a"]]["name"]) == fold(name) else fight["b"]
                if espn_id:
                    mapping[fid] = espn_id
    return mapping


def card_from_fightcenter(center: dict, name_index: dict, espn_to_fid: dict) -> dict:
    """An upcoming or recent card: segments (main, prelims, early prelims), bout times, fighters and results."""
    event = center.get("event", {})
    venue = center.get("venue", {}) or {}
    segments = []
    for key, card in (center.get("cards") or {}).items():
        bouts = []
        for competition in card.get("competitions", []):
            people = []
            for competitor in sorted(competition.get("competitors", []), key=lambda c: c.get("order", 9)):
                athlete = competitor.get("athlete", {})
                espn_id = str(athlete.get("id") or competitor.get("id") or "")
                fid = espn_to_fid.get(espn_id) or (name_index.get(fold(athlete.get("displayName", ""))) or [None])[0]
                people.append({"espn": espn_id, "id": fid, "name": athlete.get("displayName", ""), "record": competitor.get("displayRecord"),
                               "country": athlete.get("country") or (athlete.get("flag") or {}).get("alt"), "flag": (athlete.get("flag") or {}).get("href"),
                               "headshot": (athlete.get("headshot") or {}).get("href"),
                               "stance": next((img.get("href") for img in athlete.get("images", []) if "leftStance" in img.get("rel", [])), None),
                               "height": athlete.get("displayHeight"), "reach": athlete.get("displayReach"), "age": athlete.get("age"),
                               "winner": competitor.get("winner"), "stats": {s.get("name"): s.get("displayValue") for s in competitor.get("stats", []) or []}})
            status = competition.get("status", {}) or {}
            bouts.append({"id": str(competition.get("id")), "date": competition.get("date"), "weight": (competition.get("type") or {}).get("text"),
                          "title": any("title" in (t.get("text") or "").lower() for t in competition.get("types", []) or []),
                          "note": competition.get("note"), "state": (status.get("type") or {}).get("state"),
                          "result": (status.get("result") or {}).get("displayName"), "round": status.get("period"), "clock": status.get("displayClock"),
                          "judges": competition.get("judgesScores"), "fighters": people, "match": competition.get("matchNumber")})
        segments.append({"key": key, "name": card.get("displayName") or key, "bouts": bouts})
    return {"espnId": str(event.get("id") or ""), "name": event.get("name"), "date": event.get("date"),
            "venue": venue.get("fullName"), "location": venue.get("displayNameLocation") or ", ".join(filter(None, [(venue.get("address") or {}).get("city"), (venue.get("address") or {}).get("country")])),
            "segments": segments}


# ---------------------------------------------------------------- main build

def build(source_dir: str | None = None, offline: bool = False, today: str | None = None, use_espn: bool = True) -> dict:
    today = today or date.today().isoformat()
    generated = datetime.now(timezone.utc).isoformat(timespec="seconds")
    previous = {name: load_json(os.path.join(OUT, f"{name}.json"), {}) for name in ("rankings", "champions", "wiki", "espn", "rankings-history", "upcoming")}

    raw = UfcStatsDataset(source_dir).load()
    fighters, names = build_fighters(raw)
    fights, events = build_fights(raw, fighters, names)
    log(f"dataset: {len(fighters)} fighters, {len(fights)} fights, {len(events)} events")
    processed = process(fights, fighters, today)
    state = processed["state"]

    # Network providers (each optional: on failure the previous output is kept).
    wiki = previous["wiki"] or {}
    rankings, champions = previous["rankings"].get("divisions") or {}, previous["champions"] or {}
    if not offline:
        provider = WikipediaUfc()
        for title, key in (("UFC_rankings", "rankings"), ("List_of_UFC_champions", "champions"), ("UFC_Hall_of_Fame", "hof"), ("List_of_UFC_events", "events")):
            try:
                tables = provider.tables(title)
                if key == "rankings":
                    parsed = parse_rankings(tables)
                    if parsed:
                        rankings = parsed
                elif key == "champions":
                    parsed = parse_champions(tables)
                    if parsed["lineages"]:
                        champions = parsed
                elif key == "hof":
                    wiki["hof"] = parse_hall_of_fame(tables) or wiki.get("hof", [])
                else:
                    wiki["events"] = parse_event_list(tables)
                log(f"wikipedia {title}: ok")
            except Exception as error:  # keep the last good copy
                log(f"wikipedia {title}: {error}")
        # Bonus awards from event pages, newest first, a few per run (cached in wiki.json).
        bonuses = wiki.setdefault("bonuses", {})
        limit = int(os.environ.get("UFC_WIKI_EVENT_LIMIT", "30"))
        candidates = [e for e in (wiki.get("events", {}).get("past") or []) if e.get("wiki") and e["wiki"] not in bonuses and (e.get("date") or "") >= "2005-01-01"]
        for entry in candidates[:limit]:
            try:
                bonuses[entry["wiki"]] = parse_bonuses(provider.page_wikitext(entry["wiki"]))
            except Exception as error:
                log(f"wikipedia bonuses {entry['wiki']}: {error}")
                break

    # ESPN: ids for portraits (yearly scoreboards, cached), fighter bios (a few per run), upcoming cards.
    espn = previous["espn"] or {}
    espn_map = espn.get("map", {})
    bios = espn.get("bios", {})
    upcoming = previous["upcoming"] or {}
    if not offline and use_espn:
        provider = EspnMma()
        seen_years = set(espn.get("years", []))
        this_year = int(today[:4])
        for year in range(2014, this_year + 1):
            if year in seen_years and year < this_year - 0:
                continue
            try:
                espn_map = map_espn_ids(espn_competitions(provider.scoreboard(str(year))), fights, fighters, espn_map)
                if year < this_year:
                    seen_years.add(year)
                time.sleep(0.4)
            except Exception as error:
                log(f"espn scoreboard {year}: {error}")
        espn["years"] = sorted(seen_years)
        recent_cutoff = (date.fromisoformat(today) - timedelta(days=3 * 365)).isoformat()
        wanted = [fid for fid, espn_id in espn_map.items() if state.get(fid, {}).get("last") and state[fid]["last"] >= recent_cutoff
                  and (espn_id not in bios or (bios[espn_id].get("fetched") or "") < (date.fromisoformat(today) - timedelta(days=60)).isoformat())]
        wanted.sort(key=lambda fid: state[fid]["last"], reverse=True)
        for fid in wanted[: int(os.environ.get("UFC_ESPN_BIO_LIMIT", "80"))]:
            espn_id = espn_map[fid]
            try:
                athlete = provider.athlete(espn_id).get("athlete", {})
                bios[espn_id] = {"country": athlete.get("citizenship"), "flag": (athlete.get("flag") or {}).get("href"),
                                 "gym": (athlete.get("association") or {}).get("name"), "style": athlete.get("displayFightingStyle"),
                                 "nick": athlete.get("nickname"), "division": (athlete.get("weightClass") or {}).get("text"), "fetched": today}
                time.sleep(0.25)
            except Exception as error:
                log(f"espn athlete {espn_id}: {error}")
        try:
            board = provider.scoreboard()
            espn_to_fid = {v: k for k, v in espn_map.items()}
            calendar = (board.get("leagues") or [{}])[0].get("calendar") or []
            cards = []
            for event in board.get("events", [])[:1]:
                cards.append(card_from_fightcenter(provider.fightcenter(str(event["id"])), names, espn_to_fid))
            upcoming_calendar = [{"name": c.get("label"), "start": c.get("startDate"), "end": c.get("endDate")} for c in calendar]
            # Card changes since the previous snapshot: new and dropped bouts (announcements, cancellations).
            before = {b["id"]: b for card in (upcoming.get("cards") or []) for seg in card.get("segments", []) for b in seg.get("bouts", [])}
            changes = list(upcoming.get("changes") or [])[-40:]
            for card in cards:
                now_ids = {b["id"]: b for seg in card["segments"] for b in seg["bouts"]}
                if before:
                    for bout_id, bout in now_ids.items():
                        if bout_id not in before:
                            changes.append({"date": today, "type": "added", "event": card["name"], "fighters": [p["name"] for p in bout["fighters"]]})
                    for bout_id, bout in before.items():
                        if bout_id not in now_ids and card["name"] == next((c["name"] for c in upcoming.get("cards", []) if any(b["id"] == bout_id for s in c["segments"] for b in s["bouts"])), None):
                            changes.append({"date": today, "type": "removed", "event": card["name"], "fighters": [p["name"] for p in bout["fighters"]]})
            upcoming = {"generatedAt": generated, "cards": cards, "calendar": upcoming_calendar, "changes": changes[-60:]}
        except Exception as error:
            log(f"espn upcoming: {error}")
    espn["map"], espn["bios"] = espn_map, bios

    # ---------- assemble fighter entries
    rank_by_name: dict[str, dict] = {}
    for division, rows in rankings.items():
        for row in rows:
            rank_by_name.setdefault(fold(row["name"]), {})[division] = row["rank"]
            if row.get("country"):
                rank_by_name[fold(row["name"])]["_country"] = row["country"]
    champion_by_name = {fold(c["name"]): c for c in champions.get("current", [])}
    entries = {}
    for fid, fighter in fighters.items():
        s = state[fid]
        if not s["n"]:
            continue
        division = s.get("lastDivision") or (s["divisions"].most_common(1)[0][0] if s["divisions"] else "")
        espn_id = espn_map.get(fid)
        bio = bios.get(espn_id or "", {})
        ranks = {k: v for k, v in rank_by_name.get(fold(fighter["name"]), {}).items() if not k.startswith("_")}
        entries[fid] = {**fighter, "division": division, "agg": s["agg"], "rates": rates(s["agg"]), "wins": s["wins"], "losses": s["losses"],
                        "state": s, "espn": espn_id, "bio": bio, "ranks": ranks, "rankCountry": rank_by_name.get(fold(fighter["name"]), {}).get("_country"),
                        "champion": champion_by_name.get(fold(fighter["name"]), {}).get("division")}
    styles = style_scores(entries)
    cutoff = (date.fromisoformat(today) - timedelta(days=730)).isoformat()
    index_rows, stat_rows = [], {}
    for fid, e in entries.items():
        s = e["state"]
        opp = [v for v in s["opp"] if v is not None]
        index_rows.append({
            "id": fid, "n": e["name"], "nk": e.get("nick") or e["bio"].get("nick") or None, "h": e.get("height"), "w": e.get("weight"), "r": e.get("reach"),
            "st": e.get("stance"), "dob": e.get("dob"), "div": e["division"], "g": "W" if e["division"].startswith("Women") else "M",
            "rec": s["rec"], "wm": {k: v for k, v in s["wins"].items()}, "lm": {k: v for k, v in s["losses"].items()},
            "first": s["first"], "last": s["last"], "nf": s["n"], "act": bool(s["last"] and s["last"] >= cutoff),
            "streak": s["streak"], "best": s["bestStreak"], "tw": s["titleWins"], "tf": s["titleFights"],
            "elo": round(s["elo"]), "peak": round(s["eloPeak"]), "sos": round(sum(opp) / len(opp)) if opp else None,
            "form": "".join(s["form"][-5:]), "espn": e["espn"],
            "cc": e["bio"].get("country") or e.get("rankCountry"), "flag": e["bio"].get("flag"), "gym": e["bio"].get("gym"), "fs": e["bio"].get("style"),
            "rank": e["ranks"] or None, "champ": e["champion"], "styles": (styles.get(fid) or {}).get("labels") or None,
        })
        if e["agg"]["statFights"]:
            last5 = empty_agg()
            for mine, theirs, seconds in s.get("recent", [])[-5:]:
                add_agg(last5, mine, theirs, seconds)
            l5 = {k: round(v, 4) for k, v in rates(last5).items() if v is not None and k in ("slpm", "sapm", "strAcc", "strDef", "tdAvg", "tdAcc", "tdDef", "subAvg", "kdAvg", "ctrlShare", "diff")}
            stat_rows[fid] = {"l5": l5, **{k: (round(v, 4) if isinstance(v, float) else v) for k, v in e["rates"].items()},
                              "statFights": e["agg"]["statFights"], "minutes": round(e["agg"]["statSeconds"] / 60, 1),
                              "kd": e["agg"]["kd"], "sigL": e["agg"]["sigL"], "sigA": e["agg"]["sigA"], "tdL": e["agg"]["tdL"], "tdA": e["agg"]["tdA"],
                              "sub": e["agg"]["sub"], "ctrl": e["agg"]["ctrl"], "avgTime": round(e["agg"]["seconds"] / e["agg"]["fights"]) if e["agg"]["fights"] else None,
                              "styleScores": (styles.get(fid) or {}).get("scores")}
    index_rows.sort(key=lambda row: (not row["act"], -row["elo"]))

    # ---------- fight records per fighter (shards) and events by year
    shards: dict[str, dict] = defaultdict(dict)
    by_year: dict[str, dict] = defaultdict(dict)
    bonus_lookup = {}
    wiki_by_date = defaultdict(list)
    for entry in (wiki.get("events", {}) or {}).get("past", []) or []:
        if entry.get("date"):
            wiki_by_date[entry["date"]].append(entry)
    def wiki_event(event):
        candidates = wiki_by_date.get(event["date"], [])
        if len(candidates) == 1:
            return candidates[0]
        key = fold(event["name"])
        return next((c for c in candidates if fold(c["name"]) == key or fold(c["name"])[:12] == key[:12]), None)
    event_meta = {}
    for eid, event in events.items():
        meta = wiki_event(event) or {}
        awards = (wiki.get("bonuses") or {}).get(meta.get("wiki") or "", {}) if meta else {}
        event_meta[eid] = {"venue": meta.get("venue"), "attendance": meta.get("attendance"), "wiki": meta.get("wiki"), "bonuses": awards}
        for pair in awards.get("fotn", []) if awards else []:
            for name in pair:
                bonus_lookup.setdefault(fold(name), Counter())["fotn"] += 1
        for name in awards.get("potn", []) if awards else []:
            bonus_lookup.setdefault(fold(name), Counter())["potn"] += 1
    fight_by_id = {f["id"]: f for f in fights}
    for fight in fights:
        ta, tb = totals(fight["stats"]["a"]), totals(fight["stats"]["b"])
        rounds = sorted(set(fight["stats"]["a"]) | set(fight["stats"]["b"]))
        per_round = [[r, fight["stats"]["a"].get(r), fight["stats"]["b"].get(r)] for r in rounds]
        for side, fid, opp, result in ((0, fight["a"], fight["b"], fight["ra"]), (1, fight["b"], fight["a"], fight["rb"])):
            shard = fid[:2] if re.match(r"^[0-9a-f]{2}", fid) else "nn"
            record = shards[shard].setdefault(fid, {"fights": [], "elo": []})
            record["fights"].append({
                "f": fight["id"], "e": fight["event"], "d": fight["date"], "o": opp, "r": result, "m": fight["method"], "l": fight["label"],
                "dt": fight["detail"] or None, "rd": fight["round"], "t": fight["time"], "s": fight["seconds"], "sch": fight["scheduled"],
                "div": fight["division"], "ti": fight["title"] or None, "ref": fight["referee"],
                "j": [{"judge": j["judge"], "scores": j["scores"]} for j in fight["judges"]] or None,
                "my": ta if side == 0 else tb, "op": tb if side == 0 else ta,
                "rs": [[r, (a if side == 0 else b), (b if side == 0 else a)] for r, a, b in per_round] or None,
                "eb": [fight["eloBefore"][side], fight["eloBefore"][1 - side]], "ea": fight["eloAfter"][side],
            })
        year = (fight["date"] or "0000")[:4]
        by_year[year].setdefault(fight["event"], []).append({
            "id": fight["id"], "o": fight["order"], "a": fight["a"], "b": fight["b"], "ra": fight["ra"], "rb": fight["rb"], "div": fight["division"],
            "ti": fight["title"] or None, "m": fight["method"], "l": fight["label"], "dt": fight["detail"] or None, "rd": fight["round"], "t": fight["time"],
            "s": fight["seconds"], "sch": fight["scheduled"], "ref": fight["referee"], "j": fight["judges"] or None, "sa": ta, "sb": tb,
        })
    for shard in shards.values():
        for record in shard.values():
            record["fights"].sort(key=lambda row: row["d"], reverse=True)
    for fid, s in state.items():
        if s["n"]:
            shard = fid[:2] if re.match(r"^[0-9a-f]{2}", fid) else "nn"
            shards[shard][fid]["elo"] = s["eloHistory"]
    for row in index_rows:
        counts = bonus_lookup.get(fold(row["n"]))
        if counts:
            row["bonus"] = {"fotn": counts["fotn"], "potn": counts["potn"]}

    event_rows = []
    for eid, event in events.items():
        ordered = sorted(by_year.get((event["date"] or "0000")[:4], {}).get(eid, []), key=lambda f: f["o"])
        main = ordered[0] if ordered else None
        location = event.get("location") or ""
        name = event["name"]
        kind = "numbered" if re.match(r"^UFC \d+", name) else "fight-night" if "Fight Night" in name else "tuf" if "Ultimate Fighter" in name else "other"
        event_rows.append({"id": eid, "name": name, "date": event["date"], "location": location or None, "country": location.split(",")[-1].strip() if location else None,
                           "kind": kind, "fights": len(ordered), "titles": sum(1 for f in ordered if f["ti"]), **{k: v for k, v in event_meta[eid].items() if v},
                           "main": {"a": main["a"], "b": main["b"], "ra": main["ra"], "m": main["m"], "l": main["l"], "div": main["div"], "ti": main["ti"]} if main else None})
    event_rows.sort(key=lambda row: row["date"] or "", reverse=True)

    # ---------- rankings snapshots, champions, history, model
    snapshots = list((previous["rankings-history"] or {}).get("snapshots") or [])
    if rankings:
        names_now = {division: [row["name"] for row in rows] for division, rows in rankings.items()}
        if snapshots and snapshots[-1]["date"] == today:
            snapshots[-1] = {"date": today, "divisions": names_now}
        elif not snapshots or snapshots[-1]["divisions"] != names_now:
            snapshots.append({"date": today, "divisions": names_now})
        snapshots = snapshots[-200:]
    name_to_id = {}
    for row in index_rows:
        name_to_id.setdefault(fold(row["n"]), row["id"])
        name_to_id.setdefault(fold(row["n"]).replace(" ", ""), row["id"])  # "B.J. Penn" = "BJ Penn"
    # Fallback for names the dataset spells differently (e.g. "Bia" for Beatriz): same surname and first letter,
    # in the division when known, among fighters active in the last two years; only a unique match counts.
    by_surname = defaultdict(list)
    for row in index_rows:
        if row["act"]:
            by_surname[fold(row["n"]).split(" ")[-1]].append(row)
    def match(name, division=None):
        key = fold(name)
        if key in name_to_id or key.replace(" ", "") in name_to_id:
            return name_to_id.get(key) or name_to_id[key.replace(" ", "")]
        parts = key.split(" ")
        candidates = [r for r in by_surname.get(parts[-1], []) if fold(r["n"])[:1] == parts[0][:1] and (not division or r["div"] == division)]
        return candidates[0]["id"] if len(candidates) == 1 else None
    def with_ids(rows, division=None):
        return [{**row, "id": match(row["name"], division if division in DIVISION_LIMIT else None)} for row in rows]
    rankings_out = {"generatedAt": generated, "source": "Wikipedia, UFC rankings (official UFC media rankings tables)",
                    "divisions": {division: with_ids(rows, division) for division, rows in rankings.items()},
                    "previous": snapshots[-2]["divisions"] if len(snapshots) >= 2 else None, "previousDate": snapshots[-2]["date"] if len(snapshots) >= 2 else None}
    champions_out = {"generatedAt": generated, "source": "Wikipedia, List of UFC champions",
                     "current": [{**row, "id": match(row["name"], row.get("division"))} for row in champions.get("current", [])],
                     "lineages": {division: [{**reign, "id": match(reign["champion"], division) or match(reign["champion"])} for reign in reigns] for division, reigns in (champions.get("lineages") or {}).items()}}
    hist = history(fights, fighters, state, events)
    hist["analytics"] = analytics(fights, fighters)
    hist["hallOfFame"] = [{**row, "id": None if row.get("fight") else name_to_id.get(fold(row["name"]))} for row in wiki.get("hof", [])]
    hist["attendance"] = sorted(({"event": row["id"], "name": row["name"], "date": row["date"], "attendance": row["attendance"]} for row in event_rows if row.get("attendance")),
                                key=lambda row: -row["attendance"])[:30]
    hist["bonusLeaders"] = sorted(({"fighter": row["id"], "fotn": row["bonus"]["fotn"], "potn": row["bonus"]["potn"]} for row in index_rows if row.get("bonus")),
                                  key=lambda row: -(row["fotn"] + row["potn"]))[:30]
    model = train_model(processed["features"])
    model["elo"] = {"start": ELO_START, "kNew": ELO_K_NEW, "k": ELO_K, "newFights": ELO_NEW_FIGHTS, "finishMultiplier": ELO_FINISH_MULTIPLIER,
                    "layoffDays": ELO_LAYOFF_DAYS, "layoffShrink": ELO_LAYOFF_SHRINK, "draws": 0.5, "noContests": "skipped", "weightChanges": "rating carries over"}
    model["styles"] = {key: {"label": label, "inputs": text} for key, (label, text) in STYLE_INPUTS.items()}
    model["styles"]["minimumFights"] = STYLE_MIN_FIGHTS

    sources = [{"name": "UFC Stats via Greco1899/scrape_ufc_stats (GPL-3.0)", "url": "https://github.com/Greco1899/scrape_ufc_stats", "covers": "events, results, fight statistics, tale of the tape"},
               {"name": "Wikipedia (CC BY-SA)", "url": "https://en.wikipedia.org/wiki/UFC_rankings", "covers": "official rankings, champions, Hall of Fame, attendance, bonuses"},
               {"name": "ESPN", "url": "https://www.espn.com/mma/", "covers": "upcoming cards, portraits, country, gym, fighting style"}]
    os.makedirs(OUT, exist_ok=True)
    write_json(os.path.join(OUT, "index.json"), {"generatedAt": generated, "sources": sources, "divisions": DIVISION_ORDER, "fighters": index_rows})
    write_json(os.path.join(OUT, "stats.json"), {"generatedAt": generated, "fighters": stat_rows})
    write_json(os.path.join(OUT, "events.json"), {"generatedAt": generated, "events": event_rows})
    for year, data in by_year.items():
        write_json(os.path.join(OUT, "events", f"{year}.json"), data)
    for shard, data in shards.items():
        write_json(os.path.join(OUT, "fighters", f"{shard}.json"), data)
    write_json(os.path.join(OUT, "rankings.json"), rankings_out)
    write_json(os.path.join(OUT, "rankings-history.json"), {"snapshots": snapshots})
    write_json(os.path.join(OUT, "champions.json"), champions_out)
    write_json(os.path.join(OUT, "history.json"), {"generatedAt": generated, **hist})
    write_json(os.path.join(OUT, "model.json"), {"generatedAt": generated, **model}, pretty=True)
    write_json(os.path.join(OUT, "upcoming.json"), upcoming or {"generatedAt": generated, "cards": [], "calendar": [], "changes": []})
    write_json(os.path.join(OUT, "wiki.json"), wiki)
    write_json(os.path.join(OUT, "espn.json"), espn)
    log(f"wrote {len(index_rows)} fighters, {len(event_rows)} events, {len(shards)} fighter shards; model validated={model['validated']}")
    return {"fighters": len(index_rows), "events": len(event_rows), "model": model}


def main(argv: list[str]) -> int:
    offline = "--offline" in argv
    source_dir = argv[argv.index("--source-dir") + 1] if "--source-dir" in argv else None
    try:
        build(source_dir=source_dir, offline=offline, use_espn="--no-espn" not in argv)
    except Exception as error:
        log(f"failed: {error}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
