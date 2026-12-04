// Bet ledger maths for the Betting channel: profit per bet, portfolio totals, running series for sparklines,
// drawdown and exposure. Pure functions (no DOM) so they can be unit tested (tests/bet-ledger.test.js).
//
// Results and how they count (stakes are in units):
//   won       profit = stake × (odds / 100) for plus odds, stake × (100 / |odds|) for minus odds
//   lost      profit = −stake
//   push      stake returned, profit 0 — left out of win rate and ROI
//   void      stake returned, profit 0 — left out of win rate and ROI
//   cashout   profit = cashout amount − stake (the cashout amount is what came back, in units) — counts toward ROI,
//             not toward win rate
//   open      no profit yet; its stake is "exposure"
// A partial cash out (part of the stake cashed, the rest still riding) is stored as cashoutPartial { stake, amount }:
// that part is settled at amount − stake, and the remaining stake stays open until the bet is graded.

const betLedgerSettled = ["won", "lost", "push", "void", "cashout"];
const betLedgerStatuses = ["open", ...betLedgerSettled];

function betLedgerStatus(entry) {
  if (!betLedgerStatuses.includes(entry?.status)) return "open";
  // A cash out without a valid amount can't be valued yet, so it still counts as open.
  if (entry.status === "cashout" && !(Number.isFinite(Number(entry.cashout)) && entry.cashout !== null && entry.cashout !== "" && Number(entry.cashout) >= 0)) return "open";
  return entry.status;
}

function betLedgerValid(entry) {
  const odds = Number(entry?.odds);
  const stake = Number(entry?.stake);
  return Number.isInteger(odds) && odds !== 0 && Math.abs(odds) <= 100000 && Number.isFinite(stake) && stake > 0;
}

function betLedgerWinProfit(stake, odds) {
  return odds > 0 ? stake * odds / 100 : stake * 100 / Math.abs(odds);
}

function betLedgerPartial(entry) {
  const part = entry?.cashoutPartial;
  const stake = Number(part?.stake);
  const amount = Number(part?.amount);
  if (!part || !Number.isFinite(stake) || !Number.isFinite(amount) || stake <= 0 || amount < 0 || stake >= Number(entry.stake)) return null;
  return { stake, amount };
}

/** Profit in units for one bet (0 while open, except a partial cash out's settled part). */
function betLedgerProfit(entry) {
  const stake = Number(entry.stake);
  const odds = Number(entry.odds);
  const status = betLedgerStatus(entry);
  const partial = betLedgerPartial(entry);
  const settledPart = partial ? partial.amount - partial.stake : 0;
  const riding = partial ? stake - partial.stake : stake;
  if (status === "won") return settledPart + betLedgerWinProfit(riding, odds);
  if (status === "lost") return settledPart - riding;
  if (status === "cashout") {
    const amount = Number(entry.cashout);
    return Number.isFinite(amount) && amount >= 0 ? amount - stake : 0;
  }
  if (status === "open") return settledPart;
  return settledPart; // push / void: the riding stake comes back
}

/** Stake still at risk on a bet: the whole stake while open, less any part already cashed out. */
function betLedgerExposure(entry) {
  if (betLedgerStatus(entry) !== "open") return 0;
  const partial = betLedgerPartial(entry);
  return Number(entry.stake) - (partial ? partial.stake : 0);
}

/** Stake that counts toward ROI: risked and decided (won, lost, cashed out), plus any partial cash-out part. */
function betLedgerRisked(entry) {
  const status = betLedgerStatus(entry);
  const partial = betLedgerPartial(entry);
  if (status === "cashout") return Number(entry.stake);
  if (status === "won" || status === "lost") return Number(entry.stake);
  return partial ? partial.stake : 0;
}

function betLedgerDate(entry) {
  if (typeof bettingDateOf === "function") return bettingDateOf(entry);
  if (/^\d{4}-\d{2}-\d{2}$/.test(entry.placedOn || "")) return entry.placedOn;
  if (/^\d{4}-\d{2}-\d{2}$/.test(entry.game?.date || "")) return entry.game.date;
  const saved = Date.parse(entry.updatedAt || "");
  return Number.isFinite(saved) ? new Date(saved).toISOString().slice(0, 10) : "";
}

function betLedgerSport(entry) {
  return typeof bettingSportOf === "function" ? bettingSportOf(entry) : (entry.sport || "Other");
}

/** Largest fall from a running peak (starting at 0), in units; a positive number. */
function betLedgerDrawdown(values) {
  let peak = 0;
  let worst = 0;
  for (const value of values) {
    peak = Math.max(peak, value);
    worst = Math.max(worst, peak - value);
  }
  return worst;
}

/**
 * Portfolio summary for betting entries.
 * options.sport: "all" or a sport name (bettingSports); options.type: "all" | "straight" | "prop" | "parlay".
 * Returns totals plus `series` — one point per settled bet in date order — for sparklines and charts.
 */
function betLedgerSummary(entries, { sport = "all", type = "all" } = {}) {
  const bets = (entries || [])
    .filter((entry) => entry && entry.channel === "betting" && betLedgerValid(entry))
    .map((entry) => ({ entry, status: betLedgerStatus(entry), date: betLedgerDate(entry), sport: betLedgerSport(entry),
      type: ["prop", "parlay"].includes(entry.betType) ? entry.betType : "straight" }))
    .filter((bet) => (sport === "all" || bet.sport === sport) && (type === "all" || bet.type === type))
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || String(a.entry.id).localeCompare(String(b.entry.id)));
  const record = { won: 0, lost: 0, push: 0, void: 0, cashout: 0, open: 0 };
  let net = 0;
  let risked = 0;
  let wagered = 0;
  let exposure = 0;
  const series = [];
  for (const bet of bets) {
    record[bet.status]++;
    wagered += Number(bet.entry.stake);
    exposure += betLedgerExposure(bet.entry);
    const profit = betLedgerProfit(bet.entry);
    net += profit;
    risked += betLedgerRisked(bet.entry);
    if (bet.status !== "open") {
      const decided = record.won + record.lost;
      series.push({ date: bet.date, status: bet.status, title: bet.entry.title || "", profit, net, roi: risked ? net / risked * 100 : null,
        winRate: decided ? record.won / decided * 100 : null, wagers: series.length + 1, wagered });
    }
  }
  const decided = record.won + record.lost;
  const settled = bets.length - record.open;
  return {
    wagers: bets.length,
    settled,
    record,
    net,
    roi: risked ? net / risked * 100 : null,
    winRate: decided ? record.won / decided * 100 : null,
    wagered,
    exposure,
    averageStake: bets.length ? wagered / bets.length : null,
    maxDrawdown: betLedgerDrawdown(series.map((point) => point.net)),
    open: bets.filter((bet) => bet.status === "open").map((bet) => bet.entry),
    series,
  };
}

// ---------- rows, periods and breakdowns (Performance page) ----------

function betLedgerMarket(entry) {
  const type = ["prop", "parlay"].includes(entry.betType) ? entry.betType : "straight";
  if (typeof entry.market === "string" && entry.market.trim()) return entry.market.trim().slice(0, 40);
  if (type === "parlay") return "Parlays";
  if (type === "prop") {
    const id = typeof propMarketFrom === "function" ? propMarketFrom(entry.prop?.stat) : entry.prop?.stat;
    const label = id && typeof propMarket === "function" ? propMarket(id)?.label : id;
    return label ? `Props · ${label}` : "Props · other";
  }
  return "Game lines";
}

/** One row per valid bet with everything the Performance page groups by. Settled day = settledOn, else the bet date. */
function betLedgerRows(entries, { sport = "all", type = "all" } = {}) {
  return (entries || []).filter((entry) => entry && entry.channel === "betting" && betLedgerValid(entry)).map((entry) => {
    const status = betLedgerStatus(entry);
    const date = betLedgerDate(entry);
    return { entry, status, date, settled: status === "open" ? "" : (/^\d{4}-\d{2}-\d{2}$/.test(entry.settledOn || "") ? entry.settledOn : date),
      sport: betLedgerSport(entry), type: ["prop", "parlay"].includes(entry.betType) ? entry.betType : "straight", market: betLedgerMarket(entry),
      book: typeof entry.book === "string" && entry.book.trim() ? entry.book.trim().slice(0, 40) : "Not recorded",
      stake: Number(entry.stake), profit: betLedgerProfit(entry), risked: betLedgerRisked(entry), exposure: betLedgerExposure(entry) };
  }).filter((row) => (sport === "all" || row.sport === sport) && (type === "all" || row.type === type));
}

/** Totals for a set of rows (same rules as betLedgerSummary). */
function betLedgerGroup(rows) {
  const record = { won: 0, lost: 0, push: 0, void: 0, cashout: 0, open: 0 };
  let net = 0;
  let risked = 0;
  let wagered = 0;
  let exposure = 0;
  for (const row of rows) {
    record[row.status]++;
    net += row.profit;
    risked += row.risked;
    wagered += row.stake;
    exposure += row.exposure;
  }
  const decided = record.won + record.lost;
  return { bets: rows.length, record, net, risked, wagered, exposure, roi: risked ? net / risked * 100 : null, winRate: decided ? record.won / decided * 100 : null,
    averageStake: rows.length ? wagered / rows.length : null };
}

/** Monday of the ISO week for a YYYY-MM-DD day. */
function betLedgerWeekStart(day) {
  const date = new Date(`${day}T12:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function betLedgerPeriodKey(day, period) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return "";
  if (period === "week") return betLedgerWeekStart(day);
  if (period === "month") return day.slice(0, 7);
  if (period === "year") return day.slice(0, 4);
  return day;
}

/** Settled rows grouped by day | week | month | year (by settled day), oldest first, with running net. */
function betLedgerPeriods(rows, period = "month") {
  const groups = new Map();
  for (const row of rows) {
    if (row.status === "open" && !row.profit) continue;
    const key = betLedgerPeriodKey(row.settled || row.date, period);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  let running = 0;
  return [...groups.keys()].sort().map((key) => {
    const group = betLedgerGroup(groups.get(key));
    running += group.net;
    return { key, ...group, cumulative: running };
  });
}

/** Rows grouped by a field (sport, market, book, type), biggest groups first. */
function betLedgerBreakdown(rows, field) {
  const groups = new Map();
  for (const row of rows) groups.set(row[field], [...(groups.get(row[field]) || []), row]);
  return [...groups.entries()].map(([name, list]) => ({ name, ...betLedgerGroup(list) })).sort((a, b) => b.bets - a.bets || a.name.localeCompare(b.name));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { betLedgerStatus, betLedgerValid, betLedgerProfit, betLedgerExposure, betLedgerRisked, betLedgerDrawdown, betLedgerSummary,
    betLedgerSettled, betLedgerStatuses, betLedgerRows, betLedgerGroup, betLedgerPeriods, betLedgerBreakdown, betLedgerWeekStart, betLedgerMarket };
}
