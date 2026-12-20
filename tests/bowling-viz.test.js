// Unit tests for bowling-viz.js. Run: node tests/bowling-viz.test.js
const fs = require('fs'); const path = require('path'); const vm = require('vm'); const assert = require('assert');
const store = {};
const ctx = { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => delete store[k] }, crypto: require('crypto'), structuredClone, console, Intl, Date };
vm.createContext(ctx);
const load = (file) => fs.readFileSync(path.join(__dirname, '..', 'src', 'bowling', file), 'utf8');
vm.runInContext([load('bowling.js'), load('bowling-scorer.js'), load('bowling-viz.js')].join('\n;\n') + ';this.B={bowlingFrameMarks,bowlingHeatData,bowlingHeatLevel,bowlingPinBit};', ctx);
const B = ctx.B;
// Arrays from the vm context have their own prototypes, so compare as JSON.
const eq = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
const bit = (...pins) => pins.reduce((mask, pin) => mask | B.bowlingPinBit(pin), 0);
const X = [0];

// Frame marks: strikes, spares, opens and a split left open; the tenth keeps all its throws.
const marks = B.bowlingFrameMarks([X, [bit(10), 0], [bit(7, 10), bit(10)], [bit(4), bit(4)], X, X, X, X, X, [0, 0, bit(10)]]);
eq(marks.map((m) => m.kind), ['strike', 'spare', 'split', 'open', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike']);
eq(marks.map((m) => m.text), ['X', '9/', '81', '9-', 'X', 'X', 'X', 'X', 'X', 'XX9']);

// Heat data: oldest first, unscored sessions left out, a row per game with its own average.
const s = (id, date, scores) => ({ id, date, createdAt: '', games: scores.map((score) => ({ score })) });
const heat = B.bowlingHeatData([s('b', '2026-02-01', [200, 180, 160]), s('a', '2026-01-01', [100, null, 220]), s('c', '2026-03-01', [null, null])]);
eq(heat.columns.map((c) => c.id), ['a', 'b']);
eq(heat.rows.map((r) => [r.game, r.values, r.average]), [[1, [100, 200], 150], [2, [null, 180], 180], [3, [220, 160], 190]]);
assert.strictEqual(heat.average, (100 + 220 + 200 + 180 + 160) / 5);
// Only the latest sessions, and at most three game rows.
const many = Array.from({ length: 25 }, (_, i) => s(`n${i}`, `2026-01-${String(i + 1).padStart(2, '0')}`, [150, 160, 170, 180]));
const limited = B.bowlingHeatData(many);
assert.strictEqual(limited.columns.length, 20);
assert.strictEqual(limited.columns[0].id, 'n5');
assert.strictEqual(limited.rows.length, 3);

// Heat level: 40 pins either way is the full colour; missing scores have none.
assert.strictEqual(B.bowlingHeatLevel(212, 192), .5);
assert.strictEqual(B.bowlingHeatLevel(100, 192), -1);
assert.strictEqual(B.bowlingHeatLevel(null, 192), null);

console.log('bowling-viz tests passed');
