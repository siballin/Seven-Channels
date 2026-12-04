// NBA prop research views for the Betting channel: the analyzer (#betting/props), today's slate screener (#betting/props?view=screener)
// and the watchlist / research journal (#betting/props?view=watchlist). Loaded on first visit. Calculations live in prop-data.js.
//
// Data: ESPN player game logs, athlete, team schedule and injury report (fetched in the browser), plus files built daily
// by scripts/build_nba_props.py from ESPN box scores (data/nba-props/defense.json, teams/<id>.json, slate.json) and, when
// an Odds API key is configured as a GitHub secret, data/odds/nba-player-props.json from scripts/update_nba_odds.py.
// Nothing here fabricates numbers: when a source is missing the section says so.

const prEspnWeb = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba";
const prEspnSite = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const prSvgNs = "http://www.w3.org/2000/svg";
const prCache = new Map();

function prFetch(url, { fresh = 10 * 60 * 1000 } = {}) {
  const cached = prCache.get(url);
  if (cached && Date.now() - cached.at < fresh) return cached.promise;
  const absolute = /^https?:/.test(url) ? url : new URL(url, location.href).href;
  const promise = fetch(absolute, /^https?:/.test(url) ? {} : { cache: "no-cache" }).then((response) => {
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  }).catch((error) => { prCache.delete(url); throw error; });
  prCache.set(url, { at: Date.now(), promise });
  return promise;
}

function prNode(tag, className, text) {
  return element(tag, className, text);
}

function prSvg(tag, attributes = {}) {
  const node = document.createElementNS(prSvgNs, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

function prFold(value) {
  return String(value || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function prFixed(value, digits = 1) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function prPercent(value, digits = 0) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(digits)}%` : "—";
}

function prWhen(iso) {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return "unknown time";
  return new Date(time).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function prAgo(iso) {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return "";
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hr ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// Game day in US Eastern time (NBA schedule dates), as YYYY-MM-DD.
function prGameDay(iso) {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return String(iso || "").slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(time));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function prShortDay(day) {
  const time = Date.parse(`${day}T12:00:00`);
  return Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, { month: "numeric", day: "numeric" }) : day;
}

function prPanel(title, className = "") {
  const panel = prNode("section", `le-panel pr-panel ${className}`.trim());
  if (title) panel.append(prNode("h3", "", title));
  return panel;
}

function prEmpty(text) {
  const box = prNode("div", "le-empty pr-unavailable");
  box.append(prNode("p", "", text));
  return box;
}

function prLoading(text = "Loading…") {
  const box = prNode("div", "le-loading");
  box.setAttribute("role", "status");
  box.append(prNode("span", "le-spinner"), prNode("span", "", text));
  return box;
}

function prError(text, retry) {
  const box = prNode("div", "le-error");
  box.setAttribute("role", "alert");
  box.append(prNode("p", "", text));
  if (retry) {
    const button = prNode("button", "secondary", "Try again");
    button.type = "button";
    button.addEventListener("click", retry);
    box.append(button);
  }
  return box;
}

function prField(labelText, control, hint) {
  const field = prNode("label", "field pr-field");
  field.append(prNode("span", "pr-field-label", labelText), control);
  if (hint) field.append(prNode("small", "le-hint", hint));
  return field;
}

function prInput(type, attributes = {}) {
  const input = document.createElement("input");
  input.type = type;
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) input.setAttribute(key, String(value));
  }
  return input;
}

function prSelect(choices, value) {
  const select = document.createElement("select");
  for (const [optionValue, label] of choices) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = label;
    select.append(option);
  }
  if (value !== undefined) select.value = value;
  return select;
}

function prSource(text) {
  return prNode("p", "pr-source", text);
}

// ---------- shared data ----------

let prPlayerIndexPromise = null;
function prPlayerIndex() {
  if (!prPlayerIndexPromise) {
    prPlayerIndexPromise = prFetch("data/nba/index.json", { fresh: Infinity }).then((index) => {
      const teams = index?.teams || {};
      const players = (index?.players || []).filter((player) => player.a).map((player) => ({
        id: String(player.id), name: player.n, pos: player.pos || "", team: (player.t || []).at(-1) || "", fold: prFold(player.n),
      }));
      return { players, teams, byId: new Map(players.map((player) => [player.id, player])) };
    }).catch((error) => { prPlayerIndexPromise = null; throw error; });
  }
  return prPlayerIndexPromise;
}

// Name -> candidates; exact (accent/punctuation-insensitive) matches first, then last-name / partial matches.
function prMatchPlayers(index, name) {
  const target = prFold(name);
  if (!target) return [];
  const exact = index.players.filter((player) => player.fold === target);
  if (exact.length) return exact;
  const tokens = target.split(" ").filter((token) => !["jr", "sr", "ii", "iii", "iv"].includes(token));
  const initial = tokens.length > 1 && tokens[0].length === 1 ? tokens[0] : "";
  const last = tokens.at(-1) || "";
  return index.players.filter((player) => {
    const parts = player.fold.split(" ").filter((token) => !["jr", "sr", "ii", "iii", "iv"].includes(token));
    if (initial) return parts.at(-1) === last && parts[0]?.startsWith(initial);
    return tokens.every((token) => parts.some((part) => part.startsWith(token)));
  }).slice(0, 8);
}

function prPositionGroup(position) {
  const first = String(position || "").toUpperCase().split("-")[0];
  if (["PG", "SG", "G"].includes(first)) return "G";
  if (["SF", "PF", "F"].includes(first)) return "F";
  if (first === "C") return "C";
  return "";
}

async function prLoadPlayer(playerId) {
  const [current, athlete] = await Promise.all([
    prFetch(`${prEspnWeb}/athletes/${playerId}/gamelog`),
    prFetch(`${prEspnWeb}/athletes/${playerId}`).catch(() => null),
  ]);
  if (!current) throw new Error("ESPN has no game log for this player.");
  const seasonValue = Number(current.filters?.find((filter) => filter.name === "season")?.value) || null;
  const seasonLabel = (year) => (year ? `${year - 1}-${String(year).slice(2)}` : "");
  const previous = seasonValue ? await prFetch(`${prEspnWeb}/athletes/${playerId}/gamelog?season=${seasonValue - 1}`).catch(() => null) : null;
  const currentGames = propParseGamelog(current, seasonLabel(seasonValue));
  const previousGames = previous ? propParseGamelog(previous, seasonLabel(seasonValue - 1)) : [];
  const games = [...currentGames, ...previousGames].filter((game) => typeof game.min === "number" && game.min > 0)
    .map((game) => ({ ...game, day: prGameDay(game.date) }));
  const person = athlete?.athlete || {};
  return {
    id: String(playerId), name: person.displayName || "", position: person.position?.abbreviation || "",
    team: person.team ? { id: String(person.team.id), abbr: person.team.abbreviation, name: person.team.displayName } : null,
    headshot: person.headshot?.href || "", status: person.status?.name || "",
    season: seasonLabel(seasonValue), seasonYear: seasonValue, games,
    fetchedAt: new Date().toISOString(),
  };
}

async function prNextGame(teamId) {
  const schedule = await prFetch(`${prEspnSite}/teams/${teamId}/schedule`).catch(() => null);
  if (!schedule) return null;
  const now = Date.now() - 4 * 3600 * 1000;
  const upcoming = (schedule.events || []).filter((event) => !event.competitions?.[0]?.status?.type?.completed && Date.parse(event.date) >= now)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0];
  if (!upcoming) return null;
  const competitors = upcoming.competitions?.[0]?.competitors || [];
  const self = competitors.find((team) => String(team.team?.id) === String(teamId));
  const opponent = competitors.find((team) => String(team.team?.id) !== String(teamId));
  return {
    id: String(upcoming.id), date: upcoming.date, day: prGameDay(upcoming.date), home: self?.homeAway === "home",
    opponent: opponent ? { id: String(opponent.team.id), abbr: opponent.team.abbreviation, name: opponent.team.displayName } : null,
    status: upcoming.competitions?.[0]?.status?.type?.shortDetail || "",
  };
}

function prInjuries() {
  return prFetch(`${prEspnSite}/injuries`, { fresh: 5 * 60 * 1000 }).then((data) => {
    const teams = new Map();
    for (const team of data?.injuries || []) {
      teams.set(String(team.id), (team.injuries || []).map((injury) => ({
        id: /\/id\/(\d+)/.exec(injury.athlete?.links?.[0]?.href || "")?.[1] || "",
        name: injury.athlete?.displayName || "", status: injury.status || "", date: injury.date || "",
        comment: injury.shortComment || "", detail: injury.longComment || "",
      })));
    }
    return { teams, fetchedAt: new Date().toISOString() };
  });
}

const prDefense = () => prFetch("data/nba-props/defense.json", { fresh: 30 * 60 * 1000 });
const prTeamLog = (teamId) => prFetch(`data/nba-props/teams/${teamId}.json`, { fresh: 30 * 60 * 1000 });
const prSlate = () => prFetch("data/nba-props/slate.json", { fresh: 30 * 60 * 1000 });
const prLiveOdds = () => prFetch("data/odds/nba-player-props.json", { fresh: 5 * 60 * 1000 }).catch(() => null);

// Live odds rows for one player and market (matched by name; The Odds API has no player ids).
function prLiveQuotes(odds, playerName, marketId) {
  if (!odds?.props) return [];
  const key = prFold(playerName);
  return odds.props.filter((row) => row.market === marketId && prFold(row.player) === key);
}

// ---------- the analyzer ----------

function createPropResearch(hash = location.hash) {
  const query = propParseHrefQuery(hash);
  const root = prNode("div", "pr-research");
  const state = {
    market: query.market || "points", line: query.line, side: query.side, odds: query.odds, book: query.book || "",
    window: "l10", player: null, data: null, extras: {}, loadToken: 0,
  };

  // Search and prop inputs.
  const form = prPanel("Prop analyzer", "pr-form-panel");
  form.append(prNode("p", "le-hint", "Pick a player, market and line. Hit rates, the chart and the odds math update as you type. Historical results describe the past; they aren’t a probability or a prediction."));
  const grid = prNode("div", "pr-form-grid");
  const search = prInput("search", { placeholder: "Search NBA players", autocomplete: "off", "aria-autocomplete": "list", maxlength: 80 });
  const suggestions = prNode("ul", "pr-suggestions");
  suggestions.setAttribute("role", "listbox");
  suggestions.hidden = true;
  const searchField = prField("Player", search);
  searchField.classList.add("pr-search-field");
  searchField.append(suggestions);
  const market = prSelect(propMarkets.map((item) => [item.id, item.label]), state.market);
  const line = prInput("number", { step: "0.5", min: "0", max: "200", inputmode: "decimal", placeholder: "e.g. 24.5" });
  if (state.line !== null) line.value = String(state.line);
  const side = prSelect([["over", "Over"], ["under", "Under"]], state.side);
  const odds = prInput("number", { step: "1", min: "-100000", max: "100000", inputmode: "numeric", placeholder: "e.g. -115" });
  if (state.odds !== null) odds.value = String(state.odds);
  const book = prInput("text", { maxlength: 40, placeholder: "e.g. Fanatics", list: "pr-books" });
  book.value = state.book;
  const books = prNode("datalist");
  books.id = "pr-books";
  for (const name of ["Fanatics", "DraftKings", "FanDuel", "BetMGM", "Caesars", "ESPN BET", "BetRivers", "Hard Rock Bet", "PrizePicks", "Underdog"]) {
    const option = document.createElement("option");
    option.value = name;
    books.append(option);
  }
  grid.append(searchField, prField("Market", market), prField("Line", line), prField("Side", side),
    prField("Odds (American)", odds, "Optional — for break-even and value math"), prField("Sportsbook", book, "Whose odds these are"), books);
  const playerChoices = prNode("div", "pr-choices");
  form.append(grid, playerChoices);

  const body = prNode("div", "pr-body");
  body.append(prEmpty("Search for a player to start. Players on today’s slate are also listed under Today’s Slate."));
  root.append(form, body);

  const readLine = () => {
    const value = line.value.trim() === "" ? null : Number(line.value);
    return Number.isFinite(value) && value >= 0 && value <= 200 ? value : null;
  };
  const readOdds = () => (propValidOdds(odds.value) ? Number(odds.value) : null);

  // Keep the address in step so the page can be bookmarked or shared; replaceState doesn't add history entries.
  const syncHash = () => {
    if (!state.player) return;
    const href = propResearchHref({ playerId: state.player.id, market: state.market, line: state.line ?? "", side: state.side, odds: state.odds ?? "", book: state.book });
    if (location.hash !== href) history.replaceState(null, "", href);
  };

  const refresh = () => {
    state.market = market.value;
    state.line = readLine();
    state.side = side.value;
    state.odds = readOdds();
    state.book = book.value.trim();
    line.toggleAttribute("aria-invalid", line.value.trim() !== "" && state.line === null);
    odds.toggleAttribute("aria-invalid", odds.value.trim() !== "" && state.odds === null);
    syncHash();
    if (state.data) renderSections();
  };
  for (const control of [line, odds, book]) control.addEventListener("input", refresh);
  for (const control of [market, side]) control.addEventListener("change", refresh);

  // Player search with keyboard support.
  let activeSuggestion = -1;
  const closeSuggestions = () => { suggestions.hidden = true; activeSuggestion = -1; search.removeAttribute("aria-activedescendant"); };
  const showSuggestions = async () => {
    const text = search.value.trim();
    if (text.length < 2) return closeSuggestions();
    let index;
    try { index = await prPlayerIndex(); } catch { return closeSuggestions(); }
    const folded = prFold(text);
    const matches = index.players.filter((player) => player.fold.includes(folded) || player.fold.split(" ").some((part) => part.startsWith(folded)))
      .sort((a, b) => Number(b.fold.startsWith(folded)) - Number(a.fold.startsWith(folded)) || a.name.localeCompare(b.name)).slice(0, 8);
    suggestions.replaceChildren(...matches.map((player, position) => {
      const item = prNode("li", "pr-suggestion");
      item.id = `pr-suggestion-${position}`;
      item.setAttribute("role", "option");
      item.append(prNode("strong", "", player.name), prNode("span", "", [player.pos, player.team].filter(Boolean).join(" · ")));
      item.addEventListener("mousedown", (event) => { event.preventDefault(); choosePlayer(player.id); });
      return item;
    }));
    suggestions.hidden = !matches.length;
    activeSuggestion = -1;
  };
  search.addEventListener("input", showSuggestions);
  search.addEventListener("blur", () => setTimeout(closeSuggestions, 120));
  search.addEventListener("keydown", (event) => {
    const items = [...suggestions.children];
    if (suggestions.hidden || !items.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      activeSuggestion = (activeSuggestion + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items.forEach((item, position) => item.setAttribute("aria-selected", String(position === activeSuggestion)));
      search.setAttribute("aria-activedescendant", items[activeSuggestion].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      items[Math.max(0, activeSuggestion)].dispatchEvent(new MouseEvent("mousedown"));
    } else if (event.key === "Escape") {
      closeSuggestions();
    }
  });

  async function choosePlayer(playerId) {
    closeSuggestions();
    playerChoices.replaceChildren();
    const token = ++state.loadToken;
    body.replaceChildren(prLoading("Loading game logs from ESPN…"));
    try {
      const data = await prLoadPlayer(playerId);
      if (token !== state.loadToken) return;
      const index = await prPlayerIndex().catch(() => null);
      const listed = index?.byId.get(String(playerId));
      state.player = { id: String(playerId), name: data.name || listed?.name || "Player", pos: data.position || listed?.pos || "" };
      search.value = state.player.name;
      propNoteRecent({ id: state.player.id, name: state.player.name, pos: state.player.pos, team: data.team?.abbr || listed?.team || "", market: state.market });
      state.data = data;
      state.extras = {};
      syncHash();
      renderSections();
      loadExtras(token);
    } catch (error) {
      if (token !== state.loadToken) return;
      console.error(error);
      body.replaceChildren(prError(`Couldn’t load this player’s game log: ${error.message}`, () => choosePlayer(playerId)));
    }
  }

  // Slower, optional sources load after the core stats are on screen.
  async function loadExtras(token) {
    const data = state.data;
    const teamId = data.team?.id;
    const jobs = {
      next: teamId ? prNextGame(teamId) : Promise.resolve(null),
      defense: prDefense(),
      teamLog: teamId ? prTeamLog(teamId) : Promise.resolve(null),
      injuries: prInjuries(),
      liveOdds: prLiveOdds(),
      index: prPlayerIndex(),
    };
    await Promise.all(Object.entries(jobs).map(async ([key, job]) => {
      try {
        state.extras[key] = await job;
      } catch (error) {
        state.extras[key] = null;
        state.extras[`${key}Error`] = error.message || "Unavailable";
      }
    }));
    state.extras.loaded = true;
    if (token === state.loadToken) renderSections();
  }

  // ---------- sections ----------

  function renderSections() {
    const data = state.data;
    if (!data) return;
    const definition = propMarket(state.market);
    const games = data.games;
    const values = games.map((game) => propValue(game, definition));
    const windows = propWindows(games, definition, state.line, state.side, data.season);
    const sections = [
      renderHeader(data),
      renderHitRates(windows, definition, games),
      renderChart(games, definition),
      renderRole(games, definition),
      renderMatchup(games, definition),
      renderOdds(definition, windows),
      renderProjection(games, definition),
      renderSave(definition, windows),
    ];
    if (!values.some((value) => value !== null)) sections.splice(1, 0, prEmpty("No games with this stat yet this season or last."));
    body.replaceChildren(...sections.filter(Boolean));
  }

  function renderHeader(data) {
    const panel = prPanel("", "pr-header");
    const photo = prNode("div", "pr-photo");
    if (data.headshot) {
      const image = document.createElement("img");
      image.src = data.headshot;
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove());
      photo.append(image);
    }
    const text = prNode("div", "pr-header-text");
    const title = prNode("h3", "", state.player.name);
    const meta = [data.position, data.team?.name].filter(Boolean).join(" · ");
    text.append(title, prNode("p", "le-hint", meta || "Team unavailable"));
    const next = state.extras.next;
    const last = data.games[0];
    if (next?.opponent) {
      const rest = last ? propDaysBetween(last.day, next.day) - 1 : null;
      const restText = rest === null ? "" : rest <= 0 ? " · Back-to-back" : ` · ${rest} day${rest === 1 ? "" : "s"} rest`;
      text.append(prNode("p", "pr-next", `Next: ${next.home ? "vs" : "@"} ${next.opponent.abbr} · ${new Date(next.date).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${restText}`));
    } else if (state.extras.loaded) {
      text.append(prNode("p", "le-hint", data.team ? "No upcoming game found on ESPN’s schedule." : "ESPN lists no current team, so there’s no upcoming game."));
    }
    const links = prNode("div", "le-actions");
    const profile = prNode("a", "le-text-link", "Player profile");
    profile.href = `#sports/players/${data.id}`;
    links.append(profile);
    text.append(links);
    panel.append(photo, text);
    return panel;
  }

  function renderHitRates(windows, definition, games) {
    const panel = prPanel(`${definition.label}${state.line !== null ? ` · ${state.side === "under" ? "Under" : "Over"} ${state.line}` : ""}`);
    if (state.line === null) panel.append(prNode("p", "le-hint", "Enter a line to see over / under counts and hit rates. Averages are shown either way."));
    const tiles = prNode("div", "le-metrics pr-windows");
    const labels = { l5: "Last 5", l10: "Last 10", l20: "Last 20", season: `${state.data.season || "This"} season` };
    for (const [key, result] of Object.entries(windows)) {
      const tile = prNode("div", "le-metric pr-window");
      tile.append(prNode("span", "", labels[key]));
      if (!result.games) {
        tile.append(prNode("strong", "", "—"), prNode("small", "", "No games"));
      } else {
        const rate = result.hitRate;
        const strong = prNode("strong", rate === null ? "" : rate >= 0.5 ? "pr-good" : "pr-bad", state.line === null ? prFixed(result.average) : `${result.hits}/${result.decided}`);
        tile.append(strong);
        const detail = state.line === null
          ? `avg · median ${prFixed(result.median)} · ${result.games} games`
          : `${prPercent(rate)} ${state.side} · avg ${prFixed(result.average)} · med ${prFixed(result.median)}`;
        tile.append(prNode("small", "", detail));
        if (state.line !== null) {
          tile.append(prNode("small", "", `O ${result.over} · U ${result.under}${result.push ? ` · Push ${result.push}` : ""} · n=${result.games}`));
        }
        if (key !== "season") {
          const spans = games.slice(0, { l5: 5, l10: 10, l20: 20 }[key]).some((game) => game.season !== state.data.season);
          if (spans) tile.append(prNode("small", "pr-note", `Includes last season`));
        }
        if (result.games < 5) tile.append(prNode("small", "pr-note", "Small sample"));
      }
      tiles.append(tile);
    }
    panel.append(tiles);
    // Splits: home / away and vs the next opponent.
    const splits = prNode("div", "betting-table pr-table");
    const table = prNode("table");
    table.append(prNode("caption", "", "Splits (this season)"));
    const head = prNode("thead");
    const headRow = prNode("tr");
    for (const label of ["Split", "Games", "Avg", "Median", state.line === null ? "Range" : "Hit rate"]) headRow.append(prNode("th", "", label));
    head.append(headRow);
    const tbody = prNode("tbody");
    const current = games.filter((game) => game.season === state.data.season);
    const addRow = (label, list) => {
      const result = propEvaluate(list.map((game) => propValue(game, definition)).filter((value) => value !== null), state.line, state.side);
      const row = prNode("tr");
      row.append(prNode("td", "", label), prNode("td", "", String(result.games)), prNode("td", "", prFixed(result.average)), prNode("td", "", prFixed(result.median)),
        prNode("td", "", !result.games ? "—" : state.line === null ? `${result.min}–${result.max}` : `${result.hits}/${result.decided} (${prPercent(result.hitRate)})`));
      tbody.append(row);
    };
    addRow("Home", current.filter((game) => game.home));
    addRow("Away", current.filter((game) => !game.home));
    const daysRest = (list, position) => (position + 1 < list.length ? propDaysBetween(list[position + 1].day, list[position].day) - 1 : null);
    addRow("Back-to-back (2nd night)", current.filter((game, position) => daysRest(current, position) === 0));
    addRow("1+ days rest", current.filter((game, position) => (daysRest(current, position) ?? -1) >= 1));
    table.append(head, tbody);
    splits.append(table);
    panel.append(splits, prSource(`Source: ESPN game logs, fetched ${prAgo(state.data.fetchedAt)}. Games the player didn’t play aren’t counted.`));
    return panel;
  }

  function renderChart(games, definition) {
    const panel = prPanel("Game by game");
    const filters = prNode("div", "le-tabs pr-filters");
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Games shown");
    const counts = { l5: 5, l10: 10, l20: 20, season: Infinity };
    for (const [key, label] of [["l5", "L5"], ["l10", "L10"], ["l20", "L20"], ["season", "Season"]]) {
      const button = prNode("button", "secondary", label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(state.window === key));
      button.addEventListener("click", () => { state.window = key; renderSections(); });
      filters.append(button);
    }
    panel.append(filters);
    const pool = state.window === "season" ? games.filter((game) => game.season === state.data.season) : games.slice(0, counts[state.window]);
    const shown = pool.filter((game) => propValue(game, definition) !== null).slice().reverse();
    if (!shown.length) {
      panel.append(prEmpty("No games to chart."));
      return panel;
    }
    const width = Math.max(320, shown.length * 34 + 50);
    const height = 220;
    const top = 16;
    const bottom = 44;
    const left = 34;
    const plot = height - top - bottom;
    const maxValue = Math.max(1, state.line ?? 0, ...shown.map((game) => propValue(game, definition))) * 1.12;
    const y = (value) => top + plot - (value / maxValue) * plot;
    const svg = prSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "pr-chart", role: "img",
      "aria-label": `${definition.label} in ${shown.length} games${state.line !== null ? `, line ${state.line}` : ""}` });
    const step = Math.ceil(maxValue / 4 / 5) * 5 || 1;
    for (let tick = 0; tick <= maxValue; tick += step) {
      svg.append(prSvg("line", { x1: left, x2: width - 6, y1: y(tick), y2: y(tick), class: "betting-grid" }));
      const label = prSvg("text", { x: left - 6, y: y(tick) + 4, "text-anchor": "end", class: "betting-axis" });
      label.textContent = String(tick);
      svg.append(label);
    }
    const slot = (width - left - 6) / shown.length;
    const barWidth = Math.min(24, slot * 0.7);
    const detail = prNode("p", "pr-chart-detail le-hint", "Hover or tap a bar for game details.");
    detail.setAttribute("aria-live", "polite");
    shown.forEach((game, position) => {
      const value = propValue(game, definition);
      const x = left + slot * position + (slot - barWidth) / 2;
      const outcome = state.line === null ? "neutral" : value > state.line ? "over" : value < state.line ? "under" : "push";
      const text = `${prShortDay(game.day)} ${game.home ? "vs" : "@"} ${game.opp} · ${value} ${definition.short} · ${prFixed(game.min, 0)} min · ${game.result ? `${game.result} ${game.score}` : ""}${state.line !== null ? ` · ${outcome === "push" ? "Push" : outcome === "over" ? "Over" : "Under"}` : ""}`;
      const bar = prSvg("rect", { x, y: y(value), width: barWidth, height: Math.max(1, y(0) - y(value)), rx: 3, class: `pr-bar is-${outcome}`, tabindex: 0 });
      const title = prSvg("title");
      title.textContent = text;
      bar.append(title);
      const show = () => { detail.textContent = text; };
      bar.addEventListener("mouseenter", show);
      bar.addEventListener("focus", show);
      bar.addEventListener("click", show);
      const valueLabel = prSvg("text", { x: x + barWidth / 2, y: y(value) - 4, "text-anchor": "middle", class: "pr-bar-value" });
      valueLabel.textContent = String(value);
      const opponent = prSvg("text", { x: x + barWidth / 2, y: height - bottom + 14, "text-anchor": "middle", class: "betting-axis" });
      opponent.textContent = game.opp;
      const venue = prSvg("text", { x: x + barWidth / 2, y: height - bottom + 27, "text-anchor": "middle", class: `pr-venue ${game.home ? "is-home" : "is-away"}` });
      venue.textContent = game.home ? "H" : "A";
      svg.append(bar, valueLabel, opponent, venue);
    });
    if (state.line !== null) {
      svg.append(prSvg("line", { x1: left, x2: width - 6, y1: y(state.line), y2: y(state.line), class: "pr-line" }));
      const label = prSvg("text", { x: width - 8, y: y(state.line) - 5, "text-anchor": "end", class: "pr-line-label" });
      label.textContent = `Line ${state.line}`;
      svg.append(label);
    }
    const scroller = prNode("div", "pr-chart-scroll");
    scroller.append(svg);
    const legend = prNode("p", "pr-legend le-hint");
    legend.innerHTML = '<span class="pr-key is-over"></span>Over <span class="pr-key is-under"></span>Under <span class="pr-key is-push"></span>Push · H home, A away · oldest to newest';
    panel.append(scroller, detail, legend);
    requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
    return panel;
  }

  function renderRole(games, definition) {
    const panel = prPanel("Minutes, role and availability");
    const current = games.filter((game) => game.season === state.data.season);
    const average = (list, key) => {
      const usable = list.map((game) => game[key]).filter((value) => typeof value === "number");
      return usable.length ? usable.reduce((sum, value) => sum + value, 0) / usable.length : null;
    };
    const tiles = prNode("div", "le-metrics");
    for (const [label, list] of [["L5", games.slice(0, 5)], ["L10", games.slice(0, 10)], ["L20", games.slice(0, 20)], ["Season", current]]) {
      const tile = prNode("div", "le-metric");
      tile.append(prNode("span", "", `${label} minutes`), prNode("strong", "", prFixed(average(list, "min"))),
        prNode("small", "", `FGA ${prFixed(average(list, "fga"))} · 3PA ${prFixed(average(list, "fg3a"))}`));
      tiles.append(tile);
    }
    panel.append(tiles);
    const recentMinutes = average(games.slice(0, 5), "min");
    const seasonMinutes = average(current, "min");
    if (recentMinutes !== null && seasonMinutes !== null && current.length >= 8 && Math.abs(recentMinutes - seasonMinutes) >= 4) {
      panel.append(prNode("p", "le-banner", `Role change: ${prFixed(recentMinutes)} minutes over the last 5 vs ${prFixed(seasonMinutes)} this season.`));
    }
    // Minutes trend (last 20).
    const trend = games.slice(0, 20).reverse();
    if (trend.length > 1) {
      const width = 320;
      const height = 70;
      const max = Math.max(...trend.map((game) => game.min), 40);
      const points = trend.map((game, position) => `${8 + position * ((width - 16) / (trend.length - 1))},${height - 8 - (game.min / max) * (height - 16)}`).join(" ");
      const svg = prSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "pr-spark", role: "img", "aria-label": `Minutes in the last ${trend.length} games, from ${trend[0].min} to ${trend.at(-1).min}` });
      svg.append(prSvg("polyline", { points, class: "betting-line" }));
      const figure = prNode("figure", "betting-figure");
      figure.append(prNode("figcaption", "", `Minutes, last ${trend.length} games (oldest to newest)`), svg);
      panel.append(figure);
    }
    // Starter / bench and teammate absences from the box-score team logs (current team, this season).
    const log = state.extras.teamLog;
    if (!state.extras.loaded) {
      panel.append(prLoading("Loading lineups and injury report…"));
      return panel;
    }
    if (log?.games?.length) {
      const byGame = new Map(log.games.map((game) => [game.id, game]));
      const withLog = current.filter((game) => byGame.has(game.id));
      const starts = withLog.filter((game) => byGame.get(game.id).starters?.includes(state.player.id));
      const bench = withLog.filter((game) => !byGame.get(game.id).starters?.includes(state.player.id));
      const table = prNode("table");
      table.append(prNode("caption", "", "Starter vs bench and teammate absences (this season, current team)"));
      const head = prNode("thead");
      const headRow = prNode("tr");
      for (const label of ["Split", "Games", "Min", `Avg ${definition.short}`, state.line === null ? "" : "Hit rate"]) headRow.append(prNode("th", "", label));
      head.append(headRow);
      const tbody = prNode("tbody");
      const addRow = (label, list, note = "") => {
        const result = propEvaluate(list.map((game) => propValue(game, definition)).filter((value) => value !== null), state.line, state.side);
        const row = prNode("tr");
        const name = prNode("td", "", label);
        if (note) name.append(prNode("small", "pr-note", ` ${note}`));
        row.append(name, prNode("td", "", String(result.games)), prNode("td", "", prFixed(average(list, "min"))), prNode("td", "", prFixed(result.average)),
          prNode("td", "", state.line === null || !result.games ? "" : `${result.hits}/${result.decided} (${prPercent(result.hitRate)})`));
        tbody.append(row);
      };
      addRow("Started", starts);
      addRow("Came off the bench", bench);
      // Teammates who played regularly and missed at least two of this player's games.
      const playedCount = new Map();
      for (const game of log.games) for (const id of game.played || []) if (id !== state.player.id) playedCount.set(id, (playedCount.get(id) || 0) + 1);
      const names = new Map();
      for (const game of log.games) for (const [id, name] of game.out || []) names.set(id, name);
      const index = state.extras.index;
      const regulars = [...playedCount.entries()].filter(([, count]) => count >= Math.max(5, log.games.length * 0.4)).map(([id]) => id);
      const absences = regulars.map((id) => ({ id, without: withLog.filter((game) => !byGame.get(game.id).played?.includes(id)) }))
        .filter((entry) => entry.without.length >= 2 && entry.without.length < withLog.length)
        .sort((a, b) => b.without.length - a.without.length).slice(0, 5);
      for (const entry of absences) {
        const name = index?.byId.get(entry.id)?.name || names.get(entry.id) || `Player ${entry.id}`;
        addRow(`Without ${name}`, entry.without, entry.without.length < 5 ? "(small sample)" : "");
      }
      table.append(head, tbody);
      const wrap = prNode("div", "betting-table pr-table");
      wrap.append(table);
      panel.append(wrap, prSource(`Source: ESPN box scores (starters, inactive and DNP lists), built ${prAgo(log.generatedAt)}. Absence splits are small samples and don’t account for other changes.`));
    } else {
      panel.append(prEmpty("Starter / bench and teammate-absence splits aren’t available for this player (the box-score file for their team hasn’t been built yet)."));
    }
    // Injury report.
    const injuries = state.extras.injuries;
    const teamId = state.data.team?.id;
    if (!injuries) {
      panel.append(prEmpty("ESPN’s injury report couldn’t be loaded right now."));
    } else if (teamId) {
      const list = injuries.teams.get(teamId) || [];
      const own = list.find((item) => item.id === state.player.id || prFold(item.name) === prFold(state.player.name));
      const opponentId = state.extras.next?.opponent?.id;
      const opponentList = opponentId ? injuries.teams.get(opponentId) || [] : [];
      const block = prNode("div", "pr-injuries");
      block.append(prNode("h4", "", "Injury report"));
      if (own) block.append(prNode("p", `le-banner ${/out/i.test(own.status) ? "pr-bad" : ""}`, `${state.player.name}: ${own.status} — ${own.comment} (updated ${prWhen(own.date)})`));
      else block.append(prNode("p", "le-hint", `${state.player.name} isn’t on ESPN’s injury report.`));
      const addList = (label, items) => {
        const others = items.filter((item) => item !== own);
        if (!others.length) { block.append(prNode("p", "le-hint", `${label}: nobody listed.`)); return; }
        const ul = prNode("ul", "pr-injury-list");
        for (const item of others) {
          const li = prNode("li");
          li.append(prNode("strong", "", item.name), prNode("span", `pr-status ${/^out/i.test(item.status) ? "is-out" : "is-doubt"}`, item.status),
            prNode("small", "", `${item.comment || ""} · ${prWhen(item.date)}`));
          ul.append(li);
        }
        block.append(prNode("p", "le-label", label), ul);
      };
      addList(state.data.team.abbr || "Team", list);
      if (opponentId) addList(state.extras.next.opponent.abbr, opponentList);
      block.append(prSource(`Source: ESPN injury report, fetched ${prAgo(injuries.fetchedAt)}. Day-to-day and questionable players may still play; only “Out” means ruled out.`));
      panel.append(block);
    }
    return panel;
  }

  function renderMatchup(games, definition) {
    const panel = prPanel("Matchup");
    const next = state.extras.next;
    if (!state.extras.loaded) {
      panel.append(prLoading("Loading matchup data…"));
      return panel;
    }
    if (!next?.opponent) {
      panel.append(prEmpty("No upcoming opponent found, so matchup data isn’t shown."));
      return panel;
    }
    const opponent = next.opponent;
    const defense = state.extras.defense;
    const team = defense?.teams?.[opponent.id];
    panel.querySelector("h3").textContent = `Matchup: ${next.home ? "vs" : "@"} ${opponent.name}`;
    if (!team) {
      panel.append(prEmpty("Opponent defensive numbers aren’t available yet (they’re built daily from box scores)."));
    } else {
      const count = Object.keys(defense.teams).length;
      const group = prPositionGroup(state.player.pos);
      const relevant = new Set(definition.parts);
      const rows = [
        ["pts", "Points allowed"], ["reb", "Rebounds allowed"], ["ast", "Assists allowed"], ["fg3m", "3PM allowed"], ["fg3a", "3PA allowed"],
        ["stl", "Steals by opponents"], ["blk", "Blocks by opponents"], ["tov", "Turnovers forced"], ["pace", "Pace (possessions)"], ["drtg", "Defensive rating"],
      ];
      if (group) for (const stat of ["pts", "reb", "ast"]) rows.push([`${group}_${stat}`, `${{ G: "Guards", F: "Forwards", C: "Centers" }[group]}: ${stat === "pts" ? "points" : stat === "reb" ? "rebounds" : "assists"} allowed`]);
      const table = prNode("table");
      table.append(prNode("caption", "", `Per game, with rank among ${count} teams (1 = fewest allowed)`));
      const head = prNode("thead");
      const headRow = prNode("tr");
      for (const label of ["", "Season", "Rank", "Last 10", "Rank", "League avg"]) headRow.append(prNode("th", "", label));
      head.append(headRow);
      const tbody = prNode("tbody");
      const tier = (rank) => (!rank ? "" : rank <= Math.round(count / 3) ? "pr-tough" : rank > count - Math.round(count / 3) ? "pr-soft" : "");
      for (const [key, label] of rows) {
        if (team.season?.[key] === undefined) continue;
        const row = prNode("tr", relevant.has(key) || relevant.has(key.split("_")[1]) && key.startsWith(`${group}_`) ? "pr-relevant" : "");
        const rankCell = (rank) => prNode("td", tier(key === "pace" ? null : rank), rank ? `${rank}` : "—");
        row.append(prNode("th", "", label), prNode("td", "", prFixed(team.season[key])), rankCell(team.season.ranks?.[key]),
          prNode("td", "", prFixed(team.last10?.[key])), rankCell(team.last10?.ranks?.[key]), prNode("td", "", prFixed(defense.league?.[key])));
        tbody.append(row);
      }
      table.append(head, tbody);
      const wrap = prNode("div", "betting-table pr-table");
      wrap.append(table);
      panel.append(wrap);
      panel.append(prNode("p", "le-hint", `Higher ranks mean the opponent allows more (a friendlier matchup for overs). Pace rank 1 = slowest. ${group ? `Positional numbers use ESPN’s listed positions (${state.player.pos} → ${{ G: "guard", F: "forward", C: "center" }[group]}), which don’t always match on-court roles.` : "Positional splits aren’t shown because ESPN lists no position for this player."}`));
      panel.append(prSource(`Source: ESPN box scores for ${team.season.games} games, built ${prAgo(defense.generatedAt)}.`));
    }
    // Head-to-head history (this season and last).
    const history = games.filter((game) => game.oppId === opponent.id || game.opp === opponent.abbr);
    const h2h = propEvaluate(history.map((game) => propValue(game, definition)).filter((value) => value !== null), state.line, state.side);
    const block = prNode("div", "pr-h2h");
    block.append(prNode("h4", "", `vs ${opponent.abbr} since last season`));
    if (!history.length) {
      block.append(prNode("p", "le-hint", "No games against this opponent in the last two seasons."));
    } else {
      block.append(prNode("p", "", `${h2h.games} game${h2h.games === 1 ? "" : "s"} · avg ${prFixed(h2h.average)} ${definition.short}${state.line !== null ? ` · ${h2h.hits}/${h2h.decided} ${state.side}` : ""}${h2h.games < 4 ? " · small sample" : ""}`));
      const ul = prNode("ul", "pr-h2h-list");
      for (const game of history.slice(0, 8)) {
        const value = propValue(game, definition);
        ul.append(prNode("li", state.line === null ? "" : value > state.line ? "pr-good" : value < state.line ? "pr-bad" : "", `${game.day} ${game.home ? "vs" : "@"} ${game.opp}: ${value ?? "—"} (${prFixed(game.min, 0)} min)`));
      }
      block.append(ul);
    }
    panel.append(block);
    return panel;
  }

  function renderOdds(definition, windows) {
    const panel = prPanel("Odds and price");
    const implied = propImplied(state.odds);
    const tiles = prNode("div", "le-metrics");
    const tile = (label, value, note) => {
      const box = prNode("div", "le-metric");
      box.append(prNode("span", "", label), prNode("strong", "", value), prNode("small", "", note));
      tiles.append(box);
    };
    tile("Break-even", implied === null ? "—" : prPercent(implied, 1), implied === null ? "Enter American odds" : `Implied by ${propFormatOdds(state.odds)}${state.book ? ` at ${state.book}` : ""}`);
    tile("L10 hit rate", prPercent(windows.l10.hitRate), state.line === null ? "Enter a line" : `${windows.l10.hits}/${windows.l10.decided} — history, not a probability`);
    tile("Season hit rate", prPercent(windows.season.hitRate), state.line === null ? "Enter a line" : `${windows.season.hits}/${windows.season.decided} games`);
    panel.append(tiles);
    panel.append(prNode("p", "le-hint", "A price needs to win more often than its break-even to be profitable long-term. Past hit rates are noisy, especially over 5–10 games, so a hit rate above break-even isn’t proof of value."));

    // Manual quotes (saved with your account), e.g. Fanatics lines.
    const quotes = propQuotesFor(state.player.id, state.market);
    const addForm = prNode("form", "pr-quote-form");
    const quoteBook = prInput("text", { maxlength: 40, required: true, list: "pr-books", placeholder: "Sportsbook" });
    quoteBook.value = state.book || "Fanatics";
    const quoteLine = prInput("number", { step: "0.5", min: "0", max: "200", required: true });
    if (state.line !== null) quoteLine.value = String(state.line);
    const quoteSide = prSelect([["over", "Over"], ["under", "Under"]], state.side);
    const quotePrice = prInput("number", { step: "1", required: true, placeholder: "-110" });
    if (state.odds !== null) quotePrice.value = String(state.odds);
    const save = prNode("button", "", "Save price");
    save.type = "submit";
    const message = prNode("p", "le-message");
    message.setAttribute("role", "status");
    addForm.append(prField("Book", quoteBook), prField("Line", quoteLine), prField("Side", quoteSide), prField("Odds", quotePrice), save);
    addForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const price = Number(quotePrice.value);
      const lineValue = Number(quoteLine.value);
      if (!quoteBook.value.trim() || !Number.isFinite(lineValue) || !propValidOdds(price)) {
        message.textContent = "Enter a book, a line and American odds like -115 or +105.";
        message.classList.add("error");
        return;
      }
      propSaveQuote({ playerId: state.player.id, playerName: state.player.name, market: state.market, book: quoteBook.value.trim(), line: lineValue,
        side: quoteSide.value, price, gameDate: state.extras.next?.day || "" });
      renderSections();
    });
    const manual = prNode("div", "pr-quotes");
    manual.append(prNode("h4", "", "Your saved prices"), prNode("p", "le-hint", "Record lines you see at any sportsbook (including Fanatics) — they’re saved with your account. Each save is timestamped, so you can track moves."), addForm, message);
    if (quotes.length) manual.append(renderQuoteTable(quotes.map((quote) => ({ ...quote, source: "You" })), true));
    panel.append(manual);

    // Live odds from the scheduled fetch, when configured.
    const live = state.extras.liveOdds;
    const liveBlock = prNode("div", "pr-quotes");
    liveBlock.append(prNode("h4", "", "Live odds"));
    if (!state.extras.loaded) {
      liveBlock.append(prLoading("Checking for live odds…"));
    } else if (!live) {
      liveBlock.append(prEmpty("Live odds aren’t set up. They come from The Odds API through a scheduled GitHub Action, with the API key kept as a repository secret (never in the page). Manual prices above work without it."));
    } else {
      const rows = prLiveQuotes(live, state.player.name, state.market);
      if (!definition.odds) liveBlock.append(prEmpty(`The Odds API has no ${definition.label} market, so only manual prices are available.`));
      else if (!rows.length) liveBlock.append(prEmpty(`No live ${definition.label} prices for ${state.player.name} in the latest fetch (${prWhen(live.generatedAt)}). Books post props closer to tip-off, and the free plan covers a limited number of games.`));
      else liveBlock.append(renderQuoteTable(rows.map((row) => ({ book: row.bookTitle || row.book, line: row.line, side: row.side, price: row.price, updatedAt: row.lastUpdate, source: "The Odds API", previous: row.previous })), false));
      const fanatics = (live.bookmakers || []).some((key) => key === "fanatics");
      liveBlock.append(prSource(`Source: The Odds API, fetched ${prWhen(live.generatedAt)} (${prAgo(live.generatedAt)}). ${fanatics ? "" : "Fanatics isn’t included — The Odds API only offers it on paid plans — so enter Fanatics prices manually above."}`));
    }
    panel.append(liveBlock);

    // Best price for the current line and side across manual and live quotes.
    if (state.line !== null) {
      const latest = new Map();
      const pool = [...quotes.map((quote) => ({ book: quote.book, line: quote.line, side: quote.side, price: quote.price, at: quote.createdAt, source: "saved" })),
        ...(live ? prLiveQuotes(live, state.player.name, state.market).map((row) => ({ book: row.bookTitle || row.book, line: row.line, side: row.side, price: row.price, at: row.lastUpdate, source: "live" })) : [])];
      for (const quote of pool) {
        const key = `${quote.book.toLowerCase()}|${quote.side}`;
        const previous = latest.get(key);
        if (!previous || Date.parse(quote.at) > Date.parse(previous.at)) latest.set(key, quote);
      }
      const best = propBestPrice([...latest.values()], state.line, state.side);
      const others = [...latest.values()].filter((quote) => quote.side === state.side && quote.line !== state.line);
      const note = prNode("p", "le-banner");
      if (best) note.textContent = `Best ${state.side} ${state.line}: ${propFormatOdds(best.price)} at ${best.book} (break-even ${prPercent(propImplied(best.price), 1)}, ${best.source === "live" ? "live" : "your saved price"} from ${prWhen(best.at)}).`;
      else note.textContent = `No saved or live prices at exactly ${state.side} ${state.line} yet.`;
      panel.append(note);
      if (others.length) panel.append(prNode("p", "le-hint", `Other lines on file: ${others.map((quote) => `${quote.book} ${quote.line} (${propFormatOdds(quote.price)})`).join(", ")}. A different line is a different bet, so it isn’t compared on price.`));
    }
    return panel;
  }

  function renderQuoteTable(quotes, removable) {
    const table = prNode("table");
    const head = prNode("thead");
    const headRow = prNode("tr");
    for (const label of ["Book", "Side", "Line", "Odds", "Break-even", "Change", "Updated", ""]) headRow.append(prNode("th", "", label));
    head.append(headRow);
    const tbody = prNode("tbody");
    const sorted = [...quotes].sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    for (const quote of sorted) {
      // Movement vs the previous quote from the same book and side.
      const previous = quote.previous || sorted.find((other) => other !== quote && other.book.toLowerCase() === quote.book.toLowerCase() && other.side === quote.side &&
        String(other.updatedAt || other.createdAt) < String(quote.updatedAt || quote.createdAt));
      const move = propMovement(previous, quote);
      const moveText = !move || move.kind === "none" ? "" : move.kind === "line" ? `Line ${move.from} → ${move.to}` : `Price ${propFormatOdds(move.from)} → ${propFormatOdds(move.to)}`;
      const row = prNode("tr");
      row.append(prNode("td", "", quote.book), prNode("td", "", quote.side === "under" ? "Under" : "Over"), prNode("td", "", String(quote.line)),
        prNode("td", "", propFormatOdds(quote.price)), prNode("td", "", prPercent(propImplied(quote.price), 1)), prNode("td", "", moveText),
        prNode("td", "", prWhen(quote.updatedAt || quote.createdAt)));
      const cell = prNode("td");
      if (removable && quote.id) {
        const remove = prNode("button", "secondary pr-small", "Remove");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${quote.book} ${quote.side} ${quote.line}`);
        remove.addEventListener("click", () => {
          const store = propGetState();
          store.quotes = store.quotes.map((item) => (item.id === quote.id ? { id: item.id, deleted: true, createdAt: item.createdAt, updatedAt: new Date().toISOString() } : item));
          propSaveState();
          renderSections();
        });
        cell.append(remove);
      }
      row.append(cell);
      tbody.append(row);
    }
    table.append(head, tbody);
    const wrap = prNode("div", "betting-table pr-table");
    wrap.append(table);
    return wrap;
  }

  function renderProjection(games, definition) {
    const panel = prPanel("Projection calculator (estimate)");
    const recent = games.slice(0, 10).filter((game) => game.min > 0);
    const defaultMinutes = recent.length ? Math.round(recent.reduce((sum, game) => sum + game.min, 0) / recent.length * 2) / 2 : 30;
    if (!state.projection) state.projection = { minutes: defaultMinutes, weight: 60, matchup: true };
    const settings = state.projection;
    const minutes = prInput("number", { step: "0.5", min: "1", max: "48", value: settings.minutes });
    const weight = prInput("range", { min: "0", max: "100", step: "10", value: settings.weight });
    const weightLabel = prNode("small", "le-hint", `${settings.weight}% last 10 · ${100 - settings.weight}% full sample`);
    const matchup = prInput("checkbox");
    matchup.checked = settings.matchup;
    const controls = prNode("div", "pr-form-grid");
    const matchupField = prNode("label", "pr-check");
    matchupField.append(matchup, prNode("span", "", "Adjust for opponent (allowed vs league average, capped at ±10%)"));
    const weightField = prField("Recent-form weight", weight);
    weightField.append(weightLabel);
    controls.append(prField("Projected minutes", minutes), weightField, matchupField);
    const output = prNode("div", "pr-projection-output");
    panel.append(controls, output);

    const calculate = () => {
      settings.minutes = Number(minutes.value) || defaultMinutes;
      settings.weight = Number(weight.value);
      settings.matchup = matchup.checked;
      weightLabel.textContent = `${settings.weight}% last 10 · ${100 - settings.weight}% full sample`;
      // Opponent factor: product of each part's allowed/league ratio, weighted by the player's share of the market.
      let factor = 1;
      let factorNote = "No opponent adjustment.";
      const team = state.extras.defense?.teams?.[state.extras.next?.opponent?.id];
      const league = state.extras.defense?.league;
      if (settings.matchup && team && league) {
        const shares = definition.parts.map((part) => {
          const total = games.slice(0, 20).reduce((sum, game) => sum + (game[part] || 0), 0);
          return { part, total, ratio: league[part] ? (team.season[part] ?? league[part]) / league[part] : 1 };
        });
        const sum = shares.reduce((total, item) => total + item.total, 0);
        factor = sum ? shares.reduce((total, item) => total + item.ratio * (item.total / sum), 0) : 1;
        factorNote = `Opponent factor ${factor.toFixed(3)} (${state.extras.next.opponent.abbr} allows ${shares.map((item) => `${item.part.toUpperCase()} ${((item.ratio - 1) * 100).toFixed(1)}%`).join(", ")} vs league; capped at ±10%).`;
      } else if (settings.matchup) {
        factorNote = "Opponent data unavailable, so no adjustment.";
      }
      const projection = propProjection({ games: games.filter((game) => game.season === state.data.season).length >= 5 ? games.filter((game) => game.season === state.data.season) : games,
        market: definition, minutes: settings.minutes, recentWeight: settings.weight / 100, opponentFactor: factor, line: state.line, side: state.side });
      output.replaceChildren();
      if (!projection) {
        output.append(prEmpty("Not enough games with minutes to project."));
        return;
      }
      const tiles = prNode("div", "le-metrics");
      const add = (label, value, note) => {
        const box = prNode("div", "le-metric");
        box.append(prNode("span", "", label), prNode("strong", "", value), prNode("small", "", note));
        tiles.append(box);
      };
      add("Projected", prFixed(projection.mean), `${definition.short} in ${settings.minutes} min`);
      add("Per minute", prFixed(projection.perMinute, 3), `L10 ${prFixed(projection.recentPerMinute, 3)} · sample ${prFixed(projection.seasonPerMinute, 3)}`);
      if (state.line !== null && projection.probability !== null) {
        add(`Est. ${state.side} chance`, prPercent(projection.probability), `spread ±${prFixed(projection.sd)} from ${projection.samples} games`);
        const breakEven = propImplied(state.odds);
        if (breakEven !== null) {
          const edge = projection.probability - breakEven;
          add("vs break-even", `${edge >= 0 ? "+" : ""}${(edge * 100).toFixed(1)} pts`, `break-even ${prPercent(breakEven, 1)} at ${propFormatOdds(state.odds)}`);
        }
      }
      output.append(tiles, prNode("p", "le-hint", `${factorNote} The chance uses a normal approximation around the projection with the spread of the player’s recent games scaled to the projected minutes. It’s a rough model: it ignores blowouts, foul trouble, injuries and lineup changes, and small differences from break-even are within its error. Treat it as one input, not a verdict.`));
    };
    for (const control of [minutes, weight]) control.addEventListener("input", calculate);
    matchup.addEventListener("change", calculate);
    calculate();
    return panel;
  }

  function renderSave(definition, windows) {
    const panel = prPanel("Save to watchlist");
    const notes = document.createElement("textarea");
    notes.rows = 2;
    notes.maxLength = 1000;
    notes.placeholder = "Why you like or dislike this prop (saved with it)";
    notes.value = state.saveNotes || "";
    notes.addEventListener("input", () => { state.saveNotes = notes.value; });
    const save = prNode("button", "", "Save to watchlist");
    save.type = "button";
    const message = prNode("p", "le-message");
    message.setAttribute("role", "status");
    save.addEventListener("click", () => {
      if (state.line === null) {
        message.textContent = "Enter a line first.";
        return;
      }
      const next = state.extras.next;
      propSaveItem({
        playerId: state.player.id, playerName: state.player.name, team: state.data.team?.abbr || "", opponent: next?.opponent?.abbr || "",
        home: next ? next.home : null, gameDate: next?.day || "", gameId: next?.id || "", market: state.market, line: state.line, side: state.side,
        book: state.book, odds: state.odds, notes: notes.value.trim(), status: "watching",
        snapshot: {
          l5: windows.l5.hitRate, l10: windows.l10.hitRate, l20: windows.l20.hitRate, season: windows.season.hitRate,
          l10Avg: windows.l10.average, seasonAvg: windows.season.average, games: windows.season.games, savedFrom: "analyzer",
        },
      });
      message.textContent = "Saved. Find it under Watchlist.";
      notes.value = "";
      state.saveNotes = "";
    });
    const link = prNode("a", "le-text-link", "Open watchlist");
    link.href = "#betting/props?view=watchlist";
    const actions = prNode("div", "le-actions");
    actions.append(save, link);
    panel.append(prField("Notes", notes), actions, message);
    return panel;
  }

  // Start from the link's player, by id or by name (ambiguous names show choices instead of guessing).
  (async () => {
    if (query.playerId) {
      choosePlayer(query.playerId);
      return;
    }
    if (!query.player) {
      try {
        const slate = await prSlate();
        if (slate?.players?.length && !state.player) {
          const hint = prNode("p", "le-hint", `${slate.players.length} rotation players are on today’s slate — browse them in Today’s Slate.`);
          body.append(hint);
        }
      } catch { /* the slate is optional */ }
      return;
    }
    search.value = query.player;
    try {
      const index = await prPlayerIndex();
      const matches = prMatchPlayers(index, query.player);
      if (matches.length === 1) {
        choosePlayer(matches[0].id);
      } else if (!matches.length) {
        body.replaceChildren(prEmpty(`No active NBA player matches “${query.player}”. Check the spelling or search above.`));
      } else {
        playerChoices.append(prNode("p", "le-hint", `“${query.player}” matches more than one player. Choose one:`));
        for (const player of matches) {
          const button = prNode("button", "secondary", `${player.name} (${[player.pos, player.team].filter(Boolean).join(", ")})`);
          button.type = "button";
          button.addEventListener("click", () => choosePlayer(player.id));
          playerChoices.append(button);
        }
        body.replaceChildren(prEmpty("Pick the right player above."));
      }
    } catch (error) {
      body.replaceChildren(prError(`Couldn’t load the player list: ${error.message}`));
    }
  })();

  return root;
}

// ESPN player headshot (falls back to initials) and team logo.
function prHeadshot(playerId, name) {
  const wrap = prNode("span", "pr-headshot");
  wrap.dataset.initials = String(name || "").split(/\s+/).map((part) => part[0] || "").slice(0, 2).join("").toUpperCase();
  const image = document.createElement("img");
  image.src = `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${encodeURIComponent(playerId)}.png&w=96&h=70`;
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.remove(), { once: true });
  wrap.append(image);
  return wrap;
}

function prTeamLogo(abbr) {
  const image = document.createElement("img");
  image.className = "pr-team-logo";
  image.src = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/${encodeURIComponent(String(abbr || "").toLowerCase())}.png&w=40&h=40`;
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

function prTeamCell(abbr, prefix = "") {
  const cell = prNode("td", "pr-team-cell");
  if (prefix) cell.append(prNode("span", "pr-venue-text", prefix));
  cell.append(prTeamLogo(abbr), prNode("span", "", abbr));
  return cell;
}

// ---------- today's slate screener ----------

let prSlateSettings = { market: "points", lineSource: "auto", team: "", game: "", player: "", minL5: 0, minL10: 0, minL20: 0, minMinutes: 20, minAvg: 0,
  matchup: "", oddsMin: "", oddsMax: "", side: "over", sort: "l10", direction: -1 };

function createPropSlate() {
  const root = prNode("div", "pr-slate");
  root.append(prLoading("Loading today’s slate…"));
  Promise.all([prSlate(), prDefense().catch(() => null), prLiveOdds()]).then(([slate, defense, live]) => {
    if (!slate) {
      root.replaceChildren(prEmpty("Today’s slate hasn’t been built yet. It’s refreshed by the daily data job."));
      return;
    }
    renderSlate(root, slate, defense, live);
  }).catch((error) => root.replaceChildren(prError(`Couldn’t load the slate: ${error.message}`, () => root.replaceWith(createPropSlate()))));
  return root;
}

function renderSlate(root, slate, defense, live) {
  const settings = prSlateSettings;
  const columns = slate.columns;
  const col = (name) => columns.indexOf(name);
  const teamsById = new Map();
  for (const game of slate.games) {
    teamsById.set(String(game.home.id), { ...game.home, opp: game.away, home: true, game });
    teamsById.set(String(game.away.id), { ...game.away, opp: game.home, home: false, game });
  }
  const players = slate.players.map((player) => {
    const games = player.lines.map((line) => ({
      day: line[col("date")], opp: line[col("opp")], home: Boolean(line[col("home")]), starter: Boolean(line[col("starter")]),
      min: line[col("min")], pts: line[col("pts")], reb: line[col("reb")], ast: line[col("ast")], fg3m: line[col("fg3m")], fg3a: line[col("fg3a")],
      fga: line[col("fga")], stl: line[col("stl")], blk: line[col("blk")], tov: line[col("tov")],
    })).filter((game) => game.min > 0).reverse();
    return { ...player, games, slot: teamsById.get(String(player.team)) };
  }).filter((player) => player.slot);

  const panel = prPanel("Today’s slate");
  const generated = Date.parse(slate.generatedAt);
  panel.append(prNode("p", "le-hint", `${slate.games.length} games on ${slate.date} · ${players.length} rotation players (12+ minutes over their last 10). Hit rates show how often a line would have cleared in past games — they’re a research filter, not betting picks or probabilities.`));
  const controls = prNode("div", "pr-form-grid pr-slate-controls");
  const market = prSelect(propMarkets.map((item) => [item.id, item.label]), settings.market);
  const side = prSelect([["over", "Over"], ["under", "Under"]], settings.side);
  const lineSource = prSelect([["auto", "Live line, else season average"], ["live", "Live lines only"], ["average", "Season average (reference)"]], settings.lineSource);
  const team = prSelect([["", "All teams"], ...[...teamsById.values()].sort((a, b) => a.abbr.localeCompare(b.abbr)).map((item) => [String(item.id), item.abbr])], settings.team);
  const game = prSelect([["", "All games"], ...slate.games.map((item) => [item.id, `${item.away.abbr} @ ${item.home.abbr}`])], settings.game);
  const player = prInput("search", { placeholder: "Player name", maxlength: 60 });
  player.value = settings.player;
  const number = (value, attributes) => {
    const input = prInput("number", attributes);
    input.value = value;
    return input;
  };
  const minL5 = number(settings.minL5, { min: 0, max: 100, step: 10 });
  const minL10 = number(settings.minL10, { min: 0, max: 100, step: 10 });
  const minL20 = number(settings.minL20, { min: 0, max: 100, step: 10 });
  const minMinutes = number(settings.minMinutes, { min: 0, max: 48, step: 1 });
  const minAvg = number(settings.minAvg, { min: 0, max: 100, step: 0.5 });
  const matchup = prSelect([["", "Any matchup"], ["soft", "Soft (bottom third)"], ["neutral", "Middle third"], ["tough", "Tough (top third)"]], settings.matchup);
  const oddsMin = number(settings.oddsMin, { step: 1, placeholder: "-200" });
  const oddsMax = number(settings.oddsMax, { step: 1, placeholder: "+150" });
  controls.append(prField("Market", market), prField("Side", side), prField("Line", lineSource), prField("Team", team), prField("Game", game), prField("Player", player),
    prField("Min L5 hit %", minL5), prField("Min L10 hit %", minL10), prField("Min L20 hit %", minL20), prField("Min L10 minutes", minMinutes),
    prField("Min L10 average", minAvg), prField("Opponent matchup", matchup), prField("Odds from", oddsMin), prField("Odds to", oddsMax, "Applies to rows with live odds"));
  const status = prNode("p", "le-hint");
  status.setAttribute("aria-live", "polite");
  const tableWrap = prNode("div", "betting-table pr-table pr-slate-table");
  panel.append(controls, status, tableWrap,
    prSource(`Stats: ESPN box scores, built ${prWhen(slate.generatedAt)}${Number.isFinite(generated) ? ` (${prAgo(slate.generatedAt)})` : ""}. ${live ? `Lines: The Odds API, ${prWhen(live.generatedAt)}.` : "No live lines are configured, so “season average” reference lines are used — these are not sportsbook lines."}`));
  root.replaceChildren(panel);

  const read = () => {
    Object.assign(settings, {
      market: market.value, side: side.value, lineSource: lineSource.value, team: team.value, game: game.value, player: player.value.trim(),
      minL5: Number(minL5.value) || 0, minL10: Number(minL10.value) || 0, minL20: Number(minL20.value) || 0, minMinutes: Number(minMinutes.value) || 0,
      minAvg: Number(minAvg.value) || 0, matchup: matchup.value, oddsMin: oddsMin.value, oddsMax: oddsMax.value,
    });
  };

  const draw = () => {
    read();
    const definition = propMarket(settings.market);
    const count = defense ? Object.keys(defense.teams).length : 30;
    const rows = [];
    for (const entry of players) {
      if (settings.team && String(entry.team) !== settings.team) continue;
      if (settings.game && entry.slot.game.id !== settings.game) continue;
      if (settings.player && !prFold(entry.name).includes(prFold(settings.player))) continue;
      const liveRows = live ? prLiveQuotes(live, entry.name, settings.market).filter((row) => row.side === settings.side) : [];
      let line = null;
      let source = "";
      let price = null;
      let book = "";
      if (liveRows.length && settings.lineSource !== "average") {
        // Most common live line; best price at that line.
        const counts = new Map();
        for (const row of liveRows) counts.set(row.line, (counts.get(row.line) || 0) + 1);
        line = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
        const best = propBestPrice(liveRows, line, settings.side);
        price = best?.price ?? null;
        book = best?.bookTitle || best?.book || "";
        source = "live";
      } else if (settings.lineSource !== "live") {
        const values = entry.games.map((game) => propValue(game, definition)).filter((value) => value !== null);
        if (values.length) {
          line = Math.floor(values.reduce((sum, value) => sum + value, 0) / values.length) + 0.5;
          source = "avg";
        }
      }
      if (line === null) continue;
      const windows = propWindows(entry.games, definition, line, settings.side, null);
      const l10Minutes = entry.games.slice(0, 10).reduce((sum, game) => sum + game.min, 0) / Math.max(1, Math.min(10, entry.games.length));
      const opponentId = String(entry.slot.opp.id);
      const ranks = defense?.teams?.[opponentId]?.season?.ranks || {};
      const rankValues = definition.parts.map((part) => ranks[part]).filter(Boolean);
      const rank = rankValues.length === definition.parts.length ? rankValues.reduce((sum, value) => sum + value, 0) / rankValues.length : null;
      const third = Math.round(count / 3);
      const matchupTier = rank === null ? "" : rank <= third ? "tough" : rank > count - third ? "soft" : "neutral";
      const pct = (value) => (value === null ? -1 : value * 100);
      if (pct(windows.l5.hitRate) < settings.minL5 || pct(windows.l10.hitRate) < settings.minL10 || pct(windows.l20.hitRate) < settings.minL20) continue;
      if (l10Minutes < settings.minMinutes) continue;
      if ((windows.l10.average ?? 0) < settings.minAvg) continue;
      if (settings.matchup && matchupTier !== settings.matchup) continue;
      if ((settings.oddsMin !== "" || settings.oddsMax !== "") && price !== null) {
        if (settings.oddsMin !== "" && price < Number(settings.oddsMin)) continue;
        if (settings.oddsMax !== "" && price > Number(settings.oddsMax)) continue;
      } else if ((settings.oddsMin !== "" || settings.oddsMax !== "") && price === null) {
        continue;
      }
      rows.push({ entry, line, source, price, book, windows, l10Minutes, rank, matchupTier,
        game: `${entry.slot.home ? "vs" : "@"} ${entry.slot.opp.abbr}` });
    }
    const sorters = {
      player: (row) => row.entry.name, team: (row) => row.entry.slot.abbr, game: (row) => row.game, line: (row) => row.line, odds: (row) => row.price ?? -Infinity,
      l5: (row) => row.windows.l5.hitRate ?? -1, l10: (row) => row.windows.l10.hitRate ?? -1, l20: (row) => row.windows.l20.hitRate ?? -1,
      avg: (row) => row.windows.l10.average ?? -1, min: (row) => row.l10Minutes, rank: (row) => row.rank ?? -1,
    };
    const key = sorters[settings.sort] ? settings.sort : "l10";
    rows.sort((a, b) => {
      const x = sorters[key](a);
      const y = sorters[key](b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * settings.direction || a.entry.name.localeCompare(b.entry.name);
    });
    status.textContent = `${rows.length} ${rows.length === 1 ? "prop" : "props"} match. Click a row to open it in the analyzer.`;
    const table = prNode("table");
    const head = prNode("thead");
    const headRow = prNode("tr");
    const headers = [["player", "Player"], ["team", "Team"], ["game", "Game"], ["line", "Line"], ["odds", "Odds"], ["l5", "L5"], ["l10", "L10"], ["l20", "L20"],
      ["avg", "L10 avg"], ["min", "L10 min"], ["rank", "Opp rank"]];
    for (const [id, label] of headers) {
      const th = prNode("th");
      th.setAttribute("aria-sort", settings.sort === id ? (settings.direction > 0 ? "ascending" : "descending") : "none");
      const button = prNode("button", "pr-sort", `${label}${settings.sort === id ? (settings.direction > 0 ? " ▲" : " ▼") : ""}`);
      button.type = "button";
      button.addEventListener("click", () => {
        if (settings.sort === id) settings.direction *= -1;
        else { settings.sort = id; settings.direction = ["player", "team", "game"].includes(id) ? 1 : -1; }
        draw();
      });
      th.append(button);
      headRow.append(th);
    }
    head.append(headRow);
    const tbody = prNode("tbody");
    for (const row of rows.slice(0, 300)) {
      const tr = prNode("tr", "pr-slate-row");
      const href = propResearchHref({ playerId: row.entry.id, market: settings.market, line: row.line, side: settings.side, odds: row.price ?? "", book: row.book });
      const link = prNode("a", "", row.entry.name);
      link.href = href;
      const nameCell = prNode("td", "pr-player-cell");
      nameCell.append(prHeadshot(row.entry.id, row.entry.name), link);
      const rate = (result) => {
        const cell = prNode("td", result.hitRate === null ? "" : result.hitRate >= 0.5 ? "positive" : "negative", result.hitRate === null ? "—" : `${result.hits}/${result.decided}`);
        cell.title = prPercent(result.hitRate);
        return cell;
      };
      const lineCell = prNode("td", "", String(row.line));
      lineCell.append(prNode("small", "pr-note", row.source === "live" ? " live" : " avg"));
      tr.append(nameCell, prTeamCell(row.entry.slot.abbr), prTeamCell(row.entry.slot.opp.abbr, row.entry.slot.home ? "vs" : "@"), lineCell,
        prNode("td", "", row.price === null ? "—" : `${propFormatOdds(row.price)}${row.book ? ` ${row.book}` : ""}`),
        rate(row.windows.l5), rate(row.windows.l10), rate(row.windows.l20), prNode("td", "", prFixed(row.windows.l10.average)),
        prNode("td", "", prFixed(row.l10Minutes)), prNode("td", row.matchupTier === "soft" ? "positive" : row.matchupTier === "tough" ? "negative" : "", row.rank === null ? "—" : prFixed(row.rank, 0)));
      tr.addEventListener("click", (event) => { if (!event.target.closest("a")) location.hash = href; });
      tbody.append(tr);
    }
    table.append(head, tbody);
    if (!rows.length) tableWrap.replaceChildren(prEmpty(settings.lineSource === "live" && !live ? "No live lines are available. Switch the line source to season average, or set up live odds." : "No props match these filters."));
    else tableWrap.replaceChildren(table);
    if (rows.length > 300) tableWrap.append(prNode("p", "le-hint", `Showing the first 300 of ${rows.length}. Narrow the filters to see the rest.`));
  };
  for (const control of [market, side, lineSource, team, game, matchup]) control.addEventListener("change", draw);
  for (const control of [player, minL5, minL10, minL20, minMinutes, minAvg, oddsMin, oddsMax]) control.addEventListener("input", draw);
  draw();
  const note = prNode("p", "le-hint", "Opp rank: the opponent’s season rank for allowing this stat (1 = fewest allowed; combos average the parts). Green = bottom third, red = top third.");
  panel.append(note);
}

// ---------- watchlist and research journal ----------

function createPropWatchlist(betEntries = []) {
  const root = prNode("div", "pr-watchlist");
  const draw = () => {
    const items = propActiveItems();
    const panel = prPanel("Watchlist and research journal");
    panel.append(prNode("p", "le-hint", "Props you’ve saved from the analyzer or slate, with the numbers at the time you saved them. Notes and results sync with your account."));
    if (!items.length) {
      panel.append(prEmpty("Nothing saved yet. Open a prop in Prop Research and choose “Save to watchlist”."));
      root.replaceChildren(panel);
      return;
    }
    const counts = { watching: 0, bet: 0, passed: 0, won: 0, lost: 0, push: 0 };
    for (const item of items) counts[item.status || "watching"] = (counts[item.status || "watching"] || 0) + 1;
    const decided = counts.won + counts.lost;
    panel.append(prNode("p", "", `${items.length} saved · ${counts.watching} watching · ${counts.bet} bet · ${counts.passed} passed · ${counts.won}–${counts.lost}${counts.push ? `–${counts.push}` : ""} graded${decided ? ` (${prPercent(counts.won / decided)})` : ""}`));
    const filter = prSelect([["", "All"], ["watching", "Watching"], ["bet", "Bet placed"], ["passed", "Passed"], ["won", "Won"], ["lost", "Lost"], ["push", "Push"]], root.dataset.filter || "");
    filter.addEventListener("change", () => { root.dataset.filter = filter.value; draw(); });
    panel.append(prField("Show", filter));
    const list = prNode("ul", "pr-watch-list");
    const bettingEntries = betEntries.filter((entry) => entry.channel === "betting");
    for (const item of items.filter((entry) => !filter.value || (entry.status || "watching") === filter.value)) {
      const definition = propMarket(item.market);
      const li = prNode("li", "pr-watch-item");
      const title = prNode("a", "pr-watch-title", `${item.playerName} ${item.side === "under" ? "Under" : "Over"} ${item.line} ${definition?.label || item.market}`);
      title.href = propResearchHref({ playerId: item.playerId, market: item.market, line: item.line, side: item.side, odds: item.odds ?? "", book: item.book });
      const meta = [item.team && item.opponent ? `${item.team} ${item.home === false ? "@" : "vs"} ${item.opponent}` : item.team, item.gameDate,
        item.odds ? `${propFormatOdds(item.odds)}${item.book ? ` ${item.book}` : ""}` : item.book, `saved ${prWhen(item.createdAt)}`].filter(Boolean).join(" · ");
      const snapshot = item.snapshot || {};
      const stats = `At save: L5 ${prPercent(snapshot.l5)} · L10 ${prPercent(snapshot.l10)} · L20 ${prPercent(snapshot.l20)} · season ${prPercent(snapshot.season)} · L10 avg ${prFixed(snapshot.l10Avg)}${item.odds ? ` · break-even ${prPercent(propImplied(item.odds), 1)}` : ""}`;
      const status = prSelect([["watching", "Watching"], ["bet", "Bet placed"], ["passed", "Passed"], ["won", "Won"], ["lost", "Lost"], ["push", "Push"]], item.status || "watching");
      status.setAttribute("aria-label", `Status for ${item.playerName}`);
      status.addEventListener("change", () => { propSaveItem({ ...item, status: status.value }); draw(); });
      const notes = document.createElement("textarea");
      notes.rows = 2;
      notes.maxLength = 1000;
      notes.value = item.notes || "";
      notes.setAttribute("aria-label", `Notes for ${item.playerName}`);
      notes.placeholder = "Notes";
      notes.addEventListener("change", () => propSaveItem({ ...item, notes: notes.value.trim() }));
      const linkBet = prSelect([["", "Not linked to a bet"], ...bettingEntries.slice(0, 200).map((entry) => [entry.id, `${entry.title}${entry.status ? ` (${entry.status})` : ""}`.slice(0, 80)])], item.betEntryId || "");
      linkBet.setAttribute("aria-label", `Linked bet for ${item.playerName}`);
      linkBet.addEventListener("change", () => {
        const bet = bettingEntries.find((entry) => entry.id === linkBet.value);
        const result = bet && ["won", "lost", "push"].includes(bet.status) ? bet.status : bet ? "bet" : item.status;
        propSaveItem({ ...item, betEntryId: linkBet.value, status: result });
        draw();
      });
      const linked = bettingEntries.find((entry) => entry.id === item.betEntryId);
      const remove = prNode("button", "secondary le-danger", "Remove");
      remove.type = "button";
      remove.addEventListener("click", () => { propRemoveItem(item.id); draw(); });
      const actions = prNode("div", "le-actions");
      actions.append(prField("Status", status), prField("Linked bet", linkBet), remove);
      li.append(title, prNode("p", "le-hint", meta), prNode("p", "pr-snapshot", stats));
      if (linked) li.append(prNode("p", "le-hint", `Linked bet: ${linked.title} — ${linked.status || "open"}`));
      li.append(notes, actions);
      list.append(li);
    }
    panel.append(list);
    root.replaceChildren(panel);
  };
  draw();
  return root;
}
