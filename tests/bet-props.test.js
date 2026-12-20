// Unit tests for the pure parts of bet-props.js and bet-matchups.js. Run: node tests/bet-props.test.js
const assert = require('assert');
Object.assign(global, require('../src/betting/prop-data.js'));
const P = require('../src/betting/bet-props.js');
const M = require('../src/betting/bet-matchups.js');

const slate = {
  generatedAt: '2026-12-04T10:00:00Z',
  games: [{ id: 'g1', date: '2026-12-05T00:30:00Z', home: { id: '13', abbr: 'LAL', name: 'Lakers' }, away: { id: '9', abbr: 'GS', name: 'Warriors' } }],
  columns: ['date', 'opp', 'home', 'starter', 'min', 'pts', 'reb', 'ast', 'fg3m', 'fg3a', 'fga', 'stl', 'blk', 'tov'],
  players: [
    { id: '1', name: 'Hómer Star', pos: 'F', team: '13', lines: [
      ['2026-11-20', 'GS', 1, 1, 34, 30, 8, 5, 2, 6, 20, 1, 1, 3],
      ['2026-11-21', 'BOS', 0, 1, 33, 20, 7, 6, 1, 5, 18, 0, 0, 2], // back-to-back
      ['2026-11-24', 'DEN', 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],   // DNP (0 min) dropped
      ['2026-11-25', 'NY', 1, 1, 36, 25, 9, 7, 3, 7, 19, 2, 0, 4],
      ['2026-11-27', 'MIA', 0, 0, 30, 26, 6, 4, 2, 6, 17, 1, 1, 1],
    ] },
    { id: '2', name: 'Off Slate', pos: 'G', team: '99', lines: [['2026-11-20', 'GS', 1, 1, 30, 10, 1, 1, 0, 1, 8, 0, 0, 1]] },
  ],
};

const players = P.btpSlatePlayers(slate);
const star = players[0];
assert.strictEqual(star.games.length, 4);
assert.deepStrictEqual(star.games.map((game) => game.day), ['2026-11-27', '2026-11-25', '2026-11-21', '2026-11-20']);
assert.deepStrictEqual(star.games.map((game) => game.rest), [1, 3, 0, null]);
assert.strictEqual(star.slot.home, true);
assert.strictEqual(star.slot.opp.abbr, 'GS');
assert.strictEqual(players[1].slot, null);

// Windows: venue and head-to-head.
assert.strictEqual(P.btpWindowGames(star.games, 'l5').length, 4);
assert.deepStrictEqual(P.btpWindowGames(star.games, 'l10', { venue: 'away' }).map((game) => game.opp), ['MIA', 'BOS']);
assert.deepStrictEqual(P.btpWindowGames(star.games, 'h2h', { opp: 'GS' }).map((game) => game.day), ['2026-11-20']);

// Live line: most quoted line, best price there, the preferred book's price.
const quotes = [
  { side: 'over', line: 24.5, price: -110, book: 'draftkings', bookTitle: 'DraftKings' },
  { side: 'over', line: 24.5, price: -105, book: 'fanduel', bookTitle: 'FanDuel' },
  { side: 'over', line: 24.5, price: -120, book: 'fanatics', bookTitle: 'Fanatics' },
  { side: 'over', line: 25.5, price: 100, book: 'betmgm', bookTitle: 'BetMGM' },
  { side: 'under', line: 24.5, price: -115, book: 'fanduel', bookTitle: 'FanDuel' },
];
assert.deepStrictEqual(P.btpLiveLine(quotes, 'over'), { line: 24.5, price: -105, book: 'FanDuel', preferred: -120, books: 3 });
assert.strictEqual(P.btpLiveLine(quotes, 'over', 'nobody').preferred, null);
assert.strictEqual(P.btpLiveLine([], 'over'), null);

// Reference line = floor(average) + 0.5: (26 + 25 + 20 + 30) / 4 = 25.25 -> 25.5.
assert.strictEqual(P.btpReferenceLine(star.games, propMarket('points')), 25.5);

// Opponent rank prefers the position group, averages combo parts, and needs every part.
const defense = { teams: { 9: { abbr: 'GS', season: { ranks: { pts: 10, reb: 20, F_pts: 28, F_reb: 26 } } } } };
assert.strictEqual(P.btpOpponentRank(defense, '9', propMarket('points'), 'F'), 28);
assert.strictEqual(P.btpOpponentRank(defense, '9', propMarket('points'), ''), 10);
assert.strictEqual(P.btpOpponentRank(defense, '9', propMarket('points-rebounds'), 'F'), 27);
assert.strictEqual(P.btpOpponentRank(defense, '9', propMarket('assists'), 'F'), null);
assert.deepStrictEqual([P.btpTier(5), P.btpTier(15), P.btpTier(25), P.btpTier(null)], ['tough', 'neutral', 'soft', '']);

// Screen rows.
const base = { market: 'points', side: 'over', src: 'auto', game: '', team: '', q: '', l5: '', l10: '', tier: '', oppTeam: '', pos: '', venue: 'all', min: '0', omin: '', omax: '' };
let row = P.btpScreenRow(star, base, { defense });
assert.strictEqual(row.line, 25.5);
assert.strictEqual(row.source, 'avg');
assert.strictEqual(row.price, null);
assert.deepStrictEqual([row.l5.hits, row.l5.decided], [2, 4]); // 26 and 30 clear 25.5
assert.strictEqual(row.tier, 'soft');
assert.deepStrictEqual(row.last10, [30, 20, 25, 26]); // oldest -> newest
row = P.btpScreenRow(star, base, { defense, liveRows: quotes });
assert.deepStrictEqual([row.line, row.source, row.price, row.preferred], [24.5, 'live', -105, -120]);
assert.strictEqual(P.btpScreenRow(star, { ...base, src: 'live' }, {}), null);           // no book line
assert.strictEqual(P.btpScreenRow(star, { ...base, q: 'homer' }, {}).player.id, '1'); // accent-insensitive search
assert.strictEqual(P.btpScreenRow(star, { ...base, q: 'nobody' }, {}), null);
assert.strictEqual(P.btpScreenRow(star, { ...base, venue: 'away' }, {}), null);          // tonight is a home game
assert.strictEqual(P.btpScreenRow(star, { ...base, pos: 'G' }, {}), null);
assert.strictEqual(P.btpScreenRow(star, { ...base, l5: '60' }, {}), null);               // 50% < 60%
assert.strictEqual(P.btpScreenRow(star, { ...base, min: '40' }, {}), null);
assert.strictEqual(P.btpScreenRow(star, { ...base, tier: 'tough' }, { defense }), null);
assert.strictEqual(P.btpScreenRow(star, { ...base, omin: '-110' }, {}), null);           // odds filter needs a price
assert.ok(P.btpScreenRow(star, { ...base, omin: '-110', omax: '+100' }, { liveRows: quotes }));
assert.strictEqual(P.btpScreenRow(star, { ...base, omin: '-100' }, { liveRows: quotes }), null);
assert.strictEqual(P.btpScreenRow(star, { ...base, game: 'other' }, {}), null);
assert.strictEqual(P.btpScreenRow(players[1], base, {}), null);                           // not playing today

// Heatmap matrix and recent form.
const matrix = M.btmMatrix({ teams: { 9: { season: { G_pts: 45.6, G_fg3m: 4.1, pts: 110.2, ranks: { G_pts: 3, pts: 12 } } } } }, '9');
assert.deepStrictEqual(matrix.map((rowItem) => rowItem.group), ['G', 'F', 'C', '']);
assert.deepStrictEqual(matrix[0].cells[0], { stat: 'pts', key: 'G_pts', value: 45.6, rank: 3 });
assert.deepStrictEqual(matrix[0].cells[3], { stat: 'fg3m', key: 'G_fg3m', value: 4.1, rank: null });
assert.strictEqual(matrix[1].cells[0].value, null);   // missing, not zero
assert.deepStrictEqual(matrix[3].cells[0], { stat: 'pts', key: 'pts', value: 110.2, rank: 12 });
const event = (date, winner, completed = true) => ({ date, competitions: [{ status: { type: { completed } }, competitors: [{ team: { id: '9' }, winner }, { team: { id: '2' }, winner: !winner }] }] });
const schedule = { events: [event('2026-11-03', true), event('2026-11-01', false), event('2026-11-05', true), event('2026-12-09', false, false)] };
assert.deepStrictEqual(M.btmForm(schedule, '9'), ['L', 'W', 'W']);
assert.deepStrictEqual(M.btmForm(schedule, '9', 2), ['W', 'W']);
assert.deepStrictEqual(M.btmForm(null, '9'), []);
console.log('bet-props tests passed');
