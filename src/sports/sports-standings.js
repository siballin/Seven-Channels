// Sports standings (lazy, Sports channel): #sports/standings/<league> with playoff zones, clinch marks, an
// "if the season ended today" bracket and a computed power index; plus the standings widget's zones, team-page
// hero extras and league player game logs. ESPN's standings feed is the only source: playoff seeds and clinch
// letters are ESPN's own; nothing is worked out with tie-breakers here.

// ---------- pure helpers (also used by tests/sports-standings.test.js) ----------

const stLeagues = ["nba", "nfl", "mlb", "nhl"];

function stStat(entry, name) {
  return (entry?.stats || []).find((stat) => stat.name === name) || null;
}

function stValue(entry, name) {
  const stat = stStat(entry, name);
  if (!stat) return null;
  const value = Number(stat.value ?? String(stat.displayValue ?? "").replace(/[^\d.\-]/g, ""));
  return stat.value === undefined && (stat.displayValue === "" || stat.displayValue === "-") ? null : Number.isFinite(value) ? value : null;
}

function stDisplay(entry, name) {
  const value = stStat(entry, name)?.displayValue;
  return value == null || value === "" || value === "-" ? "" : String(value);
}

/** One ESPN standings entry as plain numbers and labels. */
function stEntry(entry, league = "") {
  const w = stValue(entry, "wins") ?? 0;
  const l = stValue(entry, "losses") ?? 0;
  const ties = stValue(entry, "ties") ?? 0;
  const otl = stValue(entry, "otLosses") ?? stValue(entry, "overtimeLosses") ?? 0;
  const gp = stValue(entry, "gamesPlayed") || w + l + ties + otl;
  const points = stValue(entry, "points");
  const diffTotal = stValue(entry, "pointDifferential");
  const hockey = league === "nhl";
  const soccer = Boolean(stStat(entry, "rank")) && !stStat(entry, "playoffSeed");
  // Win share: wins (ties count half) for most leagues; hockey and soccer go by points earned of points possible.
  const pct = hockey ? (gp ? (points ?? 0) / (2 * gp) : 0) : soccer ? (gp ? (points ?? 0) / (3 * gp) : 0) : (w + l + ties ? (w + ties / 2) / (w + l + ties) : 0);
  return {
    id: String(entry.team?.id || ""), team: entry.team || {}, w, l, t: hockey ? otl : ties, gp, pct,
    points: hockey || soccer ? points : null, gb: stDisplay(entry, "gamesBehind"), seed: stValue(entry, "playoffSeed"),
    rank: stValue(entry, "rank"), diffTotal, diff: gp && diffTotal !== null ? diffTotal / gp : null,
    pf: stValue(entry, "pointsFor"), pa: stValue(entry, "pointsAgainst"), streak: stDisplay(entry, "streak"),
    l10: stDisplay(entry, "Last Ten Games").split(",")[0].trim(), home: stDisplay(entry, "Home").split(",")[0], away: stDisplay(entry, "Road").split(",")[0],
    div: stDisplay(entry, "vs. Div.").split(",")[0] || stDisplay(entry, "Intradivision"), conf: stDisplay(entry, "vs. Conf.").split(",")[0] || stDisplay(entry, "Intraleague"),
    overall: stDisplay(entry, "overall").split(",")[0], clinch: stDisplay(entry, "clincher").trim(), note: entry.note || null, soccer,
  };
}

/**
 * ESPN standings -> groups. Conferences with divisions (level=3) give a conference group holding every team and
 * one group per division (parent = conference).
 */
function stGroups(data, league = "") {
  const groups = [];
  const has = (node) => Array.isArray(node?.standings?.entries) && node.standings.entries.length > 0;
  const top = Array.isArray(data?.children) && data.children.length ? data.children : has(data) ? [data] : [];
  for (const conference of top) {
    const divisions = (conference.children || []).filter(has);
    const short = conference.abbreviation || conference.shortName || conference.name || "";
    if (divisions.length) {
      const entries = divisions.flatMap((division) => division.standings.entries.map((entry) => ({ ...stEntry(entry, league), division: division.name })));
      groups.push({ name: conference.name, short, conference: true, entries });
      for (const division of divisions) groups.push({ name: division.name, short: division.abbreviation || division.name, parent: short, conference: false,
        entries: division.standings.entries.map((entry) => ({ ...stEntry(entry, league), division: division.name })) });
    } else if (has(conference)) {
      groups.push({ name: conference.name, short, conference: true, entries: conference.standings.entries.map((entry) => stEntry(entry, league)) });
    }
  }
  return groups;
}

/** Table order: ESPN's playoff seed (its tie-breakers), else soccer rank, else points or win share. */
function stSorted(entries) {
  return [...entries].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || (a.rank ?? 999) - (b.rank ?? 999)
    || (b.points ?? 0) - (a.points ?? 0) || b.pct - a.pct || (b.diff ?? 0) - (a.diff ?? 0));
}

/** NHL qualifiers in one conference: each division's top 3 by ESPN's conference order, then the next two as wild cards. */
function stNhlQualifiers(conference, divisions) {
  const order = stSorted(conference.entries);
  const top = new Map();
  for (const division of divisions) top.set(division.name, stSorted(division.entries).slice(0, 3));
  const tops = new Set([...top.values()].flat().map((entry) => entry.id));
  const wild = order.filter((entry) => !tops.has(entry.id)).slice(0, 2);
  return { top, wild };
}

const stZoneRules = {
  nba: [[1, 6, "playoff", "Playoffs"], [7, 10, "playin", "Play-In"]],
  nfl: [[1, 1, "bye", "Bye"], [2, 7, "playoff", "Playoffs"]],
  mlb: [[1, 2, "bye", "Bye"], [3, 6, "playoff", "Wild Card Series"]],
};

/**
 * Zones for a conference: Map team id -> { zone, label }, and the team ids after which a cut line is drawn.
 * NHL needs its divisions (division top 3 + 2 wild cards); soccer uses ESPN's own note (Champions League,
 * relegation…) with its color.
 */
function stZones(league, conference, divisions = []) {
  const zones = new Map();
  const cuts = new Set();
  const entries = stSorted(conference.entries);
  if (entries.some((entry) => entry.soccer)) {
    for (const entry of entries) if (entry.note?.description) zones.set(entry.id, { zone: "note", label: entry.note.description, color: entry.note.color || "" });
    entries.forEach((entry, index) => {
      const next = entries[index + 1];
      if (next && (zones.get(entry.id)?.label || "") !== (zones.get(next.id)?.label || "")) cuts.add(entry.id);
    });
    return { zones, cuts };
  }
  if (league === "nhl") {
    if (!divisions.length) return { zones, cuts };
    const { top, wild } = stNhlQualifiers(conference, divisions);
    for (const list of top.values()) list.forEach((entry, index) => zones.set(entry.id, { zone: "playoff", label: index === 0 ? "Division leader" : `Division ${index + 1}` }));
    wild.forEach((entry, index) => zones.set(entry.id, { zone: "wild", label: `Wild card ${index + 1}` }));
    if (wild.length) cuts.add(wild.at(-1).id);
    return { zones, cuts };
  }
  const rules = stZoneRules[league];
  if (!rules || !entries.some((entry) => entry.seed)) return { zones, cuts };
  for (const entry of entries) {
    const rule = rules.find(([from, to]) => entry.seed >= from && entry.seed <= to);
    if (rule) zones.set(entry.id, { zone: rule[2], label: rule[3] });
  }
  for (const [, to] of rules) {
    const last = entries.find((entry) => entry.seed === to);
    if (last) cuts.add(last.id);
  }
  return { zones, cuts };
}

/** "If the season ended today" matchups for one conference/league. Returns null without seeds. */
function stBracket(league, conference, divisions = []) {
  const bySeed = new Map(conference.entries.filter((entry) => entry.seed).map((entry) => [entry.seed, entry]));
  // bottom may be null with a label for a slot decided later (NBA play-in).
  const pair = (a, b, label = "") => (a && (b || label) ? { top: a, bottom: b || null, label } : null);
  if (league === "nhl") {
    if (divisions.length !== 2) return null;
    const { top, wild } = stNhlQualifiers(conference, divisions);
    const [first, second] = [...top.entries()];
    if (!first || !second || first[1].length < 3 || second[1].length < 3 || wild.length < 2) return null;
    // The division winner with the better record (ESPN's conference order) plays the second wild card.
    const order = stSorted(conference.entries).map((entry) => entry.id);
    const [best, other] = order.indexOf(first[1][0].id) < order.indexOf(second[1][0].id) ? [first, second] : [second, first];
    return { rounds: [[
      pair(best[1][0], wild[1], best[0]), pair(best[1][1], best[1][2], best[0]),
      pair(other[1][0], wild[0], other[0]), pair(other[1][1], other[1][2], other[0]),
    ].filter(Boolean)], byes: [], playIn: [] };
  }
  if (!bySeed.size) return null;
  if (league === "nba") {
    if (!bySeed.has(10)) return null;
    return { rounds: [[pair(bySeed.get(1), null, "8 seed from the play-in"), pair(bySeed.get(4), bySeed.get(5)), pair(bySeed.get(3), bySeed.get(6)), pair(bySeed.get(2), null, "7 seed from the play-in")].filter(Boolean)],
      byes: [], playIn: [pair(bySeed.get(7), bySeed.get(8), "Winner is the 7 seed"), pair(bySeed.get(9), bySeed.get(10), "Winner plays the 7–8 loser for the 8 seed")].filter(Boolean) };
  }
  if (league === "nfl") {
    if (!bySeed.has(7)) return null;
    return { rounds: [[pair(bySeed.get(2), bySeed.get(7)), pair(bySeed.get(3), bySeed.get(6)), pair(bySeed.get(4), bySeed.get(5))].filter(Boolean)],
      byes: [bySeed.get(1)].filter(Boolean), playIn: [] };
  }
  if (league === "mlb") {
    if (!bySeed.has(6)) return null;
    return { rounds: [[pair(bySeed.get(3), bySeed.get(6)), pair(bySeed.get(4), bySeed.get(5))].filter(Boolean)], byes: [bySeed.get(1), bySeed.get(2)].filter(Boolean), playIn: [] };
  }
  return null;
}

/**
 * Seven Channels power index: half win share (points share in hockey and soccer), half scoring margin per game,
 * each as a z-score across the league, shown on a 0–100-style scale (50 = league average). Deterministic.
 */
function stPowerIndex(entries) {
  const list = entries.filter((entry) => entry.gp > 0);
  if (list.length < 2) return [];
  const z = (values) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const sd = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) || 1;
    return values.map((value) => (value - mean) / sd);
  };
  const zPct = z(list.map((entry) => entry.pct));
  const zDiff = z(list.map((entry) => entry.diff ?? 0));
  return list.map((entry, index) => ({ entry, score: Math.round((50 + 15 * (zPct[index] + zDiff[index]) / 2) * 10) / 10 }))
    .sort((a, b) => b.score - a.score || b.entry.pct - a.entry.pct || a.entry.team.displayName?.localeCompare?.(b.entry.team.displayName || "") || 0)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

/** Rank change per team since a snapshot: positive = moved up. null when there's no snapshot for the team. */
function stMovement(previous, current) {
  const out = new Map();
  for (const [id, rank] of current) out.set(id, previous && Number.isFinite(previous[id]) ? previous[id] - rank : null);
  return out;
}

/** Keeps today's ranks and the last ranks from an earlier day: returns { store, previous } (previous may be null). */
function stRollSnapshot(store, key, ranks, today) {
  const next = { ...(store || {}) };
  const slot = { ...(next[key] || {}) };
  if (slot.cur && slot.cur.day !== today) slot.prev = slot.cur;
  slot.cur = { day: today, ranks };
  next[key] = slot;
  return { store: next, previous: slot.prev && slot.prev.day !== today ? slot.prev.ranks : null };
}

/** Clinch letters as ESPN uses them, per league. */
function stClinchLabel(league, letter) {
  const legends = {
    nba: { x: "Clinched playoff berth", y: "Clinched division", z: "Clinched conference", pi: "Clinched play-in", e: "Eliminated", o: "Eliminated" },
    nfl: { x: "Clinched playoff berth", y: "Clinched wild card", z: "Clinched division", "*": "Clinched first-round bye and home field", e: "Eliminated" },
    mlb: { x: "Clinched division", y: "Clinched wild card", z: "Clinched best record", "*": "Clinched first-round bye", w: "Clinched wild card", e: "Eliminated" },
    nhl: { x: "Clinched playoff berth", y: "Clinched division", z: "Clinched conference", p: "Clinched Presidents' Trophy", e: "Eliminated" },
  };
  return legends[league]?.[letter] || (letter ? "Clinch status from ESPN" : "");
}

/** A player's last games from ESPN's common/v3 game log: { labels, names, games: [{ date, opp, atVs, result, score, values }] }. */
function stGamelog(data, limit = 10) {
  const names = data?.names || [];
  const labels = data?.labels || [];
  const type = (data?.seasonTypes || []).find((item) => !/preseason/i.test(item.displayName || "")) || null;
  const games = [];
  const seen = new Set();
  for (const category of type?.categories || []) {
    for (const row of category.events || []) {
      const meta = data.events?.[row.eventId];
      if (!meta || seen.has(row.eventId) || !Array.isArray(row.stats)) continue;
      seen.add(row.eventId);
      games.push({ id: String(row.eventId), date: meta.gameDate || "", opp: meta.opponent?.abbreviation || "", oppLogo: meta.opponent?.logo || "",
        atVs: meta.atVs || "", result: meta.gameResult || "", score: meta.score || "", values: row.stats });
    }
  }
  games.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { labels, names, season: type?.displayName || "", games: games.slice(0, limit) };
}

/** The stat a game-log sparkline follows: the first of the league's usual headline stats that the player has. */
function stHeadlineStat(log, league) {
  const preferred = { nfl: ["passingYards", "rushingYards", "receivingYards", "totalTackles", "sacks"], nhl: ["points", "saves", "goals"],
    mlb: ["hits", "strikeouts", "inningsPitched"], soccer: ["totalGoals", "goals", "goalAssists", "saves"] }[league] || [];
  for (const name of preferred) {
    const index = log.names.indexOf(name);
    if (index < 0) continue;
    const values = log.games.map((game) => Number(game.values[index]));
    if (values.some((value) => Number.isFinite(value) && value !== 0)) return { name, index, label: log.labels[index] || name, values };
  }
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { stStat, stValue, stEntry, stGroups, stSorted, stNhlQualifiers, stZones, stBracket, stPowerIndex, stMovement, stRollSnapshot, stClinchLabel, stGamelog, stHeadlineStat };
}

// ---------- page (browser) ----------

const stSnapshotKey = "seven-channels.sports-standings-snap.v1";
const stToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/** Saves today's ranks and returns the ranks from the most recent earlier day this browser saw (or null). */
function stSnapshot(key, ranks) {
  let store = {};
  try { store = JSON.parse(localStorage.getItem(stSnapshotKey) || "{}") || {}; } catch { store = {}; }
  const rolled = stRollSnapshot(store, key, Object.fromEntries(ranks), stToday());
  try { localStorage.setItem(stSnapshotKey, JSON.stringify(rolled.store)); } catch { /* storage is optional */ }
  return rolled.previous;
}

function stStandingsUrl(league) {
  const path = typeof sportsLeague === "function" ? sportsLeague(league).path : "basketball/nba";
  return `https://site.api.espn.com/apis/v2/sports/${path}/standings${["nfl", "mlb", "nhl"].includes(league) ? "?level=3" : ""}`;
}

function stFetchStandings(league) {
  return typeof shFetch === "function" ? shFetch(stStandingsUrl(league), 10 * 60 * 1000) : fetch(stStandingsUrl(league)).then((response) => response.json());
}

function stTeamLink(league, team, label) {
  if (typeof leagueTeamLink === "function") return leagueTeamLink(league, team, label);
  return element("span", "", label);
}

function stRecord(entry, league) {
  return `${entry.w}-${entry.l}${entry.t || league === "nhl" ? `-${entry.t}` : ""}`;
}

function stMoveBadge(delta) {
  if (delta === null || delta === undefined) return element("span", "st-move is-none", "");
  const badge = element("span", `st-move ${delta > 0 ? "is-up" : delta < 0 ? "is-down" : "is-same"}`, delta > 0 ? `▲${delta}` : delta < 0 ? `▼${-delta}` : "–");
  badge.title = delta ? `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} since your last visit on an earlier day` : "Same place as your last visit";
  return badge;
}

function stStreakChip(streak) {
  if (!streak) return element("span", "st-streak", "–");
  return element("span", `st-streak ${/^W/i.test(streak) ? "is-win" : /^L/i.test(streak) ? "is-loss" : ""}`, streak);
}

/** ± bar centered on zero, scaled to the league's largest margin. */
function stDiffBar(value, max, digits = 1) {
  const wrap = element("span", "st-diff");
  const bar = element("i", value >= 0 ? "is-up" : "is-down");
  bar.style.setProperty("--w", `${max ? Math.min(50, Math.abs(value) / max * 50) : 0}%`);
  wrap.append(element("b", "", value === null ? "–" : `${value > 0 ? "+" : ""}${value.toFixed(digits)}`), bar);
  return wrap;
}

/** Last-10 form, margins and the next game for an expanded row (one team-schedule request, cached 30 minutes). */
function stTeamDetail(league, entry) {
  const box = element("div", "st-detail-body");
  const facts = element("dl", "sgc-facts st-facts");
  for (const [label, value] of [["Home", entry.home], ["Away", entry.away], ["Division", entry.div], [league === "mlb" ? "League" : "Conference", entry.conf], ["Last 10", entry.l10],
    ["Scored", entry.pf !== null && entry.gp ? `${(entry.pf / entry.gp).toFixed(1)} a game` : ""], ["Allowed", entry.pa !== null && entry.gp ? `${(entry.pa / entry.gp).toFixed(1)} a game` : ""]]) {
    if (value) facts.append(element("dt", "", label), element("dd", "", value));
  }
  const recent = element("div", "st-recent");
  recent.append(element("span", "sh-skeleton st-skeleton"));
  box.append(facts, recent);
  if (typeof shSchedule !== "function") return box;
  shSchedule(league, entry.id).then((schedule) => {
    const form = shForm(schedule, entry.id, 10);
    const parts = [];
    if (form.length) {
      const formRow = element("div", "st-recent-row");
      formRow.append(element("span", "st-recent-label", `Last ${form.length}`), shFormStrip(form));
      parts.push(formRow);
      const margins = form.map((game) => {
        const [mine, theirs] = String(game.score).split("–").map(Number);
        return Number.isFinite(mine) && Number.isFinite(theirs) ? mine - theirs : null;
      }).filter((value) => value !== null);
      if (margins.length >= 3 && typeof betSparkline === "function") {
        const sparkRow = element("div", "st-recent-row");
        sparkRow.append(element("span", "st-recent-label", "Margin"), betSparkline(margins, { label: `Scoring margin, last ${margins.length} games`, width: 140, height: 30 }));
        parts.push(sparkRow);
      }
    }
    const next = shNextGame(schedule, entry.id);
    if (next) {
      const opponent = (next.competitions?.[0]?.competitors || []).find((team) => String(team.team?.id) !== entry.id);
      const home = (next.competitions?.[0]?.competitors || []).find((team) => String(team.team?.id) === entry.id)?.homeAway === "home";
      const nextRow = element("div", "st-recent-row");
      nextRow.append(element("span", "st-recent-label", "Next"), element("span", "", `${home ? "vs" : "@"} ${opponent?.team?.abbreviation || opponent?.team?.displayName || "TBD"} · ${shTime(next.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`));
      parts.push(nextRow);
    }
    recent.replaceChildren(...parts);
    if (!parts.length) recent.append(element("p", "sgc-note", "No recent games on the schedule."));
  }).catch(() => recent.replaceChildren(element("p", "sgc-note", "Recent games are unavailable right now.")));
  return box;
}

function stTable(league, group, { zones, cuts }, movement) {
  const entries = stSorted(group.entries);
  const hockey = league === "nhl";
  const showGb = ["nba", "mlb"].includes(league);
  const showL10 = league !== "nfl";
  const maxDiff = Math.max(1, ...entries.map((entry) => Math.abs(entry.diff ?? 0)));
  const wrap = element("div", "st-table-wrap");
  const table = element("table", "st-table");
  const head = element("thead");
  const headRow = element("tr");
  const columns = [["#", "st-rank"], ["Team", "st-team-col"], ["W", ""], ["L", ""], ...(hockey ? [["OTL", ""]] : league === "nfl" ? [["T", "st-opt"]] : []),
    [hockey ? "PTS" : "PCT", "st-key"], ...(showGb ? [["GB", "st-opt"]] : []), [league === "nfl" ? "DIFF" : "DIFF/G", "st-diff-col"], ...(showL10 ? [["L10", "st-opt"]] : []), ["STRK", "st-opt"], ["", "st-expand-col"]];
  for (const [label, className] of columns) {
    const cell = element("th", className, label);
    cell.scope = "col";
    headRow.append(cell);
  }
  head.append(headRow);
  const body = element("tbody");
  entries.forEach((entry, index) => {
    const zone = zones.get(entry.id);
    const followed = typeof isFollowingTeamId === "function" && isFollowingTeamId(league, entry.id);
    const row = element("tr", `st-row${zone ? ` is-${zone.zone}` : ""}${followed ? " is-mine" : ""}${cuts.has(entry.id) ? " has-cut" : ""}`);
    if (zone?.color) row.style.setProperty("--zone", zone.color);
    const rank = element("td", "st-rank");
    rank.append(element("b", "", String(index + 1)), stMoveBadge(movement.get(entry.id)));
    const teamCell = element("th", "st-team-col");
    teamCell.scope = "row";
    const team = element("span", "st-team");
    team.append(shLogo(entry.team, "st-logo"), stTeamLink(league, entry.team, entry.team.shortDisplayName || entry.team.displayName || entry.team.abbreviation));
    if (entry.clinch) {
      const badge = element("span", "st-clinch", entry.clinch);
      badge.title = stClinchLabel(league, entry.clinch);
      team.append(badge);
    }
    if (followed) team.append(element("span", "st-star", "★"));
    if (zone) team.append(element("small", "st-zone-label", zone.label));
    teamCell.append(team);
    row.append(rank, teamCell, element("td", "", String(entry.w)), element("td", "", String(entry.l)));
    if (hockey || league === "nfl") row.append(element("td", hockey ? "" : "st-opt", String(entry.t)));
    row.append(element("td", "st-key", hockey ? String(entry.points ?? "–") : entry.pct.toFixed(3).replace(/^0/, "")));
    if (showGb) row.append(element("td", "st-opt", entry.gb || "–"));
    const diffCell = element("td", "st-diff-col");
    diffCell.append(stDiffBar(league === "nfl" ? entry.diffTotal : entry.diff, league === "nfl" ? Math.max(1, ...entries.map((item) => Math.abs(item.diffTotal ?? 0))) : maxDiff, league === "nfl" ? 0 : 1));
    row.append(diffCell);
    if (showL10) row.append(element("td", "st-opt", entry.l10 || "–"));
    const streakCell = element("td", "st-opt");
    streakCell.append(stStreakChip(entry.streak));
    row.append(streakCell);
    const expandCell = element("td", "st-expand-col");
    const expand = element("button", "st-expand", "▾");
    expand.type = "button";
    expand.setAttribute("aria-expanded", "false");
    expand.setAttribute("aria-label", `More about ${entry.team.displayName || "this team"}`);
    let detail = null;
    expand.addEventListener("click", () => {
      const open = expand.getAttribute("aria-expanded") !== "true";
      expand.setAttribute("aria-expanded", String(open));
      row.classList.toggle("is-open", open);
      if (open) {
        detail = element("tr", "st-detail");
        const cell = element("td");
        cell.colSpan = columns.length;
        cell.append(stTeamDetail(league, entry));
        detail.append(cell);
        row.after(detail);
      } else {
        detail?.remove();
        detail = null;
      }
    });
    expandCell.append(expand);
    row.append(expandCell);
    const shift = movement.get(entry.id);
    if(shift) channelMotion.once(row,"rank:"+league+":"+entry.id,()=>row.animate([{translate:"0 "+Math.sign(shift)*Math.min(4,Math.abs(shift))*row.offsetHeight+"px",opacity:.4},{translate:"0 0",opacity:1}],{duration:430,easing:"ease-out"}));
    body.append(row);
  });
  table.append(head, body);
  wrap.append(table);
  return wrap;
}

function stZoneLegend(league, groups) {
  const legend = element("div", "st-legend");
  const items = { nba: [["playoff", "Playoffs (1–6)"], ["playin", "Play-In (7–10)"]], nfl: [["bye", "First-round bye"], ["playoff", "Playoffs (2–7)"]],
    mlb: [["bye", "First-round bye (1–2)"], ["playoff", "Wild Card Series (3–6)"]], nhl: [["playoff", "Division top 3"], ["wild", "Wild card"]] }[league] || [];
  for (const [zone, label] of items) {
    const item = element("span", `st-legend-item is-${zone}`);
    item.append(element("i"), label);
    legend.append(item);
  }
  const letters = [...new Set(groups.flatMap((group) => group.entries.map((entry) => entry.clinch)).filter(Boolean))];
  for (const letter of letters) legend.append(element("span", "st-legend-item", `${letter} = ${stClinchLabel(league, letter)}`));
  legend.append(element("span", "st-legend-item is-note", "Seeds and clinch marks are ESPN's."));
  return legend;
}

function stBracketView(league, groups) {
  const wrap = element("div", "st-bracket");
  const conferences = groups.filter((group) => group.conference);
  let any = false;
  const team = (entry, seed) => {
    const line = element("div", "st-bracket-team");
    if (!entry) return line;
    line.style.setProperty("--team", (typeof shColor === "function" && shColor(entry.team)) || "var(--muted)");
    line.append(element("b", "st-seed", String(seed ?? entry.seed ?? "")), shLogo(entry.team, "st-logo"), stTeamLink(league, entry.team, entry.team.abbreviation || entry.team.displayName),
      element("small", "", stRecord(entry, league)));
    return line;
  };
  for (const conference of conferences) {
    const divisions = groups.filter((group) => group.parent === conference.short);
    const bracket = stBracket(league, conference, divisions);
    if (!bracket) continue;
    any = true;
    const card = element("section", "st-bracket-card");
    card.append(element("h4", "sgc-title", conference.name));
    if (bracket.byes.length) {
      const byes = element("div", "st-bracket-byes");
      byes.append(element("span", "st-bracket-label", bracket.byes.length > 1 ? "First-round byes" : "First-round bye"));
      bracket.byes.forEach((entry) => byes.append(team(entry)));
      card.append(byes);
    }
    const round = element("div", "st-bracket-round");
    const seedOf = (entry) => (league === "nhl" ? "" : entry?.seed);
    for (const matchup of bracket.rounds[0]) {
      const box = element("div", "st-matchup");
      if (matchup.label && league === "nhl") box.append(element("span", "st-bracket-label", matchup.label));
      box.append(team(matchup.top, seedOf(matchup.top)));
      if (matchup.bottom) box.append(team(matchup.bottom, seedOf(matchup.bottom)));
      else box.append(element("div", "st-bracket-team is-tbd", matchup.label));
      round.append(box);
    }
    card.append(round);
    if (bracket.playIn.length) {
      const playIn = element("div", "st-bracket-round is-playin");
      playIn.append(element("span", "st-bracket-label", "Play-In Tournament"));
      for (const matchup of bracket.playIn) {
        const box = element("div", "st-matchup");
        box.append(team(matchup.top), team(matchup.bottom), element("small", "st-bracket-note", matchup.label));
        playIn.append(box);
      }
      card.append(playIn);
    }
    wrap.append(card);
  }
  if (!any) wrap.append(element("p", "sgc-note", "ESPN hasn't published playoff seeds for this league right now, so there's no bracket to draw."));
  return wrap;
}

function stPowerView(league, groups, { limit = 0, compact = false } = {}) {
  const all = groups.filter((group) => group.conference).flatMap((group) => group.entries);
  const ranked = stPowerIndex(all);
  const box = element("div", `st-power${compact ? " is-compact" : ""}`);
  if (!ranked.length) {
    box.append(element("p", "sgc-note", "The power index needs games played."));
    return box;
  }
  const movement = compact ? new Map() : stMovement(stSnapshot(`${league}:power`, ranked.map((item) => [item.entry.id, item.rank])), ranked.map((item) => [item.entry.id, item.rank]));
  const max = Math.max(...ranked.map((item) => item.score));
  const min = Math.min(...ranked.map((item) => item.score));
  const list = element("ol", "st-power-list");
  for (const item of limit ? ranked.slice(0, limit) : ranked) {
    const row = element("li", "st-power-row");
    row.style.setProperty("--team", (typeof shColor === "function" && shColor(item.entry.team)) || "var(--signal)");
    const bar = element("i", "st-power-bar");
    bar.style.setProperty("--w", `${max === min ? 100 : 12 + (item.score - min) / (max - min) * 88}%`);
    const name = element("span", "st-power-team");
    name.append(shLogo(item.entry.team, "st-logo"), stTeamLink(league, item.entry.team, compact ? item.entry.team.abbreviation : item.entry.team.displayName || item.entry.team.abbreviation));
    row.append(element("b", "st-power-rank", String(item.rank)), compact ? "" : stMoveBadge(movement.get(item.entry.id)), name,
      element("span", "st-power-score", item.score.toFixed(1)), bar);
    if (!compact) row.append(element("small", "st-power-meta", `${stRecord(item.entry, league)} · ${item.entry.diff === null ? "–" : `${item.entry.diff > 0 ? "+" : ""}${item.entry.diff.toFixed(1)}`} margin a game`));
    list.append(row);
  }
  box.append(list);
  if (!compact) box.append(element("p", "sgc-note", `How it's worked out: half ${league === "nhl" ? "points earned out of points possible" : "win percentage"}, half average scoring margin per game, each compared with the league average (z-scores). 50 is an average team; every 15 points is about one standard deviation. It's a computed index from ESPN's standings, not an expert ranking.`));
  return box;
}

/** #sports/standings/<league>: table, bracket and power index. */
function createStandingsPage(leagueId) {
  const league = stLeagues.includes(leagueId) ? leagueId : "nba";
  const label = typeof sportsLeague === "function" ? sportsLeague(league).label : league.toUpperCase();
  const page = element("section", "st-page");
  const back = element("a", "nba-data-back", "← Sports");
  back.href = "#sports";
  const head = element("header", "st-head");
  head.append(element("h3", "st-title", `${label} standings`));
  const pills = element("nav", "st-pills");
  pills.setAttribute("aria-label", "League");
  for (const id of stLeagues) {
    const link = element("a", id === league ? "is-active" : "", typeof sportsLeague === "function" ? sportsLeague(id).label : id.toUpperCase());
    link.href = `#sports/standings/${id}`;
    if (id === league) link.setAttribute("aria-current", "page");
    pills.append(link);
  }
  head.append(pills);
  const tabs = element("div", "sgc-seg st-tabs");
  tabs.setAttribute("role", "tablist");
  const body = element("div", "st-body");
  body.append(element("span", "sh-skeleton st-skeleton-big"));
  page.append(back, head, tabs, body);
  const extra = element("p", "sgc-note st-more");
  if (league === "nba") {
    const link = element("a", "", "Sortable NBA team stats table (standard and advanced) →");
    link.href = "#sports-standings";
    extra.append(link);
  }
  extra.append(element("span", "", " Premier League, LaLiga and MLS tables are in each league's Table tab on the Sports page."));
  page.append(extra);

  stFetchStandings(league).then((data) => {
    const groups = stGroups(data, league);
    if (!groups.length) throw new TypeError("No standings.");
    let view = "table";
    let groupIndex = 0;
    const conferences = groups.map((group, index) => ({ group, index })).filter(({ group }) => group.conference);
    const draw = () => {
      tabs.querySelectorAll("button").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.view === view)));
      if (view === "bracket") return body.replaceChildren(element("p", "sgc-note", "If the season ended today: ESPN's current seeds, before any games that are still to play."), stBracketView(league, groups));
      if (view === "power") return body.replaceChildren(stPowerView(league, groups));
      const controls = element("div", "sgc-controls");
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Conference or division");
      groups.forEach((group, index) => {
        const option = element("option", "", group.parent ? `${group.parent} · ${group.name}` : group.name);
        option.value = String(index);
        select.append(option);
      });
      select.value = String(groupIndex);
      select.addEventListener("change", () => { groupIndex = Number(select.value); draw(); });
      controls.append(select);
      const group = groups[groupIndex];
      const conference = group.conference ? group : groups.find((item) => item.conference && item.short === group.parent);
      const zones = stZones(league, conference, groups.filter((item) => item.parent === conference.short));
      // Cut lines only make sense in the conference order; division tables keep the zone stripes.
      const shown = group.conference ? zones : { zones: zones.zones, cuts: new Set() };
      const sorted = stSorted(group.entries);
      const movement = stMovement(stSnapshot(`${league}:${group.name}`, sorted.map((entry, index) => [entry.id, index + 1])), sorted.map((entry, index) => [entry.id, index + 1]));
      body.replaceChildren(controls, stZoneLegend(league, [group]), stTable(league, group, shown, movement));
    };
    for (const [id, text] of [["table", "Table"], ["bracket", "Bracket"], ["power", "Power index"]]) {
      const button = element("button", "", text);
      button.type = "button";
      button.dataset.view = id;
      button.setAttribute("role", "tab");
      button.addEventListener("click", () => { view = id; draw(); });
      tabs.append(button);
    }
    // Start on the conference of a team you follow.
    const mine = conferences.find(({ group }) => group.entries.some((entry) => typeof isFollowingTeamId === "function" && isFollowingTeamId(league, entry.id)));
    groupIndex = (mine || conferences[0]).index;
    draw();
  }).catch((error) => {
    console.error("Could not load standings.", error);
    body.replaceChildren(element("p", "nba-team-hub-note", "Standings are unavailable right now. Try again in a moment."));
  });
  return page;
}

/** Zones, cut line and clinch marks for the homepage standings widget (from data it already fetched). */
function stWidgetDecor(league, data) {
  const groups = stGroups(data, league);
  const byTeam = new Map();
  for (const conference of groups.filter((group) => group.conference)) {
    const { zones, cuts } = stZones(league, conference, groups.filter((group) => group.parent === conference.short));
    for (const entry of conference.entries) byTeam.set(entry.id, { zone: zones.get(entry.id) || null, cut: cuts.has(entry.id), clinch: entry.clinch, entry });
  }
  return { byTeam, groups };
}

// ---------- team pages and player game logs ----------

/** Form strip, last result and next game for a team page hero (team schedule, cached). */
function stTeamHeroExtras(league, teamId) {
  const box = element("div", "st-hero-extras");
  if (typeof shSchedule !== "function") return box;
  shSchedule(league, teamId).then((schedule) => {
    const form = shForm(schedule, teamId, 5);
    if (form.length) {
      const row = element("div", "st-hero-row");
      row.append(element("span", "st-recent-label", "Form"), shFormStrip(form));
      box.append(row);
    }
    const next = shNextGame(schedule, teamId);
    if (next) {
      const teams = next.competitions?.[0]?.competitors || [];
      const opponent = teams.find((team) => String(team.team?.id) !== String(teamId));
      const home = teams.find((team) => String(team.team?.id) === String(teamId))?.homeAway === "home";
      const row = element("div", "st-hero-row");
      const countdown = shCountdown(next.date);
      row.append(element("span", "st-recent-label", "Next"), element("span", "", `${home ? "vs" : "@"} ${opponent?.team?.displayName || opponent?.team?.abbreviation || "TBD"} · ${shTime(next.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${countdown ? ` · in ${countdown}` : ""}`));
      box.append(row);
    }
  }).catch(() => {});
  return box;
}

/** "Last 10 games" for a league player profile from ESPN's game log (hidden when ESPN has none). */
function stGamelogSection(league, athleteId) {
  const section = element("section", "nba-db-section st-gamelog");
  const path = league.path;
  const url = `https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${encodeURIComponent(athleteId)}/gamelog`;
  (typeof shFetch === "function" ? shFetch(url, 30 * 60 * 1000) : fetch(url).then((response) => response.json())).then((data) => {
    const log = stGamelog(data, 10);
    if (!log.games.length || !log.labels.length) return section.remove();
    const kind = league.soccer ? "soccer" : league.id;
    const headline = stHeadlineStat(log, kind);
    section.append(element("h3", "", `Last ${log.games.length} games${log.season ? ` · ${log.season}` : ""}`));
    if (headline && typeof betSparkline === "function") {
      const row = element("div", "st-recent-row");
      const values = [...headline.values].reverse().map((value) => (Number.isFinite(value) ? value : 0));
      row.append(element("span", "st-recent-label", headline.label), betSparkline(values, { label: `${headline.label}, last ${values.length} games`, zero: false, width: 180, height: 34 }),
        element("small", "sh-muted", `avg ${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)}`));
      section.append(row);
    }
    const scroll = element("div", "nba-db-scroll");
    const table = element("table", "nba-db-table st-gamelog-table");
    const head = element("tr");
    for (const label of ["Date", "Opp", "Result", ...log.labels]) head.append(element("th", "", label));
    table.append(head);
    for (const game of log.games) {
      const row = element("tr");
      const date = Date.parse(game.date);
      row.append(element("td", "", Number.isFinite(date) ? new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""),
        element("td", "", `${game.atVs === "@" ? "@" : "vs"} ${game.opp}`), element("td", game.result === "W" ? "is-win" : game.result === "L" ? "is-loss" : "", `${game.result} ${game.score}`.trim()));
      game.values.forEach((value, index) => row.append(element("td", index === headline?.index ? "is-key" : "", String(value ?? ""))));
      table.append(row);
    }
    scroll.append(table);
    section.append(scroll);
  }).catch(() => section.remove());
  return section;
}
