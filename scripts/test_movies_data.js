// Tests for movies-data.js (matching, stats, completion, recommendations, sharing). Run: node scripts/test_movies_data.js
const assert = require("assert");
const m = require("../movies-data.js");

// Matching older entries: only unambiguous matches are automatic.
const parasite = { id: 496243, title: "Parasite", original_title: "기생충", release_date: "2019-05-30", vote_count: 18000 };
const parasite1982 = { id: 99999, title: "Parasite", original_title: "Parasite", release_date: "1982-03-12", vote_count: 90 };
assert.strictEqual(m.movieMatch({ title: "Parasite", meta: { title: "Parasite", year: 2019 } }, [parasite, parasite1982]).decision, "auto");
assert.strictEqual(m.movieMatch({ title: "Parasite", meta: { title: "Parasite", year: 2019 } }, [parasite, parasite1982]).best.id, 496243);
assert.strictEqual(m.movieMatch({ title: "Parasite" }, [parasite, parasite1982]).decision, "ambiguous"); // no year saved
const heatA = { id: 949, title: "Heat", release_date: "1995-12-15" };
const heatB = { id: 1, title: "Heat", release_date: "1995-04-01" };
assert.strictEqual(m.movieMatch({ title: "Heat", meta: { title: "Heat", year: 1995 } }, [heatA, heatB]).decision, "ambiguous"); // two films, same year
assert.strictEqual(m.movieMatch({ title: "Tenet", meta: { title: "Tenet", year: 2020 } }, [heatA]).decision, "none");
assert.strictEqual(m.movieMatch({ title: "X", meta: { imdb: "tt6751668" } }, [], parasite).decision, "auto"); // IMDb id
assert.strictEqual(m.movieMatch({ title: "The Host", meta: { title: "The Host", year: 2007 } }, [{ id: 1255, title: "The Host", release_date: "2006-07-27" }]).decision, "ambiguous"); // year off by one
assert.strictEqual(m.movieFoldTitle("The Lord of the Rings: The Return of the King"), "lord of the rings the return of the king");
assert.strictEqual(m.movieFoldTitle("Amélie"), "amelie");

// Entries keep their data; TMDB ids come from meta or links.
const entries = [
  { id: "a", channel: "movies", title: "Parasite", status: "done", rating: 10, meta: { source: "tmdb", id: "496243" } },
  { id: "b", channel: "movies", title: "Heat", status: "next", meta: { source: "wikidata", id: "Q1" } },
  { id: "c", channel: "movies", title: "Old film", status: "done", rating: 6, meta: { source: "wikidata", id: "Q2" } },
  { id: "d", channel: "anime", title: "Not a movie", status: "done" },
];
const links = [{ id: "link-b", entryId: "b", tmdbId: "949", updatedAt: "2026-01-01T00:00:00Z" }, { id: "link-c", entryId: "c", tmdbId: null, updatedAt: "2026-01-01T00:00:00Z" }];
assert.deepStrictEqual([...m.movieTrackedMap(entries, links).keys()], ["496243", "949"]);
const diary = [{ id: "d1", tmdbId: "949", date: "2026-03-02", rating: 8, rewatch: false, updatedAt: "x" }, { id: "d2", tmdbId: "949", date: "2026-05-10", rating: 9, rewatch: true, updatedAt: "x" }];
assert.deepStrictEqual([...m.movieWatchedIds(entries, diary, links)].sort(), ["496243", "949"]);

// Stats.
const meta = (id) => ({ 496243: { rt: 132, g: ["Comedy", "Thriller"], dir: [[21684, "Bong Joon Ho"]], cast: [[1, "Song Kang-ho"]], co: ["KR"], lang: "ko", y: 2019 },
  949: { rt: 170, g: ["Crime", "Thriller"], dir: [[638, "Michael Mann"]], cast: [[2, "Al Pacino"]], co: ["US"], lang: "en", y: 1995 } })[id] || null;
const stats = m.movieStats({ entries, diary, links, meta, year: 2026 });
assert.strictEqual(stats.watched, 3); // two linked films + one unlinked seen entry
assert.strictEqual(stats.thisYear, 2);
assert.strictEqual(stats.months[2], 1);
assert.strictEqual(stats.rewatches, 1);
assert.strictEqual(stats.runtimeMinutes, 132 + 170 + 170); // each viewing's runtime
assert.deepStrictEqual(stats.genres[0], ["Thriller", 2]); // rewatches don't double count composition
assert.strictEqual(stats.distribution[9], 1);
assert.strictEqual(stats.averageRating, 8);
assert.strictEqual(stats.unlinkedSeen, 1);

// Completion.
const credits = [{ id: 949, release_date: "1995-12-15" }, { id: 2, release_date: "1981-01-01" }, { id: 3, release_date: "2099-01-01" }, { id: 949, release_date: "1995-12-15" }];
const completion = m.movieCompletion(credits, new Set(["949"]), (id) => (id === "949" ? 9 : null));
assert.deepStrictEqual([completion.total, completion.watched, completion.remaining], [2, 1, 1]); // unreleased and duplicates excluded
assert.strictEqual(completion.best.rating, 9);

// Recommendations: explained, watched excluded unless asked.
const seeds = [{ id: "496243", title: "Parasite", rating: 10 }];
const sources = { 496243: { byDirector: [{ id: 10, title: "Memories of Murder", genre_ids: [80] }], recommendations: [{ id: 11, title: "Burning", genre_ids: [18] }, { id: 949, title: "Heat" }], similar: [{ id: 10, title: "Memories of Murder" }] } };
const picks = m.movieRecommend({ seeds, sources, watched: new Set(["949"]), favoriteGenres: ["Crime"], genreNames: { 80: "Crime", 18: "Drama" } });
assert.strictEqual(picks[0].movie.id, 10);
assert.ok(picks[0].reasons.includes("Same director as Parasite") && picks[0].reasons.includes("Similar to Parasite") && picks[0].reasons.some((reason) => reason.startsWith("Matches a favorite genre")));
assert.ok(!picks.some((pick) => pick.movie.id === 949));
assert.ok(m.movieRecommend({ seeds, sources, watched: new Set(["949"]), includeWatched: true }).some((pick) => pick.movie.id === 949));

// Hidden gems need quality and modest popularity together.
assert.ok(m.movieIsHiddenGem({ vote_average: 7.6, vote_count: 800, popularity: 9 }));
assert.ok(!m.movieIsHiddenGem({ vote_average: 8.5, vote_count: 30000, popularity: 90 }));
assert.ok(!m.movieIsHiddenGem({ vote_average: 9.5, vote_count: 12, popularity: 1 }));

// Library merge keeps the newest edit and syncs deletions.
const merged = m.movieLibMerge({ links: [], diary: [{ id: "d1", updatedAt: "2026-01-01T00:00:00Z", rating: 5 }], lists: [], favorites: [] },
  { diary: [{ id: "d1", updatedAt: "2026-02-01T00:00:00Z", deleted: true }], lists: [{ id: "l1", updatedAt: "2026-01-01T00:00:00Z", name: "x" }] });
assert.ok(merged.diary[0].deleted && merged.lists.length === 1 && Array.isArray(merged.favorites));
assert.ok(m.movieLibValidState({ diary: [] }) && !m.movieLibValidState({ diary: "x" }));

// Share links round-trip without a server.
const code = m.movieListShareCode({ name: "Best Korean thrillers 🎬", description: "Ranked", ranked: true, items: [{ tmdbId: "496243" }, { tmdbId: "11423" }] });
assert.ok(/^[A-Za-z0-9_-]+$/.test(code));
assert.deepStrictEqual(m.movieListFromShareCode(code), { name: "Best Korean thrillers 🎬", description: "Ranked", ranked: true, ids: [496243, 11423] });
assert.strictEqual(m.movieListFromShareCode("not-valid!!"), null);

// CSV export escapes commas and quotes.
const csv = m.movieDiaryCsv([{ date: "2026-01-02", title: 'Say "Hi", Bob', tmdbId: "1", rating: 7, review: "Line one" }]);
assert.ok(csv.split("\n")[1].includes('"Say ""Hi"", Bob"'));

// Meta from TMDB details.
const record = m.movieMetaFromDetails({ id: 1, title: "T", release_date: "2001-02-03", runtime: 99, genres: [{ id: 1, name: "Drama" }], original_language: "fr", origin_country: ["FR"],
  credits: { crew: [{ id: 5, name: "D", job: "Director" }, { id: 6, name: "W", job: "Screenplay" }], cast: [{ id: 7, name: "A" }] } });
assert.deepStrictEqual([record.y, record.rt, record.dir, record.wri, record.cast, record.co], [2001, 99, [[5, "D"]], [[6, "W"]], [[7, "A"]], ["FR"]]);
console.log("movies-data tests passed");
