"""Share generated data across jobs without publishing source files or API caches."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tarfile

from restore_cached_data import generated_at

# Relative to data/. Keep manually edited inputs (including overrides) in Git.
GROUPS = {
    "news": ("games-sidebar.json", "kpop-sidebar.json", "politics-news.json",
             "channel-news.json", "team-news"),
    "games": ("game-releases.json", "steam.json", "esports.json", "games-catalog"),
    "sports": ("motorsports", "nba-team-history.json", "sportslogos.json", "sportslogos/img",
               "nba/index.json", "nba/records.json", "nba/headshots.json", "nba/headshot-links.json",
               "nba/no-stats.json", "nba/players", "nba-props", "players", "ufc"),
    "guide": ("kpop-calendar.json", "kpop-extra.json", "movies", "politics.json",
              "congress-members.json", "elections/midterm-2026.json", "elections/governors.json",
              "elections/midterm-summary.json", "bowling-balls.json", "setlists.json",
              "idols/groups.json", "idols/index.json", "idols/kpopwiki.json", "idols/people"),
}
DATA = Path("data")
ROOT = Path(".snapshots")


def allowed(path, group):
    if path.is_absolute() or set(path.parts) & {"..", "cache"}:
        return False
    if path.suffix != ".json" and not (
        path.is_relative_to("sportslogos/img") and path.suffix in {".png", ".gif", ".jpg", ".webp"}
    ):
        return False
    return any(path == Path(name) or (not name.endswith(".json") and path.is_relative_to(name))
               for name in GROUPS[group])


def seed(archive, folder, group):
    # Never extract scripts, links, or arbitrary paths from a previous deployment.
    with tarfile.open(archive) as tar:
        for entry in tar:
            path = Path(entry.name)
            if not entry.isfile() or not path.is_relative_to(DATA):
                continue
            rel = path.relative_to(DATA)
            if allowed(rel, group):
                dest = folder / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                with tar.extractfile(entry) as source, dest.open("wb") as target:
                    shutil.copyfileobj(source, target)


def last_publish():
    # First deployment after migration, or recovery after cache eviction.
    archive = ROOT / "pages" / "artifact.tar"
    if not archive.exists():
        run_id = subprocess.check_output([
            "gh", "run", "list", "--workflow", "pages.yml", "--branch", "main",
            "--status", "success", "--limit", "1", "--json", "databaseId", "--jq", ".[0].databaseId",
        ], text=True).strip()
        if not run_id.isdigit():
            raise RuntimeError("No successful main deployment found")
        subprocess.run(["gh", "run", "download", run_id, "--name", "github-pages",
                        "--dir", str(archive.parent)], check=True)
    return archive


def files(folder, group):
    for path in folder.rglob("*"):
        if path.is_file() and allowed(path.relative_to(folder), group):
            yield path.relative_to(folder)


def validate(folder, group):
    paths = list(files(folder, group))
    if not paths:
        raise ValueError(f"No files for {group}")
    for path in paths:
        if path.suffix == ".json":
            with (folder / path).open(encoding="utf-8") as handle:
                json.load(handle)
    return paths


def copy(source, target, path):
    (target / path).parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / path, target / path)


def restore(group):
    folder = ROOT / group
    if not folder.exists():
        seed(last_publish(), folder, group)
    paths = validate(folder, group)
    index = Path("idols/index.json")
    keep_idols = (DATA / index).exists() and generated_at(DATA / index) >= generated_at(folder / index)
    for path in paths:
        if not (keep_idols and path.parts[0] == "idols"):
            copy(folder, DATA, path)
    print(f"Restored {group} ({len(paths)} files)")


def save(group):
    folder = ROOT / group
    # Keep the prior snapshot on failed, incomplete or malformed writes.
    paths = validate(DATA, group)
    missing = set(files(folder, group)) - set(paths)
    if missing:
        raise ValueError(f"Missing previous {group} files: {sorted(missing)[:5]}")
    for path in paths:
        copy(DATA, folder, path)
    print(f"Prepared {group} ({len(paths)} files)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["restore", "save"])
    parser.add_argument("group", choices=GROUPS)
    args = parser.parse_args()
    (restore if args.mode == "restore" else save)(args.group)
