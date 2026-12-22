const test = require("node:test");
const assert = require("node:assert/strict");
const { lineupSelection } = require("../src/sports/lineups.js");
const { laneSamples, bowlingStrikeChain } = require("../src/bowling/lane-replay.js");
const summary = require("./fixtures/espn-games/nba-summary.json");
const roster = Array.from({ length: 7 }, (_, i) => ({ athlete: { id: String(i + 1), jersey: String(10 + i) } }));
const date = "2026-11-10T01:00Z";
const ids = (rows) => rows.map((r) => r.athlete.id);
test("NBA box scores identify the starters independently of roster order", () => {
  for (const team of summary.boxscore.players) {
    const rows = team.statistics[0].athletes.slice().reverse();
    const result = lineupSelection(rows, [], date);
    assert.equal(result.confirmed, true);
    assert.equal(result.five.length, 5);
    assert.deepEqual(ids(result.five), ids(rows.filter((r) => r.starter)));
    assert.equal(result.bench.length, rows.length - 5);
  }
});
test("Projections combine roster and partial box score, exclude out and DNP players, and never use later games", () => {
  const rows = [...roster, { athlete: { id: "1" }, starter: true }, { athlete: { id: "2" }, didNotPlay: true }];
  const games = [
    { date: "2026-11-08", starters: [2, 3, 4, 5, 6] },
    { date: "2026-11-09", starters: [1, 3, 4, 5, 7] },
    { date, starters: [1, 2, 3, 4, 5] },
  ];
  const result = lineupSelection(rows, games, date, new Set(["3"]));
  assert.equal(result.confirmed, false);
  assert.equal(result.through, "2026-11-09");
  assert.deepEqual(ids(result.five), ["1", "4", "5", "7", "6"]);
  assert.equal(result.five[0].athlete.jersey, "10");
  assert.deepEqual(ids(result.bench), ["2", "3"]);
});
test("Stale, future, missing, or contradictory data can't invent a starting five", () => {
  for (const games of [
    null,
    [
      null,
      {},
      { date: "2026-09-01", starters: [1, 2, 3, 4, 5] },
      { date: "2026-11-11", starters: [1, 2, 3, 4, 5] },
    ],
    [{ date: "2026-11-08", starters: [1, 2, 3, 4, 4] }],
  ]) {
    const result = lineupSelection(roster, games, date);
    assert.equal(result.confirmed, false);
    assert.equal(result.five.length, 0);
    assert.equal(result.bench.length, 7);
  }
  assert.equal(
    lineupSelection(
      roster.map((r) => ({ ...r, starter: true })),
      [],
      date,
    ).five.length,
    0,
  );
});
test("Projections use only the five most recent games", () => {
  const games = Array.from({ length: 6 }, (_, i) => ({
    date: "2026-11-0" + (1 + i),
    starters: i ? [1, 2, 3, 4] : [1, 2, 3, 4, 5],
  }));
  assert.equal(lineupSelection(roster, games, date).five.length, 0);
});
test("Lane replay interpolates across measured boards and stops at the final recorded distance", () => {
  const ball = { laydown: 24, arrows: 16, breakpoint: 8, distance: 45 };
  assert.deepEqual(laneSamples(ball, 2 / 3), [
    [24, 0],
    [16, 15],
    [12, 30],
  ]);
  assert.deepEqual(laneSamples(ball, 2), [
    [24, 0],
    [16, 15],
    [8, 45],
  ]);
  assert.deepEqual(laneSamples({ ...ball, distance: null }, 1), [
    [24, 0],
    [16, 15],
  ]);
  assert.deepEqual(laneSamples({}, 1), []);
});
test("Only a fresh rack counts towards a strike streak", () => {
  const strike = { fresh: true, mask: 0 };
  assert.equal(bowlingStrikeChain([strike, strike, strike]), 3);
  assert.equal(bowlingStrikeChain([strike, { fresh: true, mask: 512 }, { fresh: false, mask: 0 }]), 0);
  assert.equal(bowlingStrikeChain([strike, { fresh: false, mask: 0 }, strike]), 1);
});

test("Live polls keep unfinished replays in the same game and release them at End or on a switch", () => {
  const { sgcKeepReplay } = require("../src/sports/sports-gamecenter.js");
  const slider = { valueAsNumber: 4, max: "187" };
  assert.equal(sgcKeepReplay("401910086", 401910086, slider), true);
  assert.equal(sgcKeepReplay("401910086", "401910086", { ...slider, valueAsNumber: 0 }), true);
  assert.equal(sgcKeepReplay("401910086", "401910086", { ...slider, valueAsNumber: 187 }), false);
  assert.equal(sgcKeepReplay("401910086", "401910087", slider), false);
  assert.equal(sgcKeepReplay("401910086", "401910086", null), false);
});
