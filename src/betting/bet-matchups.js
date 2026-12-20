// Matchup Analysis for the Betting terminal (#betting/matchups): the day's games as cards that open a matchup panel
// (records, lines, recent form, defensive profiles side by side, injuries and the game's props), and an NBA defensive
// heatmap by position group (G / F / C) and stat, from scripts/build_nba_props.py (data/nba-props/defense.json).

const btmStats = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["fg3m", "3PM"], ["stl", "STL"], ["blk", "BLK"]];
const btmMarketFor = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "three-pointers", stl: "steals", blk: "blocks" };
const btmWindows = [["season", "Season"], ["last10", "Last 10"], ["home", "Home games"], ["away", "Road games"]];

/** Heatmap cell values for one team and window: rows G, F, C and "Team", each stat -> { value, rank } (null when missing). */
function btmMatrix(defense, teamId, window = "season") {
  const data = defense?.teams?.[teamId]?.[window];
  const rows = [["G", "Guards"], ["F", "Forwards"], ["C", "Centers"], ["", "Whole team"]];
  return rows.map(([group, label]) => ({
    group, label,
    cells: btmStats.map(([stat]) => {
      const key = group ? `${group}_${stat}` : stat;
      const value = data?.[key];
      return { stat, key, value: typeof value === "number" ? value : null, rank: typeof data?.ranks?.[key] === "number" ? data.ranks[key] : null };
    }),
  }));
}

/** Last results from an ESPN team schedule: ["W", "L", …] newest last. */
function btmForm(schedule, teamId, count = 5) {
  const games = (schedule?.events || []).filter((event) => event.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return games.slice(-count).map((event) => {
    const competitor = event.competitions[0].competitors?.find((item) => String(item.team?.id) === String(teamId));
    return competitor ? (competitor.winner ? "W" : "L") : "?";
  });
}

if (typeof module !== "undefined" && module.exports) module.exports = { btmMatrix, btmForm, btmStats };

// ---------- page ----------

function btmRankColor(rank, teams) {
  // 0 = allows the fewest (tough), 1 = allows the most (soft).
  return rank ? (rank - 1) / Math.max(1, teams - 1) : null;
}

function btmHeatmap(defense, teamId, { window = "season", compact = false } = {}) {
  const team = defense?.teams?.[teamId];
  const teams = Object.keys(defense?.teams || {}).length || 30;
  const wrap = element("div", `btm-heat${compact ? " is-compact" : ""}`);
  if (!team) {
    wrap.append(btEmpty("No defensive numbers for this team yet."));
    return wrap;
  }
  const data = team[window] || {};
  const table = element("table", "btm-heat-table");
  table.append(element("caption", "", `${team.abbr} · ${btmWindows.find(([id]) => id === window)?.[1] || window} · ${data.games || 0} game${data.games === 1 ? "" : "s"}`));
  const head = element("thead");
  const headRow = element("tr");
  headRow.append(element("th", "", "Allowed to"));
  for (const [, label] of btmStats) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  let missing = false;
  for (const row of btmMatrix(defense, teamId, window)) {
    const tr = element("tr", row.group ? "" : "is-team");
    const th = element("th", "", row.label);
    th.scope = "row";
    tr.append(th);
    for (const cell of row.cells) {
      const td = element("td");
      if (cell.value === null) {
        missing = true;
        td.className = "btm-cell is-missing";
        td.textContent = "—";
        td.title = "Not in the current data file yet";
        tr.append(td);
        continue;
      }
      const shade = btmRankColor(cell.rank, teams);
      const label = `${row.label} ${btmStats.find(([stat]) => stat === cell.stat)[1]}: ${cell.value} per game allowed, rank ${cell.rank ?? "—"} of ${teams}${cell.rank ? (cell.rank <= teams / 3 ? " (tough)" : cell.rank > teams * 2 / 3 ? " (soft)" : "") : ""}`;
      const button = element(row.group ? "a" : "span", "btm-cell-inner");
      if (row.group) {
        button.href = `#betting/props?view=screener&oppTeam=${teamId}&pos=${row.group}&market=${btmMarketFor[cell.stat]}`;
        button.setAttribute("aria-label", `${label}. Open matching props.`);
      } else {
        button.setAttribute("aria-label", label);
      }
      button.title = label;
      button.append(element("b", "", String(cell.value)), element("small", "", cell.rank ? `#${cell.rank}` : ""));
      td.className = "btm-cell";
      // Diverging scale through the neutral surface: red = allows fewest, green = allows most.
      if (shade !== null) {
        const strength = Math.round(Math.abs(shade - 0.5) * 2 * 58);
        td.style.background = `color-mix(in srgb, var(${shade >= 0.5 ? "--bt-up" : "--bt-down"}) ${strength}%, var(--surface))`;
      }
      td.append(button);
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(head, body);
  const scroller = element("div", "btm-heat-scroll");
  scroller.append(table);
  wrap.append(scroller);
  if (missing) wrap.append(element("p", "bt-note", "“—”: this split arrives with the next daily data refresh."));
  return wrap;
}

function btmLegend(teams) {
  const legend = element("div", "btm-legend");
  legend.append(element("span", "", "Allows fewest (tough) · rank 1"), element("i", "btm-legend-bar"), element("span", "", `rank ${teams} · allows most (soft)`));
  return legend;
}

function createMatchupsView(params) {
  const root = element("div", "bt-stack");
  const day = bettingView.date || bettingToday();
  const state = { selected: params.get("game") || "", team: params.get("team") || "", compare: params.get("vs") || "", window: params.get("window") || "season" };
  const board = btPanel(`Games · ${btDayLabel(day)}${bettingView.sport === "all" ? "" : ` · ${bettingView.sport}`}`, { className: "bt-board" });
  const grid = element("div", "bt-games is-large");
  grid.append(betSkeleton(6, "card"));
  const detail = element("div", "btm-detail");
  board.append(grid);
  root.append(board, detail);
  let games = [];
  const drawGames = () => {
    grid.replaceChildren();
    for (const game of games) {
      grid.append(btGameCard(game, { large: true, selected: game.id === state.selected,
        onSelect: (picked) => { state.selected = state.selected === picked.id ? "" : picked.id; drawGames(); drawDetail(true); } }));
    }
  };
  const drawDetail = (scroll = false) => {
    const game = games.find((item) => item.id === state.selected);
    detail.replaceChildren();
    if (!game) return;
    detail.append(btmMatchupPanel(game, () => { state.selected = ""; drawGames(); drawDetail(); }));
    if (scroll) detail.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  btGamesFor(bettingView.sport, day).then((result) => {
    games = result.games;
    if (result.unsupported) { grid.replaceChildren(btEmpty(`Schedules for ${bettingView.sport} aren’t available here.`)); return; }
    if (!games.length) { grid.replaceChildren(btEmpty(result.failed.length ? `Couldn’t reach ESPN for ${result.failed.join(", ")}.` : "No games on this day.")); return; }
    drawGames();
    drawDetail();
    board.append(element("p", "bt-note", "Select a game for records, form, defensive profiles, injuries and props. Lines as listed by ESPN’s provider."));
  }).catch((error) => grid.replaceChildren(btEmpty(`Couldn’t load games: ${error.message}`)));
  if (bettingView.sport === "all" || bettingView.sport === "NBA") root.append(btmHeatmapPanel(state));
  return root;
}

function btmHeatmapPanel(state) {
  const panel = btPanel("NBA defensive heatmap", { className: "btm-heat-panel" });
  const body = element("div", "bt-stack");
  body.append(betSkeleton(4, "row"));
  panel.append(body);
  Promise.all([prDefense(), prSlate().catch(() => null)]).then(([defense, slate]) => {
    if (!defense?.teams) { body.replaceChildren(btEmpty("Defensive data hasn’t been built yet. It’s refreshed daily from box scores.")); return; }
    const teams = Object.entries(defense.teams).map(([id, team]) => [id, team.abbr]).sort((a, b) => a[1].localeCompare(b[1]));
    const playing = new Set((slate?.games || []).flatMap((game) => [String(game.home.id), String(game.away.id)]));
    if (!state.team || !defense.teams[state.team]) state.team = slate?.games?.[0] ? String(slate.games[0].home.id) : teams[0][0];
    const save = () => {
      const params = new URLSearchParams();
      for (const [key, value] of [["team", state.team], ["vs", state.compare], ["window", state.window === "season" ? "" : state.window], ["game", state.selected]]) if (value) params.set(key, value);
      history.replaceState(null, "", `#betting/matchups${params.toString() ? `?${params}` : ""}`);
    };
    const controls = element("div", "btm-controls");
    const pick = (value, label, includeNone) => {
      const select = element("select", "bt-select");
      select.setAttribute("aria-label", label);
      if (includeNone) select.append(new Option("Compare with…", ""));
      for (const [id, abbr] of teams) select.append(new Option(`${abbr}${playing.has(id) ? " · plays today" : ""}`, id));
      select.value = value;
      return select;
    };
    const teamSelect = pick(state.team, "Team", false);
    const compareSelect = pick(state.compare, "Compare with team", true);
    const windows = element("div", "bt-segmented");
    windows.setAttribute("role", "group");
    windows.setAttribute("aria-label", "Games included");
    for (const [id, label] of btmWindows) {
      const button = element("button", "", label);
      button.type = "button";
      button.dataset.window = id;
      button.addEventListener("click", () => { state.window = id; draw(); });
      windows.append(button);
    }
    controls.append(teamSelect, compareSelect, windows);
    const maps = element("div", "btm-maps");
    const count = teams.length;
    const notes = element("div", "bt-stack");
    notes.append(btmLegend(count),
      element("p", "bt-note", `How to read it: each cell is what opponents’ guards, forwards or centers scored against this team per game, with the team’s league rank (1 = allows the fewest, ${count} = allows the most). Greener cells are friendlier for overs. Positions use ESPN’s listed position (G / F / C), which doesn’t always match on-court roles. “Home games” and “Road games” split by where this team played. Click a position cell to see today’s matching props against this team.`),
      element("p", "bt-note", `Source: ESPN box scores, built ${prWhen(defense.generatedAt)}. Sample sizes are in each table’s caption; last-10 and home/road splits are small samples.`));
    body.replaceChildren(controls, maps, notes);
    const draw = () => {
      save();
      for (const button of windows.children) button.setAttribute("aria-pressed", String(button.dataset.window === state.window));
      maps.replaceChildren(btmHeatmap(defense, state.team, { window: state.window }));
      if (state.compare && state.compare !== state.team) maps.append(btmHeatmap(defense, state.compare, { window: state.window }));
      maps.classList.toggle("is-pair", Boolean(state.compare && state.compare !== state.team));
    };
    teamSelect.addEventListener("change", () => { state.team = teamSelect.value; draw(); });
    compareSelect.addEventListener("change", () => { state.compare = compareSelect.value; draw(); });
    draw();
  }).catch((error) => body.replaceChildren(btEmpty(`Couldn’t load defensive data: ${error.message}`)));
  return panel;
}

// ---------- matchup panel ----------

const btmScheduleCache = new Map();
function btmSchedule(league, teamId) {
  const key = `${league}:${teamId}`;
  if (!btmScheduleCache.has(key)) {
    const path = sportsLeague(league).path;
    btmScheduleCache.set(key, fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}/schedule`)
      .then((response) => (response.ok ? response.json() : null)).catch(() => null));
  }
  return btmScheduleCache.get(key);
}

function btmFormStrip(results) {
  const strip = element("span", "btm-form");
  strip.setAttribute("aria-label", results.length ? `Last ${results.length}: ${results.join(" ")}` : "No recent results");
  if (!results.length) strip.append(element("small", "", "—"));
  for (const result of results) strip.append(element("i", `is-${result === "W" ? "win" : result === "L" ? "loss" : "unknown"}`, result));
  return strip;
}

function btmMatchupPanel(game, onClose) {
  const panel = btPanel(`${game.away?.abbr} @ ${game.home?.abbr}`, { className: "btm-panel" });
  const close = element("button", "btp-clear", "Close");
  close.type = "button";
  close.addEventListener("click", onClose);
  panel.querySelector(".bt-panel-head").append(close);
  if (game.away?.color) panel.style.setProperty("--away", game.away.color);
  if (game.home?.color) panel.style.setProperty("--home", game.home.color);

  // Header: logos, records, form and the market line.
  const header = element("div", "btm-head");
  const side = (team, label) => {
    const box = element("div", `btm-side is-${label}`);
    const form = element("span", "btm-form-slot");
    form.append(btmFormStrip([]));
    box.append(btTeamLogo(team, "is-xl"), element("strong", "", team?.name || team?.abbr || ""), element("small", "", `${team?.record || "—"} · ${label === "home" ? "Home" : "Away"}`), form);
    btmSchedule(game.league, team?.id).then((schedule) => form.replaceChildren(btmFormStrip(btmForm(schedule, team?.id))));
    return box;
  };
  const middle = element("div", "btm-mid");
  middle.append(element("span", "btm-when", game.state === "pre" ? `${btDayLabel(prGameDay(game.date))} · ${btTime(game.date)}` : game.status));
  if (game.state !== "pre") middle.append(element("strong", "btm-score", `${game.away?.score ?? ""} – ${game.home?.score ?? ""}`));
  const lines = element("dl", "btm-lines");
  const add = (term, value) => lines.append(element("dt", "", term), element("dd", "", value));
  add("Spread", game.odds?.details || "—");
  add("Total", game.odds?.total !== null && game.odds?.total !== undefined ? String(game.odds.total) : "—");
  add("Moneyline", game.odds && (game.odds.awayMl !== null || game.odds.homeMl !== null) ? `${game.away?.abbr} ${btOdds(game.odds.awayMl)} · ${game.home?.abbr} ${btOdds(game.odds.homeMl)}` : "—");
  middle.append(lines);
  if (game.odds?.provider) middle.append(element("small", "bt-note", `Lines: ${game.odds.provider} via ESPN`));
  header.append(side(game.away, "away"), middle, side(game.home, "home"));
  panel.append(header);

  if (game.league !== "nba") {
    panel.append(element("p", "bt-note", "Defensive profiles, injuries and props are available for NBA games."));
    if (game.link) panel.append(btLink("Game page on ESPN ↗", game.link));
    return panel;
  }

  const body = element("div", "btm-body");
  body.append(betSkeleton(3, "row"));
  panel.append(body);
  Promise.all([prDefense().catch(() => null), prInjuries().catch(() => null), btpData().catch(() => null)]).then(([defense, injuries, data]) => {
    body.replaceChildren();
    const away = defense?.teams?.[game.away?.id];
    const home = defense?.teams?.[game.home?.id];
    // Team profiles side by side (per game allowed: lower is a better defense; pace: possessions per 48).
    const profile = btPanel("Team defense", { className: "btm-sub" });
    if (away && home) {
      const row = (label, key, better = "lower", digits = 1) => ({ label, left: away.season[key] ?? null, right: home.season[key] ?? null, better,
        format: (value) => value.toFixed(digits) });
      profile.append(betCompareBars([
        row("Defensive rating", "drtg"), row("Points allowed", "pts"), row("Rebounds allowed", "reb"), row("Assists allowed", "ast"),
        row("3PM allowed", "fg3m"), row("Steals by opponents", "stl"), row("Pace", "pace", "higher"),
      ], { leftLabel: game.away.abbr, rightLabel: game.home.abbr }),
      element("p", "bt-note", `Season, per game. Highlighted = the stronger defense on that line (fewer allowed); for pace, the faster team. ${away.season.games}/${home.season.games} games.`));
    } else {
      profile.append(btEmpty("Defensive numbers for these teams aren’t built yet."));
    }
    // Position profile: each team's heatmap.
    const heat = btPanel("Allowed by position", { className: "btm-sub is-wide" });
    if (away && home) {
      const pair = element("div", "btm-maps is-pair");
      pair.append(btmHeatmap(defense, game.away.id, { compact: true }), btmHeatmap(defense, game.home.id, { compact: true }));
      heat.append(pair, btLink("Open in the heatmap →", `#betting/matchups?team=${game.away.id}&vs=${game.home.id}`));
    }
    // Injuries.
    const hurt = btPanel("Injury report", { className: "btm-sub" });
    if (injuries) {
      const columns = element("div", "btm-injuries");
      for (const team of [game.away, game.home]) {
        const list = injuries.teams.get(String(team.id)) || [];
        const box = element("div", "");
        box.append(element("h4", "btp-subhead", team.abbr));
        if (!list.length) box.append(element("p", "bt-note", "Nobody listed."));
        const ul = element("ul", "btp-injury-list");
        for (const item of list) {
          const li = element("li");
          li.append(element("strong", "", item.name), element("span", `btp-injury ${/^out/i.test(item.status) ? "is-out" : ""}`, item.status), element("small", "", item.comment || ""));
          ul.append(li);
        }
        box.append(ul);
        columns.append(box);
      }
      hurt.append(columns, element("p", "bt-note", `ESPN injury report, fetched ${prWhen(injuries.fetchedAt)}.`));
    } else {
      hurt.append(btEmpty("ESPN’s injury report couldn’t be loaded."));
    }
    // Props for this game (points by default), best L10 hit rates first.
    const props = btPanel("Props in this game", { className: "btm-sub" });
    const slateGame = data?.slate?.games?.find((item) => String(item.id) === String(game.id) || (String(item.home.id) === String(game.home.id) && String(item.away.id) === String(game.away.id)));
    if (!data?.slate || !slateGame) {
      props.append(btEmpty("This game isn’t on today’s prop slate (the slate covers today’s NBA games)."));
    } else {
      const settings = { ...btpDefaults, game: String(slateGame.id), min: "20" };
      data.settings = settings;
      const rows = data.players.map((player) => btpScreenRow(player, settings, { defense, liveRows: data.odds ? prLiveQuotes(data.odds, player.name, settings.market) : [] }))
        .filter(Boolean).sort((a, b) => (b.l10.hitRate ?? -1) - (a.l10.hitRate ?? -1)).slice(0, 8);
      const list = element("ul", "btm-props");
      for (const row of rows) {
        const li = element("li");
        const link = element("a", "btm-prop");
        link.href = `#betting/props?view=screener&game=${slateGame.id}&q=${encodeURIComponent(row.player.name)}`;
        link.append(prHeadshot(row.player.id, row.player.name), element("strong", "", row.player.name),
          element("span", "", `O ${row.line} PTS${row.source === "live" ? "" : " (ref)"}`), btpMiniBars(row.last10, row.line, "over"),
          element("b", `btp-hit ${btpHitClass(row.l10)}`, `L10 ${btpPct(row.l10)}`));
        li.append(link);
        list.append(li);
      }
      props.append(rows.length ? list : btEmpty("No rotation players with 20+ minutes found."),
        btLink("All props in this game →", `#betting/props?view=screener&game=${slateGame.id}`),
        element("p", "bt-note", "Historical hit rates at the listed line — a description of past games, not a probability."));
    }
    const grid = element("div", "btm-grid");
    grid.append(profile, props, heat, hurt);
    body.append(grid);
  });
  return panel;
}
