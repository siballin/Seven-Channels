// Guide screening is read-only. Only quoted pregame lines are eligible, never the
// reference lines used for exploration in Betting.
const guideQuoteAge = 4 * 3600000;
const guideMaxStartGap = 15 * 60000;
function guideFresh(stamp, now, limit = guideQuoteAge) {
  const age = now - Date.parse(stamp);
  return age >= 0 && age <= limit;
}

// Sportsbooks may use tipoff while ESPN lists the scheduled broadcast time.
function guideMatchesGame(row, game, fold, gameDay, now) {
  const start = Date.parse(row.commence);
  return start > now && Math.abs(start - Date.parse(game.date)) <= guideMaxStartGap &&
    gameDay(row.commence) === gameDay(game.date) &&
    fold(row.home) === fold(game.home.name) && fold(row.away) === fold(game.away.name);
}

function guideCompareProps(a, b) {
  return b.hits - a.hits || b.odds - a.odds || Number(b.favored) - Number(a.favored) ||
    Date.parse(b.stamp) - Date.parse(a.stamp) || a.player.localeCompare(b.player) ||
    a.market.localeCompare(b.market) || a.line - b.line || a.book.localeCompare(b.book);
}

function guideRankProps({ slate, odds, injuries, preferred, manual = [], now = Date.now(), blocked = new Set() }) {
  if (!injuries?.teams || !guideFresh(slate?.generatedAt, now, 24 * 3600000)) return [];
  const fold = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // Hundreds of quotes share just a few start times.
  const days = new Map();
  const gameDay = iso => {
    if (!days.has(iso)) days.set(iso, prGameDay(iso));
    return days.get(iso);
  };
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
    if (!p || !def || !row.book || !guideFresh(stamp, now) || !propValidOdds(price) || price < -200 ||
        !["over", "under"].includes(side) || !Number.isFinite(line) || line <= 0 || line % 1 !== 0.5) continue;
    const { game } = p.slot;
    if (/postpon|cancel|suspend|delay|final/i.test(game.status)) continue;
    if (row.manual ? row.gameDate !== gameDay(game.date) :
        !guideMatchesGame(row, game, fold, gameDay, now)) continue;
    if ((injuries.teams.get(p.teamId) || []).some(i => (i.id === p.id || fold(i.name) === fold(p.name)) && !/^(available|active|healthy)$/i.test(i.status))) continue;
    const day = gameDay(game.date);
    const recent = p.games.filter(g => g.day < day).slice(0, 10);
    const values = recent.map(g => propValue(g, def));
    if (values.length !== 10 || values.includes(null)) continue;
    const hits = values.filter(value => side === "over" ? value > line : value < line).length;
    const book = row.bookTitle || row.book;
    const favored = fold(book) === fold(preferred) || fold(row.book) === fold(preferred);
    const pick = { playerId:p.id, player:p.name, market:def.id, line, side, odds:Number(price),
      book, stamp, favored, hits, gameId:game.id, starts:game.date };
    // Keep only the strongest line per player and market across books and sides.
    const key = [p.id, def.id].join("/");
    const previous = choices.get(key);
    if (!previous || guideCompareProps(pick, previous) < 0) choices.set(key, pick);
  }
  return [...choices.values()].sort(guideCompareProps).slice(0, 3);
}

function guidePropLine(p) {
  return `${p.side === "over" ? "Over" : "Under"} ${p.line} ${propMarket(p.market).short}`;
}

function guidePickText(p) {
  return `${p.player} · ${guidePropLine(p)}`;
}

// Finish grading previous paper picks without locking or recording the live list.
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
