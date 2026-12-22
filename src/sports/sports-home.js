// Sports homepage pieces (the "command center" layout built by createSportsHub in index.html): a broadcast-style
// score ticker, the featured-game hero, the My Teams panel and the F1 next-race card. Everything reads ESPN's public
// scoreboard/schedule feeds (the same ones the scoreboards use) or files in data/; nothing here invents numbers.
// Pure helpers (sh*) at the top are tested in tests/sports-home.test.js.

// ---------- pure helpers ----------

/** Competitors in away, home order. */
function shTeams(event) {
  return [...(event?.competitions?.[0]?.competitors || [])].sort((a, b) => (a.homeAway === "away" ? -1 : b.homeAway === "away" ? 1 : 0));
}

function shState(event) {
  const type = event?.competitions?.[0]?.status?.type || {};
  const state = ["pre", "in", "post"].includes(type.state) ? type.state : "pre";
  // ESPN marks postponed / canceled / suspended games with their own names.
  const special = /postpon|cancel|suspend|delay/i.test(`${type.name || ""} ${type.description || ""}`) ? (type.shortDetail || type.description || "Postponed") : "";
  return { state, detail: type.shortDetail || type.detail || type.description || "", completed: Boolean(type.completed), special };
}

/** "W-L" record from a competitor. */
function shRecord(competitor) {
  return competitor?.records?.find((record) => record.type === "total" || record.name === "overall")?.summary || competitor?.records?.[0]?.summary || "";
}

function shWinPct(competitor) {
  const parts = shRecord(competitor).split("-").map(Number).filter(Number.isFinite);
  if (parts.length < 2 || parts[0] + parts[1] === 0) return 0.5;
  return parts[0] / (parts[0] + parts[1] + (parts[2] || 0));
}

/**
 * The game to feature: live games with a followed team, then other live games (closest score first, then the better
 * combined record), then followed teams' next games, then the next to start, then the most recent final.
 */
function shPickFeatured(events, isFollowed = () => false) {
  const games = (events || []).filter((event) => shTeams(event).length >= 2 && !shState(event).special);
  if (!games.length) return null;
  const followed = (event) => shTeams(event).some((team) => isFollowed(team.team?.id));
  const margin = (event) => {
    const [a, b] = shTeams(event).map((team) => Number(team.score));
    return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) : 99;
  };
  const quality = (event) => shTeams(event).reduce((sum, team) => sum + shWinPct(team), 0);
  const rank = (event) => {
    const { state } = shState(event);
    const mine = followed(event);
    if (state === "in") return mine ? 0 : 1;
    if (state === "pre") return mine ? 2 : 3;
    return mine ? 3.5 : 4;
  };
  return [...games].sort((a, b) => rank(a) - rank(b)
    || (shState(a).state === "in" ? margin(a) - margin(b) || quality(b) - quality(a) : 0)
    || (shState(a).state === "pre" ? Date.parse(a.date) - Date.parse(b.date) || quality(b) - quality(a) : 0)
    || (shState(a).state === "post" ? Date.parse(b.date) - Date.parse(a.date) : 0))[0];
}

/** Last results for a team from an ESPN team schedule, oldest → newest: [{ result: "W"|"L"|"D", score, opp, date }]. */
function shForm(schedule, teamId, count = 5) {
  const done = (schedule?.events || []).filter((event) => event.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return done.slice(-count).map((event) => {
    const teams = event.competitions[0].competitors || [];
    const self = teams.find((team) => String(team.team?.id) === String(teamId));
    const other = teams.find((team) => String(team.team?.id) !== String(teamId));
    const score = (team) => Number(team?.score?.value ?? team?.score?.displayValue ?? team?.score);
    const mine = score(self);
    const theirs = score(other);
    const result = self?.winner ? "W" : other?.winner ? "L" : Number.isFinite(mine) && Number.isFinite(theirs) && mine === theirs ? "D" : Number.isFinite(mine) && Number.isFinite(theirs) ? (mine > theirs ? "W" : "L") : "?";
    return { result, score: Number.isFinite(mine) && Number.isFinite(theirs) ? `${mine}–${theirs}` : "", opp: other?.team?.abbreviation || "", date: event.date, home: self?.homeAway === "home" };
  });
}

/** Next scheduled game for a team from its schedule. */
function shNextGame(schedule, teamId, now = Date.now()) {
  return (schedule?.events || []).filter((event) => !event.competitions?.[0]?.status?.type?.completed && Date.parse(event.date) >= now - 4 * 3600 * 1000)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0] || null;
}

/** "2d 4h", "3h 12m", "12m" until a time (null when past). */
function shCountdown(iso, now = Date.now()) {
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return `${Math.max(1, minutes)}m`;
}

/** Win probability for the home team from a live scoreboard situation or a game summary (null when ESPN gives none). */
function shWinProbability(event, summary) {
  const live = event?.competitions?.[0]?.situation?.lastPlay?.probability;
  if (live && Number.isFinite(live.homeWinPercentage)) return { home: live.homeWinPercentage, source: "live" };
  const series = summary?.winprobability;
  const last = Array.isArray(series) && series.length ? series[series.length - 1] : null;
  if (last && Number.isFinite(last.homeWinPercentage)) return { home: last.homeWinPercentage, source: "summary" };
  return null;
}

/** Next F1 round from data/motorsports/f1.json (or null), and the latest completed one. */
function shF1Rounds(data, now = Date.now()) {
  const rounds = (data?.rounds || []).filter((round) => Date.parse(round.start));
  const next = rounds.filter((round) => Date.parse(round.start) + 3 * 3600 * 1000 >= now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0] || null;
  const last = rounds.filter((round) => round.results?.length).sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0] || null;
  return { next, last, total: rounds.length };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { shTeams, shState, shRecord, shPickFeatured, shForm, shNextGame, shCountdown, shWinProbability, shF1Rounds };
}

// ---------- page (browser) ----------

(function sportsStyles() {
  if (typeof document === "undefined" || document.getElementById("sports-css")) return;
  const link = document.createElement("link");
  link.id = "sports-css";
  link.rel = "stylesheet";
  link.href = "src/sports/sports.css";
  document.head.append(link);
})();

// The site's masthead is sticky; the ticker sticks right below it.
(function sportsMastheadOffset() {
  if (typeof document === "undefined") return;
  const masthead = document.querySelector(".masthead");
  if (!masthead) return;
  const set = () => document.documentElement.style.setProperty("--sh-masthead", `${masthead.offsetHeight}px`);
  set();
  if (typeof ResizeObserver === "function") new ResizeObserver(set).observe(masthead);
})();

const shCache = new Map();
/** Cached JSON fetch (ttl in ms); failed requests aren't cached. */
function shFetch(url, ttl = 60 * 1000) {
  const hit = shCache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = fetch(url).then((response) => {
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  }).catch((error) => { shCache.delete(url); throw error; });
  shCache.set(url, { at: Date.now(), promise });
  return promise;
}

function shLeaguePath(sport) {
  return typeof sportsLeague === "function" ? sportsLeague(sport).path : "basketball/nba";
}

function shSchedule(sport, teamId) {
  return shFetch(`https://site.api.espn.com/apis/site/v2/sports/${shLeaguePath(sport)}/teams/${encodeURIComponent(teamId)}/schedule`, 30 * 60 * 1000);
}

function shLogo(team, className = "sh-logo") {
  const src = team?.logo || team?.logos?.[0]?.href || "";
  if (!/^https:\/\//.test(src)) {
    const empty = element("span", `${className} is-empty`, (team?.abbreviation || "?").slice(0, 3));
    empty.setAttribute("aria-hidden", "true");
    return empty;
  }
  const image = document.createElement("img");
  image.className = className;
  image.src = src;
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => image.replaceWith(element("span", `${className} is-empty`, (team?.abbreviation || "?").slice(0, 3))), { once: true });
  return image;
}

function shColor(team) {
  return /^[0-9a-f]{6}$/i.test(team?.color || "") ? `#${team.color}` : "";
}

function shFormStrip(form) {
  const strip = element("span", "sh-form");
  strip.setAttribute("aria-label", form.length ? `Last ${form.length}: ${form.map((game) => game.result).join(" ")}` : "No recent results");
  for (const game of form) {
    const chip = element("i", `is-${game.result === "W" ? "win" : game.result === "L" ? "loss" : game.result === "D" ? "draw" : "unknown"}`, game.result);
    chip.title = [game.home ? "vs" : "@", game.opp, game.score].filter(Boolean).join(" ");
    strip.append(chip);
  }
  return strip;
}

function shTime(iso, options = { hour: "numeric", minute: "2-digit" }) {
  const time = Date.parse(iso || "");
  return Number.isFinite(time) ? new Date(time).toLocaleString(undefined, options) : "";
}

// ---------- ticker ----------

/**
 * Broadcast-style score ticker. update(sport, events) is called whenever a scoreboard refreshes (no polling of its
 * own for the active league); other followed leagues are fetched with a 1-minute cache when the active one refreshes.
 * onOpen(sport, event) opens a game.
 */
function createSportsTicker({ onOpen }) {
  const root = element("section", "sh-ticker");
  root.setAttribute("aria-label", "Live scores");
  const filters = element("div", "sh-ticker-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Ticker leagues");
  const track = element("ol", "sh-ticker-track");
  const prev = element("button", "sh-ticker-arrow is-prev", "‹");
  prev.type = "button";
  prev.setAttribute("aria-label", "Scroll scores left");
  const next = element("button", "sh-ticker-arrow is-next", "›");
  next.type = "button";
  next.setAttribute("aria-label", "Scroll scores right");
  const viewport = element("div", "sh-ticker-viewport");
  viewport.append(track);
  root.append(filters, prev, viewport, next);
  const boards = new Map(); // sport -> { events, at }
  let filter = "all";
  const scrollBy = (direction) => viewport.scrollBy({ left: direction * viewport.clientWidth * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  prev.addEventListener("click", () => scrollBy(-1));
  next.addEventListener("click", () => scrollBy(1));
  const syncArrows = () => {
    prev.disabled = viewport.scrollLeft <= 2;
    next.disabled = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 2;
  };
  viewport.addEventListener("scroll", syncArrows, { passive: true });

  const leaguesShown = () => [...boards.keys()].filter((sport) => (boards.get(sport).events || []).length);
  const draw = () => {
    const leagues = leaguesShown();
    if (filter !== "all" && !leagues.includes(filter)) filter = "all";
    filters.replaceChildren();
    for (const id of ["all", ...leagues]) {
      const button = element("button", "", id === "all" ? "All" : sportsLeague(id).label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(filter === id));
      button.addEventListener("click", () => { filter = id; draw(); });
      filters.append(button);
    }
    track.replaceChildren();
    const items = [];
    for (const sport of leagues) {
      if (filter !== "all" && filter !== sport) continue;
      for (const event of boards.get(sport).events) items.push({ sport, event });
    }
    const order = { in: 0, pre: 1, post: 2 };
    const followed = (item) => shTeams(item.event).some((team) => typeof isFollowingTeamId === "function" && isFollowingTeamId(item.sport, team.team?.id));
    items.sort((a, b) => Number(followed(b)) - Number(followed(a)) || order[shState(a.event).state] - order[shState(b.event).state] || Date.parse(a.event.date) - Date.parse(b.event.date));
    if (!items.length) track.append(element("li", "sh-ticker-empty", "No games today in these leagues."));
    for (const { sport, event } of items) track.append(tickerItem(sport, event, followed({ sport, event })));
    requestAnimationFrame(syncArrows);
  };
  const tickerItem = (sport, event, isMine) => {
    const status = shState(event);
    const item = element("li", `sh-tick is-${status.state}${status.special ? " is-special" : ""}${isMine ? " is-mine" : ""}`);
    const button = element("button", "sh-tick-button");
    button.type = "button";
    const situation = event.competitions?.[0]?.situation;
    const teams = shTeams(event);
    const top = element("span", "sh-tick-top");
    top.append(element("b", "", sportsLeague(sport).label), status.state === "in" ? element("span", "sh-live", status.detail || "Live")
      : element("span", "", status.special || (status.state === "pre" ? shTime(event.date) : status.detail || "Final")));
    button.append(top);
    for (const team of teams) {
      const row = element("span", `sh-tick-team${status.completed && team.winner ? " is-winner" : ""}`);
      row.append(shLogo(team.team, "sh-tick-logo"), element("strong", "", team.team?.abbreviation || team.team?.shortDisplayName || "—"));
      if (situation?.possession && String(situation.possession) === String(team.team?.id)) row.append(element("i", "sh-possession", "●"));
      if (status.state !== "pre") {
        const digit = element("b", "sh-tick-score", String(team.score ?? ""));
        channelMotion.score(digit, "ticker:" + [sport,event.id,team.team?.id].join(":"), shColor(team.team), status.state === "in");
        row.append(digit);
      }
      button.append(row);
    }
    if (status.state === "in" && situation?.downDistanceText) button.append(element("small", "sh-tick-note", situation.downDistanceText));
    const names = teams.map((team) => `${team.team?.displayName || team.team?.abbreviation} ${status.state !== "pre" ? team.score ?? "" : ""}`).join(", ");
    button.setAttribute("aria-label", `${sportsLeague(sport).label}: ${names}. ${status.special || status.detail}`);
    button.addEventListener("click", () => onOpen(sport, event));
    item.append(button);
    return item;
  };
  // Other followed leagues: refreshed (1-minute cache) whenever the active league's scoreboard refreshes.
  const followedLeagues = () => [...new Set((typeof followedNbaTeams !== "undefined" ? followedNbaTeams : []).map((team) => followedTeamSport(team)))];
  const loadOthers = (activeSport) => {
    const day = (typeof sportsLeagueToday === "function" ? sportsLeagueToday() : new Date().toISOString().slice(0, 10)).replaceAll("-", "");
    for (const sport of followedLeagues()) {
      if (sport === activeSport || typeof sportsLeague !== "function") continue;
      const league = sportsLeague(sport);
      const params = new URLSearchParams({ dates: day });
      if (league.groups) params.set("groups", league.groups);
      shFetch(`https://site.api.espn.com/apis/site/v2/sports/${league.path}/scoreboard?${params}`, 60 * 1000)
        .then((data) => {
          const known = boards.get(sport);
          boards.set(sport, { events: data.events || [], at: Date.now() });
          draw();
          if (!known) root.onBoards?.(); // a league's games arrived for the first time (My Teams uses them)
        })
        .catch(() => {});
    }
  };
  root.boards = boards;
  root.update = (sport, events) => {
    boards.set(sport, { events: events || [], at: Date.now() });
    draw();
    loadOthers(sport);
  };
  root.setActive = (sport) => {
    // Keep only the active league and followed leagues in the ticker.
    const keep = new Set([sport, ...followedLeagues()]);
    for (const key of [...boards.keys()]) if (!keep.has(key)) boards.delete(key);
    draw();
  };
  draw();
  return root;
}

// ---------- featured hero ----------

/**
 * Big featured-game panel. options: { sport, summary, onOpen }. Adapts to pregame (countdown, line, venue),
 * live (pulsing badge, clock, win probability when ESPN reports it) and final (result, top performers).
 */
function createSportsHero(event, { sport, summary = null, onOpen }) {
  const league = sportsLeague(sport);
  const competition = event.competitions?.[0] || {};
  const status = shState(event);
  const teams = shTeams(event);
  const [away, home] = teams;
  const hero = element("article", `sh-hero is-${status.state}`);
  hero.style.setProperty("--team-a", shColor(away?.team) || "#3a4558");
  hero.style.setProperty("--team-b", shColor(home?.team) || "#55607a");
  const top = element("div", "sh-hero-top");
  const badge = status.state === "in" ? element("span", "sh-live is-large", "Live") : element("span", "sh-hero-kicker", status.special || (status.state === "pre" ? "Up next" : "Final"));
  top.append(element("span", "sh-hero-league", league.label), badge);
  const notes = [competition.notes?.[0]?.headline, competition.series?.summary].filter(Boolean);
  if (notes.length) top.append(element("span", "sh-hero-note", notes[0]));
  hero.append(top);

  const board = element("div", "sh-hero-board");
  const side = (team, label) => {
    const box = element("div", `sh-hero-team is-${label}`);
    box.append(shLogo(team?.team, "sh-hero-logo"));
    const name = element("div", "sh-hero-name");
    const link = typeof leagueTeamLink === "function" && team?.team ? leagueTeamLink(sport, team.team, team.team.shortDisplayName || team.team.displayName || "")
      : element("strong", "", team?.team?.shortDisplayName || team?.team?.displayName || "");
    link.classList?.add("sh-hero-team-name");
    name.append(link, element("small", "", [shRecord(team), label === "home" ? "Home" : "Away"].filter(Boolean).join(" · ")));
    const form = element("span", "sh-hero-form");
    name.append(form);
    if (team?.team?.id) shSchedule(sport, team.team.id).then((schedule) => form.replaceChildren(shFormStrip(shForm(schedule, team.team.id)))).catch(() => {});
    box.append(name);
    return box;
  };
  const center = element("div", "sh-hero-center");
  if (status.state === "pre") {
    const countdown = shCountdown(event.date);
    center.append(element("span", "sh-hero-when", shTime(event.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })),
      element("strong", "sh-hero-countdown", countdown ? `Starts in ${countdown}` : "Starting soon"));
    const odds = competition.odds?.[0];
    if (odds?.details || Number.isFinite(odds?.overUnder)) center.append(element("small", "sh-hero-line", [odds.details, Number.isFinite(odds.overUnder) ? `O/U ${odds.overUnder}` : ""].filter(Boolean).join(" · ")));
  } else {
    const score = element("div", "sh-hero-score");
    score.append(element("b", away?.winner ? "is-winner" : "", String(away?.score ?? "–")), element("span", "", "–"), element("b", home?.winner ? "is-winner" : "", String(home?.score ?? "–")));
    score.querySelectorAll("b").forEach((digit, i) => channelMotion.score(digit, "hero:" + [sport,event.id,i].join(":"), shColor(teams[i]?.team), status.state === "in"));
    center.append(score, element("span", "sh-hero-clock", status.detail));
  }
  board.append(side(away, "away"), center, side(home, "home"));
  hero.append(board);
  // Points by period (sports-viz.js), once the game has linescores.
  const periods = status.state !== "pre" && typeof svPeriodChart === "function" ? svPeriodChart(teams, { large: true, sport }) : null;
  if (periods) hero.append(periods);

  // Win probability (only when ESPN provides it).
  const probability = status.state === "in" ? shWinProbability(event, summary) : null;
  if (probability) {
    const bar = element("div", "sh-prob");
    bar.setAttribute("role", "img");
    const homePct = Math.round(probability.home * 1000) / 10;
    bar.setAttribute("aria-label", `Win probability: ${home?.team?.abbreviation} ${homePct}%, ${away?.team?.abbreviation} ${Math.round((100 - homePct) * 10) / 10}% (ESPN)`);
    const fill = element("i", "");
    fill.style.setProperty("--home", `${homePct}%`);
    bar.append(element("span", "", `${away?.team?.abbreviation} ${Math.round(100 - homePct)}%`), fill, element("span", "", `${home?.team?.abbreviation} ${Math.round(homePct)}%`));
    hero.append(bar, element("small", "sh-hero-source", "Win probability from ESPN"));
  }

  // Featured performers: each team's top leader (portrait + stat).
  const performers = element("div", "sh-hero-players");
  for (const team of teams) {
    const group = (team.leaders || []).find((item) => item.leaders?.length);
    const leader = group?.leaders?.[0];
    if (!leader?.athlete) continue;
    const card = element("div", "sh-hero-player");
    const portrait = element("span", "sh-portrait");
    portrait.style.setProperty("--team", shColor(team.team) || "var(--muted)");
    const src = leader.athlete.headshot?.href || leader.athlete.headshot;
    if (typeof src === "string" && /^https:\/\//.test(src)) {
      const image = document.createElement("img");
      image.src = src;
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove(), { once: true });
      portrait.append(image);
    }
    portrait.dataset.initials = (leader.athlete.displayName || "").split(/\s+/).map((part) => part[0]).slice(0, 2).join("");
    const info = element("span", "sh-hero-player-info");
    info.append(element("strong", "", leader.athlete.shortName || leader.athlete.displayName || ""), element("b", "", leader.displayValue || ""),
      element("small", "", `${team.team?.abbreviation || ""} · ${group.displayName || group.shortDisplayName || ""}`));
    card.append(portrait, info);
    performers.append(card);
  }
  if (performers.children.length) hero.append(performers);

  const foot = element("div", "sh-hero-foot");
  const venue = competition.venue;
  const place = [venue?.fullName, [venue?.address?.city, venue?.address?.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const broadcast = competition.broadcasts?.flatMap((item) => item.names || []).slice(0, 2).join(", ");
  foot.append(element("span", "sh-hero-venue", [place, broadcast ? `TV: ${broadcast}` : ""].filter(Boolean).join(" · ")));
  const recap = status.state === "post" ? competition.headlines?.[0]?.shortLinkText || competition.headlines?.[0]?.description : "";
  if (recap) foot.append(element("span", "sh-hero-recap", recap));
  const open = element("button", "sh-hero-open", status.state === "pre" ? "Preview →" : status.state === "in" ? "Game center →" : "Box score →");
  open.type = "button";
  open.addEventListener("click", () => onOpen(event));
  foot.append(open);
  hero.append(foot);
  return hero;
}

// ---------- My Teams ----------

function createMyTeamsPanel({ boards = new Map(), onOpenLeague }) {
  const panel = element("section", "sh-panel sh-myteams");
  const head = element("header", "sh-panel-head");
  head.append(element("h3", "", "My teams"));
  panel.append(head);
  const teams = typeof followedNbaTeams !== "undefined" ? followedNbaTeams : [];
  if (!teams.length) {
    const empty = element("div", "sh-empty");
    empty.append(element("strong", "", "Follow your teams"), element("p", "", "Tap ☆ on any game card or team page. Your teams’ games come first in the ticker and the featured game, and their scores, form and next games show here."));
    panel.append(empty);
    return panel;
  }
  const list = element("ul", "sh-team-list");
  for (const team of teams.slice(0, 10)) {
    const sport = followedTeamSport(team);
    const item = element("li", "sh-team");
    const today = (boards.get(sport)?.events || []).find((event) => shTeams(event).some((entry) => String(entry.team?.id) === String(team.id)));
    const competitor = today ? shTeams(today).find((entry) => String(entry.team?.id) === String(team.id)) : null;
    if (competitor?.team?.color) item.style.setProperty("--team", shColor(competitor.team));
    const logo = shLogo(competitor?.team || { logo: team.logo, abbreviation: team.abbreviation }, "sh-team-logo");
    const info = element("div", "sh-team-info");
    const nameLink = typeof leagueTeamLink === "function" ? leagueTeamLink(sport, { id: team.id, displayName: team.name, abbreviation: team.abbreviation }, team.name) : element("strong", "", team.name);
    info.append(nameLink, element("small", "", sportsLeague(sport).label));
    const line = element("span", "sh-team-line");
    const form = element("span", "sh-team-form");
    if (today) {
      const status = shState(today);
      const other = shTeams(today).find((entry) => String(entry.team?.id) !== String(team.id));
      const vs = `${competitor?.homeAway === "home" ? "vs" : "@"} ${other?.team?.abbreviation || ""}`;
      line.append(status.state === "in" ? element("span", "sh-live", "Live") : element("span", "", status.state === "pre" ? `Today ${shTime(today.date)}` : "Final"),
        element("span", "", status.state === "pre" ? vs : `${vs} ${competitor?.score ?? ""}–${other?.score ?? ""}`));
    } else {
      line.append(element("span", "sh-muted", "Loading schedule…"));
    }
    info.append(line, form);
    const unfollow = element("button", "sh-unfollow", "★");
    unfollow.type = "button";
    unfollow.setAttribute("aria-label", `Unfollow ${team.name}`);
    unfollow.title = "Unfollow";
    unfollow.addEventListener("click", () => toggleFollowedTeam(sport, team));
    item.append(logo, info, unfollow);
    list.append(item);
    // Schedule (cached 30 min): form strip, plus next game / last result when there's no game today.
    shSchedule(sport, team.id).then((schedule) => {
      const recent = shForm(schedule, team.id);
      form.replaceChildren(shFormStrip(recent));
      if (today) return;
      const upcoming = shNextGame(schedule, team.id);
      const last = recent.at(-1);
      line.replaceChildren();
      if (upcoming) {
        const other = (upcoming.competitions?.[0]?.competitors || []).find((entry) => String(entry.team?.id) !== String(team.id));
        const home = (upcoming.competitions?.[0]?.competitors || []).find((entry) => String(entry.team?.id) === String(team.id))?.homeAway === "home";
        line.append(element("span", "", `Next: ${home ? "vs" : "@"} ${other?.team?.abbreviation || "TBD"}`), element("span", "sh-muted", shTime(upcoming.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
      } else if (last) {
        line.append(element("span", "", `Last: ${last.result} ${last.home ? "vs" : "@"} ${last.opp} ${last.score}`));
      } else {
        line.append(element("span", "sh-muted", "No games scheduled"));
      }
    }).catch(() => { if (!today) line.replaceChildren(element("span", "sh-muted", "Schedule unavailable")); });
  }
  panel.append(list);
  if (teams.length > 10) panel.append(element("p", "sh-muted", `And ${teams.length - 10} more.`));
  const dashboard = element("a", "sh-more", "Open My Teams: schedules, injuries, leaders and news →");
  dashboard.href = "#sports/my-teams";
  panel.append(dashboard);
  const leagues = [...new Set(teams.map((team) => followedTeamSport(team)))];
  if (leagues.length > 1 && onOpenLeague) {
    const jump = element("div", "sh-chips");
    for (const sport of leagues) {
      const chip = element("button", "", sportsLeague(sport).label);
      chip.type = "button";
      chip.addEventListener("click", () => onOpenLeague(sport));
      jump.append(chip);
    }
    panel.append(jump);
  }
  return panel;
}

// ---------- F1 next race ----------

function createF1Card() {
  const card = element("a", "sh-panel sh-f1");
  card.href = "#motorsports/f1";
  card.append(element("span", "sh-f1-kicker", "Formula 1"), element("span", "sh-skeleton"));
  shFetch("data/motorsports/f1.json", 30 * 60 * 1000).then((data) => {
    const { next, last, total } = shF1Rounds(data);
    card.replaceChildren(element("span", "sh-f1-kicker", `Formula 1${next ? ` · Round ${next.round} of ${total}` : ""}`));
    if (next) {
      const race = next.sessions?.find((session) => /race/i.test(session.name) && !/sprint/i.test(session.name))?.start || next.start;
      const countdown = shCountdown(race);
      card.append(element("strong", "sh-f1-name", next.name), element("small", "", [next.circuit, next.location].filter(Boolean).join(" · ")),
        element("b", "sh-f1-countdown", countdown ? `Lights out in ${countdown}` : "Race weekend"), element("small", "", shTime(race, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
    } else {
      card.append(element("strong", "sh-f1-name", "Season complete"));
    }
    const drivers = Array.isArray(data.standings) ? data.standings.find((table) => /driver/i.test(table.title || "")) : null;
    const leader = drivers?.rows?.[0];
    if (last?.results?.[0]) card.append(element("span", "sh-f1-last", `Last: ${last.name} — ${last.results[0].driver} (${last.results[0].team})`));
    if (leader?.name) card.append(element("span", "sh-f1-last", `Leader: ${leader.name} (${leader.team}) · ${leader.points} pts`));
    card.append(element("span", "sh-more", "Motorsports →"));
  }).catch(() => card.replaceChildren(element("span", "sh-f1-kicker", "Formula 1"), element("span", "sh-muted", "Schedule unavailable"), element("span", "sh-more", "Motorsports →")));
  return card;
}
