// Unit tests for ufc-data.js and ufc-state.js. Run: node tests/ufc-data.test.js
const assert = require('assert');
const U = require('../src/ufc/ufc-data.js');
const S = require('../src/ufc/ufc-state.js');
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const stats = (values) => U.UFC_STAT_KEYS.map((key) => values[key] || 0);

// Fight-sample filters skip scheduled bouts and keep newest-first order.
const fights = [
  { r: 'W', sch: 5, div: 'Lightweight', o: 'x' },
  { r: 'L', sch: 3, div: 'Lightweight', o: 'y' },
  { r: '', sch: 3, div: 'Lightweight', o: 'z' },
  { r: 'W', sch: 3, div: 'Featherweight', o: 'x' },
  { r: 'NC', sch: 3, div: 'Featherweight', o: 'q' },
];
assert.strictEqual(U.ufcFilterFights(fights).length, 4);
assert.strictEqual(U.ufcFilterFights(fights, 'last3').length, 3);
assert.deepStrictEqual(U.ufcFilterFights(fights, 'wins').map((f) => f.div), ['Lightweight', 'Featherweight']);
assert.strictEqual(U.ufcFilterFights(fights, 'five').length, 1);
assert.strictEqual(U.ufcFilterFights(fights, 'division', 'Featherweight').length, 2);
assert.deepStrictEqual(U.ufcRecord(U.ufcFilterFights(fights)), { W: 2, L: 1, D: 0, NC: 1 });
assert.strictEqual(U.ufcRecordText([20, 3, 1, 2]), '20-3-1 (2 NC)');
assert.strictEqual(U.ufcRecordText({ W: 5, L: 0, D: 0, NC: 0 }), '5-0');

// Career rates follow UFC Stats' formulas.
const sum = U.ufcSum([
  { s: 900, my: stats({ sigL: 60, sigA: 120, tdL: 2, tdA: 4, kd: 1, ctrl: 300 }), op: stats({ sigL: 30, sigA: 90, tdL: 1, tdA: 5 }) },
  { s: 300, my: stats({ sigL: 20, sigA: 40 }), op: stats({ sigL: 10, sigA: 20 }) },
  { s: 120 },
]);
assert.strictEqual(sum.fights, 3);
assert.strictEqual(sum.statFights, 2);
assert.strictEqual(sum.totalSeconds, 1320);
const rates = U.ufcRates(sum);
near(rates.slpm, 80 / 20);
near(rates.sapm, 40 / 20);
near(rates.strAcc, 80 / 160);
near(rates.strDef, 1 - 40 / 110);
near(rates.tdAvg, 2 * 15 / 20);
near(rates.tdDef, 1 - 1 / 5);
near(rates.ctrlShare, 300 / 1200);
near(rates.diff, (80 - 40) / 20);

// Common opponents and advantages.
const common = U.ufcCommonOpponents(fights, [{ o: 'x', r: 'L' }, { o: 'w', r: 'W' }]);
assert.deepStrictEqual(common.map((c) => c.opponent), ['x']);
assert.strictEqual(common[0].a.length, 2);
const now = new Date('2026-12-01T00:00:00Z');
const a = { n: 'Alpha One', r: 76, h: 72, dob: '1996-01-01', nf: 12, tf: 3, last: '2026-09-01', rec: [10, 2, 0, 0], wm: { KO: 6, SUB: 2 } };
const b = { n: 'Bravo Two', r: 71, h: 71, dob: '1988-01-01', nf: 4, tf: 0, last: '2025-09-01', rec: [3, 1, 0, 0], wm: { KO: 0, SUB: 0 } };
const adv = U.ufcAdvantages(a, b, { slpm: 5.8, sapm: 3, strDef: 0.6 }, { slpm: 3.9, sapm: 3.2, strDef: 0.58 }, now);
const texts = adv.map((x) => x.text).join('\n');
assert.ok(texts.includes('One has a 5.0″ reach advantage (76″ vs 71″).'), texts);
assert.ok(texts.includes('One lands 5.80 significant strikes a minute') || /One lands 5\.8/.test(texts), texts);
assert.ok(!texts.includes('taller'), 'a 1″ height gap is not an advantage');
assert.ok(!/absorbs/.test(texts), 'a 0.2 SApM gap is under the threshold');
assert.ok(adv.every((x) => x.side === 0), 'every advantage here belongs to A');
// Swapping the fighters swaps the sides.
const swapped = U.ufcAdvantages(b, a, { slpm: 3.9, sapm: 3.2, strDef: 0.58 }, { slpm: 5.8, sapm: 3, strDef: 0.6 }, now);
assert.strictEqual(swapped.length, adv.length);
assert.ok(swapped.every((x) => x.side === 1));

// Prediction is antisymmetric (no intercept) and refuses an unvalidated model.
const model = { validated: true, weights: [0.3, 0.05, 0.08, 0.1, 0.1, 0.1, 0.05, 0.05, 0.1] };
const fa = { ...a, elo: 1620, form: 'WWL' };
const fb = { ...b, elo: 1540, form: 'LWW' };
const sa = { slpm: 5.8, sapm: 3, tdAvg: 1.2, tdDef: 0.7, statFights: 10 };
const sb = { slpm: 3.9, sapm: 3.2, tdAvg: 0.5, tdDef: 0.6, statFights: 4 };
const pab = U.ufcPredict(model, fa, fb, sa, sb, now);
const pba = U.ufcPredict(model, fb, fa, sb, sa, now);
near(pab.p + pba.p, 1);
assert.ok(pab.p > 0.5);
assert.strictEqual(pab.completeness, 1);
assert.strictEqual(U.ufcPredict({ validated: false, weights: model.weights }, fa, fb, sa, sb, now), null);
near(U.ufcPredict(model, fa, { ...fa }, sa, { ...sa }, now).p, 0.5);

// Method odds sum to 1 and lean toward the observed methods.
const method = U.ufcMethodOdds({ wm: { KO: 8, SUB: 0, DEC: 2 } }, { lm: { KO: 3, SUB: 0, DEC: 1 } }, { KO: 0.33, SUB: 0.2, DEC: 0.47 });
near(method.KO + method.SUB + method.DEC, 1);
assert.ok(method.KO > method.DEC && method.DEC > method.SUB);

// Odds: implied and no-vig.
near(U.ufcImplied(-150), 0.6);
near(U.ufcImplied(150), 0.4);
assert.strictEqual(U.ufcImplied(0), null);
const nv = U.ufcNoVig(-200, 170);
near(nv[0] + nv[1], 1);
assert.ok(nv[0] > 0.6 && nv[0] < 0.67);
assert.strictEqual(U.ufcNoVig('x', 100), null);

// Scorecards (10-point must).
assert.deepStrictEqual(U.ufcScoreTotals([{ a: 10, b: 9 }, { a: 9, b: 10 }, { a: 10, b: 8, dedB: 1 }]), [29, 26]);
assert.deepStrictEqual(U.ufcScoreTotals([{ a: 10, b: 9 }, {}]), [10, 9], 'unscored rounds add nothing');
assert.ok(U.ufcValidRound(10, 9));
assert.ok(U.ufcValidRound(7, 10));
assert.ok(U.ufcValidRound(10, 10));
assert.ok(!U.ufcValidRound(9, 9));
assert.ok(!U.ufcValidRound(10, 6));

// Pick'em: locks at the bout's start; grading; summary.
const pick = { winner: 'a', method: 'KO', round: 2, distance: false, lockAt: '2026-12-05T03:00:00Z', division: 'Lightweight', event: 'E1' };
assert.ok(!U.ufcPickLocked(pick, Date.parse('2026-12-05T02:59:59Z')));
assert.ok(U.ufcPickLocked(pick, Date.parse('2026-12-05T03:00:00Z')));
assert.ok(!U.ufcPickLocked({ winner: 'a' }), 'no start time, not locked');
assert.deepStrictEqual(U.ufcGradePick(pick, { winner: 'a', method: 'KO', round: 2 }), { winner: true, method: true, round: true, distance: true });
assert.deepStrictEqual(U.ufcGradePick(pick, { winner: 'b', method: 'DEC', round: 3 }), { winner: false, method: false, round: false, distance: false });
assert.strictEqual(U.ufcGradePick(pick, null), null);
const graded = [
  { pick: { ...pick, lockAt: '2026-10-01T00:00:00Z' }, grade: { winner: false, method: false } },
  { pick: { ...pick, lockAt: '2026-11-01T00:00:00Z' }, grade: { winner: true, method: true } },
  { pick: { ...pick, lockAt: '2026-11-08T00:00:00Z', division: 'Welterweight' }, grade: { winner: true, method: false } },
];
const ps = U.ufcPickStats(graded);
assert.deepStrictEqual(ps.overall, { n: 3, correct: 2 });
assert.deepStrictEqual(ps.method, { n: 3, correct: 1 });
assert.strictEqual(ps.streak, 2);
assert.deepStrictEqual(ps.byMonth.map((m) => m.key), ['2026-10', '2026-11']);
assert.strictEqual(ps.byDivision.find((d) => d.key === 'Welterweight').n, 1);

// iCalendar export.
const ics = U.ufcIcs([{ id: 'e1', name: 'UFC 999: A vs. B', start: '2026-12-13T01:00:00Z', location: 'Las Vegas, Nevada' }, { id: 'bad', name: 'x', start: 'nope' }], now);
assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
assert.ok(ics.endsWith('END:VCALENDAR'));
assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
assert.ok(ics.includes('DTSTART:20261213T010000Z'));
assert.ok(ics.includes('DTEND:20261213T060000Z'));
assert.ok(ics.includes('LOCATION:Las Vegas\\, Nevada'));

// Percentile and folding.
assert.strictEqual(U.ufcPercentile(5, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 45);
assert.strictEqual(U.ufcPercentile(null, [1]), null);
assert.strictEqual(U.ufcFold('José  Aldo-Jr.'), 'jose aldo jr');

// Round profile averages per round number.
const rp = U.ufcRoundProfile([{ rs: [[1, stats({ sigL: 10, sigA: 20 }), stats({ sigL: 4 })], [2, stats({ sigL: 6, sigA: 10 }), null]] }, { rs: [[1, stats({ sigL: 20, sigA: 30 }), stats({ sigL: 8 })]] }]);
assert.deepStrictEqual(rp.map((r) => [r.round, r.n, r.sigL, r.oSigL]), [[1, 2, 15, 6], [2, 1, 6, 0]]);

// Splits against stances and size.
const byId = new Map([['x', { st: 'Southpaw', h: 74, r: 78 }], ['y', { st: 'Orthodox', h: 70, r: 70 }]]);
const sp = U.ufcSplits(fights, byId, { h: 72, r: 74 });
assert.deepStrictEqual([sp.southpaw.n, sp.southpaw.w, sp.orthodox.l, sp.taller.n, sp.shorterReach.n], [2, 2, 1, 2, 1]);

// Account state merge: newer record wins, tombstones remove older records, re-adding after a delete survives.
const local = { favorites: [{ id: 'f1', updatedAt: '2026-11-02' }, { id: 'f2', updatedAt: '2026-11-01' }], deleted: { picks: [{ id: 'p1', at: '2026-11-05' }] } };
const remote = { favorites: [{ id: 'f1', updatedAt: '2026-11-01', note: 'old' }, { id: 'f3', updatedAt: '2026-11-03' }], picks: [{ id: 'p1', updatedAt: '2026-11-04' }, { id: 'p2', updatedAt: '2026-11-06' }],
  deleted: { favorites: [{ id: 'f2', at: '2026-11-04' }] } };
const merged = S.ufcMergeState(local, remote);
assert.deepStrictEqual(merged.favorites.map((f) => f.id).sort(), ['f1', 'f3']);
assert.strictEqual(merged.favorites.find((f) => f.id === 'f1').note, undefined, 'local newer f1 wins');
assert.deepStrictEqual(merged.picks.map((p) => p.id), ['p2']);
const readded = S.ufcMergeState({ favorites: [{ id: 'f2', updatedAt: '2026-11-09' }] }, remote);
assert.ok(readded.favorites.some((f) => f.id === 'f2'), 're-added after the tombstone');
assert.deepStrictEqual(S.ufcMergeState(merged, merged), merged, 'merge is idempotent');
assert.ok(S.ufcValidState({ favorites: [] }));
assert.ok(!S.ufcValidState({ favorites: 'x' }));
assert.deepStrictEqual(S.ufcNormalizeState(null), S.ufcEmptyState());
assert.strictEqual(S.ufcNormalizeState({ favorites: [{ id: '' }, { nope: 1 }, { id: 'ok' }] }).favorites.length, 1);

console.log('ufc-data tests passed');
