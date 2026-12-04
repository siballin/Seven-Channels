// NBA player-prop research: markets, calculations and the saved watchlist / research journal.
// Pure functions (no page access) so they can be tested with Node: python3-free, `node scripts/test_prop_data.js`.
// The page (prop-research.js) does the fetching and drawing; this file is loaded with the app for account sync.

// ---------- markets ----------

// Each market adds up box-score fields; `odds` is The Odds API market key where one exists.
const propMarkets = [
  { id: "points", label: "Points", short: "PTS", parts: ["pts"], odds: "player_points" },
  { id: "rebounds", label: "Rebounds", short: "REB", parts: ["reb"], odds: "player_rebounds" },
  { id: "assists", label: "Assists", short: "AST", parts: ["ast"], odds: "player_assists" },
  { id: "three-pointers", label: "3-pointers made", short: "3PM", parts: ["fg3m"], odds: "player_threes" },
  { id: "points-rebounds", label: "Points + Rebounds", short: "PR", parts: ["pts", "reb"], odds: "player_points_rebounds" },
  { id: "points-assists", label: "Points + Assists", short: "PA", parts: ["pts", "ast"], odds: "player_points_assists" },
  { id: "rebounds-assists", label: "Rebounds + Assists", short: "RA", parts: ["reb", "ast"], odds: "player_rebounds_assists" },
  { id: "pra", label: "Points + Rebounds + Assists", short: "PRA", parts: ["pts", "reb", "ast"], odds: "player_points_rebounds_assists" },
  { id: "steals", label: "Steals", short: "STL", parts: ["stl"], odds: "player_steals" },
  { id: "blocks", label: "Blocks", short: "BLK", parts: ["blk"], odds: "player_blocks" },
  { id: "steals-blocks", label: "Steals + Blocks", short: "STK", parts: ["stl", "blk"], odds: "player_blocks_steals" },
  { id: "turnovers", label: "Turnovers", short: "TO", parts: ["tov"], odds: "player_turnovers" },
  { id: "field-goals-attempted", label: "Field goals attempted", short: "FGA", parts: ["fga"], odds: null },
  { id: "three-pointers-attempted", label: "3-pointers attempted", short: "3PA", parts: ["fg3a"], odds: null },
];

// Stat names from the bet importer, sportsbooks and The Odds API -> market id.
const propMarketAliases = {
  points: "points", pts: "points", point: "points", player_points: "points",
  rebounds: "rebounds", reb: "rebounds", rebound: "rebounds", player_rebounds: "rebounds",
  assists: "assists", ast: "assists", assist: "assists", player_assists: "assists",
  "three-pointers": "three-pointers", threes: "three-pointers", "3pm": "three-pointers", "3-pointers-made": "three-pointers", player_threes: "three-pointers",
  "points-rebounds": "points-rebounds", "pts-reb": "points-rebounds", pr: "points-rebounds", player_points_rebounds: "points-rebounds",
  "points-assists": "points-assists", "pts-ast": "points-assists", pa: "points-assists", player_points_assists: "points-assists",
  "rebounds-assists": "rebounds-assists", "reb-ast": "rebounds-assists", ra: "rebounds-assists", player_rebounds_assists: "rebounds-assists",
  pra: "pra", "points-rebounds-assists": "pra", "pts-reb-ast": "pra", player_points_rebounds_assists: "pra",
  steals: "steals", stl: "steals", steal: "steals", player_steals: "steals",
  blocks: "blocks", blk: "blocks", block: "blocks", player_blocks: "blocks",
  "steals-blocks": "steals-blocks", "blocks-steals": "steals-blocks", stocks: "steals-blocks", player_blocks_steals: "steals-blocks",
  turnovers: "turnovers", tov: "turnovers", to: "turnovers", turnover: "turnovers", player_turnovers: "turnovers",
  "field-goals-attempted": "field-goals-attempted", fga: "field-goals-attempted",
  "three-pointers-attempted": "three-pointers-attempted", "3pa": "three-pointers-attempted",
};

function propMarket(id) {
  return propMarkets.find((market) => market.id === id) || null;
}

function propMarketFrom(value) {
  const key = String(value || "").trim().toLowerCase().replace(/\s*\+\s*/g, "-").replace(/[\s_]+/g, value && /^player_/i.test(value) ? "_" : "-");
  return propMarketAliases[key] || (propMarket(key) ? key : null);
}

// A game's value for a market (null when a part is missing, e.g. an incomplete box score).
function propValue(game, market) {
  const definition = typeof market === "string" ? propMarket(market) : market;
  if (!game || !definition) return null;
  let total = 0;
  for (const part of definition.parts) {
    const value = game[part];
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    total += value;
  }
  return total;
}

// ---------- hit rates ----------

function propMedian(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * How a set of game values did against a line. A push (value equal to the line, only possible on whole-number
 * lines) is neither a hit nor a miss; the hit rate is hits / (games - pushes). Side: "over" or "under".
 */
function propEvaluate(values, line, side = "over") {
  const usable = values.filter((value) => typeof value === "number" && Number.isFinite(value));
  const out = { games: usable.length, over: 0, under: 0, push: 0, hits: 0, decided: 0, hitRate: null,
    average: null, median: null, min: null, max: null };
  if (!usable.length) return out;
  const hasLine = typeof line === "number" && Number.isFinite(line);
  for (const value of usable) {
    if (!hasLine) continue;
    if (value > line) out.over++;
    else if (value < line) out.under++;
    else out.push++;
  }
  out.hits = side === "under" ? out.under : out.over;
  out.decided = out.games - out.push;
  out.hitRate = hasLine && out.decided ? out.hits / out.decided : null;
  out.average = usable.reduce((sum, value) => sum + value, 0) / usable.length;
  out.median = propMedian(usable);
  out.min = Math.min(...usable);
  out.max = Math.max(...usable);
  return out;
}

// Games newest first -> {l5, l10, l20, season} evaluations for one market and line.
function propWindows(games, market, line, side, season) {
  const values = (list) => list.map((game) => propValue(game, market)).filter((value) => value !== null);
  const current = season ? games.filter((game) => game.season === season) : games;
  return {
    l5: propEvaluate(values(games.slice(0, 5)), line, side),
    l10: propEvaluate(values(games.slice(0, 10)), line, side),
    l20: propEvaluate(values(games.slice(0, 20)), line, side),
    season: propEvaluate(values(current), line, side),
  };
}

// ---------- odds ----------

function propValidOdds(odds) {
  const value = Number(odds);
  return Number.isFinite(value) && Number.isInteger(value) && Math.abs(value) >= 100 && Math.abs(value) <= 100000;
}

// American odds -> the break-even probability the price implies (includes the book's margin).
function propImplied(odds) {
  if (!propValidOdds(odds)) return null;
  const value = Number(odds);
  return value < 0 ? -value / (-value + 100) : 100 / (value + 100);
}

function propDecimal(odds) {
  if (!propValidOdds(odds)) return null;
  const value = Number(odds);
  return value < 0 ? 1 + 100 / -value : 1 + value / 100;
}

// Over and under prices -> each side's probability with the margin removed (proportional method), and the margin.
function propNoVig(overOdds, underOdds) {
  const over = propImplied(overOdds);
  const under = propImplied(underOdds);
  if (over === null || under === null) return null;
  const total = over + under;
  return { over: over / total, under: under / total, margin: total - 1 };
}

// Expected profit per 1 unit staked at these odds if the true probability is p.
function propExpectedValue(probability, odds) {
  const decimal = propDecimal(odds);
  if (decimal === null || typeof probability !== "number") return null;
  return probability * (decimal - 1) - (1 - probability);
}

function propFormatOdds(odds) {
  const value = Number(odds);
  return Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value}` : "—";
}

/**
 * The best price for the same player, market, line and side across books (a different line is a different bet,
 * so it isn't compared). quotes: [{book, line, side, price}] -> the quote with the highest payout, or null.
 */
function propBestPrice(quotes, line, side) {
  const same = quotes.filter((quote) => quote.side === side && quote.line === line && propValidOdds(quote.price));
  if (!same.length) return null;
  return same.reduce((best, quote) => (propDecimal(quote.price) > propDecimal(best.price) ? quote : best));
}

/**
 * Line movement between two quotes from the same book: a moved line (the number changed) is a different bet;
 * a moved price (same line, different odds) is the same bet getting cheaper or dearer.
 */
function propMovement(previous, current) {
  if (!previous || !current) return null;
  if (previous.line !== current.line) return { kind: "line", from: previous.line, to: current.line };
  if (previous.price !== current.price) return { kind: "price", from: previous.price, to: current.price };
  return { kind: "none" };
}

// ---------- projection ----------

/**
 * A transparent projection: production per minute (a blend of the last 10 games and the season) times projected
 * minutes, optionally nudged by the opponent's allowed rate relative to the league (capped at ±10%).
 * Probability uses a normal approximation around the projection with the spread of the player's last 20 values,
 * rescaled to the projected minutes, and a continuity correction for the line. Estimates only.
 */
function propProjection({ games, market, minutes, recentWeight = 0.6, opponentFactor = 1, line = null, side = "over" }) {
  const rows = (games || []).filter((game) => typeof game.min === "number" && game.min > 0 && propValue(game, market) !== null);
  if (!rows.length || !(minutes > 0)) return null;
  const perMinute = (list) => {
    const totalMinutes = list.reduce((sum, game) => sum + game.min, 0);
    return totalMinutes ? list.reduce((sum, game) => sum + propValue(game, market), 0) / totalMinutes : null;
  };
  const recent = perMinute(rows.slice(0, 10));
  const season = perMinute(rows);
  const weight = Math.min(1, Math.max(0, recentWeight));
  const rate = recent * weight + season * (1 - weight);
  const factor = Math.min(1.1, Math.max(0.9, opponentFactor || 1));
  const mean = rate * minutes * factor;
  const sample = rows.slice(0, 20).map((game) => propValue(game, market) * (minutes / game.min));
  const sampleMean = sample.reduce((sum, value) => sum + value, 0) / sample.length;
  const sd = sample.length > 1 ? Math.sqrt(sample.reduce((sum, value) => sum + (value - sampleMean) ** 2, 0) / (sample.length - 1)) : null;
  let probability = null;
  if (typeof line === "number" && Number.isFinite(line) && sd && sd > 0) {
    // Integer-valued stats: P(X > line) ~ P(Z > (floor(line) + 0.5 - mean) / sd).
    const threshold = Number.isInteger(line) ? line + 0.5 : Math.floor(line) + 0.5;
    const overProbability = 1 - propNormalCdf((threshold - mean) / sd);
    const pushProbability = Number.isInteger(line) ? propNormalCdf((line + 0.5 - mean) / sd) - propNormalCdf((line - 0.5 - mean) / sd) : 0;
    probability = side === "under" ? Math.max(0, 1 - overProbability - pushProbability) : overProbability;
  }
  return { mean, perMinute: rate, recentPerMinute: recent, seasonPerMinute: season, factor, sd, probability, samples: sample.length };
}

function propNormalCdf(z) {
  // Abramowitz–Stegun 7.1.26 approximation of erf.
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

// ---------- ESPN game log ----------

function propSplitPair(value) {
  const parts = String(value ?? "").split("-");
  if (parts.length !== 2) return [null, null];
  const made = Number(parts[0]);
  const attempted = Number(parts[1]);
  return [Number.isFinite(made) ? made : null, Number.isFinite(attempted) ? attempted : null];
}

/**
 * ESPN's player game log (common/v3 …/athletes/{id}/gamelog) -> normalized games, newest first.
 * Only regular-season and play-in/playoff games; preseason is left out. Games with missing cells keep nulls.
 */
function propParseGamelog(data, seasonLabel = "") {
  const names = data?.names || [];
  const index = (name) => names.indexOf(name);
  const games = [];
  for (const type of data?.seasonTypes || []) {
    const typeName = String(type.displayName || "");
    if (/preseason/i.test(typeName)) continue;
    const postseason = /post|playoff|play-in/i.test(typeName);
    for (const category of type.categories || []) {
      for (const row of category.events || []) {
        const meta = data.events?.[row.eventId];
        if (!meta || !Array.isArray(row.stats)) continue;
        const cell = (name) => (index(name) >= 0 ? row.stats[index(name)] : undefined);
        const num = (name) => {
          const value = Number(cell(name));
          return cell(name) === undefined || cell(name) === "" || !Number.isFinite(value) ? null : value;
        };
        const [fgm, fga] = propSplitPair(cell("fieldGoalsMade-fieldGoalsAttempted"));
        const [fg3m, fg3a] = propSplitPair(cell("threePointFieldGoalsMade-threePointFieldGoalsAttempted"));
        games.push({
          id: String(row.eventId), date: meta.gameDate || "", season: seasonLabel || typeName.replace(/\s*(Regular Season|Postseason).*$/i, ""),
          postseason, home: meta.atVs === "vs", opp: meta.opponent?.abbreviation || "", oppId: String(meta.opponent?.id || ""),
          result: meta.gameResult || "", score: meta.score || "",
          min: num("minutes"), pts: num("points"), reb: num("totalRebounds"), ast: num("assists"), stl: num("steals"), blk: num("blocks"),
          tov: num("turnovers"), fgm, fga, fg3m, fg3a,
        });
      }
    }
  }
  return games.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Days between two ISO dates (calendar days in the given time zone offset-insensitive way).
function propDaysBetween(earlier, later) {
  const a = Date.parse(String(earlier).slice(0, 10));
  const b = Date.parse(String(later).slice(0, 10));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

// ---------- watchlist, research journal and manual odds (saved, and synced with your account) ----------

const propStorageKey = "seven-channels.prop-research.v1";
let propState = null;
let propOnChange = null;

function propEmptyState() {
  return { items: [], quotes: [], recent: [], settings: {} };
}

function propValidItem(item) {
  return item && typeof item === "object" && typeof item.id === "string" && typeof item.updatedAt === "string";
}

function propValidState(value) {
  return Boolean(value && typeof value === "object" && Array.isArray(value.items) && Array.isArray(value.quotes));
}

function propNormalizeState(value) {
  const state = propEmptyState();
  if (!propValidState(value)) return state;
  state.items = value.items.filter(propValidItem).slice(0, 2000);
  state.quotes = value.quotes.filter(propValidItem).slice(0, 5000);
  // Recently researched players (older saved states have none).
  const settings = value.settings && typeof value.settings === "object" ? value.settings : {};
  if (typeof settings.updatedAt === "string") {
    state.settings = { updatedAt: settings.updatedAt };
    if (typeof settings.preferredBook === "string" && settings.preferredBook.trim()) state.settings.preferredBook = settings.preferredBook.trim().slice(0, 40);
  }
  state.recent = (Array.isArray(value.recent) ? value.recent : []).filter((item) => propValidItem(item) && /^\d+$/.test(item.id)).slice(0, propRecentLimit);
  return state;
}

// Newest edit of each item wins; deleted items keep a tombstone (deleted: true) so the removal syncs.
function propMergeState(local, remote) {
  const merge = (a = [], b = []) => {
    const map = new Map();
    for (const item of [...a, ...b]) {
      if (!propValidItem(item)) continue;
      const previous = map.get(item.id);
      if (!previous || Date.parse(item.updatedAt) > Date.parse(previous.updatedAt)) map.set(item.id, item);
    }
    return [...map.values()].sort((x, y) => String(y.createdAt || y.updatedAt).localeCompare(String(x.createdAt || x.updatedAt)));
  };
  const recent = merge(local?.recent, remote?.recent).sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt))).slice(0, propRecentLimit);
  // Settings: the newer copy wins as a whole.
  const newer = [local?.settings, remote?.settings].filter((item) => item && typeof item.updatedAt === "string")
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return { items: merge(local?.items, remote?.items), quotes: merge(local?.quotes, remote?.quotes), recent, settings: newer ? { ...newer } : {} };
}

function propGetState() {
  if (!propState) {
    try {
      propState = propNormalizeState(JSON.parse(globalThis.localStorage?.getItem(propStorageKey) || "null"));
    } catch {
      propState = propEmptyState();
    }
  }
  return propState;
}

function propSaveState() {
  try { globalThis.localStorage?.setItem(propStorageKey, JSON.stringify(propState)); } catch { /* storage full or blocked */ }
  if (typeof propOnChange === "function") propOnChange();
}

function propReplaceState(value) {
  propState = propNormalizeState(value);
  try { globalThis.localStorage?.setItem(propStorageKey, JSON.stringify(propState)); } catch { /* ignore */ }
}

function propId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function propSaveItem(fields) {
  const state = propGetState();
  const now = new Date().toISOString();
  const existing = fields.id ? state.items.find((item) => item.id === fields.id) : null;
  const item = { ...(existing || { id: propId("prop"), createdAt: now }), ...fields, updatedAt: now };
  state.items = [item, ...state.items.filter((entry) => entry.id !== item.id)];
  propSaveState();
  return item;
}

function propRemoveItem(id) {
  const state = propGetState();
  const now = new Date().toISOString();
  state.items = state.items.map((item) => (item.id === id ? { id, deleted: true, createdAt: item.createdAt, updatedAt: now } : item));
  propSaveState();
}

// Players opened in the analyzer, newest first (shown on the Betting overview). id is the ESPN athlete id.
const propRecentLimit = 12;
function propNoteRecent({ id, name, pos = "", team = "", market = "" }) {
  if (!/^\d+$/.test(String(id || "")) || !name) return;
  const state = propGetState();
  const item = { id: String(id), name: String(name).slice(0, 80), pos: String(pos).slice(0, 8), team: String(team).slice(0, 8), market: String(market).slice(0, 30),
    updatedAt: new Date().toISOString() };
  state.recent = [item, ...(state.recent || []).filter((entry) => entry.id !== item.id)].slice(0, propRecentLimit);
  propSaveState();
}

// Preferred sportsbook for odds comparisons (Fanatics unless changed). Synced with the account.
const propDefaultBook = "Fanatics";
function propPreferredBook() {
  return propGetState().settings?.preferredBook || propDefaultBook;
}

function propSetPreferredBook(name) {
  const state = propGetState();
  state.settings = { ...(state.settings || {}), preferredBook: String(name || propDefaultBook).trim().slice(0, 40) || propDefaultBook, updatedAt: new Date().toISOString() };
  propSaveState();
}

function propRecentPlayers() {
  return propGetState().recent || [];
}

function propActiveItems() {
  return propGetState().items.filter((item) => !item.deleted);
}

// Manual odds (e.g. Fanatics, which the free odds plan doesn't include): one quote per book, player, market and time.
function propSaveQuote({ playerId, playerName, market, book, line, side, price, gameDate = "" }) {
  const state = propGetState();
  const now = new Date().toISOString();
  const quote = { id: propId("quote"), playerId: String(playerId || ""), playerName: String(playerName || ""), market, book: String(book || "").slice(0, 40),
    line: Number(line), side, price: Number(price), gameDate, manual: true, createdAt: now, updatedAt: now };
  state.quotes = [quote, ...state.quotes];
  propSaveState();
  return quote;
}

function propQuotesFor(playerId, market) {
  return propGetState().quotes.filter((quote) => !quote.deleted && quote.playerId === String(playerId) && quote.market === market);
}

// Link that opens the analyzer with a prop filled in (used by the bet importer, saved bets, slate and watchlist).
function propResearchHref({ playerId = "", player = "", market = "", line = "", side = "", odds = "", book = "" } = {}) {
  const params = new URLSearchParams();
  if (playerId) params.set("id", String(playerId));
  if (player) params.set("player", String(player));
  const marketId = propMarketFrom(market);
  if (marketId) params.set("market", marketId);
  if (line !== "" && line !== null && Number.isFinite(Number(line))) params.set("line", String(Number(line)));
  if (side === "over" || side === "under") params.set("side", side);
  if (propValidOdds(odds)) params.set("odds", String(Number(odds)));
  if (book) params.set("book", String(book).slice(0, 40));
  const query = params.toString();
  return `#betting/props${query ? `?${query}` : ""}`;
}

function propParseHrefQuery(hash) {
  const query = String(hash || "").split("?")[1] || "";
  const params = new URLSearchParams(query);
  const line = params.get("line");
  return {
    playerId: /^\d+$/.test(params.get("id") || "") ? params.get("id") : "",
    player: (params.get("player") || "").slice(0, 80),
    market: propMarketFrom(params.get("market")) || "",
    line: line !== null && line !== "" && Number.isFinite(Number(line)) ? Number(line) : null,
    side: params.get("side") === "under" ? "under" : "over",
    odds: propValidOdds(params.get("odds")) ? Number(params.get("odds")) : null,
    book: (params.get("book") || "").slice(0, 40),
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { propMarkets, propMarket, propMarketFrom, propValue, propMedian, propEvaluate, propWindows, propValidOdds, propImplied,
    propDecimal, propNoVig, propExpectedValue, propFormatOdds, propBestPrice, propMovement, propProjection, propNormalCdf,
    propParseGamelog, propDaysBetween, propMergeState, propRecentLimit, propNormalizeState, propValidState, propResearchHref, propParseHrefQuery };
}
