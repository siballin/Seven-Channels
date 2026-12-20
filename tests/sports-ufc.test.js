// Unit tests for the pure helpers in sports-ufc.js against real ESPN UFC scoreboards. Run: node tests/sports-ufc.test.js
const assert = require('assert');
const U = require('../src/sports/sports-ufc.js');
const results = require('./fixtures/espn-games/ufc-results.json');
const upcoming = require('./fixtures/espn-games/ufc-scoreboard.json');

assert.deepStrictEqual(U.ufcRecord('24-6-0'), { w: 24, l: 6, d: 0, text: '24-6-0' });
assert.strictEqual(U.ufcRecord(''), null);

// Judges' cards.
const cards = (a, b) => [{ linescores: [{ linescores: a.map((value) => ({ value })) }] }, { linescores: [{ linescores: b.map((value) => ({ value })) }] }];
assert.strictEqual(U.ufcScorecards(cards([30, 30, 29], [27, 27, 28])).verdict, 'Unanimous');
assert.strictEqual(U.ufcScorecards(cards([29, 28, 28], [28, 29, 30])).verdict, 'Split');
assert.strictEqual(U.ufcScorecards(cards([29, 29, 28], [28, 28, 28])).verdict, 'Majority');
assert.strictEqual(U.ufcScorecards(cards([29, 28, 28], [28, 28, 28])).verdict, 'Majority draw');
assert.strictEqual(U.ufcScorecards(cards([29, 28, 28], [28, 29, 28])).verdict, 'Split draw');
assert.strictEqual(U.ufcScorecards(cards([], [])), null);

// A finished event: main event first, winners, methods, rounds and times.
const ufc334 = U.ufcCard(results.events.find((event) => /334/.test(event.name)));
assert.strictEqual(ufc334.fights[0].billing, 'Main event');
assert.strictEqual(ufc334.fights[1].billing, 'Co-main event');
assert.deepStrictEqual(ufc334.fights[0].fighters.map((fighter) => [fighter.name, fighter.winner]), [['Ciryl Gane', true], ['Josh Hokit', false]]);
assert.strictEqual(ufc334.fights[0].method, 'Decision (unanimous)');
assert.deepStrictEqual([ufc334.fights[0].endRound, ufc334.fights[0].endTime], [5, '5:00']);
const harrison = ufc334.fights.find((fight) => fight.fighters.some((fighter) => fighter.name === 'Kayla Harrison'));
assert.deepStrictEqual([harrison.method, harrison.endRound, harrison.endTime, harrison.scorecards], ['Submission', 4, '1:29', null]);
const draw = ufc334.fights.find((fight) => fight.done && !fight.fighters.some((fighter) => fighter.winner));
assert.strictEqual(draw.method, 'Draw (majority)');
const fightNight = U.ufcCard(results.events.find((event) => /Proch/.test(event.name)));
assert.strictEqual(fightNight.fights[0].method, 'KO/TKO');
assert.ok(results.events.every((event) => U.ufcCard(event).fights.every((fight) => fight.done && fight.method)));

// An upcoming event: no results, records and countries, the headliners first.
const next = U.ufcCard(upcoming.events[0]);
assert.deepStrictEqual(next.fights[0].fighters.map((fighter) => fighter.name), ['Israel Adesanya', 'Roman Kopylov']);
assert.ok(next.fights.every((fight) => !fight.done && fight.method === '' && fight.fighters.every((fighter) => fighter.record && fighter.country)));
assert.strictEqual(next.fights[0].rounds, 5);

// Calendar and scoreboard dates.
const calendar = U.ufcCalendar(upcoming, Date.parse('2026-12-04T12:00:00Z'));
assert.strictEqual(calendar.past[0].label, 'UFC Fight Night: Procházka vs. Stirling');
assert.strictEqual(calendar.upcoming[0].label, 'UFC Fight Night: Adesanya vs Kopylov');
assert.strictEqual(U.ufcDates('2026-11-15T01:00Z'), '20261114-20261115');
console.log('sports-ufc tests passed');
