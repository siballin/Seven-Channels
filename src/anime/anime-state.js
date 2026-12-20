// Personal anime data that doesn't fit the channel's list entries: per-title tracking extras (start/finish dates,
// rewatches, priority, tags, notes), episode logs and ratings, reviews with category scores, manga reading records (kept
// apart from anime progress), favourite characters/people/studios/songs, lists and tier lists, the physical collection,
// challenges, quiz history, spoiler settings, saved news and discoveries, and the dashboard layout.
// Your anime themselves stay as channel entries (channel "anime", AniList-linked) exactly as before; anime films linked
// to TMDB use the Movies channel's records. Synced with the account record by record (newer wins; deletions remembered).

const animeStorageKey = "seven-channels.anime.v1";
const animeCollections = ["tracker", "episodes", "reviews", "manga", "favorites", "lists", "collection", "challenges", "quiz", "saved", "spoilers", "layout", "sessions"];
let animeState = null;
let animeOnChange = null;

function animeEmptyState() {
  return Object.fromEntries([...animeCollections.map((name) => [name, []]), ["deleted", Object.fromEntries(animeCollections.map((name) => [name, []]))]]);
}

function animeValidRecord(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0 && record.id.length < 200;
}

function animeValidState(value) {
  return Boolean(value) && typeof value === "object" && animeCollections.every((name) => value[name] === undefined || Array.isArray(value[name]));
}

function animeNormalizeState(value) {
  const out = animeEmptyState();
  if (!value || typeof value !== "object") return out;
  for (const name of animeCollections) {
    const tombstones = new Map();
    for (const item of value.deleted?.[name] || []) {
      if (item && typeof item.id === "string") tombstones.set(item.id, item.at || "");
    }
    out.deleted[name] = [...tombstones].map(([id, at]) => ({ id, at })).slice(-500);
    out[name] = (Array.isArray(value[name]) ? value[name] : []).filter(animeValidRecord)
      .filter((record) => !tombstones.has(record.id) || String(record.updatedAt || "") > String(tombstones.get(record.id) || ""));
  }
  return out;
}

function animeNewer(a, b) {
  return String(a?.updatedAt || "") >= String(b?.updatedAt || "");
}

/** Record-by-record merge: the newer updatedAt wins; a tombstone newer than a record removes it on both sides. */
function animeMergeState(local, remote) {
  const a = animeNormalizeState(local);
  const b = animeNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of animeCollections) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || animeNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return animeNormalizeState(merged);
}

function animeGetState() {
  if (!animeState) {
    try {
      const saved = localStorage.getItem(animeStorageKey);
      animeState = animeNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load anime data.", error);
      animeState = animeEmptyState();
    }
  }
  return animeState;
}

function animeSaveState() {
  try {
    localStorage.setItem(animeStorageKey, JSON.stringify(animeGetState()));
  } catch (error) {
    console.error("Could not save anime data.", error);
    if (typeof showNotice === "function") showNotice("anime data couldn’t be saved on this device (storage is full or blocked).");
  }
  animeOnChange?.();
}

function animeReplaceState(value) {
  animeState = animeNormalizeState(value);
  try { localStorage.setItem(animeStorageKey, JSON.stringify(animeState)); } catch { /* optional */ }
}

/** Add or update one record in a collection (stamps updatedAt). */
function animePut(collection, record) {
  const state = animeGetState();
  const stamped = { ...record, updatedAt: new Date().toISOString() };
  state[collection] = [...state[collection].filter((item) => item.id !== record.id), stamped];
  state.deleted[collection] = state.deleted[collection].filter((item) => item.id !== record.id);
  animeSaveState();
  return stamped;
}

function animeRemove(collection, id) {
  const state = animeGetState();
  state[collection] = state[collection].filter((item) => item.id !== id);
  state.deleted[collection] = [...state.deleted[collection].filter((item) => item.id !== id), { id, at: new Date().toISOString() }];
  animeSaveState();
}

function animeHas(collection, id) {
  return animeGetState()[collection].some((item) => item.id === id);
}

/**
 * Today's episodes (AniList schedule in data/anime/schedule.json) of titles you're watching or asked to be reminded about,
 * as notification alerts. Works without the anime hub loaded; titles come from your entries and reminders.
 */
async function animeAiringAlerts(today) {
  const watching = new Map();
  for (const entry of (typeof entries !== "undefined" ? entries : [])) {
    if (entry.channel !== "anime" || entry.meta?.source !== "anilist") continue;
    const status = entry.animeStatus || (entry.status === "now" ? "watching" : "");
    if (status === "watching" || status === "rewatching") watching.set(Number(entry.meta.id), entry.title);
  }
  for (const saved of animeGetState().saved) if (saved.kind === "notify" && saved.mid) watching.set(Number(saved.mid), saved.title || watching.get(Number(saved.mid)) || "Anime");
  if (!watching.size) return [];
  const response = await fetch(new URL("data/anime/schedule.json", location.href));
  if (!response.ok) return [];
  const data = await response.json();
  const dayOf = (unix) => { const d = new Date(unix * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  return (data.rows || []).filter(([mid, at]) => watching.has(mid) && dayOf(at) === today).map(([mid, at, ep]) => ({
    key: `anime:${mid}:${ep}`, title: `${watching.get(mid)} episode ${ep} today`,
    body: `Airs ${new Date(at * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} (AniList schedule)`, href: `#anime/title/${mid}`,
  }));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { animeCollections, animeEmptyState, animeNormalizeState, animeMergeState, animeValidState };
}
