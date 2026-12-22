# Seven Channels

A personal guide app hosted as a static site on GitHub Pages.

The interface uses Bricolage Grotesque for display headings and Instrument Sans for text and numbers. Fonts are loaded from Google Fonts with system fallbacks and `font-display: swap`.

## Project layout

- `index.html`: the app shell. It loads the shared scripts up front and each channel's scripts on first visit (the `lazyScripts` map).
- `sw.js` and `manifest.webmanifest`: offline support and app install. They stay at the root so the service worker covers the whole site.
- `src/<channel>/`: each channel's scripts and stylesheet. The channels are `sports`, `ufc`, `motorsports`, `bowling`, `betting`, `live`, `kpop`, `movies`, `games`, `anime`, `politics`, `music-lab` and `creator`.
- `src/core/`: what every channel shares: the design system (`design.css`), search, notifications, the Guide home screen, This week, Year in review, channel news, and the shared music and gear clients.
- Other folders:
  - `data/`: generated JSON.
  - `scripts/`: the Python data builders and `build_site.py`.
  - `tests/`: Node tests for the scripts in `src/`.
  - `assets/`, `docs/`, `supabase/`.

The rest of this README names files without their folder, e.g. `sports-college.js` is `src/sports/sports-college.js`.

## Publish with GitHub Pages

The `main` branch workflow in `.github/workflows/pages.yml` publishes the repository root. In GitHub, open **Settings → Pages**, choose **GitHub Actions** as the build and deployment source, and wait for the workflow to finish. The site URL is:

https://siballin.github.io/Seven-Channels/

GitHub Actions separates publishing from data collection. Each workflow can also be run manually from the Actions tab on `main`.

- **Publish Seven Channels** (`pages.yml`) runs on pushes to `main`. It restores saved data, builds the site and deploys to Pages. It never calls a data provider.
- **Refresh channel data** (`channel-refresh.yml`) runs at 05:15 and 17:40 UTC. News, games, sports and guide jobs run in parallel. The 17:40 run can spend odds credits. Manual runs require the **Fetch paid odds** checkbox to do so.
- **Refresh slow data** (`data-refresh.yml`) starts at 03:20 UTC. Music, anime and games research run in parallel. Music Lab follows the music database to avoid overlapping MusicBrainz requests.

Each refresh requests a publish of the latest `main` when finished. Code pushes can replace an older publish while refresh jobs continue. A push that changes a data builder takes effect on its next refresh.

The channel jobs save generated files by group. When a group cache is missing, `scripts/site_snapshots.py` reads only that group's public data from the last successful main Pages archive. Hand-edited files and private response caches stay separate. Run `python scripts/test_site_snapshots.py` to test snapshot recovery.


### Speed

The published copy is minified: the Pages workflow runs `scripts/build_site.py`, which copies the site into `_site/` and minifies every script plus the inline script and styles in `index.html` with esbuild (top-level names are kept, since the scripts share globals). Source files in the repository stay readable, and a file that can't be minified is published unchanged. The Politics, Music Lab, Creator Studio and Live Events views and the Year in review page load their scripts on first visit, then in the background once the page is idle.
## This week (Guide)

The Guide opens with the next seven days across channels, grouped by day: concerts you're planning or have tickets for (Live Events), league nights from the bowling league tracker, planned uploads (Creator Studio), K-pop releases from artists you follow (KPOP OFFICIAL calendar plus the MusicBrainz extras), game releases (your favorites first, then up to five more) and US movie releases from Wikidata. Days with nothing on them are skipped. `this-week.js` reads each channel's saved data, so nothing new is stored.

## Year in review

`#wrapped` (or `#wrapped/2025` for an earlier year; linked from the Guide) sums up a year from what you've logged: concerts from the Live Events journal (best show, most-seen artist, ticket spend), bowling average, high game and series and the first-half vs second-half trend, movies, anime, games and K-Pop moved to the finished column (top rated first), Music Lab producers followed and ratings, the settled-bet record with units and ROI, and published Creator Studio uploads. **Copy summary** puts a short text version on the clipboard. Tests: `node tests/year-in-review.test.js`.

## Search

The **Search** button in the header (or press `/` or Ctrl+K anywhere) searches your saved items in every channel, bowling sessions, balls and leagues, the concert journal, Live Events plans and followed artists, your Music Lab library and lists, Creator Studio videos, ideas and calendar, plus the Music Lab producer catalog and every headline in the news rows. Every word has to match; accents are ignored. Arrow keys move through results and Enter opens one. Tests: `node tests/search.test.js`.

## Notifications

## Design

The site uses the "Signal" design, laid out like a programme guide. Every channel owns one colour: red for Sports, teal for Video Games, pink for K-Pop and so on. That colour marks the channel's things everywhere: its icon in the sidebar, the channel number badge next to its title, the selected tabs and filters, the thin rule under the header and its blocks in This week. Everything else stays in neutral ink on a cool grey canvas (white tiles), or on deep navy in dark mode. Headings are set in Bricolage Grotesque and text and numbers in Instrument Sans; each channel's own stylesheet uses the same two faces. On wide screens the channels sit in an icon sidebar under a seven-colour-bar mark. On phones the sidebar becomes a bottom tab bar (Home, Channels, Search, Settings), and Channels opens a sheet of colour-coded channel tiles. Colour theme, colours, YouTube key, account and dark mode are in **Settings**. The look lives in `design.css`, loaded after the page's own styles. It restyles the site through the existing colour variables, so the theme picker and dark switch keep working. The first visit after the redesign switches you to the new "Signal" theme once.

**This week** is a programme guide. It has a row for each channel with something on and a column for each of the next seven days, with today highlighted. Each item is a block in its channel's colour. A bar above it shows how the week splits across channels. On phones it becomes a day-by-day agenda in the same colours. **Every channel** gives each channel a tile with its number, its three summary lines and a signal meter: one bar for each line that has something in it.

**The Guide is a home screen** (`home-screen.js`): a greeting and a grid of widgets built from what you follow and log:
- your teams' games today (live score first);
- the next race;
- the game you're playing and your play time;
- price alerts;
- your esports teams' next match;
- your next concert;
- your bowling average trend;
- the next gaming showcase;
- K-pop releases this week.

**Sports charts** (`sports-viz.js`, drawn only from ESPN's feeds):
- Every score card has a coloured edge for each team and a small chart of points per period, with away teams above the line and home teams below; whoever won the period is solid.
- The featured game shows the same chart at full size with the numbers and Q1–Q4 / OT labels.
- Standings rows have a win-percentage bar.
- Game leaders have bars sized against the day's top value.
- Below the scores, the page splits into a main column (news, upcoming games, injuries, other leagues) and a side column (standings, power index, leaders).

Tests: `node tests/sports-viz.test.js`.

A widget with nothing to show stays out of the way. **Edit widgets** lets you hide, re-add and reorder them; the layout is remembered on this device. Below the widgets: This week, Year in review, **All channels** (a tile per channel with its three summary lines) and the top headlines.

## Install as an app

Seven Channels can be installed like an app (it's a progressive web app). On Android, and in Chrome or Edge on a computer, press **Install app** in the header. On iPhone or iPad, open the site in Safari, tap **Share**, then **Add to Home Screen**; the Install app button shows these steps. Installed, it opens full screen from its own icon. A long press on the icon jumps straight to the Guide, Sports scores, Motorsports or K-Pop, on phones that support shortcuts.

- **Offline:** the service worker (`sw.js`) saves the page, its scripts and the data files you've opened. Without a connection, the site still opens and shows your saved lists and the last copy of each data file, with an **Offline** badge in the header. Live scores and other live lookups need a connection. Online, it always loads the newest version first, so a new deploy shows up straight away.
- **Notifications:** on iPhone and iPad, notifications only work in the installed app (iOS 16.4 or later). Alerts go through the service worker, and tapping one opens the app at the right page.
- **Files:** the manifest is `manifest.webmanifest`, and `pwa.js` handles the install button, the offline badge and notification taps. `scripts/make_app_icons.py` draws the icons in `assets/app/`. `scripts/build_site.py` stamps `sw.js` with a version for each deploy, plus the list of files to save when it installs.

Turn on **🔔 Notifications** in the Guide's This week panel to get browser alerts while Seven Channels is open in a tab (there's no server sending push messages): newly announced shows for artists you follow in Live Events (Ticketmaster key required; limited to your area when a location is set; the first check only records what's already on sale), K-pop releases out today from followed artists, favorite game releases out today, and today's concerts, league night and planned uploads. It checks a minute after the page loads, then every 30 minutes and whenever you come back to the tab. Each alert is sent once, at most five at a time. Some mobile browsers only allow notifications from installed apps. Tests: `node tests/notifications.test.js`.

## K-pop idol directory

`#kpop/idols` (the **Idol directory** card on the K-Pop channel) is a searchable database of K-pop idols and groups:

- **Directory:** search by English name, Hangul or group; filter by agency, group debut decade, birth month and status; birthdays in the next week.
- **Idol profiles** (`#kpop/idol/Q…`): photo, Hangul and birth name, birthday and age, birthplace, nationality, height, positions, MBTI, occupations, debut, agency, groups with years, links, the Wikipedia introduction, upcoming releases from the KPOP OFFICIAL calendar, discography from MusicBrainz (each release opens its credits in Music Lab) and bandmates.
- **Group profiles** (`#kpop/group/Q…`): debut, fandom, agency history, sub-units, current and former members, a lineup-over-time chart, bio, upcoming releases, tour dates (with your Ticketmaster key) and discography. **Follow** uses your existing K-pop follows.
- Birthdays of idols in groups you follow show in **This week** and, if you turn them on, in notifications. Idols are also in **Search**.

**Data.** `scripts/build_idols.py` builds `data/idols/` from Wikidata (facts, CC0), English Wikipedia (introductions, CC BY-SA 4.0, credited on each page) and Wikimedia Commons (photos, with author and license). It runs in the channel refresh workflow once a week, or at the next refresh when `data/idols/overrides.json` changes, and keeps the last good data if a source fails. Profiles are split into 64 files so a page only loads what it needs. Content is limited to public career facts.

**Positions and MBTI.** Open sources rarely have these, so they come from fan wikis, newest source winning:
1. the Namu Wiki database dump of March 2021 (`data/idols/namu-positions.json`, made once by the **Import Namu Wiki dump** workflow; run it again by hand from the Actions tab after the directory grows);
2. Kpop Wiki (Fandom, CC BY-SA): MBTI stated in each idol's trivia, checked every week; the page must have the same birth date;
3. live Namu Wiki pages (`data/idols/namu-live.json`). Namu Wiki refuses GitHub's servers, so run this on your computer from the repository folder, then commit and push the file:
   ```
   python3 scripts/fetch_namu_live.py                  # up to 150 idols, newest groups first, 4 s apart
   python3 scripts/fetch_namu_live.py --group IVE --group XG
   python3 scripts/fetch_namu_live.py --refresh         # re-check idols that already have positions
   ```
   It needs only Python 3, skips pages it checked in the last 30 days, saves as it goes and stops politely if Namu Wiki starts limiting requests.

Namu Wiki is CC BY-NC-SA 2.0 KR (credit, non-commercial, share-alike), so keep the site non-commercial while these fields are in it. Each profile links the source of its positions and MBTI; your own edits replace them.

**Adding and fixing info.** Open sources rarely have positions, MBTI or fandom names. Add them two ways:
- On any profile, **Add info or fix something** saves your edit to your account (it syncs between devices) and shows it right away, marked “your edit”.
- To publish edits for everyone, use **Copy as overrides** at the bottom of the directory and paste the entries into `data/idols/overrides.json`, keyed by Wikidata id (`Q…`) or by English name. Any field there replaces the source value.

Tests: `python3 scripts/test_build_idols.py`, `python3 scripts/test_namu_parse.py` and `node tests/idols-data.test.js`.

## Motorsports

Channel 03 covers **F1, NASCAR, IMSA and WEC** (`#motorsports`, `#motorsports/<f1|nascar|imsa|wec>`, `#motorsports/<series>/<round>`):

- **Overview:** each series' next race with a countdown in your time zone, the last winner and the championship leader (or champion once a season ends). During an F1 or NASCAR session, ESPN's live running order appears at the top and refreshes every 30 seconds.
- **Series pages:** the full calendar (the next round shows every session in your time zone; finished rounds show the winner), and standings: F1 drivers and constructors; NASCAR drivers for the Cup, O'Reilly Auto Parts and Truck series (with wins, top 5s and top 10s); IMSA GTP, LMP2, GTD Pro and GTD drivers; WEC Hypercar and LMGT3 drivers.
- **Rounds:** F1 race and sprint classification (grid, laps, time, points, fastest lap); NASCAR full finishing order (start, laps led, status, points) with stage winners, cautions, lead changes and margin; IMSA and WEC class winners with their drivers.
- **Track maps** come from each circuit's Wikipedia infobox (Wikimedia Commons diagrams), cached in `data/motorsports/tracks.json`: shown on every round and as a thumbnail on the next race. Sports-car series get the road course where a track has several layouts (Daytona's Sports Car Course for IMSA, the tri-oval for NASCAR).
- **Team logos** come from each team's Wikipedia article (its lead image when that's a logo, else the infobox logo), cached in `data/motorsports/logos.json`; teams without one show their flag.
- **Driver headshots** come from each driver's Wikipedia article (its lead photo, only when the article describes a racing driver; "<name> (racing driver)" is tried when the plain name is a disambiguation page), cached in `data/motorsports/headshots.json` and shown as a round avatar next to the name in results, standings and the overview.
- **Flags** show each driver's country (images from flagcdn.com): F1 from Jolpica's nationality, NASCAR from each driver's home country in the results feed, IMSA and WEC from the flag beside each name on Wikipedia, and the live order from ESPN. `scripts/countries.py` maps codes, country names and nationalities to two-letter country codes.
- Race weekends show in the Guide's Motorsports row and in **This week**, and race days can trigger a notification.

- **Charts** (`motorsports-viz.js`):
  - **Season strip.** Each series has one with a tile per round, coloured by the winning team (F1) or the winner's make (MotoGP, NASCAR, and IMSA/WEC by the make in the winning team's name). A wins-by-team bar sits under it.
  - **Championship race.** F1 and MotoGP get a line chart of the top five's points after each round, adding race and sprint points. The totals match the published standings.
  - **Overview cards.** Each leads with the next race's countdown or the champion, then the season strip and the top five's points.
  - **Calendar.** Earlier finished rounds fold into **Earlier rounds**.
  - **Tests.** `node tests/motorsports-viz.test.js`.

**Data.** `scripts/update_motorsports.py` runs in the channel refresh workflow and writes `data/motorsports/`: F1 from the Jolpica F1 API (the open successor to Ergast), NASCAR from NASCAR's public feeds (times converted from US Eastern), IMSA and WEC from their Wikipedia season articles (CC BY-SA 4.0; the timing sites don't offer a usable index). A series that fails keeps its previous file, and finished NASCAR races aren't refetched. News comes from The Race, RACER, Motorsport.com, Autosport, Formula 1, Sportscar365 and Jayski. Tests: `python3 scripts/test_update_motorsports.py`.

## College sports

The Sports channel's college tabs are **College football**, **Men's college basketball** and **Women's college basketball**. Each has a switcher under its scoreboard:

- **College football:** Scores · CFP bracket · Bowl games · Rankings · Standings. During December and January the tab opens on the bracket.
  - **CFP bracket.** The 12-team College Football Playoff, placed by the committee's seeds. Seeds 1–4 have byes; 5 v 12, 6 v 11, 7 v 10 and 8 v 9 play on campus; quarterfinals are at the named bowls. Unplayed games read "Winner of …". Scores, TV and the champion fill in as games finish; select a game for its box score.
  - **Bowl games.** Every postseason game by day, with ranks, records, kickoff in your time zone, TV, location and the final score. Playoff games carry a CFP badge. Filters cover upcoming, final, CFP only and conference, and bowls involving teams you follow come first.
- **Basketball, men's and women's:** Scores · Rankings · Standings · Conferences · Players.
  - **Conferences.** One card per conference with its leader and ranked teams. Buttons open the conference's standings or filter the scoreboard to its games.
  - **Players.** The player database, with profiles, game logs and season stats.
  - **Team pages and leaders.** Team pages and the league leaders page work as for the other leagues.
- **In every college tab:**
  - **Rankings.** The AP and coaches polls, plus the CFP rankings for football, with movement from last week, first-place votes and points.
  - **Standings.** By conference: conference record, overall record, a win-percentage bar and streak, with AP ranks. Divisions, such as football's Sun Belt, are merged into one table and tagged.
- **Pages.** Each section is also a page: `#sports/<cfb|cbb|wcbb>/<bracket|bowls|rankings|standings|conferences>`.

**Data.** Everything comes from ESPN's public site API:
- **Postseason scoreboard:** `seasontype=3`, for the season year.
- **`rankings`:** includes the CFP's "Seedings" list, which places the bracket.
- **`standings`:** one child per conference.

**Player directory.** `scripts/build_league_players.py` now also builds `data/players/cbb.json` and `wcbb.json`, covering every Division I roster. Until the nightly build has published them, the directory reads only ranked and followed teams' rosters.

**Tests.** `node tests/sports-college.test.js` runs on ESPN responses saved in `tests/fixtures/espn-college/`.

## NBA player database

`#sports/players` (the **NBA player database** card on the Sports channel) covers every player with regular-season stats on ESPN:

- **Players:** search by name or college; filter by team, position, era and active or retired; sort by career points, per-game averages, games or most recent.
- **Player pages** (`#sports/players/<ESPN id>`): photo, position, team, born, height and weight, college, draft, every team; career averages and totals; where they rank all-time in the database; a points/rebounds/assists chart by season; and a season-by-season table (per game or totals, traded seasons split by team, career highs highlighted).
- **All-time leaders** (`#sports/players/records`): career totals, career per-game (400+ games) and best single seasons (58+ games).
- **Compare** (`#sports/players/compare/<id>,<id>`): up to three players side by side, with points per game by season of career.

**Data.** `scripts/build_nba_players.py` finds players in ESPN's season stats lists (complete from 1996-97, partial through the 1980s) and fetches each one's bio and full career from ESPN, which can reach back before the lists (Michael Jordan from 1984-85). It writes `data/nba/index.json`, `records.json` and 64 profile shards. Retired players are fetched once and kept; players from the last two seasons refresh weekly in the channel refresh workflow. Players who retired before the 1980s aren't in ESPN's lists; add their ESPN ids to `data/nba/extra-players.json` (`{"players": [{"id": "…", "name": "…"}]}`) to include them if ESPN has their stats. Tests: `python3 scripts/test_build_nba_players.py`.

**Headshots for older players.** ESPN has no photo for many retired players. `scripts/build_nba_headshots.py` uses Wikidata to link each one's ESPN id to an NBA.com id and uses NBA.com's official headshot when there is one; otherwise it uses a free photo: the player's Wikidata image, their English Wikipedia article's free lead image, or a photo from their Commons category, credited with its author and license on the profile. When Wikimedia rate-limits the credit lookup, the Wikidata photo is linked directly and credited through its Commons page until a later refresh fills in the details. It writes `data/nba/headshots.json`. It refreshes NBA.com and Wikidata photos monthly; `--force` also tries the slower Wikipedia and Commons-category lookups for every player. Tests: `python3 scripts/test_build_nba_headshots.py`.

## Movies and Anime

Movies and Anime have a hub above your list (`media-hub.js`) with three tabs:

- **Your stats:** what you've finished, are watching and plan to watch, your average rating, time watched (movie runtimes, or anime episodes at about 24 minutes each), top genres, top directors (movies) or formats (anime), titles by decade, and your highest rated.
- **Release calendar / Airing schedule:** Movies shows US releases from two weeks ago to about two months out, from Wikidata release dates for films with an English Wikipedia article, with Wikipedia posters; titles in your list are marked. Anime shows this week's airing schedule from AniList, day by day, with shows in your list highlighted (and an option to show only those), plus next season's most anticipated premieres.
- **Where to watch:** Anime lists the official streaming services AniList has for each title in your list (Crunchyroll, Netflix, HIDIVE and so on) and when the next episode airs. For movies there's no free service for streaming availability, so each title on your watchlist links to its JustWatch and Reelgood search, which list where it's streaming, renting and buying.


**Film diary.** It is a poster wall, one per year, with the year's film count and average rating. Each poster carries the date you watched it, your rating and a rewatch mark, with Edit and Delete underneath; phones show three posters a row.

## Video Games hub

The Video Games channel (`#games…`, `games-*.js`, `games.css`) is built on the IGDB catalog (`scripts/update_game_catalog.py` → `data/games-catalog/`: games, companies, engines, franchises, events, platforms, popularity and compact filter data) and a research layer (`scripts/build_games_research.py` → `data/games-research/`), refreshed by the channel and slow data workflows respectively.

- **Sections:** Overview (customisable bento: continue playing, trending, coming soon, recommendations, wishlist prices, backlog picks, headlines, patch notes, developer and soundtrack spotlights, hidden gems, On This Day), Discover (reasons from shared studios, series, engines and credited people; categories with their rules; What should I play tonight?; compare), Database (filters by platform, genre, theme, perspective, mode, developer, publisher, engine, time to beat, critic score, type and your library; grid, poster wall, list and table; companies, franchises, engines, people), My Library, Releases, Guides, Performance Lab, Deals, Achievements, Music, Statistics, News and History.
- **Game pages:** art-derived colours with genre presets, overview, reception (each source on its own scale), my progress (playthroughs), technical (PCGamingWiki), deals, achievements, soundtrack, credits, franchise orders, guides, media, Steam player counts, Speedrun.com leaderboards and genre tools.
- **Your data:** existing entries, sessions, hours, price alerts, top 10, release favourites and Steam import keep working (the classic list is under My Library → Classic list). New statuses (Playing, Backlog, Wishlist, On Hold, Replaying, Completed, 100%, Dropped) go in `entry.gameStatus`. Ownership, purchases, playthroughs, reviews, lists and tiers, checklists, achievements, benchmarks, settings profiles, sim-racing laps and setups, collection, screenshots, mods and spoiler settings live in `games-state.js`; hardware in the shared `gear-state.js` (meant for a future Tech & Gear channel). Both sync with your account.
- **Sources:** IGDB (Twitch secrets), Wikidata (credits, soundtracks, adaptations; CC0), PCGamingWiki page data (CC BY-NC-SA, attributed), Steam Web API (player counts — Steam only — and patch announcements; your library via `STEAM_API_KEY`), CheapShark (PC prices in USD, US region; history from our daily snapshots), Speedrun.com (live), Game Pass public lists, Game Informer's schedule, the existing news and esports feeds.
- **Not available, so not shown:** measured benchmarks other than your own runs; Metacritic/OpenCritic/HowLongToBeat/ProtonDB data (linked instead; IGDB's critic score and time to beat are labelled as IGDB's); PlayStation/Xbox/Nintendo account data (manual tracking); copyrighted walkthroughs and proprietary maps (your own checklists and markers); sports-game rosters and franchise item databases (tables you fill in from `data/games-curated/templates/modules.json`). Recommended or chronological play orders appear only when cited in `data/games-curated/play-orders.json`.

## Anime hub

The Anime channel (`#anime…`, `anime-*.js`, `anime.css`) is built on a daily AniList snapshot (`scripts/build_anime.py` → `data/anime/`), with live AniList, AnimeThemes and TMDB for anything the snapshot doesn't hold.

- **Sections:** Overview (trending, continue watching, airing next, this season, recommendations with reasons, hidden gems, films, manga, On This Day), Discover (picks explained by shared directors, composers, writers, studios and AniList tags; transparent categories; mood quiz; roulette; compare), Seasonal (any season, grouped into new series, sequels, films, ONAs, OVAs and shorts, plus season comparison), Schedule (week, today, agenda and calendar views in your time zone, countdowns, `.ics` export and episode alerts), Database and Manga (filters, poster/list/table views), Studios & Staff (studios, staff, voice actors, characters, creative network, Sakuga lab), Music (AnimeThemes openings and endings, artists, composers), Statistics, History, News (feeds, trailers, gallery, where to watch) and My Library.
- **Title pages:** synopsis with spoiler spans hidden, tags (spoiler tags hidden), your review with category scores, episodes (AniList streaming episodes and airing times, TMDB episode titles and credits when Wikidata links a TMDB record; details past your progress are hidden), characters with voice actors by language, staff grouped by role, music, franchise orders, AniList statistics, trailer, artwork and regional providers (TMDB / JustWatch).
- **Your data:** existing anime entries are kept; the tracker adds Watching, Completed, Plan to Watch, On Hold, Dropped and Rewatching (`entry.animeStatus`, with the older status kept). Extras — dates, rewatches, priority, notes, episode diary and ratings, reviews, manga reading, favourites, lists and tier lists, collection, challenges and spoiler settings — live in `anime-state.js` and sync with your account. Anime films linked to TMDB use the Movies record, so a rating in either channel is the same rating.
- **Imports and exports:** a public AniList list by username, or a MyAnimeList XML export (read in the browser), matched by AniList/MAL id with a per-field conflict table; export as JSON, CSV or MyAnimeList XML.
- **Links to other channels:** theme artists and composers open Music Lab or K-pop when the MusicBrainz id or exact name matches; Music Lab profiles show an Anime work panel through Wikidata's MusicBrainz ↔ AniList staff link; game adaptations open Video Games (IGDB id); review ideas go to Creator Studio; anime concerts and conventions come from Live Events (your Ticketmaster key).
- **Viewing orders:** release order, main story (along AniList sequel links), everything, and alternative versions are computed from AniList relations. A recommended order appears only when `data/anime-curated/watch-orders.json` cites a source. How much of a manga an anime adapts isn't documented in these sources and isn't estimated.
- **Limits:** the snapshot holds AniList's ~5,000 most popular anime (AniList's page limit), about three years of seasons plus the next two, popular manga, and details for as many titles as each daily run's request budget allows (it grows over runs). Scores are AniList user averages. AniList's API is rate-limited and free for non-commercial use; no keys are needed.

## Sports leagues

The Sports scores page has tabs for the NBA, NFL, MLB, NHL, college football (FBS), college basketball (Division I men's), the Premier League, La Liga and MLS. NBA and NFL keep their full scoreboards; the other leagues share one (`sports-leagues.js`) built on ESPN's public scoreboard data: every game for the chosen day with logos, records, rankings, live status and TV network, plus a period-by-period box score, game leaders and a link to the full game on ESPN. Live games refresh every 10 seconds like the NBA and NFL, the side widgets (standings, news, leaders, featured matchup) follow the selected league, and the last league you opened is remembered on this device. The NFL standings widget can show a whole conference (ordered by playoff seed) or any of its four divisions, with records including ties, and starts on the division of an NFL team you follow.

**Team following** works in every league: tap ☆ under a team on any game card to follow it. Followed teams' games move to the top of the list and get a highlighted edge, the featured matchup prefers them, and they're starred in the standings. **My teams** shows the selected league's teams with their record and that day's game. It also lists teams you follow in other leagues, and tapping one switches to that league. Follows are saved on this device and sync to your account; NBA teams you already followed carry over.


**Logos & Uniforms** (team page tab):
- **Current logos:** the team's current logo set from ESPN (primary, on dark backgrounds, scoreboard).
- **Logo & uniform history (SportsLogos.Net):** every primary, alternate, jersey, wordmark and anniversary logo, and home, road and alternate uniforms, by season, including former names (Seattle SuperSonics, Washington Bullets…), with **All / Logos / Uniforms** filters. Source: Chris Creamer's [SportsLogos.Net](https://www.sportslogos.net). Their terms allow fair use and personal, non-commercial reference (no commercial rights; the logos belong to the teams and the NBA) and require a visible credit with a link back. The tab shows "Credit: Chris Creamer's SportsLogos.Net — https://www.sportslogos.net" and links every image to its SportsLogos.Net page. If the site ever becomes commercial (ads, sales), this section has to come off. `scripts/build_sportslogos.py` follows their robots.txt, waits between requests, refreshes every 30 days, and downloads each thumbnail once into the channel refresh workflow's cache, so the site serves its own copies instead of hotlinking.
- **Uniform gallery:** uniform drawings from Wikipedia's kit templates on Wikimedia Commons (the colored jersey and shorts patterns under Wikipedia's outlines). The current set comes from the team article's infobox, then past uniforms by season or era, newest first. Mostly 2016 onward, with some teams going back to the 1970s and 80s.
- **Logo gallery:** more logos from Wikimedia Commons, Wikipedia's free media library: the team's logo category plus files named after the team or its former names (New Orleans Jazz, Seattle SuperSonics, Washington Bullets…), oldest first, each with its license. Every team has at least one.
- **History:** the logo and uniform history from Wikipedia: the team's "Logos and uniforms of the …" article when one exists, otherwise the logo/uniform section of the team's article. It keeps the text, era headings, and logo and uniform images with captions. Each image links to its Wikipedia file page, where its license is. Long histories open with **Read the full history**.

`scripts/build_nba_team_history.py` builds `data/nba-team-history.json` every 30 days in the channel refresh workflow (`--force` rebuilds now). Wikipedia limits how many non-free team logos it can show, so some teams have text only.

### Premier League, La Liga and MLS

The soccer tabs have **Matches | Table | Stats**:
- **Matches:** a match centre for the selected game: score and form, a timeline (goals with assists, cards, substitutions), match stats (possession, shots, on target, corners, passes, tackles, saves, fouls, cards), lineups drawn in formation with substitutions, player headshots (where ESPN has one; otherwise the shirt number) and match ratings, each club's last five results in all competitions, and the part of the table around both clubs.
- **Table:** the full table (P W D L GF GA GD Pts) with qualification and relegation zones, last-five form, and home-only or away-only tables worked out from this season's results. MLS shows each conference or all clubs together (the Supporters' Shield race).
- **Stats:** top scorers, assists and goals + assists from ESPN; club numbers worked out from results (most goals, fewest conceded, clean sheets, failed to score, unbeaten runs, biggest wins) and league averages.

**Match ratings** are this site's own estimate, because FotMob and SofaScore ratings have no open API. A rating starts at 6.4 and is worked out from ESPN's per-player match stats: goals, assists, shots and shots on target, saves, goals conceded while on the pitch (clean sheets count for keepers and defenders), cards, fouls, offsides and the result. Substitutes' scores are pulled toward 6.4. Ratings are colour-coded (under 6 red, 6–6.9 orange, 7–7.9 green, 8+ blue), ★ marks the best of the match, and they update during live games. Hovering over a player shows their numbers.

The side table orders clubs by the league's ranking and shows points and goal difference; the leaders widget shows season top scorers. `soccer.js`; ESPN responses saved in `tests/fixtures/espn-soccer/` for testing.
## Video Games

**My games** (`#games`) is your game log. Add a game by searching the catalog as you type; picking a result fills in its cover, platforms, release date, genres, critic score and time to beat. Then record your platform, hours played, a rating out of 10, and when you started or finished. Games you add without a catalog match keep whatever you type. Games are listed under Playing, Backlog and Finished, and the backlog can be sorted by shortest to beat or highest critic score. A dashboard totals what you're playing, your backlog with estimated hours, games finished this year, hours played and your average rating. Game entries are saved in the browser and sync to your account like other entries.

**Check price** on a playing or backlog game looks up current PC store prices on [CheapShark](https://www.cheapshark.com/), with the best deal, its discount and the lowest price on record; console prices aren't covered. The sidebar lists the Epic Games Store's current and upcoming free games, recent trailers from PlayStation, Xbox, Nintendo of America, IGN and GameSpot, and gaming news from IGN, GameSpot and Polygon, refreshed daily by `scripts/update_games_sidebar.py`. Each part refreshes on its own and keeps its last items if a source fails.

**What should I play next?** picks a game from your backlog. Filter by how long you have (time to beat), your mood (matched to genres) and platform; it favors well-reviewed games and games that have waited longest. **Start playing** moves the pick to Playing, and **Another pick** skips it.

**Play sessions:** **Log session** on a game you're playing records the date, minutes and a note, and adds the time to its hours. The **Play time** panel shows this week's hours, your daily streak, the most-played game this month and a chart of the last 8 weeks. Year in review adds your hours and most-played games.

**Price alerts:** set a target price on a backlog or playing game. While the site is open, it checks CheapShark's PC store prices about twice a day, and the card shows the last price seen. With notifications on (Guide → This week), you get an alert when the price drops to your target or below.

**Clip ideas** on a game you're playing adds a "clips and highlights" idea to Creator Studio, linked back to the game.

**Game pages** (`#games/game/<IGDB id>`; click a game's title): cover, developer and publisher, critic and player scores, time to beat, platforms, the summary, a trailer (it loads only when you press play), screenshots, store links, the best PC price, similar games, and your own status, hours and rank. You can add the game from its page. The details come from IGDB in the game catalog, which is rebuilt on each channel refresh.

**Discover** (`#games/discover`):
- **Showcases & events:** upcoming shows and award nights, such as The Game Awards, Summer Game Fest and Gamescom, with a countdown. They come from Wikipedia's "<year> in video games" Major events table. They also appear in This week, and as notifications on the day.
- **Free to keep:** Epic's weekly free games, plus giveaways on Steam, GOG, itch.io, mobile and more from [GamerPower](https://www.gamerpower.com/), filterable by store.
- **Xbox Game Pass:** Recently added, Coming soon and Leaving soon from Xbox's public Game Pass catalog (US), marked Console or PC, with **+ Backlog**. PlayStation Plus doesn't publish its catalog in a way the site can read.

These are refreshed daily by `scripts/update_games_sidebar.py` into `data/games-sidebar.json`.

**Steam:** with `STEAM_API_KEY` and `STEAM_ID` as repository secrets (`STEAM_ID` can be the 17-digit SteamID64, a profile URL or a custom profile name), `scripts/update_steam.py` builds `data/steam.json` on each channel refresh. Your profile's game details must be public. The file is published with the site but not kept in git, so anyone who opens it can see your games, hours and achievements, as on a public Steam profile.

The **Steam** panel on My games shows:
- games owned, total hours and never-played games;
- recently played games, with achievement progress;
- your rarest unlocked achievements.

**Import from Steam** lists the Steam games not yet in My games, each with a status picker. Shortcuts set recently played games to Playing, never-played games to Backlog and games played 20h+ to Finished. Imported games are linked to Steam, so their hours update from Steam each day without lowering hours you logged yourself. Their cards and game pages show achievement progress, and they get a cover and details when the name matches the catalog.

**Esports** (`#games/esports`): League of Legends and Counter-Strike 2 matches from [PandaScore](https://pandascore.co), via `PANDASCORE_KEY` and `scripts/update_esports.py`, refreshed twice a day:
- **Live now**, **Upcoming** (by day, next 10 days) and **Results** (last 7 days), with team logos, scores and stream links.
- Big events only by default; tick **Include smaller events** for the rest.
- Follow teams with ☆ to put their matches first and see them in This week. With game notifications on, you also get a match-day alert.
- Because the data refreshes once a day, scores during a match can be behind; use the stream link for live action.

**My top 10** (`#games/top`): rank your favorite games by dragging or with the arrows. **Start from my ratings** fills it from your highest-rated games, and **Copy list** puts it on the clipboard. Ranks are saved on the game entries, so they sync like the rest of your games.

**Release calendar** (`#games/releases`) shows Game Informer's release schedules for last year, this year and next year, refreshed daily into `data/game-releases.json`, including available box art. Filter by platform, search titles, and star games to follow them. Starred games appear under **Upcoming favorites** with a countdown, and stay listed under **Released favorites** after they come out, even once that year's schedule leaves the calendar. Favorites are saved on this device.

The catalog, critic scores and time to beat come from [IGDB](https://www.igdb.com/). `scripts/update_game_catalog.py` builds `data/games-catalog/` during the scheduled channel refresh from games with enough ratings, critic reviews or pre-release interest, split into a search index and detail files so the page only downloads what it needs. It needs a Twitch developer application: register one at the [Twitch developer console](https://dev.twitch.tv/console) (OAuth redirect URL `http://localhost`, category Website Integration, confidential client), then add its Client ID and Client Secret as repository secrets named `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`. Until then the catalog is skipped and games are added by hand. Critic scores are IGDB's average of external critic reviews; time-to-beat figures come from IGDB player submissions.

Run `python3 -m unittest discover -s scripts -p 'test_update_games.py'` to test the Video Games collectors.

The K-Pop channel includes a monthly release calendar sourced live from [KPOP OFFICIAL](https://kpopofficial.com/kpop-comebacks/). Select a day to see its listed releases, available album covers and artist/teaser images, and links to their source pages. Images may be unavailable until announced. Click an artist image or "View artist discography" to see that artist's listed releases, newest first, in the same section. Click any album title or cover to open its track list in a panel that slides in from the right (Escape or Close dismisses it); unreleased albums may not have a track list yet. Older releases are pulled from Apple Music by exact artist-name match, so they can overlap with the listed ones or be missing for some artists. Dates are as listed by the source, can change, and may not cover every release; an internet connection is required.

For a faster initial view, the channel refresh workflow generates a current-month K-pop preview each day. The calendar displays a recent preview while checking for live updates; if you are interacting with the calendar, use "Show updates" to apply changes without interrupting you. Other months are loaded live and reused for up to five minutes while the calendar remains open. If the preview is missing or more than 48 hours old, the calendar loads live instead. Game release data uses normal browser caching, so repeat visits can avoid downloading it again when the cached response is still fresh.

On desktop, the K-pop calendar and discography search sit between two sidebars; on smaller screens they stack. Search KPOP OFFICIAL's artist records in **Your favorites** to follow or unfollow groups and solo artists. Favorites are saved locally and sync across signed-in devices. **Upcoming comebacks** shows dated releases for those artists from the current and next two calendar months when available; the displayed coverage and refresh time identify the snapshot used. The discovery panel links to Soompi's music news and recent music videos from 1theK's official YouTube feed. Its artist ranking counts dated releases in the calendar month, not popularity or chart performance. These sidebar feeds and calendar summaries are refreshed during the daily Pages deployment; if a refresh fails, the last available snapshot remains labeled with its refresh time. Source coverage and dates can be incomplete or change.

The featured release uses that same sidebar snapshot, prioritizing upcoming releases by followed artists and otherwise showing the next dated release. Images are loaded from the original release, Soompi article metadata, YouTube thumbnails, or Wikipedia artist images when available; missing artwork is shown as a neutral placeholder. The dashboard follows the site-wide theme and reduced-motion preferences.

## Reddit shortcuts

The K-Pop, Sports, Anime, Movies, and Video Games channels link to r/kpop, r/nba, r/anime, r/movies, and r/gaming by default. Enter another subreddit and select **Set** to change the link; **Remember on this device** saves that channel's selection in local browser storage. The shortcut opens Reddit directly and does not require Reddit API credentials or server setup.

The Sports channel's NBA and NFL scoreboards include game detail tabs for team stats, box scores, play-by-play, game flow, and YouTube highlights. Availability depends on ESPN's game data; highlights require a YouTube API key in the site's settings.

NBA featured player cards also show regular-season rebounds, assists, blocks and steals per game, plus shooting percentages for the game's season when ESPN provides them. Season averages are cached in memory for five minutes and may differ from the game-specific statistic shown on the card.

On the main Sports page, the featured matchup, selected-day upcoming games, and game leaders reuse the active scoreboard response. The featured matchup prioritizes followed NBA teams, then live, upcoming, and completed games. The matchup panel and injury report use the selected game's existing ESPN summary; pregame statistics are labeled separately from in-game statistics. Game leaders are ESPN's per-team game leaders for the selected date, so ties or players who were not a team's reported leader may be omitted. Upcoming games cover the selected scoreboard date, not a separate future schedule.

The compact standings and news use ESPN's NBA or NFL feeds, cached in memory for ten minutes. The standings link opens the existing NBA standings page or ESPN's NFL standings. The existing NBA team-follow controls and saved preferences are reused; NFL team following is not currently supported. Live scoreboards refresh every 30 seconds while Sports is visible; otherwise they refresh every five minutes. MLB, NHL, soccer, projected lineups, and statistics not provided by the existing NBA/NFL data are not displayed.

The full NBA standings page shows both conferences in separate groups within one sortable table, with home, away, division, conference, recent-game, streak, and scoring figures. Sorting applies within each conference, record columns sort by win percentage, and games behind is relative to each conference. Its optional advanced view loads ESPN regular-season team statistics on demand and calculates effective field goal percentage and true shooting percentage from season totals; unavailable team data can be retried.

Select a player portrait to open their profile and season statistics. NFL profiles include a category selector and historical regular-season stats, including team splits where available.

NBA standings, scorecards, and game details link to team pages at `#sports/nba/teams/<team-slug>`. The team pages use ESPN standings, roster, regular-season statistics, schedules and news; they include the team's full conference standings, player profile links and links back to a game's scoreboard details. The next-opponent card links to the opponent's team and ESPN's reported scoring leader when available. Team and player responses are cached in memory for five minutes. Team colors are accents only; the site's appearance settings remain in control of the theme.

The team stats view computes eFG%, true shooting percentage, turnover percentage and free throw rate from ESPN's season totals, with formulas shown on the page. Possession-based ratings, pace, opponent rebound percentage, league-wide rankings and averages, and game-window or home/away stat filters are not yet available in the team view. The depth tab groups players by ESPN roster position and does not imply a starter or depth order. Roster injury availability depends on the roster feed and is not a complete official injury report; team comparisons are not predictions.

## Politics

Politics displays the latest eight House and Senate roll-call votes from the House Clerk and Senate, with official timestamps, member votes and party breakdowns. Current seated party counts and vacancies come from the Clerk's voting-district list and the Senate's current member list, independently timestamped. Senate committee hearings are listed when published; links to the official House and Senate floor calendars are provided. The threshold calculator is illustrative.

The channel refresh workflow refreshes each source independently and restores the most recent snapshot from the GitHub Actions cache. A failed source retains its previous data and timestamp when a cache is available; data older than 48 hours is marked stale. On a first run with no successful snapshot, the affected section is unavailable. The cache is subject to GitHub's retention and eviction policies.

To enable Bill Watch, add a repository Actions secret named `CONGRESS_GOV_API_KEY` from Congress.gov. The key is sent only to Congress.gov during the workflow and is not included in the published snapshot. Bill Watch searches the latest 20 published bill records, not the entire Congress.gov catalog. Saved bills remain on the device even after they leave the snapshot. Full text and further details are linked on Congress.gov rather than embedded.

### Political news

The Politics overview has a **Political news** feed (next to Today in Politics, with This Week below them) with recent headlines from The Hill, Politico, Punchbowl News, Roll Call and Axios, newest first, with a filter for each outlet. `scripts/update_politics_news.py` reads each outlet's public RSS feed when the site is published and keeps the last 7 days (up to 15 stories per outlet). The Hill comes from its Senate, House, Administration and Campaign feeds; Axios has no politics-only feed, so its main feed is narrowed to political headlines; Punchbowl News items are its newsletter editions, titled with each edition's lead story. The feed has its own row at the top of the overview, above Today in Politics and This Week. Each story shows its picture (from the feed, or the share image on the article page for outlets whose feeds have none) and each outlet its site icon; stories without a picture, such as those found through Google News, show the outlet's icon instead. Only headlines, times, short summaries and picture links are saved, and every story links to the outlet (some need a subscription). If an outlet's feed fails, its earlier stories are kept and the feed says so. Run `python3 -m unittest scripts/test_update_politics_news.py` to test it.

### Members of Congress

**Overview visuals** (`politics-viz.js`):
- **Balance of Power.** Each chamber's seats are shown as a bar: Democrats from the left, Republicans from the right, independents and hatched vacancies between. A line marks the seats needed for a majority of the full chamber (218 of 435, 51 of 100).
- **Congress Scoreboard.** Every roll call gets a Yea/Nay/Not voting split bar, and a selected vote shows how each party voted as a bar per party. Votes use green and slate rather than red and blue, which mean parties on this page.
- **Tests.** `node tests/politics-viz.test.js`.

The **Members of Congress** tab (`#politics/members`) lists every senator, representative and delegate. Search by name or state, and filter by chamber, party and committee. **Your delegation** shows your state's senators and your representative; pick your district (or look it up with your ZIP code on house.gov), and the choice is saved on this device only. Each member has a shareable profile at `#politics/members/<Bioguide ID>` with:

- Party, state or district, leadership roles, the year they entered Congress, and when the seat is next up for election.
- Washington office, phone, website, contact form, and social media accounts.
- Committee and subcommittee assignments, with chair, vice chair and ranking member roles. A House ranking member is the minority party's top-ranked member of the committee.
- A voting record for up to the 50 most recent roll calls in their chamber this session: votes cast and missed, and how often they voted with the Republican and Democratic majorities. This is a recent sample, not a full career record.
- Sponsored and cosponsored bill totals and their 5 most recent sponsored bills, linked to Congress.gov.

`scripts/update_congress_members.py` builds `data/congress-members.json` during the scheduled channel refresh. Members, offices, committees and votes come from the House Clerk and Senate.gov; terms, leadership roles and bills come from the Congress.gov API using the `CONGRESS_GOV_API_KEY` secret (each member's bills are refreshed weekly and terms monthly, spread so each daily run updates about a seventh of members); photos come from the Biographical Directory of the U.S. Congress. Social media accounts are the one non-government source: the volunteer-maintained [@unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) list, matched by Bioguide ID. Each source refreshes independently and keeps its last data if a refresh fails. Without the API key, terms and bills keep their last saved values. Run `python3 -m unittest discover -s scripts -p 'test_update_congress_members.py'` to test the parsers.

### Election maps

The **Election maps** tab (`#politics/elections/<president|senate|house>/<year>`) maps presidential results by state for 1980–2024 and midterm results for 1982–2026: Senate races by state and House races by congressional district, drawn with the district lines used in that election. Use the slider or arrows to step through the years. States and districts are colored by winner and shaded by margin; select one, or use the results table under the map, for candidates, votes and margins. House maps can zoom to a state. Presidential years show electoral and popular votes, including split electoral votes and faithless electors. Midterm years show each chamber's party balance before and after the election (from the Senate Historical Office and the House Office of the Historian) and the Senate seats that changed party.

Historical results come from the MIT Election Data and Science Lab's datasets, which a university research lab compiles from official state results (president and Senate, 1976–2024; House, 1976–2018), and the FEC's official 2022 House results. District lines for 1982–2014 come from the UCLA congressional district boundaries project (Lewis, DeVine, Pitcher and Martis); lines for 2018, 2022 and 2026 and the state outlines come from the U.S. Census Bureau. `scripts/build_election_maps.py` built `data/elections/` from these sources once; it needs Node.js for mapshaper and is rerun only to change the historical data. It checks every year's electoral votes against the official totals. Where the House source data lists a winner's party incorrectly or not at all, the build corrects it from Congress.gov's member records, but not for members who later switched parties.

Known gaps: the 1982–1990 maps have no boundary for New York's 33rd District (its result is in the table), and Senate party changes are measured against each seat's previous election, with appointments, odd-year specials and party switches added from the Senate Historical Office.

**2026 results are preliminary.** No official or academic compilation exists until states certify, so `scripts/update_election_2026.py` reads Wikipedia's 2026 House and Senate election articles during the scheduled channel refresh. The page labels these results as preliminary, credits Wikipedia (CC BY-SA 4.0), and shows races not yet called. Many called races have no vote shares on Wikipedia yet; those use the middle shade. If Wikipedia can't be read, the last saved results stay. Run `python3 -m unittest discover -s scripts -p 'test_build_election_maps.py'` to test the parsers.

The optional editorial list is `data/politics-stories.json`: an array of objects with `title`, `date`, `source`, `url`, `what`, `affected`, and `next`. Only sourced, dated stories with all three context fields are displayed. The file starts empty; the site does not generate editorial claims.

**Governor races:** the **Governor** tab maps every midterm-year governor race since 1982 (36 states each year): winner, margin and every candidate's vote share, the incumbent before the election, and governorships that changed party. Results come from the race summary table in Wikipedia's "<year> United States gubernatorial elections" articles (CC BY-SA 4.0), built by `scripts/build_governors.py` into `data/elections/governors.json`; historical years are committed, and years still being counted are refreshed on each channel refresh. States that elect governors in odd years (New Jersey, Virginia, Kentucky, Louisiana, Mississippi) aren't part of these years. The midterm summary and All midterms view include governorships gained or lost by the president's party.

**Midterm detail:** every midterm's House and Senate page opens with a "midterm at a glance" box: the sitting president and party, how many House and Senate seats the president's party gained or lost, House votes by party with the margin and the swing since the previous midterm, and the Senate seats that changed party (special elections marked). **All midterms** (`#politics/elections/midterms`) compares every midterm since 1982 side by side, with charts of the president's party's House and Senate seat changes and a table of results. Everything comes from the same result files as the maps (`scripts/build_midterm_summary.py` writes `data/elections/midterm-summary.json` on each channel refresh). House votes are summed from district results, so they're the votes counted in this data rather than an official national popular vote (some states don't report votes for unopposed candidates). 2026 stays marked preliminary: House seats are those called so far and Senate changes come from seats that flipped.

## Bowling

Bowling (`#bowling`) opens the personal Bowling Lab overview. News is in News & Releases rather than above the dashboard. Sessions (`#bowling/log`) is the league-night log. Each session defaults to today's local date and three games; you can change the date, add or remove games for practice or tournaments, and record an optional league, bowling center, session type (League, Practice, Tournament), starting ball and notes. The League menu lists the leagues set up in League tracker; a new session starts with the league that bowls on today's weekday (or your last session's league), and choosing a league fills in its center. Scores must be whole numbers from 0 to 300; leave unfinished games blank. Add any number of adjustments to a game, each with an optional ball switch, a move or release change, and what happened afterward.

The arsenal stores each ball's name, layout, surface and notes as free text (for example `5 × 4.5 × 3.5` or `4000 grit + polish`). Black Venom, Motiv Nebula and C300 Pulse are offered as optional quick-add entries. Retire a ball to move it below active balls in the session form; sessions keep the ball name, layout and surface recorded that night even after the ball is edited or retired.

**Visuals** (`bowling-viz.js`):
- **Every game this season.** A heatmap on the dashboard with a column per session (the latest 20) and a row per game. Each cell is shaded by how far the score was above (orange) or below (slate) your average, and each row's own average sits at its end.
- **Frame strips.** Each game tracked in the Score tracker shows its ten frames on its History card: strikes solid, spares tinted, splits outlined. The full scoresheets are behind one toggle.
- **History length.** History shows the latest six sessions, with **Show all** for the rest (filters always show every match).
- **Tests.** `node tests/bowling-viz.test.js`.

The dashboard's average, games bowled and high game are calculated across individual scored games, so sessions with different game counts are weighted correctly. The series trend chart and high series only include three-game sessions with all three games scored. History is newest first and can be filtered by session type, by any ball used (starting ball or switch), and by text in notes and adjustments.

### Score tracker

**Score tracker** (`#bowling/scorer`) scores a game frame by frame as you bowl. For each throw, tap the pins left standing (or press 1–9 and 0 for the 10 pin) and record it; no pins selected records a strike on a full rack or a spare on the second ball, and **Gutter**/**Missed** records a ball that hit nothing. The scoresheet shows marks, circled splits and running totals, with the highest score still possible. **Undo last throw** steps back, and the game in progress is kept on this device until you finish it. **Bowling for** picks a league from the League tracker (it starts on tonight's league), practice or a tournament, and the tracker shows that day's games and series total as you go. Each finished game saves to that day's session for the league, creating it with the league and center the first time, so games 1, 2 and 3 land in one series; **Score games** on a League tracker card opens the tracker set to that league. You can also save a game to a recent session, filling its first unscored game. Games sync with the rest of your bowling data. **Strike ball** and **Spare ball** (picked from your arsenal) are recorded with each throw from then on, so switching balls mid-game is captured and marked on the scoresheet; the spare ball defaults to your strike ball. Turn on **Track pocket hits** to mark each first ball as a pocket hit or a miss. It's optional per throw, and skipped throws don't count toward carry. Tracked games show their scoresheet in History, and the **Spares and leaves** panel adds up strike rate, spare conversion, single-pin and split conversion, first-ball average and your most common leaves. Tracked totals are read-only in the session form. History → Full scoresheets → Correct scorecard edits standing-pin lists, validates the complete ten-frame game, recalculates the score and retains ball/pocket/shot metadata for unchanged deliveries.

### Stats

**Stats** (`#bowling/stats`) breaks down your scores, filtered by time (all time, last 10 sessions, last 90 days or this year), session type and league. From every scored game it shows your average, high game and series, 200+ games, consistency (how far games typically land from your average), each night's average with a 5-night average, your average by game number, and how many games fell in each score range. Games kept in the Score tracker add strike and spare rates (and a chart of both by night), open frames per game, clean games, doubles, single-pin and split conversion, how often each pin is left after the first ball and how often you pick it up, and your most common leaves. **By ball** compares your balls: games, average, strike rate, pins per first ball, carry (strikes out of pocket hits) and most common leaves, plus spare conversion, single pins, 10 pins and 7 pins for each ball you shot spares with. Throw-level numbers come from Score tracker games with a ball picked; averages also count League night games under the ball you started with or switched to. Balls with under 5 games or 10 spare chances are flagged. Arsenal cards show each ball's average, strike, carry and spare rates. Every chart has a data table. Run `node tests/bowling-stats.test.js` to test the calculations.


**League tracker** (`#bowling/leagues`) is where you set up each league once: its name, bowling center, night, start time, season dates and team. Each league card shows its average, weeks bowled, high game and high series, tracked-game strike and spare rates, and a week-by-week table of scores. **Log a session** opens League night with that league selected. Renaming a league updates the name on past sessions; archiving one at the end of a season hides it from the League menu while its sessions keep it. Leagues sync with the rest of your bowling data.

### Ball database and release calendar

**Ball database** (`#bowling/balls`) lets you search balls from Storm, Roto Grip, 900 Global, Brunswick, Hammer, Ebonite, Track, Radical, DV8, Columbia 300 and Motiv released since January 2020. Filter by brand, cover type (solid, pearl, hybrid, urethane, polyester), symmetric or asymmetric core, and release year. Each ball shows its RG and differential, plus intermediate differential when the core is asymmetric. Specs are for one weight, shown with the numbers: 15 lb where the manufacturer lists it, and 16 lb for Storm, Roto Grip and 900 Global, whose pages list only 16 lb. Add a ball to your arsenal from the database, or use **Find specs** on an arsenal ball to link it. Linked specs are copied to the arsenal entry and sync with it. A ball added from the database starts with its factory finish as its surface.

**Release calendar** (`#bowling/releases`) shows release dates by month with a brand filter, alongside upcoming and recent releases. Manufacturers usually announce balls a few weeks ahead, so the calendar mostly covers recent releases.

`scripts/update_bowling_balls.py` builds `data/bowling-balls.json` from manufacturer websites: Storm's ball feed and product pages (which cover Roto Grip and 900 Global; just-announced balls are found through the links on Storm's ball catalog and home page, since they reach the feed later), the Brunswick, Radical and DV8 product sitemaps and pages, the Hammer, Ebonite, Track and Columbia 300 store product feeds and pages, and Motiv's ball catalog (current and retired balls) and ball pages, which give each ball's exact release date and specs for every weight. If Motiv's site can't be read, that refresh falls back to Bowling.com's Motiv listing, which is labeled as retailer data and gives release months rather than exact days. The channel refresh workflow refreshes it daily and keeps the last copy in the GitHub Actions cache. Each run fetches only new or changed pages, waits between requests (10 seconds on Storm's site, as its robots.txt asks, and 3 seconds on Motiv's site and Bowling.com), and caps fetching at 40 minutes per run. A brand that can't be refreshed keeps its last data and is labeled on the page.

Manufacturer listings can be incomplete. Storm's feed covers mostly 2023 and later, so older Storm, Roto Grip and 900 Global balls may be missing. Feed entries whose product page no longer exists keep their release date but have no specs and link to Storm's ball catalog. Balls whose manufacturer page doesn't list numbers, such as many spare balls, show dashes. Run `python3 -m unittest discover -s scripts -p 'test_update_bowling_balls.py'` to test the parsers.

Bowling logic lives in `bowling.js`. Sessions and arsenal entries are stored in browser storage and, when signed in, sync as part of the account state. Each session and ball has a stable ID and edit time; edits merge per record (the newest edit wins) and deleted sessions are remembered, so another device's stale copy does not bring them back.


### Bowling Lab

- **Overview** (`#bowling`): scoring summary, tonight's league, recent set, active arsenal, shortcuts and backup tools. Existing frame strip, heatmap, session and score functions remain available.
- **Profile & Video** (`#bowling/profile`): editable handedness, approach, delivery style, PAP, speed, RPM, axis rotation and tilt. The video calculator uses entered footage FPS, elapsed frames and traveled distance for average speed, and rotation frames/revolutions for RPM. A local clip can be opened and stepped using browser seeking; mark release/impact and rotation start/end to fill the calculator. No video is uploaded; variable-frame-rate and browser seeking limit exact accuracy. Measurement history is stored and charted.
- **Arsenal** (`#bowling/arsenal`): observed 0–10 read, shape and relative strength ratings plotted with catalog ball images where available; user-defined roles, inventory status, weight, purchase date and notes. These are observations, not physics predictions. Maintenance history tracks resurfacing, layout/drilling, cleaning and extraction; counts are separate for tracked and inferred ball use after the service date. Compare recorded strike rates before/after the latest surface service; same-day shots are excluded. Today's service can update the current surface/layout without changing older shot snapshots.
- **Compare** (`#bowling/compare`): select up to four catalog balls with the same available listed spec weight. Includes RG, differentials, core, coverstock, finish, roles and personal rates where available. Missing same-weight specs remain missing; no values are converted or invented.
- **Lane Lab** (`#bowling/lane`): interactive 39-board lane diagram (board 1 on the right from the approach), setup, laydown, arrow and breakpoint markers, optional oil length/pattern/condition, lane pair/side, speed, RPM, ball, reaction, move and notes. Save and edit manual observations and overlay up to six mapped shots by date. Manual lane observations are not scoring data.
- **Live Bowling** (`#bowling/scorer`): optional advanced shot fields can be expanded without changing ordinary pin-based scoring. Lane/line context carries forward; reaction, adjustment and notes clear after each delivery. Each selected ball is snapshotted with its actual saved layout and surface. In-progress games remain device-local until saved, and saved games sync with the account.
- **Analytics** (`#bowling/stats`): center and custom date filters, all game numbers, explicitly recorded pocket/carry rates, flat/ringing 10 tags, non-split spares, unconverted pins and a counterfactual spare-point estimate (frames 1–9, keeping the next first ball fixed), actual first-ball rate by game/frame and recorded lane/condition/pattern/surface, immediate before/after ball changes, and league season/center scoring. Counts and small-sample warnings are shown; missing context is never filled by assumption. A switch comparison is descriptive, not causal.
- **Leagues** (`#bowling/leagues`): optional handicap base, percentage and entering average; estimated handicap-adjusted totals use the specified entering average or averages from prior logged dates, with a nonnegative handicap. Actual league rules may differ.
- **Coach** (`#bowling/coach`): transparent symptom-based suggestions with your profile and equipment roles and matching shot sample; practice drills with attempts, successes and notes. It is not an AI or predictive motion model.
- **Backup and import** on Overview: full JSON exports the Bowling state; score-only CSV exports date, session ID, type, league, center, game and score. Import missing JSON records (retains current data) or CSV sessions without overwriting existing sessions. CSV must contain `date,game,score` with optional `session_id,type,league,center`. Import is merge-based, not a destructive exact restore.

Bowling Lab fields are additive to the existing Bowling storage format. The six new record collections merge independently by stable ID and timestamp; deleted journal entries carry tombstones. Old records without these fields still work. Refresh older open tabs after deploying so they understand the new fields. Data stays in browser storage unless the account sync is enabled. Run `node tests/bowling-lab.test.js`, `node tests/bowling-stats.test.js` and `node tests/bowling-viz.test.js` for the Bowling tests.

## Music Lab

Music Lab (`#music`) is a research space for producers, songwriters and the credits behind songs, plus a personal listening library.

- **Dashboard** (`#music`): a featured producer or songwriter (rotating daily), recently released albums with documented credits, featured collaborations (pairs who share the most credited recordings), recently explored pages, people you follow, and saved albums and discoveries. The search box on every Music Lab page searches songs, albums, artists and credited people.
- **Producers & songwriters** (`#music/people`, `#music/person/<MusicBrainz artist ID>`): profiles with aliases, photo and biography when Wikidata links them, a per-role credit summary, and a chronological discography of credited songs filterable by role, performing artist, year and title. Roles are kept distinct: songwriting (writer, lyricist), composition, production, vocal production, arrangement, engineering, programming, performance and remix. Any MusicBrainz artist can be opened; people outside the tracked list load live, and **Load song details** fetches their songs' artists, dates and albums on request.
- **Collaboration network** (`#music/network/<ID>`): an ego graph of everyone who shares a credited recording with the selected person (performing artists, co-writers, co-producers, engineers), filterable by the person's role and by year, with zoom, pan, and a keyboard-accessible connection list. Selecting a connection lists the shared songs and links to profiles.
- **Song pages** (`#music/song/<recording ID>`): artwork, performing artists, release date, album, writers, composers, producers, arrangers, engineers and other credits, Spotify/Apple Music/YouTube links, and related songs that share a writer, producer or engineer.
- **Album pages** (`#music/album/<release ID>`, or `#music/group/<release-group ID>` to pick the main release): release details, the full track list with each track's credits, and your rating and review.
- **My library** (`#music/library`): 1–10 ratings, saved songs and albums, followed people, discoveries, listening notes and reviews, listening lists, and your credit additions.

### Data sources and accuracy

- **MusicBrainz** (CC0) is the backbone and supplies stable IDs for people, songs and albums. Writing credits come from the song's *work* (writer, lyricist, composer); production, arrangement, engineering and performance credits come from the *recording*. A composer is never shown as a producer. MusicBrainz has no vocal-production credit type.
- **Discogs** (official API) adds credits transcribed from album booklets and liner notes, including roles MusicBrainz lacks such as `Producer [Vocals]` (shown as vocal production) and per-track recording, mixing and mastering engineers. Releases are found through the Discogs links MusicBrainz stores on releases, release groups and people, not by searching names; tracks are matched by title within the release. Credits a tracked person has on Discogs releases MusicBrainz doesn't link appear on their profile as "Discogs only" rows linking to Discogs. Non-musical roles (A&R, management, art direction, legal) are dropped.
- **Genius** (official API) adds community-edited writer, producer and custom roles (vocal producer, mixing engineer…). A song is accepted only when its title and a performing artist match. Genius credits are labeled as community-edited.
- Every credit shows its source (MB, Discogs, Genius), and the profile and network have a Source filter. Versions of the same song (explicit and clean recordings, singles, vinyl pressings) are merged into one row per title and lead artist, and the collaboration network counts each shared song once. Discogs and Genius names are linked to a Music Lab profile only through a person's Discogs ID, a MusicBrainz credit on the same recording, or a tracked person's name or alias.
- **Cover Art Archive** supplies artwork; **Wikidata, Wikimedia Commons and Wikipedia** supply a photo (with its author and license) and biography when MusicBrainz links a Wikidata item. Otherwise the profile shows a short factual summary from the MusicBrainz record.
- **Apple's iTunes Search API** is used to find an Apple Music link for a song when MusicBrainz doesn't list one; only an exact title and artist match counts. Other listening links fall back to clearly labeled searches.
- Credit databases are incomplete. Missing roles show as "Not documented" rather than being guessed. On a song page you can add a missing credit with a required source link; additions are labeled **unverified**, kept apart from MusicBrainz data, and appear on the matching profile.

Optional repository secrets: `DISCOGS_TOKEN` (a Discogs personal access token from Settings → Developers; without it Discogs is read anonymously at 25 instead of 60 requests a minute) and `GENIUS_ACCESS_TOKEN` (a client access token from genius.com/api-clients; without it Genius credits aren't refreshed and the last saved ones stay). Both are used only by the build, never by the page. Discogs data is reused for 60 days and Genius data for 30; songs with no match are retried after 14 days.

`scripts/update_music_lab.py` builds `data/music-lab.json` during the daily slow data workflow for the people in `scripts/music_lab_people.json` (stable MusicBrainz IDs, chosen by checking each candidate's credits and links). It spaces MusicBrainz requests a second apart, retries busy (503) responses with backoff, stops at a request and time budget, and reuses song details fetched in the last 30 days, so each run only fetches new credits and a slice of stale ones. Add someone by appending their name and MusicBrainz artist ID. FVBII has no MusicBrainz record yet (the closest result, FVBIIAN, is a different artist), so the profile says so instead of borrowing a lookalike. In the browser, live lookups go through a queue of one request per second with retries and a seven-day local cache. No API keys are needed, and none are used in the page. Run `python3 -m unittest discover -s scripts -p 'test_*music_lab*.py'` to test the builder and the Discogs and Genius parsers.

Your library (ratings, saved items, follows, notes, lists, discoveries and credit additions) is stored in this browser and syncs through your Seven Channels account, merging per record so edits on different devices don't overwrite each other. Recently explored pages sync along with your next library change.

### Producer research

Music Lab opens on producer research: a producer search, recently researched and followed producers, recent releases by followed producers, recently added credits (labeled as additions to the catalog, not new music), unexplored tracks and saved lists.

- **Identities.** Every tracked producer, songwriter or team has a stable internal id in `scripts/music_lab_people.json` (e.g. `teddy-park`). MusicBrainz, Discogs, Genius and website IDs are optional mappings, so a missing MusicBrainz ID means incomplete coverage, not a missing profile. Profiles without one are built from Discogs and Genius links, the curated layer, and catalog credits that name them by name or alias, and say so.
- **Teams.** `kind` is `person`, `team` (production or songwriting team) or `group` (performing group). Unset kinds fall back to the MusicBrainz type.
- **Old links still work.** `#music/person/<MusicBrainz ID>` opens the same profile under `#music/person/<id>`.
- **Saved data is migrated.** Follows, notes, history, lists, corrections and observations saved under MusicBrainz IDs move to the stable id the first time the snapshot loads. Two records for the same person merge (newest edit wins; two different notes are both kept). The migration is safe to repeat, and it also runs on data synced from other devices.
- **Profiles** have tabs:
  - Overview: identity, aliases, credited-as names, team affiliations, database coverage, last refresh, main roles, frequent artists and collaborators.
  - Start here: curated picks, or a clearly labeled automatic selection from documented credits.
  - Credits: filter by role, performing artist, year range, source, release type and version. Shown as cards or a compact table, with a link that keeps the filters.
  - Career: documented credits by year, with an artist focus and sourced milestones. "Earliest credit in this catalog" is not "career began".
  - Interviews & breakdowns.
  - Notes: profile notes plus timestamped, tagged listening observations tied to songs, kept apart from credits.
- **Research tools** (`#music/research`), all linkable:
  - Artist → producers: contributors on an artist's songs, by role and years, with the songs behind each count.
  - Compare producers: shared songs with each one's role, plus shared artists, with an optional artist filter.
  - Shared producers: people credited with two artists, with supporting tracks.
  - Unexplored work: a followed producer's documented songs you haven't rated, noted or marked explored, with a Listening queue list.
- **Collaborations** (`#music/pair/<id>/<person>`): shared songs with both people's exact roles, dates and source links. Relationships are classed as co-production, co-writing, arrangement, engineering (mixing, mastering) or performance. The network has a relationship filter and an accessible table. Connections are described as shared documented credits, which don't by themselves show that two people worked together in a studio.
- **Credit evidence.** Each credit keeps its source link, source type, retrieval date, the credited-as name and the source's own wording. Production, songwriting, lyrics, composition, arrangement, vocal production, mixing and mastering are kept apart.
- **Versions and duplicates.** The same song from several databases or pressings (including remasters and explicit/clean edits) counts once, with its entries listed. Remixes, live, acoustic, instrumental and other-language versions are separate songs in the same version group, each with its own credits. Conflicting claims appear only when recorded as disputes; different roles are not conflicts. No confidence scores are shown.

#### Adding producers and curated data

- **Add a producer.** Add `{"name": "…"}` to `scripts/music_lab_people.json` (plus `mbid`, `discogs`, `genius`, `website`, `aliases`, `kind`, `note` when known). Then run `python3 scripts/music_lab_identity.py --add-ids`, which assigns the stable id and validates the file. Never change an existing id.
- **Add an external identity later.** Fill in `mbid`, `discogs` (artist number) or `genius` on the existing entry. The id stays the same, so saved data and links keep working.
- **Add a credit, representative track, interview, milestone or team affiliation.** Add it to `scripts/music_lab_curated.json` under the producer's id. The `_howto` block lists every field. Each credit needs the exact credited role, a category and a source with an `https://` URL (type, publisher, retrieval date and the original wording are optional). Representative tracks need a short note on why they're included. Interviews need a title and URL, with optional outlet or channel, date, timestamp and description. Entries missing a required field or a source are skipped by the build, never guessed at.
- **Record a dispute.** Add a top-level `disputes` entry with two sourced claims.
- **Run the tests:**
  - `python3 -m unittest scripts/test_update_music_lab.py scripts/test_music_lab_sources.py`
  - `node scripts/test_music_lab_data.js`

### K-Pop links

**K-pop-adjacent artists:** KPOP OFFICIAL doesn't cover every artist K-pop fans follow (XG is a Japanese group based in South Korea). Artists listed in `scripts/kpop_extra_artists.json` get their releases from MusicBrainz (`scripts/update_kpop_extra.py`, saved to `data/kpop-extra.json` on each channel refresh). They appear in the K-Pop release calendar and upcoming releases, labeled as added from MusicBrainz and linked to their credits in Music Lab, and show under your followed artists. XG is also a Music Lab profile (`scripts/music_lab_people.json`).

K-Pop release calendar entries have a **Credits** link: it opens the album in Music Lab when the snapshot has a matching album by that artist, and a Music Lab search (which includes MusicBrainz) otherwise. The MusicBrainz discography browser in K-Pop links each artist and album to Music Lab by its MusicBrainz ID. Music Lab doesn't duplicate the K-Pop release calendar.

## Creator Studio

Creator Studio (`#creator`) is a production headquarters for a YouTube channel. Everything you create is saved in this browser and syncs through your Seven Channels account, merging per record so edits on two devices don't overwrite each other.

- **Dashboard** (`#creator`): subscribers and total channel views (only from a connected channel or stats you enter), recent uploads, recent performance (views, views per day since publishing, engagement), the next 14 days of planned posts, videos awaiting editing, unpublished Shorts and approved clips, the idea backlog, and recent production activity.
- **Channel** (`#creator/channel`): connect your channel by @handle, URL or channel ID. Refreshing pulls the subscriber count (unless the channel hides it), total views, and your latest 50 uploads with titles, thumbnails, publish dates, durations, views, likes and comments, and records that day's totals as a snapshot. You can also enter totals by hand.
- **Video library** (`#creator/library`): every video with thumbnail, dates, length, views, likes, comments, engagement rate ((likes + comments) ÷ views), category, production status (Idea, Planned, Recorded, Editing, Ready, Published), notes and associated Shorts. Add, edit and delete records; search, filter by status, format and category, and sort. Imported uploads of 3 minutes or less start out marked as Shorts.
- **Clip workspace** (`#creator/clips`): import a YouTube link (or add any video by hand) and watch it in YouTube's official embedded player. Mark moments (M), set in and out points (I and O), trim clips by dragging their handles on the timeline or typing exact times, and use arrow keys on a selected handle (Shift for 5 s, Alt for 0.1 s). Each clip has a label (funny reaction, musical analysis, strong opinion, surprising moment, final verdict), a 1–5 potential rating, hook, title, caption, hashtags, notes, status and destination platform. Clicking a clip, moment, chapter or transcript line seeks the player. Chapters load from the video's description (with an API key) or can be pasted; transcripts are imported by pasting or opening an SRT, WebVTT or timestamped text file. **Export CSV** writes each clip's source URL, in and out points (time, seconds and timecode at 24/25/30/60 fps), title, label, status and notes for use as a cut list or marker reference in DaVinci Resolve. Creator Studio doesn't transcribe audio, analyze faces or video, or render video files. Videos whose owners block embedding show a link to YouTube instead, and times can be entered by hand.
- **Calendar** (`#creator/calendar`): month, week and list views of YouTube uploads, Shorts, TikToks, Instagram Reels and livestreams, color-coded by type with text labels. Ideas and library videos with a planned date appear dashed. Drag items to another day to reschedule (or use the date pickers in the list view), and mark posts as draft, scheduled or published.
- **Ideas** (`#creator/ideas`): title, category, description, priority, target platform, production status, notes, an associated music release or event, and a planned publishing date, with search, filters and sorting. An idea can become a planned video or be scheduled.
- **Analytics** (`#creator/analytics`): total views and subscribers over time, subscriber changes between snapshots, views by video, engagement rate, per-video views over time, Shorts vs long-form (median views) and best-performing categories. Charts only use recorded snapshots and refreshed counts; anything without enough data says so. YouTube's public API has no historical totals, so history starts when you connect or begin entering stats.

### APIs and setup

- **Public data** uses the YouTube Data API v3 with the key saved in the page's YouTube settings (the same browser-only key the Sports channel uses for highlights). It isn't synced or committed. Restrict it to the YouTube Data API v3 and your site's address in Google Cloud. A channel refresh uses about 3 quota units.
- **Private analytics** (watch time, retention, impressions, click-through rate) need the YouTube Analytics API with Google sign-in, which requires a server to keep the OAuth client secret and refresh token out of the static site. It isn't set up; [docs/creator-studio-oauth.md](docs/creator-studio-oauth.md) describes an optional Supabase Edge Function design. Until then these metrics are labeled unavailable.
- **Embedded playback** uses YouTube's IFrame Player API (`https://www.youtube.com/iframe_api`).
- Run `node tests/creator-studio.test.js` to test the time, transcript and chapter parsing, CSV export and sync merging.

### Connections to other channels

- **Music Lab**: song and album pages have **Reaction idea → Creator Studio**, which adds an idea linked back to that page. The idea form suggests albums and songs you've saved, rated or discovered in Music Lab.
- **K-Pop**: release calendar entries have **+ Idea**, which adds a comeback reaction idea linked to the release's Music Lab credits.
- **Live Events**: concerts you're planning to attend in Live Events (Interested through Attending) appear on the calendar page as vlog ideas, linked to their event pages.

These links are optional; Creator Studio works on its own.

## Live Events

Live Events (`#live`) helps you find concerts, follow artists' tours, plan trips and keep a journal of every show you've seen. Planner entries, journal entries and followed artists save in this browser and sync through your Seven Channels account, merging per record with deletions kept so they don't come back.

**Visuals** (`live-viz.js`):
- **Your concert years.** On the dashboard there's a row per year and a cell per month, with a dot for each show you've logged, shaded by your rating (5/10 pale to 10/10 dark), plus the year's shows, spend and average rating. Each dot opens that journal entry.
- **Favorite artists seen live.** Shows as bars, with your average rating.
- **Ticket stubs.** Journal entries are stubs with a date block and a ten-segment rating meter, and the full journal is grouped by year with each year's stats. Spend is totalled in the currency you used most that year.
- **Tests.** `node tests/live-viz.test.js`.

- **Dashboard** (`#live`): concerts attended, upcoming plans, artists followed, the artist you've seen most, a countdown to your next concert, upcoming shows from artists you follow, recently announced shows (ticket sales that opened in the last 3 weeks or haven't opened yet), shows near your saved location, your past concerts and favorite artists.
- **Discover** (`#live/discover`): search Ticketmaster by artist, city, country, date range and genre, and filter the results by venue. List and calendar views. Cancelled, postponed and rescheduled shows are labeled.
- **Default follows:** XG is followed for you the first time Live Events opens in a browser, by MusicBrainz ID. With a Ticketmaster key, it's linked to Ticketmaster automatically when exactly one Ticketmaster artist carries the same MusicBrainz ID; otherwise the artist page asks you to pick. Unfollowing it sticks.
- **Artists** (`#live/artists`): search for an artist, pick the right match (each candidate shows its genre, number of upcoming shows and MusicBrainz link), and follow it. Follows are stored with Ticketmaster and MusicBrainz IDs, not names. **Import from K-Pop** lists the artists you follow in the K-Pop channel; for each, **Find on Ticketmaster** shows candidates to choose from, so no artist is matched automatically by name. An artist page lists upcoming shows, flags newly announced tours and shows recent setlists.
- **Event pages** (`#live/event/<id>`): poster, date and local time, lineup with follow buttons, venue with a map, ticket link, a copyable link to the page, and your private plan. **Add to concert journal** fills a journal entry from the event.
- **Planner** (`#live/planner`): each event can be Interested, Planning, Ticket Purchased, Attending, Attended or Cancelled, with ticket price, extra expenses, currency, seat, travel, hotel, friends going and notes. Statuses are color-coded and labeled with text. Planner details are private and never appear on shared event pages.
- **Concert journal** (`#live/journal`): date, artist, venue, city, country, tour, seat, price, a 1–10 rating, favorite flag, notes, photo links, opening acts and the setlist. **Find this show on setlist.fm** imports the setlist for the artist and date from the snapshot; edited setlists are labeled as edited by you. Search and filter by year.
- **Map** (`#live/map`): your journal entries on an OpenStreetMap map, grouped by venue, filterable by year and country, with a list version. Entries only appear if they have coordinates from Ticketmaster or from a venue you picked in an OpenStreetMap search. Coordinates are never guessed, and the number of entries without a location is shown.
- **Settings** (`#live/settings`): Ticketmaster key, your location (searched on OpenStreetMap or from the browser, rounded to about 1 km), search radius and data source status.

### Data sources and setup

- **Ticketmaster Discovery API** for events, venues and artists. Get a free Consumer Key at [developer.ticketmaster.com](https://developer.ticketmaster.com/) (My Apps) and paste it in Live Events settings. It is saved only in this browser (not synced or committed) and is visible to anyone using the browser, so use a key just for this site. The free tier allows 5,000 calls a day and 5 a second; results are cached for 3 hours. Event data and ticket links come from Ticketmaster and are labeled.
- **setlist.fm** doesn't allow requests from browsers, so a GitHub Actions step (`scripts/update_setlists.py`) saves recent setlists to `data/setlists.json` on each channel refresh. Request an API key at [setlist.fm](https://www.setlist.fm/settings/api) (non-commercial use), add it as the `SETLISTFM_API_KEY` repository secret, and list artists by MusicBrainz ID in `scripts/live_events_artists.json` (each artist page has a line to copy). Without a key the file stays empty and the site says setlists aren't set up. Setlists link back to setlist.fm.
- **OpenStreetMap**: maps use Leaflet 1.9.4 with OpenStreetMap tiles, and venue and location searches use Nominatim (no more than one request a second, started only by you). Map data © OpenStreetMap contributors.
- Your location and planner never leave your browser except through your own sync account. Location searches send only the place name you type.
- Run `node tests/live-events.test.js` for setlist parsing, record validation and sync merging, and `python3 -m unittest scripts/test_update_setlists.py` for the setlist snapshot.

### Connections to other channels

- **K-Pop**: follows can be imported (matched by you on Ticketmaster, as above).
- **Creator Studio**: planned concerts appear as vlog ideas on the Creator Studio calendar page.

## News columns

Every channel has a news row at the top: cards with each story's picture, the outlet's icon, the headline and a short summary, filters by outlet, and **Show more**. That covers Sports, Betting, K-Pop, Movies, Anime, Video Games, Bowling, Music Lab, Creator Studio and Live Events, plus **Top headlines** from every channel on the Guide (Politics has its own row, described above). Pictures come from the feeds; for feeds without them, the share image on the article page is used (up to 150 pages per run, newest stories first, reusing pictures found on earlier runs). Stories found through Google News have no picture and show the outlet's icon instead.

| Channel | Outlets |
| --- | --- |
| Sports (More sports news) | The Athletic, CBS Sports, Yahoo Sports, Bleacher Report (alongside ESPN's NBA/NFL news) |
| K-Pop | Allkpop, The Korea Herald, Billboard K-Pop (alongside Soompi in the right sidebar) |
| Movies | Variety, Deadline, The Hollywood Reporter, IndieWire, Collider, /Film, Screen Rant, TheWrap, Letterboxd Journal |
| Anime | Anime News Network, Crunchyroll News, Anime Corner, MyAnimeList News |
| Bowling | PBA, Bowling This Month, USBC, Storm Bowling |
| Music Lab | Billboard, Pitchfork, Stereogum, Rolling Stone, NME, Consequence, The Fader, Complex, HotNewHipHop, Hypebeast |
| Live Events | Pollstar, Consequence, Billboard Touring, JamBase, Live Nation, Soompi (tour news) |
| Betting | Covers, Action Network, VSiN, The Lines, Legal Sports Report, Sports Handle |
| Creator Studio | YouTube Official Blog, Creator Insider, Tubefilter, The Verge, Social Media Today, TechCrunch, TikTok Newsroom, Instagram, Twitch Blog, Publish Press |

Video Games' news (in its own left column) comes from IGN, GameSpot, Polygon, Kotaku, VGC, PC Gamer and Eurogamer, and Politics' feed from The Hill, Politico, Punchbowl News, Roll Call, NPR, AP, NBC News, CNN, Semafor, NOTUS, Cook Political Report, Split Ticket, Silver Bulletin and Axios.

`scripts/update_channel_news.py` reads each outlet's public RSS or Atom feed when the site is published and saves the last 10 days to `data/channel-news.json` (up to 12 stories per outlet). Outlets without a usable feed of their own come from Google News results limited to their site. Broad feeds are narrowed to the topic (betting odds and picks, tour announcements, creator news). An outlet with nothing new in that window is listed as quiet rather than unavailable. The Guide takes the newest few headlines from each channel. Only headlines, times and short summaries are kept; every story opens on the outlet's site. Considered but left out: Bowlers Journal, Motiv, Bowling.com, Rap-Up and ESPN Betting (no working feed), Otaku USA (no recent posts), and Koreaboo and KpopStarz (mostly gossip). Run `python3 -m unittest scripts/test_update_channel_news.py` to test it.

## Glass appearance

The interface uses the existing theme, background, and accent settings to tint its glass surfaces. Shared `--glass-*` CSS tokens in `index.html` control opacity, blur, border highlights, shadows, radii, and animation timing. Major panels and navigation use standard glass, nested data surfaces use a subtler opaque treatment, and dialogs and custom menus use prominent glass. Browsers without backdrop-filter support receive opaque surfaces instead.

Pointer lighting is limited to selected interactive controls on fine-pointer devices and is disabled for reduced-motion preferences. Native select menus continue to use the browser's platform rendering.

## Movies database (TMDB)

The Movies channel has tabs for **Discover** (the default), **Movies**, **People**, **Diary**, **Watchlist**, **Lists** and **Statistics**, plus a search bar for movies, actors and directors with grouped results and keyboard navigation.

- **Routes:** `#movies` (Discover), `#movies/discover?genres=18&lang=ko&sort=vote_average.desc` (filters), `#movies/films`, `#movies/movie/<TMDB id>`, `#movies/person/<TMDB id>`, `#movies/people/actors` and `#movies/people/directors`, `#movies/search?q=…`, `#movies/diary`, `#movies/watchlist`, `#movies/lists` and `#movies/list/<id>`, `#movies/shared?d=…` (shared list), `#movies/stats` and `#movies/about`.
- **Movie pages:** backdrop, poster, titles, year, runtime, US certification, language, country, TMDB rating and votes, director, writers, cast with characters, key crew and the full crew, trailers, stills, US streaming (JustWatch through TMDB), the franchise in release order, recommended and similar films. Your controls are status, a 1–10 rating, favorite, diary viewings with reviews, and lists. Every person links to their page.
- **People pages:** biography, birth details, career timeline and the filmography split into acting, directing, writing, producing and other crew. It sorts by date, chronological order, rating, popularity or your rating, and filters to seen or unseen. Completion shows seen, remaining, percent and your favorite. You can rate seen titles in place or add unseen ones to your watchlist. Pages also show most popular, highest rated, upcoming, and frequent collaborators (co-stars and directors for actors; actors and crew for directors).
- **Discover:** filters for genre, years or decade, country, language, runtime, minimum rating and votes, popularity, director, actor, US streaming service and theatrical vs streaming. You can combine filters and sort the results. Rows show trending, popular, highly rated, hidden gems (rated 7.2+ by 150–3,000 voters and not currently popular), international cinema (Korean, Japanese, Hong Kong, French, Chinese-language, Indian, Spanish-language, Italian, German, Nordic), upcoming releases, discover by director or actor, and underrated films by decade.
- **Recommendations:** rule-based and explained. They start from movies you rated 8+ or marked as favorites, and each pick is labelled with its real connection: same director, TMDB recommendations ("Popular among fans of"), TMDB similar films, or your favorite genres. Seen movies are left out unless you include them.
- **Diary:** several viewings per movie, each with a date, rating, review (it can be marked as a spoiler), rewatch, format and notes. It filters by year, month, genre and rating, and exports to CSV.
- **Lists:** ranked or unranked, with descriptions and poster covers. Reorder by drag and drop or the arrow buttons. Share a list as a link that carries it in the address (nothing is uploaded), or export it as CSV or JSON.
- **Statistics:** watched this year and by month, average rating, rating distribution, runtime, rewatches, an activity heatmap, top genres, directors, actors, countries, languages and decades, and completion of your top directors' filmographies.

**Your data:** saved movies stay where they were, as Movies entries with status and rating. They're never rewritten. Diary, reviews, lists, favorites and TMDB links are stored as `movieLibrary` and synced with your account like the rest of the app.

Older Wikipedia/Wikidata entries are connected on the Watchlist tab. Only clear matches connect automatically: the same IMDb id, or exactly one film with the same title and year. Anything ambiguous waits for you to pick, search again, or skip. You can disconnect a link at any time.

**Data sources:** [TMDB](https://www.themoviedb.org), with streaming availability from JustWatch through TMDB. The release calendar and older entries use Wikidata and Wikipedia. This product uses the TMDB API but is not endorsed or certified by TMDB. TMDB's API is free for non-commercial use with attribution, and data isn't cached longer than its 6-month limit.

### Setting up TMDB

No TMDB credential is ever in the site or the repository.

1. Create a TMDB account and request an API key (Settings → API). Copy the **API Read Access Token**.
2. **Daily snapshot.** Add a repository secret `TMDB_TOKEN` (Settings → Secrets and variables → Actions). The channel refresh workflow then runs `scripts/build_movies.py`, which writes `data/movies/` (discovery rows, a pool of about 2,500 widely seen films, and the actor and director directories). Without live access, the site uses these files for Discover, the directories and offline search.
3. **Live pages, full search and filters.** Deploy the proxy in `supabase/functions/tmdb`:
   - `supabase secrets set TMDB_TOKEN=…`
   - `supabase functions deploy tmdb --no-verify-jwt`
   - Add a repository **variable** `TMDB_PROXY_URL` with the function URL (`https://<project>.supabase.co/functions/v1/tmdb`).

   The proxy only forwards read-only movie and person endpoints, and only for the site's origins (set `TMDB_ALLOWED_ORIGINS` to change them).
4. Alternatively, anyone can paste their own token under **Movies → About & data**. It's kept in that browser only, never synced, and sent only to api.themoviedb.org.

Tests: `node scripts/test_movies_data.js` and `python3 scripts/test_build_movies.py`.

## NBA prop research (Betting channel)

The Betting channel opens on **Prop Research**, with tabs for **Today’s Slate**, **Watchlist**, **Bet Import**, **My Bets** and **Performance** (the existing importer, saved bets and analytics, unchanged).

- **Analyzer** (`#betting/props?id=<ESPN id>&market=pra&line=50.5&side=over&odds=-115&book=Fanatics`): 14 markets (PTS, REB, AST, 3PM, P+R, P+A, R+A, PRA, STL, BLK, STL+BLK, TO, FGA, 3PA). L5 / L10 / L20 / season hit rates, averages, medians, over / under / push counts and sample sizes update as you type the line. It also has a game-by-game chart (green over, red under, grey push, the line, home / away, tooltips), home / away and back-to-back splits, minutes and FGA / 3PA trends, starter vs bench and teammate-absence splits, ESPN’s injury report with timestamps, the opponent’s defense (allowed per game, pace, defensive rating, positional splits by listed position, season and last 10, with ranks), head-to-head history, odds math (break-even, best price for the same line, line moves vs price moves), a projection calculator labelled as an estimate, and **Save to watchlist** with notes.
- **Today’s Slate** screens every rotation player in today’s games. It has filters for team, game, player, market, L5 / L10 / L20 hit rate, minutes, average, opponent matchup and odds range, and the table sorts by any column. Without live odds it uses a reference line (season average rounded to .5) and says so; that isn’t a sportsbook line.
- **Watchlist / research journal**: saved props with the numbers at save time, notes, status (watching, bet, passed, won, lost, push) and a link to a recorded bet. It syncs with your account. Saved prices (for example Fanatics lines you enter by hand) sync too.
- **Bet Import** and saved bets have **Research this prop** links. From the importer the link opens a new tab, so a review in progress isn’t lost. Ambiguous player names show a choice instead of a guess. Bets now also support P+R, P+A, PRA and STL+BLK props, including grading from box scores.

Data: ESPN game logs, athlete, schedule and injury endpoints (in the browser). `scripts/build_nba_props.py` builds `data/nba-props/` daily from ESPN box scores: `defense.json` (opponent-allowed stats and ranks), `teams/<id>.json` (starters, who played, inactive / DNP) and `slate.json` (today’s rotation players’ game lines). Box scores are cached between runs in the Actions cache. Tests: `python3 scripts/test_build_nba_props.py`, `node scripts/test_prop_data.js` (prop math in `prop-data.js`).

### Live odds (optional)

`scripts/update_nba_odds.py` fetches player-prop odds from [The Odds API](https://the-odds-api.com) in the channel refresh workflow and writes `data/odds/nba-player-props.json`. The key is never in the site or the repository:

1. Get a key from the-odds-api.com (the free plan has 500 credits a month).
2. In GitHub, go to **Settings → Secrets and variables → Actions → New repository secret**. Name it `ODDS_API_KEY` and paste the key.
3. Optional **variables** on the same page: `ODDS_MARKETS` (default `player_points,player_points_rebounds_assists`), `ODDS_BOOKMAKERS` (up to 10 keys; default is major US books), `ODDS_MAX_EVENTS` (default 8) and `ODDS_MIN_REMAINING` (default 40).
4. Odds are bought only on the midday schedule (17:40 UTC) or when **Fetch paid odds** is selected in a manual **Refresh channel data** run. The defaults cost at most 16 credits a run, about 480 a month. The last file is cached, so other deploys keep showing it with its timestamp.

Fanatics: The Odds API only includes the `fanatics` bookmaker on paid plans, so on the free plan it never appears. Enter Fanatics prices by hand in the analyzer instead. With a paid plan, add `fanatics` to `ODDS_BOOKMAKERS`. Prices are always labelled with the bookmaker named by the API. FGA and 3PA have no Odds API market. Test: `python3 scripts/test_update_nba_odds.py`.

## Betting overview and performance charts

**Your form** opens the Betting Overview (`btFormPanel` in `betting-dashboard.js`):
- Net profit over every settled bet.
- The profit curve, filled green above zero and red below.
- Your last 20 settled bets as a win/loss strip.
- Your current streak.

On **Performance**:
- The cumulative profit chart gets the same two-colour fill.
- The ROI trend starts after the first 10 settled bets, once a single result no longer swings it by double digits (with fewer than 20 bets it shows them all).
- Axis labels in the period chart no longer overlap at zero.

## Betting unit size

Set the dollar value of one unit in the betting dashboard (default $5). Stakes and performance remain stored in units; dollar equivalents use the current setting, including for previously recorded bets. When importing a slip, review the stake in units: extracted dollar amounts are not converted automatically.

## Enable cross-device sync

The app uses Supabase email/password authentication. Each device signs in to the same account. Existing browser entries and K-pop artist follows are merged into that account on first sign-in; subsequent entry, NBA team-follow, K-pop artist-follow, appearance, betting unit size, and Bowling session and arsenal changes are synced to the account. Local browser storage remains as a cache.

1. In the Supabase SQL Editor for the configured project, run [`supabase/schema.sql`](./supabase/schema.sql). The table has row-level security so authenticated users can only read or modify their own row.
2. In **Authentication → URL Configuration**, set the Site URL to `https://siballin.github.io/Seven-Channels/` and add it to the allowed redirect URLs.
3. Keep email/password authentication enabled. Depending on the Supabase email-confirmation setting, confirm the account from the email before signing in.
4. Sign in with the same account on each device.

The Supabase URL and publishable client key embedded in `index.html` are public browser configuration, not secrets. Never place a service-role key, database password, or other secret in this repository. Do not disable row-level security.

The first successful sign-in on a device merges local and cloud entries and K-pop follows. Later updates sync automatically while online; simultaneous edits to the same bet, unit size, or K-pop follow can resolve to the most recently timestamped value.

## Team pages and player databases for every league

`league-hub.js` gives the NFL, MLB, NHL, college football and basketball, the Premier League, La Liga and MLS the same kind of team page the NBA has (#sports/<league>/teams/<ESPN id>: overview, roster, schedule, stats, news), linked from the standings widget and game details. Player databases (#sports/<league>/players) cover the NFL, MLB, NHL, Premier League, La Liga and MLS: a searchable directory of current rosters from `data/players/<league>.json` (`scripts/build_league_players.py`, weekly in the channel refresh workflow; tests: `python3 scripts/test_build_league_players.py`) and live ESPN profiles with bio and season-by-season stats.

## MotoGP, qualifying and driver pages

`scripts/update_motorsports.py` also builds `data/motorsports/motogp.json` (MotoGP, Moto2 and Moto3 from the championship's results API: calendar, race, sprint and Q1/Q2 classifications, rider standings and team totals) and adds F1 qualifying (Q1–Q3) from Jolpica. Driver and team names in F1, MotoGP and NASCAR standings and results link to driver and team pages (#motorsports/<series>/driver/<name> and /team/<name>) built from the season's results.
