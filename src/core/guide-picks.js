// Guide screening is read-only. Only quoted pregame lines are eligible, never the
// reference lines used for exploration in Betting. Reuse the analyzer's estimator.
const guideQuoteAge = 4 * 3600000;
const guideMinEdgePoints = 1;
function guideFresh(stamp, now, limit = guideQuoteAge) {
  const age = now - Date.parse(stamp);
  return age >= 0 && age <= limit;
}

function guideRankProps({ slate, odds, injuries, defense, preferred, manual = [], now = Date.now(), blocked = new Set() }) {
  if (!injuries?.teams || !guideFresh(slate?.generatedAt, now, 24 * 3600000)) return [];
  const fold = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const players = btpSlatePlayers(slate).filter(p => p.slot && !blocked.has(String(p.slot.game.id))
    && homeDay(new Date(p.slot.game.date)) === homeDay(new Date(now)) && Date.parse(p.slot.game.date) > now);
  const byName = new Map();
  for (const p of players) byName.set(fold(p.name), byName.has(fold(p.name)) ? null : p);
  const choices = new Map();
  const lines = guideFresh(odds?.generatedAt, now) ? (odds?.props || []) : [];
  for (const row of [...manual, ...lines]) {
    const p = row.manual ? players.find(player => player.id === row.playerId) : byName.get(fold(row.player));
    const def = propMarket(row.market);
    const { line, side, price } = row;
    const stamp = row.manual ? row.createdAt : row.lastUpdate || odds.generatedAt;
    if (!p || !def || !row.book || !guideFresh(stamp, now) || !propValidOdds(price) || price < -300 ||
        !["over", "under"].includes(side) || !Number.isFinite(line) || line <= 0 || line % 1 !== 0.5) continue;
    const { game, opp } = p.slot;
    if (/postpon|cancel|suspend|delay|final/i.test(game.status)) continue;
    if (row.manual ? row.gameDate !== prGameDay(game.date) :
        Date.parse(row.commence) !== Date.parse(game.date) || fold(row.home) !== fold(game.home.name) || fold(row.away) !== fold(game.away.name)) continue;
    if ((injuries.teams.get(p.teamId) || []).some(i => (i.id === p.id || fold(i.name) === fold(p.name)) && !/^(available|active|healthy)$/i.test(i.status))) continue;
    const games = p.games.filter(g => propValue(g, def) !== null && g.day < prGameDay(game.date));
    if (games.length < 10 || now - Date.parse(games[0].day) > 10 * 86400000) continue;
    const recent = games.slice(0, 10);
    const minutes = recent.reduce((n, g) => n + g.min, 0) / 10;
    const spread = Math.sqrt(recent.reduce((n, g) => n + (g.min - minutes) ** 2, 0) / 10);
    if (minutes < 20 || spread > minutes * .28 || recent.slice(0, 3).every(g => g.min < minutes * .8)) continue;
    const allowed = defense?.teams?.[opp.id]?.season;
    const factor = allowed && defense.league ? def.parts.reduce((n, part) =>
      n + (Number.isFinite(allowed[part]) && defense.league[part] ? allowed[part] / defense.league[part] : 1), 0) / def.parts.length : 1;
    const model = propProjection({ games, market: def, minutes, opponentFactor: factor, line, side });
    const edge = model?.probability - propImplied(price);
    const hits = recent.filter(g => side === "over" ? propValue(g, def) > line : propValue(g, def) < line).length;
    if (model?.probability == null || !(edge + Number.EPSILON >= guideMinEdgePoints / 100) || hits < 6) continue;
    const book = row.bookTitle || row.book;
    const favored = fold(book) === fold(preferred) || fold(row.book) === fold(preferred);
    const score = Math.min(.2, edge) * .6 + (hits / 10) * .2 + (1 - spread / minutes) * .15 + Math.min(1, games.length / 20) * .05;
    const pick = { playerId: p.id, player: p.name, market: def.id, line, side, odds: price, book, stamp, favored, score, hits,
      edge, projection: model.mean, gameId: game.id, starts: game.date, opponent: opp.abbr };
    const key = [p.id, def.id, side].join("/");
    const previous = choices.get(key);
    if (!previous || (favored !== previous.favored ? favored : score > previous.score)) choices.set(key, pick);
  }
  return [...choices.values()].sort((a, b) => b.score - a.score || b.edge - a.edge || a.playerId.localeCompare(b.playerId));
}

function guidePickText(p) {
  return `${p.player} · ${p.side === "over" ? "Over" : "Under"} ${p.line} ${propMarket(p.market).short}`;
}

// A device-local paper record, separate from wagers. Freeze the first qualifying
// selection seen each day. Only settle on a final box score with all required stats.
function guideGrade(pick, summary) {
  if (!summary?.header?.competitions?.[0]?.status?.type?.completed) return null;
  for (const team of summary.boxscore?.players || []) {
    for (const table of team.statistics || []) {
      const player = table.athletes?.find(a => String(a.athlete?.id) === pick.playerId);
      if (!player) continue;
      if (player.didNotPlay) return "void";
      const stat = name => player.stats?.[table.labels?.indexOf(name)];
      const stats = {};
      for (const part of propMarket(pick.market).parts) {
        const label = { fg3m: "3PT", fg3a: "3PT", fga: "FG", tov: "TO" }[part] || part.toUpperCase();
        const value = String(stat(label) ?? "").split("-")[["fg3a", "fga"].includes(part) ? 1 : 0];
        if (!/^\d+$/.test(value)) return null;
        stats[part] = Number(value);
      }
      const total = propValue(stats, pick.market);
      return (pick.side === "over" ? total > pick.line : total < pick.line) ? "won" : "lost";
    }
  }
  return null;
}

const guideRecordKey = "seven-channels.guide-picks.v1";
function guideReadRecord() {
  try {
    return JSON.parse(localStorage.getItem(guideRecordKey) || "[]").filter(p => propMarket(p.market) && /^\d+$/.test(p.gameId) && /^\d+$/.test(p.playerId));
  } catch { return []; }
}
function guideWriteRecord(list) {
  try { localStorage.setItem(guideRecordKey, JSON.stringify(list.slice(0, 60))); } catch { /* private mode */ }
}
async function guideSettle(signal) {
  const pending = guideReadRecord().filter(p => !p.result && Date.parse(p.starts) < Date.now() - 2 * 3600000).slice(0, 3);
  await Promise.allSettled(pending.map(async p => {
    const summary = await thisWeekJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${p.gameId}`, signal);
    const result = guideGrade(p, summary);
    if (!result || signal.aborted) return;
    const list = guideReadRecord();
    const item = list.find(row => row.day === p.day && row.playerId === p.playerId && row.gameId === p.gameId);
    if (item) { item.result = result; guideWriteRecord(list); }
  }));
}
