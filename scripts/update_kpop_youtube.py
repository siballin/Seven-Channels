#!/usr/bin/env python3
"""Daily YouTube statistics for K-pop music videos and performance videos (data/kpop/youtube.json).

Uses the YouTube Data API v3 with the YOUTUBE_API_KEY secret (GitHub Actions only; the key never reaches the page).
Without the key the step does nothing and the previous file is kept, so the site simply hides YouTube figures.

Which videos: the latest uploads (50) of each directory artist's official YouTube channel (the channel link in
data/idols/groups.json and the people shards, which come from Wikidata), plus YouTube links MusicBrainz attaches to
songs in data/music. Only official channels are read. Each video is classified from its title (music video,
performance, dance practice, teaser, live clip, other) and gets one view/like snapshot per day; the last 180 days are
kept so the page can draw growth and compare releases by days since publication.

Quota (10,000 units a day by default): playlistItems 1 unit per channel page and videos.list 1 unit per 50 videos,
roughly 1,500 units a day for the whole directory. Channel handles (@name) need channels.list (1 unit each, cached).

Usage: python3 scripts/update_kpop_youtube.py [--max-channels N]
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import glob
import json
import os
from pathlib import Path
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "kpop" / "youtube.json"
IDOLS = ROOT / "data" / "idols"
MUSIC = ROOT / "data" / "music"
API = "https://www.googleapis.com/youtube/v3"
HISTORY_DAYS = 180
QUOTA_LIMIT = int(os.environ.get("YOUTUBE_QUOTA_LIMIT", "6000"))

KINDS = [
    ("teaser", re.compile(r"\b(teaser|trailer|highlight medley|preview|spoiler|concept film)\b", re.I)),
    ("practice", re.compile(r"dance practice|choreography video|practice video|안무 영상|안무영상", re.I)),
    ("performance", re.compile(r"performance video|special stage|stage video|live clip|band live|studio live|\[4k\] .*stage|fancam|직캠", re.I)),
    ("mv", re.compile(r"\b(m/?v|official (music )?video|music video|뮤직비디오)\b", re.I)),
]


def classify(title):
    for kind, pattern in KINDS:
        if pattern.search(title or ""):
            return kind
    return "other"


def channel_ref(url):
    """('id', 'UC...') or ('handle', 'name') or ('user', 'name') from a YouTube channel URL."""
    text = str(url or "")
    match = re.search(r"youtube\.com/channel/(UC[\w-]{22})", text)
    if match:
        return ("id", match.group(1))
    match = re.search(r"youtube\.com/@([\w.\-]+)", text)
    if match:
        return ("handle", match.group(1))
    match = re.search(r"youtube\.com/(?:user|c)/([\w.\-]+)", text)
    if match:
        return ("user", match.group(1))
    return None


def video_id(url):
    match = re.search(r"(?:youtube\.com/watch\?v=|youtu\.be/|youtube\.com/shorts/)([\w-]{11})", str(url or ""))
    return match.group(1) if match else ""


def add_point(history, day, views, likes):
    """One snapshot per day (the latest wins), trimmed to the last HISTORY_DAYS days."""
    history = [point for point in history if point[0] != day]
    history.append([day, views, likes])
    history.sort(key=lambda point: point[0])
    return history[-HISTORY_DAYS:]


# Errors that mean the key itself can't be used: stop and say so instead of skipping every channel.
FATAL_REASONS = {"keyInvalid", "accessNotConfigured", "API_KEY_INVALID", "API_KEY_HTTP_REFERRER_BLOCKED", "API_KEY_IP_ADDRESS_BLOCKED",
                 "API_KEY_SERVICE_BLOCKED", "SERVICE_DISABLED", "ipRefererBlocked", "forbidden", "quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"}


def youtube_error(error):
    """(reason, message) from a YouTube API error response."""
    try:
        body = json.loads(error.read().decode("utf-8"))
    except (ValueError, OSError, AttributeError):
        return "", ""
    info = body.get("error") or {}
    reasons = [item.get("reason", "") for item in info.get("errors") or []] + [d.get("reason", "") for d in info.get("details") or [] if isinstance(d, dict)]
    reason = next((r for r in reasons if r in FATAL_REASONS), next((r for r in reasons if r), info.get("status", "")))
    return reason, info.get("message", "")


class YouTube:
    def __init__(self, key, limit=QUOTA_LIMIT):
        self.key = key
        self.units = 0
        self.limit = limit
        self.skipped = {}

    def get(self, path, params, cost=1):
        if self.units + cost > self.limit:
            raise RuntimeError("quota limit for this run reached")
        self.units += cost
        url = f"{API}/{path}?{urlencode({**params, 'key': self.key})}"
        try:
            with urlopen(Request(url, headers={"User-Agent": "SevenChannels/1.0"}), timeout=30) as response:
                return json.loads(response.read().decode("utf-8"))
        except HTTPError as error:
            reason, message = youtube_error(error)
            if reason in FATAL_REASONS:
                raise RuntimeError(f"YouTube refused the request ({error.code} {reason}): {message}") from None
            if error.code in (403, 404):
                self.skipped[reason or str(error.code)] = self.skipped.get(reason or str(error.code), 0) + 1
                return None
            raise


def artists_with_channels():
    out = []
    groups = json.loads((IDOLS / "groups.json").read_text()).get("groups", {}) if (IDOLS / "groups.json").exists() else {}
    for group in groups.values():
        ref = channel_ref((group.get("links") or {}).get("youtube"))
        if ref:
            out.append((group["id"], group.get("name", ""), ref, 0 if not group.get("disbanded") else 1))
    for path in glob.glob(str(IDOLS / "people" / "*.json")):
        people = json.loads(Path(path).read_text()).get("people", {})
        for person in (people.values() if isinstance(people, dict) else people):
            ref = channel_ref((person.get("links") or {}).get("youtube"))
            if ref:
                out.append((person["id"], person.get("name", ""), ref, 2))
    return sorted(out, key=lambda item: item[3])


def music_video_links():
    """YouTube links MusicBrainz attaches to songs (data/music/releases), with the release's artist ids."""
    links = {}
    for path in glob.glob(str(MUSIC / "releases" / "*.json")):
        for detail in json.loads(Path(path).read_text()).values():
            artist = next((a[0] for a in detail.get("a") or [] if a[0]), "")
            for track in detail.get("tr") or []:
                url = (track[6] or {}).get("youtube") if len(track) > 6 and track[6] else ""
                vid = video_id(url)
                if vid:
                    links[vid] = {"artistId": artist, "song": track[2], "release": detail["id"]}
    return links


def run(key, max_channels=None):
    previous = {}
    try:
        previous = json.loads(OUT.read_text())
    except (OSError, ValueError):
        pass
    videos = previous.get("videos", {})
    channels = previous.get("channels", {})
    api = YouTube(key)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    wanted = {}
    artists = artists_with_channels()[: max_channels or None]
    try:
        for artist_id, name, (kind, value), _ in artists:
            cached = channels.get(artist_id)
            channel_id = cached.get("id") if cached else (value if kind == "id" else "")
            if not channel_id:
                params = {"part": "id", "forHandle": value} if kind == "handle" else {"part": "id", "forUsername": value}
                data = api.get("channels", params)
                channel_id = ((data or {}).get("items") or [{}])[0].get("id", "")
                if not channel_id:
                    continue
            channels[artist_id] = {"id": channel_id, "name": name}
            uploads = "UU" + channel_id[2:]
            data = api.get("playlistItems", {"part": "snippet,contentDetails", "playlistId": uploads, "maxResults": 50})
            for item in (data or {}).get("items") or []:
                vid = (item.get("contentDetails") or {}).get("videoId")
                snippet = item.get("snippet") or {}
                if vid:
                    wanted[vid] = {"artistId": artist_id, "title": snippet.get("title", ""), "published": (item.get("contentDetails") or {}).get("videoPublishedAt") or snippet.get("publishedAt", "")}
        for vid, info in music_video_links().items():
            wanted.setdefault(vid, {"artistId": info["artistId"], "title": "", "published": ""})["song"] = info["song"]
        # Keep tracking videos seen before (their growth matters most), newest first.
        for vid, entry in videos.items():
            wanted.setdefault(vid, {"artistId": entry.get("a", ""), "title": entry.get("t", ""), "published": entry.get("p", "")})
        ids = list(wanted)
        for start in range(0, len(ids), 50):
            chunk = ids[start:start + 50]
            data = api.get("videos", {"part": "statistics,snippet,contentDetails", "id": ",".join(chunk), "maxResults": 50})
            for item in (data or {}).get("items") or []:
                vid = item["id"]
                stats = item.get("statistics") or {}
                snippet = item.get("snippet") or {}
                info = wanted[vid]
                entry = videos.get(vid, {"h": []})
                title = snippet.get("title") or info.get("title", "")
                entry.update({"t": title, "a": info.get("artistId", ""), "p": snippet.get("publishedAt") or info.get("published", ""),
                              "k": classify(title), "ch": snippet.get("channelTitle", ""), "d": (item.get("contentDetails") or {}).get("duration", "")})
                if info.get("song"):
                    entry["s"] = info["song"]
                if "viewCount" in stats:
                    entry["h"] = add_point(entry.get("h", []), today, int(stats["viewCount"]), int(stats["likeCount"]) if "likeCount" in stats else None)
                videos[vid] = entry
    except (RuntimeError, URLError, HTTPError, TimeoutError) as error:
        print(f"YouTube: stopped early ({error}); keeping what was fetched")
    if api.skipped:
        print(f"YouTube: requests skipped by reason: {api.skipped}")
    result = {"generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "source": "YouTube Data API v3 (official channels)",
              "quotaUsed": api.units, "channels": channels, "videos": videos}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    return {"videos": len(videos), "channels": len(channels), "units": api.units}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-channels", type=int, default=None)
    args = parser.parse_args()
    key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not key:
        print("YouTube: no YOUTUBE_API_KEY secret; skipped (YouTube figures stay hidden)")
        return
    print("YouTube:", run(key, args.max_channels))


if __name__ == "__main__":
    main()
