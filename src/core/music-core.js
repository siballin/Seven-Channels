// Shared music database client (data/music/, built by scripts/build_music_core.py), used by both the K-pop channel
// and Music Lab so the two never keep separate copies of artists, producers, releases, songs or credits.
// Ids: directory artists, groups and idols use their Wikidata id (Q…); producers tracked by Music Lab use their Music
// Lab id; other contributors, releases (release groups) and songs (recordings) use MusicBrainz ids.
// Personal data is shared too: ratings, favorites and credit corrections for songs, releases and people live in Music
// Lab's library (music-lab-data.js, loaded on every page), keyed by the same MusicBrainz ids.
// Pure helpers at the top have CommonJS exports for tests; loaders below need a browser.

const mcRoles = [
  ["production", "Production"], ["vocalProduction", "Vocal production"], ["songwriting", "Songwriting"], ["composition", "Composition"],
  ["lyrics", "Lyrics"], ["arrangement", "Arrangement"], ["programming", "Programming"], ["mixing", "Mixing"], ["mastering", "Mastering"],
  ["engineering", "Engineering"], ["performance", "Performance"], ["remix", "Remix"], ["other", "Other"]
];
const mcRoleLabels = Object.fromEntries(mcRoles);
const mcCreativeRoles = new Set(["production", "vocalProduction", "songwriting", "composition", "lyrics", "arrangement", "programming"]);

/** Search fold: accents removed, case folded, punctuation dropped; Hangul and other scripts kept. */
function mcFold(text) {
  return String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/æ/gi, "ae").replace(/ø/gi, "o").replace(/ß/g, "ss")
    .normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Match quality of a query against one name: 100 exact, 80 prefix, 60 word prefix, 40 substring, 15 in-order letters, 0 none. */
function mcMatchScore(query, name) {
  const q = mcFold(query);
  const n = mcFold(name);
  if (!q || !n) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  if (n.split(" ").some((word) => word.startsWith(q))) return 60;
  const compactQ = q.replace(/ /g, "");
  const compactN = n.replace(/ /g, "");
  if (compactN.includes(compactQ)) return compactN.startsWith(compactQ) ? 75 : 40;
  if (compactQ.length >= 3) {
    let i = 0;
    for (const ch of compactN) if (ch === compactQ[i]) i += 1;
    if (i === compactQ.length) return 15;
  }
  return 0;
}

/**
 * Ranked search over entity-like records { id, n, ko, aka, t }. Each entity appears once even when several of its
 * names match (aliases collapse onto the entity); ties favour entities with more credits or releases.
 */
function mcRank(records, query, { types = null, limit = 20 } = {}) {
  const out = [];
  for (const record of records) {
    if (types && !types.includes(record.t)) continue;
    let best = 0;
    let via = "";
    for (const [name, label] of [[record.n, ""], [record.ko, "ko"], ...(record.aka || []).map((alias) => [alias, "alias"])]) {
      const score = mcMatchScore(query, name);
      if (score > best) { best = score; via = label ? name : ""; }
    }
    if (best) out.push({ record, score: best + Math.min(9, Math.log10(1 + (record.cr || 0) + (record.rg || 0) * 3) * 3), via });
  }
  return out.sort((a, b) => b.score - a.score || String(a.record.n).localeCompare(String(b.record.n))).slice(0, limit);
}

/** Credits of one song grouped by role, in display order: [{ role, label, people: [{ id, label, source }] }]. */
function mcGroupCredits(rows) {
  const groups = new Map();
  for (const [id, role, label, source] of rows || []) {
    if (!groups.has(role)) groups.set(role, []);
    const list = groups.get(role);
    const existing = list.find((entry) => entry.id === id);
    if (existing) {
      if (label && !existing.labels.includes(label)) existing.labels.push(label);
    } else list.push({ id, labels: label ? [label] : [], source });
  }
  return mcRoles.filter(([role]) => groups.has(role)).map(([role, label]) => ({ role, label, people: groups.get(role) }));
}

/** Breadth-first shortest path between two ids over undirected weighted edges [[a, b, weight, kind]]; [] when none within maxDepth. */
function mcShortestPath(edges, from, to, maxDepth = 6) {
  if (from === to) return [from];
  const adjacency = new Map();
  for (const [a, b] of edges) {
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }
  const previous = new Map([[from, null]]);
  let frontier = [from];
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const next = [];
    for (const node of frontier) {
      for (const neighbour of adjacency.get(node) || []) {
        if (previous.has(neighbour)) continue;
        previous.set(neighbour, node);
        if (neighbour === to) {
          const path = [to];
          let step = node;
          while (step !== null) { path.unshift(step); step = previous.get(step); }
          return path;
        }
        next.push(neighbour);
      }
    }
    frontier = next;
  }
  return [];
}

/** The strongest neighbours of a node (edges sorted by weight), filtered by edge kind, capped at limit. */
function mcNeighbours(edges, id, { kinds = null, limit = 12, minWeight = 1 } = {}) {
  const out = [];
  for (const [a, b, weight, kind] of edges) {
    if (kinds && !kinds.includes(kind)) continue;
    if (weight < minWeight) continue;
    if (a === id) out.push({ id: b, weight, kind });
    else if (b === id) out.push({ id: a, weight, kind });
  }
  return out.sort((x, y) => y.weight - x.weight).slice(0, limit);
}

/**
 * Recommendations from documented connections. seeds: { artists: Set, contributors: Set, releases: Set (owned/rated),
 * likedGenres: Map(genre -> weight) }. candidates: releases { id, title, artists, genres, date, contributors: [[id, role]] }.
 * Returns [{ release, score, reasons: [text] }] — every reason names the shared producer, writer, artist or genre.
 */
function mcRecommend(candidates, seeds, names = new Map(), { limit = 24 } = {}) {
  const out = [];
  for (const release of candidates) {
    if (seeds.releases?.has(release.id)) continue;
    let score = 0;
    const reasons = [];
    const sharedPeople = new Map();
    for (const [id, role] of release.contributors || []) {
      if (seeds.contributors?.has(id) && mcCreativeRoles.has(role)) sharedPeople.set(id, role);
    }
    for (const [id, role] of sharedPeople) {
      score += role === "production" ? 3 : 2;
      reasons.push(`${mcRoleLabels[role] || role} by ${names.get(id) || "a contributor you follow"}`);
    }
    const sameArtist = (release.artists || []).filter((id) => seeds.artists?.has(id));
    if (sameArtist.length) {
      score += 2;
      reasons.push(`By ${names.get(sameArtist[0]) || "an artist you follow"}`);
    }
    const genreHits = (release.genres || []).filter((genre) => seeds.likedGenres?.has(genre));
    if (genreHits.length) {
      score += Math.min(2, genreHits.reduce((sum, genre) => sum + (seeds.likedGenres.get(genre) || 0), 0) * 0.5);
      reasons.push(`Tagged ${genreHits.slice(0, 2).join(" and ")} on MusicBrainz, like music you rated highly`);
    }
    if (score > 0) out.push({ release, score, reasons: reasons.slice(0, 3) });
  }
  return out.sort((a, b) => b.score - a.score || String(b.release.date).localeCompare(String(a.release.date))).slice(0, limit);
}

/** A stable accent hue for an id (used when no artwork colour is available). */
function mcHue(id) {
  let hash = 0;
  for (const ch of String(id || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash % 360;
}

/** iCalendar text for events [{ id, title, start, end, allDay, location, url, description }]. */
function mcIcs(events, now = new Date(), name = "Seven Channels") {
  const stamp = (value) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = (value) => String(value).slice(0, 10).replace(/-/g, "");
  const esc = (text) => String(text || "").replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${esc(name)}//EN`, "CALSCALE:GREGORIAN"];
  for (const event of events) {
    const start = Date.parse(event.start);
    if (!Number.isFinite(start)) continue;
    lines.push("BEGIN:VEVENT", `UID:${esc(event.id || event.title)}@seven-channels`, `DTSTAMP:${stamp(now)}`);
    if (event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(event.start)) {
      const next = new Date(Date.parse(`${String(event.start).slice(0, 10)}T00:00:00Z`) + 86400000).toISOString();
      lines.push(`DTSTART;VALUE=DATE:${day(event.start)}`, `DTEND;VALUE=DATE:${day(next)}`);
    } else {
      const end = Number.isFinite(Date.parse(event.end)) ? Date.parse(event.end) : start + 2 * 3600000;
      lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`);
    }
    lines.push(`SUMMARY:${esc(event.title)}`, ...(event.location ? [`LOCATION:${esc(event.location)}`] : []), ...(event.url ? [`URL:${esc(event.url)}`] : []),
      ...(event.description ? [`DESCRIPTION:${esc(event.description)}`] : []), "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/** Win statistics for music show rows [{ date, artistId, artist, song }]: totals, first wins and longest runs per song. */
function mcShowStats(wins) {
  const byArtist = new Map();
  const bySong = new Map();
  for (const win of [...wins].sort((a, b) => a.date.localeCompare(b.date))) {
    const artistKey = win.artistId || `name:${mcFold(win.artist)}`;
    const entry = byArtist.get(artistKey) || { key: artistKey, id: win.artistId, name: win.artist, wins: 0, first: win, songs: new Set() };
    entry.wins += 1;
    entry.songs.add(win.song);
    byArtist.set(artistKey, entry);
    const songKey = `${artistKey}|${mcFold(win.song)}`;
    const song = bySong.get(songKey) || { key: songKey, artist: win.artist, artistId: win.artistId, song: win.song, wins: 0, first: win.date, last: win.date };
    song.wins += 1;
    song.last = win.date;
    bySong.set(songKey, song);
  }
  return {
    artists: [...byArtist.values()].map((entry) => ({ ...entry, songs: entry.songs.size })).sort((a, b) => b.wins - a.wins),
    songs: [...bySong.values()].sort((a, b) => b.wins - a.wins || a.first.localeCompare(b.first))
  };
}

/** Collection summary for album records [{ release, format, price, currency, acquired, status, signed }]. */
function mcCollectionStats(items) {
  const owned = items.filter((item) => item.status !== "wishlist" && item.status !== "ordered");
  const spend = new Map();
  for (const item of owned) {
    const price = Number(item.price);
    if (!Number.isFinite(price) || price <= 0) continue;
    const currency = item.currency || "USD";
    spend.set(currency, (spend.get(currency) || 0) + price);
  }
  const count = (key) => {
    const map = new Map();
    for (const item of owned) {
      const value = (typeof key === "function" ? key(item) : item[key]) || "Unknown";
      map.set(value, (map.get(value) || 0) + 1);
    }
    return [...map].sort((a, b) => b[1] - a[1]);
  };
  return { owned: owned.length, wishlist: items.filter((item) => item.status === "wishlist").length, ordered: items.filter((item) => item.status === "ordered").length,
    signed: owned.filter((item) => item.signed).length, spend: [...spend], byFormat: count("format"), byArtist: count("artistName"),
    byYear: count((item) => String(item.acquired || "").slice(0, 4) || "Unknown") };
}

/** Moves item at index by delta inside a copy of the list (tier lists and rankings; also used by keyboard reordering). */
function mcMove(list, index, delta) {
  const copy = [...list];
  const target = Math.max(0, Math.min(copy.length - 1, index + delta));
  if (index < 0 || index >= copy.length || target === index) return copy;
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { mcRoles, mcRoleLabels, mcFold, mcMatchScore, mcRank, mcGroupCredits, mcShortestPath, mcNeighbours, mcRecommend, mcHue, mcIcs,
    mcShowStats, mcCollectionStats, mcMove };
}

// ---------- loaders (browser) ----------

const mcFiles = new Map();
/** Cached JSON from the site (deduplicated while in flight); a failed request isn't cached. */
function mcLoad(path) {
  if (!mcFiles.has(path)) {
    const promise = fetch(new URL(path, location.href)).then((response) => {
      if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
      return response.json();
    });
    promise.catch(() => mcFiles.delete(path));
    mcFiles.set(path, promise);
  }
  return mcFiles.get(path);
}

function mcShardKey(id) {
  const text = String(id);
  if (/^[0-9a-f]{8}-/.test(text)) return text.slice(0, 2);
  const digits = text.replace(/\D/g, "");
  return digits ? (Number(BigInt(digits) % 256n)).toString(16).padStart(2, "0") : "zz";
}

let mcIndexPromise = null;
/** The entity registry: { list, byId, byMb, byLab, crosswalk, labels, meta }. */
function mcIndex() {
  mcIndexPromise ||= Promise.all([mcLoad("data/music/index.json"), mcLoad("data/music/meta.json").catch(() => ({}))]).then(([data, meta]) => {
    const list = data.entities || [];
    const byId = new Map(list.map((entity) => [entity.id, entity]));
    const byMb = new Map();
    const byLab = new Map();
    for (const entity of list) {
      if (entity.mb && !byMb.has(entity.mb)) byMb.set(entity.mb, entity);
      if (entity.lab) byLab.set(entity.lab, entity);
    }
    return { list, byId, byMb, byLab, crosswalk: data.crosswalk || [], labels: data.labels || [], meta, generatedAt: data.generatedAt };
  });
  mcIndexPromise.catch(() => { mcIndexPromise = null; });
  return mcIndexPromise;
}

let mcReleasesPromise = null;
function mcReleases() {
  mcReleasesPromise ||= mcLoad("data/music/releases.json").then((data) => {
    const list = (data.releases || []).map(([id, title, type, secondary, date, artists, genres, tracks, credited, versions]) =>
      ({ id, title, type, secondary, date, artists, genres, tracks, credited: Boolean(credited), versions }));
    const byArtist = new Map();
    for (const release of list) for (const artist of release.artists || []) {
      if (!byArtist.has(artist)) byArtist.set(artist, []);
      byArtist.get(artist).push(release);
    }
    return { list, byId: new Map(list.map((release) => [release.id, release])), byArtist };
  });
  mcReleasesPromise.catch(() => { mcReleasesPromise = null; });
  return mcReleasesPromise;
}

let mcSongsPromise = null;
function mcSongs() {
  mcSongsPromise ||= mcLoad("data/music/songs.json").then((data) => {
    const list = (data.songs || []).map(([id, title, release, artists, length]) => ({ id, title, release, artists, length }));
    return { list, byId: new Map(list.map((song) => [song.id, song])) };
  });
  mcSongsPromise.catch(() => { mcSongsPromise = null; });
  return mcSongsPromise;
}

async function mcRelease(id) {
  const shard = await mcLoad(`data/music/releases/${mcShardKey(id)}.json`).catch(() => ({}));
  return shard[id] || null;
}

/** A contributor's detail, accepting a Music Lab id, a MusicBrainz id or a Wikidata id. */
async function mcContributor(id) {
  const index = await mcIndex();
  const entity = index.byId.get(id) || index.byLab.get(id) || index.byMb.get(id);
  const key = entity?.id || id;
  const shard = await mcLoad(`data/music/contributors/${mcShardKey(key)}.json`).catch(() => ({}));
  return shard[key] ? { ...shard[key], entity } : (entity ? { id: key, n: entity.n, roles: {}, credits: [], artists: [], years: {}, co: [], entity } : null);
}

async function mcArtist(id) {
  const shard = await mcLoad(`data/music/artists/${mcShardKey(id)}.json`).catch(() => ({}));
  return shard[id] || null;
}

let mcGraphPromise = null;
function mcGraph() {
  mcGraphPromise ||= mcLoad("data/music/graph.json").then((data) => data.edges || []);
  mcGraphPromise.catch(() => { mcGraphPromise = null; });
  return mcGraphPromise;
}

/** The song and its release detail (tracklist position, credits) for a recording id. */
async function mcSong(id) {
  const songs = await mcSongs();
  const song = songs.byId.get(id);
  if (!song) return null;
  const release = await mcRelease(song.release);
  const track = release?.tr?.find((row) => row[2] === id) || null;
  return { ...song, releaseDetail: release, track, credits: release?.cr?.[id] || [] };
}

/** Search across artists, idols, contributors, releases and (for queries of 3+ characters) songs. */
async function mcSearch(query, { types = null, limit = 30 } = {}) {
  const [index, releases] = await Promise.all([mcIndex(), mcReleases().catch(() => ({ list: [] }))]);
  const records = [...index.list];
  for (const release of releases.list) records.push({ id: release.id, t: "release", n: release.title, rg: 1, release });
  if (String(query).trim().length >= 3 && (!types || types.includes("song"))) {
    const songs = await mcSongs().catch(() => ({ list: [] }));
    const seen = new Set();
    for (const song of songs.list) {
      const key = `${mcFold(song.title)}|${(song.artists || [])[0] || ""}`;
      if (seen.has(key)) continue; // the same song on several releases appears once
      seen.add(key);
      records.push({ id: song.id, t: "song", n: song.title, song });
    }
  }
  return mcRank(records, query, { types, limit });
}

// ---------- links between the channels ----------

/** Where an entity opens. Artists, idols and releases open in the K-pop channel; people open their Music Lab profile. */
function mcHref(entity) {
  if (!entity) return "";
  const id = entity.id;
  if (entity.t === "group" || entity.t === "idol" || entity.t === "soloist") return `#kpop/artist/${id}`;
  if (entity.t === "release") return `#kpop/release/${id}`;
  if (entity.t === "song") return `#kpop/song/${id}`;
  return mcPersonHref(entity);
}

/** A person's Music Lab profile (the deeper cross-genre research view); Music Lab opens Music Lab ids and MusicBrainz ids. */
function mcPersonHref(entity) {
  if (!entity) return "#music/people";
  if (entity.lab) return `#music/person/${entity.lab}`;
  if (entity.mb) return `#music/person/${entity.mb}`;
  return `#music/search/${encodeURIComponent(entity.n || "")}`;
}

/** The K-pop channel's own view of a contributor (Producer Explorer card with K-pop credits). */
function mcKpopPersonHref(entity) {
  return `#kpop/credits/person/${encodeURIComponent(entity?.id || "")}`;
}

function mcCoverUrl(releaseGroupId, size = 500) {
  return `https://coverartarchive.org/release-group/${encodeURIComponent(releaseGroupId)}/front-${size}`;
}

// ---------- personal data shared with Music Lab ----------

/** Music Lab library record for a song (song:<recording>), album (album:<release>) or person (person:<id>), if any. */
function mcLibraryItem(key) {
  return typeof musicLabItem === "function" ? musicLabItem(key) : null;
}

/** Updates a Music Lab library record (rating 1–10, favorite, following, note) so both channels show the same thing. */
function mcLibraryUpdate(ref, changes) {
  if (typeof musicLabUpdateItem !== "function") return false;
  return musicLabUpdateItem(ref, changes);
}

/** Your credit additions for a song (Music Lab corrections, target song:<recording id>), shown on both channels. */
function mcCorrectionsFor(recordingId) {
  if (typeof musicLabGetState !== "function") return [];
  return musicLabGetState().corrections.filter((correction) => correction.target === `song:${recordingId}`);
}

/** Adds a credit correction through Music Lab (the same store Music Lab's song pages read). Returns an error text or "". */
function mcAddCorrection({ recordingId, title, role, name, person = "", source, note = "" }) {
  if (typeof musicLabCommit !== "function") return "Music Lab's data isn't available.";
  if (!mcRoleLabels[role]) return "Choose a role.";
  if (!String(name || "").trim()) return "Enter the credited name.";
  try {
    const url = new URL(source);
    if (url.protocol !== "https:") throw new Error("https");
  } catch {
    return "Add a source link (https://…) for the credit, such as the album booklet scan, label page or official post.";
  }
  musicLabCommit((next, now) => {
    next.corrections.push({ id: musicLabId("credit"), target: `song:${recordingId}`, targetTitle: String(title || "").slice(0, 200), role, name: String(name).trim().slice(0, 120),
      person, source, note: String(note || "").slice(0, 500), createdAt: now, updatedAt: now });
  });
  return "";
}

/** Average colour of an artwork image (Cover Art Archive allows cross-origin reads); null when unavailable. */
function mcArtworkColor(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, 24, 24);
        const data = context.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) {
          const max = Math.max(data[i], data[i + 1], data[i + 2]);
          const min = Math.min(data[i], data[i + 1], data[i + 2]);
          if (max - min < 18 && (max < 30 || min > 225)) continue; // skip near-black/white borders
          r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
        }
        resolve(n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null);
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
}
