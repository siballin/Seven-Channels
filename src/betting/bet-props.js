// Prop Research for the Betting terminal: the visual screener (table or cards), interactive prop cards with an adjustable
// line, and an inline research panel per player. NBA only (the data comes from scripts/build_nba_props.py and, when an
// Odds API key is configured, scripts/update_nba_odds.py). Hit rates describe past games; they are not probabilities.
//
// Pure helpers at the top (btp*) take plain data so they can be tested with Node (tests/bet-props.test.js).

const btpWindows = [["l5", "L5", 5], ["l10", "L10", 10], ["l15", "L15", 15], ["l20", "L20", 20], ["season", "Season", Infinity], ["h2h", "H2H", Infinity]];

/** slate.json -> players with games newest first ({day, opp, home, starter, min, pts, …, rest}) and today's slot. */
function btpSlatePlayers(slate) {
  const columns = slate?.columns || [];
  const col = (name) => columns.indexOf(name);
  const slots = new Map();
  for (const game of slate?.games || []) {
    slots.set(String(game.home.id), { team: game.home, opp: game.away, home: true, game });
    slots.set(String(game.away.id), { team: game.away, opp: game.home, home: false, game });
  }
  const read = (line, name) => (col(name) >= 0 && typeof line[col(name)] === "number" ? line[col(name)] : null);
  return (slate?.players || []).map((player) => {
    const games = (player.lines || []).map((line) => ({
      day: line[col("date")], opp: line[col("opp")], home: Boolean(line[col("home")]), starter: Boolean(line[col("starter")]),
      min: read(line, "min"), pts: read(line, "pts"), reb: read(line, "reb"), ast: read(line, "ast"), fg3m: read(line, "fg3m"), fg3a: read(line, "fg3a"),
      fga: read(line, "fga"), stl: read(line, "stl"), blk: read(line, "blk"), tov: read(line, "tov"),
    })).filter((game) => typeof game.min === "number" && game.min > 0);
    // Days since the previous game (0 = back-to-back), oldest to newest, then reversed to newest first.
    games.forEach((game, index) => {
      const previous = games[index - 1];
      game.rest = previous ? Math.round((Date.parse(`${game.day}T12:00:00Z`) - Date.parse(`${previous.day}T12:00:00Z`)) / 86400000) - 1 : null;
    });
    games.reverse();
    return { id: String(player.id), name: player.name, pos: player.pos || "", teamId: String(player.team), games, slot: slots.get(String(player.team)) || null };
  });
}

/** Games for a chart window: newest first, filtered by venue ("all" | "home" | "away"); "h2h" keeps games vs the opponent. */
function btpWindowGames(games, windowId, { venue = "all", opp = "" } = {}) {
  let list = games.filter((game) => venue === "all" || (venue === "home" ? game.home : !game.home));
  if (windowId === "h2h") list = list.filter((game) => game.opp === opp);
  const size = btpWindows.find(([id]) => id === windowId)?.[2] ?? 10;
  return Number.isFinite(size) ? list.slice(0, size) : list;
}

/** Most-quoted live line for a side, with the best price there (and the preferred book's price, if quoted). */
function btpLiveLine(rows, side, preferred = "fanatics") {
  const quotes = rows.filter((row) => row.side === side && Number.isFinite(Number(row.line)));
  if (!quotes.length) return null;
  const counts = new Map();
  for (const row of quotes) counts.set(Number(row.line), (counts.get(Number(row.line)) || 0) + 1);
  const line = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const atLine = quotes.filter((row) => Number(row.line) === line);
  const best = atLine.reduce((top, row) => (!top || Number(row.price) > Number(top.price) ? row : top), null);
  const mine = atLine.find((row) => String(row.book).toLowerCase() === preferred || String(row.bookTitle || "").toLowerCase() === preferred
    || String(row.book).toLowerCase() === preferred.replace(/[^a-z0-9]/g, ""));
  return { line, price: Number(best.price), book: best.bookTitle || best.book, preferred: mine ? Number(mine.price) : null, books: atLine.length };
}

/** A neutral reference line when no sportsbook line exists: the season average rounded down, plus a half. */
function btpReferenceLine(games, definition) {
  const values = games.map((game) => propValue(game, definition)).filter((value) => value !== null);
  return values.length ? Math.floor(values.reduce((sum, value) => sum + value, 0) / values.length) + 0.5 : null;
}

/** Opponent rank (1 = allows fewest) for a market's parts; position-group ranks when the group is known and present. */
function btpOpponentRank(defense, oppId, definition, group = "", window = "season") {
  const ranks = defense?.teams?.[oppId]?.[window]?.ranks;
  if (!ranks) return null;
  const values = definition.parts.map((part) => (group && ranks[`${group}_${part}`]) || ranks[part]).filter((value) => typeof value === "number");
  return values.length === definition.parts.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function btpTier(rank, teams = 30) {
  if (rank === null || rank === undefined) return "";
  const third = Math.round(teams / 3);
  return rank <= third ? "tough" : rank > teams - third ? "soft" : "neutral";
}

/**
 * One screener row for a player, or null when filtered out.
 * settings: { market, side, src: auto|live|avg, team, q, l5, l10, tier, oppTeam, pos, venue, min, omin, omax }
 */
function btpScreenRow(player, settings, { defense = null, liveRows = [], teams = 30 } = {}) {
  const definition = propMarket(settings.market) || propMarkets[0];
  if (!player.slot) return null;
  if (settings.game && String(player.slot.game.id) !== settings.game) return null;
  if (settings.team && player.teamId !== settings.team) return null;
  if (settings.oppTeam && String(player.slot.opp.id) !== settings.oppTeam) return null;
  if (settings.pos && player.pos !== settings.pos) return null;
  if (settings.venue && settings.venue !== "all" && (settings.venue === "home") !== player.slot.home) return null;
  if (settings.q && !String(player.name).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").includes(settings.q.toLowerCase())) return null;
  const preferred = (typeof propPreferredBook === "function" ? propPreferredBook() : "Fanatics").toLowerCase();
  const live = settings.src === "avg" ? null : btpLiveLine(liveRows, settings.side, preferred);
  let line = live?.line ?? null;
  let source = live ? "live" : "";
  if (line === null && settings.src !== "live") {
    line = btpReferenceLine(player.games, definition);
    source = "avg";
  }
  if (line === null) return null;
  const values = (list) => list.map((game) => propValue(game, definition)).filter((value) => value !== null);
  const l5 = propEvaluate(values(player.games.slice(0, 5)), line, settings.side);
  const l10 = propEvaluate(values(player.games.slice(0, 10)), line, settings.side);
  const season = propEvaluate(values(player.games), line, settings.side);
  const recent = player.games.slice(0, 10);
  const minutes = recent.length ? recent.reduce((sum, game) => sum + game.min, 0) / recent.length : 0;
  const rank = btpOpponentRank(defense, String(player.slot.opp.id), definition, player.pos);
  const tier = btpTier(rank, teams);
  const pct = (result) => (result.hitRate === null ? -1 : result.hitRate * 100);
  if (pct(l5) < (Number(settings.l5) || 0) || pct(l10) < (Number(settings.l10) || 0)) return null;
  if (minutes < (Number(settings.min) || 0)) return null;
  if (settings.tier && tier !== settings.tier) return null;
  const price = live?.price ?? null;
  if (settings.omin !== "" && settings.omin !== undefined || settings.omax !== "" && settings.omax !== undefined) {
    if (price === null) return null;
    if (settings.omin !== "" && settings.omin !== undefined && price < Number(settings.omin)) return null;
    if (settings.omax !== "" && settings.omax !== undefined && price > Number(settings.omax)) return null;
  }
  return { player, definition, line, source, price, book: live?.book || "", preferred: live?.preferred ?? null, books: live?.books || 0,
    l5, l10, season, minutes, rank, tier, last10: recent.map((game) => propValue(game, definition)).reverse() };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { btpSlatePlayers, btpWindowGames, btpLiveLine, btpReferenceLine, btpOpponentRank, btpTier, btpScreenRow, btpWindows };
}

// ---------- page (browser only below) ----------

const btpGroupNames = { G: "Guards", F: "Forwards", C: "Centers" };
const btpSettingsKeys = ["market", "side", "src", "game", "team", "q", "l5", "l10", "tier", "oppTeam", "pos", "venue", "min", "omin", "omax", "sort", "dir", "layout"];
const btpDefaults = { market: "points", side: "over", src: "auto", game: "", team: "", q: "", l5: "", l10: "", tier: "", oppTeam: "", pos: "", venue: "all", min: "15", omin: "", omax: "",
  sort: "l10", dir: "-1", layout: "table" };

function btpData() {
  return Promise.all([prSlate(), prDefense().catch(() => null), prLiveOdds(), prInjuries().catch(() => null)])
    .then(([slate, defense, odds, injuries]) => ({ slate, defense, odds, injuries, players: btpSlatePlayers(slate) }));
}

function btpPct(result) {
  return result?.hitRate === null || result?.hitRate === undefined ? "—" : `${Math.round(result.hitRate * 100)}%`;
}

function btpHitClass(result) {
  if (!result || result.hitRate === null) return "";
  return result.hitRate >= 0.6 ? "is-up" : result.hitRate <= 0.4 ? "is-down" : "";
}

function btpInjury(injuries, player) {
  const list = injuries?.teams?.get(player.teamId) || [];
  return list.find((item) => item.id === player.id || prFold(item.name) === prFold(player.name)) || null;
}

function btpGameTime(slot) {
  if (!slot?.game) return "";
  const time = Date.parse(slot.game.date || "");
  return Number.isFinite(time) ? new Date(time).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) : slot.game.status || "";
}

// Ten small bars (oldest → newest) against the line, for table rows.
function btpMiniBars(values, line, side) {
  const usable = values.filter((value) => typeof value === "number");
  const max = Math.max(1, ...usable, line || 0);
  const svg = betSvg("svg", { viewBox: "0 0 60 20", class: "btp-mini", "aria-hidden": "true", preserveAspectRatio: "none" });
  values.forEach((value, index) => {
    if (typeof value !== "number") return;
    const height = Math.max(1, value / max * 18);
    const result = value === line ? "push" : (side === "under" ? value < line : value > line) ? "hit" : "miss";
    svg.append(betSvg("rect", { x: index * 6 + 0.5, y: 20 - height, width: 5, height, class: `is-${result}` }));
  });
  if (line) svg.append(betSvg("line", { x1: 0, x2: 60, y1: 20 - line / max * 18, y2: 20 - line / max * 18, class: "btp-mini-line" }));
  return svg;
}

// ---------- prop card ----------

function btpPropCard(row, data, { expanded = false, onToggle = null } = {}) {
  const { player, definition } = row;
  const state = { line: row.line, window: "l10", venue: "all", side: data.settings.side };
  const card = element("article", "btp-card");
  const team = player.slot.team;
  const opp = player.slot.opp;
  const head = element("header", "btp-card-head");
  const who = element("div", "btp-who");
  const shot = prHeadshot(player.id, player.name);
  shot.classList.add("is-large");
  const names = element("div", "btp-names");
  names.append(element("strong", "", player.name), element("small", "", [player.pos && btpGroupNames[player.pos] ? player.pos : "", team.abbr].filter(Boolean).join(" · ")));
  who.append(shot, names);
  const game = element("div", "btp-game");
  game.append(element("span", "btp-venue", player.slot.home ? "vs" : "@"), prTeamLogo(opp.abbr), element("strong", "", opp.abbr), element("small", "", btpGameTime(player.slot)));
  head.append(who, game);
  const injury = btpInjury(data.injuries, player);
  if (injury) head.append(element("span", `btp-injury ${/^out/i.test(injury.status) ? "is-out" : ""}`, injury.status));
  card.append(head);

  const market = element("div", "btp-market");
  const lineBox = element("div", "btp-line");
  lineBox.append(element("span", "", `${state.side === "under" ? "Under" : "Over"} · ${definition.label}`), element("strong", "", String(row.line)),
    element("small", "", row.source === "live" ? `${row.books} book${row.books === 1 ? "" : "s"}` : "Reference line (season avg)"));
  const priceBox = element("div", "btp-price");
  if (row.price !== null) {
    priceBox.append(element("span", "", "Best price"), element("strong", "", propFormatOdds(row.price)), element("small", "", row.book));
    if (row.preferred !== null) priceBox.append(element("small", "btp-preferred", `${propPreferredBook()} ${propFormatOdds(row.preferred)}`));
  } else {
    priceBox.append(element("span", "", "Odds"), element("strong", "", "—"), element("small", "", "No sportsbook quote"));
  }
  const stats = element("div", "btp-rates");
  card.append(market);
  market.append(lineBox, priceBox, stats);

  // Chart controls.
  const controls = element("div", "btp-controls");
  const windows = element("div", "btp-seg");
  windows.setAttribute("role", "group");
  windows.setAttribute("aria-label", "Games shown");
  for (const [id, label] of btpWindows) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.window = id;
    button.setAttribute("aria-pressed", String(id === state.window));
    button.addEventListener("click", () => { state.window = id; draw(); });
    windows.append(button);
  }
  const venue = element("select", "btp-venue-select");
  venue.setAttribute("aria-label", "Home or away games");
  venue.append(new Option("Home & away", "all"), new Option("Home only", "home"), new Option("Away only", "away"));
  venue.addEventListener("change", () => { state.venue = venue.value; draw(); });
  const threshold = element("div", "btp-threshold");
  const minus = element("button", "btp-step", "−");
  minus.type = "button";
  minus.setAttribute("aria-label", "Lower the line by 0.5");
  const plus = element("button", "btp-step", "+");
  plus.type = "button";
  plus.setAttribute("aria-label", "Raise the line by 0.5");
  const slider = element("input", "btp-slider");
  slider.type = "range";
  slider.step = "0.5";
  slider.min = "0";
  const maxValue = Math.max(row.line * 2, ...player.games.map((item) => propValue(item, definition) ?? 0));
  slider.max = String(Math.ceil(maxValue + 1));
  slider.value = String(state.line);
  slider.setAttribute("aria-label", `Line to test (${definition.label})`);
  const lineValue = element("output", "btp-line-value", String(state.line));
  const reset = element("button", "btp-reset", "Reset");
  reset.type = "button";
  const setLine = (value) => {
    state.line = Math.max(0, Math.round(Number(value) * 2) / 2);
    slider.value = String(state.line);
    lineValue.textContent = String(state.line);
    draw();
  };
  minus.addEventListener("click", () => setLine(state.line - 0.5));
  plus.addEventListener("click", () => setLine(state.line + 0.5));
  slider.addEventListener("input", () => setLine(slider.value));
  reset.addEventListener("click", () => setLine(row.line));
  threshold.append(element("span", "btp-label", "Line"), minus, slider, plus, lineValue, reset);
  controls.append(windows, venue, threshold);
  const summary = element("p", "btp-summary");
  summary.setAttribute("aria-live", "polite");
  const chart = element("div", "btp-chart");
  card.append(controls, summary, chart);

  const draw = () => {
    for (const button of windows.children) button.setAttribute("aria-pressed", String(button.dataset.window === state.window));
    reset.hidden = state.line === row.line;
    const values = (list) => list.map((item) => propValue(item, definition)).filter((value) => value !== null);
    const filtered = player.games.filter((item) => state.venue === "all" || (state.venue === "home" ? item.home : !item.home));
    const rate = (list) => propEvaluate(values(list), state.line, state.side);
    const l5 = rate(filtered.slice(0, 5));
    const l10 = rate(filtered.slice(0, 10));
    const season = rate(filtered);
    stats.replaceChildren();
    for (const [label, result] of [["L5", l5], ["L10", l10], ["Season", season]]) {
      const chip = element("span", `btp-rate ${btpHitClass(result)}`);
      chip.append(element("small", "", label), element("b", "", btpPct(result)), element("small", "", result.games ? `${result.hits}/${result.decided}` : "—"));
      if(Number.isFinite(result.hitRate)){
        const ring=element("i","sc-rate");
        ring.style.setProperty("--portion",String(result.hitRate));
        ring.setAttribute("aria-hidden","true");chip.prepend(ring);
      }
      stats.append(chip);
    }
    const avg = element("span", "btp-rate");
    avg.append(element("small", "", "L10 avg"), element("b", "", prFixed(l10.average)), element("small", "", definition.short));
    stats.append(avg);
    const shown = btpWindowGames(player.games, state.window, { venue: state.venue, opp: opp.abbr });
    const result = rate(shown);
    const windowLabel = btpWindows.find(([id]) => id === state.window)[1];
    summary.textContent = shown.length
      ? `${windowLabel}${state.venue === "all" ? "" : ` (${state.venue})`}: ${state.side} ${state.line} hit in ${result.hits} of ${result.decided} decided games${result.push ? ` · ${result.push} push${result.push === 1 ? "" : "es"}` : ""} · avg ${prFixed(result.average)}`
      : state.window === "h2h" ? `No games against ${opp.abbr} this season.` : "No games in this window.";
    const bars = [...shown].reverse().map((item) => ({
      value: propValue(item, definition), label: prShortDay(item.day),
      tip: [`${prShortDay(item.day)} ${item.home ? "vs" : "@"} ${item.opp}`, `${definition.short} ${propValue(item, definition) ?? "—"} · ${prFixed(item.min, 0)} min`,
        `${item.starter ? "Started" : "Bench"}${item.rest === 0 ? " · back-to-back" : ""}`],
    }));
    chart.replaceChildren(betBarChart(bars, { line: state.line, side: state.side,
      label: `${player.name} ${definition.label}, ${windowLabel}: ${result.hits} of ${result.decided} ${state.side} ${state.line}` }));
  };
  draw();

  const foot = element("footer", "btp-card-foot");
  const toggle = element("button", "btp-expand", expanded ? "Hide research" : "Research");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", String(expanded));
  const save = element("button", "btp-save", "Save to watchlist");
  save.type = "button";
  save.addEventListener("click", () => {
    const values = (list) => list.map((item) => propValue(item, definition)).filter((value) => value !== null);
    const evaluate = (list) => propEvaluate(values(list), state.line, state.side).hitRate;
    propSaveItem({ playerId: player.id, playerName: player.name, team: team.abbr, opponent: opp.abbr, home: player.slot.home, market: definition.id, line: state.line,
      side: state.side, odds: row.price, book: row.book, gameDate: prGameDay(player.slot.game.date), status: "watching",
      snapshot: { l5: evaluate(player.games.slice(0, 5)), l10: evaluate(player.games.slice(0, 10)), l20: evaluate(player.games.slice(0, 20)), season: evaluate(player.games),
        l10Avg: propEvaluate(values(player.games.slice(0, 10)), null).average } });
    save.textContent = "Saved ✓";
    save.disabled = true;
  });
  const open = element("a", "btp-open", "Full analyzer →");
  open.href = propResearchHref({ playerId: player.id, market: definition.id, line: state.line, side: state.side, odds: row.price ?? "", book: row.book });
  foot.append(toggle, save, open);
  card.append(foot);
  const panelId = `btp-research-${player.id}-${definition.id}`;
  toggle.setAttribute("aria-controls", panelId);
  // The research panel opens inside the card, using the line currently set on the card.
  const setOpen = (next) => {
    toggle.setAttribute("aria-expanded", String(next));
    toggle.textContent = next ? "Hide research" : "Research";
    card.classList.toggle("is-expanded", next);
    card.querySelector(".btp-research")?.remove();
    if (next) {
      const panel = btpResearchPanel(player, definition, data, { line: state.line, side: state.side });
      panel.id = panelId;
      card.append(panel);
    }
  };
  toggle.addEventListener("click", () => {
    const next = toggle.getAttribute("aria-expanded") !== "true";
    setOpen(next);
    onToggle?.(next);
  });
  if (expanded) setOpen(true);
  card.dataset.panelId = panelId;
  return card;
}

// ---------- research panel ----------

function btpResearchPanel(player, definition, data, { line, side }) {
  const root = element("section", "btp-research");
  root.setAttribute("aria-label", `${player.name} research`);
  const tabs = [["log", "Game log"], ["trends", "Trends"], ["splits", "Splits"], ["matchup", "Matchup"], ["teammates", "With / without"], ["injuries", "Injuries"], ["odds", "Odds"]];
  const list = element("div", "btp-tabs");
  list.setAttribute("role", "tablist");
  const body = element("div", "btp-tab-body");
  body.setAttribute("role", "tabpanel");
  body.tabIndex = 0;
  const buttons = tabs.map(([id, label], index) => {
    const button = element("button", "", label);
    button.type = "button";
    button.setAttribute("role", "tab");
    button.id = `${root.id || "btp"}-${player.id}-${id}`;
    button.addEventListener("click", () => select(index));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const next = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      select(next);
      buttons[next].focus();
    });
    list.append(button);
    return button;
  });
  root.append(list, body);
  const values = (games) => games.map((game) => propValue(game, definition)).filter((value) => value !== null);
  const evaluate = (games) => propEvaluate(values(games), line, side);
  const average = (games, key) => {
    const usable = games.map((game) => game[key]).filter((value) => typeof value === "number");
    return usable.length ? usable.reduce((sum, value) => sum + value, 0) / usable.length : null;
  };
  const stamp = () => element("p", "bt-note", `Box scores from ESPN, built ${prWhen(data.slate.generatedAt)}. This season only. “—” means the stat wasn’t recorded (not zero).`);
  const table = (headers, rows, caption) => {
    const wrap = element("div", "btp-table-wrap");
    const tableNode = element("table", "btp-table");
    if (caption) tableNode.append(element("caption", "", caption));
    const head = element("thead");
    const headRow = element("tr");
    for (const text of headers) headRow.append(element("th", "", text));
    head.append(headRow);
    const tbody = element("tbody");
    for (const cells of rows) {
      const tr = element("tr");
      for (const cell of cells) tr.append(cell instanceof Node ? cell : element("td", "", cell ?? "—"));
      tbody.append(tr);
    }
    tableNode.append(head, tbody);
    wrap.append(tableNode);
    return wrap;
  };
  const show = (value) => (typeof value === "number" ? String(value) : "—");
  const renderers = {
    log() {
      const rows = player.games.slice(0, 40).map((game) => {
        const value = propValue(game, definition);
        const result = value === null ? "" : value === line ? "is-push" : (side === "under" ? value < line : value > line) ? "is-hit" : "is-miss";
        return [game.day, `${game.home ? "vs" : "@"} ${game.opp}`, game.starter ? "S" : "B", prFixed(game.min, 0), show(game.pts), show(game.reb), show(game.ast), show(game.fg3m),
          show(game.fga), show(game.stl), show(game.blk), show(game.tov), element("td", `btp-value ${result}`, show(value))];
      });
      return [table(["Date", "Opp", "Role", "MIN", "PTS", "REB", "AST", "3PM", "FGA", "STL", "BLK", "TO", definition.short], rows, `Newest first · ${definition.short} colored against ${side} ${line}`), stamp()];
    },
    trends() {
      const games = [...player.games].slice(0, 30).reverse();
      const labels = games.map((game) => prShortDay(game.day));
      const stat = games.map((game) => propValue(game, definition));
      const rolling = stat.map((_, index) => {
        const window = stat.slice(Math.max(0, index - 4), index + 1).filter((value) => value !== null);
        return window.length >= 3 ? Math.round(window.reduce((sum, value) => sum + value, 0) / window.length * 10) / 10 : null;
      });
      const block = (title, chart) => { const figure = element("figure", "btp-figure"); figure.append(element("figcaption", "", title), chart); return figure; };
      return [
        block(`${definition.label} (last ${games.length} games) and 5-game average`, betLineChart([{ name: definition.short, values: stat, className: "is-primary" }, { name: "5-game avg", values: rolling, className: "is-secondary" }],
          labels, { label: `${player.name} ${definition.label} trend`, format: (value) => (Math.round(value * 10) / 10).toString(), reference: { value: line } })),
        block("Minutes", betLineChart([{ name: "Minutes", values: games.map((game) => game.min), className: "is-primary" }], labels, { label: `${player.name} minutes trend`, format: (value) => Math.round(value).toString() })),
        block("Shooting volume (usage rate isn’t in box scores, so attempts stand in)", betLineChart([{ name: "FGA", values: games.map((game) => game.fga), className: "is-primary" },
          { name: "3PA", values: games.map((game) => game.fg3a), className: "is-secondary" }], labels, { label: `${player.name} shot attempts trend`, format: (value) => Math.round(value).toString() })),
        stamp(),
      ];
    },
    splits() {
      const opp = player.slot.opp.abbr;
      const groups = [
        ["Season", player.games], ["Home", player.games.filter((game) => game.home)], ["Away", player.games.filter((game) => !game.home)],
        ["Started", player.games.filter((game) => game.starter)], ["Off the bench", player.games.filter((game) => !game.starter)],
        ["Back-to-back (0 days rest)", player.games.filter((game) => game.rest === 0)], ["1 day rest", player.games.filter((game) => game.rest === 1)],
        ["2+ days rest", player.games.filter((game) => game.rest >= 2)], [`vs ${opp}`, player.games.filter((game) => game.opp === opp)],
      ];
      const rows = groups.map(([label, games]) => {
        const result = evaluate(games);
        return [label, String(games.length), prFixed(average(games, "min")), prFixed(result.average), element("td", btpHitClass(result), games.length ? `${btpPct(result)} (${result.hits}/${result.decided})` : "—"),
          games.length && games.length < 5 ? "Small sample" : ""];
      });
      return [table(["Split", "G", "MIN", `Avg ${definition.short}`, `${side === "under" ? "Under" : "Over"} ${line}`, ""], rows), stamp()];
    },
    matchup() {
      const defense = data.defense;
      const team = defense?.teams?.[String(player.slot.opp.id)];
      if (!team) return [btEmpty("Opponent defensive numbers aren’t available yet (built daily from box scores).")];
      const count = Object.keys(defense.teams).length;
      const group = btpGroupNames[player.pos] ? player.pos : "";
      const rows = [];
      for (const part of definition.parts) {
        for (const [key, label] of [[part, `${part.toUpperCase()} allowed (team)`], ...(group ? [[`${group}_${part}`, `${part.toUpperCase()} allowed to ${btpGroupNames[group].toLowerCase()}`]] : [])]) {
          if (typeof team.season?.[key] !== "number") continue;
          const rank = team.season.ranks?.[key];
          rows.push([label, prFixed(team.season[key]), element("td", `btp-rank is-${btpTier(rank, count)}`, rank ? `${rank} of ${count}` : "—"),
            prFixed(team.last10?.[key]), team.last10?.ranks?.[key] ? String(team.last10.ranks[key]) : "—", prFixed(defense.league?.[key])]);
        }
      }
      for (const [key, label] of [["pace", "Pace"], ["drtg", "Defensive rating"]]) {
        if (typeof team.season?.[key] === "number") rows.push([label, prFixed(team.season[key]), String(team.season.ranks?.[key] ?? "—"), prFixed(team.last10?.[key]), String(team.last10?.ranks?.[key] ?? "—"), prFixed(defense.league?.[key])]);
      }
      return [element("h4", "btp-subhead", `${player.slot.home ? "vs" : "@"} ${player.slot.opp.name || player.slot.opp.abbr}`),
        table(["", "Season", "Rank", "Last 10", "Rank", "League"], rows, `Per game; rank 1 = allows the fewest (tougher). ${team.season.games} games.`),
        btLink(`Open the ${player.slot.opp.abbr} defensive heatmap →`, `#betting/matchups?team=${player.slot.opp.id}`),
        element("p", "bt-note", `Positions use ESPN’s listed position (${player.pos || "none listed"}). Built ${prWhen(defense.generatedAt)}.`)];
    },
    teammates() {
      const holder = element("div", "");
      holder.append(betSkeleton(3, "row"));
      prTeamLog(player.teamId).then((log) => {
        if (!log?.games?.length) { holder.replaceChildren(btEmpty("Lineup data for this team hasn’t been built yet.")); return; }
        const byDay = new Map(log.games.map((game) => [String(game.date).slice(0, 10), game]));
        const mine = player.games.filter((game) => byDay.has(game.day));
        const played = new Map();
        const names = new Map();
        for (const game of log.games) {
          for (const id of game.played || []) if (id !== player.id) played.set(id, (played.get(id) || 0) + 1);
          for (const [id, name] of game.out || []) names.set(id, name);
        }
        const others = data.players.filter((item) => item.teamId === player.teamId);
        for (const other of others) names.set(other.id, other.name);
        const regulars = [...played.entries()].filter(([, count]) => count >= Math.max(5, log.games.length * 0.4)).map(([id]) => id);
        const rows = regulars.map((id) => {
          const without = mine.filter((game) => !byDay.get(game.day).played?.includes(id));
          const withThem = mine.filter((game) => byDay.get(game.day).played?.includes(id));
          return { id, without, withThem };
        }).filter((entry) => entry.without.length >= 1 && entry.withThem.length >= 1).sort((a, b) => b.without.length - a.without.length).slice(0, 8);
        if (!rows.length) { holder.replaceChildren(btEmpty("No regular teammate has missed one of this player’s games this season.")); return; }
        holder.replaceChildren(table(["Teammate", "With: G", `Avg ${definition.short}`, "MIN", "Without: G", `Avg ${definition.short}`, "MIN"], rows.map((entry) => {
          const a = evaluate(entry.withThem);
          const b = evaluate(entry.without);
          return [names.get(entry.id) || `Player ${entry.id}`, String(entry.withThem.length), prFixed(a.average), prFixed(average(entry.withThem, "min")),
            String(entry.without.length), element("td", b.average !== null && a.average !== null ? (b.average > a.average ? "is-up" : b.average < a.average ? "is-down" : "") : "", prFixed(b.average)),
            prFixed(average(entry.without, "min"))];
        }), "This player’s games with each regular teammate active vs. out"), element("p", "bt-note", `Teammates who played in at least 40% of games. Samples under 5 games are noisy. Lineups built ${prWhen(log.generatedAt || data.slate.generatedAt)}.`));
      }).catch(() => holder.replaceChildren(btEmpty("Lineup data couldn’t be loaded.")));
      return [holder];
    },
    injuries() {
      if (!data.injuries) return [btEmpty("ESPN’s injury report couldn’t be loaded right now.")];
      const block = (label, teamId) => {
        const items = data.injuries.teams.get(String(teamId)) || [];
        const section = element("div", "btp-injury-block");
        section.append(element("h4", "btp-subhead", label));
        if (!items.length) { section.append(element("p", "bt-note", "Nobody listed.")); return section; }
        const listNode = element("ul", "btp-injury-list");
        for (const item of items) {
          const li = element("li", item.id === player.id ? "is-self" : "");
          li.append(element("strong", "", item.name), element("span", `btp-injury ${/^out/i.test(item.status) ? "is-out" : ""}`, item.status),
            element("small", "", `${item.comment || ""}${item.date ? ` · ${prWhen(item.date)}` : ""}`));
          listNode.append(li);
        }
        section.append(listNode);
        return section;
      };
      return [block(player.slot.team.abbr, player.teamId), block(player.slot.opp.abbr, player.slot.opp.id),
        element("p", "bt-note", `ESPN injury report, fetched ${prWhen(data.injuries.fetchedAt)}. Only “Out” means ruled out.`)];
    },
    odds() {
      const rows = data.odds ? prLiveQuotes(data.odds, player.name, definition.id) : [];
      const manual = propQuotesFor(player.id, definition.id);
      const nodes = [];
      if (rows.length) {
        nodes.push(table(["Book", "Side", "Line", "Price", "Implied", "Was"], rows.sort((a, b) => a.side.localeCompare(b.side) || a.line - b.line || b.price - a.price).map((item) => [
          item.bookTitle || item.book, item.side === "under" ? "Under" : "Over", String(item.line), propFormatOdds(item.price), prPercent(propImplied(item.price), 1),
          item.previous ? `${item.previous.line} ${propFormatOdds(item.previous.price)}` : "—"]), `Updated ${prWhen(data.odds.generatedAt)}`));
      } else {
        nodes.push(btEmpty(data.odds ? "No sportsbook has this player and market in the latest odds snapshot." : "The odds feed isn’t set up, so there are no sportsbook quotes."));
      }
      if (manual.length) {
        nodes.push(table(["Book (entered by you)", "Side", "Line", "Price", "When"], manual.slice(0, 10).map((item) => [item.book, item.side === "under" ? "Under" : "Over", String(item.line), propFormatOdds(item.price), prWhen(item.createdAt)])));
      }
      nodes.push(element("p", "bt-note", "Implied probability includes the book’s margin. Add your own quotes (e.g. Fanatics) in the full analyzer."));
      return nodes;
    },
  };
  const select = (index) => {
    buttons.forEach((button, position) => {
      button.setAttribute("aria-selected", String(position === index));
      button.tabIndex = position === index ? 0 : -1;
    });
    body.setAttribute("aria-labelledby", buttons[index].id);
    body.replaceChildren(...renderers[tabs[index][0]]());
  };
  select(0);
  return root;
}

// ---------- screener ----------

function btpReadSettings(params) {
  const settings = { ...btpDefaults };
  for (const key of btpSettingsKeys) if (params.has(key)) settings[key] = params.get(key).slice(0, 40);
  if (!propMarket(settings.market)) settings.market = "points";
  if (!["over", "under"].includes(settings.side)) settings.side = "over";
  // Phones get cards unless the address asks for the table.
  if (!params.has("layout") && typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches) settings.layout = "cards";
  if (!["table", "cards"].includes(settings.layout)) settings.layout = "table";
  return settings;
}

function btpWriteSettings(settings) {
  const params = new URLSearchParams({ view: "screener" });
  for (const key of btpSettingsKeys) if (settings[key] !== btpDefaults[key] && settings[key] !== "") params.set(key, settings[key]);
  const hash = `#betting/props?${params}`;
  if (location.hash !== hash) history.replaceState(null, "", hash);
}

function createPropScreener(params) {
  const root = element("div", "bt-stack btp-screener");
  if (bettingView.sport !== "all" && bettingView.sport !== "NBA") {
    root.append(btEmpty(`Prop research covers the NBA. ${bettingView.sport} props aren’t supported yet.`));
    return root;
  }
  root.append(betSkeleton(6, "row"));
  btpData().then((data) => {
    if (!data.slate) { root.replaceChildren(btEmpty("Today’s slate hasn’t been built yet. It’s refreshed by the daily data job.")); return; }
    renderScreener(root, data, btpReadSettings(params));
  }).catch((error) => root.replaceChildren(btEmpty(`Couldn’t load the slate: ${error.message}`)));
  return root;
}

function renderScreener(root, data, settings) {
  data.settings = settings;
  const teams = data.defense ? Object.keys(data.defense.teams).length : 30;
  const expanded = new Set();
  const panel = btPanel("Prop screener", { className: "btp-panel" });
  const intro = element("p", "bt-note", `${data.slate.games.length} games · built ${prWhen(data.slate.generatedAt)}. Hit rates are descriptive: how often a line would have cleared in past games, not a probability. ${data.odds ? `Sportsbook lines from ${prWhen(data.odds.generatedAt)}.` : "No sportsbook lines are configured, so reference lines (season average) are used."}`);
  const filters = element("form", "btp-filters");
  filters.addEventListener("submit", (event) => event.preventDefault());
  const field = (label, control) => { const wrap = element("label", "btp-field"); wrap.append(element("span", "", label), control); return wrap; };
  const select = (key, choices) => {
    const node = element("select", "bt-select");
    node.append(...choices.map(([value, label]) => new Option(label, value)));
    node.value = settings[key];
    node.addEventListener("change", () => { settings[key] = node.value; update(); });
    return node;
  };
  const number = (key, attributes) => {
    const node = element("input", "bt-select");
    node.type = "number";
    Object.assign(node, attributes);
    node.value = settings[key];
    node.addEventListener("input", () => { settings[key] = node.value; update(); });
    return node;
  };
  const teamChoices = data.slate.games.flatMap((game) => [game.away, game.home]).sort((a, b) => a.abbr.localeCompare(b.abbr)).map((team) => [String(team.id), team.abbr]);
  const search = element("input", "bt-select");
  search.type = "search";
  search.placeholder = "Player";
  search.value = settings.q;
  search.setAttribute("aria-label", "Filter by player name");
  search.addEventListener("input", () => { settings.q = search.value.trim(); update(); });
  filters.append(
    field("Market", select("market", propMarkets.map((item) => [item.id, item.label]))),
    field("Side", select("side", [["over", "Over"], ["under", "Under"]])),
    field("Line", select("src", [["auto", "Book line, else reference"], ["live", "Book lines only"], ["avg", "Reference (season avg)"]])),
    field("Game", select("game", [["", "All games"], ...data.slate.games.map((game) => [String(game.id), `${game.away.abbr} @ ${game.home.abbr}`])])),
    field("Team", select("team", [["", "All teams"], ...teamChoices])),
    field("Opponent", select("oppTeam", [["", "Any opponent"], ...teamChoices])),
    field("Player", search),
    field("Position", select("pos", [["", "All"], ["G", "Guards"], ["F", "Forwards"], ["C", "Centers"]])),
    field("Home / away", select("venue", [["all", "Both"], ["home", "Home"], ["away", "Away"]])),
    field("Min L5 hit %", number("l5", { min: 0, max: 100, step: 10, placeholder: "0" })),
    field("Min L10 hit %", number("l10", { min: 0, max: 100, step: 10, placeholder: "0" })),
    field("Opp. defense", select("tier", [["", "Any"], ["soft", "Soft (allows most)"], ["neutral", "Middle third"], ["tough", "Tough (allows fewest)"]])),
    field("Min L10 minutes", number("min", { min: 0, max: 48, step: 1 })),
    field("Odds from", number("omin", { step: 5, placeholder: "-200" })),
    field("Odds to", number("omax", { step: 5, placeholder: "+150" })),
  );
  const toolbar = element("div", "btp-toolbar");
  const status = element("p", "btp-status");
  status.setAttribute("aria-live", "polite");
  const layout = element("div", "bt-segmented");
  layout.setAttribute("role", "group");
  layout.setAttribute("aria-label", "Layout");
  for (const [id, label] of [["table", "Table"], ["cards", "Cards"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.layout = id;
    button.addEventListener("click", () => { settings.layout = id; update(); });
    layout.append(button);
  }
  const clear = element("button", "btp-clear", "Reset filters");
  clear.type = "button";
  clear.addEventListener("click", () => {
    const keep = { market: settings.market, side: settings.side, layout: settings.layout };
    Object.assign(settings, btpDefaults, keep);
    renderScreener(root, data, settings);
  });
  toolbar.append(status, clear, layout);
  const results = element("div", "btp-results");
  panel.append(intro, filters, toolbar, results);
  root.replaceChildren(panel);

  const sorters = {
    player: (row) => row.player.name, team: (row) => row.player.slot.team.abbr, line: (row) => row.line, odds: (row) => row.price ?? -Infinity,
    l5: (row) => row.l5.hitRate ?? -1, l10: (row) => row.l10.hitRate ?? -1, season: (row) => row.season.hitRate ?? -1, avg: (row) => row.l10.average ?? -1,
    min: (row) => row.minutes, rank: (row) => row.rank ?? 99,
  };
  const compute = () => {
    const rows = [];
    for (const player of data.players) {
      const liveRows = data.odds ? prLiveQuotes(data.odds, player.name, settings.market) : [];
      const row = btpScreenRow(player, settings, { defense: data.defense, liveRows, teams });
      if (row) rows.push(row);
    }
    const key = sorters[settings.sort] ? settings.sort : "l10";
    const direction = Number(settings.dir) === 1 ? 1 : -1;
    rows.sort((a, b) => {
      const x = sorters[key](a);
      const y = sorters[key](b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * direction || a.player.name.localeCompare(b.player.name);
    });
    return rows;
  };
  const header = (rows) => {
    const thead = element("thead");
    const tr = element("tr");
    const columns = [["player", "Player"], ["team", "Matchup"], ["line", "Line"], ["odds", "Odds"], ["l5", "L5"], ["l10", "L10"], ["", "Last 10"], ["season", "Season"],
      ["avg", "L10 avg"], ["min", "MIN"], ["rank", "Opp def"], ["", "Status"]];
    for (const [id, label] of columns) {
      const th = element("th");
      th.scope = "col";
      if (!id) { th.textContent = label; tr.append(th); continue; }
      th.setAttribute("aria-sort", settings.sort === id ? (Number(settings.dir) === 1 ? "ascending" : "descending") : "none");
      const button = element("button", "btp-sort", label);
      button.type = "button";
      button.addEventListener("click", () => {
        if (settings.sort === id) settings.dir = String(-Number(settings.dir || -1));
        else { settings.sort = id; settings.dir = ["player", "team", "rank"].includes(id) ? "1" : "-1"; }
        update();
      });
      th.append(button);
      tr.append(th);
    }
    thead.append(tr);
    return thead;
  };
  const tableView = (rows) => {
    const wrap = element("div", "btp-table-wrap is-screener");
    const table = element("table", "btp-table btp-screen-table");
    table.append(header(rows));
    const tbody = element("tbody");
    for (const row of rows.slice(0, 200)) {
      const tr = element("tr", "btp-row");
      const name = element("td", "btp-player");
      const button = element("button", "btp-name");
      button.type = "button";
      button.setAttribute("aria-expanded", String(expanded.has(row.player.id)));
      button.append(prHeadshot(row.player.id, row.player.name), element("span", "", row.player.name), element("small", "", row.player.pos));
      button.addEventListener("click", () => {
        if (expanded.has(row.player.id)) expanded.delete(row.player.id);
        else expanded.add(row.player.id);
        update(false);
      });
      name.append(button);
      const matchup = element("td", "btp-matchup");
      matchup.append(prTeamLogo(row.player.slot.team.abbr), element("span", "", `${row.player.slot.team.abbr} ${row.player.slot.home ? "vs" : "@"} ${row.player.slot.opp.abbr}`));
      const line = element("td", "btp-num");
      line.append(element("b", "", String(row.line)), element("small", "", row.source === "live" ? "book" : "ref"));
      const odds = element("td", "btp-num");
      odds.append(element("b", "", row.price === null ? "—" : propFormatOdds(row.price)));
      if (row.book) odds.append(element("small", "", row.book));
      const rate = (result) => { const cell = element("td", `btp-num btp-hit ${btpHitClass(result)}`, btpPct(result)); cell.title = result.games ? `${result.hits} of ${result.decided}` : ""; return cell; };
      const mini = element("td", "");
      mini.append(btpMiniBars(row.last10, row.line, settings.side));
      const injury = btpInjury(data.injuries, row.player);
      tr.append(name, matchup, line, odds, rate(row.l5), rate(row.l10), mini, rate(row.season), element("td", "btp-num", prFixed(row.l10.average)),
        element("td", "btp-num", prFixed(row.minutes)), element("td", `btp-num btp-rank is-${row.tier}`, row.rank === null ? "—" : `${Math.round(row.rank)}`),
        element("td", "", injury ? injury.status : ""));
      if (injury) tr.lastChild.className = `btp-injury-cell ${/^out/i.test(injury.status) ? "is-out" : ""}`;
      tbody.append(tr);
      if (expanded.has(row.player.id)) {
        const detail = element("tr", "btp-detail");
        const cell = element("td");
        cell.colSpan = 12;
        cell.append(btpPropCard(row, data, { expanded: false }));
        cell.firstChild.classList.add("is-inline");
        detail.append(cell);
        tbody.append(detail);
      }
    }
    table.append(tbody);
    wrap.append(table);
    return wrap;
  };
  let cardLimit = 12;
  const cardView = (rows) => {
    const grid = element("div", "btp-cards");
    for (const row of rows.slice(0, cardLimit)) {
      const card = btpPropCard(row, data, { expanded: expanded.has(row.player.id),
        onToggle: (next) => { if (next) expanded.add(row.player.id); else expanded.delete(row.player.id); } });
      grid.append(card);
    }
    const wrap = element("div", "bt-stack");
    wrap.append(grid);
    if (rows.length > cardLimit) {
      const more = element("button", "btp-more", `Show ${Math.min(12, rows.length - cardLimit)} more`);
      more.type = "button";
      more.addEventListener("click", () => { cardLimit += 12; update(false); });
      wrap.append(more);
    }
    return wrap;
  };
  const update = (write = true) => {
    if (write) btpWriteSettings(settings);
    for (const button of layout.children) button.setAttribute("aria-current", String(button.dataset.layout === settings.layout));
    const rows = compute();
    const activeFilters = btpSettingsKeys.filter((key) => !["market", "side", "sort", "dir", "layout", "src"].includes(key) && settings[key] !== btpDefaults[key] && settings[key] !== "").length;
    status.textContent = `${rows.length} prop${rows.length === 1 ? "" : "s"}${activeFilters ? ` · ${activeFilters} filter${activeFilters === 1 ? "" : "s"}` : ""}${settings.layout === "table" ? " · click a player to expand" : ""}`;
    clear.hidden = !activeFilters;
    if (!rows.length) {
      results.replaceChildren(btEmpty(settings.src === "live" && !data.odds ? "No sportsbook lines are available. Switch “Line” to include reference lines." : "No props match these filters."));
      return;
    }
    results.replaceChildren(settings.layout === "cards" ? cardView(rows) : tableView(rows));
    if (settings.layout === "table" && rows.length > 200) results.append(element("p", "bt-note", `Showing the first 200 of ${rows.length}. Narrow the filters to see the rest.`));
  };
  update(false);
  panel.append(element("p", "bt-note", "Opp def: the opponent’s season rank for allowing this stat to the player’s position group where available (1 = allows the fewest; combos average their parts). Green = soft matchup (bottom third), red = tough (top third)."));
}
