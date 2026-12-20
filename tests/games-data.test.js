// Unit tests for games-data.js (statuses, backlog, tonight picker, discovery, stats, prices, players, compatibility,
// lap analytics, telemetry and library CSV imports, franchise orders, Wrapped) and games/gear state.
// Run: node tests/games-data.test.js
const assert = require('assert');
const G = require('../src/games/games-data.js');
const S = require('../src/games/games-state.js');
const H = require('../src/core/gear-state.js');

// Existing entries keep their meaning.
assert.strictEqual(G.gdStatusOf({ status: 'now' }), 'playing');
assert.strictEqual(G.gdStatusOf({ status: 'next' }), 'backlog');
assert.strictEqual(G.gdStatusOf({ status: 'done' }), 'completed');
assert.strictEqual(G.gdStatusOf({ status: 'done', gameStatus: 'hundred' }), 'hundred');
assert.strictEqual(G.gdStatusOf({ status: 'now', gameStatus: 'nonsense' }), 'playing');
for (const [s, e] of [['playing', 'now'], ['replaying', 'now'], ['backlog', 'next'], ['wishlist', 'next'], ['onhold', 'next'], ['completed', 'done'], ['hundred', 'done'], ['dropped', 'done']]) {
  assert.strictEqual(G.gdEntryStatusFor(s), e);
}

// Recorded time: the larger of hours and sessions; never the estimate.
assert.strictEqual(G.gdRecordedMinutes({ hours: 2, sessions: [{ minutes: 30 }, { minutes: 45 }] }), 120);
assert.strictEqual(G.gdRecordedMinutes({ hours: null, sessions: [{ minutes: 30 }, { minutes: 45 }] }), 75);
assert.strictEqual(G.gdRecordedMinutes({}), 0);

// Backlog: estimates only where IGDB has a time to beat; games without one are counted apart.
const entries = [
  { channel: 'games', status: 'next', title: 'A', game: { id: 1, timeToBeat: { main: 10 } }, hours: 4 },
  { channel: 'games', status: 'now', title: 'B', game: { id: 2, timeToBeat: { main: 30 } } },
  { channel: 'games', status: 'next', title: 'C', game: { id: 3 } },
  { channel: 'games', status: 'done', title: 'D', game: { id: 4 } },
  { channel: 'games', status: 'done', gameStatus: 'dropped', title: 'E', game: { id: 5 } },
  { channel: 'games', status: 'next', gameStatus: 'wishlist', title: 'F', game: { id: 6, timeToBeat: { main: 5 } } },
  { channel: 'movies', status: 'next', title: 'not a game' },
];
const backlog = G.gdBacklog(entries);
assert.strictEqual(backlog.unfinished, 3, 'wishlist is not backlog');
assert.strictEqual(backlog.estimatedRemainingHours, 6 + 30);
assert.strictEqual(backlog.withEstimate, 2);
assert.strictEqual(backlog.withoutEstimate, 1);
assert.strictEqual(backlog.completed, 1);
assert.strictEqual(backlog.dropped, 1);
assert.strictEqual(backlog.shortest[0].entry.title, 'A');
assert.strictEqual(backlog.completionRate, 1 / 4);

// Tonight picker: filters, moods with matched tags, reasons.
const cands = [
  { id: 10, detail: { genres: ['Puzzle'], keywords: ['relaxing'], timeToBeat: { main: 4 }, criticScore: 88, modes: ['Single player'], families: ['pc'] }, entry: { channel: 'games', status: 'next', game: { id: 10 } } },
  { id: 11, detail: { genres: ['Shooter'], keywords: ['difficult'], timeToBeat: { main: 40 }, modes: ['Multiplayer'], families: ['ps'] }, entry: { channel: 'games', status: 'now', game: { id: 11 } } },
  { id: 12, detail: { genres: ['Puzzle'], timeToBeat: { main: 2 }, families: ['ns'] }, entry: null },
  { id: 13, detail: { genres: ['Puzzle'] }, entry: { channel: 'games', status: 'done', game: { id: 13 } } },
];
const relax = G.gdTonight(cands, { mood: 'relaxing', scope: 'library' });
assert.deepStrictEqual(relax.map((p) => p.id), [10]);
assert.ok(relax[0].why[0].startsWith('Relaxing: '));
assert.ok(relax[0].why.some((w) => /h to beat \(IGDB estimate\)|left \(estimate\)/.test(w)));
assert.deepStrictEqual(G.gdTonight(cands, { scope: 'unfinished' }).map((p) => p.id), [11, 10], 'in-progress games come first');
assert.deepStrictEqual(G.gdTonight(cands, { scope: 'all', maxHours: 5 }).map((p) => p.id).sort(), [10, 12]);
assert.deepStrictEqual(G.gdTonight(cands, { players: 'multi', scope: 'all' }).map((p) => p.id), [11]);
assert.deepStrictEqual(G.gdTonight(cands, { family: 'ns', scope: 'all' }).map((p) => p.id), [12]);
const short = G.gdTonight(cands, { scope: 'all', minutes: 300, genre: 'Puzzle' });
assert.ok(short.find((p) => p.id === 12).why.includes('Could finish in the time you have'));
assert.strictEqual(G.gdFamilyOfPlatform('PS5'), 'ps');
assert.strictEqual(G.gdFamilyOfPlatform('Steam Deck'), 'pc');

// Recommendations: every reason names its connection.
const recs = G.gdRecommend([
  { id: 20, detail: { companies: [[100, 'FromSoftware', 'd']], themes: [], keywords: [] } },
  { id: 21, detail: { franchises: [[7, 'Dark Souls']], themes: ['Fantasy', 'Action'], keywords: ['difficult'] }, credits: { composer: ['Q1'] } },
  { id: 22, detail: { companies: [[200, 'Other', 'p']] } },
  { id: 23, detail: { companies: [[100, 'FromSoftware', 'd']] } },
], { developers: new Set([100]), franchises: new Set([7]), people: new Set(['Q1']), themes: new Set(['Fantasy', 'Action']), keywords: new Set() },
{ names: new Map([['Q1', 'Motoi Sakuraba']]), exclude: new Set([23]) });
assert.deepStrictEqual(recs.map((r) => r.id), [21, 20]);
assert.ok(recs[0].reasons.includes('Part of Dark Souls'));
assert.ok(recs[0].reasons.includes('Music by Motoi Sakuraba'));
assert.ok(recs[1].reasons[0].startsWith('Developed by FromSoftware'));

// Statistics: recorded data only; cost per hour from purchase prices you entered.
const statEntries = [
  { channel: 'games', status: 'done', rating: 9, hours: 20, platform: 'PC', game: { id: 1, genres: ['RPG'] }, sessions: [{ date: '2026-03-01', minutes: 60 }] },
  { channel: 'games', status: 'now', rating: 7, platform: 'PS5', game: { id: 2, genres: ['RPG', 'Action'] }, sessions: [{ date: '2026-03-02', minutes: 120 }, { date: '2025-01-01', minutes: 30 }] },
  { channel: 'games', status: 'next', gameStatus: 'wishlist', game: { id: 3, genres: ['Puzzle'] } },
];
const state = { library: [{ id: 'g:1', price: 40, purchased: '2026-01-10', format: 'digital' }, { id: 'g:2', price: 0, purchased: '2025-12-01' }], achievements: [{ id: 'a', unlocked: '2026-02-01' }] };
const stats = G.gdStats(statEntries, state);
assert.strictEqual(stats.total, 3);
assert.strictEqual(stats.recordedHours, Math.round((1200 + 150) / 60));
assert.strictEqual(stats.meanRating, 8);
assert.strictEqual(stats.spent, 40);
assert.strictEqual(stats.costPerHour, Math.round((40 / ((1200 + 150) / 60)) * 100) / 100);
assert.deepStrictEqual(stats.genres[0], ['RPG', 2]);
assert.ok(!stats.genres.some(([g]) => g === 'Puzzle'), 'wishlisted games are not taste');
assert.strictEqual(stats.achievements, 1);
assert.strictEqual(stats.owned, 1);
const year = G.gdStats(statEntries, state, () => null, { year: 2026 });
assert.strictEqual(year.recordedHours, Math.round(180 / 60));
assert.strictEqual(year.spent, 40);

// Prices: the low comes from CheapShark's cheapest-ever or our snapshots, labelled.
const price = G.gdPriceSummary([['2026-11-01', 30, 'Steam', 60], ['2026-11-20', 18, 'GOG', 60], ['2026-12-01', 24, 'Steam', 60]], [15, '2025-06-01']);
assert.deepStrictEqual(price.current, { price: 24, store: 'Steam', day: '2026-12-01' });
assert.deepStrictEqual(price.low, { price: 15, day: '2025-06-01', source: 'CheapShark cheapest ever' });
assert.strictEqual(price.discount, 60);
assert.strictEqual(price.atLow, false);
assert.strictEqual(G.gdPriceSummary([['2026-12-01', 10, 'Steam', 20]], null).atLow, true);
assert.strictEqual(G.gdPriceSummary([], null), null);

// Players (Steam only).
const players = G.gdPlayerSummary([['2026-11-01', 100, 150], ['2026-11-02', 200, 400], ['2026-11-03', 120, 130]]);
assert.deepStrictEqual([players.latest, players.peak, players.peakDay, players.avg30], [120, 400, '2026-11-02', 140]);

// Compatibility: numeric for memory, listed-model matching for CPU/GPU, never a performance estimate.
const tier = { ram: '16 GB', vram: '8 GB', storage: '70 GB (SSD)', cpu: ['Intel Core i7-12700', 'AMD Ryzen 7 7800X3D'], gpu: ['Nvidia GeForce RTX 2060 Super', 'AMD Radeon RX 5700 XT'] };
const compat = G.gdCompat(tier, { ram: '32 GB', vram: '6 GB', cpu: 'AMD Ryzen 7 7800X3D', gpu: 'RTX 4070' });
const byField = Object.fromEntries(compat.map((r) => [r.field, r.status]));
assert.deepStrictEqual(byField, { RAM: 'meets', 'Video memory': 'below', Storage: 'check', Processor: 'meets', Graphics: 'check' });
assert.strictEqual(G.gdGb('1 TB'), 1024);
assert.strictEqual(G.gdCompat(null, {}).length, 0);

// Laps.
assert.strictEqual(G.gdParseLap('1:23.456'), 83456);
assert.strictEqual(G.gdParseLap('59.9'), 59900);
assert.strictEqual(G.gdParseLap('fast'), null);
assert.strictEqual(G.gdFormatLap(83456), '1:23.456');
const lapStats = G.gdLapStats([
  { ms: 84000, sectors: [28000, 30000, 26000] }, { ms: 83500, sectors: [28500, 29000, 26000] }, { ms: 82000, invalid: true, sectors: [27000, 28000, 27000] }, { ms: 85000, sectors: [27900, 31000, 26100] },
]);
assert.strictEqual(lapStats.best.ms, 83500, 'invalid laps are ignored');
assert.deepStrictEqual(lapStats.sectorBest, [27900, 29000, 26000]);
assert.strictEqual(lapStats.theoretical, 82900);
assert.strictEqual(lapStats.laps, 3);
assert.ok(lapStats.stdDev > 0);
assert.strictEqual(G.gdLapStats([]), null);

// Telemetry CSV.
const tel = G.gdParseTelemetry('Time (s),Speed (km/h),Throttle,Brake,Gear\n0,120,1,0,4\n0.1,121.5,1,0,4\n0.2,119,0,0.8,3\n');
assert.deepStrictEqual(tel.speed, [120, 121.5, 119]);
assert.deepStrictEqual(tel.brake, [0, 0, 0.8]);
assert.strictEqual(tel.rows, 3);
assert.ok(!('steer' in tel));
assert.strictEqual(G.gdParseTelemetry('a,b\n1,2'), null);

// Library CSV import.
const csv = G.gdParseLibraryCsv('Name,Platform,Status,Rating,Hours,Completion Date\n"Elden Ring, Deluxe",PC,Completed,4.5,120,2024-03-01\nHades,Switch,Shelved,90,30,\n,PC,Playing,,,\n');
assert.strictEqual(csv.length, 2);
assert.deepStrictEqual(csv[0], { title: 'Elden Ring, Deluxe', platform: 'PC', status: 'completed', hours: 120, rating: 9, finished: '2024-03-01', igdb: null });
assert.deepStrictEqual([csv[1].status, csv[1].rating], ['onhold', 9]);
assert.deepStrictEqual(G.gdParseLibraryCsv('foo\nbar'), []);

// Franchise orders.
const series = [{ id: 1, released: '2011-01-01', type: 0, families: ['pc'] }, { id: 2, released: '2009-01-01', type: 0, families: ['ps'] }, { id: 3, released: '2015-01-01', type: 1, families: ['pc'] }];
assert.deepStrictEqual(G.gdFranchiseOrder(series).map((g) => g.id), [2, 1, 3]);
assert.deepStrictEqual(G.gdFranchiseOrder(series, 'main').map((g) => g.id), [2, 1]);
assert.deepStrictEqual(G.gdFranchiseOrder(series, 'platform', { family: 'pc' }).map((g) => g.id), [1, 3]);
assert.deepStrictEqual(G.gdFranchiseOrder(series, 'personal', { completedOn: new Map([[3, '2020-01-01'], [2, '2019-01-01']]) }).map((g) => g.id), [2, 3]);

// Wrapped: only recorded activity.
const wrap = G.gdWrapped([
  { channel: 'games', title: 'X', finished: '2026-05-01', rating: 10, game: { genres: ['RPG'] }, sessions: [{ date: '2026-05-01', minutes: 300 }, { date: '2026-06-01', minutes: 60 }] },
  { channel: 'games', title: 'Y', game: { genres: ['Racing'] }, sessions: [{ date: '2025-05-01', minutes: 999 }] },
], { library: [{ id: 'g:1', purchased: '2026-02-01', price: 30 }] }, 2026);
assert.strictEqual(wrap.minutes, 360);
assert.strictEqual(wrap.mostPlayed[0].e.title, 'X');
assert.deepStrictEqual(wrap.bestMonth, ['2026-05', 300]);
assert.strictEqual(wrap.completed.length, 1);
assert.strictEqual(wrap.spent, 30);
assert.deepStrictEqual(wrap.genres, [['RPG', 360]]);

// State: games library and shared gear merge record by record.
const merged = S.gamesLibMergeState({ library: [{ id: 'g:1', price: 10, updatedAt: '2026-01-01' }] }, { library: [{ id: 'g:1', price: 12, updatedAt: '2026-02-01' }, { id: 'g:2', updatedAt: '2026-01-01' }] });
assert.strictEqual(merged.library.find((r) => r.id === 'g:1').price, 12);
assert.strictEqual(merged.library.length, 2);
assert.ok(S.gamesLibValidState(S.gamesLibEmptyState()));
const gear = H.gearMergeState({ profiles: [{ id: 'rig', gpu: 'RTX 3070', updatedAt: '2026-03-01' }] }, { profiles: [{ id: 'rig', gpu: 'RTX 4070', updatedAt: '2026-02-01' }], deleted: { profiles: [] } });
assert.strictEqual(gear.profiles[0].gpu, 'RTX 3070', 'newer local edit wins');

console.log('games-data tests passed');
