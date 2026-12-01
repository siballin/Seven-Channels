"""Validation for the hand-curated Music Lab layer (scripts/music_lab_curated.json).

The curated layer adds what the credit databases miss, always with a source. See the file's "_howto" block and the
README's Music Lab section for the format. ``clean(data)`` returns (cleaned data, list of problems); entries with
problems are dropped, never guessed at, so a typo can't publish an unsourced claim.
"""

import re

CATEGORIES = {"songwriting", "lyrics", "composition", "production", "vocalProduction", "arrangement", "engineering", "mixing",
              "mastering", "programming", "performance", "remix", "other"}
SOURCE_TYPES = {"liner notes", "label", "publisher", "streaming credits", "interview", "article", "database", "video", "social", "other"}
LINK_KINDS = {"interview", "studio session", "breakdown", "article", "video", "podcast", "other"}
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")
TIMESTAMP = re.compile(r"^\d{1,2}(:\d{2}){1,2}$")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")


def text(value, limit):
    return value.strip()[:limit] if isinstance(value, str) else ""


def url(value):
    value = text(value, 500)
    return value if value.startswith("https://") else ""


def source(value):
    """{url, type, publisher, retrievedAt, quote} with a required https URL."""
    if not isinstance(value, dict) or not url(value.get("url")):
        return None
    kind = text(value.get("type"), 40).lower() or "other"
    out = {"url": url(value["url"]), "type": kind if kind in SOURCE_TYPES else "other"}
    for key, limit in (("publisher", 120), ("quote", 400)):
        if text(value.get(key), limit):
            out[key] = text(value[key], limit)
    if DATE.match(text(value.get("retrievedAt"), 10)):
        out["retrievedAt"] = text(value["retrievedAt"], 10)
    return out


def clean_credit(item):
    title, artist = text(item.get("title"), 200), text(item.get("artist"), 200)
    category = item.get("category")
    found = source(item.get("source"))
    if not title or not artist or category not in CATEGORIES or not text(item.get("role"), 80) or not found:
        return None
    out = {"title": title, "artist": artist, "category": category, "role": text(item["role"], 80), "source": found}
    for key, limit in (("release", 200), ("version", 80), ("creditedAs", 120), ("recording", 36)):
        if text(item.get(key), limit):
            out[key] = text(item[key], limit)
    if DATE.match(text(item.get("date"), 10)):
        out["date"] = text(item["date"], 10)
    return out


def clean_pick(item):
    title, artist, why = text(item.get("title"), 200), text(item.get("artist"), 200), text(item.get("why"), 400)
    if not title or not artist or not why:
        return None
    out = {"title": title, "artist": artist, "why": why}
    if url(item.get("url")):
        out["url"] = url(item["url"])
    if re.match(r"^[0-9a-f-]{36}$", text(item.get("recording"), 36)):
        out["recording"] = item["recording"]
    return out


def clean_link(item):
    title, link = text(item.get("title"), 200), url(item.get("url"))
    if not title or not link:
        return None
    kind = text(item.get("kind"), 40).lower() or "other"
    out = {"title": title, "url": link, "kind": kind if kind in LINK_KINDS else "other"}
    for key, limit in (("publisher", 120), ("description", 400)):
        if text(item.get(key), limit):
            out[key] = text(item[key], limit)
    if DATE.match(text(item.get("date"), 10)):
        out["date"] = text(item["date"], 10)
    if TIMESTAMP.match(text(item.get("timestamp"), 8)):
        out["timestamp"] = text(item["timestamp"], 8)
    return out


def clean_milestone(item):
    when, what, found = text(item.get("date"), 10), text(item.get("text"), 300), source(item.get("source"))
    if not DATE.match(when) or not what or not found:
        return None
    return {"date": when, "text": what, "source": found}


def clean_team(item):
    name, found = text(item.get("name"), 120), source(item.get("source"))
    if not name or not found:
        return None
    out = {"name": name, "source": found}
    if ID.match(text(item.get("id"), 80)):
        out["id"] = item["id"]
    if text(item.get("role"), 80):
        out["role"] = text(item["role"], 80)
    return out


def clean_bio(item):
    body, found = text((item or {}).get("text"), 2000), source((item or {}).get("source"))
    return {"text": body, "source": found} if body and found else None


def clean_dispute(item):
    claims = [{"role": text(claim.get("role"), 80), "source": source(claim.get("source"))} for claim in item.get("claims") or [] if isinstance(claim, dict)]
    claims = [claim for claim in claims if claim["role"] and claim["source"]]
    song, artist, person = text(item.get("song"), 200), text(item.get("artist"), 200), text(item.get("person"), 120)
    if not song or not artist or not person or len(claims) < 2:
        return None
    out = {"song": song, "artist": artist, "person": person, "claims": claims}
    if text(item.get("note"), 400):
        out["note"] = text(item["note"], 400)
    return out


SECTIONS = {"credits": clean_credit, "startHere": clean_pick, "interviews": clean_link, "milestones": clean_milestone, "teams": clean_team}


def clean(data):
    problems = []
    producers = {}
    for producer_id, entry in ((data or {}).get("producers") or {}).items():
        if not ID.match(producer_id) or not isinstance(entry, dict):
            problems.append(f"{producer_id}: producer keys are the ids from music_lab_people.json")
            continue
        out = {}
        for section, cleaner in SECTIONS.items():
            items = entry.get(section) or []
            kept = [result for result in (cleaner(item) if isinstance(item, dict) else None for item in items) if result]
            if len(kept) < len(items):
                problems.append(f"{producer_id}.{section}: skipped {len(items) - len(kept)} entr{'y' if len(items) - len(kept) == 1 else 'ies'} missing a required field or source")
            if kept:
                out[section] = kept
        if entry.get("bio"):
            bio = clean_bio(entry["bio"])
            if bio:
                out["bio"] = bio
            else:
                problems.append(f"{producer_id}.bio: needs text and a source")
        if out:
            producers[producer_id] = out
    disputes = [result for result in (clean_dispute(item) for item in (data or {}).get("disputes") or [] if isinstance(item, dict)) if result]
    if len(disputes) < len((data or {}).get("disputes") or []):
        problems.append("disputes: skipped entries without a song, artist, person and two sourced claims")
    return {"producers": producers, "disputes": disputes}, problems
