# Seven Channels

A personal guide to the things you follow: sports, motorsports, K-pop, movies, anime, games, music, bowling, creators, politics, betting and live events.

**Open the app:** [siballin.github.io/Seven-Channels](https://siballin.github.io/Seven-Channels/)

## What’s here

- A Guide with your followed teams, artists, events and weekly schedule.
- Channel pages for browsing news, schedules, stats, releases and collections.
- Search across saved items and channel directories.
- Optional installable app, offline access and cross-device sync.

For the full channel-by-channel feature list, data sources, workflows and configuration notes, see the [project reference](docs/README-reference.md).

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

Pushes to `main` publish through [GitHub Pages Actions](.github/workflows/pages.yml). Scheduled refresh workflows update generated data separately; their schedules and manual-run options are documented in the [project reference](docs/README-reference.md).

## Tests

Run the focused checks that match the files you changed. Test commands and feature-specific notes are listed in the [project reference](docs/README-reference.md).
