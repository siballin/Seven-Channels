// Movies database: saved library (diary, reviews, lists, favorites, TMDB links for older entries) with account sync,
// and the pure logic behind it — matching saved movies to TMDB, statistics, rule-based recommendations, list sharing.
// No page access here, so it can be tested with Node: `node scripts/test_movies_data.js`. Views live in movies-db.js.
//
// Your movies themselves stay where they always were: entries with channel "movies" (status now / next / done =
// watching / watchlist / seen, rating 1–10). Those records are never rewritten by this file. Movies added from TMDB
// pages are ordinary entries whose meta has source "tmdb"; older Wikidata entries are connected through `links`.

const movieLibKey = "seven-channels.movies.v1";
const movieMetaKey = "seven-channels.movies.meta.v1";
const movieMetaMaxAge = 30 * 24 * 3600 * 1000; // refresh cached TMDB details monthly (TMDB allows up to 6 months)
let movieLib = null;
let movieLibOnChange = null;

// ---------- saved library ----------

function movieLibEmpty() {
  return { links: [], diary: [], lists: [], favorites: [] };
}

function movieLibValidItem(item) {
  return Boolean(item && typeof item === "object" && typeof item.id === "string" && item.id.length <= 120 && typeof item.updatedAt === "string");
}

function movieLibValidState(value) {
  return Boolean(value && typeof value === "object" && ["links", "diary", "lists", "favorites"].every((key) => value[key] === undefined || Array.isArray(value[key])));
}

function movieLibNormalize(value) {
  const state = movieLibEmpty();
  if (!movieLibValidState(value)) return state;
  for (const key of Object.keys(state)) state[key] = (value[key] || []).filter(movieLibValidItem).slice(0, 20000);
  return state;
}

// Newest edit of each item wins; removals are tombstones ({id, deleted: true}) so they sync to other devices.
function movieLibMerge(local, remote) {
  const merge = (a = [], b = []) => {
    const map = new Map();
    for (const item of [...a, ...b]) {
      if (!movieLibValidItem(item)) continue;
      const previous = map.get(item.id);
      if (!previous || Date.parse(item.updatedAt) > Date.parse(previous.updatedAt)) map.set(item.id, item);
    }
    return [...map.values()];
  };
  const out = movieLibEmpty();
  for (const key of Object.keys(out)) out[key] = merge(local?.[key], remote?.[key]);
  return out;
}

function movieLibGet() {
  if (!movieLib) {
    try {
      movieLib = movieLibNormalize(JSON.parse(globalThis.localStorage?.getItem(movieLibKey) || "null"));
    } catch {
      movieLib = movieLibEmpty();
    }
  }
  return movieLib;
}

function movieLibSave() {
  try { globalThis.localStorage?.setItem(movieLibKey, JSON.stringify(movieLib)); } catch { /* storage full or blocked */ }
  if (typeof movieLibOnChange === "function") movieLibOnChange();
}

function movieLibReplace(value) {
  movieLib = movieLibNormalize(value);
  try { globalThis.localStorage?.setItem(movieLibKey, JSON.stringify(movieLib)); } catch { /* ignore */ }
}

function movieLibId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function movieLibActive(key) {
  return movieLibGet()[key].filter((item) => !item.deleted);
}

// Insert or update one item in a collection (fields are merged into the existing item with the same id).
function movieLibPut(key, fields) {
  const state = movieLibGet();
  const now = new Date().toISOString();
  const existing = fields.id ? state[key].find((item) => item.id === fields.id) : null;
  const item = { ...(existing && !existing.deleted ? existing : { createdAt: now }), ...fields, id: fields.id || movieLibId(key.slice(0, 4)), updatedAt: now };
  delete item.deleted;
  state[key] = [item, ...state[key].filter((entry) => entry.id !== item.id)];
  movieLibSave();
  return item;
}

function movieLibRemove(key, id) {
  const state = movieLibGet();
  const now = new Date().toISOString();
  state[key] = state[key].map((item) => (item.id === id ? { id, deleted: true, createdAt: item.createdAt, updatedAt: now } : item));
  movieLibSave();
}

// ---------- cached TMDB details for movies you track (local only; used by stats and recommendations) ----------

let movieMetaCache = null;
function movieMetaAll() {
  if (!movieMetaCache) {
    try { movieMetaCache = JSON.parse(globalThis.localStorage?.getItem(movieMetaKey) || "{}") || {}; } catch { movieMetaCache = {}; }
    if (typeof movieMetaCache !== "object" || Array.isArray(movieMetaCache)) movieMetaCache = {};
  }
  return movieMetaCache;
}

function movieMetaGet(tmdbId) {
  const item = movieMetaAll()[String(tmdbId)];
  return item && Date.now() - (item.at || 0) < 180 * 24 * 3600 * 1000 ? item : null; // never use anything older than 6 months
}

function movieMetaFresh(tmdbId) {
  const item = movieMetaAll()[String(tmdbId)];
  return Boolean(item && Date.now() - (item.at || 0) < movieMetaMaxAge);
}

// TMDB movie details (with credits) -> the compact record kept for stats.
function movieMetaFromDetails(details) {
  if (!details || !details.id) return null;
  const crew = details.credits?.crew || [];
  const people = (job) => crew.filter((member) => member.job === job).map((member) => [member.id, member.name]).slice(0, 4);
  return {
    at: Date.now(), id: details.id, t: details.title || details.original_title || "", ot: details.original_title || "",
    y: Number(String(details.release_date || "").slice(0, 4)) || null, d: details.release_date || "",
    p: details.poster_path || "", b: details.backdrop_path || "", rt: details.runtime || null,
    g: (details.genres || []).map((genre) => genre.name), gi: (details.genres || []).map((genre) => genre.id),
    lang: details.original_language || "", co: details.origin_country?.length ? details.origin_country : (details.production_countries || []).map((country) => country.iso_3166_1),
    dir: people("Director"), wri: [...people("Screenplay"), ...people("Writer")].slice(0, 4),
    cast: (details.credits?.cast || []).slice(0, 10).map((member) => [member.id, member.name]),
    va: details.vote_average || 0, vc: details.vote_count || 0, pop: details.popularity || 0, imdb: details.imdb_id || "",
    col: details.belongs_to_collection ? [details.belongs_to_collection.id, details.belongs_to_collection.name] : null,
  };
}

function movieMetaPut(record) {
  if (!record?.id) return;
  const all = movieMetaAll();
  all[String(record.id)] = record;
  // Keep the cache bounded: drop the oldest records beyond 3000.
  const keys = Object.keys(all);
  if (keys.length > 3000) keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - 3000).forEach((key) => delete all[key]);
  try { globalThis.localStorage?.setItem(movieMetaKey, JSON.stringify(all)); } catch { /* storage full */ }
}

// ---------- your movies (entries) and TMDB ids ----------

// TV shows share the channel but are kept out of movie ids, statistics and the old-entry matcher.
function movieIsTvEntry(entry) {
  return entry?.meta?.source === "tmdb-tv";
}

function movieEntryTmdbId(entry, links = movieLibActive("links")) {
  if (!entry || entry.channel !== "movies" || movieIsTvEntry(entry)) return null;
  if (entry.meta?.source === "tmdb" && /^\d+$/.test(String(entry.meta.id || ""))) return String(entry.meta.id);
  const link = links.find((item) => item.entryId === entry.id && item.tmdbId);
  return link ? String(link.tmdbId) : null;
}

// tmdbId -> { entry, status, rating } for everything you track.
function movieTrackedMap(entryList, links = movieLibActive("links")) {
  const map = new Map();
  for (const entry of entryList || []) {
    const id = movieEntryTmdbId(entry, links);
    if (id && !map.has(id)) map.set(id, entry);
  }
  return map;
}

// A movie counts as watched if its entry is "done" (seen) or it has a diary entry.
function movieWatchedIds(entryList, diary = movieLibActive("diary"), links = movieLibActive("links")) {
  const ids = new Set();
  for (const [id, entry] of movieTrackedMap(entryList, links)) if (entry.status === "done") ids.add(id);
  for (const item of diary) if (item.tmdbId) ids.add(String(item.tmdbId));
  return ids;
}

// ---------- matching older entries to TMDB ----------

function movieFoldTitle(value) {
  return String(value || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Score TMDB search results for a saved entry. Returns {decision, best, candidates}:
 * - "auto" only when the IMDb id matches, or exactly one result has the same title (or original title) and year;
 * - "ambiguous" when several results fit equally well, or the best fit lacks a year to confirm it;
 * - "none" when nothing has a matching title.
 * Nothing is merged automatically in the ambiguous case; the person picks.
 */
function movieMatch(entry, results, imdbResult = null) {
  const meta = entry?.meta || {};
  if (imdbResult?.id && meta.imdb) return { decision: "auto", best: imdbResult, candidates: [imdbResult], reason: "Same IMDb id" };
  const title = movieFoldTitle(meta.title || entry?.title);
  const altTitle = movieFoldTitle(meta.altTitle);
  const year = Number(meta.year) || Number(String(entry?.title || "").match(/\((\d{4})\)/)?.[1]) || null;
  const scored = (results || []).map((result) => {
    const names = [movieFoldTitle(result.title), movieFoldTitle(result.original_title)];
    const titleMatch = names.includes(title) || (altTitle && names.includes(altTitle));
    const resultYear = Number(String(result.release_date || "").slice(0, 4)) || null;
    const yearDiff = year && resultYear ? Math.abs(year - resultYear) : null;
    let score = 0;
    if (titleMatch) score += 10;
    if (yearDiff === 0) score += 6;
    else if (yearDiff === 1) score += 3; // festival vs. wide release years often differ by one
    else if (yearDiff !== null && yearDiff > 1) score -= 6;
    return { result, score, titleMatch, yearDiff };
  }).filter((item) => item.titleMatch).sort((a, b) => b.score - a.score || (b.result.vote_count || 0) - (a.result.vote_count || 0));
  if (!scored.length) return { decision: "none", best: null, candidates: (results || []).slice(0, 5), reason: "No title match" };
  const exact = scored.filter((item) => item.yearDiff === 0);
  if (year && exact.length === 1) return { decision: "auto", best: exact[0].result, candidates: scored.map((item) => item.result).slice(0, 5), reason: "Same title and year" };
  return { decision: "ambiguous", best: scored[0].result, candidates: scored.map((item) => item.result).slice(0, 5),
    reason: !year ? "No year saved to confirm the match" : exact.length > 1 ? "Several films share this title and year" : "Title matches but the year differs" };
}

// ---------- statistics ----------

function movieDayKey(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? String(date) : "";
}

/**
 * Viewing statistics from your entries, diary and cached TMDB details.
 * Each viewing is a diary entry; seen movies with no diary entry count once, without a date.
 */
function movieStats({ entries: entryList = [], diary = [], links = [], meta = () => null, year = new Date().getFullYear() } = {}) {
  const tracked = movieTrackedMap(entryList, links);
  const viewings = diary.filter((item) => !item.deleted).map((item) => ({ ...item, tmdbId: item.tmdbId ? String(item.tmdbId) : null }));
  const diaryIds = new Set(viewings.map((item) => item.tmdbId).filter(Boolean));
  for (const [id, entry] of tracked) {
    if (entry.status === "done" && !diaryIds.has(id)) viewings.push({ tmdbId: id, date: "", rating: Number(entry.rating) || null, rewatch: false, undated: true });
  }
  // Seen movies that aren't linked to TMDB still count in totals and ratings.
  const unlinkedSeen = entryList.filter((entry) => entry.channel === "movies" && !movieIsTvEntry(entry) && entry.status === "done" && !movieEntryTmdbId(entry, links));
  const ratingOf = (id) => Number(tracked.get(id)?.rating) || null;
  const ratings = [];
  for (const entry of entryList) if (entry.channel === "movies" && !movieIsTvEntry(entry) && Number.isInteger(entry.rating) && entry.rating >= 1 && entry.rating <= 10) ratings.push(entry.rating);
  const distribution = Array.from({ length: 10 }, (_, index) => ratings.filter((value) => value === index + 1).length);
  const tally = () => new Map();
  const add = (map, key, amount = 1) => { if (key) map.set(key, (map.get(key) || 0) + amount); };
  const genres = tally(); const directors = tally(); const actors = tally(); const countries = tally(); const languages = tally(); const decades = tally();
  const months = Array(12).fill(0);
  const days = tally();
  let runtime = 0;
  let thisYear = 0;
  let rewatches = 0;
  const uniqueWatched = new Set();
  for (const viewing of viewings) {
    const record = viewing.tmdbId ? meta(viewing.tmdbId) : null;
    if (viewing.tmdbId) uniqueWatched.add(viewing.tmdbId);
    if (viewing.rewatch) rewatches++;
    const day = movieDayKey(viewing.date);
    if (day) {
      add(days, day);
      if (Number(day.slice(0, 4)) === year) { thisYear++; months[Number(day.slice(5, 7)) - 1]++; }
    }
    if (!record) continue;
    runtime += record.rt || 0;
    if (viewing.rewatch) continue; // composition stats count each film once
    for (const genre of record.g || []) add(genres, genre);
    for (const [id, name] of record.dir || []) add(directors, `${id}|${name}`);
    for (const [id, name] of (record.cast || []).slice(0, 5)) add(actors, `${id}|${name}`);
    for (const country of (record.co || []).slice(0, 1)) add(countries, country);
    add(languages, record.lang);
    if (record.y) add(decades, `${Math.floor(record.y / 10) * 10}s`);
  }
  const top = (map, count = 8) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, count);
  const person = (rows) => rows.map(([key, value]) => { const [id, ...name] = key.split("|"); return { id, name: name.join("|"), count: value }; });
  return {
    watched: uniqueWatched.size + unlinkedSeen.length, viewings: viewings.length, thisYear, months, rewatches,
    runtimeMinutes: runtime, averageRating: ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null, rated: ratings.length,
    distribution, genres: top(genres), directors: person(top(directors)), actors: person(top(actors)), countries: top(countries, 10), languages: top(languages, 10),
    decades: [...decades.entries()].sort((a, b) => a[0].localeCompare(b[0])), days: Object.fromEntries(days),
    missingDetails: [...uniqueWatched].filter((id) => !meta(id)).length, unlinkedSeen: unlinkedSeen.length, ratingOf,
  };
}

// Filmography completion: credits (TMDB movie credits) against the movies you've watched.
function movieCompletion(credits, watchedIds, ratingOf = () => null) {
  const unique = new Map();
  for (const credit of credits || []) if (credit?.id && !unique.has(String(credit.id))) unique.set(String(credit.id), credit);
  const released = [...unique.values()].filter((credit) => credit.release_date && credit.release_date <= new Date().toISOString().slice(0, 10));
  const watched = released.filter((credit) => watchedIds.has(String(credit.id)));
  const best = watched.map((credit) => ({ credit, rating: ratingOf(String(credit.id)) })).filter((item) => item.rating)
    .sort((a, b) => b.rating - a.rating)[0] || null;
  return { total: released.length, watched: watched.length, remaining: released.length - watched.length,
    percent: released.length ? watched.length / released.length : 0, best, unwatched: released.filter((credit) => !watchedIds.has(String(credit.id))) };
}

// ---------- recommendations (rule-based and explained) ----------

/**
 * seeds: [{ id, title, rating, directors: [[id, name]], genres: [names] }] — movies you rated 8+ or marked favorite.
 * sources: { [seedId]: { recommendations: [movie], similar: [movie], byDirector: [movie] } } from TMDB.
 * Every reason attached to a pick comes from a real connection in this data.
 */
function movieRecommend({ seeds = [], sources = {}, watched = new Set(), includeWatched = false, favoriteGenres = [], genreNames = {} } = {}) {
  const picks = new Map();
  const add = (movie, seed, reason, weight) => {
    if (!movie?.id || (!includeWatched && watched.has(String(movie.id)))) return;
    if (seeds.some((item) => String(item.id) === String(movie.id))) return;
    const key = String(movie.id);
    const pick = picks.get(key) || { movie, score: 0, reasons: [], seeds: new Set() };
    pick.score += weight * (seed.rating ? seed.rating / 10 : 0.8);
    const label = `${reason} ${seed.title}`;
    if (!pick.reasons.includes(label)) pick.reasons.push(label);
    pick.seeds.add(String(seed.id));
    picks.set(key, pick);
  };
  for (const seed of seeds) {
    const source = sources[String(seed.id)] || {};
    for (const movie of source.byDirector || []) add(movie, seed, "Same director as", 3);
    for (const movie of source.recommendations || []) add(movie, seed, "Popular among fans of", 2);
    for (const movie of source.similar || []) add(movie, seed, "Similar to", 1.5);
  }
  for (const pick of picks.values()) {
    const names = (pick.movie.genre_ids || []).map((id) => genreNames[id]).filter(Boolean);
    const shared = names.filter((name) => favoriteGenres.includes(name));
    if (shared.length) {
      pick.score += 0.5 * shared.length;
      pick.reasons.push(`Matches a favorite genre: ${shared.slice(0, 2).join(", ")}`);
    }
    if (pick.seeds.size > 1) pick.score += pick.seeds.size; // connected to several movies you loved
    pick.score += Math.min(1, (pick.movie.vote_average || 0) / 10) * Math.min(1, (pick.movie.vote_count || 0) / 500);
  }
  return [...picks.values()].sort((a, b) => b.score - a.score).map((pick) => ({ ...pick, seeds: [...pick.seeds] }));
}

// Your favorite genres: genres of movies you rated 7+, weighted by rating.
function movieFavoriteGenres(entryList, links, meta, count = 3) {
  const weights = new Map();
  for (const [id, entry] of movieTrackedMap(entryList, links)) {
    const rating = Number(entry.rating) || 0;
    if (rating < 7) continue;
    for (const genre of meta(id)?.g || []) weights.set(genre, (weights.get(genre) || 0) + rating - 6);
  }
  return [...weights.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([genre]) => genre);
}

// ---------- discovery helpers ----------

/**
 * Hidden gems: well liked (rating >= 7.2) by a meaningful number of voters (vote count 150–3000), but not popular.
 * Uses rating, vote count and popularity together instead of a single rating cut-off.
 */
function movieIsHiddenGem(movie, popularityCeiling = 25) {
  return Boolean(movie && movie.vote_average >= 7.2 && movie.vote_count >= 150 && movie.vote_count <= 3000 && (movie.popularity || 0) <= popularityCeiling);
}

// ---------- lists: sharing without a server ----------

function movieBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return (typeof btoa === "function" ? btoa(binary) : Buffer.from(binary, "binary").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function movieFromBase64Url(value) {
  const base64 = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const binary = typeof atob === "function" ? atob(base64) : Buffer.from(base64, "base64").toString("binary");
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

// A list as a link: name, description, ranked flag and TMDB ids (titles are looked up when the link is opened).
function movieListShareCode(list) {
  const payload = { n: String(list.name || "").slice(0, 120), d: String(list.description || "").slice(0, 500), r: list.ranked ? 1 : 0,
    i: (list.items || []).slice(0, 250).map((item) => Number(item.tmdbId)).filter((id) => Number.isInteger(id) && id > 0) };
  return movieBase64Url(JSON.stringify(payload));
}

function movieListFromShareCode(code) {
  try {
    const payload = JSON.parse(movieFromBase64Url(code));
    if (!payload || typeof payload.n !== "string" || !Array.isArray(payload.i)) return null;
    return { name: payload.n.slice(0, 120), description: String(payload.d || "").slice(0, 500), ranked: Boolean(payload.r),
      ids: payload.i.map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 250) };
  } catch {
    return null;
  }
}

function movieCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Diary as CSV (date, title, year, TMDB id, rating out of 10, rewatch, format, review, spoilers).
function movieDiaryCsv(diary) {
  const rows = [["Date", "Title", "Year", "TMDB id", "Rating (1-10)", "Rewatch", "Format", "Review", "Contains spoilers", "Notes"]];
  for (const item of [...diary].filter((entry) => !entry.deleted).sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    rows.push([item.date || "", item.title || "", item.year || "", item.tmdbId || "", item.rating || "", item.rewatch ? "yes" : "", item.format || "",
      item.review || "", item.spoiler ? "yes" : "", item.notes || ""]);
  }
  return rows.map((row) => row.map(movieCsvCell).join(",")).join("\n");
}

function movieListCsv(list) {
  const rows = [["Position", "Title", "Year", "TMDB id", "Note"]];
  (list.items || []).forEach((item, index) => rows.push([list.ranked ? index + 1 : "", item.title || "", item.year || "", item.tmdbId || "", item.note || ""]));
  return rows.map((row) => row.map(movieCsvCell).join(",")).join("\n");
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { movieIsTvEntry, movieLibEmpty, movieLibMerge, movieLibNormalize, movieLibValidState, movieMetaFromDetails, movieEntryTmdbId, movieTrackedMap,
    movieWatchedIds, movieFoldTitle, movieMatch, movieStats, movieCompletion, movieRecommend, movieFavoriteGenres, movieIsHiddenGem,
    movieListShareCode, movieListFromShareCode, movieDiaryCsv, movieListCsv };
}
