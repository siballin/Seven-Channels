#!/usr/bin/env python3
"""Stable identities for the producers, songwriters and teams tracked in Music Lab.

Every configured entry in music_lab_people.json has an internal ``id`` (a lowercase slug, never changed once set).
External database IDs are optional mappings: a missing MusicBrainz, Discogs or Genius ID means incomplete coverage,
not a missing profile.

Config fields (all optional except ``name``; ``id`` is filled in by ``--add-ids``):
  id        stable internal ID used in URLs and saved data (e.g. "teddy-park")
  name      display name
  kind      "person", "team" (production/songwriting team or duo) or "group" (performing group)
  aliases   other names and spellings ("credited as" names are matched against these)
  mbid      MusicBrainz artist ID
  discogs   Discogs artist IDs (number or list)
  genius    Genius artist ID
  website   official website URL
  members   for teams: internal IDs or names of members, when documented
  note      editor note shown with the profile

Run ``python3 scripts/music_lab_identity.py --add-ids`` after adding people; it is safe to run repeatedly.
"""

import json
from pathlib import Path
import re
import sys
import unicodedata

PEOPLE = Path(__file__).resolve().parent / "music_lab_people.json"
MBID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")
KINDS = {"person", "team", "group"}


def slug(name):
    """'Teddy Park' -> 'teddy-park'; 'Andreas Öberg' -> 'andreas-oberg'; '250' -> 'p-250' (IDs never look like MBIDs)."""
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:60]
    if not text or text[0].isdigit():
        text = f"p-{text}" if text else "p"
    return text


def legacy_key(entry):
    """The key older snapshots and saved data used: the MusicBrainz ID, or a slug of the name when there was none."""
    return entry.get("mbid") or re.sub(r"[^a-z0-9]+", "-", str(entry.get("name", "")).lower()).strip("-")


def as_list(value):
    if value in (None, "", []):
        return []
    return [value] if not isinstance(value, list) else [item for item in value if item not in (None, "")]


def add_ids(people):
    """Give every entry a unique id (keeping existing ones). Returns the number added; idempotent."""
    used = {entry["id"] for entry in people if entry.get("id")}
    added = 0
    for entry in people:
        if entry.get("id"):
            continue
        base = slug(entry.get("name"))
        candidate, number = base, 2
        while candidate in used:
            candidate, number = f"{base}-{number}", number + 1
        entry["id"] = candidate
        used.add(candidate)
        added += 1
    return added


def validate(people):
    """A list of problems (empty when the config is usable)."""
    problems, ids, mbids = [], set(), set()
    for index, entry in enumerate(people):
        where = f"entry {index} ({entry.get('name', '?')})"
        if not str(entry.get("name", "")).strip():
            problems.append(f"{where}: missing name")
        entry_id = entry.get("id")
        if not entry_id or not ID.match(entry_id) or MBID.match(entry_id):
            problems.append(f"{where}: id must be a lowercase slug")
        elif entry_id in ids:
            problems.append(f"{where}: duplicate id {entry_id}")
        ids.add(entry_id)
        mbid = entry.get("mbid")
        if mbid:
            if not MBID.match(mbid):
                problems.append(f"{where}: mbid isn't a MusicBrainz ID")
            elif mbid in mbids:
                problems.append(f"{where}: mbid used twice")
            mbids.add(mbid)
        if entry.get("kind") and entry["kind"] not in KINDS:
            problems.append(f"{where}: kind must be one of {sorted(KINDS)}")
        for value in as_list(entry.get("discogs")):
            if not str(value).isdigit():
                problems.append(f"{where}: discogs IDs are numbers")
        if entry.get("website") and not str(entry["website"]).startswith("https://"):
            problems.append(f"{where}: website must start with https://")
    return problems


def identity(entry, mb_type=""):
    """The identity block written to the snapshot for one configured entry."""
    kind = entry.get("kind") or ("group" if mb_type == "Group" else "person")
    return {
        "id": entry["id"], "kind": kind, "kindSource": "config" if entry.get("kind") else ("musicbrainz" if mb_type else "default"),
        "mbid": entry.get("mbid") or None,
        "external": {key: value for key, value in {
            "discogs": [int(value) for value in as_list(entry.get("discogs"))],
            "genius": entry.get("genius") or None,
            "website": entry.get("website") or None,
        }.items() if value},
        "configAliases": [alias for alias in as_list(entry.get("aliases")) if isinstance(alias, str)],
        "members": as_list(entry.get("members")),
        "legacyKeys": sorted({legacy_key(entry)} - {entry["id"]}),
    }


def main():
    people = json.loads(PEOPLE.read_text(encoding="utf-8"))
    if "--add-ids" in sys.argv:
        added = add_ids(people)
        PEOPLE.write_text(json.dumps(people, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Added {added} ids.")
    problems = validate(people)
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
