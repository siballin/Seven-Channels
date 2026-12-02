// Music Lab data layer: credit roles, the MusicBrainz snapshot and live client, and the personal library.
// Writing credits come from MusicBrainz works (writer, lyricist, composer); production, arrangement,
// engineering and performance credits come from recordings. They are never merged into one another.

const musicLabSnapshotUrl = "data/music-lab.json";
const musicLabStorageKey = "seven-channels.music-lab.v1";
const musicLabCacheKey = "seven-channels.music-lab-cache.v1";
const musicLabMb = "https://musicbrainz.org/ws/2";
const musicLabCacheDays = 7;
const musicLabCacheLimit = 150;

const musicLabRoles = [
  ["songwriting", "Songwriting"],
  ["lyrics", "Lyrics"],
  ["composition", "Composition"],
  ["production", "Production"],
  ["vocalProduction", "Vocal production"],
  ["arrangement", "Arrangement"],
  ["mixing", "Mixing"],
  ["mastering", "Mastering"],
  ["engineering", "Engineering"],
  ["programming", "Programming"],
  ["performance", "Performance"],
  ["remix", "Remix"],
  ["other", "Other"]
];
const musicLabRoleLabels = Object.fromEntries(musicLabRoles);

function musicLabCategory(kind, type) {
  const value = String(type || "").toLowerCase();
  if (kind === "work") {
    if (value === "writer") return "songwriting";
    if (value === "lyricist" || value === "translator") return "lyrics";
    if (value === "composer") return "composition";
    if (/arranger|orchestrator/.test(value)) return "arrangement";
    return "other";
  }
  if (value === "producer" || value === "production") return "production";
  if (/arranger|orchestrator/.test(value)) return "arrangement";
  if (value === "mix") return "mixing";
  if (value === "mastering") return "mastering";
  if (["engineer", "audio", "sound", "recording", "balance", "editor", "field recordist"].includes(value)) return "engineering";
  if (value === "programming") return "programming";
  if (["vocal", "instrument", "performer", "performing orchestra", "conductor", "chorus master", "concertmaster"].includes(value)) return "performance";
  if (value === "remixer") return "remix";
  return "other";
}

// Older snapshots filed lyrics with songwriting and mixing/mastering with engineering; the role text tells them apart.
function musicLabRefineCategory(category, label) {
  const text = String(label || "").toLowerCase();
  if (category === "songwriting" && /lyric|words by/.test(text) && !/writ/.test(text)) return "lyrics";
  if (category === "engineering" && /master/.test(text)) return "mastering";
  if (category === "engineering" && /\bmix|mixed|mixing/.test(text) && !/remix/.test(text)) return "mixing";
  if (category === "engineering" && /remix/.test(text)) return "remix";
  return musicLabRoleLabels[category] ? category : "other";
}

function musicLabCapitalize(text) {
  const value = String(text || "");
  return value ? value[0].toUpperCase() + value.slice(1) : "";
}

// A readable label for one credit, e.g. "Co-producer", "Mix engineer (assistant)", "Background vocals".
function musicLabRoleLabel(kind, type, attributes = []) {
  const value = String(type || "").toLowerCase();
  const attrs = attributes.map((item) => String(item).toLowerCase());
  const extra = attrs.filter((item) => !["co", "executive", "additional", "assistant", "associate", "guest", "solo"].includes(item));
  const prefix = attrs.includes("executive") ? "Executive " : attrs.includes("co") ? "Co-" : attrs.includes("assistant") ? "Assistant " : attrs.includes("additional") ? "Additional " : attrs.includes("associate") ? "Associate " : "";
  const engineers = { engineer: "engineer", audio: "audio engineer", sound: "sound engineer", mix: "mix engineer", recording: "recording engineer", mastering: "mastering engineer", balance: "balance engineer", editor: "editor", "field recordist": "field recordist" };
  let label;
  if (kind === "work" && value === "writer") label = "Writer";
  else if (kind === "work" && value === "lyricist") label = "Lyricist";
  else if (kind === "work" && value === "composer") label = "Composer";
  else if (value === "producer" || value === "production") label = `${prefix}producer`;
  else if (engineers[value]) label = `${prefix}${engineers[value]}`;
  else if (value === "vocal") label = extra.length ? extra.map(musicLabCapitalize).join(", ") : "Vocals";
  else if (value === "instrument") label = extra.length ? extra.map(musicLabCapitalize).join(", ") : "Instruments";
  else if (value === "vocal arranger") label = "Vocal arranger";
  else if (value === "instrument arranger") label = extra.length ? `${extra.map(musicLabCapitalize).join(", ")} arranger` : "Instrument arranger";
  else if (value === "programming") label = extra.length ? `${extra.map(musicLabCapitalize).join(", ")} programming` : "Programming";
  else if (value === "remixer") label = "Remixer";
  else if (value === "translator") label = "Lyrics translation";
  else label = musicLabCapitalize(value);
  return musicLabCapitalize(label.trim());
}

function musicLabText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function musicLabIsMbid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

function musicLabNormalizeName(text) {
  return String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function musicLabYear(date) {
  return /^\d{4}/.test(date || "") ? date.slice(0, 4) : "";
}

function musicLabArtistLine(artists) {
  return (artists || []).map((artist) => `${artist.name}${artist.join || ""}`).join("").trim();
}

function musicLabCover(release) {
  if (release?.id) return `https://coverartarchive.org/release/${encodeURIComponent(release.id)}/front-250`;
  if (release?.group?.id) return `https://coverartarchive.org/release-group/${encodeURIComponent(release.group.id)}/front-250`;
  return "";
}

// ---------- Parsing MusicBrainz responses (same shapes as scripts/update_music_lab.py) ----------

function musicLabPersonRef(relation) {
  const artist = relation.artist || {};
  return { type: relation.type || "", attributes: [...(relation.attributes || [])].sort(), id: artist.id || "", name: relation["target-credit"] || artist.name || "" };
}

function musicLabPickRelease(releases) {
  if (!Array.isArray(releases) || !releases.length) return null;
  const rank = { Album: 0, EP: 1, Single: 2 };
  const key = (release) => {
    const group = release["release-group"] || {};
    const secondary = group["secondary-types"] || [];
    return [release.status === "Official" ? 0 : 1,
      secondary.some((kind) => ["Compilation", "Live", "Remix", "DJ-mix", "Soundtrack"].includes(kind)) ? 1 : 0,
      rank[group["primary-type"]] ?? 3, release.date || "9999"];
  };
  const compare = (a, b) => {
    const left = key(a);
    const right = key(b);
    for (let index = 0; index < left.length; index++) {
      if (left[index] < right[index]) return -1;
      if (left[index] > right[index]) return 1;
    }
    return 0;
  };
  const release = [...releases].sort(compare)[0];
  const group = release["release-group"] || {};
  return { id: release.id || "", title: release.title || "", date: release.date || "",
    group: { id: group.id || "", title: group.title || "", type: group["primary-type"] || "", secondary: group["secondary-types"] || [] } };
}

function musicLabStreamingLinks(relations) {
  const hosts = { "open.spotify.com": "spotify", "music.apple.com": "appleMusic", "itunes.apple.com": "appleMusic",
    "www.youtube.com": "youtube", "youtube.com": "youtube", "music.youtube.com": "youtubeMusic", "youtu.be": "youtube" };
  const links = {};
  for (const relation of relations || []) {
    const resource = relation.url?.resource || "";
    try {
      const kind = hosts[new URL(resource).hostname];
      if (kind && !links[kind]) links[kind] = resource;
    } catch {
      // Not a URL.
    }
  }
  return links;
}

function musicLabParseRecording(data) {
  const relations = data.relations || [];
  const writers = [];
  const works = [];
  for (const relation of relations) {
    if (relation["target-type"] !== "work") continue;
    const work = relation.work || {};
    if (work.id) works.push(work.id);
    for (const inner of work.relations || []) {
      if (inner["target-type"] === "artist") writers.push({ ...musicLabPersonRef(inner), work: work.id || "" });
    }
  }
  return {
    id: data.id || "", title: data.title || "", length: data.length ?? null, date: data["first-release-date"] || "",
    artists: (data["artist-credit"] || []).map((item) => ({ id: item.artist?.id || "", name: item.name || item.artist?.name || "", join: item.joinphrase || "" })),
    credits: relations.filter((relation) => relation["target-type"] === "artist").map(musicLabPersonRef),
    writers, works, release: musicLabPickRelease(data.releases), links: musicLabStreamingLinks(relations)
  };
}

// ---------- Live MusicBrainz client: one request at a time, at most one per second, cached ----------

let musicLabQueue = Promise.resolve();
let musicLabLastRequest = 0;

function musicLabReadCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(musicLabCacheKey) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function musicLabWriteCache(url, data) {
  try {
    const cache = musicLabReadCache();
    cache[url] = { t: Date.now(), data };
    const keys = Object.keys(cache).sort((a, b) => cache[a].t - cache[b].t);
    while (keys.length > musicLabCacheLimit) delete cache[keys.shift()];
    localStorage.setItem(musicLabCacheKey, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: the page still works without the cache.
  }
}

function musicLabSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function musicLabFetchJson(url, { spacing = 1100, cache = true } = {}) {
  if (cache) {
    const hit = musicLabReadCache()[url];
    if (hit && Date.now() - hit.t < musicLabCacheDays * 86400000) return hit.data;
  }
  const task = musicLabQueue.then(async () => {
    let delay = 1500;
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = musicLabLastRequest + spacing - Date.now();
      if (wait > 0) await musicLabSleep(wait);
      musicLabLastRequest = Date.now();
      let response;
      try {
        response = await fetch(url, { headers: { Accept: "application/json" } });
      } catch (error) {
        if (attempt === 3) throw new Error("Couldn’t reach MusicBrainz. Check your connection and try again.");
        await musicLabSleep(delay);
        delay *= 2;
        continue;
      }
      if (response.status === 404) return null;
      if (response.status === 503 || response.status === 429) {
        if (attempt === 3) throw new Error("MusicBrainz is busy right now. Try again in a minute.");
        await musicLabSleep(delay);
        delay *= 2;
        continue;
      }
      if (!response.ok) throw new Error(`MusicBrainz request failed (${response.status}).`);
      return response.json();
    }
    return null;
  });
  musicLabQueue = task.catch(() => {});
  const data = await task;
  if (cache && data) musicLabWriteCache(url, data);
  return data;
}

function musicLabMbFetch(path) {
  return musicLabFetchJson(`${musicLabMb}/${path}${path.includes("?") ? "&" : "?"}fmt=json`);
}

// ---------- Snapshot ----------

let musicLabSnapshot = null;
let musicLabSnapshotPromise = null;
let musicLabSnapshotError = "";

function musicLabLoadSnapshot() {
  if (!musicLabSnapshotPromise) {
    musicLabSnapshotPromise = fetch(musicLabSnapshotUrl)
      .then((response) => {
        if (!response.ok) throw new Error(`The Music Lab snapshot couldn’t be loaded (${response.status}).`);
        return response.json();
      })
      .then((data) => {
        musicLabSnapshot = musicLabIndexSnapshot(data);
        musicLabSnapshotError = "";
        musicLabApplyIdentity(musicLabSnapshot);
        return musicLabSnapshot;
      })
      .catch((error) => {
        console.error("Could not load Music Lab data.", error);
        musicLabSnapshotError = error.message || "The Music Lab snapshot couldn’t be loaded.";
        musicLabSnapshotPromise = null;
        return null;
      });
  }
  return musicLabSnapshotPromise;
}

const musicLabSourceLabels = { musicbrainz: "MusicBrainz", discogs: "Discogs", genius: "Genius", curated: "Curated" };

function musicLabPersonNames(person) {
  return new Set([person.name, person.mbName, ...(person.aliases || [])].filter(Boolean).map(musicLabNormalizeName));
}

// Every credit on a recording from every source, as { category, label, name, as, id (MusicBrainz), source }.
// Discogs and Genius names are tied to a MusicBrainz person only through that person's Discogs ID, a credit
// on the same recording, or a tracked person's name or alias, never through a global name lookup.
function musicLabRecordingEntries(recording, snapshot = musicLabSnapshot) {
  const entries = [];
  const local = new Map();
  for (const artist of recording.artists || []) if (artist.id) local.set(musicLabNormalizeName(artist.name), artist.id);
  const mbOriginal = (credit) => [credit.type, ...(credit.attributes || [])].filter(Boolean).join(" · ");
  for (const credit of recording.writers || []) {
    entries.push({ category: musicLabCategory("work", credit.type), label: musicLabRoleLabel("work", credit.type, credit.attributes), name: credit.artistName || credit.name, as: credit.artistName ? credit.name : "", id: credit.id, source: "musicbrainz",
      evidence: { url: credit.work ? `https://musicbrainz.org/work/${credit.work}` : recording.id ? `https://musicbrainz.org/recording/${recording.id}` : "", retrievedAt: recording.fetchedAt || "", original: mbOriginal(credit), sourceType: "database (work)" } });
    if (credit.id) local.set(musicLabNormalizeName(credit.name), credit.id);
  }
  for (const credit of recording.credits || []) {
    entries.push({ category: musicLabCategory("recording", credit.type), label: musicLabRoleLabel("recording", credit.type, credit.attributes), name: credit.artistName || credit.name, as: credit.artistName ? credit.name : "", id: credit.id, source: "musicbrainz",
      evidence: { url: recording.id ? `https://musicbrainz.org/recording/${recording.id}` : "", retrievedAt: recording.fetchedAt || "", original: mbOriginal(credit), sourceType: "database (recording)" } });
    if (credit.id) local.set(musicLabNormalizeName(credit.name), credit.id);
  }
  const resolve = (name, discogsId) => (discogsId && snapshot?.discogsPeople?.get(discogsId)) || local.get(musicLabNormalizeName(name)) || snapshot?.trackedNames?.get(musicLabNormalizeName(name)) || "";
  const stored = (recording.id && snapshot?.recordings?.[recording.id]) || recording;
  // A song can appear on several Discogs releases (album, single, vinyl); use every version tied to this recording.
  const tracks = musicLabDiscogsTracksFor(recording, snapshot);
  const seen = new Set();
  for (const track of tracks) {
    for (const credit of track.credits || []) {
      const key = `${credit.category}|${credit.label}|${credit.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ category: musicLabRefineCategory(credit.category, credit.label), label: credit.label, name: credit.name, as: credit.as || "", id: resolve(credit.name, credit.id) || resolve(credit.as || ""), source: "discogs", discogsId: credit.id || 0,
        evidence: { url: track.url || "", retrievedAt: track.fetchedAt || "", original: credit.label, release: track.releaseTitle || "", sourceType: "liner notes (Discogs)" } });
    }
  }
  const song = snapshot?.geniusSongs?.[recording.geniusId || stored.genius || tracks.find((item) => item.genius)?.genius];
  for (const credit of song?.credits || []) {
    entries.push({ category: musicLabRefineCategory(credit.category, credit.label), label: credit.label, name: credit.name, id: resolve(credit.name), source: "genius",
      evidence: { url: song.url || "", retrievedAt: song.fetchedAt || "", original: credit.label, sourceType: "community-edited (Genius)" } });
  }
  return entries;
}

function musicLabDiscogsTracksFor(recording, snapshot = musicLabSnapshot) {
  if (recording.discogsTrack) return [recording.discogsTrack];
  const stored = (recording.id && snapshot?.recordings?.[recording.id]) || recording;
  const tracks = [];
  if (stored.discogs && snapshot?.discogsTracks?.[stored.discogs]) tracks.push(snapshot.discogsTracks[stored.discogs]);
  for (const track of (recording.id && snapshot?.tracksByRecording?.get(recording.id)) || []) if (!tracks.includes(track)) tracks.push(track);
  return tracks;
}

function musicLabSourceLinks(recording, snapshot = musicLabSnapshot) {
  const stored = (recording.id && snapshot?.recordings?.[recording.id]) || recording;
  const track = musicLabDiscogsTracksFor(recording, snapshot)[0];
  const song = snapshot?.geniusSongs?.[recording.geniusId || stored.genius || track?.genius];
  const links = [];
  if (recording.id) links.push(["musicbrainz", `https://musicbrainz.org/recording/${recording.id}`]);
  if (track?.url) links.push(["discogs", track.url]);
  if (song?.url) links.push(["genius", song.url]);
  return links;
}

function musicLabEntryIsPerson(entry, person, names = musicLabPersonNames(person)) {
  if (entry.id && entry.id === person.mbid) return true;
  if (entry.discogsId && (person.discogsIds || []).includes(entry.discogsId)) return true;
  return names.has(musicLabNormalizeName(entry.name)) || (entry.as && names.has(musicLabNormalizeName(entry.as)));
}

// Turns a person's credits into song rows: one row per recording, with every role they hold on it and its source.
function musicLabPersonSongs(person, recordings, works, context = null) {
  const rows = new Map();
  const addRole = (row, role) => {
    if (!row.roles.some((item) => item.category === role.category && item.label === role.label && item.source === role.source)) row.roles.push(role);
  };
  for (const credit of person.credits || []) {
    const recordingId = credit.kind === "recording" ? credit.id : works?.[credit.id]?.recording || null;
    const key = recordingId || `${credit.kind}:${credit.id}`;
    const recording = recordingId ? recordings[recordingId] || null : null;
    const row = rows.get(key) || { key, recordingId, recording, title: recording?.title || credit.title, roles: [], workIds: [] };
    if (credit.kind === "work") row.workIds.push(credit.id);
    addRole(row, { category: musicLabCategory(credit.kind, credit.type), label: musicLabRoleLabel(credit.kind, credit.type, credit.attributes), kind: credit.kind, source: "musicbrainz" });
    rows.set(key, row);
  }
  if (!context) return [...rows.values()];
  // Discogs-credited tracks: on a recording already in the snapshot, or a Discogs-only song.
  for (const key of person.discogsTracks || []) {
    const track = context.discogsTracks?.[key];
    if (!track) continue;
    const recording = track.recording ? recordings[track.recording] : null;
    const rowKey = recording ? recording.id : `discogs:${key}`;
    if (!rows.has(rowKey)) {
      const pseudo = recording || { id: "", title: track.title, length: null, date: track.year ? String(track.year) : "",
        artists: (track.artists || []).map((name) => ({ id: "", name, join: "" })).map((artist, index, list) => ({ ...artist, join: index < list.length - 1 ? ", " : "" })),
        release: { id: "", title: track.releaseTitle, date: track.year ? String(track.year) : "", group: { id: "", title: track.releaseTitle, type: "" } },
        discogsTrack: track, geniusId: track.genius || "", externalUrl: track.url };
      rows.set(rowKey, { key: rowKey, recordingId: recording?.id || null, recording: pseudo, title: track.title, roles: [], workIds: [], discogsOnly: !recording });
    }
  }
  const names = musicLabPersonNames(person);
  for (const row of rows.values()) {
    if (!row.recording) continue;
    for (const entry of musicLabRecordingEntries(row.recording, context)) {
      if (entry.source !== "musicbrainz" && musicLabEntryIsPerson(entry, person, names)) addRole(row, { category: entry.category, label: entry.label, source: entry.source });
    }
  }
  return musicLabMergeSongRows([...rows.values()].filter((row) => row.roles.length));
}

// One row per song: versions of the same title by the same lead artist (explicit/clean, singles, vinyl pressings)
// are merged, keeping a MusicBrainz recording when there is one and the earliest date, with every role combined.
function musicLabMergeSongRows(rows) {
  const date = (row) => row.recording?.release?.date || row.recording?.date || "9999";
  const merged = new Map();
  for (const row of rows) {
    const lead = musicLabNormalizeName(row.recording?.artists?.[0]?.name || "");
    const key = `${musicLabNormalizeName(row.title)}|${lead}`;
    const current = merged.get(key);
    if (!current) {
      merged.set(key, { ...row, roles: [...row.roles], versions: 1 });
      continue;
    }
    const better = (!current.recording?.id && row.recording?.id) || (Boolean(current.recording?.id) === Boolean(row.recording?.id) && date(row) < date(current));
    const base = better ? { ...row, roles: [...current.roles], versions: current.versions } : current;
    for (const role of row.roles) {
      if (!base.roles.some((item) => item.category === role.category && item.label === role.label && item.source === role.source)) base.roles.push(role);
    }
    base.discogsOnly = Boolean(current.discogsOnly && row.discogsOnly);
    base.versions += 1;
    merged.set(key, base);
  }
  return [...merged.values()];
}

// Stable ids: newer snapshots carry them; older ones keyed people by MusicBrainz ID, which then serves as the id.
function musicLabPersonId(person) {
  return person.id || person.key || person.mbid || `p-${musicLabNormalizeName(person.name).replace(/ /g, "-")}`;
}

// Old key -> stable id, for routes and saved data: MusicBrainz IDs and legacy keys of tracked producers.
function musicLabIdentityFromSnapshot(snapshot) {
  const map = new Map();
  for (const person of snapshot?.people || []) {
    for (const old of [person.mbid, ...(person.legacyKeys || [])]) if (old && old !== person.id) map.set(old, person.id);
  }
  return map;
}

// Resolves a route or saved-data id to a tracked producer: stable id first, then MusicBrainz ID or a legacy key.
function musicLabResolvePerson(id, snapshot = musicLabSnapshot) {
  if (!snapshot || !id) return null;
  return snapshot.byKey?.get(id) || snapshot.byId?.get(id) || snapshot.byKey?.get(snapshot.legacy?.get(id)) || null;
}

// Once the snapshot is known, migrate saved data to stable ids; save and sync only if anything changed.
function musicLabApplyIdentity(snapshot) {
  const map = musicLabIdentityFromSnapshot(snapshot);
  if (!map.size) return false;
  musicLabIdentityMap = map;
  const before = JSON.stringify(musicLabGetState());
  musicLabState = musicLabNormalizeState(musicLabState);
  if (JSON.stringify(musicLabState) === before) return false;
  musicLabPersist();
  musicLabOnChange?.();
  return true;
}

function musicLabIndexSnapshot(data) {
  const recordings = data?.recordings && typeof data.recordings === "object" ? data.recordings : {};
  const works = data?.works && typeof data.works === "object" ? data.works : {};
  const people = (Array.isArray(data?.people) ? data.people : []).filter((person) => person && person.name);
  const byId = new Map();
  const byKey = new Map();
  const trackedNames = new Map();
  const discogsPeople = new Map();
  for (const person of people) {
    person.id = musicLabPersonId(person);
    person.kind = person.kind || (person.type === "Group" ? "group" : "person");
    byKey.set(person.id, person);
    if (!person.mbid) continue;
    byId.set(person.mbid, person);
    for (const name of musicLabPersonNames(person)) trackedNames.set(name, person.mbid);
    for (const id of person.discogsIds || []) discogsPeople.set(id, person.mbid);
  }
  const discogsTracks = data?.discogsTracks || {};
  const tracksByRecording = new Map();
  for (const track of Object.values(discogsTracks)) {
    if (!track.recording) continue;
    if (!tracksByRecording.has(track.recording)) tracksByRecording.set(track.recording, []);
    tracksByRecording.get(track.recording).push(track);
  }
  const context = { recordings, discogsTracks, tracksByRecording, geniusSongs: data?.geniusSongs || {}, trackedNames, discogsPeople };
  const curated = data?.curated && typeof data.curated === "object" ? data.curated : { producers: {}, disputes: [] };
  const catalog = musicLabBuildCatalog({ ...context, people, curated });
  for (const person of people) {
    // Every documented song for this person across sources, plus credits whose song details aren't collected yet.
    const rows = musicLabCatalogRows(catalog, person.id);
    const known = new Set(rows.map((row) => row.recordingId).filter(Boolean));
    for (const row of musicLabPersonSongs(person, recordings, works)) if (!row.recording && !known.has(row.recordingId)) rows.push(row);
    person.songs = rows;
    person.curated = curated.producers?.[person.id] || {};
  }
  // Every credited name across the snapshot, for search and related songs.
  const contributors = new Map();
  const songsByContributor = new Map();
  for (const recording of Object.values(recordings)) {
    const names = [...(recording.credits || []), ...(recording.writers || []), ...(recording.artists || []).map((artist) => ({ ...artist, type: "artist" }))];
    for (const person of names) {
      if (!person.id) continue;
      if (!contributors.has(person.id)) contributors.set(person.id, person.name);
      if (!songsByContributor.has(person.id)) songsByContributor.set(person.id, new Set());
      songsByContributor.get(person.id).add(recording.id);
    }
  }
  const generated = Date.parse(data?.generatedAt || "");
  return {
    generatedAt: data?.generatedAt || "",
    // "stale" is only about age; credits still being collected ("incomplete") is normal and noted in the footer.
    stale: !Number.isFinite(generated) || Date.now() - generated > 3 * 86400000,
    incomplete: !data?.complete,
    sources: Array.isArray(data?.sources) ? data.sources : [],
    sourceStatus: data?.sourceStatus || {},
    people, byId, byKey, legacy: musicLabIdentityFromSnapshot({ people }), recordings, works, contributors, songsByContributor, catalog, curated, ...context
  };
}

// ---------- Live profiles (for MusicBrainz artists outside the snapshot) ----------

const musicLabLiveProfiles = new Map();

async function musicLabFetchLivePerson(mbid) {
  if (musicLabLiveProfiles.has(mbid)) return musicLabLiveProfiles.get(mbid);
  const [artist, groups] = [await musicLabMbFetch(`artist/${mbid}?inc=aliases+url-rels+recording-rels+work-rels`),
    await musicLabMbFetch(`release-group?artist=${mbid}&limit=100`)];
  if (!artist) return null;
  const links = {};
  for (const relation of artist.relations || []) {
    if (relation["target-type"] !== "url") continue;
    const resource = relation.url?.resource || "";
    let host = "";
    try { host = new URL(resource).hostname.replace(/^www\./, ""); } catch { continue; }
    const kind = relation.type === "official homepage" ? "homepage" : relation.type === "wikidata" ? "wikidata" : relation.type === "wikipedia" ? "wikipedia"
      : { "open.spotify.com": "spotify", "music.apple.com": "appleMusic", "instagram.com": "instagram", "twitter.com": "x", "x.com": "x", "youtube.com": "youtube", "soundcloud.com": "soundcloud", "tiktok.com": "tiktok" }[host];
    if (kind && !links[kind]) links[kind] = resource;
  }
  const person = {
    key: mbid, mbid, name: artist.name || "", type: artist.type || "", disambiguation: artist.disambiguation || "",
    country: artist.country || "", area: artist.area?.name || "", beginArea: artist["begin-area"]?.name || "", begin: artist["life-span"]?.begin || "",
    aliases: [...new Set((artist.aliases || []).map((alias) => alias.name).filter((name) => name && name !== artist.name))].sort(),
    links, live: true, status: "ok",
    credits: (artist.relations || []).filter((relation) => ["recording", "work"].includes(relation["target-type"]) && relation[relation["target-type"]]?.id)
      .map((relation) => ({ kind: relation["target-type"], type: relation.type || "", attributes: [...(relation.attributes || [])].sort(),
        id: relation[relation["target-type"]].id, title: relation[relation["target-type"]].title || "" })),
    releaseGroups: (groups?.["release-groups"] || []).map((group) => ({ id: group.id, title: group.title || "", type: group["primary-type"] || "",
      secondary: group["secondary-types"] || [], date: group["first-release-date"] || "" })),
    liveRecordings: {}, liveWorks: {}
  };
  person.songs = musicLabPersonSongs(person, {}, {});
  musicLabLiveProfiles.set(mbid, person);
  return person;
}

// Fetches song details for a live profile's credits, a few at a time, so they gain artists, dates and albums.
async function musicLabEnrichLivePerson(person, limit, onProgress) {
  const todo = person.songs.filter((song) => !song.recording).slice(0, limit);
  let done = 0;
  for (const song of todo) {
    try {
      let recordingId = song.recordingId;
      if (!recordingId && song.workIds.length) {
        const listing = await musicLabMbFetch(`recording?work=${song.workIds[0]}&inc=artist-credits&limit=100`);
        const versions = /\b(remix|mix|instrumental|inst|acapella|live|edit|version|ver|sped up|slowed|demo|karaoke|acoustic)\b/i;
        const candidates = (listing?.recordings || []).filter((item) => item.id);
        candidates.sort((a, b) => {
          const plain = (item) => (!item.video && !item.disambiguation && !/[([]/.test(item.title || "") && !versions.test(item.title || "")) ? 0 : 1;
          return plain(a) - plain(b) || (a["first-release-date"] || "9999").localeCompare(b["first-release-date"] || "9999");
        });
        recordingId = candidates[0]?.id || null;
        if (recordingId) person.liveWorks[song.workIds[0]] = { id: song.workIds[0], recording: recordingId };
      }
      if (recordingId) {
        const data = await musicLabMbFetch(`recording/${recordingId}?inc=artist-credits+releases+release-groups+artist-rels+work-rels+work-level-rels+url-rels`);
        if (data) person.liveRecordings[recordingId] = musicLabParseRecording(data);
      }
    } catch (error) {
      console.error("Could not load song details.", error);
    }
    done += 1;
    onProgress?.(done, todo.length);
  }
  person.songs = musicLabPersonSongs(person, person.liveRecordings, person.liveWorks);
}

// ---------- Personal library (synced with the account) ----------

let musicLabState = null;
let musicLabOnChange = null;
const musicLabHistoryLimit = 30;

function musicLabValidDateTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : "";
}

function musicLabValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href.slice(0, 500) : "";
  } catch {
    return "";
  }
}

// Library keys: "person:<id>" (a tracked producer's stable id, or a MusicBrainz ID for anyone else),
// "song:<MusicBrainz recording ID or catalog key>" and "album:<MusicBrainz release-group ID>".
const musicLabKeyPattern = /^(song|album|person):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z0-9][a-z0-9._-]{0,99})$/;
function musicLabValidKey(value) {
  return typeof value === "string" && musicLabKeyPattern.test(value) && !(value.startsWith("album:") && !musicLabIsMbid(value.slice(6))) ? value : "";
}

function musicLabValidPersonId(value) {
  return typeof value === "string" && (musicLabIsMbid(value) || /^[a-z0-9][a-z0-9-]{0,79}$/.test(value)) ? value : "";
}

function musicLabNormalizeRef(value) {
  const key = musicLabValidKey(value?.key);
  if (!key) return null;
  return { key, title: musicLabText(value.title, 200), subtitle: musicLabText(value.subtitle, 200), image: musicLabValidUrl(value.image || ""), release: musicLabIsMbid(value.release) ? value.release : "" };
}

function musicLabNormalizeItem(value) {
  const ref = musicLabNormalizeRef(value);
  if (!ref) return null;
  const rating = Number.isInteger(value.rating) && value.rating >= 1 && value.rating <= 10 ? value.rating : null;
  return { ...ref, rating, favorite: value.favorite === true, following: value.following === true && ref.key.startsWith("person:"),
    discoveredAt: musicLabValidDateTime(value.discoveredAt), note: musicLabText(value.note, 4000), updatedAt: musicLabValidDateTime(value.updatedAt) };
}

function musicLabNormalizeList(value) {
  if (!value || typeof value.id !== "string" || !value.id) return null;
  const name = musicLabText(value.name, 80);
  if (!name) return null;
  const seen = new Set();
  const items = (Array.isArray(value.items) ? value.items : []).map(musicLabNormalizeRef).filter((item) => item && !seen.has(item.key) && seen.add(item.key));
  return { id: value.id.slice(0, 80), name, description: musicLabText(value.description, 300), items: items.slice(0, 300),
    createdAt: musicLabValidDateTime(value.createdAt), updatedAt: musicLabValidDateTime(value.updatedAt) };
}

function musicLabNormalizeCorrection(value) {
  if (!value || typeof value.id !== "string" || !value.id) return null;
  const target = musicLabValidKey(value.target);
  const role = musicLabRoles.some(([key]) => key === value.role) ? value.role : "";
  const name = musicLabText(value.name, 120);
  const source = musicLabValidUrl(value.source || "");
  if (!target || !role || !name || !source) return null;
  return { id: value.id.slice(0, 80), target, targetTitle: musicLabText(value.targetTitle, 200), role, name,
    person: musicLabValidPersonId(value.person), source, note: musicLabText(value.note, 500),
    createdAt: musicLabValidDateTime(value.createdAt), updatedAt: musicLabValidDateTime(value.updatedAt) };
}

// Timestamped listening observations tied to a song (and usually a producer). Personal, never mixed with credits.
const musicLabObservationTags = ["drums", "bass", "harmony", "melody", "vocal production", "arrangement", "mixing", "sound design", "structure", "sample", "other"];
function musicLabNormalizeObservation(value) {
  if (!value || typeof value.id !== "string" || !value.id) return null;
  const text = musicLabText(value.text, 2000);
  const song = musicLabValidKey(value.song);
  if (!text || !song || !song.startsWith("song:")) return null;
  const person = musicLabValidKey(value.person);
  const at = typeof value.at === "string" && /^\d{1,2}(:\d{2}){1,2}$/.test(value.at) ? value.at : "";
  const tags = [...new Set((Array.isArray(value.tags) ? value.tags : []).filter((tag) => musicLabObservationTags.includes(tag)))];
  return { id: value.id.slice(0, 80), song, songTitle: musicLabText(value.songTitle, 200), songSubtitle: musicLabText(value.songSubtitle, 200),
    person: person && person.startsWith("person:") ? person : "", at, tags, text,
    createdAt: musicLabValidDateTime(value.createdAt), updatedAt: musicLabValidDateTime(value.updatedAt) };
}

// ---------- Identity migration: older saved data used MusicBrainz IDs for tracked producers ----------

// Set when the snapshot loads: every old key (MusicBrainz ID, legacy slug) -> the producer's stable id.
let musicLabIdentityMap = null;

function musicLabMapKey(key, map) {
  if (!map || !key?.startsWith("person:")) return key;
  const id = map.get(key.slice(7));
  return id ? `person:${id}` : key;
}

/**
 * Renames tracked producers' old keys (person:<MusicBrainz ID>) to their stable ids in library items, history,
 * lists, corrections and observations. Two records that become the same are merged: the newest edit wins, and two
 * different notes are both kept. Running it again changes nothing.
 */
function musicLabMigrateState(state, map = musicLabIdentityMap) {
  if (!map || !map.size) return state;
  const items = new Map();
  for (const item of state.items) {
    const key = musicLabMapKey(item.key, map);
    const record = { ...item, key };
    const previous = items.get(key);
    if (!previous) {
      items.set(key, record);
      continue;
    }
    const [newer, older] = musicLabNewer(record, previous) ? [record, previous] : [previous, record];
    const merged = { ...newer };
    if (older.note && newer.note && older.note !== newer.note && !newer.note.includes(older.note)) merged.note = `${newer.note}\n\n${older.note}`.slice(0, 4000);
    else if (!newer.note && older.note && !newer.updatedAt) merged.note = older.note;
    merged.discoveredAt = newer.discoveredAt || older.discoveredAt;
    items.set(key, merged);
  }
  const history = new Map();
  for (const entry of state.history) {
    const key = musicLabMapKey(entry.key, map);
    const previous = history.get(key);
    if (!previous || entry.viewedAt > previous.viewedAt) history.set(key, { ...entry, key });
  }
  const lists = state.lists.map((list) => {
    const seen = new Set();
    return { ...list, items: list.items.map((entry) => ({ ...entry, key: musicLabMapKey(entry.key, map) })).filter((entry) => !seen.has(entry.key) && seen.add(entry.key)) };
  });
  const corrections = state.corrections.map((correction) => ({ ...correction, person: (correction.person && map.get(correction.person)) || correction.person }));
  const observations = state.observations.map((observation) => ({ ...observation, person: musicLabMapKey(observation.person, map) }));
  return { ...state, items: [...items.values()], history: [...history.values()], lists, corrections, observations };
}

function musicLabNormalizeState(value) {
  const source = value && typeof value === "object" ? value : {};
  const ids = (list) => [...new Set((Array.isArray(list) ? list : []).filter((id) => typeof id === "string" && id))].sort();
  const deletedListIds = ids(source.deletedListIds);
  const deletedCorrectionIds = ids(source.deletedCorrectionIds);
  const deletedObservationIds = ids(source.deletedObservationIds);
  const unique = (records, normalize, key, deleted = new Set()) => {
    const map = new Map();
    for (const record of (Array.isArray(records) ? records : []).map(normalize)) {
      if (record && !deleted.has(record[key]) && !map.has(record[key])) map.set(record[key], record);
    }
    return [...map.values()].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  };
  const history = unique(source.history, (item) => {
    const ref = musicLabNormalizeRef(item);
    const viewedAt = musicLabValidDateTime(item?.viewedAt);
    return ref && viewedAt ? { ...ref, viewedAt } : null;
  }, "key").sort((a, b) => b.viewedAt.localeCompare(a.viewedAt) || a.key.localeCompare(b.key)).slice(0, musicLabHistoryLimit);
  const normalized = {
    items: unique(source.items, musicLabNormalizeItem, "key"),
    lists: unique(source.lists, musicLabNormalizeList, "id", new Set(deletedListIds)),
    corrections: unique(source.corrections, musicLabNormalizeCorrection, "id", new Set(deletedCorrectionIds)),
    observations: unique(source.observations, musicLabNormalizeObservation, "id", new Set(deletedObservationIds)).slice(0, 3000),
    history,
    deletedListIds,
    deletedCorrectionIds,
    deletedObservationIds
  };
  if (!musicLabIdentityMap?.size) return normalized;
  // Migrate, then sort again so the result is the same however many times this runs.
  const migrated = musicLabMigrateState(normalized);
  return {
    ...migrated,
    items: migrated.items.sort((a, b) => a.key.localeCompare(b.key)),
    history: migrated.history.sort((a, b) => b.viewedAt.localeCompare(a.viewedAt) || a.key.localeCompare(b.key)).slice(0, musicLabHistoryLimit)
  };
}

function musicLabValidState(value) {
  return Boolean(value && typeof value === "object" && Array.isArray(value.items) && Array.isArray(value.lists));
}

function musicLabNewer(candidate, current) {
  const a = Date.parse(candidate.updatedAt || "") || 0;
  const b = Date.parse(current.updatedAt || "") || 0;
  return a !== b ? a > b : JSON.stringify(candidate) > JSON.stringify(current);
}

// Per-record merge: newest edit wins, deleted lists and corrections stay deleted, history keeps the latest views.
function musicLabMergeState(local, remote) {
  const a = musicLabNormalizeState(local);
  const b = musicLabNormalizeState(remote);
  const pick = (records, key) => {
    const map = new Map();
    for (const record of records) {
      const previous = map.get(record[key]);
      if (!previous || musicLabNewer(record, previous)) map.set(record[key], record);
    }
    return [...map.values()];
  };
  const history = new Map();
  for (const item of [...b.history, ...a.history]) {
    const previous = history.get(item.key);
    if (!previous || item.viewedAt > previous.viewedAt) history.set(item.key, item);
  }
  return musicLabNormalizeState({
    items: pick([...b.items, ...a.items], "key"),
    lists: pick([...b.lists, ...a.lists], "id"),
    corrections: pick([...b.corrections, ...a.corrections], "id"),
    observations: pick([...b.observations, ...a.observations], "id"),
    history: [...history.values()],
    deletedListIds: [...a.deletedListIds, ...b.deletedListIds],
    deletedCorrectionIds: [...a.deletedCorrectionIds, ...b.deletedCorrectionIds],
    deletedObservationIds: [...a.deletedObservationIds, ...b.deletedObservationIds]
  });
}

function musicLabGetState() {
  if (!musicLabState) {
    try {
      const saved = localStorage.getItem(musicLabStorageKey);
      const parsed = saved ? JSON.parse(saved) : {};
      musicLabState = musicLabNormalizeState(parsed);
    } catch (error) {
      console.error("Could not load Music Lab library.", error);
      if (typeof showNotice === "function") showNotice("Your saved Music Lab library couldn’t be read. New ratings and notes can still be saved.");
      musicLabState = musicLabNormalizeState({});
    }
  }
  return musicLabState;
}

function musicLabPersist() {
  try {
    localStorage.setItem(musicLabStorageKey, JSON.stringify(musicLabState));
    return true;
  } catch (error) {
    console.error("Could not save Music Lab library.", error);
    if (typeof showNotice === "function") showNotice("Your browser couldn’t save this Music Lab change. Check your storage settings and try again.");
    return false;
  }
}

function musicLabReplaceState(value) {
  musicLabState = musicLabNormalizeState(value);
  musicLabPersist();
}

function musicLabCommit(mutate, { sync = true } = {}) {
  const next = structuredClone(musicLabGetState());
  mutate(next, new Date().toISOString());
  musicLabState = musicLabNormalizeState(next);
  const saved = musicLabPersist();
  if (sync) musicLabOnChange?.();
  return saved;
}

function musicLabItem(key) {
  return musicLabGetState().items.find((item) => item.key === key) || null;
}

// Updates one library record, creating it from the page's reference (title, artwork) if needed.
function musicLabUpdateItem(ref, changes) {
  return musicLabCommit((next, now) => {
    const index = next.items.findIndex((item) => item.key === ref.key);
    const current = index >= 0 ? next.items[index] : { key: ref.key, rating: null, favorite: false, following: false, discoveredAt: "", note: "" };
    const updated = { ...current, title: ref.title || current.title, subtitle: ref.subtitle ?? current.subtitle, image: ref.image ?? current.image,
      release: ref.release || current.release || "", ...changes, updatedAt: now };
    if (index >= 0) next.items[index] = updated;
    else next.items.push(updated);
  });
}

// Recently explored pages stay on this device until the next synced change carries them along.
function musicLabRecordVisit(ref) {
  if (!musicLabValidKey(ref?.key)) return;
  const latest = musicLabGetState().history[0];
  if (latest?.key === ref.key && Date.now() - Date.parse(latest.viewedAt) < 60000) return;
  musicLabCommit((next, now) => {
    next.history = [{ ...ref, viewedAt: now }, ...next.history.filter((item) => item.key !== ref.key)];
  }, { sync: false });
}

function musicLabId(prefix) {
  return `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

function musicLabGuideCells() {
  const state = musicLabGetState();
  const following = state.items.filter((item) => item.following);
  const rated = state.items.filter((item) => item.rating !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const saved = state.items.filter((item) => item.favorite);
  return [
    following.length ? { title: `${following.length} ${following.length === 1 ? "person" : "people"}`, note: following.slice(0, 2).map((item) => item.title).join(", ") } : { title: "", note: "" },
    rated.length ? { title: `${rated[0].title} · ${rated[0].rating}/10`, note: rated[0].subtitle } : { title: "", note: "" },
    saved.length ? { title: `${saved.length} saved`, note: saved.slice(0, 2).map((item) => item.title).join(", ") } : { title: "", note: "" }
  ];
}

// Link from a K-Pop release to Music Lab: the album page when the snapshot has a matching album by that artist,
// otherwise a Music Lab search, which also searches MusicBrainz.
function musicLabKpopHref(artist, title, fallbackQuery) {
  const wantedTitle = musicLabNormalizeName(title);
  const wantedArtist = musicLabNormalizeName(String(artist || "").replace(/\s*\([^)]*\)\s*/g, " "));
  if (musicLabSnapshot && wantedTitle && wantedArtist) {
    for (const recording of Object.values(musicLabSnapshot.recordings)) {
      const group = recording.release?.group;
      if (group?.title && musicLabNormalizeName(group.title) === wantedTitle && musicLabNormalizeName(musicLabArtistLine(recording.artists)).includes(wantedArtist)) {
        return `#music/album/${recording.release.id}`;
      }
    }
  } else if (!musicLabSnapshot) {
    musicLabLoadSnapshot();
  }
  return `#music/search/${encodeURIComponent(fallbackQuery || `${artist} ${title}`.trim())}`;
}

// ---------- Research catalog: every documented credit, one row per song, with evidence and versions ----------
//
// Songs are keyed by normalized title + lead artist, so the same song from MusicBrainz, a Discogs pressing and Genius
// is counted once (each source's credits are kept, with their evidence). Remixes, live and other versions keep their
// own rows and share a "version group" with the original. Remasters and explicit/clean edits count as the same song.
// Counts are of documented catalog entries only: a missing credit means it isn't documented here.

const musicLabVersionWords = /(remix|re-?mix|mix\b|live|acoustic|instrumental|inst\.?|edit\b|radio edit|extended|sped up|slowed|demo|version|ver\.|remaster(?:ed)?|explicit|clean|english|japanese|korean|chinese|spanish|tv size|off vocal|a ?cappella|unplugged|orchestral|piano)/i;

function musicLabVersionInfo(title) {
  let base = String(title || "").replace(/\s*[([](feat|ft|with|prod)\.?[^)\]]*[)\]]/gi, "").trim();
  const markers = [];
  // Strip trailing "(… Remix)", "[Live]" and " - Acoustic Version" parts, one at a time.
  for (let guard = 0; guard < 4; guard++) {
    const match = base.match(/\s*(?:[([]([^)\]]+)[)\]]|\s[-–—]\s([^-–—]+))\s*$/);
    const part = match && (match[1] || match[2]);
    if (!part || !musicLabVersionWords.test(part)) break;
    markers.unshift(part.trim());
    base = base.slice(0, match.index).trim();
  }
  const text = markers.join(" ").toLowerCase();
  const type = !text ? "original"
    : /remix|re-?mix|\bmix\b/.test(text) && !/^(radio|album|single) ?mix$/.test(text) ? "remix"
      : /live|unplugged/.test(text) ? "live"
        : /acoustic|piano|orchestral/.test(text) ? "acoustic"
          : /instrumental|inst|off vocal|a ?cappella|tv size/.test(text) ? "instrumental"
            : /english|japanese|korean|chinese|spanish/.test(text) ? "language"
              : /remaster|explicit|clean|radio|album version|single version|edit/.test(text) ? "same"
                : "alternate";
  return { base: base || String(title || ""), type, markers };
}

const musicLabVersionLabels = { original: "Original", remix: "Remix", live: "Live", acoustic: "Acoustic / alternate arrangement", instrumental: "Instrumental", language: "Other-language version", alternate: "Alternate version", same: "Original" };

function musicLabCatalogKeySlug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90) || "x";
}

/**
 * Builds the catalog from an indexed snapshot. people: tracked producers (with id, mbid, aliases, discogsIds).
 * Returns { songs: Map, byPerson: Map personKey -> Set(songKey), names: Map personKey -> display name,
 *           artists: Map artistKey -> {name, songs:Set}, groups: Map versionGroup -> Set(songKey) }.
 */
function musicLabBuildCatalog(snapshot) {
  const people = snapshot.people || [];
  const byMbid = new Map();
  const byDiscogs = new Map();
  const byName = new Map();
  const ambiguous = new Set();
  for (const person of people) {
    if (person.mbid) byMbid.set(person.mbid, person.id);
    for (const id of person.discogsIds || []) byDiscogs.set(id, person.id);
    for (const name of musicLabPersonNames(person)) {
      if (byName.has(name) && byName.get(name) !== person.id) ambiguous.add(name);
      else byName.set(name, person.id);
    }
  }
  for (const name of ambiguous) byName.delete(name);
  const names = new Map(people.map((person) => [person.id, person.name]));
  const personKey = (entry) => {
    const tracked = (entry.id && byMbid.get(entry.id)) || (entry.discogsId && byDiscogs.get(entry.discogsId))
      || byName.get(musicLabNormalizeName(entry.name)) || (entry.as && byName.get(musicLabNormalizeName(entry.as)));
    const key = tracked || entry.id || `name:${musicLabNormalizeName(entry.name)}`;
    if (!names.has(key)) names.set(key, entry.name);
    return key;
  };
  const songs = new Map();
  const ensure = (recording, { libKey, firstSeen = "" }) => {
    const lead = recording.artists?.[0]?.name || "";
    const version = musicLabVersionInfo(recording.title);
    const keyTitle = version.type === "same" ? version.base : recording.title;
    const key = `${musicLabNormalizeName(keyTitle)}|${musicLabNormalizeName(lead)}`;
    const date = recording.release?.date || recording.date || "";
    let song = songs.get(key);
    if (!song) {
      song = { key, libKey, title: version.type === "same" ? version.base : recording.title, base: version.base, versionType: version.type === "same" ? "original" : version.type,
        group: `${musicLabNormalizeName(version.base)}|${musicLabNormalizeName(lead)}`, artists: recording.artists || [], recording, date,
        sources: new Set(), variants: [], entries: [], entryKeys: new Set(), disputes: [], firstSeen };
      songs.set(key, song);
    } else if ((!song.recording?.id && recording.id) || (Boolean(song.recording?.id) === Boolean(recording.id) && date && (!song.date || date < song.date))) {
      // Prefer a MusicBrainz recording, then the earliest-dated version, to stand for the song.
      Object.assign(song, { recording, libKey: recording.id ? `song:${recording.id}` : song.libKey, date: date || song.date });
    }
    if (firstSeen && (!song.firstSeen || firstSeen < song.firstSeen)) song.firstSeen = firstSeen;
    return song;
  };
  const addEntry = (song, entry, variant) => {
    const key = personKey(entry);
    const id = `${key}|${entry.category}|${entry.label}|${entry.source}`;
    if (song.entryKeys.has(id)) return;
    song.entryKeys.add(id);
    song.sources.add(entry.source);
    song.entries.push({ ...entry, personKey: key, variant });
  };
  for (const recording of Object.values(snapshot.recordings || {})) {
    const song = ensure(recording, { libKey: `song:${recording.id}`, firstSeen: recording.firstSeen || recording.fetchedAt || "" });
    song.variants.push({ kind: "recording", id: recording.id, title: recording.title, release: recording.release?.group?.title || recording.release?.title || "" });
    for (const entry of musicLabRecordingEntries(recording, snapshot)) addEntry(song, entry, recording.id);
  }
  for (const [trackKey, track] of Object.entries(snapshot.discogsTracks || {})) {
    if (track.recording && snapshot.recordings?.[track.recording]) continue;
    const pseudo = { id: "", title: track.title, length: null, date: track.year ? String(track.year) : "",
      artists: (track.artists || []).map((name, index, list) => ({ id: "", name, join: index < list.length - 1 ? ", " : "" })),
      release: { id: "", title: track.releaseTitle, date: track.year ? String(track.year) : "", group: { id: "", title: track.releaseTitle, type: "" } },
      discogsTrack: track, geniusId: track.genius || "", externalUrl: track.url, fetchedAt: track.fetchedAt };
    const song = ensure(pseudo, { libKey: `song:dg-${musicLabCatalogKeySlug(trackKey)}`, firstSeen: track.fetchedAt || "" });
    song.variants.push({ kind: "discogs", id: trackKey, title: track.title, release: track.releaseTitle || "", url: track.url || "" });
    for (const entry of musicLabRecordingEntries(pseudo, snapshot)) addEntry(song, entry, `discogs:${trackKey}`);
  }
  // Curated, sourced additions.
  for (const [producerId, curated] of Object.entries(snapshot.curated?.producers || {})) {
    const producer = people.find((person) => person.id === producerId);
    if (!producer) continue;
    for (const credit of curated.credits || []) {
      const recording = (credit.recording && snapshot.recordings?.[credit.recording]) || { id: "", title: credit.title, date: credit.date || "",
        artists: [{ id: "", name: credit.artist, join: "" }], release: credit.release ? { id: "", title: credit.release, date: credit.date || "", group: { id: "", title: credit.release, type: "" } } : null,
        externalUrl: credit.source.url };
      const song = ensure(recording, { libKey: recording.id ? `song:${recording.id}` : `song:cur-${musicLabCatalogKeySlug(`${credit.artist}-${credit.title}`)}` });
      addEntry(song, { category: credit.category, label: credit.role, name: producer.name, as: credit.creditedAs || "", id: producer.mbid || "", source: "curated",
        evidence: { url: credit.source.url, retrievedAt: credit.source.retrievedAt || "", original: credit.source.quote || credit.role, sourceType: credit.source.type, publisher: credit.source.publisher || "", version: credit.version || "" } }, "curated");
    }
  }
  for (const dispute of snapshot.curated?.disputes || []) {
    const song = songs.get(`${musicLabNormalizeName(dispute.song)}|${musicLabNormalizeName(dispute.artist)}`);
    if (song) song.disputes.push(dispute);
  }
  const byPerson = new Map();
  const artists = new Map();
  const groups = new Map();
  for (const song of songs.values()) {
    for (const entry of song.entries) {
      if (!byPerson.has(entry.personKey)) byPerson.set(entry.personKey, new Set());
      byPerson.get(entry.personKey).add(song.key);
    }
    for (const artist of song.artists) {
      const key = artist.id ? `mb:${artist.id}` : `name:${musicLabNormalizeName(artist.name)}`;
      const record = artists.get(key) || { key, name: artist.name, songs: new Set() };
      record.songs.add(song.key);
      artists.set(key, record);
    }
    if (!groups.has(song.group)) groups.set(song.group, new Set());
    groups.get(song.group).add(song.key);
  }
  // Artists credited under both an ID and a plain name are the same artist when the name matches exactly.
  for (const [key, record] of [...artists]) {
    if (!key.startsWith("name:")) continue;
    const withId = [...artists.values()].find((other) => other.key.startsWith("mb:") && musicLabNormalizeName(other.name) === key.slice(5));
    if (withId) {
      record.songs.forEach((songKey) => withId.songs.add(songKey));
      artists.delete(key);
    }
  }
  return { songs, byPerson, names, artists, groups };
}

function musicLabSongDate(song) {
  return song.date || song.recording?.release?.date || song.recording?.date || "";
}

function musicLabSongArtistKeys(song, catalog) {
  const keys = new Set();
  for (const artist of song.artists || []) {
    if (artist.id) keys.add(`mb:${artist.id}`);
    const byName = `name:${musicLabNormalizeName(artist.name)}`;
    keys.add(catalog?.artists?.has(byName) ? byName : [...(catalog?.artists?.values() || [])].find((record) => record.key.startsWith("mb:") && musicLabNormalizeName(record.name) === musicLabNormalizeName(artist.name))?.key || byName);
  }
  return keys;
}

// The songs behind a person's credits, as profile rows: roles (with evidence) from every source.
function musicLabCatalogRows(catalog, personKey) {
  const rows = [];
  for (const songKey of catalog.byPerson.get(personKey) || []) {
    const song = catalog.songs.get(songKey);
    const roles = [];
    for (const entry of song.entries) {
      if (entry.personKey !== personKey) continue;
      if (!roles.some((role) => role.category === entry.category && role.label === entry.label && role.source === entry.source)) {
        roles.push({ category: entry.category, label: entry.label, source: entry.source, evidence: entry.evidence || null, as: entry.as || "" });
      }
    }
    rows.push({ key: song.recording?.id || song.key, songKey: song.key, libKey: song.libKey, recordingId: song.recording?.id || null, recording: song.recording,
      title: song.title, roles, workIds: [], versions: song.variants.length, versionType: song.versionType, group: song.group,
      discogsOnly: !song.recording?.id && song.sources.has("discogs") && !song.sources.has("curated"), curatedOnly: !song.recording?.id && song.sources.has("curated"), song });
  }
  return rows;
}

function musicLabInYears(song, from, to) {
  const year = Number(musicLabYear(musicLabSongDate(song)));
  if (!from && !to) return true;
  if (!year) return false;
  return (!from || year >= Number(from)) && (!to || year <= Number(to));
}

function musicLabMatchArtist(catalog, query) {
  const text = musicLabNormalizeName(query);
  if (!text) return null;
  const records = [...catalog.artists.values()];
  return records.find((record) => record.key === query) || records.find((record) => musicLabNormalizeName(record.name) === text) || null;
}

/** Artist -> producer research: everyone credited on the artist's songs (excluding the performing artists themselves). */
function musicLabArtistContributors(catalog, artistKey, { role = "all", from = "", to = "" } = {}) {
  const artist = catalog.artists.get(artistKey);
  if (!artist) return [];
  const people = new Map();
  for (const songKey of artist.songs) {
    const song = catalog.songs.get(songKey);
    if (!musicLabInYears(song, from, to)) continue;
    const performers = new Set(song.artists.map((item) => musicLabNormalizeName(item.name)));
    for (const entry of song.entries) {
      if (role !== "all" && entry.category !== role) continue;
      if (performers.has(musicLabNormalizeName(entry.name))) continue;
      const record = people.get(entry.personKey) || { personKey: entry.personKey, name: catalog.names.get(entry.personKey) || entry.name, songs: new Set(), roles: new Set(), sources: new Set() };
      record.songs.add(songKey);
      record.roles.add(entry.category);
      record.sources.add(entry.source);
      people.set(entry.personKey, record);
    }
  }
  return [...people.values()].sort((a, b) => b.songs.size - a.songs.size || a.name.localeCompare(b.name));
}

function musicLabRolesOn(song, personKey, role = "all") {
  return song.entries.filter((entry) => entry.personKey === personKey && (role === "all" || entry.category === role));
}

/** Two producers: songs both are credited on (with each one's roles) and performing artists they've both worked for. */
function musicLabCompareProducers(catalog, a, b, { artist = "", role = "all" } = {}) {
  const left = catalog.byPerson.get(a) || new Set();
  const right = catalog.byPerson.get(b) || new Set();
  const shared = [];
  for (const songKey of left) {
    if (!right.has(songKey)) continue;
    const song = catalog.songs.get(songKey);
    if (artist && !musicLabSongArtistKeys(song, catalog).has(artist)) continue;
    const aRoles = musicLabRolesOn(song, a, role);
    const bRoles = musicLabRolesOn(song, b, role);
    if (aRoles.length && bRoles.length) shared.push({ song, aRoles, bRoles });
  }
  const artistCounts = (songKeys, person) => {
    const counts = new Map();
    for (const songKey of songKeys) {
      const song = catalog.songs.get(songKey);
      if (role !== "all" && !musicLabRolesOn(song, person, role).length) continue;
      for (const key of musicLabSongArtistKeys(song, catalog)) counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  };
  const aArtists = artistCounts(left, a);
  const bArtists = artistCounts(right, b);
  const sharedArtists = [...aArtists.keys()].filter((key) => bArtists.has(key) && catalog.artists.has(key))
    .map((key) => ({ key, name: catalog.artists.get(key).name, a: aArtists.get(key), b: bArtists.get(key) }))
    .sort((x, y) => (y.a + y.b) - (x.a + x.b) || x.name.localeCompare(y.name));
  shared.sort((x, y) => musicLabSongDate(y.song).localeCompare(musicLabSongDate(x.song)));
  return { shared, sharedArtists, aTotal: left.size, bTotal: right.size };
}

/** Two artists: contributors credited on songs by both, with the supporting songs for each artist. */
function musicLabSharedContributors(catalog, artistA, artistB, { role = "all" } = {}) {
  const a = musicLabArtistContributors(catalog, artistA, { role });
  const b = new Map(musicLabArtistContributors(catalog, artistB, { role }).map((record) => [record.personKey, record]));
  return a.filter((record) => b.has(record.personKey)).map((record) => ({
    personKey: record.personKey, name: record.name, songsA: [...record.songs], songsB: [...b.get(record.personKey).songs],
    roles: new Set([...record.roles, ...b.get(record.personKey).roles])
  })).sort((x, y) => (y.songsA.length + y.songsB.length) - (x.songsA.length + x.songsB.length) || x.name.localeCompare(y.name));
}

// Relationship types between two people on one song, from the roles each is credited with there.
function musicLabRelationTypes(aRoles, bRoles) {
  const has = (roles, categories) => roles.some((role) => categories.includes(role.category));
  const types = new Set();
  if (has(aRoles, ["production", "vocalProduction"]) && has(bRoles, ["production", "vocalProduction"])) types.add("co-production");
  if (has(aRoles, ["songwriting", "lyrics", "composition"]) && has(bRoles, ["songwriting", "lyrics", "composition"])) types.add("co-writing");
  if (has(aRoles, ["arrangement"]) || has(bRoles, ["arrangement"])) types.add("arrangement");
  if (has(aRoles, ["engineering", "mixing", "mastering"]) || has(bRoles, ["engineering", "mixing", "mastering"])) types.add("engineering");
  if (has(aRoles, ["performance"]) || has(bRoles, ["performance"])) types.add("performance");
  if (!types.size) types.add("other shared credit");
  return types;
}

const musicLabRelationLabels = { "co-production": "Co-production", "co-writing": "Co-writing", arrangement: "Arrangement", engineering: "Engineering / mixing / mastering", performance: "Performance", "other shared credit": "Other shared credit" };

/** One producer's documented collaborators: everyone credited on the same songs, with relationship types. */
function musicLabPairs(catalog, personKey, { relation = "all", role = "all" } = {}) {
  const pairs = new Map();
  for (const songKey of catalog.byPerson.get(personKey) || []) {
    const song = catalog.songs.get(songKey);
    const mine = musicLabRolesOn(song, personKey, role);
    if (!mine.length) continue;
    const others = new Map();
    for (const entry of song.entries) {
      if (entry.personKey === personKey) continue;
      if (!others.has(entry.personKey)) others.set(entry.personKey, []);
      others.get(entry.personKey).push(entry);
    }
    for (const [other, theirs] of others) {
      const types = musicLabRelationTypes(mine, theirs);
      if (relation !== "all" && !types.has(relation)) continue;
      const pair = pairs.get(other) || { personKey: other, name: catalog.names.get(other) || theirs[0].name, songs: [], types: new Set(), sources: new Set() };
      pair.songs.push({ song, mine, theirs, types });
      types.forEach((type) => pair.types.add(type));
      theirs.forEach((entry) => pair.sources.add(entry.source));
      pairs.set(other, pair);
    }
  }
  return [...pairs.values()].sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name));
}

/** Documented songs by a producer that aren't marked explored (rated, noted or marked explored) in the library. */
function musicLabUnexplored(catalog, personKey, exploredKeys) {
  return [...(catalog.byPerson.get(personKey) || [])].map((songKey) => catalog.songs.get(songKey))
    .filter((song) => !exploredKeys.has(song.libKey) && !(song.recording?.id && exploredKeys.has(`song:${song.recording.id}`)))
    .sort((a, b) => musicLabSongDate(b).localeCompare(musicLabSongDate(a)));
}

function musicLabExploredKeys(state = musicLabGetState()) {
  return new Set(state.items.filter((item) => item.key.startsWith("song:") && (item.discoveredAt || item.rating !== null || item.note)).map((item) => item.key));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { musicLabRoles, musicLabCategory, musicLabRefineCategory, musicLabNormalizeName, musicLabNormalizeState, musicLabMergeState,
    musicLabMigrateState, musicLabValidKey, musicLabIndexSnapshot, musicLabBuildCatalog, musicLabVersionInfo, musicLabArtistContributors,
    musicLabCompareProducers, musicLabSharedContributors, musicLabPairs, musicLabRelationTypes, musicLabUnexplored, musicLabCatalogRows,
    musicLabResolvePerson, musicLabSetIdentity: (map) => { musicLabIdentityMap = map; }, musicLabIdentityFromSnapshot };
}
