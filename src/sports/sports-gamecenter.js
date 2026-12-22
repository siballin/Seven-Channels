// Sports game center visuals (lazy, Sports channel): standout player cards, NBA shot chart / win probability / runs,
// NFL drive chart, MLB pitch and spray charts, NHL shot map, soccer possession, play icons and stat bars.
// Everything is drawn from ESPN's own game data; a chart is left out when the feed doesn't carry what it needs.

// ---------- pure helpers (also used by tests/sports-gamecenter.test.js) ----------

function sgcNum(value) {
  const number = parseFloat(String(value ?? "").replace(/[^\d.\-]/g, ""));
  return Number.isFinite(number) ? number : null;
}

/** "8-18" -> [8, 18]. */
function sgcPair(value) {
  const match = /^(\d+)\s*-\s*(\d+)$/.exec(String(value ?? "").trim());
  return match ? [Number(match[1]), Number(match[2])] : [null, null];
}

/** One NBA box score row (labels from ESPN: MIN PTS FG 3PT FT REB AST TO STL BLK OREB DREB PF +/-) as numbers. */
function sgcNbaLine(labels, stats) {
  const cell = (label) => stats?.[labels.indexOf(label)];
  const num = (label) => labels.includes(label) ? sgcNum(cell(label)) : null;
  const [fgm, fga] = sgcPair(cell("FG"));
  const [fg3m, fg3a] = sgcPair(cell("3PT"));
  const [ftm, fta] = sgcPair(cell("FT"));
  return { min: num("MIN"), pts: num("PTS"), reb: num("REB"), ast: num("AST"), stl: num("STL"), blk: num("BLK"), tov: num("TO"),
    oreb: num("OREB"), dreb: num("DREB"), pf: num("PF"), pm: num("+/-"), fgm, fga, fg3m, fg3a, ftm, fta };
}

/** John Hollinger's game score: one number for a whole box score line (about 10 is average, 40+ is a great night). */
function sgcGameScore(line) {
  const v = (key) => line[key] || 0;
  return Math.round((v("pts") + 0.4 * v("fgm") - 0.7 * v("fga") - 0.4 * (v("fta") - v("ftm")) + 0.7 * v("oreb") + 0.3 * v("dreb")
    + v("stl") + 0.7 * v("ast") + 0.7 * v("blk") - 0.4 * v("pf") - v("tov")) * 10) / 10;
}

/** Notable box score marks, best first. */
function sgcMilestones(line) {
  const out = [];
  const tens = ["pts", "reb", "ast", "stl", "blk"].filter((key) => (line[key] || 0) >= 10).length;
  if (tens >= 3) out.push(tens >= 4 ? "Quadruple-double" : "Triple-double");
  if ((line.pts || 0) >= 50) out.push(`${line.pts}-point game`);
  else if ((line.pts || 0) >= 40) out.push(`${line.pts}-point game`);
  if ((line.reb || 0) >= 20) out.push(`${line.reb} rebounds`);
  if ((line.ast || 0) >= 15) out.push(`${line.ast} assists`);
  if ((line.fg3m || 0) >= 8) out.push(`${line.fg3m} threes`);
  if ((line.blk || 0) >= 6) out.push(`${line.blk} blocks`);
  if ((line.stl || 0) >= 6) out.push(`${line.stl} steals`);
  if (tens === 2 && (line.pts || 0) >= 30) out.push("30-point double-double");
  return out;
}

/** Every player who played in an NBA summary's box score, with team, line, game score and milestones. */
function sgcNbaPlayers(summary, eventId = "") {
  const players = [];
  for (const team of summary?.boxscore?.players || []) {
    const group = team.statistics?.[0];
    const labels = group?.labels || [];
    for (const row of group?.athletes || []) {
      if (row.didNotPlay || !Array.isArray(row.stats) || !row.stats.length) continue;
      const line = sgcNbaLine(labels, row.stats);
      if (!line.min) continue;
      players.push({ id: String(row.athlete?.id || ""), name: row.athlete?.displayName || "", short: row.athlete?.shortName || "",
        headshot: row.athlete?.headshot?.href || "", position: row.athlete?.position?.abbreviation || "",
        team: { id: String(team.team?.id || ""), abbreviation: team.team?.abbreviation || "", color: team.team?.color || "", logo: team.team?.logo || "", displayName: team.team?.displayName || "" },
        line, gameScore: sgcGameScore(line), milestones: sgcMilestones(line), eventId: String(eventId) });
    }
  }
  return players;
}

/**
 * The night's standout cards from every player line: player of the night (best game score), top scorer,
 * defensive standout (steals + blocks, at least 4) and milestone games. A player appears once at most, in the
 * first card they earn. Returns [{ kind, title, player, value, detail }].
 */
function sgcStandouts(players) {
  const used = new Set();
  const cards = [];
  const take = (kind, title, list, value, detail, ok = () => true) => {
    const best = list.filter((player) => !used.has(player.id) && ok(player)).sort((a, b) => value(b) - value(a) || b.gameScore - a.gameScore)[0];
    if (!best) return;
    used.add(best.id);
    cards.push({ kind, title, player: best, value: value(best), detail: detail(best) });
  };
  const line = (player) => [`${player.line.pts ?? 0} PTS`, `${player.line.reb ?? 0} REB`, `${player.line.ast ?? 0} AST`].join(" · ");
  take("potn", "Player of the night", players, (player) => player.gameScore, (player) => `${line(player)} · game score ${player.gameScore}`);
  take("scorer", "Top scorer", players, (player) => player.line.pts || 0,
    (player) => `${player.line.fgm ?? "–"}/${player.line.fga ?? "–"} FG · ${player.line.fg3m ?? 0} three${player.line.fg3m === 1 ? "" : "s"} · ${player.line.ftm ?? 0}/${player.line.fta ?? 0} FT`);
  take("defense", "Defensive standout", players, (player) => (player.line.stl || 0) + (player.line.blk || 0),
    (player) => `${player.line.stl || 0} steal${player.line.stl === 1 ? "" : "s"} · ${player.line.blk || 0} block${player.line.blk === 1 ? "" : "s"} · ${player.line.dreb || 0} defensive rebounds`,
    (player) => (player.line.stl || 0) + (player.line.blk || 0) >= 4);
  for (const player of players.filter((item) => item.milestones.length).sort((a, b) => b.gameScore - a.gameScore)) {
    if (cards.filter((card) => card.kind === "milestone").length >= 2) break;
    if (used.has(player.id)) {
      const card = cards.find((item) => item.player.id === player.id);
      if (card && !card.milestone) card.milestone = player.milestones[0];
      continue;
    }
    used.add(player.id);
    cards.push({ kind: "milestone", title: player.milestones[0], player, value: player.gameScore, detail: line(player), milestone: player.milestones[0] });
  }
  return cards;
}

/**
 * Hot streak from a player's game log (propParseGamelog rows, newest first): last five vs the rest of this season.
 * Needs 10+ games this season; returns null otherwise.
 */
function sgcHotStreak(games, key = "pts") {
  const season = games[0]?.season;
  const current = games.filter((game) => game.season === season && !game.postseason && Number.isFinite(game[key]));
  if (current.length < 10) return null;
  const recent = current.slice(0, 5);
  const avg = (list) => list.reduce((sum, game) => sum + game[key], 0) / list.length;
  const last5 = avg(recent);
  const seasonAvg = avg(current);
  return { last5: Math.round(last5 * 10) / 10, season: Math.round(seasonAvg * 10) / 10, diff: Math.round((last5 - seasonAvg) * 10) / 10,
    values: recent.map((game) => game[key]).reverse(), games: current.length };
}

/** Best single value per scoreboard leader category across the day's games (NFL, NHL, MLB, …). */
function sgcLeaderCards(events, limit = 4) {
  const best = new Map();
  for (const event of events || []) {
    const competition = event.competitions?.[0];
    if (!["in", "post"].includes(competition?.status?.type?.state)) continue;
    // Leaders sit on each competitor (NBA, NHL, MLB) or on the game itself (NFL, with the team id on the leader).
    const groups = [...(competition.competitors || []).flatMap((competitor) => (competitor.leaders || []).map((group) => ({ group, team: competitor.team }))),
      ...(competition.leaders || []).map((group) => ({ group, team: null }))];
    for (const { group, team } of groups) {
      const leader = group.leaders?.[0];
      const value = Number(leader?.value);
      if (!leader?.athlete?.displayName || !Number.isFinite(value)) continue;
      const key = group.name || group.displayName;
      if (/rating|average/i.test(`${group.name} ${group.displayName}`)) continue; // not comparable across one game
      const teamId = String(leader.team?.id || leader.athlete?.team?.id || "");
      const owner = team || (competition.competitors || []).find((competitor) => String(competitor.team?.id) === teamId)?.team || {};
      const current = best.get(key);
      if (!current || value > current.value) {
        best.set(key, { category: group.displayName || group.name, value, display: leader.displayValue || String(value),
          athlete: leader.athlete, team: owner, eventId: String(event.id) });
      }
    }
  }
  return [...best.values()].slice(0, limit);
}

/** Shots with court/rink coordinates. NBA: feet, rim at (25, 0); NHL: rink -100…100 × -42.5…42.5. Free throws are left out. */
function sgcShots(summary, sport = "nba") {
  const valid = sport === "nhl"
    ? (c) => Math.abs(c.x) <= 100 && Math.abs(c.y) <= 43
    : (c) => c.x >= 0 && c.x <= 50 && c.y >= -6 && c.y <= 90;
  return (summary?.plays || []).filter((play) => play.shootingPlay && play.coordinate && Number.isFinite(play.coordinate.x) && Number.isFinite(play.coordinate.y)
    && !/free throw/i.test(play.type?.text || "") && valid(play.coordinate))
    .map((play) => ({ x: play.coordinate.x, y: play.coordinate.y, made: Boolean(play.scoringPlay), value: play.scoreValue || 0,
      three: play.scoreValue === 3 || /three point/i.test(play.text || ""), team: String(play.team?.id || ""),
      player: String(play.participants?.[0]?.athlete?.id || ""), period: play.period?.number || 0,
      clock: play.clock?.displayValue || "", text: play.text || "", kind: sport === "nhl" ? (play.type?.abbreviation || play.type?.text || "") : "" }));
}

/** Scoring timeline from plays with running scores: [{ index, home, away, diff, period, clock }] (only where the score changed). */
function sgcScoreTimeline(plays) {
  const out = [];
  let lastHome = 0;
  let lastAway = 0;
  (plays || []).forEach((play, index) => {
    const home = Number(play.homeScore);
    const away = Number(play.awayScore);
    if (!Number.isFinite(home) || !Number.isFinite(away) || (home === lastHome && away === lastAway)) return;
    out.push({ index, home, away, diff: home - away, period: play.period?.number || 0, clock: play.clock?.displayValue || "", homeDelta: home - lastHome, awayDelta: away - lastAway });
    lastHome = home;
    lastAway = away;
  });
  return out;
}

/** Lead changes, ties, largest leads and scoring runs (unanswered points; runs of `minRun`+ are listed). */
function sgcGameFlowStats(plays, minRun = 8) {
  const timeline = sgcScoreTimeline(plays);
  let leader = 0;
  let leadChanges = 0;
  let ties = 0;
  let homeLead = 0;
  let awayLead = 0;
  const changes = [];
  const runs = [];
  const allRuns = [];
  let run = null;
  for (const point of timeline) {
    const sign = Math.sign(point.diff);
    if (sign === 0 && leader !== 0) ties += 1;
    if (sign !== 0 && leader !== 0 && sign !== leader) {
      leadChanges += 1;
      changes.push(point);
    }
    if (sign !== 0) leader = sign;
    homeLead = Math.max(homeLead, point.diff);
    awayLead = Math.max(awayLead, -point.diff);
    // A score by one side only extends that side's run; a score by the other side ends it.
    const side = point.homeDelta > 0 && point.awayDelta <= 0 ? "home" : point.awayDelta > 0 && point.homeDelta <= 0 ? "away" : null;
    const points = side === "home" ? point.homeDelta : point.awayDelta;
    if (side && run?.side === side) {
      run.points += points;
      run.end = point;
    } else {
      if (run) allRuns.push(run);
      run = side ? { side, points, start: point, end: point } : null;
    }
  }
  if (run) allRuns.push(run);
  runs.push(...allRuns.filter((item) => item.points >= minRun));
  const best = (side) => allRuns.filter((item) => item.side === side).sort((a, b) => b.points - a.points)[0] || null;
  return { leadChanges, ties, homeLead, awayLead, runs, changes, bestHome: best("home"), bestAway: best("away"), timeline };
}

/** ESPN win probability as home-team percentages (0–100), with each point's period from the matching play. */
function sgcWinSeries(summary) {
  const list = Array.isArray(summary?.winprobability) ? summary.winprobability : [];
  if (list.length < 2) return [];
  const periods = new Map();
  for (const play of summary.plays || []) periods.set(String(play.id), play.period?.number || 0);
  for (const drive of summary.drives?.previous || []) for (const play of drive.plays || []) periods.set(String(play.id), play.period?.number || 0);
  let lastPeriod = 1;
  return list.filter((item) => Number.isFinite(Number(item.homeWinPercentage))).map((item) => {
    const period = periods.get(String(item.playId)) || lastPeriod;
    lastPeriod = period;
    return { home: Math.round(Number(item.homeWinPercentage) * 1000) / 10, period };
  });
}

/** "KC 29" -> yards from the home team's goal line (0 = home goal, 100 = away goal); "50" -> 50. */
function sgcYard(text, homeAbbr, fallback = null) {
  const match = /^([A-Z]{2,4})\s+(\d{1,2})$/.exec(String(text || "").trim());
  if (match) return match[1] === homeAbbr ? Number(match[2]) : 100 - Number(match[2]);
  if (/^50$/.test(String(text || "").trim())) return 50;
  return Number.isFinite(Number(fallback)) && fallback !== null ? Number(fallback) : null;
}

/** NFL drives on one field (0 = home goal line, 100 = away goal line). */
function sgcDrives(summary) {
  const competitors = summary?.header?.competitions?.[0]?.competitors || [];
  const home = competitors.find((team) => team.homeAway === "home")?.team || {};
  const homeAbbr = home.abbreviation || "";
  const drives = [...(summary?.drives?.previous || []), ...(summary?.drives?.current ? [summary.drives.current] : [])];
  const seen = new Set();
  return drives.filter((drive) => drive && !seen.has(drive.id) && seen.add(drive.id)).map((drive) => {
    const start = sgcYard(drive.start?.text, homeAbbr, drive.start?.yardLine);
    const end = sgcYard(drive.end?.text, homeAbbr, drive.end?.yardLine);
    const result = drive.displayResult || drive.result || (drive === summary.drives?.current ? "In progress" : "");
    return { id: String(drive.id || ""), team: { id: String(drive.team?.id || ""), abbreviation: drive.team?.abbreviation || "", logo: drive.team?.logos?.[0]?.href || "" },
      home: String(drive.team?.id || "") === String(home.id || ""), start, end, result, isScore: Boolean(drive.isScore),
      yards: Number.isFinite(Number(drive.yards)) ? Number(drive.yards) : null, plays: drive.offensivePlays ?? null,
      time: drive.timeElapsed?.displayValue || "", period: drive.start?.period?.number || 0, description: drive.description || "",
      current: drive === summary.drives?.current };
  }).filter((drive) => drive.start !== null);
}

/** NFL team splits from the box score: pass/rush yards, red zone, third down, time of possession. */
function sgcNflSplits(summary) {
  return (summary?.boxscore?.teams || []).map((team) => {
    const stat = (name) => (team.statistics || []).find((item) => item.name === name)?.displayValue ?? null;
    return { team: team.team || {}, passing: sgcNum(stat("netPassingYards")), rushing: sgcNum(stat("rushingYards")), redZone: stat("redZoneAttempts"),
      thirdDown: stat("thirdDownEff"), possession: stat("possessionTime"), turnovers: sgcNum(stat("turnovers")), total: sgcNum(stat("totalYards")) };
  });
}

/** MLB pitches with a location (ESPN's pitch grid; the rule-book zone is about x 92–146, y 158–196 on it). */
function sgcPitches(summary) {
  const kind = (type) => /^ball|hit-by-pitch|intentional/.test(type) ? "ball" : /^strike/.test(type) ? "strike" : /^foul/.test(type) ? "foul" : "inplay";
  // Result and batter-change rows repeat the last pitch's location; only real pitches count.
  return (summary?.plays || []).filter((play) => play.pitchCoordinate && Number.isFinite(play.pitchCoordinate.x) && Number.isFinite(play.pitchCoordinate.y)
    && !/^(play-result|end-|start-)/.test(play.type?.type || ""))
    .map((play) => ({ x: play.pitchCoordinate.x, y: play.pitchCoordinate.y, result: kind(play.type?.type || ""),
      pitch: play.pitchType?.abbreviation || "", pitchName: play.pitchType?.text || "", mph: play.pitchVelocity || null,
      pitcher: String(play.participants?.find((item) => item.type === "pitcher")?.athlete?.id || ""),
      batter: String(play.participants?.find((item) => item.type === "batter")?.athlete?.id || ""), text: play.text || "", inning: play.period?.number || 0, half: play.period?.type || "" }));
}

/** Balls in play with a landing spot (home plate is about (125, 205) on ESPN's field grid). */
function sgcSpray(summary) {
  const hit = /^(single|double|triple|home-run)$/;
  return (summary?.plays || []).filter((play) => play.hitCoordinate && !/^foul/.test(play.type?.type || "") && play.type?.type)
    .filter((play) => hit.test(play.type.type) || /out|sacrifice|fielders-choice|error|double-play/.test(play.type.type))
    .map((play) => ({ x: play.hitCoordinate.x, y: play.hitCoordinate.y, result: play.type.type === "home-run" ? "hr" : hit.test(play.type.type) ? "hit" : "out",
      label: play.type.text || "", text: play.text || "", inning: play.period?.number || 0, half: play.period?.type || "",
      batter: String(play.participants?.find((item) => item.type === "batter")?.athlete?.id || "") }));
}

/** A play's icon: { kind, label, badge } or null for routine plays. */
function sgcPlayKind(play, sport = "nba") {
  const type = String(play?.type?.text || "").toLowerCase();
  const text = `${type} ${String(play?.text || "").toLowerCase()}`;
  const mark = (kind, label, badge) => ({ kind, label, badge });
  if (sport === "nfl") {
    if (/touchdown/.test(text)) return mark("score", "Touchdown", "TD");
    if (/field goal/.test(text) && /good/.test(text)) return mark("score", "Field goal", "FG");
    if (/field goal/.test(text)) return mark("miss", "Missed field goal", "FG");
    if (/intercept/.test(text)) return mark("turnover", "Interception", "INT");
    if (/fumble/.test(text) && /recovered by/.test(text)) return mark("turnover", "Fumble", "FUM");
    if (/sack/.test(text)) return mark("defense", "Sack", "SK");
    if (/penalty/.test(text)) return mark("foul", "Penalty", "FLAG");
    if (/timeout/.test(type)) return mark("timeout", "Timeout", "TO");
    if (/safety/.test(text)) return mark("score", "Safety", "SAF");
    return null;
  }
  if (sport === "nhl") {
    if (/^goal/.test(type)) return mark("score", "Goal", "G");
    if (/penalty|holding|hooking|tripping|interference|slashing|high-sticking|roughing|too many men/.test(type)) return mark("foul", "Penalty", "PEN");
    return null;
  }
  if (/timeout/.test(type)) return mark("timeout", "Timeout", "T/O");
  if (/substitution|enters the game/.test(text)) return mark("sub", "Substitution", "SUB");
  if (/turnover|traveling|offensive foul/.test(type)) return mark("turnover", "Turnover", "TOV");
  if (/foul/.test(type)) return mark("foul", "Foul", "FOUL");
  if (/blocks/.test(text)) return mark("defense", "Block", "BLK");
  if (play?.shootingPlay && !/free throw/.test(type)) {
    if (!play.scoringPlay) return null;
    if (/dunk/.test(type)) return mark("score", "Dunk", "DUNK");
    if (play.scoreValue === 3 || /three point/.test(text)) return mark("three", "Three-pointer", "3PT");
    return mark("score", "Basket", "2PT");
  }
  return null;
}

function sgcKeepReplay(previousGame, nextGame, slider) {
  return nextGame != null && previousGame === String(nextGame) && slider != null &&
    slider.valueAsNumber >= 0 && slider.valueAsNumber < Number(slider.max);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { sgcKeepReplay, sgcNum, sgcPair, sgcNbaLine, sgcGameScore, sgcMilestones, sgcNbaPlayers, sgcStandouts, sgcHotStreak, sgcLeaderCards,
    sgcShots, sgcScoreTimeline, sgcGameFlowStats, sgcWinSeries, sgcYard, sgcDrives, sgcNflSplits, sgcPitches, sgcSpray, sgcPlayKind };
}

// ---------- page (browser) ----------

const sgcSvg = (tag, attributes = {}, text) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
};

function sgcColor(team, fallback = "#6b7280") {
  return /^[0-9a-f]{6}$/i.test(team?.color || "") ? `#${team.color}` : fallback;
}

/** Two team colors that can be told apart: the away team switches to its alternate when both are close. */
function sgcPairColors(away, home) {
  const hex = (team, key = "color") => (/^[0-9a-f]{6}$/i.test(team?.[key] || "") ? team[key] : null);
  const rgb = (value) => [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  const distance = (a, b) => Math.hypot(...rgb(a).map((channel, index) => channel - rgb(b)[index]));
  const homeColor = hex(home) || "55607a";
  let awayColor = hex(away) || "3a4558";
  if (distance(awayColor, homeColor) < 90 && hex(away, "alternateColor") && distance(hex(away, "alternateColor"), homeColor) > distance(awayColor, homeColor)) awayColor = hex(away, "alternateColor");
  return { away: `#${awayColor}`, home: `#${homeColor}` };
}

function sgcSection(title, note = "") {
  const section = element("section", "sgc-section");
  section.append(element("h4", "sgc-title", title));
  if (note) section.append(element("p", "sgc-note", note));
  return section;
}

function sgcPortrait(name, src, color) {
  const portrait = element("span", "sh-portrait sgc-portrait");
  portrait.style.setProperty("--team", color || "var(--muted)");
  const url = typeof src === "string" ? src : src?.href;
  if (typeof url === "string" && /^https:\/\//.test(url)) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => image.remove(), { once: true });
    portrait.append(image);
  }
  portrait.dataset.initials = String(name || "").split(/\s+/).map((part) => part[0] || "").slice(0, 2).join("");
  return portrait;
}

/** Fills an element with an SVG built for its current width, and redraws when the width changes. */
function sgcResponsive(wrap, build, fallback = 640) {
  if (typeof betResponsive === "function") return betResponsive(wrap, build, fallback);
  wrap.append(build(fallback));
  return wrap;
}

// ---------- standout players (homepage) ----------

const sgcSummaryCache = new Map();
function sgcSummary(path, event) {
  const state = event.competitions?.[0]?.status?.type?.state;
  const url = `https://site.api.espn.com/apis/site/v2/sports/${path}/summary?event=${encodeURIComponent(event.id)}`;
  return typeof shFetch === "function" ? shFetch(url, state === "post" ? 6 * 60 * 60 * 1000 : 60 * 1000) : fetch(url).then((response) => response.json());
}

function sgcGamelog(athleteId) {
  const url = `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${encodeURIComponent(athleteId)}/gamelog`;
  return typeof shFetch === "function" ? shFetch(url, 30 * 60 * 1000) : fetch(url).then((response) => response.json());
}

/**
 * Standout performances for the selected league and day. NBA: box scores of every started game (up to 12 requests,
 * cached; finals for hours, live games for a minute) give player of the night, top scorer, defensive standout and
 * milestones, plus a hot-streak line from the game log of the top two. Other leagues: the day's best scoreboard leaders.
 * onOpen(eventId) opens a game.
 */
function createStandoutsPanel({ sport, events, onOpen }) {
  const panel = element("section", "sh-panel sgc-standouts");
  panel.setAttribute("aria-label", "Standout performances");
  const head = element("div", "sh-panel-head sgc-head");
  head.append(element("h3", "", "Standout performances"));
  const note = element("small", "sh-muted", "");
  head.append(note);
  const grid = element("div", "sgc-cards");
  panel.append(head, grid);
  const started = (events || []).filter((event) => ["in", "post"].includes(event.competitions?.[0]?.status?.type?.state));
  const empty = (text) => {
    const box = element("div", "sh-empty");
    box.append(element("p", "", text));
    grid.replaceChildren(box);
  };
  if (!started.length) {
    empty("Standout performances appear here once the day's games are under way.");
    return panel;
  }
  const card = ({ kind, title, name, headshot, team, big, unit, detail, extra, eventId, athleteId }) => {
    const item = element("article", `sgc-card is-${kind}`);
    item.style.setProperty("--team", sgcColor(team, "#3a4558"));
    const top = element("div", "sgc-card-top");
    top.append(element("span", "sgc-card-kicker", title));
    if (team?.logo) {
      const logo = document.createElement("img");
      logo.className = "sgc-card-logo";
      logo.src = team.logo;
      logo.alt = team.abbreviation || "";
      logo.loading = "lazy";
      logo.addEventListener("error", () => logo.remove(), { once: true });
      top.append(logo);
    }
    const body = element("div", "sgc-card-body");
    const info = element("div", "sgc-card-info");
    const nameNode = athleteId && typeof openPlayerProfile === "function" && sport === "nba" ? element("button", "sgc-card-name", name) : element("strong", "sgc-card-name", name);
    if (nameNode.tagName === "BUTTON") {
      nameNode.type = "button";
      nameNode.addEventListener("click", (clickEvent) => { clickEvent.stopPropagation(); openPlayerProfile(athleteId, "nba"); });
    }
    const number = element("div", "sgc-card-number");
    number.append(element("b", "", big), element("span", "", unit));
    const teamNode = element("small", "");
    teamNode.append(team?.id && typeof leagueTeamLink === "function" ? leagueTeamLink(sport, team, team.abbreviation || team.displayName || "") : team?.abbreviation || "");
    info.append(nameNode, teamNode, number);
    body.append(info, sgcPortrait(name, headshot, sgcColor(team, "#3a4558")));
    item.append(top, body, element("p", "sgc-card-detail", detail));
    if (extra) item.append(extra);
    if (eventId && onOpen) {
      const open = element("button", "sgc-card-open", "Game center →");
      open.type = "button";
      open.addEventListener("click", () => onOpen(eventId));
      item.append(open);
    }
    return item;
  };

  if (sport !== "nba") {
    const leaders = sgcLeaderCards(started);
    if (!leaders.length) return empty("ESPN hasn't posted game leaders for these games yet."), panel;
    note.textContent = "Best single-game marks from ESPN's game leaders";
    grid.replaceChildren(...leaders.map((leader) => card({ kind: "leader", title: leader.category, name: leader.athlete.displayName,
      headshot: leader.athlete.headshot, team: leader.team, big: Number.isInteger(leader.value) ? String(leader.value) : leader.value.toFixed(1), unit: "",
      detail: leader.display, eventId: leader.eventId })));
    return panel;
  }

  grid.replaceChildren(...[1, 2, 3].map(() => element("span", "sh-skeleton sgc-skeleton")));
  const games = started.slice(0, 12);
  Promise.allSettled(games.map((event) => sgcSummary("basketball/nba", event).then((summary) => sgcNbaPlayers(summary, event.id))))
    .then(async (results) => {
      const players = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
      if (!players.length) return empty("Box scores aren't available for these games yet.");
      const cards = sgcStandouts(players);
      const live = started.some((event) => event.competitions?.[0]?.status?.type?.state === "in");
      note.textContent = `From ${results.filter((result) => result.status === "fulfilled").length} box score${games.length === 1 ? "" : "s"}${live ? " · live games update every minute" : ""}`;
      const unit = { potn: "GmSc", scorer: "PTS", defense: "STL+BLK", milestone: "GmSc" };
      const extras = new Map();
      // Hot streak: last five games vs the season, from ESPN's game log (two players at most).
      await Promise.allSettled(cards.filter((item) => item.kind !== "defense").slice(0, 2).map(async (item) => {
        if (typeof propParseGamelog !== "function") return;
        const streak = sgcHotStreak(propParseGamelog(await sgcGamelog(item.player.id)));
        if (!streak || streak.diff < 3) return;
        const line = element("div", "sgc-streak");
        line.append(element("span", "sgc-streak-badge", "Hot streak"),
          element("span", "", `${streak.last5} PPG last 5 · ${streak.season} season`));
        if (typeof betSparkline === "function") line.append(betSparkline(streak.values, { label: `${item.player.name} points, last five games`, tone: "up", zero: false, width: 90, height: 24 }));
        extras.set(item.player.id, line);
      }));
      grid.replaceChildren(...cards.map((item) => {
        let extra = extras.get(item.player.id) || null;
        if (item.milestone && item.kind !== "milestone") {
          const badge = element("span", "sgc-milestone", item.milestone);
          if (extra) extra.prepend(badge);
          else extra = badge;
        }
        return card({ kind: item.kind, title: item.title, name: item.player.name, headshot: item.player.headshot, team: item.player.team,
          big: String(item.value), unit: unit[item.kind] || "", detail: item.detail, extra, eventId: item.player.eventId, athleteId: item.player.id });
      }));
      if (!cards.length) empty("No standout lines yet.");
    })
    .catch(() => empty("Couldn't load box scores right now."));
  return panel;
}

// ---------- NBA: shot chart ----------

/** Half court, 10 px per foot, rim near the bottom. ESPN's NBA shot grid: x 0–50 ft, y = feet from the rim. */
function sgcCourt() {
  const g = sgcSvg("g", { class: "sgc-court" });
  const Y = (feet) => (41.75 - feet) * 10;
  g.append(
    sgcSvg("rect", { x: 0, y: 0, width: 500, height: 470, class: "sgc-floor" }),
    sgcSvg("rect", { x: 170, y: Y(13.75), width: 160, height: 190, class: "sgc-paint" }),
    sgcSvg("circle", { cx: 250, cy: Y(13.75), r: 60, class: "sgc-line" }),
    sgcSvg("path", { d: `M 30 470 L 30 ${Y(8.95)} A 237.5 237.5 0 0 1 470 ${Y(8.95)} L 470 470`, class: "sgc-line" }),
    sgcSvg("path", { d: `M 210 ${Y(0)} A 40 40 0 0 1 290 ${Y(0)}`, class: "sgc-line" }),
    sgcSvg("line", { x1: 220, x2: 280, y1: Y(-1.25), y2: Y(-1.25), class: "sgc-line is-thick" }),
    sgcSvg("circle", { cx: 250, cy: Y(0), r: 7.5, class: "sgc-rim" }),
    sgcSvg("path", { d: "M 190 0 A 60 60 0 0 0 310 0", class: "sgc-line" }),
    sgcSvg("rect", { x: 0, y: 0, width: 500, height: 470, class: "sgc-line sgc-outline" }));
  return g;
}

function sgcShotZone(shot) {
  if (shot.three) return "three";
  return Math.abs(shot.x - 25) <= 8 && shot.y <= 13.75 ? "paint" : "mid";
}

const sgcShotFilters = new Map();
function sgcShotChart(summary, event, sport = "nba") {
  const shots = sgcShots(summary, sport);
  if (shots.length < 5) return null;
  const competitors = event.competitions?.[0]?.competitors || summary.header?.competitions?.[0]?.competitors || [];
  const away = competitors.find((team) => team.homeAway === "away")?.team || {};
  const home = competitors.find((team) => team.homeAway === "home")?.team || {};
  const colors = sgcPairColors(away, home);
  const colorOf = (teamId) => (String(teamId) === String(home.id) ? colors.home : colors.away);
  const names = new Map();
  for (const team of summary.boxscore?.players || []) for (const row of team.statistics?.[0]?.athletes || []) names.set(String(row.athlete?.id), { name: row.athlete?.displayName || "", team: String(team.team?.id || "") });
  const rink = sport === "nhl";
  const section = sgcSection(rink ? "Shot map" : "Shot chart", rink
    ? `Every shot attempt from ESPN's play-by-play: ${home.abbreviation || "home"} shoots at the right-hand goal, ${away.abbreviation || "away"} at the left, all game. Goals are large dots.`
    : "Every field-goal attempt with a court location in ESPN's play-by-play (free throws aren't placed on the court). Filled = made, ring = missed.");
  const controls = element("div", "sgc-controls");
  const teamFilter = element("div", "sgc-seg");
  teamFilter.setAttribute("role", "group");
  teamFilter.setAttribute("aria-label", "Team");
  const saved = sgcShotFilters.get(`${sport}:${event.id}`) || {};
  let team = saved.team || "all";
  let player = saved.player || "all";
  const remember = () => sgcShotFilters.set(`${sport}:${event.id}`, { team, player });
  for (const [value, label] of [["all", "Both"], [String(away.id), away.abbreviation || "Away"], [String(home.id), home.abbreviation || "Home"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.value = value;
    button.setAttribute("aria-pressed", String(value === team));
    button.addEventListener("click", () => {
      team = value;
      player = "all";
      teamFilter.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.value === team)));
      remember();
      fillPlayers();
      draw();
    });
    teamFilter.append(button);
  }
  const playerSelect = document.createElement("select");
  playerSelect.setAttribute("aria-label", "Player");
  playerSelect.addEventListener("change", () => { player = playerSelect.value; remember(); draw(); });
  const fillPlayers = () => {
    const counts = new Map();
    for (const shot of shots) if (team === "all" || shot.team === team) counts.set(shot.player, (counts.get(shot.player) || 0) + 1);
    const options = [["all", "All players"], ...[...counts].filter(([id]) => names.has(id) || id).sort((a, b) => b[1] - a[1])
      .map(([id, count]) => [id, `${names.get(id)?.name || "Player"} (${count})`])];
    playerSelect.replaceChildren(...options.map(([value, label]) => { const option = element("option", "", label); option.value = value; return option; }));
    playerSelect.value = player;
    if (playerSelect.value !== player) player = playerSelect.value = "all";
  };
  controls.append(teamFilter, playerSelect);
  const layout = element("div", "sgc-shot-layout");
  const chart = element("div", rink ? "sgc-rink-wrap" : "sgc-court-wrap");
  const splits = element("div", "sgc-splits");
  layout.append(chart, splits);
  const replaySlot = element("div", "sc-shot-player");
  section.append(controls, replaySlot, layout);

  function draw() {
    const list = shots.filter((shot) => (team === "all" || shot.team === team) && (player === "all" || shot.player === player));
    const svg = rink
      ? sgcSvg("svg", { viewBox: "-102 -45 204 90", role: "img", class: "sgc-rink", "aria-label": `Shot map: ${list.length} shots, ${list.filter((shot) => shot.made).length} goals` })
      : sgcSvg("svg", { viewBox: "0 0 500 470", role: "img", class: "sgc-court-svg", "aria-label": `Shot chart: ${list.filter((shot) => shot.made).length} of ${list.length} made` });
    svg.append(rink ? sgcRink() : sgcCourt());
    for (const shot of list) {
      const color = colorOf(shot.team);
      let cx;
      let cy;
      if (rink) {
        // Teams switch ends each period: turn every shot to the right-hand end (a half turn), then put the away
        // team's at the left end, so home attacks right and away attacks left all game.
        const turn = shot.x < 0 ? -1 : 1;
        const side = String(shot.team) === String(home.id) ? 1 : -1;
        cx = shot.x * turn * side;
        cy = shot.y * turn * side;
      } else {
        cx = shot.x * 10;
        cy = (41.75 - shot.y) * 10;
      }
      const r = rink ? (shot.made ? 3.2 : 1.7) : (shot.made ? 7 : 6);
      const dot = sgcSvg("circle", { cx, cy, r, class: `sgc-shot ${shot.made ? "is-made" : "is-miss"}`, style: `--c:${color}` });
      dot.append(sgcSvg("title", {}, `${shot.text}${shot.clock ? ` · ${shot.period ? `P${shot.period} ` : ""}${shot.clock}` : ""}`));
      svg.append(dot);
    }
    chart.replaceChildren(svg);
    replaySlot.replaceChildren();
    if (list.length) {
      const dots = Array.from(svg.querySelectorAll(".sgc-shot"));
      const player = channelMotion.player("Replay shots", list.length, Math.max(105, Math.min(650, 15500 / list.length)), n => {
        dots.forEach((dot,i) => {
          dot.style.visibility = i<n ? "" : "hidden";
          dot.classList.toggle("shot-now", i === n-1 && n < list.length);
        });
        const shot = list[n-1];
        return n + " / " + list.length + (shot ? " · " + (rink ? "P"+shot.period : sgcQuarter(shot.period)) + " " + shot.clock + " · " + shot.text : "");
      });
      replaySlot.append(player);
    }
    splits.replaceChildren();
    if (rink) {
      const goals = list.filter((shot) => shot.made).length;
      const onGoal = list.filter((shot) => /on-goal|goal/i.test(shot.kind) || shot.made).length;
      for (const [label, value] of [["Attempts", list.length], ["On goal", onGoal], ["Goals", goals], ["Shooting %", onGoal ? `${Math.round(goals / onGoal * 1000) / 10}%` : "–"]]) {
        const row = element("div", "sgc-split");
        row.append(element("span", "", label), element("b", "", String(value)));
        splits.append(row);
      }
      return;
    }
    for (const [zone, label] of [["paint", "Paint"], ["mid", "Mid-range"], ["three", "Three"]]) {
      const zoneShots = list.filter((shot) => sgcShotZone(shot) === zone);
      const made = zoneShots.filter((shot) => shot.made).length;
      const row = element("div", "sgc-split");
      const pct = zoneShots.length ? made / zoneShots.length : 0;
      const bar = element("i", "sgc-split-bar");
      bar.style.setProperty("--pct", `${Math.round(pct * 100)}%`);
      row.append(element("span", "", label), element("b", "", zoneShots.length ? `${made}/${zoneShots.length}` : "–"), element("small", "", zoneShots.length ? `${Math.round(pct * 100)}%` : ""), bar);
      splits.append(row);
    }
    const made = list.filter((shot) => shot.made).length;
    const total = element("div", "sgc-split is-total");
    total.append(element("span", "", "Field goals"), element("b", "", `${made}/${list.length}`), element("small", "", list.length ? `${Math.round(made / list.length * 100)}%` : ""));
    splits.append(total);
  }
  fillPlayers();
  draw();
  return section;
}

/** NHL rink: x -100…100 ft (goal lines at ±89), y -42.5…42.5. */
function sgcRink() {
  const g = sgcSvg("g", { class: "sgc-court" });
  g.append(sgcSvg("rect", { x: -100, y: -42.5, width: 200, height: 85, rx: 28, class: "sgc-floor sgc-ice" }),
    sgcSvg("line", { x1: 0, x2: 0, y1: -42.5, y2: 42.5, class: "sgc-redline" }),
    sgcSvg("line", { x1: -25, x2: -25, y1: -42.5, y2: 42.5, class: "sgc-blueline" }),
    sgcSvg("line", { x1: 25, x2: 25, y1: -42.5, y2: 42.5, class: "sgc-blueline" }),
    sgcSvg("line", { x1: -89, x2: -89, y1: -39, y2: 39, class: "sgc-goalline" }),
    sgcSvg("line", { x1: 89, x2: 89, y1: -39, y2: 39, class: "sgc-goalline" }),
    sgcSvg("circle", { cx: 0, cy: 0, r: 15, class: "sgc-line is-blue" }));
  for (const x of [-69, 69]) for (const y of [-22, 22]) g.append(sgcSvg("circle", { cx: x, cy: y, r: 15, class: "sgc-line is-red" }));
  for (const x of [-89, 89]) g.append(sgcSvg("path", { d: x > 0 ? "M 89 -4 A 6 6 0 0 0 89 4" : "M -89 -4 A 6 6 0 0 1 -89 4", class: "sgc-crease" }));
  g.append(sgcSvg("rect", { x: -100, y: -42.5, width: 200, height: 85, rx: 28, class: "sgc-line sgc-outline" }));
  return g;
}

// ---------- win probability and game flow ----------

const sgcQuarter = (period) => (period > 4 ? `OT${period > 5 ? period - 4 : ""}` : `Q${period}`);
const sgcHockeyPeriod = (period) => (period > 3 ? (period === 5 ? "SO" : "OT") : `P${period}`);
const sgcInning = (period) => `Inn ${period}`;

function sgcWinChart(summary, event, periodLabel = sgcQuarter) {
  const series = sgcWinSeries(summary);
  if (series.length < 5) return null;
  const competitors = summary.header?.competitions?.[0]?.competitors || event.competitions?.[0]?.competitors || [];
  const away = competitors.find((team) => team.homeAway === "away")?.team || {};
  const home = competitors.find((team) => team.homeAway === "home")?.team || {};
  const colors = sgcPairColors(away, home);
  const section = sgcSection("Win probability", "ESPN's in-game win probability after every play.");
  const last = series.at(-1).home;
  const legend = element("div", "sgc-legend");
  const chip = (team, color, value) => {
    const item = element("span", "sgc-legend-item");
    item.style.setProperty("--c", color);
    item.append(element("i"), `${team.abbreviation || ""} ${value}%`);
    return item;
  };
  legend.append(chip(away, colors.away, Math.round((100 - last) * 10) / 10), chip(home, colors.home, last));
  const wrap = element("div", "sgc-chart");
  sgcResponsive(wrap, (width) => {
    const height = 170;
    const pad = { top: 10, right: 8, bottom: 20, left: 34 };
    const x = (index) => pad.left + index * (width - pad.left - pad.right) / (series.length - 1);
    const y = (value) => pad.top + (100 - value) * (height - pad.top - pad.bottom) / 100;
    const svg = sgcSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", class: "sgc-win-svg",
      "aria-label": `Win probability: ${home.abbreviation || "home"} ${last}% at the end` });
    const id = `sgc-clip-${Math.random().toString(36).slice(2, 8)}`;
    const defs = sgcSvg("defs");
    const above = sgcSvg("clipPath", { id: `${id}-a` });
    above.append(sgcSvg("rect", { x: 0, y: 0, width, height: y(50) }));
    const below = sgcSvg("clipPath", { id: `${id}-b` });
    below.append(sgcSvg("rect", { x: 0, y: y(50), width, height: height - y(50) }));
    defs.append(above, below);
    svg.append(defs);
    for (const value of [0, 25, 50, 75, 100]) {
      svg.append(sgcSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value), class: value === 50 ? "sgc-mid" : "sgc-grid" }),
        sgcSvg("text", { x: pad.left - 6, y: y(value) + 3, "text-anchor": "end", class: "sgc-axis" }, value === 50 ? "50%" : value === 100 ? home.abbreviation || "" : value === 0 ? away.abbreviation || "" : ""));
    }
    // Period boundaries.
    series.forEach((point, index) => {
      if (index && point.period !== series[index - 1].period) {
        svg.append(sgcSvg("line", { x1: x(index), x2: x(index), y1: pad.top, y2: height - pad.bottom, class: "sgc-grid" }),
          sgcSvg("text", { x: x(index) + 3, y: height - 6, class: "sgc-axis" }, periodLabel(point.period)));
      }
    });
    const line = series.map((point, index) => `${index ? "L" : "M"} ${x(index).toFixed(1)} ${y(point.home).toFixed(1)}`).join(" ");
    const area = `${line} L ${x(series.length - 1)} ${y(50)} L ${x(0)} ${y(50)} Z`;
    svg.append(sgcSvg("path", { d: area, fill: colors.home, "fill-opacity": ".35", "clip-path": `url(#${id}-a)` }),
      sgcSvg("path", { d: area, fill: colors.away, "fill-opacity": ".35", "clip-path": `url(#${id}-b)` }),
      sgcSvg("path", { d: line, class: "sgc-win-line" }));
    const biggest = series.reduce((best,p,i)=>i && Math.abs(p.home-series[i-1].home)>best.value ? {i,value:Math.abs(p.home-series[i-1].home)}:best,{value:0});
    if (biggest.value>=5) {
      const point=series[biggest.i];
      const marker=sgcSvg("circle",{cx:x(biggest.i),cy:y(point.home),r:4,fill:"var(--signal)",stroke:"var(--surface)"});
      const message=periodLabel(point.period)+" · Biggest swing "+biggest.value.toFixed(1)+" percentage points toward "+((point.home>series[biggest.i-1].home?home:away).abbreviation||"the leader");
      marker.append(sgcSvg("title",{},message));svg.append(marker);
      if(!section.querySelector(".sc-swing"))section.append(element("small","sc-swing",message));
    }
    channelMotion.trace(svg.querySelector(".sgc-win-line"),"win:"+event.id);
    return svg;
  }, 640);
  section.append(legend, wrap);
  return section;
}

/** Lead changes, ties, biggest leads and runs, plus points per period as paired bars. */
function sgcFlowSummary(plays, event, summary, { minRun = 8, unit = "pts", periodLabel = sgcQuarter, periodName = "quarter" } = {}) {
  const stats = sgcGameFlowStats(plays, minRun);
  if (!stats.timeline.length) return null;
  const competitors = summary.header?.competitions?.[0]?.competitors || event.competitions?.[0]?.competitors || [];
  const awayC = competitors.find((team) => team.homeAway === "away") || {};
  const homeC = competitors.find((team) => team.homeAway === "home") || {};
  const away = awayC.team || {};
  const home = homeC.team || {};
  const colors = sgcPairColors(away, home);
  const section = sgcSection("Game flow");
  const tiles = element("div", "sgc-tiles");
  const tile = (label, value, sub = "", color = "") => {
    const item = element("div", "sgc-tile");
    if (color) item.style.setProperty("--c", color);
    item.append(element("span", "", label), element("b", "", value), element("small", "", sub));
    tiles.append(item);
  };
  tile("Lead changes", String(stats.leadChanges), `${stats.ties} tie${stats.ties === 1 ? "" : "s"}`);
  tile(`${away.abbreviation || "Away"} biggest lead`, stats.awayLead ? String(stats.awayLead) : "–", "", colors.away);
  tile(`${home.abbreviation || "Home"} biggest lead`, stats.homeLead ? String(stats.homeLead) : "–", "", colors.home);
  const runLabel = (run) => run ? `${run.points}–0` : "–";
  const runWhen = (run) => run ? `${periodLabel(run.start.period)} ${run.start.clock}` : "";
  tile(`${away.abbreviation || "Away"} best run`, runLabel(stats.bestAway), runWhen(stats.bestAway), colors.away);
  tile(`${home.abbreviation || "Home"} best run`, runLabel(stats.bestHome), runWhen(stats.bestHome), colors.home);
  section.append(tiles);
  if (stats.runs.length) {
    const list = element("ol", "sgc-runs");
    list.setAttribute("aria-label", `Scoring runs of ${minRun} or more unanswered ${unit}`);
    const replay = element("div","sc-run-slot");
    for (const run of stats.runs) {
      const team = run.side === "home" ? home : away;
      const item = element("li");
      item.style.setProperty("--c", run.side === "home" ? colors.home : colors.away);
      item.append(element("b", "", `${team.abbreviation || ""} ${run.points}–0`),
        element("span", "", `${periodLabel(run.start.period)} ${run.start.clock}${run.end !== run.start ? ` → ${run.end.period !== run.start.period ? `${periodLabel(run.end.period)} ` : ""}${run.end.clock}` : ""}`));
      if (unit==="pts" && minRun===8 && summary.boxscore?.players && plays===summary.plays) {
        const button=element("button","sc-action","Replay");
        button.type="button";
        button.setAttribute("aria-label","Replay "+team.abbreviation+" run at "+run.start.clock);
        button.onclick=()=>{
          const points=stats.timeline.filter(p=>p.index>=run.start.index && p.index<=run.end.index);
          replay.replaceChildren(scoringReplay(plays,points,away,home,colors));
          const play=replay.querySelector("button");
          play.focus({preventScroll:true});play.click();
          replay.scrollIntoView({block:"nearest",behavior:channelMotion.reduce.matches?"instant":"smooth"});
        };
        item.append(button);
      }
      list.append(item);
    }
    section.append(element("p", "sgc-note", `Runs of ${minRun}+ unanswered ${unit}`), list, replay);
  }
  // Points per period.
  const periods = Math.max((awayC.linescores || []).length, (homeC.linescores || []).length);
  if (periods) {
    const value = (team, index) => Number(team.linescores?.[index]?.displayValue ?? team.linescores?.[index]?.value) || 0;
    const max = Math.max(1, ...Array.from({ length: periods }, (_, index) => Math.max(value(awayC, index), value(homeC, index))));
    const bars = element("div", "sgc-periods");
    bars.setAttribute("role", "img");
    bars.setAttribute("aria-label", `Points by period: ${Array.from({ length: periods }, (_, index) => `${periodLabel(index + 1)} ${value(awayC, index)}–${value(homeC, index)}`).join(", ")}`);
    for (let index = 0; index < periods; index++) {
      const column = element("div", "sgc-period");
      const pair = element("div", "sgc-period-bars");
      for (const [team, color] of [[awayC, colors.away], [homeC, colors.home]]) {
        const bar = element("i");
        bar.style.setProperty("--h", `${value(team, index) / max * 100}%`);
        bar.style.setProperty("--c", color);
        bar.title = `${team.team?.abbreviation || ""} ${value(team, index)}`;
        bar.append(element("span", "", String(value(team, index))));
        pair.append(bar);
      }
      column.append(pair, element("small", "", periodLabel(index + 1)));
      bars.append(column);
    }
    section.append(element("p", "sgc-note", `${unit === "goals" ? "Goals" : "Points"} by ${periodName}`), bars);
  }
  return section;
}

/** Season series / previous meetings from the summary. */
function sgcSeasonSeries(summary) {
  const series = (summary.seasonseries || []).find((item) => (item.events || []).length);
  if (!series) return null;
  const section = sgcSection(series.title || "Season series", series.summary || "");
  const list = element("ul", "sgc-meetings");
  for (const game of series.events.slice(0, 6)) {
    const teams = game.competitors || [];
    const item = element("li", game.status === "post" || game.statusType?.completed ? "" : "is-upcoming");
    const date = Date.parse(game.date || "");
    item.append(element("small", "", Number.isFinite(date) ? new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""));
    const line = element("span", "sgc-meeting");
    teams.slice().sort((a) => (a.homeAway === "away" ? -1 : 1)).forEach((team, index) => {
      if (index) line.append(element("i", "", "@"));
      line.append(element(team.winner ? "b" : "span", "", `${team.team?.abbreviation || ""}${team.score != null && game.statusType?.completed !== false ? ` ${team.score}` : ""}`));
    });
    item.append(line);
    list.append(item);
  }
  section.append(list);
  return section;
}

// ---------- NFL: drive chart ----------

function sgcDriveChart(summary, event) {
  const drives = sgcDrives(summary);
  if (!drives.length) return null;
  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const away = competitors.find((team) => team.homeAway === "away")?.team || {};
  const home = competitors.find((team) => team.homeAway === "home")?.team || {};
  const colors = sgcPairColors(away, home);
  const section = sgcSection("Drive chart", `Every drive on one field: ${home.abbreviation || "home"} defends the left end zone. Solid bars scored.`);
  const situation = event?.competitions?.[0]?.situation;
  if (situation && Number.isFinite(Number(situation.yardLine)) && event.competitions[0].status?.type?.state === "in") {
    const ball = element("p", "sgc-ball", `${situation.downDistanceText || situation.shortDownDistanceText || ""}${situation.isRedZone ? " · Red zone" : ""}`);
    section.append(ball);
  }
  const field = element("div", "sgc-field");
  const header = element("div", "sgc-field-row is-head");
  const ruler = element("div", "sgc-field-ruler");
  for (const mark of [10, 20, 30, 40, 50, 60, 70, 80, 90]) {
    const tick = element("span", "", String(mark <= 50 ? mark : 100 - mark));
    tick.style.left = `${mark}%`;
    ruler.append(tick);
  }
  header.append(element("span", "sgc-field-team", ""), ruler, element("span", "sgc-field-result", ""));
  field.append(header);
  let period = 0;
  for (const drive of drives) {
    if (drive.period && drive.period !== period) {
      period = drive.period;
      field.append(element("div", "sgc-field-period", period > 4 ? "Overtime" : `Quarter ${period}`));
    }
    const row = element("div", `sgc-field-row${drive.isScore ? " is-score" : ""}${drive.current ? " is-current" : ""}`);
    const color = drive.home ? colors.home : colors.away;
    row.style.setProperty("--c", color);
    const lane = element("div", "sgc-field-lane");
    const end = drive.end ?? drive.start;
    const left = Math.min(drive.start, end);
    const width = Math.max(1.2, Math.abs(end - drive.start));
    const bar = element("i", `sgc-drive ${end >= drive.start ? "is-right" : "is-left"}`);
    bar.style.left = `${left}%`;
    bar.style.width = `${width}%`;
    lane.append(bar);
    row.title = `${drive.team.abbreviation}: ${drive.description}${drive.result ? ` · ${drive.result}` : ""}`;
    row.append(element("span", "sgc-field-team", drive.team.abbreviation), lane,
      element("span", "sgc-field-result", `${drive.result}${drive.yards != null ? ` · ${drive.yards} yd` : ""}`));
    field.append(row);
  }
  section.append(field);
  return section;
}

function sgcNflSplitsSection(summary) {
  const teams = sgcNflSplits(summary);
  if (teams.length !== 2) return null;
  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const homeId = String(competitors.find((team) => team.homeAway === "home")?.team?.id || "");
  const [away, home] = String(teams[0].team.id) === homeId ? [teams[1], teams[0]] : teams;
  const colors = sgcPairColors(away.team, home.team);
  const section = sgcSection("How the yards came");
  const grid = element("div", "sgc-split-grid");
  for (const [side, color] of [[away, colors.away], [home, colors.home]]) {
    const card = element("div", "sgc-yards");
    card.style.setProperty("--c", color);
    const total = (side.passing || 0) + (side.rushing || 0);
    const bar = element("div", "sgc-yards-bar");
    const pass = element("i", "is-pass");
    pass.style.width = `${total ? side.passing / total * 100 : 0}%`;
    const rush = element("i", "is-rush");
    rush.style.width = `${total ? side.rushing / total * 100 : 0}%`;
    bar.append(pass, rush);
    card.append(element("strong", "", `${side.team.abbreviation || ""} · ${side.total ?? total} yards`), bar,
      element("small", "", `Pass ${side.passing ?? "–"} · Rush ${side.rushing ?? "–"}`));
    const facts = element("dl", "sgc-facts");
    for (const [label, value] of [["Red zone", side.redZone], ["3rd down", side.thirdDown], ["Possession", side.possession], ["Turnovers", side.turnovers]]) {
      if (value == null) continue;
      facts.append(element("dt", "", label), element("dd", "", String(value)));
    }
    card.append(facts);
    grid.append(card);
  }
  section.append(grid);
  return section;
}

// ---------- MLB ----------

function sgcInnings(summary, event) {
  const competitors = summary.header?.competitions?.[0]?.competitors || event.competitions?.[0]?.competitors || [];
  const teams = competitors.slice().sort((a) => (a.homeAway === "away" ? -1 : 1));
  const innings = Math.max(0, ...teams.map((team) => (team.linescores || []).length));
  if (!innings) return null;
  const section = sgcSection("Inning by inning", "Darker cells = more runs. H and E are hits and errors.");
  const table = element("table", "sgc-innings");
  const head = element("tr");
  head.append(element("th", "", ""));
  for (let index = 0; index < Math.max(9, innings); index++) head.append(element("th", "", String(index + 1)));
  head.append(element("th", "is-total", "R"), element("th", "is-total", "H"), element("th", "is-total", "E"));
  table.append(head);
  for (const team of teams) {
    const row = element("tr");
    row.style.setProperty("--c", sgcColor(team.team));
    row.append(element("th", "", team.team?.abbreviation || ""));
    let hits = 0;
    let errors = 0;
    for (let index = 0; index < Math.max(9, innings); index++) {
      const line = team.linescores?.[index];
      const runs = line ? Number(line.displayValue ?? line.value) : null;
      hits += Number(line?.hits) || 0;
      errors += Number(line?.errors) || 0;
      const cell = element("td", runs ? "has-runs" : "", line ? String(runs ?? "") : "");
      if (runs) cell.style.setProperty("--a", `${Math.min(90, 25 + runs * 20)}%`);
      row.append(cell);
    }
    const hasHits = (team.linescores || []).some((line) => line.hits != null);
    row.append(element("td", "is-total", String(team.score ?? "")), element("td", "is-total", hasHits ? String(hits) : "–"), element("td", "is-total", hasHits ? String(errors) : "–"));
    table.append(row);
  }
  const scroll = element("div", "sgc-scroll");
  scroll.append(table);
  section.append(scroll);
  return section;
}

/** Base runners, count and outs from a live scoreboard situation. */
function sgcDiamond(event) {
  const situation = event?.competitions?.[0]?.situation;
  if (!situation || event.competitions[0].status?.type?.state !== "in") return null;
  const section = sgcSection("On the field");
  const wrap = element("div", "sgc-diamond-wrap");
  const svg = sgcSvg("svg", { viewBox: "0 0 120 100", class: "sgc-diamond", role: "img",
    "aria-label": `Runners: ${[situation.onFirst && "first", situation.onSecond && "second", situation.onThird && "third"].filter(Boolean).join(", ") || "bases empty"}` });
  const base = (x, y, on) => sgcSvg("rect", { x: x - 9, y: y - 9, width: 18, height: 18, transform: `rotate(45 ${x} ${y})`, class: on ? "is-on" : "" });
  svg.append(base(60, 18, situation.onSecond), base(98, 52, situation.onFirst), base(22, 52, situation.onThird), sgcSvg("path", { d: "M 52 86 L 68 86 L 68 92 L 60 98 L 52 92 Z", class: "sgc-plate" }));
  const count = element("dl", "sgc-facts");
  count.append(element("dt", "", "Count"), element("dd", "", `${situation.balls ?? 0}-${situation.strikes ?? 0}`), element("dt", "", "Outs"), element("dd", "", String(situation.outs ?? 0)));
  if (situation.batter?.athlete?.displayName) count.append(element("dt", "", "At bat"), element("dd", "", situation.batter.athlete.displayName));
  if (situation.pitcher?.athlete?.displayName) count.append(element("dt", "", "Pitching"), element("dd", "", situation.pitcher.athlete.displayName));
  wrap.append(svg, count);
  section.append(wrap);
  return section;
}

function sgcPitchers(summary) {
  const teams = (summary.boxscore?.players || []).map((team) => {
    const group = (team.statistics || []).find((item) => (item.labels || []).includes("IP"));
    return { team: team.team || {}, labels: group?.labels || [], pitchers: group?.athletes || [] };
  }).filter((team) => team.pitchers.length);
  return teams;
}

function sgcPitchingSection(summary) {
  const teams = sgcPitchers(summary);
  if (teams.length !== 2) return null;
  const section = sgcSection("Starting pitchers");
  const grid = element("div", "sgc-split-grid");
  for (const team of teams) {
    const starter = team.pitchers[0];
    const card = element("div", "sgc-pitcher");
    card.style.setProperty("--c", sgcColor(team.team));
    const name = starter.athlete?.displayName || "";
    card.append(sgcPortrait(name, starter.athlete?.headshot, sgcColor(team.team)));
    const info = element("div");
    info.append(element("strong", "", name), element("small", "", team.team.abbreviation || ""));
    const facts = element("dl", "sgc-facts is-row");
    for (const label of ["IP", "H", "ER", "BB", "K", "PC"]) {
      const index = team.labels.indexOf(label);
      if (index >= 0) facts.append(element("dt", "", label), element("dd", "", String(starter.stats?.[index] ?? "–")));
    }
    info.append(facts);
    card.append(info);
    grid.append(card);
  }
  section.append(grid);
  return section;
}

function sgcPitchChart(summary) {
  const pitches = sgcPitches(summary);
  if (pitches.length < 10) return null;
  const pitchers = new Map();
  for (const team of sgcPitchers(summary)) for (const row of team.pitchers) pitchers.set(String(row.athlete?.id), `${row.athlete?.displayName || "Pitcher"} (${team.team.abbreviation || ""})`);
  const section = sgcSection("Pitch locations", "Catcher's view on ESPN's pitch grid; the box is an approximate strike zone. Hover a pitch for type and speed.");
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Pitcher");
  const counts = new Map();
  for (const pitch of pitches) counts.set(pitch.pitcher, (counts.get(pitch.pitcher) || 0) + 1);
  select.append(...[["all", `All pitchers (${pitches.length})`], ...[...counts].sort((a, b) => b[1] - a[1]).map(([id, count]) => [id, `${pitchers.get(id) || "Pitcher"} · ${count}`])]
    .map(([value, label]) => { const option = element("option", "", label); option.value = value; return option; }));
  const legend = element("div", "sgc-legend");
  for (const [kind, label] of [["strike", "Called/swinging strike"], ["ball", "Ball"], ["foul", "Foul"], ["inplay", "In play"]]) {
    const item = element("span", `sgc-legend-item is-${kind}`);
    item.append(element("i"), label);
    legend.append(item);
  }
  const chart = element("div", "sgc-pitch-wrap");
  const mix = element("div", "sgc-mix");
  const layout = element("div", "sgc-shot-layout");
  layout.append(chart, mix);
  const controls = element("div", "sgc-controls");
  controls.append(select);
  section.append(controls, legend, layout);
  const draw = () => {
    const list = pitches.filter((pitch) => select.value === "all" || pitch.pitcher === select.value);
    const svg = sgcSvg("svg", { viewBox: "20 60 210 220", class: "sgc-pitch-svg", role: "img", "aria-label": `${list.length} pitches` });
    svg.append(sgcSvg("rect", { x: 20, y: 60, width: 210, height: 220, class: "sgc-floor" }));
    for (const pitch of list) {
      const dot = sgcSvg("circle", { cx: pitch.x, cy: pitch.y, r: 4.2, class: `sgc-pitch is-${pitch.result}` });
      dot.append(sgcSvg("title", {}, `${pitch.pitchName || pitch.pitch}${pitch.mph ? ` · ${pitch.mph} mph` : ""} · ${pitch.text}`));
      svg.append(dot);
    }
    svg.append(sgcSvg("rect", { x: 92, y: 158, width: 54, height: 38, class: "sgc-zone" }));
    chart.replaceChildren(svg);
    const types = new Map();
    for (const pitch of list) {
      const key = pitch.pitchName || pitch.pitch || "Other";
      const entry = types.get(key) || { count: 0, speed: [] };
      entry.count += 1;
      if (pitch.mph) entry.speed.push(pitch.mph);
      types.set(key, entry);
    }
    mix.replaceChildren(element("strong", "", "Pitch mix"));
    for (const [name, entry] of [...types].sort((a, b) => b[1].count - a[1].count)) {
      const row = element("div", "sgc-split");
      const bar = element("i", "sgc-split-bar");
      bar.style.setProperty("--pct", `${Math.round(entry.count / list.length * 100)}%`);
      row.append(element("span", "", name), element("b", "", String(entry.count)),
        element("small", "", entry.speed.length ? `${Math.round(entry.speed.reduce((a, b) => a + b, 0) / entry.speed.length)} mph` : ""), bar);
      mix.append(row);
    }
  };
  select.addEventListener("change", draw);
  draw();
  return section;
}

function sgcSprayChart(summary) {
  const balls = sgcSpray(summary);
  if (balls.length < 5) return null;
  const section = sgcSection("Spray chart", "Where each ball in play landed (ESPN's field grid; home plate at the bottom).");
  const legend = element("div", "sgc-legend");
  for (const [kind, label] of [["hit", "Hit"], ["hr", "Home run"], ["out", "Out"]]) {
    const item = element("span", `sgc-legend-item is-${kind}`);
    item.append(element("i"), `${label} (${balls.filter((ball) => ball.result === kind).length})`);
    legend.append(item);
  }
  const svg = sgcSvg("svg", { viewBox: "0 0 250 230", class: "sgc-spray-svg", role: "img", "aria-label": `${balls.length} balls in play` });
  // Home plate near (125, 205); foul lines at 45°; outfield arc.
  svg.append(sgcSvg("path", { d: "M 125 210 L 10 95 A 162 162 0 0 1 240 95 Z", class: "sgc-outfield" }),
    sgcSvg("path", { d: "M 125 210 L 82 167 L 125 124 L 168 167 Z", class: "sgc-infield" }),
    sgcSvg("line", { x1: 125, y1: 210, x2: 10, y2: 95, class: "sgc-line" }),
    sgcSvg("line", { x1: 125, y1: 210, x2: 240, y2: 95, class: "sgc-line" }));
  for (const ball of balls) {
    const dot = sgcSvg("circle", { cx: ball.x, cy: ball.y, r: ball.result === "hr" ? 4.5 : 3.4, class: `sgc-ball-dot is-${ball.result}` });
    dot.append(sgcSvg("title", {}, `${ball.half} ${ball.inning}: ${ball.text}`));
    svg.append(dot);
  }
  const wrap = element("div", "sgc-spray-wrap");
  wrap.append(svg);
  section.append(legend, wrap);
  return section;
}

// ---------- soccer ----------

/** Possession donut, shots and a match timeline track (goals, cards, subs by minute). */
function sgcSoccerExtras(summary, homeId) {
  const teams = summary?.boxscore?.teams || [];
  const home = teams.find((team) => String(team.team?.id) === String(homeId)) || teams[0];
  const away = teams.find((team) => team !== home);
  if (!home || !away) return null;
  const stat = (team, name) => sgcNum((team.statistics || []).find((item) => item.name === name)?.displayValue);
  const homePos = stat(home, "possessionPct");
  const awayPos = stat(away, "possessionPct");
  const colors = sgcPairColors(away.team, home.team);
  const section = element("section", "soccer-section sgc-soccer");
  section.style.setProperty("--home", colors.home);
  section.style.setProperty("--away", colors.away);
  if (homePos != null && awayPos != null && homePos + awayPos > 0) {
    const row = element("div", "sgc-possession");
    const donut = sgcSvg("svg", { viewBox: "0 0 120 120", class: "sgc-donut", role: "img",
      "aria-label": `Possession: ${home.team?.abbreviation} ${homePos}%, ${away.team?.abbreviation} ${awayPos}%` });
    const r = 48;
    const c = 2 * Math.PI * r;
    const share = homePos / (homePos + awayPos);
    donut.append(sgcSvg("circle", { cx: 60, cy: 60, r, class: "sgc-donut-away", "stroke-width": 14, fill: "none" }),
      sgcSvg("circle", { cx: 60, cy: 60, r, class: "sgc-donut-home", "stroke-width": 14, fill: "none", "stroke-dasharray": `${share * c} ${c}`, transform: "rotate(-90 60 60)" }),
      sgcSvg("text", { x: 60, y: 58, "text-anchor": "middle", class: "sgc-donut-value" }, `${Math.round(homePos)}%`),
      sgcSvg("text", { x: 60, y: 74, "text-anchor": "middle", class: "sgc-donut-label" }, "possession"));
    const facts = element("div", "sgc-soccer-facts");
    for (const [label, name] of [["Shots", "totalShots"], ["On target", "shotsOnTarget"], ["Corners", "wonCorners"], ["Pass accuracy", "passPct"]]) {
      const a = stat(home, name);
      const b = stat(away, name);
      if (a == null || b == null) continue;
      const fmt = (value) => name === "passPct" ? `${Math.round(value * 100)}%` : String(value);
      const line = element("div", "sgc-soccer-fact");
      line.append(element("b", "is-home", fmt(a)), element("span", "", label), element("b", "is-away", fmt(b)));
      facts.append(line);
    }
    const head = element("div", "sgc-soccer-teams");
    head.append(element("span", "is-home", home.team?.abbreviation || home.team?.shortDisplayName || "Home"), element("span", "is-away", away.team?.abbreviation || away.team?.shortDisplayName || "Away"));
    row.append(donut, element("div", "sgc-soccer-side"));
    row.lastChild.append(head, facts);
    section.append(row);
  }
  // Timeline track.
  const events = (summary.keyEvents || []).filter((item) => /goal|card|substitution/i.test(item.type?.type || "") && item.clock?.displayValue);
  if (events.length) {
    const minute = (item) => {
      const match = /^(\d+)'?(?:\+(\d+))?/.exec(item.clock.displayValue);
      return match ? Number(match[1]) + (match[2] ? Number(match[2]) / 10 : 0) : null;
    };
    const max = Math.max(90, ...events.map(minute).filter(Number.isFinite));
    const track = element("div", "sgc-track");
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", `Match timeline: ${events.filter((item) => /goal/i.test(item.type?.type || "")).length} goals, ${events.filter((item) => /card/i.test(item.type?.type || "")).length} cards`);
    track.append(element("span", "sgc-track-half"));
    track.lastChild.style.left = `${45 / max * 100}%`;
    for (const item of events) {
      const at = minute(item);
      if (!Number.isFinite(at)) continue;
      const type = item.type.type;
      const kind = /own/.test(type) ? "own" : /goal/.test(type) ? "goal" : /red/.test(type) ? "red" : /yellow/.test(type) ? "yellow" : "sub";
      const mark = element("i", `sgc-track-mark is-${kind} ${String(item.team?.id) === String(home.team?.id) ? "is-home" : "is-away"}`);
      mark.style.left = `${Math.min(100, at / max * 100)}%`;
      mark.title = `${item.clock.displayValue} ${item.text || item.type.text || ""}`;
      track.append(mark);
    }
    const labels = element("div", "sgc-track-labels");
    labels.append(element("span", "", "0'"), element("span", "", "HT"), element("span", "", `${max > 90 ? max : 90}'`));
    section.append(element("h5", "", "Match timeline"), track, labels);
  }
  return section.childElementCount ? section : null;
}

// ---------- hooks used by the game centers ----------

/** Extra tabs for the NBA and NFL game centers (renderGameTabs in index.html). */
function sgcGameCenterPanels(event, summary, sport) {
  const panel = (id, title, parts) => {
    // A live poll rebuilds the tabs every ten seconds. Keep a playing or scrubbed
    // replay on its original data while the score above it continues to refresh.
    if (sport === "nba" && (id === "shot-chart" || id === "charts")) {
      const existing = document.getElementById("nba-panel-" + id);
      const slider = existing?.querySelector(".sc-transport input[type=range]");
      if (sgcKeepReplay(existing?.dataset.game, event.id, slider)) {
        const focus = document.activeElement;
        if (existing.contains(focus)) {
          queueMicrotask(() => { if (focus.isConnected) focus.focus({ preventScroll: true }); });
        }
        return existing;
      }
    }
    const wrap = element("section", "game-tab-panel sgc-panel");
    wrap.dataset.game = String(event.id);
    wrap.setAttribute("role", "tabpanel");
    wrap.tabIndex = 0;
    const built = parts.map((build) => { try { return build(); } catch (error) { console.error(error); return null; } }).filter(Boolean);
    if (!built.length) wrap.append(element("p", "flow-note", `${title} will appear once the game is under way.`));
    else wrap.append(...built);
    return wrap;
  };
  if (sport === "nfl") {
    const plays = Array.isArray(summary.scoringPlays) ? summary.scoringPlays : [];
    return [{ id: "drives", label: "Drives", render: () => panel("drives", "The drive chart", [() => sgcDriveChart(summary, event), () => sgcNflSplitsSection(summary),
      () => sgcWinChart(summary, event), () => sgcFlowSummary(plays, event, summary, { minRun: 10, unit: "points" }), () => sgcSeasonSeries(summary)]) }];
  }
  return [
    { id: "lineups", label: "Lineups", render: () => panel("lineups", "Lineups", [() => nbaLineups(event, summary)]) },
    { id: "shot-chart", label: "Shot Chart", render: () => panel("shot-chart", "The shot chart", [() => sgcShotChart(summary, event, "nba")]) },
    { id: "charts", label: "Win % & Runs", render: () => panel("charts", "Charts", [() => sgcWinChart(summary, event), () => sgcFlowSummary(summary.plays || [], event, summary), () => sgcSeasonSeries(summary)]) },
  ];
}

/** Summary-based visuals under the scoreboard detail for MLB, NHL and college leagues (sports-leagues.js). */
const sgcLeagueNodes = new Map();
function sgcLeagueExtras(event, league) {
  const state = event.competitions?.[0]?.status?.type?.state;
  const sport = String(league.path || "").split("/")[0];
  if (state === "pre") return null;
  // The scoreboard redraws its detail on every refresh: reuse this game's charts (and their filters) for a minute
  // while live, and for good once final.
  const cached = sgcLeagueNodes.get(String(event.id));
  if (cached && cached.box.isConnected !== undefined && (cached.state === "post" || Date.now() - cached.at < 60 * 1000) && cached.state === state) return cached.box;
  const box = element("div", "sgc-league");
  sgcLeagueNodes.set(String(event.id), { box, at: Date.now(), state });
  box.append(element("span", "sh-skeleton sgc-skeleton"));
  const live = sgcDiamond(event);
  sgcSummary(league.path, event).then((summary) => {
    const parts = [];
    const add = (build) => { try { const node = build(); if (node) parts.push(node); } catch (error) { console.error(error); } };
    if (sport === "baseball") {
      add(() => live);
      add(() => sgcInnings(summary, event));
      add(() => sgcPitchingSection(summary));
      add(() => sgcPitchChart(summary));
      add(() => sgcSprayChart(summary));
      add(() => sgcWinChart(summary, event, sgcInning));
    } else if (sport === "hockey") {
      add(() => sgcShotChart(summary, event, "nhl"));
      add(() => sgcFlowSummary(summary.plays || [], event, summary, { minRun: 2, unit: "goals", periodLabel: sgcHockeyPeriod, periodName: "period" }));
    } else if (sport === "basketball") {
      add(() => sgcShotChart(summary, event, "nba"));
      add(() => sgcWinChart(summary, event));
      add(() => sgcFlowSummary(summary.plays || [], event, summary));
    } else if (sport === "football") {
      add(() => sgcDriveChart(summary, event));
      add(() => sgcNflSplitsSection(summary));
      add(() => sgcWinChart(summary, event));
    }
    add(() => sgcSeasonSeries(summary));
    box.replaceChildren(...parts);
    if (!parts.length) box.remove();
  }).catch(() => box.replaceChildren(element("p", "sgc-note", "Game charts are unavailable right now.")));
  return box;
}
