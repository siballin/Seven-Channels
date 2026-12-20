// Unit tests for the pure helpers in sports-standings.js, against real ESPN standings and game logs in
// tests/fixtures/espn-games and tests/fixtures/espn-soccer. Run: node tests/sports-standings.test.js
const assert = require('assert');
const S = require('../src/sports/sports-standings.js');
const fixture = (name) => require(`./fixtures/espn-games/${name}.json`);
const abbr = (entry) => entry.team.abbreviation;
const groupsOf = (league) => S.stGroups(fixture(`${league}-standings`), league);
const conferenceOf = (groups, index = 0) => groups.filter((group) => group.conference)[index];
const divisionsOf = (groups, conference) => groups.filter((group) => group.parent === conference.short);

// Groups: NBA conferences only; NFL, MLB and NHL conferences plus their divisions.
const nba = groupsOf('nba');
assert.deepStrictEqual(nba.map((group) => [group.conference, group.entries.length]), [[true, 15], [true, 15]]);
const nfl = groupsOf('nfl');
assert.strictEqual(nfl.filter((group) => group.conference).length, 2);
assert.strictEqual(nfl.filter((group) => group.parent).length, 8);
assert.ok(nfl.filter((group) => group.parent).every((group) => group.entries.length === 4));
const mlb = groupsOf('mlb');
const nhl = groupsOf('nhl');
assert.strictEqual(nhl.filter((group) => group.parent).length, 4);

// Entries: numbers, records and labels.
const mil = nba.flatMap((group) => group.entries).find((entry) => abbr(entry) === 'MIL');
assert.deepStrictEqual([mil.w, mil.l, mil.gp, mil.seed, mil.streak, mil.l10, mil.home, mil.overall], [5, 18, 23, 15, 'W3', '4-6', '4-9', '5-18']);
assert.ok(Math.abs(mil.diff - (-201 / 23)) < 1e-9);
const ott = nhl.flatMap((group) => group.entries).find((entry) => abbr(entry) === 'OTT');
assert.deepStrictEqual([ott.w, ott.l, ott.t, ott.points, ott.gp, ott.l10], [18, 9, 3, 39, 30, '6-3-1']);
assert.ok(Math.abs(ott.pct - 39 / 60) < 1e-9); // points share
const nyy = mlb.flatMap((group) => group.entries).find((entry) => abbr(entry) === 'NYY');
assert.strictEqual(nyy.clinch, 'y');

// Zones and cut lines.
const east = conferenceOf(nba);
const nbaZones = S.stZones('nba', east);
assert.strictEqual([...nbaZones.zones.values()].filter((zone) => zone.zone === 'playoff').length, 6);
assert.strictEqual([...nbaZones.zones.values()].filter((zone) => zone.zone === 'playin').length, 4);
assert.deepStrictEqual([...nbaZones.cuts].map((id) => abbr(east.entries.find((entry) => entry.id === id))),
  [6, 10].map((seed) => abbr(east.entries.find((entry) => entry.seed === seed))));
const afc = conferenceOf(nfl);
const nflZones = S.stZones('nfl', afc, divisionsOf(nfl, afc));
assert.strictEqual(nflZones.zones.get(afc.entries.find((entry) => entry.seed === 1).id).zone, 'bye');
assert.strictEqual(nflZones.zones.size, 7);
// NHL: division top three plus two wild cards = 8, every division's top three are in.
const eastNhl = conferenceOf(nhl);
const nhlDivisions = divisionsOf(nhl, eastNhl);
const nhlZones = S.stZones('nhl', eastNhl, nhlDivisions);
assert.strictEqual(nhlZones.zones.size, 8);
for (const division of nhlDivisions) {
  for (const entry of S.stSorted(division.entries).slice(0, 3)) assert.strictEqual(nhlZones.zones.get(entry.id).zone, 'playoff');
}
assert.strictEqual([...nhlZones.zones.values()].filter((zone) => zone.zone === 'wild').length, 2);
assert.strictEqual(S.stZones('nhl', eastNhl).zones.size, 0); // no divisions, no guessing
// Soccer: ESPN's notes, with a cut line where the zone changes.
const epl = S.stGroups(require('./fixtures/espn-soccer/eng1-standings.json'), 'epl');
const eplZones = S.stZones('epl', epl[0]);
assert.ok(eplZones.zones.size > 0 && [...eplZones.zones.values()].every((zone) => zone.label && zone.color));
assert.ok(eplZones.cuts.size >= 1);

// Brackets.
const nbaBracket = S.stBracket('nba', east);
assert.deepStrictEqual(nbaBracket.rounds[0].map((pair) => [pair.top.seed, pair.bottom ? pair.bottom.seed : null]), [[1, null], [4, 5], [3, 6], [2, null]]);
assert.deepStrictEqual(nbaBracket.playIn.map((pair) => [pair.top.seed, pair.bottom.seed]), [[7, 8], [9, 10]]);
const nflBracket = S.stBracket('nfl', afc);
assert.deepStrictEqual(nflBracket.byes.map((entry) => entry.seed), [1]);
assert.deepStrictEqual(nflBracket.rounds[0].map((pair) => [pair.top.seed, pair.bottom.seed]), [[2, 7], [3, 6], [4, 5]]);
const mlbBracket = S.stBracket('mlb', conferenceOf(mlb));
assert.deepStrictEqual(mlbBracket.byes.map((entry) => entry.seed), [1, 2]);
assert.deepStrictEqual(mlbBracket.rounds[0].map((pair) => [pair.top.seed, pair.bottom.seed]), [[3, 6], [4, 5]]);
// NHL: the better division winner plays the second wild card; 2 v 3 inside each division.
const nhlBracket = S.stBracket('nhl', eastNhl, nhlDivisions);
assert.strictEqual(nhlBracket.rounds[0].length, 4);
const qualifiers = S.stNhlQualifiers(eastNhl, nhlDivisions);
const winners = [...qualifiers.top.values()].map((list) => list[0]).sort((a, b) => a.seed - b.seed);
assert.strictEqual(nhlBracket.rounds[0][0].top.id, winners[0].id);
assert.strictEqual(nhlBracket.rounds[0][0].bottom.id, qualifiers.wild[1].id);
assert.strictEqual(nhlBracket.rounds[0][2].bottom.id, qualifiers.wild[0].id);
assert.strictEqual(S.stBracket('nhl', eastNhl, []), null);
assert.strictEqual(S.stBracket('nba', { entries: east.entries.map((entry) => ({ ...entry, seed: null })) }), null);

// Power index: deterministic, ranked, and the best team on both measures comes first.
const everyone = nba.flatMap((group) => group.entries);
const power = S.stPowerIndex(everyone);
assert.strictEqual(power.length, 30);
assert.deepStrictEqual(power.map((item) => item.rank), Array.from({ length: 30 }, (_, index) => index + 1));
assert.deepStrictEqual(S.stPowerIndex(everyone).map((item) => item.entry.id), power.map((item) => item.entry.id));
const made = [{ id: 'a', gp: 10, pct: 0.8, diff: 8, team: {} }, { id: 'b', gp: 10, pct: 0.5, diff: 0, team: {} }, { id: 'c', gp: 10, pct: 0.2, diff: -8, team: {} }];
const madePower = S.stPowerIndex(made);
assert.deepStrictEqual(madePower.map((item) => item.entry.id), ['a', 'b', 'c']);
assert.strictEqual(madePower[1].score, 50); // league average
assert.ok(Math.abs(madePower[0].score + madePower[2].score - 100) < 1e-9);
assert.deepStrictEqual(S.stPowerIndex([made[0]]), []);

// Movement and snapshots across days.
assert.deepStrictEqual([...S.stMovement({ a: 3, b: 1 }, [['a', 1], ['b', 2], ['c', 3]])], [['a', 2], ['b', -1], ['c', null]]);
assert.deepStrictEqual([...S.stMovement(null, [['a', 1]])], [['a', null]]);
let roll = S.stRollSnapshot({}, 'nba:East', { a: 1 }, '2026-12-03');
assert.strictEqual(roll.previous, null);
roll = S.stRollSnapshot(roll.store, 'nba:East', { a: 2 }, '2026-12-03'); // same day: still nothing to compare
assert.strictEqual(roll.previous, null);
roll = S.stRollSnapshot(roll.store, 'nba:East', { a: 4 }, '2026-12-04');
assert.deepStrictEqual(roll.previous, { a: 2 }); // the last ranks from the earlier day
roll = S.stRollSnapshot(roll.store, 'nba:East', { a: 5 }, '2026-12-04');
assert.deepStrictEqual(roll.previous, { a: 2 });

// Clinch labels.
assert.strictEqual(S.stClinchLabel('mlb', 'y'), 'Clinched wild card');
assert.strictEqual(S.stClinchLabel('nba', 'q'), 'Clinch status from ESPN');
assert.strictEqual(S.stClinchLabel('nba', ''), '');

// Game logs: newest first, ten games, and the headline stat for the sparkline.
const nflLog = S.stGamelog(fixture('nfl-gamelog'));
assert.strictEqual(nflLog.games.length, 10);
assert.ok(nflLog.games.every((game, index) => index === 0 || game.date <= nflLog.games[index - 1].date));
assert.strictEqual(S.stHeadlineStat(nflLog, 'nfl').name, 'passingYards');
const nhlLog = S.stGamelog(fixture('nhl-gamelog'), 5);
assert.strictEqual(nhlLog.games.length, 5);
assert.strictEqual(S.stHeadlineStat(nhlLog, 'nhl').name, 'points');
assert.deepStrictEqual(S.stGamelog({}), { labels: [], names: [], season: '', games: [] });
console.log('sports-standings tests passed');
