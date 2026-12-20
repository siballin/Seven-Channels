// Unit tests for the pure helpers in sports-home.js. Run: node tests/sports-home.test.js
const assert = require('assert');
const S = require('../src/sports/sports-home.js');

const team = (id, abbr, score, record, extra = {}) => ({ homeAway: extra.homeAway || 'home', score, winner: extra.winner, team: { id, abbreviation: abbr }, records: [{ type: 'total', summary: record }] });
const game = (id, state, away, home, extra = {}) => ({ id, date: extra.date || '2026-12-05T00:00:00Z',
  competitions: [{ status: { type: { state, shortDetail: extra.detail || '', name: extra.name || '', completed: state === 'post' } }, competitors: [{ ...home, homeAway: 'home' }, { ...away, homeAway: 'away' }], situation: extra.situation }] });

// Teams come back away, home.
const g1 = game('1', 'in', team('1', 'BOS', 80, '10-2'), team('2', 'NY', 78, '9-3'));
assert.deepStrictEqual(S.shTeams(g1).map((t) => t.team.abbreviation), ['BOS', 'NY']);
assert.strictEqual(S.shRecord(S.shTeams(g1)[0]), '10-2');
assert.deepStrictEqual(S.shState(game('x', 'pre', team('1', 'A'), team('2', 'B'), { name: 'STATUS_POSTPONED', detail: 'Postponed' })).special, 'Postponed');

// Featured: followed live > followed other > close live game > next up > latest final.
const blowout = game('2', 'in', team('3', 'LAL', 110, '5-8'), team('4', 'GS', 80, '6-7'));
const close = game('3', 'in', team('5', 'DEN', 99, '8-4'), team('6', 'OKC', 98, '11-1'));
const later = game('4', 'pre', team('7', 'MIA', null, '7-6'), team('8', 'CHI', null, '4-9'), { date: '2026-12-05T03:00:00Z' });
const sooner = game('5', 'pre', team('9', 'PHX', null, '7-6'), team('10', 'SAC', null, '4-9'), { date: '2026-12-05T01:00:00Z' });
const final = game('6', 'post', team('11', 'MIL', 100, '7-6'), team('12', 'IND', 90, '4-9'));
const postponed = game('7', 'pre', team('13', 'X', null, ''), team('14', 'Y', null, ''), { name: 'STATUS_POSTPONED' });
assert.strictEqual(S.shPickFeatured([blowout, close, later, final]).id, '3');                          // closest live game
assert.strictEqual(S.shPickFeatured([blowout, close], (id) => id === '3').id, '2');                     // your team's live game
assert.strictEqual(S.shPickFeatured([close, later], (id) => id === '7').id, '3');                       // any live game beats your team's later game
assert.strictEqual(S.shPickFeatured([later, sooner, final]).id, '5');                                   // soonest pregame
assert.strictEqual(S.shPickFeatured([later, sooner, final], (id) => id === '7').id, '4');                 // your team's game first among pregames
assert.strictEqual(S.shPickFeatured([final, postponed]).id, '6');                                       // postponed games are never featured
assert.strictEqual(S.shPickFeatured([]), null);

// Form from a team schedule.
const sched = { events: [
  { date: '2026-11-03', competitions: [{ status: { type: { completed: true } }, competitors: [{ team: { id: '1' }, winner: true, score: { value: 110 }, homeAway: 'home' }, { team: { id: '2', abbreviation: 'NY' }, score: { value: 100 } }] }] },
  { date: '2026-11-01', competitions: [{ status: { type: { completed: true } }, competitors: [{ team: { id: '1' }, winner: false, score: { value: 95 } }, { team: { id: '3', abbreviation: 'MIA' }, winner: true, score: { value: 99 } }] }] },
  { date: '2026-11-05', competitions: [{ status: { type: { completed: true } }, competitors: [{ team: { id: '1' }, score: '2' }, { team: { id: '4', abbreviation: 'ARS' }, score: '2' }] }] },
  { date: '2026-12-09T00:00:00Z', competitions: [{ status: { type: { completed: false } }, competitors: [{ team: { id: '1' } }, { team: { id: '5', abbreviation: 'LAL' } }] }] },
] };
assert.deepStrictEqual(S.shForm(sched, '1').map((g) => `${g.result} ${g.score} ${g.opp}`), ['L 95–99 MIA', 'W 110–100 NY', 'D 2–2 ARS']);
assert.strictEqual(S.shForm(sched, '1', 2).length, 2);
assert.strictEqual(S.shNextGame(sched, '1', Date.parse('2026-12-01')).date, '2026-12-09T00:00:00Z');
assert.strictEqual(S.shNextGame(sched, '1', Date.parse('2026-12-20')), null);

// Countdown.
const now = Date.parse('2026-12-04T10:00:00Z');
assert.strictEqual(S.shCountdown('2026-12-06T12:30:00Z', now), '2d 2h');
assert.strictEqual(S.shCountdown('2026-12-04T13:05:00Z', now), '3h 5m');
assert.strictEqual(S.shCountdown('2026-12-04T10:00:30Z', now), '1m');
assert.strictEqual(S.shCountdown('2026-12-04T09:00:00Z', now), null);

// Win probability: live situation first, then the summary's last value, else none.
assert.deepStrictEqual(S.shWinProbability(game('1', 'in', team('1', 'A'), team('2', 'B'), { situation: { lastPlay: { probability: { homeWinPercentage: 0.62 } } } })), { home: 0.62, source: 'live' });
assert.deepStrictEqual(S.shWinProbability(g1, { winprobability: [{ homeWinPercentage: 0.4 }, { homeWinPercentage: 0.55 }] }), { home: 0.55, source: 'summary' });
assert.strictEqual(S.shWinProbability(g1, {}), null);

// F1 rounds.
const f1 = { rounds: [{ round: 1, start: '2026-03-08T04:00:00Z', results: [{ driver: 'A' }] }, { round: 2, start: '2026-12-06T13:00:00Z', results: [] }, { round: 3, start: '2026-12-20T13:00:00Z' }] };
const rounds = S.shF1Rounds(f1, Date.parse('2026-12-04'));
assert.deepStrictEqual([rounds.next.round, rounds.last.round, rounds.total], [2, 1, 3]);
assert.strictEqual(S.shF1Rounds(f1, Date.parse('2027-01-01')).next, null);
console.log('sports-home tests passed');
