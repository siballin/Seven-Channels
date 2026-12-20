// Unit tests for the pure helpers in motorsports-f1.js against the real 2026 F1 data. Run: node tests/motorsports-f1.test.js
const assert = require('assert');
const F = require('../src/motorsports/motorsports-f1.js');
const data = require('../data/motorsports/f1.json');

const rows = [
  { pos: 1, driver: 'Andrea Kimi Antonelli', code: 'ANT', team: 'Mercedes', grid: 2, status: 'Finished' },
  { pos: 2, driver: 'George Russell', code: 'RUS', team: 'Mercedes', grid: 1, status: 'Finished' },
  { pos: 3, driver: 'Max Verstappen', code: 'VER', team: 'Red Bull', grid: 9, status: 'Lapped' },
  { pos: 4, driver: 'Lando Norris', code: 'NOR', team: 'McLaren', grid: 0, status: 'Finished' },
  { pos: 5, driver: 'Fernando Alonso', team: 'Aston Martin', grid: 3, status: 'Retired' },
  { pos: 6, driver: 'Lance Stroll', team: 'Aston Martin', grid: 4, status: 'Did not start' },
];
const changes = F.f1Changes(rows);
assert.deepStrictEqual(changes.map((row) => row.delta), [1, -1, 6, null, null, null]); // pit-lane start and retirements have no delta
assert.deepStrictEqual(changes.map((row) => row.classified), [true, true, true, true, false, false]);
assert.strictEqual(changes[4].code, 'ALO'); // code from the surname when the data has none
assert.deepStrictEqual(F.f1Grid(rows).map((row) => row.grid), [1, 2, 3, 4, 9, 0]); // pit lane last
assert.deepStrictEqual([F.f1Movers(rows).gainer.code, F.f1Movers(rows).loser.code], ['VER', 'RUS']);
assert.deepStrictEqual(F.f1Movers([rows[0]]), { gainer: { ...changes[0] }, loser: null });
assert.deepStrictEqual(F.f1Movers([]), { gainer: null, loser: null });

// Every team in the real data has a color, and every finished round's grid covers each car once.
const teams = new Set(data.rounds.flatMap((round) => (round.results || []).map((row) => row.team)));
for (const team of teams) assert.notStrictEqual(F.f1Color(team), '#8a93a6', `no color for ${team}`);
for (const round of data.rounds.filter((item) => item.results?.length)) {
  const grid = F.f1Grid(round.results);
  assert.strictEqual(grid.length, round.results.length);
  const slots = grid.filter((row) => row.grid).map((row) => row.grid);
  assert.strictEqual(new Set(slots).size, slots.length, `duplicate grid slot in ${round.name}`);
}
console.log('motorsports-f1 tests passed');
