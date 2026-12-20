// Unit tests for the pure helpers in live-viz.js. Run: node tests/live-viz.test.js
const assert = require('assert');
const V = require('../src/live/live-viz.js');

const e = (id, date, artist, rating, price, currency = 'USD') => ({ id, date, artist: { name: artist }, rating, price, currency });
const entries = [
  e('a', '2025-03-04', 'Mitski', 9, 80), e('b', '2025-03-20', 'XG', 7, 120), e('c', '2025-11-01', 'Mitski', 10, null),
  e('d', '2026-01-10', 'Bon Iver', null, 60, 'GBP'), e('e', '2026-02-02', 'Bon Iver', 8, 20, 'USD'), e('f', '2026-02-09', 'Bon Iver', 6, 50, 'GBP'), e('x', 'bad', 'Nobody', 5, 1),
];

// Years newest first; months hold that month's shows; spend in the year's main currency; average of rated shows.
const years = V.liveYearStats(entries);
assert.deepStrictEqual(years.map((y) => [y.year, y.shows]), [['2026', 3], ['2025', 3]]);
assert.strictEqual(years[1].months[2].length, 2);
assert.strictEqual(years[1].months[10].length, 1);
assert.deepStrictEqual(years[1].spent, { amount: 200, currency: 'USD', mixed: false });
assert.strictEqual(years[1].average, 8.7);
assert.deepStrictEqual(years[0].spent, { amount: 110, currency: 'GBP', mixed: true });
assert.strictEqual(years[0].average, 7);

// Top artists by shows, then rating.
assert.deepStrictEqual(V.liveTopArtists(entries).map((a) => [a.name, a.shows, a.average]),
  [['Bon Iver', 3, 7], ['Mitski', 2, 9.5], ['XG', 1, 7], ['Nobody', 1, 5]]);
assert.strictEqual(V.liveTopArtists(entries, 2).length, 2);

console.log('live-viz tests passed');
