// Unit tests for the pure helpers in sports-viz.js. Run: node tests/sports-viz.test.js
const assert = require('assert');
const V = require('../src/sports/sports-viz.js');

const side = (homeAway, color, linescores, alternateColor) => ({ homeAway, team: { color, alternateColor }, linescores });

// Away comes first whatever order the feed uses.
assert.deepStrictEqual(V.svOrdered([side('home'), side('away')]).map((t) => t.homeAway), ['away', 'home']);

// Periods from linescores; bad or missing values count as 0 so both teams line up.
assert.deepStrictEqual(V.svPeriods(side('away', '', [{ value: 24 }, { displayValue: '27' }, { value: 'x' }, {}])), [24, 27, 0, 0]);
assert.deepStrictEqual(V.svPeriods({}), []);

// Labels: quarters then OT, hockey periods then OT, halves, innings stay numbers, unknown leagues get numbers.
assert.deepStrictEqual(V.svPeriodLabels(6, 'nba'), ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'OT2']);
assert.deepStrictEqual(V.svPeriodLabels(4, 'nhl'), ['1', '2', '3', 'OT']);
assert.deepStrictEqual(V.svPeriodLabels(3, 'cbb'), ['H1', 'H2', 'OT']);
assert.deepStrictEqual(V.svPeriodLabels(10, 'mlb').slice(-2), ['9', '10']);
assert.deepStrictEqual(V.svPeriodLabels(2), ['1', '2']);

// Team colours: hex from the feed; the home side takes its alternate when the two look alike.
assert.deepStrictEqual(V.svTeamColors(side('away', '1d428a'), side('home', '007a33')), ['#1d428a', '#007a33']);
assert.deepStrictEqual(V.svTeamColors(side('away', '1d428a'), side('home', '1d4289', [], 'ffc72c')), ['#1d428a', '#ffc72c']);
// No usable colour: neutral fallbacks.
assert.deepStrictEqual(V.svTeamColors(side('away', 'zz'), side('home', null)), ['#6b7385', '#a3abbd']);

console.log('sports-viz tests passed');
