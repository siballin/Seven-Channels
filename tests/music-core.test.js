// Unit tests for music-core.js (shared music database helpers) and kpop-state.js. Run: node tests/music-core.test.js
const assert = require('assert');
const M = require('../src/core/music-core.js');
const S = require('../src/kpop/kpop-state.js');
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

// Folding keeps Hangul, drops accents and punctuation.
assert.strictEqual(M.mcFold('Ænergy (Remix)'), 'aenergy remix');
assert.strictEqual(M.mcFold('에스파 (aespa)'), '에스파 aespa');
assert.strictEqual(M.mcFold('Beyoncé!'), 'beyonce');

// Match scores: exact > prefix > word prefix > substring > letters in order.
assert.strictEqual(M.mcMatchScore('twice', 'TWICE'), 100);
assert.strictEqual(M.mcMatchScore('nct', 'NCT Dream'), 80);
assert.strictEqual(M.mcMatchScore('dream', 'NCT Dream'), 60);
assert.strictEqual(M.mcMatchScore('ctdr', 'NCT Dream'), 40);
assert.strictEqual(M.mcMatchScore('bkpk', 'Blackpink'), 15);
assert.strictEqual(M.mcMatchScore('zzz', 'Blackpink'), 0);
assert.strictEqual(M.mcMatchScore('에스파', '에스파'), 100);

// Ranking: aliases and Korean names collapse onto one entity; type filters work.
const records = [
  { id: 'Q1', t: 'group', n: 'aespa', ko: '에스파', aka: ['æspa'], rg: 20 },
  { id: 'Q2', t: 'group', n: 'Apink', ko: '에이핑크', rg: 30 },
  { id: 'yoo', t: 'contributor', n: 'Yoo Young-jin', ko: '유영진', aka: ['YOO YOUNG JIN'], cr: 300 },
];
const hits = M.mcRank(records, 'aes');
assert.deepStrictEqual(hits.map((h) => h.record.id), ['Q1']);
assert.strictEqual(M.mcRank(records, '에스파')[0].record.id, 'Q1');
assert.strictEqual(M.mcRank(records, 'yoo young jin').length, 1, 'name and alias match once');
assert.strictEqual(M.mcRank(records, '유영진')[0].via, '유영진');
assert.deepStrictEqual(M.mcRank(records, 'a', { types: ['contributor'] }).map((h) => h.record.id), []);
assert.deepStrictEqual(M.mcRank(records, 'yo', { types: ['contributor'] }).map((h) => h.record.id), ['yoo']);

// Credits grouped by role in display order; composers stay composers.
const groups = M.mcGroupCredits([['p1', 'composition', 'composer', 'w'], ['p2', 'production', 'producer', 'r'], ['p1', 'arrangement', 'arranger', 'r'], ['p2', 'production', 'vocal producer', 'r']]);
assert.deepStrictEqual(groups.map((g) => g.role), ['production', 'composition', 'arrangement']);
assert.deepStrictEqual(groups[0].people.map((p) => [p.id, p.labels]), [['p2', ['producer', 'vocal producer']]]);
assert.ok(!groups.find((g) => g.role === 'production').people.some((p) => p.id === 'p1'), 'a composer is not listed as a producer');

// Graph: shortest path and neighbours.
const edges = [['Q1', 'yoo', 30, 'credit'], ['yoo', 'kenzie', 12, 'co'], ['kenzie', 'Q3', 8, 'credit'], ['Q2', 'x', 2, 'credit']];
assert.deepStrictEqual(M.mcShortestPath(edges, 'Q1', 'Q3'), ['Q1', 'yoo', 'kenzie', 'Q3']);
assert.deepStrictEqual(M.mcShortestPath(edges, 'Q1', 'Q2'), []);
assert.deepStrictEqual(M.mcShortestPath(edges, 'Q1', 'Q1'), ['Q1']);
assert.deepStrictEqual(M.mcShortestPath(edges, 'Q1', 'Q3', 2), [], 'respects max depth');
assert.deepStrictEqual(M.mcNeighbours(edges, 'yoo').map((n) => n.id), ['Q1', 'kenzie']);
assert.deepStrictEqual(M.mcNeighbours(edges, 'yoo', { kinds: ['co'] }).map((n) => n.id), ['kenzie']);

// Recommendations explain themselves and skip what you own.
const names = new Map([['yoo', 'Yoo Young-jin'], ['Q1', 'aespa']]);
const recs = M.mcRecommend([
  { id: 'r1', title: 'A', artists: ['Q9'], genres: ['k-pop'], date: '2024', contributors: [['yoo', 'production']] },
  { id: 'r2', title: 'B', artists: ['Q1'], genres: [], date: '2023', contributors: [] },
  { id: 'r3', title: 'C', artists: ['Q9'], genres: [], date: '2022', contributors: [['zzz', 'production']] },
  { id: 'r4', title: 'D', artists: ['Q1'], genres: [], date: '2025', contributors: [['yoo', 'mixing']] },
], { artists: new Set(['Q1']), contributors: new Set(['yoo']), releases: new Set(['r4']), likedGenres: new Map() }, names);
assert.deepStrictEqual(recs.map((r) => r.release.id), ['r1', 'r2']);
assert.strictEqual(recs[0].reasons[0], 'Production by Yoo Young-jin');
assert.strictEqual(recs[1].reasons[0], 'By aespa');
assert.ok(recs.every((r) => r.reasons.length > 0));

// iCalendar: all-day events use DATE values; timed events UTC.
const ics = M.mcIcs([{ id: 'a', title: 'aespa — Rich Man', start: '2026-12-10', allDay: true }, { id: 'b', title: 'Concert, Seoul', start: '2026-12-11T19:00:00Z', location: 'KSPO Dome; Seoul' }, { id: 'c', title: 'bad', start: 'soon' }], new Date('2026-12-01T00:00:00Z'));
assert.ok(ics.includes('DTSTART;VALUE=DATE:20261210'));
assert.ok(ics.includes('DTEND;VALUE=DATE:20261211'));
assert.ok(ics.includes('DTSTART:20261211T190000Z'));
assert.ok(ics.includes('SUMMARY:Concert\\, Seoul'));
assert.ok(ics.includes('LOCATION:KSPO Dome\\; Seoul'));
assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 2);

// Music show statistics: wins per artist and per song, first and last dates.
const show = M.mcShowStats([
  { date: '2025-01-05', artistId: 'Q5', artist: 'G-Dragon', song: 'Home Sweet Home' },
  { date: '2025-01-12', artistId: 'Q5', artist: 'G-Dragon', song: 'Home Sweet Home' },
  { date: '2025-01-19', artistId: '', artist: 'N.SSign', song: 'Love Potion' },
  { date: '2025-02-02', artistId: 'Q5', artist: 'G-Dragon', song: 'Too Bad' },
]);
assert.deepStrictEqual(show.artists.map((a) => [a.name, a.wins, a.songs]), [['G-Dragon', 3, 2], ['N.SSign', 1, 1]]);
assert.deepStrictEqual(show.songs[0], { key: 'Q5|home sweet home', artist: 'G-Dragon', artistId: 'Q5', song: 'Home Sweet Home', wins: 2, first: '2025-01-05', last: '2025-01-12' });

// Collection statistics: spending per currency (never converted), wishlist apart from owned.
const col = M.mcCollectionStats([
  { status: 'owned', price: 20, currency: 'USD', format: 'CD', artistName: 'aespa', acquired: '2026-01-02', signed: true },
  { status: 'owned', price: 15000, currency: 'KRW', format: 'CD', artistName: 'aespa', acquired: '2025-06-01' },
  { status: 'wishlist', price: 30, currency: 'USD', artistName: 'IVE' },
  { status: 'ordered', price: 25, currency: 'USD', artistName: 'IVE' },
]);
assert.strictEqual(col.owned, 2);
assert.strictEqual(col.wishlist, 1);
assert.strictEqual(col.ordered, 1);
assert.strictEqual(col.signed, 1);
assert.deepStrictEqual(col.spend.sort(), [['KRW', 15000], ['USD', 20]]);
assert.deepStrictEqual(col.byArtist, [['aespa', 2]]);

// Reordering for rankings and tier lists.
assert.deepStrictEqual(M.mcMove(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
assert.deepStrictEqual(M.mcMove(['a', 'b', 'c'], 2, -5), ['c', 'a', 'b']);
assert.deepStrictEqual(M.mcMove(['a', 'b', 'c'], 1, 0), ['a', 'b', 'c']);

// Stable hues.
assert.strictEqual(M.mcHue('Q100877982'), M.mcHue('Q100877982'));
assert.ok(M.mcHue('x') >= 0 && M.mcHue('x') < 360);

// K-pop library state: record merge with tombstones, as the account sync uses it.
const local = { favorites: [{ id: 'artist:Q1', updatedAt: '2026-11-02' }], collection: [{ id: 'col-1', title: 'Savage', updatedAt: '2026-11-03' }], deleted: { ratings: [{ id: 'album:x', at: '2026-11-05' }] } };
const remote = { favorites: [{ id: 'artist:Q1', updatedAt: '2026-11-01', kind: 'old' }, { id: 'artist:Q2', updatedAt: '2026-11-01' }], ratings: [{ id: 'album:x', updatedAt: '2026-11-04' }],
  deleted: { collection: [{ id: 'col-1', at: '2026-11-02' }] } };
const merged = S.kpopMergeState(local, remote);
assert.deepStrictEqual(merged.favorites.map((f) => f.id).sort(), ['artist:Q1', 'artist:Q2']);
assert.strictEqual(merged.favorites.find((f) => f.id === 'artist:Q1').kind, undefined, 'the newer local favorite wins');
assert.deepStrictEqual(merged.collection.map((c) => c.id), ['col-1'], 'a record newer than the tombstone survives');
assert.deepStrictEqual(merged.ratings, [], 'a tombstone newer than the record removes it');
assert.deepStrictEqual(S.kpopMergeState(merged, merged), merged);
assert.ok(S.kpopValidState({ photocards: [] }));
assert.ok(!S.kpopValidState({ photocards: {} }));
assert.ok(S.kpopCollections.includes('journal') && S.kpopCollections.includes('photocards'));

console.log('music-core tests passed');
