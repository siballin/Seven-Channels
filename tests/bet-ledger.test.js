// Unit tests for bet-ledger.js. Run: node tests/bet-ledger.test.js
const assert = require('assert');
const L = require('../bet-ledger.js');
const round = (value) => Math.round(value * 1000) / 1000;
const bet = (id, extra) => ({ id, channel: 'betting', title: `Bet ${id}`, odds: -110, stake: 1.1, status: 'won', betType: 'straight', placedOn: `2026-01-0${id}`, ...extra });

// Profit per result.
assert.strictEqual(round(L.betLedgerProfit(bet('1', { odds: 150, stake: 2 }))), 3);
assert.strictEqual(round(L.betLedgerProfit(bet('1'))), 1);
assert.strictEqual(L.betLedgerProfit(bet('1', { status: 'lost' })), -1.1);
assert.strictEqual(L.betLedgerProfit(bet('1', { status: 'push' })), 0);
assert.strictEqual(L.betLedgerProfit(bet('1', { status: 'void' })), 0);
assert.strictEqual(round(L.betLedgerProfit(bet('1', { status: 'cashout', stake: 2, cashout: 2.6 }))), 0.6);
assert.strictEqual(round(L.betLedgerProfit(bet('1', { status: 'cashout', stake: 2, cashout: 0.5 }))), -1.5);
assert.strictEqual(L.betLedgerProfit(bet('1', { status: 'open' })), 0);
assert.strictEqual(L.betLedgerStatus({ status: 'weird' }), 'open');

// Partial cash out: 1 of 2 units cashed for 1.4 (+0.4); the other unit rides at +100.
const partial = (status) => bet('1', { odds: 100, stake: 2, status, cashoutPartial: { stake: 1, amount: 1.4 } });
assert.strictEqual(round(L.betLedgerProfit(partial('open'))), 0.4);
assert.strictEqual(round(L.betLedgerProfit(partial('won'))), 1.4);
assert.strictEqual(round(L.betLedgerProfit(partial('lost'))), -0.6);
assert.strictEqual(round(L.betLedgerProfit(partial('push'))), 0.4);
assert.strictEqual(L.betLedgerExposure(partial('open')), 1);
assert.strictEqual(L.betLedgerRisked(partial('open')), 1);
assert.strictEqual(L.betLedgerRisked(partial('won')), 2);
// A malformed partial (bigger than the stake) is ignored.
assert.strictEqual(L.betLedgerExposure(bet('1', { status: 'open', stake: 1, cashoutPartial: { stake: 3, amount: 1 } })), 1);

// Drawdown: peak 3, trough -1 -> 4.
assert.strictEqual(L.betLedgerDrawdown([1, 3, 2, -1, 0.5]), 4);
assert.strictEqual(L.betLedgerDrawdown([-2]), 2);
assert.strictEqual(L.betLedgerDrawdown([]), 0);

// Summary.
const entries = [
  bet('1', { odds: 150, stake: 1, title: 'Lakers ML', sport: 'NBA' }),     // +1.5
  bet('2', { status: 'lost', sport: 'NFL' }),                                // -1.1
  bet('3', { status: 'push', sport: 'NBA' }),                                // 0, not risked
  bet('4', { status: 'void', sport: 'NBA' }),                                // 0, not risked
  bet('5', { status: 'cashout', stake: 2, cashout: 1, sport: 'NBA' }),       // -1, risked 2
  bet('6', { status: 'open', stake: 3, sport: 'NBA' }),                      // exposure 3
  bet('7', { odds: 0 }),                                                     // invalid -> ignored
  { id: '8', channel: 'movies', status: 'done' },
];
const all = L.betLedgerSummary(entries);
assert.deepStrictEqual(all.record, { won: 1, lost: 1, push: 1, void: 1, cashout: 1, open: 1 });
assert.strictEqual(all.wagers, 6);
assert.strictEqual(all.settled, 5);
assert.strictEqual(round(all.net), -0.6);
assert.strictEqual(round(all.roi), round(-0.6 / (1 + 1.1 + 2) * 100));
assert.strictEqual(all.winRate, 50);
assert.strictEqual(round(all.wagered), round(1 + 1.1 + 1.1 + 1.1 + 2 + 3));
assert.strictEqual(all.exposure, 3);
assert.strictEqual(all.open.length, 1);
assert.strictEqual(round(all.maxDrawdown), round(1.5 - -0.6));
assert.deepStrictEqual(all.series.map((point) => round(point.net)), [1.5, 0.4, 0.4, 0.4, -0.6]);
assert.deepStrictEqual(all.series.map((point) => point.wagers), [1, 2, 3, 4, 5]);
assert.strictEqual(all.series[0].winRate, 100);
assert.strictEqual(all.series[1].winRate, 50);

const nfl = L.betLedgerSummary(entries, { sport: 'NFL' });
assert.strictEqual(nfl.wagers, 1);
assert.strictEqual(round(nfl.net), -1.1);
assert.strictEqual(nfl.roi, -100);
const empty = L.betLedgerSummary([]);
assert.strictEqual(empty.roi, null);
assert.strictEqual(empty.winRate, null);
assert.strictEqual(empty.averageStake, null);
console.log('bet-ledger tests passed');
