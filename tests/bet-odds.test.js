// Unit tests for the pure parts of bet-odds.js. Run: node tests/bet-odds.test.js
const assert = require('assert');
Object.assign(global, require('../src/betting/prop-data.js'));
const O = require('../src/betting/bet-odds.js');

const q = (book, title, side, line, price, extra = {}) => ({ eventId: 'e1', home: 'LAL', away: 'GS', commence: '2026-12-05T03:00:00Z', player: 'LeBron James', market: 'points',
  book, bookTitle: title, side, line, price, lastUpdate: '2026-12-04T17:00:00Z', ...extra });
const rows = [
  q('draftkings', 'DraftKings', 'over', 25.5, -115, { open: { line: 24.5, price: -110, seen: '2026-12-03T17:40:00Z' } }),
  q('draftkings', 'DraftKings', 'under', 25.5, -105),
  q('fanduel', 'FanDuel', 'over', 25.5, -108, { open: { line: 24.5, price: -112 }, lastUpdate: '2026-12-04T17:30:00Z' }),
  q('fanatics', 'Fanatics', 'over', 26.5, 100, { open: { line: 25.5, price: -110 } }),
  q('fanatics', 'Fanatics', 'under', 26.5, -130),
  { ...q('betmgm', 'BetMGM', 'over', 20.5, -110), player: 'Other Guy' },
  { ...q('betmgm', 'BetMGM', 'over', 30.5, -110), market: 'pra' },
];

// Book matching by title, key or a key without punctuation.
assert.ok(O.btoBookMatches({ book: 'fanatics', bookTitle: 'Fanatics' }, 'Fanatics'));
assert.ok(O.btoBookMatches({ book: 'espnbet', bookTitle: 'ESPN Bet' }, 'ESPN BET'));
assert.ok(!O.btoBookMatches({ book: 'fanduel', bookTitle: 'FanDuel' }, 'Fanatics'));
assert.strictEqual(O.btoMode([25.5, 25.5, 26.5, null]), 25.5);
assert.strictEqual(O.btoMode([]), null);

// Board: consensus line, best price at it (a different line isn't compared), preferred book, opening line.
const board = O.btoBoard(rows, { market: 'points', side: 'over', preferred: 'Fanatics' });
assert.strictEqual(board.length, 2);
const lebron = board.find((row) => row.player === 'LeBron James');
assert.strictEqual(lebron.line, 25.5);
assert.deepStrictEqual(lebron.best, { price: -108, book: 'FanDuel' });    // Fanatics' +100 is at 26.5, not comparable
assert.deepStrictEqual(lebron.preferred, { line: 26.5, price: 100 });
assert.strictEqual(lebron.openLine, 24.5);
assert.strictEqual(lebron.lineMove, 1);
assert.strictEqual(lebron.books, 3);
assert.strictEqual(lebron.lastUpdate, '2026-12-04T17:30:00Z');
assert.strictEqual(O.btoBoard(rows, { market: 'points', side: 'under', preferred: 'Nobody' }).find((row) => row.player === 'LeBron James').preferred, null);

// Book rows: over and under per book, no-vig only when both sides share a line.
const books = O.btoBookRows(rows, 'LeBron James', 'points');
assert.deepStrictEqual(books.map((row) => row.title), ['DraftKings', 'Fanatics', 'FanDuel']);
const dk = books[0];
assert.strictEqual(dk.over.price, -115);
assert.strictEqual(dk.under.price, -105);
assert.ok(Math.abs(dk.noVig.over + dk.noVig.under - 1) < 1e-9 && dk.noVig.over > 0.5);
assert.strictEqual(books[2].noVig, null); // FanDuel has no under

// Series: a stored point holds until the next; null = pulled (gap).
const history = { snapshots: ['2026-12-02T17:40:00Z', '2026-12-03T17:40:00Z', '2026-12-04T17:40:00Z', '2026-12-05T17:40:00Z'],
  series: { 'LeBron James|points|draftkings|over': [[0, 24.5, -110], [2, 25.5, -115]], 'LeBron James|points|fanduel|over': [[1, 24.5, -112], [3, null, null]],
    'LeBron James|points|draftkings|under': [[0, 24.5, -110]], 'LeBron James|pra|draftkings|over': [[0, 40.5, -110]] } };
const lines = O.btoSeries(history, 'LeBron James', 'points', 'over');
assert.deepStrictEqual(lines.series.map((item) => item.book), ['draftkings', 'fanduel']);
assert.deepStrictEqual(lines.series[0].values, [24.5, 24.5, 25.5, 25.5]);
assert.deepStrictEqual(lines.series[1].values, [null, 24.5, 24.5, null]);
assert.deepStrictEqual(O.btoSeries(history, 'LeBron James', 'points', 'over', 'price').series[0].values, [-110, -110, -115, -115]);
assert.deepStrictEqual(O.btoSeries(null, 'X', 'points', 'over'), { snapshots: [], series: [] });
console.log('bet-odds tests passed');
