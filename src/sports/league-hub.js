// Team pages and player databases for every league besides the NBA (which has its own, nba-team-hub.js and
// nba-players.js): #sports/<league>/teams/<ESPN team id>, #sports/<league>/players and #sports/<league>/players/<id>.
// Live from ESPN's public site API; the player directory comes from data/players/<league>.json
// (scripts/build_league_players.py) or, if that isn't published yet, from every team's roster.
// Loaded as a classic script; element(), sportsLeague() and sportsLeagues come from the app and sports-leagues.js.

const leagueHubCache = new Map();
function leagueHubFetch(url, maxAge = 300000) {
  const cached = leagueHubCache.get(url);
  if (cached && Date.now() - cached.time < maxAge) return cached.promise;
  const promise = fetch(url, { headers: { Accept: "application/json" } }).then((response) => {
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  });
  leagueHubCache.set(url, { time: Date.now(), promise });
  promise.catch(() => leagueHubCache.delete(url));
  return promise;
}

// Leagues with a player database; the Sports hub's database card follows the league tab.
const leaguePlayerLeagues = ["nfl", "mlb", "nhl", "cbb", "wcbb", "epl", "laliga", "mls"];
const sportsPlayerDatabases = {
  nba: { label: "NBA player database", href: "#sports/players" },
  ...Object.fromEntries(leaguePlayerLeagues.map((id) => [id, { label: `${sportsLeague(id).label} player database`, href: `#sports/${id}/players` }])),
};

function leagueBase(league) {
  return `https://site.api.espn.com/apis/site/v2/sports/${league.path}`;
}

function leagueLogo(team, className = "nba-game-logo") {
  const url = team?.logo || team?.logos?.find((item) => (item.rel || []).includes("default"))?.href || team?.logos?.[0]?.href;
  if (!url) return element("span", `${className} nba-game-logo-empty`, team?.abbreviation || "");
  const image = element("img", className);
  image.src = url;
  image.alt = "";
  image.loading = "lazy";
  image.addEventListener("error", () => image.replaceWith(element("span", `${className} nba-game-logo-empty`, team?.abbreviation || "")), { once: true });
  return image;
}

// A team name linking to its team page (the NBA keeps nbaTeamLink).
function leagueTeamLink(sport, team, label) {
  if (sport === "nba" && typeof nbaTeamLink === "function") return nbaTeamLink(team, label);
  if (!team?.id) return element("span", "", label || team?.displayName || "Team");
  const link = element("a", "league-team-link", label || team.displayName || team.abbreviation || "Team");
  link.href = `#sports/${sport}/teams/${encodeURIComponent(team.id)}`;
  return link;
}

function leagueScore(competitor) {
  const raw = competitor?.score?.value ?? competitor?.score?.displayValue ?? competitor?.score;
  if (raw == null || raw === "") return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}

function leagueOutcome(event, teamId) {
  const competition = event.competitions?.[0];
  const competitors = competition?.competitors || [];
  const own = competitors.find((item) => String(item.team?.id) === String(teamId));
  const opponent = competitors.find((item) => String(item.team?.id) !== String(teamId));
  const state = competition?.status?.type?.state;
  const ownScore = leagueScore(own), oppScore = leagueScore(opponent);
  let result = null;
  if (state === "post" && ownScore != null && oppScore != null) result = typeof own?.winner === "boolean" && (own.winner || opponent?.winner) ? (own.winner ? "W" : "L") : ownScore > oppScore ? "W" : ownScore < oppScore ? "L" : "D";
  return { competition, own, opponent, state, ownScore, oppScore, result, home: own?.homeAway === "home" };
}

function leagueRecord(events, teamId) {
  const counts = { W: 0, L: 0, D: 0 };
  for (const event of events) {
    const { result } = leagueOutcome(event, teamId);
    if (result) counts[result]++;
  }
  if (!counts.W && !counts.L && !counts.D) return "—";
  return counts.D ? `${counts.W}–${counts.D}–${counts.L}` : `${counts.W}–${counts.L}`;
}

// Open a game on the Sports scoreboard (its league tab, that day, that game selected).
function leagueOpenGame(league, event) {
  const date = new Date(event.date);
  const day = Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  if (day && typeof sportsLeagueDates !== "undefined") sportsLeagueDates.set(league.id, day);
  if (typeof sportsLeagueSelected !== "undefined") sportsLeagueSelected.set(league.id, String(event.id));
  try { localStorage.setItem("seven-channels.sports-league.v1", league.id); } catch { /* optional */ }
  location.hash = "#sports";
}

function leagueGameRow(league, event, teamId) {
  const { competition, opponent, state, ownScore, oppScore, result, home } = leagueOutcome(event, teamId);
  const row = element("li", `nba-game${result === "W" ? " is-win" : result === "L" ? " is-loss" : state === "in" ? " is-live" : ""}`);
  const date = new Date(event.date);
  const valid = !Number.isNaN(date.getTime());
  const when = element("div", "nba-game-when");
  when.append(element("span", "", valid ? date.toLocaleDateString(undefined, { month: "short" }).toUpperCase() : "—"),
    element("strong", "", valid ? String(date.getDate()) : "?"), element("small", "", valid ? date.toLocaleDateString(undefined, { weekday: "short" }) : ""));
  const opp = element("div", "nba-game-opp");
  const name = element("div", "nba-game-name");
  name.append(element("span", "nba-game-ha", league.soccer ? (home ? "v" : "at") : home ? "vs" : "@"), leagueTeamLink(league.id, opponent?.team, opponent?.team?.displayName || "Opponent"));
  const tv = competition?.broadcasts?.[0]?.media?.shortName || competition?.broadcasts?.[0]?.names?.[0] || "";
  const detail = state === "pre" ? (tv ? `TV: ${tv}` : "") : competition?.status?.type?.shortDetail || "";
  if (detail) name.append(element("small", "", detail));
  opp.append(leagueLogo(opponent?.team), name);
  const score = element("div", "nba-game-result");
  if (result) score.append(element("span", `nba-game-badge ${result === "W" ? "is-win" : result === "L" ? "is-loss" : "is-draw"}`, result), element("strong", "", `${ownScore}–${oppScore}`));
  else if (state === "in") score.append(element("span", "nba-game-badge is-live", "LIVE"), element("strong", "", ownScore != null && oppScore != null ? `${ownScore}–${oppScore}` : ""));
  else score.append(element("strong", "nba-game-time", valid ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "TBD"));
  const open = element("button", "nba-game-link", state === "post" ? "Box score" : state === "in" ? "Live" : "Preview");
  open.type = "button";
  open.addEventListener("click", () => leagueOpenGame(league, event));
  row.append(when, opp, score, open);
  return row;
}

function leagueGameList(league, events, teamId) {
  const list = element("ul", "nba-team-hub-list nba-game-list");
  events.forEach((event) => list.append(leagueGameRow(league, event, teamId)));
  return list;
}

function leagueCard(title) {
  const card = element("section", "nba-team-hub-card");
  card.append(element("h3", "", title));
  return card;
}

function leagueNote(node, text) {
  node.append(element("p", "nba-team-hub-note", text));
}

// Roster: ESPN sends position groups (NFL offense/defense, MLB pitchers…) or one flat list.
function leagueRosterGroups(roster) {
  const athletes = roster?.athletes || [];
  if (athletes.length && Array.isArray(athletes[0]?.items)) {
    // "offense", "SpecialTeam", "InjuredReserveOrOut" -> "Offense", "Special Team", "Injured Reserve or Out".
    const label = (text) => String(text || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^\w/, (c) => c.toUpperCase()).replace(/ Or /g, " or ");
    return athletes.map((group) => ({ name: label(group.position), players: group.items || [] })).filter((group) => group.players.length);
  }
  const byPosition = new Map();
  for (const athlete of athletes) {
    const key = athlete.position?.parent?.displayName || athlete.position?.displayName || "Players";
    if (!byPosition.has(key)) byPosition.set(key, []);
    byPosition.get(key).push(athlete);
  }
  return [...byPosition].map(([name, players]) => ({ name: /s$/.test(name) ? name : `${name}s`, players }));
}

function leaguePlayerCard(league, athlete) {
  const injury = (athlete.injuries || []).find((item) => item.status);
  const isOut = injury && /out|injured reserve/i.test(injury.status);
  const card = element("li", `nba-roster-card${isOut ? " is-out" : ""}`);
  const top = element("div", "nba-roster-top");
  const link = element("a", "player-portrait");
  link.href = `#sports/${league.id}/players/${encodeURIComponent(athlete.id)}`;
  link.setAttribute("aria-label", `${athlete.displayName} profile`);
  const photo = !athlete.headshot?.href && league.soccer ? soccerPhotoFor(league.id, athlete.id) : null;
  const headshot = athlete.headshot?.href || photo?.src;
  if (headshot) {
    const image = element("img", "");
    image.src = headshot;
    if (photo) image.title = soccerPhotoCredit(photo);
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.replaceWith(element("span", "player-portrait-fallback", athlete.position?.abbreviation || "")), { once: true });
    link.append(image);
  } else {
    link.append(element("span", "player-portrait-fallback", athlete.position?.abbreviation || ""));
  }
  const info = element("div", "nba-roster-info");
  const name = element("a", "nba-depth-name", athlete.displayName);
  name.href = link.href;
  const years = athlete.experience?.displayValue || (athlete.experience?.years != null ? (athlete.experience.years ? `${athlete.experience.years} yr${athlete.experience.years === 1 ? "" : "s"}` : "Rookie") : "");
  info.append(name, element("small", "", [athlete.jersey ? `#${athlete.jersey}` : "", athlete.position?.abbreviation, athlete.displayHeight,
    athlete.age ? `Age ${athlete.age}` : "", league.soccer ? "" : years].filter(Boolean).join(" · ")));
  top.append(link, info);
  if (injury) {
    const chip = element("span", `nba-depth-injury${isOut ? " is-out" : ""}`, injury.status);
    if (injury.date) chip.title = `Updated ${new Date(injury.date).toLocaleDateString()}`;
    top.append(chip);
  }
  card.append(top);
  return card;
}

// ---------- team news (ESPN + many outlets) ----------

const teamNewsFiles = new Map();
function teamNewsFile(leagueId) {
  if (!teamNewsFiles.has(leagueId)) {
    teamNewsFiles.set(leagueId, fetch(new URL(`data/team-news/${leagueId}.json`, location.href)).then((response) => (response.ok ? response.json() : { teams: {} }))
      .catch(() => ({ teams: {} })));
  }
  return teamNewsFiles.get(leagueId);
}

// ESPN's team stories plus the day's stories from other outlets (data/team-news, Google News), newest first,
// duplicates (the same headline) dropped, ten at a time.
async function teamNewsView(leagueId, teamId, espnArticles = []) {
  const file = await teamNewsFile(leagueId);
  const fold = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const items = [];
  const seen = new Set();
  for (const article of espnArticles || []) {
    const url = article.links?.web?.href;
    if (!url || !article.headline || seen.has(fold(article.headline))) continue;
    seen.add(fold(article.headline));
    items.push({ title: article.headline, url, source: "ESPN", published: article.published || "", image: article.images?.[0]?.url || "", summary: article.description || "" });
  }
  for (const item of file.teams?.[String(teamId)] || []) {
    if (!item.title || !/^https:\/\//.test(item.url || "") || seen.has(fold(item.title))) continue;
    seen.add(fold(item.title));
    items.push(item);
  }
  items.sort((a, b) => String(b.published).localeCompare(String(a.published)));
  const wrap = element("div", "team-news");
  if (!items.length) {
    wrap.append(element("p", "nba-team-hub-note", "No team news right now."));
    return wrap;
  }
  const sources = [...new Set(items.map((item) => item.source).filter(Boolean))];
  wrap.append(element("p", "nba-team-hub-note", `${items.length} stories from ${sources.length} outlet${sources.length === 1 ? "" : "s"}${sources.length > 1 ? `: ${sources.slice(0, 6).join(", ")}${sources.length > 6 ? " and more" : ""}` : ""}.`));
  const list = element("ul", "league-news");
  const more = element("button", "secondary", "Show more");
  more.type = "button";
  let shown = 10;
  const ago = (stamp) => {
    const time = Date.parse(stamp || "");
    if (!Number.isFinite(time)) return "";
    const hours = Math.floor((Date.now() - time) / 3600000);
    return hours < 1 ? "just now" : hours < 24 ? `${hours} h ago` : new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const draw = () => {
    list.replaceChildren(...items.slice(0, shown).map((item) => {
      const li = element("li", item.image ? "" : "no-image");
      const link = element("a");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (item.image) {
        const img = element("img", "");
        img.src = item.image;
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener("error", () => { img.remove(); li.classList.add("no-image"); }, { once: true });
        link.append(img);
      }
      const text = element("span");
      text.append(element("strong", "", item.title), element("small", "", [item.source, ago(item.published)].filter(Boolean).join(" · ")));
      link.append(text);
      li.append(link);
      return li;
    }));
    more.hidden = items.length <= shown;
  };
  more.addEventListener("click", () => { shown += 10; draw(); });
  wrap.append(list, more);
  draw();
  return wrap;
}

// ---------- team page ----------

async function leagueTeamPage(container, league, teamId) {
  const base = leagueBase(league);
  const data = await leagueHubFetch(`${base}/teams/${encodeURIComponent(teamId)}`);
  const team = data.team;
  if (!team?.id) throw new TypeError("Team not found.");
  const page = element("section", "nba-team-hub league-team-page");
  const back = element("a", "nba-data-back", `← ${league.label} scores`);
  back.href = "#sports";
  back.addEventListener("click", () => { try { localStorage.setItem("seven-channels.sports-league.v1", league.id); } catch { /* optional */ } });
  const hero = element("div", "nba-team-hub-hero");
  if (team.color) hero.style.setProperty("--team-color", `#${team.color}`);
  if (/^[0-9a-f]{6}$/i.test(team.alternateColor || "")) hero.style.setProperty("--team-alt", `#${team.alternateColor}`);
  hero.append(leagueLogo(team, "league-team-logo"));
  const copy = element("div");
  copy.append(element("h2", "", team.displayName || team.name));
  const record = team.record?.items?.[0]?.summary;
  copy.append(element("p", "", [team.standingSummary, record ? `${record}${league.soccer ? " (W-D-L)" : ""}` : ""].filter(Boolean).join(" · ") || league.label));
  const stats = new Map((team.record?.items?.[0]?.stats || []).map((stat) => [stat.name, stat.value]));
  const factLine = league.soccer
    ? [stats.has("points") ? `${stats.get("points")} pts` : "", stats.has("pointsFor") ? `${stats.get("pointsFor")} scored` : "", stats.has("pointsAgainst") ? `${stats.get("pointsAgainst")} conceded` : ""]
    : [stats.has("avgPointsFor") ? `${Number(stats.get("avgPointsFor")).toFixed(1)} scored a game` : "", stats.has("avgPointsAgainst") ? `${Number(stats.get("avgPointsAgainst")).toFixed(1)} allowed` : "",
      stats.has("streak") ? `Streak ${stats.get("streak") > 0 ? "W" : "L"}${Math.abs(stats.get("streak"))}` : ""];
  if (factLine.some(Boolean)) copy.append(element("p", "", factLine.filter(Boolean).join(" · ")));
  // Form strip and next game (sports-standings.js, Sports channel).
  if (typeof stTeamHeroExtras === "function") copy.append(stTeamHeroExtras(league.id, team.id));
  hero.append(copy);
  const tabs = [["overview", "Overview"], ["roster", league.soccer ? "Squad" : "Roster"], ["schedule", league.soccer ? "Fixtures" : "Schedule"], ...(league.soccer ? [] : [["stats", "Stats"]]), ["news", "News"]];
  const tablist = element("div", "nba-team-hub-tabs");
  tablist.setAttribute("role", "tablist");
  const panel = element("div", "nba-team-hub-panel");
  panel.setAttribute("role", "tabpanel");
  let request = 0;
  const select = (name) => {
    for (const button of tablist.children) button.setAttribute("aria-selected", String(button.dataset.tab === name));
    const current = ++request;
    panel.replaceChildren(element("p", "nba-data-state", "Loading…"));
    leagueTeamTab(league, team, name).then((nodes) => { if (current === request) panel.replaceChildren(...nodes); }).catch((error) => {
      if (current !== request) return;
      console.error(`Could not load the ${name} tab.`, error);
      panel.replaceChildren(element("p", "nba-team-hub-note", "This section is unavailable right now."));
    });
  };
  for (const [name, label] of tabs) {
    const button = element("button", "secondary", label);
    button.type = "button";
    button.dataset.tab = name;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => select(name));
    tablist.append(button);
  }
  const databaseLink = sportsPlayerDatabases[league.id];
  page.append(back, hero, tablist, panel);
  if (databaseLink) {
    const link = element("a", "nba-data-back", `${databaseLink.label} →`);
    link.href = databaseLink.href;
    page.append(link);
  }
  container.replaceChildren(page);
  select("overview");
}

async function leagueTeamTab(league, team, name) {
  if (league.soccer) await soccerPhotos();
  const base = leagueBase(league);
  const id = String(team.id);
  if (name === "overview" || name === "schedule") {
    const schedule = await leagueHubFetch(`${base}/teams/${id}/schedule`);
    const events = [...(schedule.events || [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const played = events.filter((event) => event.competitions?.[0]?.status?.type?.state === "post");
    if (name === "schedule") {
      const box = leagueCard(league.soccer ? "Fixtures and results" : "Schedule and results");
      const summary = element("div", "nba-schedule-summary");
      for (const [label, games] of [["Record", played], ["Home", played.filter((event) => leagueOutcome(event, id).home)], ["Away", played.filter((event) => !leagueOutcome(event, id).home)], ["Last 5", played.slice(-5)]]) {
        const chip = element("div", "nba-schedule-chip");
        chip.append(element("strong", "", leagueRecord(games, id)), element("small", "", label));
        summary.append(chip);
      }
      box.append(summary);
      if (league.soccer || played.some((event) => leagueOutcome(event, id).result === "D")) leagueNote(box, "Records read wins–draws–losses.");
      const byMonth = new Map();
      for (const event of events) {
        const key = event.date?.slice(0, 7) || "";
        if (!byMonth.has(key)) byMonth.set(key, []);
        byMonth.get(key).push(event);
      }
      const results = element("div", "nba-schedule");
      for (const [key, games] of byMonth) {
        const group = element("section", "nba-schedule-month");
        const head = element("header");
        head.append(element("h4", "", key ? new Date(`${key}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "Date unavailable"));
        const record = leagueRecord(games, id);
        if (record !== "—") head.append(element("span", "", record));
        group.append(head, leagueGameList(league, games, id));
        results.append(group);
      }
      if (!events.length) leagueNote(results, "No games are listed yet.");
      box.append(results);
      return [box];
    }
    const columns = element("div", "nba-team-hub-overview");
    const upcoming = leagueCard("Upcoming games");
    const next = events.filter((event) => ["pre", "in"].includes(event.competitions?.[0]?.status?.type?.state)).slice(0, 5);
    if (next.length) upcoming.append(leagueGameList(league, next, id));
    else leagueNote(upcoming, "No upcoming games are listed.");
    const recent = leagueCard("Recent results");
    const last = played.slice(-5).reverse();
    if (last.length) recent.append(leagueGameList(league, last, id));
    else leagueNote(recent, "No results yet this season.");
    const injuries = leagueCard("Injury report");
    columns.append(upcoming, recent, injuries);
    leagueHubFetch(`${base}/teams/${id}/roster`).then((roster) => {
      const hurt = leagueRosterGroups(roster).flatMap((group) => group.players).filter((athlete) => (athlete.injuries || []).some((item) => item.status));
      if (!hurt.length) { leagueNote(injuries, "No injuries reported."); return; }
      const list = element("ul", "nba-roster-grid league-injury-list");
      hurt.slice(0, 12).forEach((athlete) => list.append(leaguePlayerCard(league, athlete)));
      injuries.append(list);
    }).catch(() => leagueNote(injuries, "Injury information is unavailable."));
    return [columns];
  }
  if (name === "roster") {
    const roster = await leagueHubFetch(`${base}/teams/${id}/roster`);
    const box = leagueCard(league.soccer ? "Squad" : "Roster");
    const groups = leagueRosterGroups(roster);
    if (!groups.length) leagueNote(box, "The roster is unavailable.");
    for (const group of groups) {
      const section = element("section", "league-roster-group");
      section.append(element("h4", "", `${group.name} · ${group.players.length}`));
      const list = element("ul", "nba-roster-grid");
      group.players.forEach((athlete) => list.append(leaguePlayerCard(league, athlete)));
      section.append(list);
      box.append(section);
    }
    const coach = roster.coach?.[0];
    if (coach) leagueNote(box, `Head coach: ${coach.firstName} ${coach.lastName}${coach.experience ? ` (${coach.experience} season${coach.experience === 1 ? "" : "s"})` : ""}`);
    return [box];
  }
  if (name === "stats") {
    const data = await leagueHubFetch(`${base}/teams/${id}/statistics`);
    const categories = data.results?.stats?.categories || [];
    const box = leagueCard(`${data.season?.displayName || ""} team statistics`.trim());
    if (!categories.length) { leagueNote(box, "Team statistics aren’t available yet."); return [box]; }
    const grid = element("div", "league-stat-grid");
    for (const category of categories) {
      const stats = (category.stats || []).filter((stat) => stat.displayValue != null && stat.displayName);
      if (!stats.length) continue;
      const card = element("section", "league-stat-card");
      card.append(element("h4", "", category.displayName || category.name));
      const list = element("dl");
      const seen = new Set();
      for (const stat of stats) {
        if (seen.has(stat.displayName)) continue;
        seen.add(stat.displayName);
        const value = element("dd", "", stat.displayValue);
        if (stat.rankDisplayValue) value.append(element("small", "", stat.rankDisplayValue));
        list.append(element("dt", "", stat.displayName), value);
        if (seen.size >= 14) break;
      }
      card.append(list);
      grid.append(card);
    }
    box.append(grid);
    leagueNote(box, "Season figures from ESPN; ranks are among all teams in the league where ESPN lists them.");
    return [box];
  }
  if (name === "news") {
    const data = await leagueHubFetch(`${base}/news?team=${id}&limit=12`).catch(() => ({ articles: [] }));
    const box = leagueCard("Team news");
    box.append(await teamNewsView(league.id, id, data.articles || []));
    return [box];
  }
  return [];
}

// ---------- player database ----------

const leaguePlayerIndexCache = new Map();
async function leaguePlayerIndex(league) {
  if (!leaguePlayerIndexCache.has(league.id)) {
    leaguePlayerIndexCache.set(league.id, (async () => {
      try {
        const response = await fetch(new URL(`data/players/${league.id}.json`, location.href));
        if (response.ok) return await response.json();
      } catch { /* fall back to live rosters */ }
      const teamsData = await leagueHubFetch(`${leagueBase(league)}/teams?limit=500${league.groups ? `&groups=${league.groups}` : ""}`);
      let teams = (teamsData.sports?.[0]?.leagues?.[0]?.teams || []).map((item) => item.team).filter(Boolean);
      const out = { generatedAt: new Date().toISOString(), live: true, teams: {}, players: [] };
      // College leagues have 300+ teams: until the nightly file is published, read ranked and followed teams' rosters only.
      if (league.college) {
        const rankings = await leagueHubFetch(`${leagueBase(league)}/rankings`, 3600000).catch(() => null);
        const keep = new Set((rankings?.rankings || []).flatMap((poll) => (poll.ranks || []).map((row) => String(row.team?.id))));
        const followed = (id) => typeof isFollowingTeamId === "function" && isFollowingTeamId(league.id, id);
        teams = teams.filter((team) => keep.has(String(team.id)) || followed(team.id));
        out.partial = true;
      }
      let next = 0;
      await Promise.all(Array.from({ length: 5 }, async () => {
        while (next < teams.length) {
          const team = teams[next++];
          out.teams[team.id] = { name: team.displayName, abbr: team.abbreviation, logo: team.logos?.[0]?.href || "" };
          try {
            const roster = await leagueHubFetch(`${leagueBase(league)}/teams/${team.id}/roster`, 3600000);
            for (const athlete of leagueRosterGroups(roster).flatMap((group) => group.players)) {
              out.players.push({ id: String(athlete.id), n: athlete.displayName, t: String(team.id), pos: athlete.position?.abbreviation || "", j: athlete.jersey || "",
                age: athlete.age || null, h: athlete.headshot?.href || "", inj: (athlete.injuries || []).find((item) => item.status)?.status || "" });
            }
          } catch { /* skip a team that fails */ }
        }
      }));
      out.players.sort((a, b) => a.n.localeCompare(b.n));
      return out;
    })().catch((error) => { leaguePlayerIndexCache.delete(league.id); throw error; }));
  }
  return leaguePlayerIndexCache.get(league.id);
}

async function leaguePlayerDirectory(container, league) {
  container.replaceChildren(element("p", "nba-data-state", `Loading ${league.label} players… (the first visit reads every team’s roster)`));
  const [index] = await Promise.all([leaguePlayerIndex(league), league.soccer ? soccerPhotos() : null]);
  const page = element("section", "nba-db league-db");
  const back = element("a", "nba-data-back", `← ${league.label} scores`);
  back.href = "#sports";
  page.append(back, element("h2", "", `${league.label} player database`),
    element("p", "nba-team-hub-note", `${index.players.length.toLocaleString()} players on current ${league.soccer ? "squads" : "rosters"}${index.partial ? " of ranked and followed teams (every team’s roster arrives with the nightly data build)" : ""}. Open a player for their bio and season-by-season stats from ESPN.`));
  const controls = element("div", "nba-team-hub-filters league-db-controls");
  const search = element("input");
  search.type = "search";
  search.placeholder = "Search players";
  search.setAttribute("aria-label", "Search players");
  const teamSelect = element("select");
  teamSelect.setAttribute("aria-label", "Team");
  teamSelect.append(Object.assign(element("option", "", "All teams"), { value: "" }));
  Object.entries(index.teams).sort((a, b) => a[1].name.localeCompare(b[1].name)).forEach(([id, team]) => teamSelect.append(Object.assign(element("option", "", team.name), { value: id })));
  const posSelect = element("select");
  posSelect.setAttribute("aria-label", "Position");
  posSelect.append(Object.assign(element("option", "", "All positions"), { value: "" }));
  [...new Set(index.players.map((player) => player.pos).filter(Boolean))].sort().forEach((pos) => posSelect.append(Object.assign(element("option", "", pos), { value: pos })));
  controls.append(search, teamSelect, posSelect);
  const count = element("p", "nba-team-hub-note");
  const grid = element("ul", "nba-roster-grid");
  const more = element("button", "secondary", "Show more");
  more.type = "button";
  let shown = 60;
  const fold = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const draw = () => {
    const query = fold(search.value.trim());
    const found = index.players.filter((player) => (!query || fold(player.n).includes(query)) && (!teamSelect.value || player.t === teamSelect.value) && (!posSelect.value || player.pos === posSelect.value));
    count.textContent = `${found.length.toLocaleString()} player${found.length === 1 ? "" : "s"}`;
    grid.replaceChildren(...found.slice(0, shown).map((player) => {
      const team = index.teams[player.t] || {};
      const card = leaguePlayerCard(league, { id: player.id, displayName: player.n, jersey: player.j, position: { abbreviation: player.pos }, age: player.age,
        headshot: player.h ? { href: player.h } : null, injuries: player.inj ? [{ status: player.inj }] : [] });
      const teamLine = element("small", "league-db-team");
      if (team.logo) teamLine.append(leagueLogo({ logo: team.logo, abbreviation: team.abbr }, "sports-leaders-logo"));
      teamLine.append(team.name || "");
      card.querySelector(".nba-roster-info")?.append(teamLine);
      return card;
    }));
    more.hidden = found.length <= shown;
  };
  let timer;
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { shown = 60; draw(); }, 150); });
  teamSelect.addEventListener("change", () => { shown = 60; draw(); });
  posSelect.addEventListener("change", () => { shown = 60; draw(); });
  more.addEventListener("click", () => { shown += 60; draw(); });
  page.append(controls, count, grid, more);
  container.replaceChildren(page);
  draw();
}

async function leaguePlayerProfile(container, league, athleteId) {
  const web = `https://site.web.api.espn.com/apis/common/v3/sports/${league.path}/athletes/${encodeURIComponent(athleteId)}`;
  const [bio, stats] = await Promise.all([leagueHubFetch(web), leagueHubFetch(`${web}/stats`).catch(() => null), league.soccer ? soccerPhotos() : null]);
  const athlete = bio.athlete || bio;
  if (!athlete?.displayName) throw new TypeError("Player not found.");
  const page = element("section", "nba-db nba-db-player league-player");
  const back = element("a", "nba-data-back", `← ${league.label} player database`);
  back.href = `#sports/${league.id}/players`;
  page.append(back);
  const hero = element("div", "nba-db-hero");
  if (/^[0-9a-f]{6}$/i.test(athlete.team?.color || "")) {
    hero.style.setProperty("--team-a", `#${athlete.team.color}`);
    hero.classList.add("has-team-color");
  }
  const photo = !athlete.headshot?.href && league.soccer ? soccerPhotoFor(league.id, athlete.id) : null;
  const headshot = athlete.headshot?.href || photo?.src;
  if (headshot) {
    const image = element("img", "nba-db-photo-large");
    image.src = headshot;
    image.alt = "";
    if (photo) {
      image.title = soccerPhotoCredit(photo);
      const figure = element("figure", "league-photo-credit");
      const credit = element("a", "", soccerPhotoCredit(photo));
      credit.href = photo.page;
      credit.target = "_blank";
      credit.rel = "noopener noreferrer";
      figure.append(image, element("figcaption", "", ""));
      figure.lastChild.append(credit);
      hero.append(figure);
    } else {
      hero.append(image);
    }
  } else {
    hero.append(element("span", "nba-db-photo-large nba-db-initials", athlete.displayName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")));
  }
  const text = element("div");
  text.append(element("h2", "", athlete.displayName));
  const team = athlete.team;
  const line = element("p", "nba-db-subtitle");
  line.append([athlete.position?.displayName, athlete.displayJersey || (athlete.jersey ? `#${athlete.jersey}` : "")].filter(Boolean).join(" · "));
  if (team?.id) line.append(" · ", leagueTeamLink(league.id, team, team.displayName));
  text.append(line);
  const facts = element("dl", "nba-db-facts");
  for (const [label, value] of [["Age", athlete.age], ["Born", [athlete.displayDOB, athlete.displayBirthPlace].filter(Boolean).join(", ")], ["Height", athlete.displayHeight],
    ["Weight", athlete.displayWeight], ["Experience", athlete.displayExperience], ["College", athlete.college?.name || athlete.collegeTeam?.displayName], ["Draft", athlete.displayDraft],
    ["Status", athlete.status?.name && athlete.status.name !== "Active" ? athlete.status.name : ""], ["Bats / throws", athlete.displayBatsThrows]]) {
    if (value == null || value === "") continue;
    facts.append(element("dt", "", label), element("dd", "", String(value)));
  }
  text.append(facts);
  const injury = (athlete.injuries || [])[0];
  if (injury?.status) text.append(element("p", "nba-depth-injury is-out", `${injury.status}${injury.details?.type ? ` · ${injury.details.type}` : ""}`));
  hero.append(text);
  page.append(hero);
  // Last 10 games with a sparkline of the main stat (sports-standings.js; hidden when ESPN has no game log).
  if (typeof stGamelogSection === "function") page.append(stGamelogSection(league, athleteId));
  // This season at a glance (ESPN's summary; for soccer players it's the only season data ESPN publishes).
  const summary = athlete.statsSummary;
  if (summary?.statistics?.length) {
    const section = element("section", "nba-db-section");
    section.append(element("h3", "", summary.displayName || "This season"));
    const tiles = element("div", "ms-profile-stats");
    for (const stat of summary.statistics.slice(0, 10)) {
      const tile = element("div", "ms-profile-stat");
      tile.title = stat.description || "";
      tile.append(element("strong", "", stat.displayValue ?? "—"), element("small", "", stat.displayName || stat.abbreviation || ""));
      tiles.append(tile);
    }
    section.append(tiles);
    page.append(section);
  }
  const categories = (stats?.categories || []).filter((category) => Array.isArray(category.labels) && Array.isArray(category.statistics) && category.statistics.length);
  if (!categories.length && !summary?.statistics?.length) page.append(element("p", "nba-team-hub-note", "ESPN doesn’t list season statistics for this player."));
  for (const category of categories) {
    const section = element("section", "nba-db-section");
    section.append(element("h3", "", (category.displayName || category.name || "Statistics").trim()));
    const scroll = element("div", "nba-db-scroll");
    const table = element("table", "nba-db-table");
    const head = element("thead");
    const headRow = element("tr");
    for (const label of ["Season", "Team", ...category.labels]) headRow.append(element("th", "", label));
    head.append(headRow);
    const body = element("tbody");
    // ESPN sends the player's teams as a list or as an object keyed by team id.
    const teamList = Array.isArray(stats.teams) ? stats.teams : Object.values(stats.teams || {});
    const teams = new Map(teamList.map((item) => [String(item.id), item]));
    for (const row of [...category.statistics].reverse()) {
      const tr = element("tr");
      const teamInfo = teams.get(String(row.teamId));
      tr.append(element("td", "", row.season?.displayName || ""), element("td", "", teamInfo?.abbreviation || row.teamSlug?.split("-").map((part) => part[0].toUpperCase()).join("") || ""));
      (row.stats || []).forEach((value) => tr.append(element("td", "", value)));
      body.append(tr);
    }
    if (Array.isArray(category.totals) && category.totals.length) {
      const tr = element("tr", "nba-db-career");
      tr.append(element("th", "", "Career"), element("td", "", ""));
      category.totals.forEach((value) => tr.append(element("td", "", value)));
      body.append(tr);
    }
    table.append(head, body);
    scroll.append(table);
    section.append(scroll);
    page.append(section);
  }
  page.append(element("p", "nba-team-hub-note", "Bio and statistics from ESPN."));
  container.replaceChildren(page);
}

// Route: "<league>/teams/<id>", "<league>/players" or "<league>/players/<id>" (the part after "#sports/").
function createLeagueHubPage(route) {
  const container = element("div", "league-hub");
  container.append(element("p", "nba-data-state", "Loading…"));
  const match = /^(\w+)\/(teams|players|bracket|bowls|rankings|standings|conferences)(?:\/([\w-]+))?$/.exec(route || "");
  const league = match ? sportsLeagues.find((item) => item.id === match[1]) : null;
  // College sections as their own pages (sports-college.js): #sports/<league>/bracket, /bowls, /rankings, /standings, /conferences.
  if (league?.college && ["bracket", "bowls", "rankings", "standings", "conferences"].includes(match[2]) && typeof createCollegePage === "function") {
    createCollegePage(container, league, match[2]);
    return container;
  }
  const task = !league ? Promise.reject(new Error("Unknown page.")) : match[2] === "teams" && match[3] ? leagueTeamPage(container, league, match[3])
    : match[2] === "players" && match[3] ? leaguePlayerProfile(container, league, match[3]) : leaguePlayerDirectory(container, league);
  task.catch((error) => {
    console.error("Could not load the page.", error);
    const back = element("a", "nba-data-back", "← Back to Sports");
    back.href = "#sports";
    container.replaceChildren(back, element("p", "nba-team-hub-note", `This page is unavailable right now${error.message ? ` (${error.message})` : ""}.`));
  });
  return container;
}
