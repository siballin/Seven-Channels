// Unit tests for the pure helpers in politics-viz.js. Run: node tests/politics-viz.test.js
const assert = require('assert');
const V = require('../src/politics/politics-viz.js');

// House: D from the left, I, vacant, R from the right; majority of the full 435; R short of it with 2 vacant.
const house = V.politicsSeatData({ R: 218, D: 214, I: 1, Vacant: 2 }, 435);
assert.deepStrictEqual(house.segments.map((s) => [s.party, s.seats]), [['D', 214], ['I', 1], ['Vacant', 2], ['R', 218]]);
assert.strictEqual(house.majority, 218);
assert.strictEqual(house.controls, 'R');
// Senate: 53 R of 100 is a majority (51).
const senate = V.politicsSeatData({ D: 45, R: 53, I: 2 }, 100);
assert.strictEqual(senate.majority, 51);
assert.strictEqual(senate.controls, 'R');
// No majority when the largest party is short of it.
assert.strictEqual(V.politicsSeatData({ D: 49, R: 49, I: 2 }, 100).controls, null);
// Size defaults to the seats given.
assert.strictEqual(V.politicsSeatData({ D: 3, R: 2 }).total, 5);

// Tallies, including Senate impeachment wording.
assert.deepStrictEqual(V.politicsTallyData({ Yea: '215', Nay: '209', Present: '0', 'Not voting': '9' }), { yea: 215, nay: 209, present: 0, notVoting: 9, total: 433 });
assert.deepStrictEqual(V.politicsTallyData({ Guilty: '57', 'Not Guilty': '43' }), { yea: 57, nay: 43, present: 0, notVoting: 0, total: 100 });
assert.strictEqual(V.politicsTallyData({}).total, 0);

console.log('politics-viz tests passed');
