"""Tests for update_team_news.py with a canned Google News feed. Run: python3 scripts/test_update_team_news.py"""

from datetime import datetime, timezone
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_team_news as tn  # noqa: E402

FEED = b"""<?xml version="1.0"?><rss><channel>
<item><title>Embiid returns as Sixers beat Rockets - The Philadelphia Inquirer</title><link>https://news.google.com/rss/articles/a</link>
<pubDate>Sat, 28 Nov 2026 20:00:00 GMT</pubDate><source url="https://www.inquirer.com">The Philadelphia Inquirer</source></item>
<item><title>Embiid returns as Sixers beat Rockets - Yahoo Sports</title><link>https://news.google.com/rss/articles/b</link>
<pubDate>Sat, 28 Nov 2026 19:00:00 GMT</pubDate><source url="https://sports.yahoo.com">Yahoo Sports</source></item>
<item><title>Maxey's breakout season - Liberty Ballers</title><link>https://news.google.com/rss/articles/c</link>
<pubDate>Sun, 29 Nov 2026 08:00:00 GMT</pubDate><source url="https://www.libertyballers.com">Liberty Ballers</source></item>
<item><title>Old story - Somewhere</title><link>https://news.google.com/rss/articles/d</link><pubDate>Mon, 01 Sep 2026 08:00:00 GMT</pubDate><source>Somewhere</source></item>
<item><title>Not a Google link - X</title><link>https://example.com/x</link><pubDate>Sun, 29 Nov 2026 08:00:00 GMT</pubDate><source>X</source></item>
</channel></rss>"""


def fetcher(url):
    if "site.api.espn.com" in url:
        return b'{"sports":[{"leagues":[{"teams":[{"team":{"id":"20","displayName":"Philadelphia 76ers","abbreviation":"PHI"}}]}]}]}'
    assert "news.google.com/rss/search" in url and "%22Philadelphia+76ers%22+NBA" in url, url
    return FEED


def main():
    now = datetime(2026, 11, 30, tzinfo=timezone.utc)
    teams = tn.build_league("nba", fetcher, now=now, log=lambda *args: None)
    items = teams["20"]
    assert [item["title"] for item in items] == ["Maxey's breakout season", "Embiid returns as Sixers beat Rockets"], items  # newest first, duplicate and old dropped
    assert items[0]["source"] == "Liberty Ballers" and items[1]["source"] == "The Philadelphia Inquirer", items
    assert items[0]["url"] == "https://news.google.com/rss/articles/c" and items[0]["published"] == "2026-11-29T08:00:00+00:00"
    print("update_team_news tests passed")


if __name__ == "__main__":
    main()
