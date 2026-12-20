// Unit tests for the pure helpers in motorsports-viz.js. Run: node tests/motorsports-viz.test.js
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const V = require('../src/motorsports/motorsports-viz.js');

// Compact rounds: race winners, sports-car class winners, and rounds still to run.
const rounds = V.msCompactRounds([
  { round: 1, name: 'A', results: [{ driver: 'Lando Norris', team: 'McLaren' }] },
  { round: 2, name: 'B', winners: { GTP: { team: '#7 Porsche Penske Motorsport' }, GTD: { team: 'Other' } } },
  { round: 3, name: 'C', results: [] },
]);
assert.deepStrictEqual(rounds.map((r) => r.done), [true, true, false]);
assert.strictEqual(rounds[1].winner, '#7 Porsche Penske Motorsport');

// Colour keys: F1 by team, NASCAR/MotoGP by make, sports cars by the make in the team name.
assert.strictEqual(V.msWinKey('f1', { done: true, team: 'Mercedes', make: '' }), 'Mercedes');
assert.strictEqual(V.msWinKey('nascar', { done: true, team: '23XI Racing', make: 'Toyota' }), 'Toyota');
assert.strictEqual(V.msWinKey('imsa', rounds[1]), 'Porsche');
assert.strictEqual(V.msWinKey('imsa', { done: false }), '');

// Wins by key, most first.
assert.deepStrictEqual(V.msWinsBy('nascar', [{ done: true, make: 'Ford' }, { done: true, make: 'Toyota' }, { done: true, make: 'Ford' }, { done: false }]),
  [{ key: 'Ford', wins: 2 }, { key: 'Toyota', wins: 1 }]);

// Points race: cumulative race + sprint points per finished round.
const race = V.msPointsRace([
  { round: 1, results: [{ driver: 'A', team: 'X', points: 25 }, { driver: 'B', team: 'Y', points: 18 }], sprint: [{ driver: 'B', points: 8 }] },
  { round: 2, results: [{ driver: 'B', team: 'Y', points: 25 }, { driver: 'A', team: 'X', points: 18 }] },
  { round: 3, results: [] },
], ['A', 'B']);
assert.deepStrictEqual(race.rounds, [1, 2]);
assert.deepStrictEqual(race.lines, [{ name: 'A', team: 'X', points: [25, 43] }, { name: 'B', team: 'Y', points: [26, 51] }]);

// The real F1 and MotoGP files: the sums match the published standings.
for (const id of ['f1', 'motogp']) {
  const file = path.join(__dirname, '..', 'data', 'motorsports', `${id}.json`);
  if (!fs.existsSync(file)) continue;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const group = data.series ? data.series[0] : data;
  const top = group.standings[0].rows.slice(0, 5);
  const lines = V.msPointsRace(group.rounds, top.map((row) => row.name)).lines;
  top.forEach((row, index) => assert.strictEqual(lines[index].points.at(-1), row.points, `${id} ${row.name}`));
}

// Labels keep their gap and stay inside the plot.
const spread = V.msSpreadLabels([100, 102, 104, 300], 20, 10, 290);
assert.ok(spread[1] - spread[0] >= 20 && spread[2] - spread[1] >= 20 && spread[3] <= 290, spread);

// Text on tiles: dark on light colours, white on dark ones.
assert.strictEqual(V.msInkOn('#27f4d2'), '#0b0f17');
assert.strictEqual(V.msInkOn('#1d4f9c'), '#ffffff');

console.log('motorsports-viz tests passed');
