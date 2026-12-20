// More leagues for the Sports channel: a shared scoreboard for MLB, NHL, college football and basketball,
// the Premier League, La Liga and MLS, using ESPN's public scoreboard API (NBA and NFL keep their own scoreboards).
// Loaded as a classic script before the main app script; element() comes from the app at call time.

const sportsLeagues = [
  { id: "nba", label: "NBA", path: "basketball/nba", espn: "nba" },
  { id: "nfl", label: "NFL", path: "football/nfl", espn: "nfl" },
  { id: "mlb", label: "MLB", path: "baseball/mlb", espn: "mlb" },
  { id: "nhl", label: "NHL", path: "hockey/nhl", espn: "nhl" },
  { id: "cfb", label: "College football", path: "football/college-football", espn: "college-football", groups: "80", college: true },
  { id: "cbb", label: "Men's college basketball", path: "basketball/mens-college-basketball", espn: "mens-college-basketball", groups: "50", college: true },
  { id: "wcbb", label: "Women's college basketball", path: "basketball/womens-college-basketball", espn: "womens-college-basketball", groups: "50", college: true },
  { id: "epl", label: "Premier League", path: "soccer/eng.1", espn: "soccer", soccer: true },
  { id: "laliga", label: "La Liga", path: "soccer/esp.1", espn: "soccer", soccer: true },
  { id: "mls", label: "MLS", path: "soccer/usa.1", espn: "soccer", soccer: true },
];
const sportsLeagueDates = new Map(); // league id → YYYY-MM-DD shown
const sportsLeagueSelected = new Map(); // league id → selected game id
const sportsLeagueRequests = new Map();

function sportsLeague(id) {
  return sportsLeagues.find((league) => league.id === id) || sportsLeagues[0];
}

function sportsLeagueToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function sportsLeagueShift(date, days) {
  const day = new Date(`${date}T12:00:00`);
  day.setDate(day.getDate() + days);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

function sportsLeagueLogo(team) {
  const url = team?.logo || team?.logos?.[0]?.href || "";
  if (!/^https:\/\//.test(url)) return element("span", "league-logo league-logo-empty", (team?.abbreviation || "?").slice(0, 3));
  const img = element("img", "league-logo");
  img.src = url;
  img.alt = "";
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("error", () => img.replaceWith(element("span", "league-logo league-logo-empty", (team?.abbreviation || "?").slice(0, 3))), { once: true });
  return img;
}

function sportsLeagueStatus(competition) {
  const type = competition?.status?.type || {};
  return { state: type.state || "pre", text: type.shortDetail || type.detail || type.description || "", completed: Boolean(type.completed) };
}

function sportsLeagueGameLink(event) {
  const link = (event.links || []).find((item) => (item.rel || []).includes("summary") || (item.rel || []).includes("desktop"));
  try {
    const url = new URL(link?.href || "");
    return url.hostname.endsWith("espn.com") ? (url.protocol = "https:", url.href) : "";
  } catch {
    return "";
  }
}

// One competitor row on a game card.
function sportsLeagueTeamRow(competitor, competition, status) {
  const row = element("div", "league-team");
  const won = status.completed && competitor.winner;
  if (won) row.classList.add("is-winner");
  row.append(sportsLeagueLogo(competitor.team));
  const name = element("span", "league-team-name");
  name.append(element("strong", "", competitor.team?.shortDisplayName || competitor.team?.displayName || "TBD"));
  const record = competitor.records?.find((item) => item.type === "total" || item.name === "overall")?.summary;
  const rank = competitor.curatedRank?.current;
  if (rank && rank <= 25) name.prepend(element("small", "league-rank", `#${rank} `));
  if (record) name.append(element("small", "", record));
  row.append(name, element("span", "league-score", status.state === "pre" ? "" : String(competitor.score ?? "")));
  return row;
}

function sportsLeagueDetail(event, league) {
  if (league.soccer && typeof soccerMatchCentre === "function") return soccerMatchCentre(event, league);
  const box = element("section", "league-detail");
  box.setAttribute("aria-live", "polite");
  const competition = event.competitions?.[0] || {};
  const status = sportsLeagueStatus(competition);
  const teams = [...(competition.competitors || [])].sort((a) => (a.homeAway === "away" ? -1 : 1));
  teams.forEach((team, index) => {
    if (/^[0-9a-f]{6}$/i.test(team.team?.color || "")) box.style.setProperty(index ? "--team-b" : "--team-a", `#${team.team.color}`);
  });
  box.append(element("h4", "", event.name || event.shortName || "Game"));
  if (typeof leagueTeamLink === "function" && teams.length) {
    const links = element("p", "league-detail-teams");
    teams.forEach((team, index) => {
      if (index) links.append(league.soccer ? " v " : " @ ");
      links.append(leagueTeamLink(league.id, team.team, `${team.team?.displayName || "Team"} team page`));
    });
    box.append(links);
  }
  box.append(element("p", "politics-meta", [status.text, competition.venue?.fullName, (competition.broadcasts || []).flatMap((b) => b.names || []).join(", ")].filter(Boolean).join(" · ")));
  const periods = Math.max(0, ...teams.map((team) => (team.linescores || []).length));
  if (periods) {
    const table = element("table", "league-linescore");
    const head = element("tr", "");
    head.append(element("th", "", ""));
    const label = league.soccer ? (i) => (i === 0 ? "1H" : i === 1 ? "2H" : `ET${i - 1}`) : league.id === "mlb" ? (i) => String(i + 1) : league.id === "nhl" ? (i) => (i < 3 ? `P${i + 1}` : i === 3 ? "OT" : "SO") : (i) => (i < 4 ? `Q${i + 1}` : `OT${i > 4 ? i - 3 : ""}`);
    for (let index = 0; index < periods; index++) head.append(element("th", "", label(index)));
    head.append(element("th", "", league.id === "mlb" ? "R" : "T"));
    table.append(head);
    for (const team of teams) {
      const row = element("tr", "");
      row.append(element("th", "", team.team?.abbreviation || team.team?.shortDisplayName || ""));
      for (let index = 0; index < periods; index++) row.append(element("td", "", String(team.linescores?.[index]?.value ?? "")));
      row.append(element("td", "league-total", String(team.score ?? "")));
      table.append(row);
    }
    box.append(table);
  }
  const leaders = teams.flatMap((team) => (team.leaders || []).slice(0, 3).map((group) => ({ team, group })))
    .filter(({ group }) => group.leaders?.[0]?.athlete?.displayName);
  if (leaders.length) {
    const list = element("ul", "league-leaders");
    for (const { team, group } of leaders.slice(0, 6)) {
      const leader = group.leaders[0];
      list.append(element("li", "", `${group.displayName || group.name}: ${leader.athlete.displayName} (${team.team?.abbreviation || ""}) ${leader.displayValue || leader.value}`));
    }
    box.append(list);
  }
  // Charts from the game summary (sports-gamecenter.js): MLB pitch/spray charts, NHL shot map, win probability, drives.
  if (typeof sgcLeagueExtras === "function") {
    const extras = sgcLeagueExtras(event, league);
    if (extras) box.append(extras);
  }
  const href = sportsLeagueGameLink(event);
  if (href) {
    const link = element("a", "", "Full game on ESPN ↗");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    box.append(link);
  }
  return box;
}

function createLeagueScoreboard(leagueId) {
  const league = sportsLeague(leagueId);
  const section = element("section", `scoreboard league-scoreboard ${league.id}-scoreboard`);
  section.dataset.league = league.id;
  section.setAttribute("aria-labelledby", `${league.id}-scoreboard-title`);
  const heading = element("div", "scoreboard-heading");
  const title = element("h3", "", `${league.label} scores`);
  title.id = `${league.id}-scoreboard-title`;
  heading.append(title, element("p", "", `Every ${league.label} game for the selected day · Live games refresh more often.`));
  const controls = element("div", "score-controls");
  const dateField = element("div", "field");
  const dateLabel = element("label", "", "Game day");
  dateLabel.htmlFor = `${league.id}-date`;
  const dateInput = element("input", "");
  dateInput.type = "date";
  dateInput.id = `${league.id}-date`;
  dateInput.value = sportsLeagueDates.get(league.id) || sportsLeagueToday();
  dateField.append(dateLabel, dateInput);
  const previous = element("button", "secondary", "‹");
  previous.type = "button";
  previous.setAttribute("aria-label", "Show previous day");
  const next = element("button", "secondary", "›");
  next.type = "button";
  next.setAttribute("aria-label", "Show next day");
  const refresh = element("button", "secondary", "Refresh");
  refresh.type = "button";
  controls.append(dateField, previous, next, refresh);
  const status = element("p", "score-status", "Loading games…");
  status.setAttribute("role", "status");
  const updated = element("p", "score-updated", "");
  const games = element("div", "league-games");
  const detail = element("div", "league-detail-area");
  const body = element("div", "league-body");
  body.append(games, detail);
  section.append(heading, controls, status, updated, body);
  const go = (date) => {
    dateInput.value = date;
    sportsLeagueDates.set(league.id, date);
    loadLeagueGames(section);
  };
  dateInput.addEventListener("change", () => dateInput.value && go(dateInput.value));
  previous.addEventListener("click", () => go(sportsLeagueShift(dateInput.value || sportsLeagueToday(), -1)));
  next.addEventListener("click", () => go(sportsLeagueShift(dateInput.value || sportsLeagueToday(), 1)));
  refresh.addEventListener("click", () => loadLeagueGames(section));
  section.reloadGames = (options) => loadLeagueGames(section, options);
  loadLeagueGames(section);
  if (league.soccer && typeof soccerEnhance === "function") soccerEnhance(section, league);
  // College leagues: CFP bracket, bowls, rankings, conference standings and players (sports-college.js).
  if (league.college && typeof collegeEnhance === "function") collegeEnhance(section, league);
  return section;
}

async function loadLeagueGames(section, { automatic = false } = {}) {
  const league = sportsLeague(section.dataset.league);
  const date = section.querySelector(`#${league.id}-date`)?.value || sportsLeagueToday();
  sportsLeagueDates.set(league.id, date);
  sportsLeagueRequests.get(league.id)?.abort();
  const controller = new AbortController();
  sportsLeagueRequests.set(league.id, controller);
  const status = section.querySelector(".score-status");
  const updated = section.querySelector(".score-updated");
  const games = section.querySelector(".league-games");
  const detailArea = section.querySelector(".league-detail-area");
  section.dataset.loading = "true";
  if (!automatic) {
    status.textContent = `Loading ${league.label} games…`;
    games.setAttribute("aria-busy", "true");
  }
  try {
    const params = new URLSearchParams({ dates: date.replaceAll("-", ""), limit: "300" });
    // A conference picked on the Conferences view narrows the scoreboard to it (ESPN groups = conference id).
    if (section.dataset.conference) params.set("groups", section.dataset.conference);
    else if (league.groups) params.set("groups", league.groups);
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league.path}/scoreboard?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Scoreboard request failed (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data.events)) throw new TypeError("Scoreboard response was incomplete.");
    const events = data.events.filter((event) => (event.competitions?.[0]?.competitors || []).length >= 2);
    section.dataset.refreshInterval = String(typeof scoreRefreshInterval === "function" ? scoreRefreshInterval(events) : 300000);
    section.dataset.lastRefresh = String(Date.now());
    document.dispatchEvent(new CustomEvent("sports-schedule", { detail: { sport: league.id, events, date } }));
    games.replaceChildren();
    if (!events.length) {
      status.textContent = `No ${league.label} games on ${new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}.`;
      detailArea.replaceChildren();
      return;
    }
    const live = events.filter((event) => sportsLeagueStatus(event.competitions[0]).state === "in").length;
    status.textContent = `${events.length} game${events.length === 1 ? "" : "s"}${live ? ` · ${live} live` : ""}`;
    let selectedId = sportsLeagueSelected.get(league.id);
    if (!events.some((event) => String(event.id) === selectedId)) selectedId = String((events.find((event) => sportsLeagueStatus(event.competitions[0]).state === "in") || events[0]).id);
    // Followed teams' games first (isFollowingTeamId and createTeamFollowButton come from the app).
    const follows = typeof isFollowingTeamId === "function" ? (event) => event.competitions[0].competitors.some((team) => isFollowingTeamId(league.id, team.team?.id)) : () => false;
    events.sort((a, b) => Number(follows(b)) - Number(follows(a)));
    for (const event of events) {
      const competition = event.competitions[0];
      const gameStatus = sportsLeagueStatus(competition);
      const card = element("button", `league-game is-${gameStatus.state}`);
      card.type = "button";
      card.dataset.gameId = String(event.id);
      card.setAttribute("aria-pressed", String(String(event.id) === selectedId));
      const teams = [...competition.competitors].sort((a) => (a.homeAway === "away" ? -1 : 1));
      const top = element("span", "league-game-status");
      top.append(element("strong", "", gameStatus.state === "pre" ? new Date(event.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : gameStatus.text));
      const network = (competition.broadcasts || []).flatMap((b) => b.names || [])[0];
      if (network) top.append(element("small", "", network));
      card.append(top, ...teams.map((team) => sportsLeagueTeamRow(team, competition, gameStatus)));
      card.addEventListener("click", () => {
        sportsLeagueSelected.set(league.id, String(event.id));
        games.querySelectorAll(".league-game").forEach((item) => item.setAttribute("aria-pressed", String(item === card)));
        detailArea.replaceChildren(sportsLeagueDetail(event, league));
        document.dispatchEvent(new CustomEvent("sports-selection", { detail: { sport: league.id, event } }));
      });
      const wrap = element("div", "league-game-wrap");
      wrap.dataset.followCard = "";
      wrap.append(card);
      if (typeof createTeamFollowButton === "function") {
        const followRow = element("div", "league-follow");
        teams.filter((team) => team.team?.id).forEach((team) => followRow.append(createTeamFollowButton(league.id, team.team)));
        wrap.append(followRow);
      }
      if (typeof svDecorateGameCard === "function") svDecorateGameCard(wrap, competition.competitors, league.id);
      games.append(wrap);
    }
    if (typeof refreshTeamFollowButtons === "function") refreshTeamFollowButtons();
    const selected = events.find((event) => String(event.id) === selectedId);
    sportsLeagueSelected.set(league.id, selectedId);
    detailArea.replaceChildren(sportsLeagueDetail(selected, league));
    document.dispatchEvent(new CustomEvent("sports-selection", { detail: { sport: league.id, event: selected } }));
    updated.textContent = `Last updated ${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(`Could not load ${league.label} games.`, error);
    if (!automatic) {
      status.textContent = `Couldn’t load ${league.label} games. Check your connection and try Refresh.`;
      games.replaceChildren();
    }
  } finally {
    section.dataset.loading = "false";
    games.setAttribute("aria-busy", "false");
  }
}

// ---------- League leaders (#sports-leaders/<league>) ----------
// Top five in each stat category for any league: ESPN's leaders feed (NBA, NFL, MLB, NHL, college football and
// basketball) or, for soccer, its goals and assists lists. The NBA also keeps its full player table.

const sportsLeadersCache = new Map();

// Soccer photos ESPN doesn't have: Wikimedia Commons, matched through Wikidata (scripts/build_soccer_photos.py).
let soccerPhotoData = null;
let soccerPhotoPromise = null;
function soccerPhotos() {
  if (!soccerPhotoPromise) {
    soccerPhotoPromise = fetch(new URL("data/players/soccer-photos.json", location.href)).then((response) => (response.ok ? response.json() : null))
      .catch(() => null).then((data) => { soccerPhotoData = data?.players || {}; return soccerPhotoData; });
  }
  return soccerPhotoPromise;
}
function soccerPhotoFor(leagueId, athleteId) {
  const photo = soccerPhotoData?.[leagueId]?.[String(athleteId)];
  return photo && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(photo.src || "") ? photo : null;
}
function soccerPhotoCredit(photo) {
  return photo ? `Photo: ${[photo.author, photo.license].filter(Boolean).join(", ") || "Wikimedia Commons"} (Wikimedia Commons)` : "";
}

// ESPN's headshot address for a player id, when the feed leaves the photo out (missing ones fall back to initials).
function sportsLeadersHeadshot(league, athlete) {
  if (athlete?.headshot?.href) return athlete.headshot.href;
  if (!/^\d+$/.test(String(athlete?.id || ""))) return "";
  const sport = league.soccer ? "soccer" : league.espn;
  return `https://a.espncdn.com/i/headshots/${sport}/players/full/${athlete.id}.png`;
}

// The leader's stat: ESPN's display value, unless it's a stat-line summary (MLB sends "179-567, 42 HR, …").
function sportsLeadersValue(category, leader) {
  const shown = String(leader.displayValue ?? "");
  const value = Number(leader.value);
  if (shown && shown.length <= 8 && !shown.includes(",")) return shown;
  if (!Number.isFinite(value)) return shown;
  const abbr = String(category.abbreviation || "").toUpperCase();
  if (/^(AVG|OBP|SLG|OPS|OAVG|OBA|SV%|SVPCT|FG%|FT%|3P%)$/.test(abbr) || (value > 0 && value < 1.5 && !Number.isInteger(value) && /AVG|PCT|%/.test(abbr))) return value.toFixed(3).replace(/^0(?=\.)/, "");
  if (/^(ERA|WHIP|GAA)$/.test(abbr)) return value.toFixed(2);
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

function sportsLeadersNormalize(league, data) {
  const logo = (team) => team?.logos?.find((item) => (item.rel || []).includes("default"))?.href || team?.logos?.[0]?.href || team?.logo || "";
  if (league.soccer) {
    return (data.stats || []).map((stat) => ({
      label: stat.displayName || stat.name, abbr: stat.abbreviation || "",
      leaders: (stat.leaders || []).slice(0, 5).map((leader) => ({
        ...(() => {
          const photo = leader.athlete?.headshot?.href ? null : soccerPhotoFor(league.id, leader.athlete?.id);
          return photo ? { photo: photo.src, credit: soccerPhotoCredit(photo) } : {};
        })(),
        value: Number.isFinite(leader.value) ? String(Math.round(leader.value)) : leader.displayValue || "",
        detail: (/Matches:\s*(\d+)/.exec(leader.displayValue || "") || [])[1] ? `${/Matches:\s*(\d+)/.exec(leader.displayValue)[1]} matches` : "",
        name: leader.athlete?.displayName || "", headshot: sportsLeadersHeadshot(league, leader.athlete),
        team: leader.athlete?.team?.abbreviation || "", teamName: leader.athlete?.team?.displayName || "", logo: logo(leader.athlete?.team),
      })).filter((leader) => leader.name),
    })).filter((category) => category.leaders.length);
  }
  return (data.leaders?.categories || []).map((category) => ({
    label: category.displayName || category.name, abbr: category.abbreviation || "",
    leaders: (category.leaders || []).slice(0, 5).map((leader) => ({
      value: sportsLeadersValue(category, leader), summary: leader.displayValue && leader.displayValue !== sportsLeadersValue(category, leader) ? leader.displayValue : "",
      detail: leader.athlete?.position?.abbreviation || "",
      name: leader.athlete?.displayName || "", headshot: sportsLeadersHeadshot(league, leader.athlete),
      team: leader.team?.abbreviation || "", teamName: leader.team?.displayName || "", logo: logo(leader.team),
    })).filter((leader) => leader.name),
  })).filter((category) => category.leaders.length);
}

function sportsLeadersFetch(league) {
  if (!sportsLeadersCache.has(league.id)) {
    const url = league.soccer
      ? `https://site.api.espn.com/apis/site/v2/sports/${league.path}/statistics`
      : `https://site.web.api.espn.com/apis/site/v3/sports/${league.path}/leaders?limit=5`;
    const photos = league.soccer ? soccerPhotos() : Promise.resolve();
    sportsLeadersCache.set(league.id, photos.then(() => fetch(url, { headers: { Accept: "application/json" } })).then((response) => {
      if (!response.ok) throw new Error(`Leaders request failed (${response.status}).`);
      return response.json();
    }).then((data) => {
      const categories = sportsLeadersNormalize(league, data);
      if (!categories.length) throw new TypeError("No leaders are listed yet.");
      const season = data.requestedSeason || data.currentSeason || data.season || {};
      return { categories, season: season.displayName || season.year || "" , type: season.type?.name || season.type?.abbreviation || "" };
    }).catch((error) => {
      sportsLeadersCache.delete(league.id);
      throw error;
    }));
  }
  return sportsLeadersCache.get(league.id);
}

function sportsLeadersImage(src, className, fallback, credit = "") {
  if (!src) return element("span", `${className} sports-leaders-blank`, fallback);
  const image = document.createElement("img");
  image.className = className;
  if (credit) image.title = credit;
  image.src = src;
  image.alt = "";
  image.loading = "lazy";
  image.addEventListener("error", () => image.replaceWith(element("span", `${className} sports-leaders-blank`, fallback)), { once: true });
  return image;
}

function createLeagueLeadersPage(leagueId) {
  const league = sportsLeague(leagueId);
  const page = element("section", "scoreboard league-leaders-page");
  const heading = element("div", "scoreboard-heading");
  heading.append(element("h3", "", `${league.label.toUpperCase()} LEAGUE LEADERS`));
  const back = element("a", "nba-data-back", "← Back to scores");
  back.href = "#sports";
  const nav = element("nav", "sports-leaders-nav");
  nav.setAttribute("aria-label", "League");
  for (const item of sportsLeagues) {
    const link = element("a", item.id === league.id ? "is-active" : "", item.label);
    link.href = `#sports-leaders/${item.id}`;
    if (item.id === league.id) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const status = element("p", "score-status", `Loading ${league.label} leaders…`);
  status.setAttribute("role", "status");
  const grid = element("div", "sports-leaders-grid");
  page.append(heading, back, nav, status, grid);
  try { localStorage.setItem("seven-channels.sports-league.v1", league.id); } catch { /* optional */ }
  sportsLeadersFetch(league).then(({ categories, season, type }) => {
    status.textContent = [`${season ? `${season} ` : ""}${type || "season"}`, "top five per category from ESPN"].join(" · ");
    grid.replaceChildren(...categories.map((category) => {
      const card = element("section", "sports-leaders-card");
      const head = element("header");
      head.append(element("h4", "", category.label));
      if (category.abbr) head.append(element("span", "", category.abbr));
      const list = element("ol");
      category.leaders.forEach((leader, index) => {
        const row = element("li", index === 0 ? "is-first" : "");
        row.append(element("span", "sports-leaders-rank", String(index + 1)),
          sportsLeadersImage(leader.photo || leader.headshot, "sports-leaders-photo", leader.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join(""), leader.credit));
        const who = element("div", "sports-leaders-who");
        who.append(element("strong", "", leader.name));
        const meta = element("small");
        if (leader.logo) meta.append(sportsLeadersImage(leader.logo, "sports-leaders-logo", ""));
        meta.append([leader.team, leader.detail].filter(Boolean).join(" · "));
        if (leader.teamName) meta.title = leader.teamName;
        who.append(meta);
        const value = element("strong", "sports-leaders-value", leader.value);
        if (leader.summary) { value.title = leader.summary; row.title = `${leader.name}: ${leader.summary}`; }
        row.append(who, value);
        list.append(row);
      });
      card.append(head, list);
      return card;
    }));
    if (league.id === "nba" && typeof createNbaDataPage === "function") {
      const more = element("details", "sports-leaders-more");
      more.append(element("summary", "", "Full NBA player table (double-doubles, shooting and more)"));
      more.addEventListener("toggle", () => {
        if (more.open && more.children.length === 1) more.append(createNbaDataPage("sports-leaders"));
      });
      grid.append(more);
    }
  }).catch((error) => {
    console.error("Could not load league leaders.", error);
    status.classList.add("error");
    status.textContent = `${league.label} leaders are unavailable right now${error.message ? ` (${error.message})` : ""}.`;
  });
  return page;
}
