// Tests for prop-data.js (prop math, odds and game-log parsing). Run: node scripts/test_prop_data.js
const assert = require("assert");
const p = require("../prop-data.js");

// Markets and combos.
const game = { pts: 25, reb: 10, ast: 7, stl: 2, blk: 1, tov: 3, fg3m: 4, fg3a: 9, fga: 20, min: 36 };
assert.strictEqual(p.propValue(game, "pra"), 42);
assert.strictEqual(p.propValue(game, "steals-blocks"), 3);
assert.strictEqual(p.propValue(game, "three-pointers-attempted"), 9);
assert.strictEqual(p.propValue({ pts: 10, reb: null }, "points-rebounds"), null);
assert.strictEqual(p.propMarkets.length, 14);
assert.strictEqual(p.propMarketFrom("player_points_rebounds_assists"), "pra");
assert.strictEqual(p.propMarketFrom("Points + Rebounds"), "points-rebounds");
assert.strictEqual(p.propMarketFrom("3PM"), "three-pointers");
assert.strictEqual(p.propMarketFrom("two-pointers-made"), null);

// Hit rates with pushes (whole-number line): 20 is a push and leaves the denominator.
const result = p.propEvaluate([25, 20, 18, 30, 20], 20, "over");
assert.deepStrictEqual([result.over, result.under, result.push, result.hits, result.decided], [2, 1, 2, 2, 3]);
assert.ok(Math.abs(result.hitRate - 2 / 3) < 1e-9);
assert.strictEqual(result.median, 20);
assert.strictEqual(p.propEvaluate([25, 18], 20.5, "under").hitRate, 0.5);
assert.strictEqual(p.propEvaluate([5, 7], null).hitRate, null);
assert.strictEqual(p.propEvaluate([5, 7], null).average, 6);
assert.strictEqual(p.propMedian([1, 3, 2, 10]), 2.5);

// Windows: newest first.
const games = Array.from({ length: 25 }, (_, i) => ({ pts: i < 5 ? 30 : 10, season: i < 22 ? "2026-27" : "2025-26" }));
const windows = p.propWindows(games, "points", 20.5, "over", "2026-27");
assert.strictEqual(windows.l5.hitRate, 1);
assert.strictEqual(windows.l10.hitRate, 0.5);
assert.strictEqual(windows.season.games, 22);

// Odds math.
assert.ok(Math.abs(p.propImplied(-110) - 110 / 210) < 1e-9);
assert.ok(Math.abs(p.propImplied(150) - 0.4) < 1e-9);
assert.strictEqual(p.propImplied(50), null);
assert.strictEqual(p.propImplied("abc"), null);
assert.ok(Math.abs(p.propDecimal(-200) - 1.5) < 1e-9);
const noVig = p.propNoVig(-110, -110);
assert.ok(Math.abs(noVig.over - 0.5) < 1e-9 && noVig.margin > 0.04);
assert.ok(Math.abs(p.propExpectedValue(0.5, 100)) < 1e-9);
assert.strictEqual(p.propFormatOdds(120), "+120");
const best = p.propBestPrice([{ book: "A", line: 24.5, side: "over", price: -120 }, { book: "B", line: 24.5, side: "over", price: -105 },
  { book: "C", line: 23.5, side: "over", price: +150 }], 24.5, "over");
assert.strictEqual(best.book, "B"); // a different line is never "best price"
assert.deepStrictEqual(p.propMovement({ line: 24.5, price: -110 }, { line: 25.5, price: -110 }), { kind: "line", from: 24.5, to: 25.5 });
assert.deepStrictEqual(p.propMovement({ line: 24.5, price: -110 }, { line: 24.5, price: -125 }), { kind: "price", from: -110, to: -125 });

// Projection: 1 point per minute, 30 minutes -> 30; probability is between 0 and 1 and opponent factor is capped.
const steady = Array.from({ length: 20 }, (_, i) => ({ min: 30, pts: 28 + (i % 5) }));
const projection = p.propProjection({ games: steady, market: "points", minutes: 30, line: 29.5, opponentFactor: 1.5 });
assert.strictEqual(projection.factor, 1.1);
assert.ok(projection.mean > 30 && projection.probability > 0 && projection.probability < 1);
assert.strictEqual(p.propProjection({ games: [], market: "points", minutes: 30 }), null);
assert.ok(Math.abs(p.propNormalCdf(0) - 0.5) < 1e-6 && Math.abs(p.propNormalCdf(1.96) - 0.975) < 1e-3);

// ESPN game log parsing (preseason dropped, newest first, made-attempted split).
const log = {
  names: ["minutes", "fieldGoalsMade-fieldGoalsAttempted", "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "totalRebounds", "assists", "blocks", "steals", "turnovers", "points"],
  events: { 1: { gameDate: "2026-11-01T00:00Z", atVs: "vs", opponent: { id: "2", abbreviation: "BOS" } },
    2: { gameDate: "2026-11-03T00:00Z", atVs: "@", opponent: { id: "8", abbreviation: "DET" } }, 3: { gameDate: "2026-10-10T00:00Z", atVs: "vs", opponent: {} } },
  seasonTypes: [{ displayName: "2026-27 Regular Season", categories: [{ events: [{ eventId: "1", stats: ["34", "9-18", "2-5", "11", "8", "1", "2", "3", "24"] },
    { eventId: "2", stats: ["30", "7-15", "1-4", "9", "6", "0", "1", "2", "18"] }] }] },
    { displayName: "2026-27 Preseason", categories: [{ events: [{ eventId: "3", stats: ["20", "1-1", "0-0", "1", "1", "0", "0", "0", "2"] }] }] }],
};
const parsed = p.propParseGamelog(log, "2026-27");
assert.strictEqual(parsed.length, 2);
assert.strictEqual(parsed[0].id, "2");
assert.strictEqual(parsed[0].home, false);
assert.deepStrictEqual([parsed[1].fga, parsed[1].fg3m, parsed[1].fg3a, parsed[1].pts, parsed[1].reb], [18, 2, 5, 24, 11]);
assert.strictEqual(p.propDaysBetween("2026-11-01", "2026-11-03"), 2);

// Saved state merge: newest edit wins, tombstones sync.
const merged = p.propMergeState({ items: [{ id: "a", updatedAt: "2026-11-01T00:00:00Z", line: 1 }], quotes: [] },
  { items: [{ id: "a", updatedAt: "2026-11-02T00:00:00Z", deleted: true }, { id: "b", updatedAt: "2026-11-01T00:00:00Z" }], quotes: [] });
assert.strictEqual(merged.items.length, 2);
assert.ok(merged.items.find((item) => item.id === "a").deleted);
assert.ok(!p.propValidState({ items: [] }));

// Links into the analyzer.
const href = p.propResearchHref({ player: "Nikola Jokić", market: "Points + Rebounds + Assists", line: 50.5, side: "under", odds: -115, book: "Fanatics" });
assert.strictEqual(href, "#betting/props?player=Nikola+Joki%C4%87&market=pra&line=50.5&side=under&odds=-115&book=Fanatics");
const back = p.propParseHrefQuery(href);
assert.deepStrictEqual([back.player, back.market, back.line, back.side, back.odds, back.book], ["Nikola Jokić", "pra", 50.5, "under", -115, "Fanatics"]);
assert.strictEqual(p.propParseHrefQuery("#betting/props?odds=50&line=x").odds, null);

// Recently researched players: newest edit wins, newest first, capped, invalid ids dropped.
{
  const local = { items: [], quotes: [], recent: [{ id: "1", name: "A", updatedAt: "2026-01-02T00:00:00Z" }, { id: "2", name: "B", updatedAt: "2026-01-01T00:00:00Z" }] };
  const remote = { items: [], quotes: [], recent: [{ id: "2", name: "B", updatedAt: "2026-01-03T00:00:00Z" }] };
  assert.deepStrictEqual(p.propMergeState(local, remote).recent.map((item) => item.id), ["2", "1"]);
  assert.deepStrictEqual(p.propNormalizeState({ items: [], quotes: [] }).recent, []);
  assert.deepStrictEqual(p.propNormalizeState({ items: [], quotes: [], recent: [{ id: "x", updatedAt: "2026-01-01" }] }).recent, []);
  const many = { items: [], quotes: [], recent: Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: "N", updatedAt: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z` })) };
  assert.strictEqual(p.propMergeState(many, { items: [], quotes: [] }).recent.length, p.propRecentLimit);
}
// Settings: newer copy wins; invalid book names are dropped.
{
  const a = { items: [], quotes: [], settings: { preferredBook: "DraftKings", updatedAt: "2026-01-02T00:00:00Z" } };
  const b = { items: [], quotes: [], settings: { preferredBook: "Fanatics", updatedAt: "2026-01-01T00:00:00Z" } };
  assert.strictEqual(p.propMergeState(a, b).settings.preferredBook, "DraftKings");
  assert.strictEqual(p.propMergeState(b, a).settings.preferredBook, "DraftKings");
  assert.deepStrictEqual(p.propMergeState({ items: [], quotes: [] }, { items: [], quotes: [] }).settings, {});
  assert.deepStrictEqual(p.propNormalizeState({ items: [], quotes: [], settings: { preferredBook: 5, updatedAt: "x" } }).settings, { updatedAt: "x" });
}
console.log("prop-data tests passed");
