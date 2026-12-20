// Unit tests for anime-data.js (tracker, spoilers, franchise orders, stats, discovery, quiz, imports) and anime-state.js.
// Run: node tests/anime-data.test.js
const assert = require('assert');
const A = require('../src/anime/anime-data.js');
const S = require('../src/anime/anime-state.js');

// Existing entries keep their meaning: now/next/done map to Watching/Plan/Completed until a new status is chosen.
assert.strictEqual(A.anStatusOf({ status: 'now' }), 'watching');
assert.strictEqual(A.anStatusOf({ status: 'next' }), 'plan');
assert.strictEqual(A.anStatusOf({ status: 'done' }), 'completed');
assert.strictEqual(A.anStatusOf({ status: 'done', animeStatus: 'dropped' }), 'dropped');
assert.strictEqual(A.anStatusOf({ status: 'now', animeStatus: 'bogus' }), 'watching');
for (const [status, entryStatus] of [['watching', 'now'], ['rewatching', 'now'], ['plan', 'next'], ['onhold', 'next'], ['completed', 'done'], ['dropped', 'done']]) {
  assert.strictEqual(A.anEntryStatusFor(status), entryStatus);
}

// Progress: clamped to the episode count; minutes left use the episode duration.
assert.deepStrictEqual(A.anProgress({ progress: 5 }, { episodes: 12, duration: 24 }), { watched: 5, total: 12, remaining: 7, minutesLeft: 168, percent: 5 / 12, duration: 24 });
assert.strictEqual(A.anProgress({ progress: 40 }, { episodes: 12 }).watched, 12);
assert.strictEqual(A.anProgress({ progress: 3, meta: {} }, null).total, null);
assert.strictEqual(A.anProgress({ progress: 3, meta: { episodes: 10 } }, null).remaining, 7);

// Spoiler markup is split out; AniList formatting is stripped.
assert.deepStrictEqual(A.anSpoilerSegments('He is ~!secretly a villain!~ and <br>__tall__.'),
  [{ text: 'He is ', spoiler: false }, { text: 'secretly a villain', spoiler: true }, { text: ' and \ntall.', spoiler: false }]);
assert.deepStrictEqual(A.anSpoilerSegments('~!unterminated'), [{ text: 'unterminated', spoiler: true }]);
assert.deepStrictEqual(A.anSpoilerSegments(''), []);
// The episode gate shows the next unwatched episode but nothing beyond it.
assert.ok(A.anEpisodeVisible(4, 3));
assert.ok(!A.anEpisodeVisible(5, 3));
assert.ok(A.anEpisodeVisible(20, 3, { showAll: true }));
const spoilerState = { spoilers: [{ id: 'global', protect: true, blur: false }, { id: 'm:7', showAll: true }] };
assert.deepStrictEqual(A.anSpoilerSettings(spoilerState, 7), { protect: true, showAll: true, blur: false, hideTags: true });
assert.strictEqual(A.anSpoilerSettings(spoilerState, 8).showAll, false);
assert.strictEqual(A.anSpoilerSettings({}, 1).protect, true, 'spoilers are protected by default');

// Franchise orders: release, main story along the sequel chain (skipping side stories), alternatives, curated.
const media = [
  { id: 1, type: 'ANIME', format: 'TV', start: '2010-04-01' },
  { id: 2, type: 'ANIME', format: 'TV', start: '2012-01-01' },
  { id: 3, type: 'ANIME', format: 'OVA', start: '2011-01-01' },
  { id: 4, type: 'ANIME', format: 'MOVIE', start: '2013-06-01' },
  { id: 5, type: 'MANGA', format: 'MANGA', start: '2008-01-01' },
  { id: 6, type: 'ANIME', format: 'TV', start: '2020-01-01' },
];
const byId = new Map(media.map((m) => [m.id, m]));
const group = { members: [1, 2, 3, 4, 5, 6], edges: [[1, 2, 'SEQUEL'], [2, 4, 'SEQUEL'], [1, 3, 'SIDE_STORY'], [5, 1, 'ADAPTATION'], [1, 6, 'ALTERNATIVE']] };
assert.deepStrictEqual(A.anFranchiseOrder(group, byId, 'release').map((m) => m.id), [1, 3, 2, 4, 6]);
assert.deepStrictEqual(A.anFranchiseOrder(group, byId, 'mainStory').map((m) => m.id), [1, 2, 4]);
assert.deepStrictEqual(A.anFranchiseOrder(group, byId, 'alternative').map((m) => m.id), [1, 6]);
assert.deepStrictEqual(A.anFranchiseOrder(group, byId, 'curated', { order: [4, 1, 99] }).map((m) => m.id), [4, 1]);
// A chain given only as PREQUEL links still orders correctly.
const prequelGroup = { members: [1, 2], edges: [[2, 1, 'PREQUEL']] };
assert.deepStrictEqual(A.anFranchiseOrder(prequelGroup, byId, 'mainStory').map((m) => m.id), [1, 2]);

// Stats: estimated hours from duration, completion/drop rates, studios only from animation studios, streaks.
const statMedia = new Map([[1, { id: 1, episodes: 12, duration: 24, genres: ['Drama'], studios: [[10, 'Bones', true, true], [11, 'Aniplex', false, false]], year: 2010, format: 'TV' }],
  [2, { id: 2, episodes: 24, duration: 24, genres: ['Drama', 'Action'], studios: [[10, 'Bones', true, true]], year: 2021, format: 'TV' }]]);
const statEntries = [
  { channel: 'anime', status: 'done', meta: { id: 1 }, rating: 9 },
  { channel: 'anime', status: 'now', meta: { id: 2 }, progress: 6, rating: 7 },
  { channel: 'anime', status: 'done', animeStatus: 'dropped', meta: { id: 3, genres: ['Comedy'] }, progress: 2 },
  { channel: 'movies', status: 'done', meta: { id: 1 } },
];
const stats = A.anStats(statEntries, { tracker: [{ id: 'a:1', completedAt: '2026-03-02', rewatch: 1 }],
  episodes: [{ aid: 2, at: '2026-03-01T20:00' }, { aid: 2, at: '2026-03-02T20:00' }, { aid: 2, at: '2026-03-04T20:00' }] }, statMedia);
assert.strictEqual(stats.total, 3, 'other channels are ignored');
assert.strictEqual(stats.episodes, 12 + 6 + 2);
assert.strictEqual(stats.estimatedHours, Math.round((18 * 24 + 2 * 24) / 60));
assert.strictEqual(stats.loggedEpisodes, 3);
assert.strictEqual(stats.bestStreak, 2);
assert.strictEqual(stats.completionRate, 0.5);
assert.strictEqual(stats.dropRate, 0.5);
assert.strictEqual(stats.meanRating, 8);
assert.strictEqual(stats.rewatches, 1);
assert.deepStrictEqual(stats.studios, [[10, 2]], 'producers are not counted as studios');
assert.strictEqual(stats.genres.find(([g]) => g === 'Comedy')[1], 0, 'dropped titles do not count toward taste');
assert.deepStrictEqual(stats.months, [['2026-03', 1]]);

// Recommendations name the connection behind every pick.
const recs = A.anRecommend([
  { id: 20, staffKey: [[100, 'director']], studios: [], tags: [], genres: [], score: 80 },
  { id: 21, staffKey: [], studios: [[10, 'Bones', true, true]], tags: [['Time Loop', 80, false], ['Gore', 90, true]], genres: ['Drama', 'Action'], score: 70 },
  { id: 22, staffKey: [], studios: [], tags: [], genres: ['Drama'], score: 90 },
  { id: 23, staffKey: [[100, 'director']], studios: [], tags: [], genres: [], score: 99 },
], { people: new Set([100]), studios: new Set([10]), tags: new Set(['Time Loop', 'Gore']), genres: new Set(['Drama', 'Action']) },
{ names: new Map([[100, 'Shinichiro Watanabe'], ['s10', 'Bones']]), exclude: new Set([23]) });
assert.deepStrictEqual(recs.map((r) => r.media.id), [20, 21], 'a shared director outranks a shared studio; excluded and unconnected titles are left out');
assert.ok(recs[0].reasons.includes('Directed by Shinichiro Watanabe'));
assert.ok(recs[1].reasons.includes('Animated by Bones'));
assert.ok(recs[1].reasons.some((r) => r.includes('Time Loop') && !r.includes('Gore')), 'spoiler tags are never used as reasons');

// Quiz: hard filters, then moods; each result says why.
const quizMedia = [
  { id: 30, type: 'ANIME', format: 'TV', episodes: 12, year: 2019, status: 'FINISHED', genres: ['Slice of Life'], tags: [['Iyashikei', 90]], score: 80 },
  { id: 31, type: 'ANIME', format: 'TV', episodes: 50, year: 2005, status: 'FINISHED', genres: ['Action'], tags: [['Martial Arts', 70]], score: 85 },
  { id: 32, type: 'ANIME', format: 'MOVIE', episodes: 1, year: 2016, status: 'FINISHED', genres: ['Drama'], tags: [], score: 90 },
  { id: 33, type: 'MANGA', format: 'MANGA', genres: ['Slice of Life'], tags: [['Iyashikei', 90]] },
];
const relaxing = A.anQuiz(quizMedia, { moods: ['relaxing'], length: 'short' });
assert.deepStrictEqual(relaxing.map((r) => r.media.id), [30]);
assert.ok(relaxing[0].why[0].startsWith('Relaxing'));
assert.deepStrictEqual(A.anQuiz(quizMedia, { length: 'movie' }).map((r) => r.media.id), [32]);
assert.deepStrictEqual(A.anQuiz(quizMedia, { era: [2000, 2010] }).map((r) => r.media.id), [31]);
assert.deepStrictEqual(A.anQuiz(quizMedia, {}, { exclude: new Set([32, 31]) }).map((r) => r.media.id), [30]);

// Seasons.
assert.deepStrictEqual(A.anCurrentSeason(new Date(2026, 11, 5)), { season: 'FALL', year: 2026 });
assert.deepStrictEqual(A.anShiftSeason({ season: 'FALL', year: 2026 }, 1), { season: 'WINTER', year: 2027 });
assert.deepStrictEqual(A.anShiftSeason({ season: 'WINTER', year: 2026 }, -1), { season: 'FALL', year: 2025 });
assert.deepStrictEqual(A.anShiftSeason({ season: 'SPRING', year: 2026 }, -9), { season: 'WINTER', year: 2024 });

// MAL XML export parsing.
const malXml = `<?xml version="1.0" encoding="UTF-8" ?><myanimelist><myinfo><user_name>x</user_name></myinfo>
<anime><series_animedb_id>1</series_animedb_id><series_title><![CDATA[Cowboy Bebop]]></series_title><series_episodes>26</series_episodes>
<my_watched_episodes>26</my_watched_episodes><my_start_date>2024-01-02</my_start_date><my_finish_date>0000-00-00</my_finish_date><my_score>10</my_score>
<my_status>Completed</my_status><my_comments><![CDATA[Great & jazzy]]></my_comments><my_times_watched>2</my_times_watched><my_tags><![CDATA[space, jazz]]></my_tags><my_rewatching>0</my_rewatching></anime>
<anime><series_animedb_id>5114</series_animedb_id><series_title><![CDATA[Fullmetal Alchemist: Brotherhood]]></series_title><my_watched_episodes>3</my_watched_episodes><my_score>0</my_score><my_status>Watching</my_status><my_rewatching>1</my_rewatching></anime>
<anime><series_animedb_id>99999</series_animedb_id><series_title>Unknown</series_title><my_status>Plan to Watch</my_status></anime>
</myanimelist>`;
const mal = A.anParseMalXml(malXml);
assert.strictEqual(mal.length, 3);
assert.deepStrictEqual(mal[0], { malId: 1, title: 'Cowboy Bebop', episodes: 26, status: 'completed', watched: 26, score: 10, start: '2024-01-02', finish: '', rewatch: 2, notes: 'Great & jazzy', tags: ['space', 'jazz'] });
assert.strictEqual(mal[1].status, 'rewatching');
assert.strictEqual(mal[1].score, null, 'a MAL score of 0 means unrated');
assert.strictEqual(mal[2].status, 'plan');

// AniList list parsing.
const aniList = A.anParseAniList({ MediaListCollection: { lists: [{ entries: [
  { status: 'CURRENT', progress: 4, score: 8.5, repeat: 0, notes: 'n', startedAt: { year: 2026, month: 2 }, completedAt: {}, media: { id: 154587, idMal: 52991, episodes: 28, title: { romaji: 'Sousou no Frieren', english: 'Frieren' } } },
  { status: 'PAUSED', progress: 0, score: 0, media: { id: 1, idMal: 1, title: { romaji: 'Cowboy Bebop' } } },
  { status: 'CURRENT', media: null },
] }] } });
assert.strictEqual(aniList.length, 2);
assert.deepStrictEqual([aniList[0].anilistId, aniList[0].status, aniList[0].score, aniList[0].start, aniList[0].title], [154587, 'watching', 9, '2026-02-01', 'Frieren']);
assert.deepStrictEqual([aniList[1].status, aniList[1].score], ['onhold', null]);
assert.deepStrictEqual(A.anParseAniList(null), []);

// Import planning: new, unchanged, conflicting and unmatched rows; nothing is written.
const mine = [
  { channel: 'anime', status: 'done', progress: 26, rating: 10, meta: { source: 'anilist', id: 1 } },
  { channel: 'anime', status: 'now', progress: 1, meta: { source: 'anilist', id: 5114 } },
  { channel: 'movies', status: 'done', meta: { source: 'tmdb', id: 1 } },
];
const before = JSON.stringify(mine);
const plan = A.anPlanImport(mine, mal, new Map([[1, 1], [5114, 5114]]));
assert.strictEqual(plan.same.length, 1);
assert.strictEqual(plan.conflicts.length, 1);
assert.deepStrictEqual(plan.conflicts[0].diffs, [{ field: 'status', mine: 'watching', theirs: 'rewatching' }, { field: 'progress', mine: 1, theirs: 3 }]);
assert.deepStrictEqual(plan.unmatched.map((r) => r.malId), [99999]);
assert.strictEqual(JSON.stringify(mine), before);
const plan2 = A.anPlanImport(mine, aniList);
assert.deepStrictEqual(plan2.add.map((r) => r.anilistId), [154587]);
assert.deepStrictEqual(plan2.conflicts[0].diffs.map((d) => d.field), ['status', 'progress']);
assert.strictEqual(A.anPlanImport(mine, [...aniList, ...aniList]).add.length, 1, 'duplicates are collapsed');

// MAL XML export round-trips through the parser.
const exported = A.anMalXml([{ channel: 'anime', title: 'Cowboy <Bebop>', status: 'done', progress: 26, rating: 9, meta: { id: 1 } },
  { channel: 'anime', title: 'FMA:B', status: 'now', animeStatus: 'rewatching', progress: 2, meta: { id: 5114 } }], new Map([[1, { mal: 1 }], [5114, { mal: 5114 }]]));
assert.ok(exported.startsWith('<?xml'));
const back = A.anParseMalXml(exported);
assert.deepStrictEqual(back.map((r) => [r.malId, r.status, r.watched, r.score]), [[1, 'completed', 26, 9], [5114, 'rewatching', 2, null]]);
assert.strictEqual(back[0].title, 'Cowboy <Bebop>');

// Staff roles group like the builder's.
assert.strictEqual(A.anRoleGroup('Director'), 'director');
assert.strictEqual(A.anRoleGroup('Episode Director (ep 3)'), 'episodeDirector');
assert.strictEqual(A.anRoleGroup('Key Animation (eps 5, 12)'), 'keyAnimation');
assert.strictEqual(A.anRoleGroup('Theme Song Performance (OP)'), 'music');
assert.strictEqual(A.anRoleGroup('Original Creator'), 'original');
assert.strictEqual(A.anRoleGroup('In-Between Animation'), 'other');
assert.deepStrictEqual(A.anRoleEpisodes('Key Animation (eps 1, 3-5)'), [1, 3, 4, 5]);
assert.deepStrictEqual(A.anRoleEpisodes('Key Animation (ep 12)'), [12]);
assert.deepStrictEqual(A.anRoleEpisodes('Director'), []);

// Folding for search.
assert.strictEqual(A.anFold('Sōsō no Frieren!'), 'soso no frieren');
assert.strictEqual(A.anFold('葬送のフリーレン'), '葬送のフリーレン');

// Personal state: merge keeps the newest record per id; tombstones win over older edits; validation.
const local = S.animeNormalizeState({ tracker: [{ id: 'a:1', notes: 'old', updatedAt: '2026-01-01T00:00:00Z' }, { id: 'a:2', notes: 'keep', updatedAt: '2026-01-01T00:00:00Z' }] });
const remote = S.animeNormalizeState({ tracker: [{ id: 'a:1', notes: 'new', updatedAt: '2026-02-01T00:00:00Z' }, { id: 'a:3', notes: 'theirs', updatedAt: '2026-01-05T00:00:00Z' }],
  deleted: { tracker: [{ id: 'a:2', at: '2026-03-01T00:00:00Z' }] } });
const merged = S.animeMergeState(local, remote);
const byKey = new Map(merged.tracker.map((r) => [r.id, r]));
assert.strictEqual(byKey.get('a:1').notes, 'new');
assert.ok(!byKey.has('a:2'), 'a newer deletion removes the record on both sides');
assert.deepStrictEqual(merged.deleted.tracker.map((t) => t.id), ['a:2']);
assert.strictEqual(byKey.get('a:3').notes, 'theirs');
assert.ok(S.animeValidState(merged));
assert.ok(!S.animeValidState({ tracker: 'nope' }));
assert.ok(S.animeValidState(S.animeEmptyState()));

console.log('anime-data tests passed');
