// Anime hub data layer: loaders for data/anime (built by scripts/build_anime.py from AniList, AnimeThemes and Wikidata),
// live AniList requests for anything not in the snapshot, and the pure logic behind tracking, statistics, spoilers,
// franchises, discovery, the mood quiz and imports. Pure helpers come first and have CommonJS exports for tests.
//
// Your anime stay as channel entries (channel "anime", meta.source "anilist", entry.progress), exactly as before.
// The six statuses (Watching, Completed, Plan to Watch, On Hold, Dropped, Rewatching) live in entry.animeStatus and map
// onto the entry's now/next/done so the older pages keep working. Extras live in anime-state.js.

const anStatuses = [["watching", "Watching"], ["completed", "Completed"], ["plan", "Plan to Watch"], ["onhold", "On Hold"], ["dropped", "Dropped"], ["rewatching", "Rewatching"]];
const anStatusLabels = Object.fromEntries(anStatuses);
const anMangaStatuses = [["reading", "Reading"], ["completed", "Completed"], ["plan", "Plan to Read"], ["onhold", "On Hold"], ["dropped", "Dropped"], ["rereading", "Rereading"]];
const anFormatLabels = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music", MANGA: "Manga", NOVEL: "Light novel", ONE_SHOT: "One-shot" };
const anSourceLabels = { ORIGINAL: "Original", MANGA: "Manga", LIGHT_NOVEL: "Light novel", VISUAL_NOVEL: "Visual novel", VIDEO_GAME: "Video game", OTHER: "Other", NOVEL: "Novel",
  DOUJINSHI: "Doujinshi", ANIME: "Anime", WEB_NOVEL: "Web novel", LIVE_ACTION: "Live action", GAME: "Game", COMIC: "Comic", MULTIMEDIA_PROJECT: "Multimedia project", PICTURE_BOOK: "Picture book" };
const anSeasons = ["WINTER", "SPRING", "SUMMER", "FALL"];
const anSeasonLabels = { WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };

/** The anime status of a channel entry (entry.animeStatus, else derived from now/next/done). */
function anStatusOf(entry) {
  if (anStatusLabels[entry?.animeStatus]) return entry.animeStatus;
  return entry?.status === "now" ? "watching" : entry?.status === "done" ? "completed" : "plan";
}

/** The channel status (now/next/done) an anime status is stored as, so older pages still group it sensibly. */
function anEntryStatusFor(animeStatus) {
  return { watching: "now", rewatching: "now", plan: "next", onhold: "next", completed: "done", dropped: "done" }[animeStatus] || "next";
}

/** Progress for an entry: watched, total, remaining and the estimated minutes left (episodes × duration). */
function anProgress(entry, media) {
  const total = Number(media?.episodes || entry?.meta?.episodes) || null;
  const watched = Math.max(0, Math.min(Number(entry?.progress) || 0, total || 5000));
  const remaining = total ? Math.max(0, total - watched) : null;
  const duration = Number(media?.duration) || null;
  return { watched, total, remaining, minutesLeft: remaining !== null && duration ? remaining * duration : null, percent: total ? watched / total : null, duration };
}

/** Strip AniList's markup to plain text, keeping ~!spoiler!~ spans apart: [{ text, spoiler }]. */
function anSpoilerSegments(text) {
  const clean = String(text || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/?(i|b|em|strong|p|span)[^>]*>/gi, "").replace(/__(.+?)__/g, "$1").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1");
  const out = [];
  let rest = clean;
  while (rest) {
    const start = rest.indexOf("~!");
    if (start < 0) { out.push({ text: rest, spoiler: false }); break; }
    if (start > 0) out.push({ text: rest.slice(0, start), spoiler: false });
    const end = rest.indexOf("!~", start + 2);
    if (end < 0) { out.push({ text: rest.slice(start + 2), spoiler: true }); break; }
    out.push({ text: rest.slice(start + 2, end), spoiler: true });
    rest = rest.slice(end + 2);
  }
  return out.filter((segment) => segment.text.trim());
}

/** Whether episode n's details may be shown: always if spoilers are allowed, else only up to watched + 1. */
function anEpisodeVisible(n, watched, settings = {}) {
  if (settings.showAll) return true;
  return n <= (Number(watched) || 0) + 1;
}

/** Spoiler settings for a title: global settings with this title's override on top. */
function anSpoilerSettings(state, mediaId) {
  const global = (state?.spoilers || []).find((s) => s.id === "global") || {};
  const own = (state?.spoilers || []).find((s) => s.id === `m:${mediaId}`) || {};
  return { protect: own.protect ?? global.protect ?? true, showAll: own.showAll ?? false, blur: global.blur ?? true, hideTags: global.hideTags ?? true };
}

/**
 * Viewing orders for a franchise. release: by start date. mainStory: TV/movies on the prequel–sequel chain from the
 * earliest, skipping summaries and side stories. completionist: every anime entry. alternative: entries linked as
 * ALTERNATIVE. Chronological (in-story) order isn't in the data, so it's only offered from a cited curated order.
 */
function anFranchiseOrder(group, mediaById, mode = "release", curated = null) {
  const members = group.members.map((id) => mediaById.get(id)).filter(Boolean);
  const anime = members.filter((m) => m.type === "ANIME");
  const byDate = (a, b) => String(a.start || "9999").localeCompare(String(b.start || "9999")) || a.id - b.id;
  if (mode === "curated" && curated) return curated.order.map((id) => mediaById.get(id)).filter(Boolean);
  if (mode === "completionist") return [...anime].sort(byDate);
  if (mode === "alternative") {
    const alt = new Set(group.edges.filter((e) => e[2] === "ALTERNATIVE").flatMap((e) => [e[0], e[1]]));
    return anime.filter((m) => alt.has(m.id)).sort(byDate);
  }
  if (mode === "mainStory") {
    const next = new Map();
    for (const [a, b, rel] of group.edges) if (rel === "SEQUEL") next.set(a, b);
    for (const [a, b, rel] of group.edges) if (rel === "PREQUEL" && !next.has(b)) next.set(b, a);
    const isMain = (m) => m && ["TV", "TV_SHORT", "MOVIE", "ONA"].includes(m.format) && m.type === "ANIME";
    const starts = anime.filter((m) => isMain(m) && !group.edges.some((e) => (e[1] === m.id && e[2] === "SEQUEL") || (e[0] === m.id && e[2] === "PREQUEL"))).sort(byDate);
    const order = [];
    const seen = new Set();
    let cur = starts[0];
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (isMain(cur)) order.push(cur);
      cur = mediaById.get(next.get(cur.id));
    }
    return order.length ? order : anime.filter(isMain).sort(byDate);
  }
  return [...anime].sort(byDate);
}

/** Personal statistics from entries, extras and media details. Estimated time (episodes × duration) is labelled as such. */
function anStats(entryList, state, mediaById, { year = null } = {}) {
  const anime = entryList.filter((e) => e.channel === "anime");
  const tracker = new Map((state?.tracker || []).map((t) => [t.id, t]));
  const metaOf = (e) => mediaById.get(Number(e.meta?.id)) || null;
  const byStatus = Object.fromEntries(anStatuses.map(([s]) => [s, 0]));
  let episodes = 0, estMinutes = 0, rewatches = 0;
  const ratings = [];
  const genres = new Map(), studios = new Map(), decades = new Map(), formats = new Map(), months = new Map();
  for (const e of anime) {
    const status = anStatusOf(e);
    byStatus[status] += 1;
    const m = metaOf(e);
    const extra = tracker.get(`a:${e.meta?.id}`) || {};
    const watched = anProgress(e, m).watched || (status === "completed" ? Number(m?.episodes || e.meta?.episodes) || 0 : 0);
    if (year && !String(extra.completedAt || "").startsWith(String(year)) && !(state?.episodes || []).some((log) => log.aid === Number(e.meta?.id) && String(log.at).startsWith(String(year)))) continue;
    episodes += watched;
    estMinutes += watched * (Number(m?.duration) || 24);
    rewatches += Number(extra.rewatch) || 0;
    if (Number.isInteger(e.rating)) ratings.push(e.rating);
    const weight = status === "dropped" ? 0 : 1;
    for (const g of m?.genres || e.meta?.genres || []) genres.set(g, (genres.get(g) || 0) + weight);
    for (const s of (m?.studios || []).filter((s) => s[2] && s[1])) studios.set(s[0], (studios.get(s[0]) || 0) + weight);
    const y = Number(m?.year || e.meta?.year);
    if (y) decades.set(`${Math.floor(y / 10) * 10}s`, (decades.get(`${Math.floor(y / 10) * 10}s`) || 0) + 1);
    if (m?.format) formats.set(m.format, (formats.get(m.format) || 0) + 1);
    if (extra.completedAt) months.set(String(extra.completedAt).slice(0, 7), (months.get(String(extra.completedAt).slice(0, 7)) || 0) + 1);
  }
  const logs = (state?.episodes || []).filter((log) => !year || String(log.at).startsWith(String(year)));
  const days = [...new Set(logs.map((log) => String(log.at).slice(0, 10)))].sort();
  let streak = 0, best = 0, prev = null;
  for (const day of days) {
    const d = Date.parse(`${day}T12:00:00Z`);
    streak = prev !== null && d - prev === 86400000 ? streak + 1 : 1;
    best = Math.max(best, streak);
    prev = d;
  }
  const finished = byStatus.completed + byStatus.dropped;
  const sortMap = (map) => [...map].sort((a, b) => b[1] - a[1]);
  return {
    total: anime.length, byStatus, episodes, estimatedHours: Math.round(estMinutes / 60), loggedEpisodes: logs.length,
    meanRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null, ratings: Array.from({ length: 10 }, (_, i) => ratings.filter((r) => r === i + 1).length),
    completionRate: finished ? byStatus.completed / finished : null, dropRate: finished ? byStatus.dropped / finished : null, rewatches,
    genres: sortMap(genres), studios: sortMap(studios), decades: sortMap(decades), formats: sortMap(formats), months: [...months].sort(), bestStreak: best,
    activeDays: days,
  };
}

/**
 * Recommendations from documented connections: shared staff (by role), studios, AniList tags (rank-weighted) and genres
 * with titles you rated highly or favourited. Returns [{ media, score, reasons }] — every reason names its connection.
 */
function anRecommend(candidates, seeds, { names = new Map(), limit = 30, exclude = new Set() } = {}) {
  const out = [];
  for (const m of candidates) {
    if (exclude.has(m.id)) continue;
    let score = 0;
    const reasons = [];
    for (const [pid, role] of m.staffKey || []) {
      if (seeds.people?.has(pid)) {
        score += role === "director" ? 3 : role === "music" || role === "composition" ? 2 : 1.5;
        reasons.push(`${{ director: "Directed", music: "Music", composition: "Written", characterDesign: "Character design", original: "Original story" }[role] || "Credited"} by ${names.get(pid) || "someone you like"}`);
      }
    }
    for (const s of m.studios || []) if (s[2] && seeds.studios?.has(s[0])) { score += 1.5; reasons.push(`Animated by ${names.get(`s${s[0]}`) || "a studio you like"}`); }
    const tagHits = (m.tags || []).filter((t) => !t[2] && t[1] >= 60 && seeds.tags?.has(t[0]));
    if (tagHits.length) { score += Math.min(3, tagHits.length); reasons.push(`Shares ${tagHits.slice(0, 2).map((t) => t[0]).join(" and ")} with anime you rated highly`); }
    const genreHits = (m.genres || []).filter((g) => seeds.genres?.has(g));
    if (genreHits.length >= 2) { score += 0.5; reasons.push(`${genreHits.slice(0, 2).join(" + ")}, like your favourites`); }
    if (score > 0) out.push({ media: m, score: score + Math.min(1, (m.score || 0) / 100), reasons: [...new Set(reasons)].slice(0, 3) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Moods map to AniList tags and genres (documented, so each pick can say why it fits).
const anMoods = {
  dark: { label: "Dark", tags: ["Tragedy", "Gore", "Psychological", "Survival", "Death Game", "Revenge"], genres: ["Horror", "Thriller"] },
  relaxing: { label: "Relaxing", tags: ["Iyashikei", "Cute Girls Doing Cute Things", "Slice of Life", "Food", "Camping"], genres: ["Slice of Life"] },
  emotional: { label: "Emotional", tags: ["Tragedy", "Coming of Age", "Family Life", "Found Family"], genres: ["Drama"] },
  philosophical: { label: "Philosophical", tags: ["Philosophy", "Existentialism", "Religion", "Post-Apocalyptic"], genres: ["Psychological"] },
  funny: { label: "Funny", tags: ["Parody", "Surreal Comedy", "Slapstick", "Satire"], genres: ["Comedy"] },
  intense: { label: "Intense", tags: ["Survival", "Death Game", "Battle Royale", "Martial Arts"], genres: ["Action", "Thriller"] },
  atmospheric: { label: "Atmospheric", tags: ["Episodic", "Travel", "Mythology", "Rural", "Space"], genres: ["Mystery", "Supernatural"] },
  nostalgic: { label: "Nostalgic", tags: ["Coming of Age", "School", "Childhood Promise"], genres: [] },
  wholesome: { label: "Wholesome", tags: ["Iyashikei", "Found Family", "Cute Boys Doing Cute Things", "Family Life"], genres: ["Slice of Life", "Romance"] },
  mindbending: { label: "Mind-bending", tags: ["Time Manipulation", "Time Loop", "Unreliable Narrator", "Surreal Comedy", "Avant Garde", "Nonlinear"], genres: ["Psychological", "Mystery"] },
  action: { label: "Action-heavy", tags: ["Super Power", "Swordplay", "Martial Arts", "Mecha", "Guns"], genres: ["Action"] },
};

/** Filter and rank titles for the quiz: moods, commitment, era, status and demographic; each result says which answers it matched. */
function anQuiz(mediaList, answers, { exclude = new Set() } = {}) {
  const moods = (answers.moods || []).map((m) => anMoods[m]).filter(Boolean);
  const out = [];
  for (const m of mediaList) {
    if (m.type !== "ANIME" || exclude.has(m.id) || m.adult) continue;
    if (answers.length === "short" && !((m.episodes && m.episodes <= 13) || m.format === "MOVIE")) continue;
    if (answers.length === "medium" && !(m.episodes > 13 && m.episodes <= 26)) continue;
    if (answers.length === "long" && !(m.episodes > 26)) continue;
    if (answers.length === "movie" && m.format !== "MOVIE") continue;
    if (answers.era && m.year && !(m.year >= answers.era[0] && m.year <= answers.era[1])) continue;
    if (answers.finished === "finished" && m.status !== "FINISHED") continue;
    if (answers.finished === "ongoing" && m.status !== "RELEASING") continue;
    if (answers.genres?.length && !answers.genres.some((g) => (m.genres || []).includes(g))) continue;
    if (answers.demographic && !(m.tags || []).some((t) => t[0] === answers.demographic)) continue;
    let score = 0;
    const why = [];
    for (const mood of moods) {
      const hits = (m.tags || []).filter((t) => mood.tags.includes(t[0]) && t[1] >= 50).map((t) => t[0]);
      const genreHit = (m.genres || []).some((g) => mood.genres.includes(g));
      if (hits.length || genreHit) { score += hits.length * 1.5 + (genreHit ? 1 : 0); why.push(`${mood.label}: ${hits[0] || mood.genres.find((g) => (m.genres || []).includes(g))}`); }
    }
    if (moods.length && !score) continue;
    out.push({ media: m, score: score + (m.score || 0) / 50, why });
  }
  return out.sort((a, b) => b.score - a.score);
}

function anSeasonOf(month) {
  return anSeasons[Math.floor((Number(month) - 1) / 3)] || "WINTER";
}

function anCurrentSeason(now = new Date()) {
  return { season: anSeasonOf(now.getMonth() + 1), year: now.getFullYear() };
}

function anShiftSeason({ season, year }, delta) {
  const index = year * 4 + anSeasons.indexOf(season) + delta;
  return { season: anSeasons[((index % 4) + 4) % 4], year: Math.floor(index / 4) };
}

// ---------- imports ----------

/** MyAnimeList XML export -> [{ malId, title, status, watched, score, start, finish, rewatch, notes, tags }]. */
function anParseMalXml(text) {
  const out = [];
  const tag = (block, name) => {
    const match = new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`).exec(block);
    return match ? match[1].trim() : "";
  };
  const statusMap = { "Watching": "watching", "Completed": "completed", "On-Hold": "onhold", "Dropped": "dropped", "Plan to Watch": "plan", "1": "watching", "2": "completed", "3": "onhold", "4": "dropped", "6": "plan" };
  for (const block of String(text || "").split("<anime>").slice(1)) {
    const body = block.split("</anime>")[0];
    const malId = Number(tag(body, "series_animedb_id"));
    if (!malId) continue;
    const date = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000") ? value : "");
    const rewatching = tag(body, "my_rewatching") === "1";
    out.push({ malId, title: tag(body, "series_title"), episodes: Number(tag(body, "series_episodes")) || null, status: rewatching ? "rewatching" : statusMap[tag(body, "my_status")] || "plan",
      watched: Number(tag(body, "my_watched_episodes")) || 0, score: Number(tag(body, "my_score")) || null, start: date(tag(body, "my_start_date")), finish: date(tag(body, "my_finish_date")),
      rewatch: Number(tag(body, "my_times_watched")) || 0, notes: tag(body, "my_comments"), tags: tag(body, "my_tags").split(",").map((t) => t.trim()).filter(Boolean) });
  }
  return out;
}

/** AniList MediaListCollection -> the same shape as anParseMalXml, with AniList ids. */
function anParseAniList(data) {
  const statusMap = { CURRENT: "watching", COMPLETED: "completed", PLANNING: "plan", PAUSED: "onhold", DROPPED: "dropped", REPEATING: "rewatching" };
  const out = [];
  const date = (d) => (d?.year ? `${d.year}-${String(d.month || 1).padStart(2, "0")}-${String(d.day || 1).padStart(2, "0")}` : "");
  for (const list of data?.MediaListCollection?.lists || []) {
    for (const e of list.entries || []) {
      if (!e.media?.id) continue;
      out.push({ anilistId: e.media.id, malId: e.media.idMal || null, title: e.media.title?.english || e.media.title?.romaji || "", episodes: e.media.episodes || null,
        status: statusMap[e.status] || "plan", watched: e.progress || 0, score: e.score ? Math.round(e.score) || null : null, start: date(e.startedAt), finish: date(e.completedAt),
        rewatch: e.repeat || 0, notes: e.notes || "", tags: [] });
    }
  }
  return out;
}

/**
 * Plan an import: match imported rows to your entries by AniList id (MAL ids mapped via malToAnilist), then sort them into
 * new titles, unchanged ones and conflicts ({ field, mine, theirs }) for you to resolve. Nothing is written here.
 */
function anPlanImport(entryList, imported, malToAnilist = new Map()) {
  const mine = new Map(entryList.filter((e) => e.channel === "anime" && e.meta?.source === "anilist").map((e) => [Number(e.meta.id), e]));
  const plan = { add: [], same: [], conflicts: [], unmatched: [] };
  const seen = new Set();
  for (const row of imported) {
    const id = row.anilistId || malToAnilist.get(Number(row.malId));
    if (!id) { plan.unmatched.push(row); continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    const entry = mine.get(Number(id));
    if (!entry) { plan.add.push({ ...row, anilistId: id }); continue; }
    const diffs = [];
    if (anStatusOf(entry) !== row.status) diffs.push({ field: "status", mine: anStatusOf(entry), theirs: row.status });
    if ((Number(entry.progress) || 0) !== (row.watched || 0)) diffs.push({ field: "progress", mine: Number(entry.progress) || 0, theirs: row.watched || 0 });
    if (row.score && (Number(entry.rating) || null) !== row.score) diffs.push({ field: "rating", mine: Number(entry.rating) || null, theirs: row.score });
    if (diffs.length) plan.conflicts.push({ entry, row: { ...row, anilistId: id }, diffs });
    else plan.same.push(entry);
  }
  return plan;
}

/** Your anime list as MyAnimeList-compatible XML (titles with MAL ids are matched by MAL on import). */
function anMalXml(entryList, mediaById) {
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const statusName = { watching: "Watching", completed: "Completed", plan: "Plan to Watch", onhold: "On-Hold", dropped: "Dropped", rewatching: "Watching" };
  const rows = entryList.filter((e) => e.channel === "anime").map((e) => {
    const m = mediaById.get(Number(e.meta?.id));
    return `  <anime>\n    <series_animedb_id>${esc(m?.mal || 0)}</series_animedb_id>\n    <series_title><![CDATA[${e.title}]]></series_title>\n    <my_watched_episodes>${esc(Number(e.progress) || 0)}</my_watched_episodes>\n    <my_score>${esc(Number(e.rating) || 0)}</my_score>\n    <my_status>${statusName[anStatusOf(e)]}</my_status>\n    <my_rewatching>${anStatusOf(e) === "rewatching" ? 1 : 0}</my_rewatching>\n    <update_on_import>1</update_on_import>\n  </anime>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" ?>\n<myanimelist>\n  <myinfo><user_export_type>1</user_export_type></myinfo>\n${rows.join("\n")}\n</myanimelist>\n`;
}

// Staff role strings grouped the same way scripts/build_anime.py groups them ("Key Animation (eps 5, 12)" -> keyAnimation).
const anRoleGroups = [
  ["director", /^(chief |series )?director\b|^director\b/i, "Direction"], ["episodeDirector", /episode director|unit director/i, "Episode direction"],
  ["storyboard", /storyboard/i, "Storyboard"], ["composition", /series composition|script|screenplay|scenario/i, "Writing"],
  ["original", /original (creator|story|work)|original character design|^original/i, "Original work"], ["characterDesign", /character design/i, "Character design"],
  ["animationDirector", /animation director|chief animation/i, "Animation direction"], ["keyAnimation", /key animation|2nd key/i, "Key animation"],
  ["artDirector", /art director|art design|background art/i, "Art"], ["photography", /director of photography|photography|compositing|cg director/i, "Photography & CG"],
  ["music", /^music\b|composer|insert song|theme song|music director|music producer/i, "Music"], ["sound", /sound director|sound effects|sound/i, "Sound"],
  ["editing", /^edit/i, "Editing"], ["producer", /producer/i, "Production"],
];
const anRoleLabels = Object.fromEntries([...anRoleGroups.map(([key, , label]) => [key, label]), ["other", "Other"]]);

function anRoleGroup(role) {
  const text = String(role || "");
  for (const [key, pattern] of anRoleGroups) if (pattern.test(text)) return key;
  return "other";
}

/** Episode numbers named in a role: "Key Animation (eps 1, 3-5)" -> [1, 3, 4, 5]. */
function anRoleEpisodes(role) {
  const match = /\(eps?\s*([^)]*)\)/i.exec(String(role || ""));
  if (!match) return [];
  const out = [];
  for (const part of match[1].split(/[,\s]+/)) {
    const range = /^(\d+)-(\d+)$/.exec(part);
    if (range) { for (let n = Number(range[1]); n <= Math.min(Number(range[2]), Number(range[1]) + 500); n++) out.push(n); }
    else if (/^\d+$/.test(part)) out.push(Number(part));
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

function anFold(text) {
  return String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { anStatuses, anStatusLabels, anFormatLabels, anStatusOf, anEntryStatusFor, anProgress, anSpoilerSegments, anEpisodeVisible, anSpoilerSettings,
    anFranchiseOrder, anStats, anRecommend, anMoods, anQuiz, anSeasonOf, anCurrentSeason, anShiftSeason, anParseMalXml, anParseAniList, anPlanImport, anMalXml, anFold, anRoleGroup, anRoleEpisodes, anRoleLabels };
}

// ---------- loaders (browser) ----------

const anFiles = new Map();
function anLoad(path) {
  if (!anFiles.has(path)) {
    const promise = fetch(new URL(path, location.href)).then((response) => {
      if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
      return response.json();
    });
    promise.catch(() => anFiles.delete(path));
    anFiles.set(path, promise);
  }
  return anFiles.get(path);
}

const anShard = (id) => (Number(id) % 256).toString(16).padStart(2, "0");

let anIndexPromise = null;
/** Media rows (anime + manga), studios, and lookup maps. */
function anIndex() {
  anIndexPromise ||= Promise.all([anLoad("data/anime/index.json"), anLoad("data/anime/meta.json").catch(() => ({}))]).then(([data, meta]) => {
    const media = data.media.map((row) => Object.fromEntries(data.fields.map((field, i) => [field, row[i]])));
    for (const m of media) m.title = m.english || m.romaji;
    const byId = new Map(media.map((m) => [m.id, m]));
    // MyAnimeList numbers anime and manga separately, so the two lookups are kept apart.
    const byMal = new Map(media.filter((m) => m.mal && m.type === "ANIME").map((m) => [m.mal, m]));
    const byMalManga = new Map(media.filter((m) => m.mal && m.type === "MANGA").map((m) => [m.mal, m]));
    const studios = new Map(data.studios.map(([id, name, anim, count, founded]) => [id, { id, name, anim, count, founded }]));
    return { media, byId, byMal, byMalManga, studios, anime: media.filter((m) => m.type === "ANIME"), manga: media.filter((m) => m.type === "MANGA"), meta, generatedAt: data.generatedAt };
  });
  anIndexPromise.catch(() => { anIndexPromise = null; });
  return anIndexPromise;
}

let anPeoplePromise = null;
function anPeople() {
  anPeoplePromise ||= anLoad("data/anime/people.json").then((data) => {
    const list = data.people.map(([id, name, native, alt, image, occupations, language, credits, voices]) => ({ id, name, native, alt, image, occupations, language, credits, voices }));
    return { list, byId: new Map(list.map((p) => [p.id, p])) };
  });
  anPeoplePromise.catch(() => { anPeoplePromise = null; });
  return anPeoplePromise;
}

let anCharactersPromise = null;
function anCharacters() {
  anCharactersPromise ||= anLoad("data/anime/characters.json").then((data) => {
    const list = data.characters.map(([id, name, native, alt, image, favourites, media]) => ({ id, name, native, alt, image, favourites, media }));
    return { list, byId: new Map(list.map((c) => [c.id, c])) };
  });
  anCharactersPromise.catch(() => { anCharactersPromise = null; });
  return anCharactersPromise;
}

async function anDetail(id) {
  const shard = await anLoad(`data/anime/media/${anShard(id)}.json`).catch(() => ({}));
  return shard[String(id)] || null;
}

async function anPerson(id) {
  const shard = await anLoad(`data/anime/people/${anShard(id)}.json`).catch(() => ({}));
  return shard[String(id)] || null;
}

async function anCharacter(id) {
  const shard = await anLoad(`data/anime/chars/${anShard(id)}.json`).catch(() => ({}));
  return shard[String(id)] || null;
}

const anStudiosData = () => anLoad("data/anime/studios.json").then((d) => d.studios || {});
const anFranchises = () => anLoad("data/anime/franchises.json").then((d) => d.franchises || []);
const anSchedule = () => anLoad("data/anime/schedule.json");
const anThemes = () => anLoad("data/anime/themes.json").then((d) => d.themes || {});
const anCrosswalk = () => anLoad("data/anime/crosswalk.json");
const anGraph = () => anLoad("data/anime/graph.json").then((d) => d.edges || []);

/** Live AniList GraphQL (cached for the visit), for anything the snapshot doesn't hold. */
const anLiveCache = new Map();
function anAniList(query, variables = {}) {
  const key = JSON.stringify([query, variables]);
  if (!anLiveCache.has(key)) {
    const promise = (typeof mediaHubAniList === "function" ? mediaHubAniList(query, variables) : fetch("https://graphql.anilist.co", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables })
    }).then((r) => r.json()).then((d) => { if (d.errors?.length) throw new Error(d.errors[0].message); return d.data; }));
    promise.catch(() => anLiveCache.delete(key));
    anLiveCache.set(key, promise);
  }
  return anLiveCache.get(key);
}

/** AnimeThemes, live, for a title the snapshot has no themes for (the API allows browser requests). */
async function anLiveThemes(anilistId) {
  const url = `https://api.animethemes.moe/anime?${new URLSearchParams({ "filter[has]": "resources", "filter[site]": "AniList", "filter[external_id]": String(anilistId),
    include: "animethemes.animethemeentries.videos,animethemes.song.artists,resources" })}`;
  const data = await fetch(url, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const themes = [];
  for (const anime of data?.anime || []) for (const theme of anime.animethemes || []) {
    const entry = (theme.animethemeentries || [])[0] || {};
    const video = (entry.videos || [])[0]?.basename;
    themes.push({ type: theme.type, seq: theme.sequence || 1, song: theme.song?.title || "", artists: (theme.song?.artists || []).map((a) => [a.name, a.artistsong?.as || ""]),
      episodes: entry.episodes || "", spoiler: Boolean(entry.spoiler), nsfw: Boolean(entry.nsfw), slug: theme.slug || "", video: video ? `https://animethemes.moe/video/${video}` : "" });
  }
  return themes;
}

// ---------- your anime (channel entries) ----------

function anEntries() {
  return (typeof entries !== "undefined" ? entries : []).filter((e) => e.channel === "anime");
}

/** Your entry for an AniList id, if any. */
function anEntry(anilistId) {
  return anEntries().find((e) => e.meta?.source === "anilist" && Number(e.meta.id) === Number(anilistId)) || null;
}

/** Create or update your entry for a title (keeps the classic fields so the older list still works). */
function anSetStatus(media, status) {
  let entry = anEntry(media.id);
  if (!status) {
    if (entry && confirm(`Remove “${entry.title}” from your anime?`)) { entries = entries.filter((e) => e.id !== entry.id); saveEntries(); }
    return null;
  }
  if (!entry) {
    entry = { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`, channel: "anime", title: media.title || media.romaji, note: "",
      status: anEntryStatusFor(status), created: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase(), meta: anEntryMeta(media), progress: 0 };
    entries = [entry, ...entries];
  }
  entry.animeStatus = status;
  entry.status = anEntryStatusFor(status);
  if (status === "completed" && media.episodes) entry.progress = media.episodes;
  const extra = animeGetState().tracker.find((t) => t.id === `a:${media.id}`) || { id: `a:${media.id}` };
  const today = new Date().toISOString().slice(0, 10);
  if (status === "watching" && !extra.startedAt) animePut("tracker", { ...extra, startedAt: today });
  if (status === "completed") animePut("tracker", { ...extra, completedAt: today, startedAt: extra.startedAt || "" });
  if (status === "rewatching") animePut("tracker", { ...extra, rewatch: (Number(extra.rewatch) || 0) + 1 });
  saveEntries();
  return entry;
}

function anEntryMeta(media) {
  const meta = { source: "anilist", id: String(media.id), title: media.title || media.romaji, altTitle: media.romaji !== media.title ? media.romaji : "", year: media.year || undefined,
    poster: media.cover || "", url: `https://anilist.co/anime/${media.id}`, genres: (media.genres || []).slice(0, 3), episodes: media.episodes || undefined, format: media.format || undefined };
  return typeof cleanMediaMeta === "function" ? cleanMediaMeta(meta, "anime") || meta : meta;
}

/** Mark the next episode watched (logs it for the diary and streaks); completes the title on its last episode. */
function anWatchNext(media) {
  const entry = anEntry(media.id) || anSetStatus(media, "watching");
  const progress = anProgress(entry, media);
  if (progress.total && progress.watched >= progress.total) return entry;
  entry.progress = progress.watched + 1;
  if (anStatusOf(entry) === "plan" || anStatusOf(entry) === "onhold") { entry.animeStatus = "watching"; entry.status = "now"; }
  animePut("episodes", { id: `ep:${media.id}:${entry.progress}:${Date.now()}`, aid: media.id, ep: entry.progress, at: new Date().toISOString() });
  saveEntries();
  if (progress.total && entry.progress >= progress.total && anStatusOf(entry) !== "rewatching") anSetStatus(media, "completed");
  return entry;
}

function anSetRating(media, rating) {
  const entry = anEntry(media.id) || anSetStatus(media, "completed");
  if (rating) entry.rating = rating;
  else delete entry.rating;
  saveEntries();
}
