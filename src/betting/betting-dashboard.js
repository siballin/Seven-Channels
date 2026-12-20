// Betting channel shell: a research terminal with six sections and a sticky control bar.
//   #betting              Overview — KPIs, the day's board, open wagers, line movers, watchlist, recently researched
//   #betting/props        Prop Research — analyzer, screener and watchlist (prop-research.js)
//   #betting/matchups     Matchup Analysis — the day's games with lines, records and form
//   #betting/odds         Odds & Line Movement — the odds feed, book comparison and movement
//   #betting/bets         Bet Tracker — add, import, edit, settle and delete bets (the app's existing tracker)
//   #betting/performance  Performance Analytics
// Old links (#betting/slate, /watchlist, /import) are redirected. Loaded on first visit with prop-research.js,
// bet-ledger.js and bet-charts.js. Nothing here invents numbers: missing data is shown as missing.

(function bettingStyles() {
  if (document.getElementById("betting-css")) return;
  const link = document.createElement("link");
  link.id = "betting-css";
  link.rel = "stylesheet";
  link.href = "src/betting/betting.css";
  document.head.append(link);
})();

// The site's masthead is sticky; the Betting bar sticks just below it (its height changes with the layout).
(function bettingMastheadOffset() {
  const masthead = document.querySelector(".masthead");
  if (!masthead) return;
  const set = () => document.documentElement.style.setProperty("--bt-masthead", `${masthead.offsetHeight}px`);
  set();
  if (typeof ResizeObserver === "function") new ResizeObserver(set).observe(masthead);
})();

const bettingSections = [["overview", "Overview"], ["props", "Prop Research"], ["matchups", "Matchups"], ["odds", "Odds & Lines"], ["bets", "Bet Tracker"], ["performance", "Performance"]];
const bettingRedirects = { slate: "props?view=screener", watchlist: "props?view=watchlist", import: "bets?import=1" };
const bettingViewKey = "seven-channels.betting-view.v1";
// Which ESPN scoreboards a sport choice covers ("all" shows the big four US leagues plus college basketball).
const bettingSportLeagues = { all: ["nba", "nfl", "nhl", "mlb", "cbb"], NBA: ["nba"], NFL: ["nfl"], MLB: ["mlb"], NHL: ["nhl"],
  "College football": ["cfb"], "College basketball": ["cbb", "wcbb"], Soccer: ["epl", "laliga", "mls"] };

const bettingView = (() => {
  const view = { sport: "all", type: "all", date: "" };
  try {
    const saved = JSON.parse(localStorage.getItem(bettingViewKey) || "null");
    if (saved && (saved.sport === "all" || bettingSports.includes(saved.sport))) view.sport = saved.sport;
    if (saved && ["all", "straight", "prop", "parlay"].includes(saved.type)) view.type = saved.type;
  } catch { /* optional */ }
  return view;
})();

function bettingSaveView() {
  try { localStorage.setItem(bettingViewKey, JSON.stringify({ sport: bettingView.sport, type: bettingView.type })); } catch { /* optional */ }
}

function bettingToday() {
  return typeof sportsLeagueToday === "function" ? sportsLeagueToday() : new Date().toISOString().slice(0, 10);
}

/** "#betting/…" -> { section, params, redirect } (redirect is the hash an old link should move to). */
function bettingRoute(hash = location.hash) {
  const raw = String(hash).replace(/^#/, "");
  const [path, query = ""] = raw.split("?");
  const part = path.split("/")[1] || "overview";
  if (bettingRedirects[part]) {
    const [target, extra] = bettingRedirects[part].split("?");
    const params = new URLSearchParams(query);
    for (const [key, value] of new URLSearchParams(extra)) if (!params.has(key)) params.set(key, value);
    return { section: target, params, redirect: `#betting/${target}?${params}` };
  }
  return { section: bettingSections.some(([id]) => id === part) ? part : "overview", params: new URLSearchParams(query), redirect: "" };
}

// ---------- formatting ----------

function btUnits(value, digits = 2) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const sign = value > 0.0049 ? "+" : value < -0.0049 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(digits)}u`;
}

function btPlainUnits(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)}u` : "—";
}

function btPercent(value, { signed = false } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const sign = signed ? (value > 0.049 ? "+" : value < -0.049 ? "−" : "") : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function btMoney(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  const text = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(value));
  return value < -0.004 ? `−${text}` : text;
}

function btOdds(value) {
  const number = Number(value);
  return Number.isFinite(number) && number !== 0 ? (number > 0 ? `+${number}` : String(number)) : "—";
}

function btTone(value) {
  return typeof value === "number" && value > 0.0049 ? "is-up" : typeof value === "number" && value < -0.0049 ? "is-down" : "";
}

function btTime(iso) {
  const time = Date.parse(iso || "");
  return Number.isFinite(time) ? new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
}

function btDayLabel(day) {
  const today = bettingToday();
  if (day === today) return "Today";
  if (typeof sportsLeagueShift === "function") {
    if (day === sportsLeagueShift(today, 1)) return "Tomorrow";
    if (day === sportsLeagueShift(today, -1)) return "Yesterday";
  }
  const time = Date.parse(`${day}T12:00:00`);
  return Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : day;
}

function btPanel(title, { className = "", action = null, span = "" } = {}) {
  const panel = element("section", `bt-panel ${className}`.trim());
  if (span) panel.dataset.span = span;
  if (title) {
    const head = element("header", "bt-panel-head");
    head.append(element("h3", "", title));
    if (action) head.append(action);
    panel.append(head);
  }
  return panel;
}

function btLink(text, href, className = "bt-more") {
  const link = element("a", className, text);
  link.href = href;
  return link;
}

function btEmpty(text, action) {
  const box = element("div", "bt-empty");
  box.append(element("p", "", text));
  if (action) box.append(action);
  return box;
}

// ---------- scoreboards (ESPN, shared by the Overview and Matchups) ----------

const btScoreCache = new Map();

function btScoreboard(leagueId, day) {
  const league = sportsLeague(leagueId);
  const key = `${league.id}:${day}`;
  const cached = btScoreCache.get(key);
  // Live boards refresh every minute; past and future days are kept for 10 minutes.
  const fresh = day === bettingToday() ? 60 * 1000 : 10 * 60 * 1000;
  if (cached && Date.now() - cached.at < fresh) return cached.promise;
  const params = new URLSearchParams({ dates: day.replaceAll("-", "") });
  if (league.groups) params.set("groups", league.groups);
  if (league.soccer) params.set("limit", "50");
  const promise = fetch(`https://site.api.espn.com/apis/site/v2/sports/${league.path}/scoreboard?${params}`)
    .then((response) => { if (!response.ok) throw new Error(`ESPN returned ${response.status}.`); return response.json(); })
    .then((data) => (data.events || []).map((event) => btParseGame(event, league)).filter(Boolean))
    .catch((error) => { btScoreCache.delete(key); throw error; });
  btScoreCache.set(key, { at: Date.now(), promise });
  return promise;
}

function btParseGame(event, league) {
  const competition = event.competitions?.[0];
  if (!competition) return null;
  const side = (homeAway) => {
    const team = competition.competitors?.find((item) => item.homeAway === homeAway);
    if (!team) return null;
    const color = /^[0-9a-f]{6}$/i.test(team.team?.color || "") ? `#${team.team.color}` : "";
    return { id: String(team.team?.id || ""), abbr: team.team?.abbreviation || "", name: team.team?.shortDisplayName || team.team?.displayName || "",
      logo: team.team?.logo || "", color, record: team.records?.[0]?.summary || "", score: team.score ?? "", winner: Boolean(team.winner) };
  };
  const status = competition.status?.type || {};
  const odds = competition.odds?.[0];
  return {
    id: String(event.id), league: league.id, leagueLabel: league.label, date: event.date, state: status.state || "pre",
    status: status.shortDetail || status.detail || "", completed: Boolean(status.completed), home: side("home"), away: side("away"),
    odds: odds ? { details: odds.details || "", total: typeof odds.overUnder === "number" ? odds.overUnder : null,
      homeMl: odds.homeTeamOdds?.moneyLine ?? null, awayMl: odds.awayTeamOdds?.moneyLine ?? null, provider: odds.provider?.name || "" } : null,
    link: typeof sportsLeagueGameLink === "function" ? sportsLeagueGameLink(event) : "",
  };
}

async function btGamesFor(sport, day) {
  const leagues = bettingSportLeagues[sport];
  if (!leagues) return { games: [], unsupported: true, failed: [] };
  const results = await Promise.allSettled(leagues.map((id) => btScoreboard(id, day)));
  const games = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  const failed = leagues.filter((id, index) => results[index].status === "rejected").map((id) => sportsLeague(id).label);
  const order = { in: 0, pre: 1, post: 2 };
  games.sort((a, b) => (order[a.state] ?? 1) - (order[b.state] ?? 1) || Date.parse(a.date) - Date.parse(b.date));
  return { games, unsupported: false, failed };
}

function btTeamLogo(team, size = "") {
  if (team?.logo && /^https:\/\//.test(team.logo)) {
    const image = document.createElement("img");
    image.className = `bt-logo ${size}`.trim();
    image.src = team.logo;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.replaceWith(element("span", `bt-logo is-empty ${size}`.trim(), (team.abbr || "?").slice(0, 3))), { once: true });
    return image;
  }
  return element("span", `bt-logo is-empty ${size}`.trim(), (team?.abbr || "?").slice(0, 3));
}

function btGameHref(game) {
  if (game.league === "nba") return `#sports/nba/games/${(typeof prGameDay === "function" ? prGameDay(game.date) : game.date.slice(0, 10))}/${game.id}`;
  return game.link || "";
}

/** One game: logos, records, time or score, and the market line ESPN lists (spread, total, moneylines). */
function btGameCard(game, { large = false, onSelect = null, selected = false } = {}) {
  const href = onSelect ? "" : btGameHref(game);
  const card = element(onSelect ? "button" : href ? "a" : "article", `bt-game is-${game.state}${large ? " is-large" : ""}${selected ? " is-selected" : ""}`);
  if (onSelect) {
    card.type = "button";
    card.setAttribute("aria-pressed", String(selected));
    card.addEventListener("click", () => onSelect(game));
  }
  if (href) {
    card.href = href;
    if (/^https:/.test(href)) { card.target = "_blank"; card.rel = "noopener noreferrer"; }
  }
  if (game.away?.color) card.style.setProperty("--away", game.away.color);
  if (game.home?.color) card.style.setProperty("--home", game.home.color);
  const top = element("div", "bt-game-top");
  const state = game.state === "in" ? element("span", "bt-live", "Live") : element("span", "bt-game-time", game.state === "pre" ? btTime(game.date) : "Final");
  top.append(element("span", "bt-league", game.leagueLabel), state);
  if (game.state === "in" && game.status) top.append(element("span", "bt-game-status", game.status));
  card.append(top);
  for (const [team, label] of [[game.away, "away"], [game.home, "home"]]) {
    if (!team) continue;
    const row = element("div", `bt-team is-${label}${game.completed && team.winner ? " is-winner" : ""}`);
    const name = element("span", "bt-team-name");
    name.append(element("strong", "", team.abbr || team.name), element("small", "", team.record || team.name));
    row.append(btTeamLogo(team, large ? "is-large" : ""), name);
    if (game.state !== "pre" && team.score !== "") row.append(element("b", "bt-score", String(team.score)));
    else if (game.odds && (label === "away" ? game.odds.awayMl : game.odds.homeMl) !== null) row.append(element("span", "bt-ml", btOdds(label === "away" ? game.odds.awayMl : game.odds.homeMl)));
    card.append(row);
  }
  const market = element("div", "bt-game-market");
  if (game.odds?.details || game.odds?.total !== null && game.odds?.total !== undefined) {
    if (game.odds.details) market.append(element("span", "", game.odds.details));
    if (game.odds.total !== null) market.append(element("span", "", `O/U ${game.odds.total}`));
    if (game.odds.provider) market.append(element("small", "", game.odds.provider));
  } else if (game.state === "pre") {
    market.append(element("small", "", "No line posted"));
  }
  if (market.children.length) card.append(market);
  card.setAttribute("aria-label", `${game.away?.name || "Away"} at ${game.home?.name || "Home"}, ${game.state === "pre" ? btTime(game.date) : game.status}`);
  return card;
}

// ---------- KPI strip ----------

// Per-day totals for the last `days` days (by placed date), for sparklines of activity. Days without bets count as 0.
function btDailyTotals(entries, days = 30, sport = "all", type = "all") {
  const today = bettingToday();
  const keys = Array.from({ length: days }, (_, index) => sportsLeagueShift(today, index - days + 1));
  const counts = new Map(keys.map((key) => [key, { wagers: 0, wagered: 0 }]));
  for (const entry of entries) {
    if (entry.channel !== "betting" || !betLedgerValid(entry)) continue;
    if (sport !== "all" && bettingSportOf(entry) !== sport) continue;
    if (type !== "all" && (["prop", "parlay"].includes(entry.betType) ? entry.betType : "straight") !== type) continue;
    const bucket = counts.get(bettingDateOf(entry));
    if (!bucket) continue;
    bucket.wagers++;
    bucket.wagered += Number(entry.stake);
  }
  return keys.map((key) => counts.get(key));
}

function btKpi(label, value, { sub = "", tone = "", spark = null, sparkLabel = "" } = {}) {
  const card = element("div", `bt-kpi ${tone}`.trim());
  const head = element("span", "bt-kpi-label", label);
  card.append(head, element("strong", "bt-kpi-value", value));
  const foot = element("div", "bt-kpi-foot");
  foot.append(element("small", "", sub));
  if (spark) foot.append(betSparkline(spark, { label: sparkLabel || `${label} trend` }));
  card.append(foot);
  return card;
}

function createBettingKpis(ctx) {
  const summary = betLedgerSummary(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const daily = btDailyTotals(ctx.entries, 30, bettingView.sport, bettingView.type);
  const unit = ctx.unitSize || 0;
  const strip = element("div", "bt-kpis");
  strip.setAttribute("aria-label", "Betting summary");
  const series = summary.series;
  const record = summary.record;
  strip.append(
    btKpi("Net profit / loss", btUnits(summary.net), { sub: unit ? `${btMoney(summary.net * unit)} at ${btMoney(unit)}/unit` : "", tone: btTone(summary.net),
      spark: series.map((point) => point.net), sparkLabel: "Running net profit after each settled bet" }),
    btKpi("ROI", btPercent(summary.roi, { signed: true }), { sub: "on settled stakes", tone: btTone(summary.roi),
      spark: series.map((point) => point.roi), sparkLabel: "ROI after each settled bet" }),
    btKpi("Win rate", btPercent(summary.winRate), { sub: `${record.won}–${record.lost}${record.push + record.void ? `–${record.push + record.void}` : ""}${record.cashout ? ` · ${record.cashout} cashed out` : ""}`,
      spark: series.map((point) => point.winRate), sparkLabel: "Win rate after each settled bet", }),
    btKpi("Total wagers", String(summary.wagers), { sub: `${summary.settled} settled · ${record.open} open`,
      spark: daily.map((day) => day.wagers), sparkLabel: "Bets placed per day, last 30 days" }),
    btKpi("Amount wagered", btPlainUnits(summary.wagered), { sub: unit ? btMoney(summary.wagered * unit) : "",
      spark: daily.map((day) => day.wagered), sparkLabel: "Units wagered per day, last 30 days" }),
    btKpi("Open exposure", btPlainUnits(summary.exposure), { sub: `${record.open} open bet${record.open === 1 ? "" : "s"}${unit && summary.exposure ? ` · ${btMoney(summary.exposure * unit)}` : ""}` }),
  );
  if (!summary.wagers) strip.classList.add("is-empty");
  return strip;
}

// ---------- Overview widgets ----------

function btBoardPanel({ large = false, span = "8", title = "The board" } = {}) {
  const day = bettingView.date || bettingToday();
  const sportLabel = bettingView.sport === "all" ? "" : ` · ${bettingView.sport}`;
  const panel = btPanel(`${title} · ${btDayLabel(day)}${sportLabel}`, { className: "bt-board", span, action: large ? null : btLink("Matchups →", "#betting/matchups") });
  const body = element("div", `bt-games${large ? " is-large" : ""}`);
  body.append(betSkeleton(large ? 6 : 4, "card"));
  panel.append(body);
  btGamesFor(bettingView.sport, day).then(({ games, unsupported, failed }) => {
    body.replaceChildren();
    if (unsupported) { body.append(btEmpty(`Schedules and scores for ${bettingView.sport} aren’t available here.`)); return; }
    if (!games.length) {
      body.append(btEmpty(failed.length ? `Couldn’t reach ESPN for ${failed.join(", ")}.` : `No games ${day === bettingToday() ? "today" : "on this day"}.`));
      return;
    }
    const shown = large ? games : games.slice(0, 8);
    for (const game of shown) body.append(btGameCard(game, { large }));
    if (games.length > shown.length) body.append(btLink(`All ${games.length} games →`, "#betting/matchups", "bt-more bt-games-more"));
    if (failed.length) panel.append(element("p", "bt-note", `Couldn’t reach ESPN for ${failed.join(", ")}.`));
    panel.append(element("p", "bt-note", "Scores, records and lines from ESPN (lines as listed by ESPN’s provider). Times are local."));
  }).catch((error) => body.replaceChildren(btEmpty(`Couldn’t load games: ${error.message}`)));
  return panel;
}

function btOpenBetsPanel(ctx) {
  const summary = betLedgerSummary(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const panel = btPanel(`Open wagers · ${summary.open.length}`, { span: "4", action: btLink("Bet Tracker →", "#betting/bets") });
  if (!summary.open.length) {
    panel.append(btEmpty("No open bets.", btLink("Add a bet", "#betting/bets", "bt-button")));
    return panel;
  }
  const list = element("ul", "bt-bets");
  const open = [...summary.open].sort((a, b) => (bettingDateOf(a) || "").localeCompare(bettingDateOf(b) || ""));
  for (const entry of open.slice(0, 6)) {
    const item = element("li", "bt-bet");
    const type = ["prop", "parlay"].includes(entry.betType) ? entry.betType : "straight";
    const top = element("div", "bt-bet-top");
    top.append(element("span", `bt-chip is-${type}`, type === "parlay" ? `Parlay · ${entry.legs?.length || "?"} legs` : type === "prop" ? "Prop" : "Straight"),
      element("span", "bt-odds", btOdds(entry.odds)));
    item.append(top, element("strong", "bt-bet-title", entry.title || "Untitled bet"));
    const toWin = betLedgerProfit({ ...entry, status: "won" });
    item.append(element("small", "bt-bet-meta", [entry.game?.label, bettingDateOf(entry) ? btDayLabel(bettingDateOf(entry)) : "", `${btPlainUnits(Number(entry.stake))} to win ${btPlainUnits(toWin)}`].filter(Boolean).join(" · ")));
    list.append(item);
  }
  panel.append(list);
  if (open.length > 6) panel.append(btLink(`${open.length - 6} more →`, "#betting/bets"));
  return panel;
}

function btMarketLabel(id) {
  return (typeof propMarket === "function" && propMarket(id)?.label) || id;
}

// Rows from the odds feed whose line or price changed since the previous fetch, biggest moves first.
function btLineMoves(odds) {
  return (odds?.props || []).filter((row) => row.previous && (row.previous.line !== row.line || row.previous.price !== row.price))
    .map((row) => ({ ...row, lineMove: Number(row.line) - Number(row.previous.line), priceMove: Number(row.price) - Number(row.previous.price) }))
    .sort((a, b) => Math.abs(b.lineMove) - Math.abs(a.lineMove) || Math.abs(b.priceMove) - Math.abs(a.priceMove));
}

function btMoveRow(row) {
  const item = element("li", "bt-move");
  const who = element("a", "bt-move-who");
  who.href = propResearchHref({ player: row.player, market: row.market, line: row.line, side: row.side, odds: row.price, book: row.bookTitle || row.book });
  who.append(element("strong", "", row.player), element("small", "", `${row.side === "under" ? "Under" : "Over"} · ${btMarketLabel(row.market)} · ${row.bookTitle || row.book}`));
  const change = element("span", `bt-move-change ${row.lineMove ? btTone(row.lineMove) : btTone(row.priceMove)}`);
  change.append(element("span", "bt-move-was", `${row.previous.line} ${btOdds(row.previous.price)}`), element("span", "bt-arrow", "→"),
    element("b", "", `${row.line} ${btOdds(row.price)}`));
  item.append(who, change);
  return item;
}

function btMoversPanel({ span = "4", limit = 6 } = {}) {
  const panel = btPanel("Line movers", { span, action: limit < 50 ? btLink("Odds & Lines →", "#betting/odds") : null });
  const body = element("div", "");
  body.append(betSkeleton(3, "row"));
  panel.append(body);
  prLiveOdds().then((odds) => {
    body.replaceChildren();
    if (!odds?.props?.length) {
      body.append(btEmpty("The odds feed hasn’t produced player prop lines yet. It refreshes once a day when an Odds API key is set."));
      return;
    }
    const moves = btLineMoves(odds);
    if (!moves.length) {
      body.append(btEmpty("No line changes since the previous odds snapshot."));
    } else {
      const list = element("ul", "bt-moves");
      for (const row of moves.slice(0, limit)) list.append(btMoveRow(row));
      body.append(list);
    }
    body.append(element("p", "bt-note", `Compared with the previous snapshot. Updated ${prAgo(odds.generatedAt) || prWhen(odds.generatedAt)}.`));
  });
  return panel;
}

function btWatchPanel() {
  const items = propActiveItems().filter((item) => ["watching", "bet", undefined, ""].includes(item.status));
  const panel = btPanel(`Prop watchlist · ${items.length}`, { span: "4", action: btLink("Watchlist →", "#betting/props?view=watchlist") });
  if (!items.length) {
    panel.append(btEmpty("Save props from the analyzer or screener to follow them here.", btLink("Research a prop", "#betting/props", "bt-button")));
    return panel;
  }
  const list = element("ul", "bt-people");
  for (const item of items.slice(0, 6)) {
    const row = element("li", "");
    const link = element("a", "bt-person");
    link.href = propResearchHref({ playerId: item.playerId, market: item.market, line: item.line, side: item.side, odds: item.odds ?? "", book: item.book });
    const text = element("span", "bt-person-text");
    text.append(element("strong", "", item.playerName || "Player"),
      element("small", "", `${item.side === "under" ? "Under" : "Over"} ${item.line} ${btMarketLabel(item.market)}${item.odds ? ` · ${btOdds(item.odds)}` : ""}${item.gameDate ? ` · ${btDayLabel(item.gameDate)}` : ""}`));
    const l10 = item.snapshot?.l10;
    link.append(prHeadshot(item.playerId, item.playerName), text, element("span", `bt-hit ${typeof l10 === "number" ? (l10 >= 0.6 ? "is-up" : l10 <= 0.4 ? "is-down" : "") : ""}`, typeof l10 === "number" ? `L10 ${Math.round(l10 * 100)}%` : "—"));
    row.append(link);
    list.append(row);
  }
  panel.append(list, element("p", "bt-note", "L10 = how often the prop hit in the last 10 games when saved. A description of the past, not a probability."));
  return panel;
}

function btRecentPanel() {
  const recent = propRecentPlayers();
  const panel = btPanel("Recently researched", { span: "4", action: btLink("Prop Research →", "#betting/props") });
  if (!recent.length) {
    panel.append(btEmpty("Players you open in the analyzer appear here."));
    return panel;
  }
  const list = element("ul", "bt-recent");
  for (const player of recent) {
    const item = element("li", "");
    const link = element("a", "bt-recent-player");
    link.href = propResearchHref({ playerId: player.id, market: player.market || "" });
    link.append(prHeadshot(player.id, player.name), element("strong", "", player.name), element("small", "", [player.pos, player.team].filter(Boolean).join(" · ")));
    item.append(link);
    list.append(item);
  }
  panel.append(list);
  return panel;
}

/** The current streak: how many of the latest decided bets (won or lost) share a result. */
function btStreak(series) {
  const decided = series.filter((point) => point.status === "won" || point.status === "lost");
  const last = decided.at(-1)?.status;
  if (!last) return null;
  let count = 0;
  for (let index = decided.length - 1; index >= 0 && decided[index].status === last; index--) count++;
  return { status: last, count };
}

// Your form: the profit curve over every settled bet and the last 20 results as a strip.
function btFormPanel(ctx) {
  const summary = betLedgerSummary(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const series = summary.series;
  const panel = btPanel("Your form", { span: "12", className: "bt-form", action: btLink("Performance", "#betting/performance") });
  if (series.length < 2) {
    panel.append(btEmpty("Settle a couple of bets and your profit curve and recent results appear here."));
    return panel;
  }
  const body = element("div", "bt-form-body");
  const lead = element("div", "bt-form-lead");
  const unit = ctx.unitSize || 0;
  lead.append(element("small", "", `Net over ${series.length} settled bet${series.length === 1 ? "" : "s"}`),
    element("strong", `bt-form-net ${btTone(summary.net)}`, btUnits(summary.net)),
    element("span", "bt-note", [unit ? `${btMoney(summary.net * unit)}` : "", summary.roi === null ? "" : `${btPercent(summary.roi, { signed: true })} ROI`].filter(Boolean).join(" · ")));
  const recent = series.slice(-20);
  const strip = element("ol", "bt-form-strip");
  const counts = recent.reduce((tally, point) => ({ ...tally, [point.status]: (tally[point.status] || 0) + 1 }), {});
  strip.setAttribute("aria-label", `Last ${recent.length} settled bets: ${counts.won || 0} won, ${counts.lost || 0} lost${counts.push || counts.void ? `, ${(counts.push || 0) + (counts.void || 0)} push or void` : ""}${counts.cashout ? `, ${counts.cashout} cashed out` : ""}`);
  for (const point of recent) {
    const item = element("li", `is-${point.status}`, point.status === "won" ? "W" : point.status === "lost" ? "L" : point.status === "cashout" ? "C" : "P");
    item.title = `${point.title || "Bet"} · ${point.status} · ${btUnits(point.profit)}`;
    item.setAttribute("aria-hidden", "true");
    strip.append(item);
  }
  const streak = btStreak(series);
  const recentBox = element("div", "bt-form-recent");
  recentBox.append(element("small", "", `Last ${recent.length}, oldest to newest`), strip);
  if (streak) recentBox.append(element("span", `bt-form-streak is-${streak.status}`, `${streak.count} ${streak.status === "won" ? "win" : "loss"}${streak.count === 1 ? "" : streak.status === "won" ? "s" : "es"} in a row`));
  lead.append(recentBox);
  const chart = betLineChart([{ name: "Net (units)", values: series.map((point) => Math.round(point.net * 100) / 100), className: summary.net < 0 ? "is-loss" : "is-gain", area: true }],
    series.map((point) => point.date || "—"), { label: `Cumulative profit over ${series.length} settled bets, ending at ${btUnits(summary.net)}`,
      format: (value) => `${value > 0 ? "+" : ""}${value.toFixed(1)}u`, reference: { value: 0 }, height: 190 });
  chart.classList.add("bt-form-chart");
  body.append(lead, chart);
  panel.append(body);
  return panel;
}

function createBettingOverview(ctx) {
  const grid = element("div", "bt-grid");
  grid.append(btFormPanel(ctx), btBoardPanel(), btOpenBetsPanel(ctx), btMoversPanel(), btWatchPanel(), btRecentPanel());
  const root = element("div", "bt-stack");
  root.append(createBettingKpis(ctx), grid);
  return root;
}

// ---------- other sections ----------

function createBettingProps(params, ctx) {
  const view = ["screener", "watchlist"].includes(params.get("view")) ? params.get("view") : "analyzer";
  const root = element("div", "bt-stack");
  const switcher = element("nav", "bt-segmented");
  switcher.setAttribute("aria-label", "Prop Research views");
  for (const [id, label, href] of [["analyzer", "Analyzer", "#betting/props"], ["screener", "Screener", "#betting/props?view=screener"], ["watchlist", "Watchlist & journal", "#betting/props?view=watchlist"]]) {
    const link = btLink(label, href, "");
    if (id === view) link.setAttribute("aria-current", "page");
    switcher.append(link);
  }
  root.append(switcher, view === "screener" ? createPropScreener(params) : view === "watchlist" ? createPropWatchlist(ctx.entries) : createPropResearch(location.hash));
  return root;
}

function createBettingMatchups(params) {
  return createMatchupsView(params);
}

function createBettingTracker(params, ctx) {
  const root = element("div", "bt-stack");
  if (ctx.importer) {
    const details = element("details", "bt-disclosure");
    details.open = params.get("import") === "1";
    const summary = element("summary", "", "Import bets from a slip, screenshot or CSV");
    details.append(summary, ctx.importer);
    root.append(details);
  }
  root.append(...ctx.tracker);
  return root;
}

// ---------- control bar ----------

function btSearch() {
  const wrap = element("div", "bt-search");
  wrap.setAttribute("role", "search");
  const input = element("input", "");
  input.type = "search";
  input.placeholder = "Search NBA players";
  input.autocomplete = "off";
  input.maxLength = 80;
  input.setAttribute("aria-label", "Search NBA players to research");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", "bt-search-list");
  const list = element("ul", "bt-search-list");
  list.id = "bt-search-list";
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrap.append(input, list);
  let active = -1;
  let token = 0;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; input.removeAttribute("aria-activedescendant"); };
  const show = async () => {
    const text = prFold(input.value);
    const mine = ++token;
    if (text.length < 2) return close();
    const index = await prPlayerIndex().catch(() => null);
    if (mine !== token || !index) return;
    const words = text.split(" ");
    const matches = index.players.filter((player) => words.every((word) => player.fold.split(" ").some((part) => part.startsWith(word)))).slice(0, 8);
    list.replaceChildren();
    if (!matches.length) { list.append(element("li", "bt-search-none", "No current players match.")); }
    matches.forEach((player, position) => {
      const option = element("li", "");
      option.id = `bt-search-${position}`;
      option.setAttribute("role", "option");
      const link = element("a", "");
      link.href = propResearchHref({ playerId: player.id });
      link.tabIndex = -1;
      link.append(prHeadshot(player.id, player.name), element("strong", "", player.name), element("small", "", [player.pos, player.team].filter(Boolean).join(" · ")));
      link.addEventListener("click", () => { close(); input.value = ""; });
      option.append(link);
      list.append(option);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  input.addEventListener("input", show);
  input.addEventListener("keydown", (event) => {
    const options = [...list.querySelectorAll("[role=option]")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options.forEach((option, index) => option.setAttribute("aria-selected", String(index === active)));
      input.setAttribute("aria-activedescendant", options[active].id);
    } else if (event.key === "Enter") {
      const target = options[active >= 0 ? active : 0]?.querySelector("a");
      if (target) { event.preventDefault(); location.hash = target.getAttribute("href"); close(); input.value = ""; }
    } else if (event.key === "Escape") {
      close();
    }
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
  return wrap;
}

function createBettingBar(section, rerender) {
  const bar = element("div", "bt-bar");
  const nav = element("nav", "bt-sections");
  nav.setAttribute("aria-label", "Betting sections");
  for (const [id, label] of bettingSections) {
    const link = btLink(label, id === "overview" ? "#betting" : `#betting/${id}`, "");
    if (id === section) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const controls = element("div", "bt-controls");
  const sport = element("select", "bt-select");
  sport.setAttribute("aria-label", "Sport");
  sport.append(new Option("All sports", "all"), ...bettingSports.map((name) => new Option(name, name)));
  sport.value = bettingView.sport;
  sport.addEventListener("change", () => { bettingView.sport = sport.value; bettingSaveView(); rerender(); });
  const dateWrap = element("div", "bt-date");
  const prev = element("button", "bt-icon-button", "‹");
  prev.type = "button";
  prev.setAttribute("aria-label", "Previous day");
  const date = element("input", "bt-select");
  date.type = "date";
  date.value = bettingView.date || bettingToday();
  date.setAttribute("aria-label", "Date for games and scores");
  const next = element("button", "bt-icon-button", "›");
  next.type = "button";
  next.setAttribute("aria-label", "Next day");
  const setDate = (value) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return; bettingView.date = value === bettingToday() ? "" : value; rerender(); };
  prev.addEventListener("click", () => setDate(sportsLeagueShift(date.value || bettingToday(), -1)));
  next.addEventListener("click", () => setDate(sportsLeagueShift(date.value || bettingToday(), 1)));
  date.addEventListener("change", () => setDate(date.value));
  dateWrap.append(prev, date, next);
  const filters = element("details", "bt-filters");
  const filterSummary = element("summary", "bt-select", bettingView.type === "all" ? "Filters" : "Filters · 1");
  const filterBody = element("div", "bt-filters-body");
  const type = element("select", "bt-select");
  type.append(...[["all", "All bet types"], ["straight", "Straight bets"], ["prop", "Player props"], ["parlay", "Parlays"]].map(([value, label]) => new Option(label, value)));
  type.value = bettingView.type;
  type.addEventListener("change", () => { bettingView.type = type.value; bettingSaveView(); rerender(); });
  const typeLabel = element("label", "bt-filter-field");
  typeLabel.append(element("span", "", "Bet type (summary and open wagers)"), type);
  filterBody.append(typeLabel, element("p", "bt-note", "Sport applies to games and your bet summary. Prop research covers the NBA."));
  filters.append(filterSummary, filterBody);
  controls.append(sport, dateWrap, btSearch(), filters);
  bar.append(nav, controls);
  return bar;
}

/** The whole Betting channel below its heading. ctx: { entries, tracker: [nodes], importer, performance(), unitSize }. */
function createBettingTerminal(ctx) {
  const route = bettingRoute();
  if (route.redirect) {
    history.replaceState(null, "", route.redirect);
    return createBettingTerminal(ctx);
  }
  const root = element("div", "betting-terminal");
  const body = element("div", "bt-body");
  const draw = () => {
    const current = bettingRoute();
    // Keep keyboard focus on the control that triggered a redraw (sport, date, bet type).
    const focused = root.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
    root.replaceChildren(createBettingBar(current.section, draw), body);
    if (focused) [...root.querySelectorAll(".bt-bar [aria-label]")].find((node) => node.getAttribute("aria-label") === focused)?.focus();
    body.replaceChildren(
      current.section === "props" ? createBettingProps(current.params, ctx)
        : current.section === "matchups" ? createBettingMatchups(current.params)
          : current.section === "odds" ? createOddsView(current.params)
            : current.section === "bets" ? createBettingTracker(current.params, ctx)
              : current.section === "performance" ? createBettingPortfolio(ctx)
                : createBettingOverview(ctx));
  };
  draw();
  return root;
}
