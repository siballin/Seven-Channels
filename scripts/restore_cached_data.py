#!/usr/bin/env python3
"""Use a cached data folder only when it is newer than the copy committed to the repository.

The publish workflow restores builder caches from earlier runs. Restoring straight over data/ lets an old cache
replace newer data committed since (and hand-edited files such as overrides.json). This copies the cached folder
in only when its index file's "generatedAt" is newer than the committed one, and never copies the --keep files.

Usage: python scripts/restore_cached_data.py CACHE_DIR DATA_DIR --index index.json --keep overrides.json
"""

import argparse
import json
from pathlib import Path
import shutil
import sys


def generated_at(path):
    try:
        return str(json.loads(path.read_text(encoding="utf-8")).get("generatedAt") or "")
    except (OSError, ValueError, AttributeError):
        return ""


def restore(cache, data, index="index.json", keep=()):
    """Returns a short description of what happened."""
    cached, committed = generated_at(cache / index), generated_at(data / index)
    if not cached:
        return "no usable cache"
    if committed and cached <= committed:
        return f"kept committed data ({committed} is not older than the cache's {cached})"
    keep = set(keep)
    for source in cache.rglob("*"):
        relative = source.relative_to(cache)
        if source.is_dir() or relative.as_posix() in keep:
            continue
        target = data / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    return f"used cache from {cached} (committed data was {committed or 'missing'})"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument("data", type=Path)
    parser.add_argument("--index", default="index.json")
    parser.add_argument("--keep", action="append", default=[])
    args = parser.parse_args()
    print(restore(args.cache, args.data, args.index, args.keep))
    return 0


if __name__ == "__main__":
    sys.exit(main())
