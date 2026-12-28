# Seven Channels

A personal guide to the things you follow, hosted on GitHub Pages.

**Open the app:** [siballin.github.io/Seven-Channels](https://siballin.github.io/Seven-Channels/)

## Channels

- **Guide** — A home screen for followed teams, artists, events, weekly plans and recent activity.
- **Sports** — Scores, schedules, standings, stats and player pages for pro and college leagues.
- **Motorsports** — Calendars, live sessions, results and standings for F1, NASCAR, IMSA and WEC.
- **Betting** — Track bets, odds and performance over time.
- **K-Pop** — Artist and idol profiles, releases, comebacks, charts, news and your library.
- **Movies & TV** — Browse titles, track your watchlist and log ratings.
- **Anime** — Explore anime and manga, follow your list and browse staff and voice actors.
- **Video Games** — Follow games, releases, platforms, news and your play log.
- **Politics** — Political news, elected officials and election maps.
- **Bowling** — Record sessions, track stats and manage your ball arsenal.
- **Music Lab** — Explore artists, releases, songs, credits and producer connections.
- **Creator Studio** — Plan videos, maintain ideas and track a publishing calendar.
- **Live Events** — Save concerts and events, track plans and keep a journal.

## Project map

- `index.html` — app shell and shared layout.
- `src/core/` — shared navigation, search, Guide and design system.
- `src/<channel>/` — channel views and styles.
- `data/` — generated channel data.
- `scripts/` — data builders and the Pages site build.
- `tests/` — focused Node and Python checks.
- `.github/workflows/` — publishing and scheduled data refreshes.

## Run locally

With Python 3 installed, start a static server from the repository root:

```sh
python -m http.server 8000
```

Then open [localhost:8000](http://localhost:8000). Some live lookups and scheduled data require network access or configured API credentials.

## Publish

Pushes to `main` publish through [GitHub Pages Actions](.github/workflows/pages.yml). Scheduled refresh workflows update generated data separately.

## Full project reference

For channel details, data sources, workflow schedules, setup and feature-specific notes, see the [full project reference](docs/README-reference.md).
