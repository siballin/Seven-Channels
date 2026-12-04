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
  return betLedgerStatuses.includes(entry?.status) ? entry.status : "open";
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = { betLedgerStatus, betLedgerValid, betLedgerProfit, betLedgerExposure, betLedgerRisked, betLedgerDrawdown, betLedgerSummary,
    betLedgerSettled, betLedgerStatuses };
}
