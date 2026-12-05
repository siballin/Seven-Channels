// Personal K-pop data (My Library): favorites (artists, idols, releases, songs, producers), followed comebacks, calendar
// bookmarks, ratings and reviews, a listening journal (actual listens, kept apart from ratings), lists/rankings/tier
// lists, the album collection and photocards, concerts attended, a media watchlist and history, trivia scores, recently
// viewed, saved searches, figures you enter for the Chart Lab and the dashboard layout. Kept in localStorage and synced
// with the account like the other channels (merged record by record: the newer change wins; deletions are remembered).
// Loaded up front (tiny) so account sync works on every page; the K-pop hub itself is lazy-loaded.

const kpopStorageKey = "seven-channels.kpop.v1";
const kpopCollections = ["favorites", "follows", "bookmarks", "ratings", "journal", "lists", "collection", "photocards", "concerts", "media", "trivia", "recent", "searches", "figures", "layout"];
let kpopState = null;
let kpopOnChange = null;

function kpopEmptyState() {
  return Object.fromEntries([...kpopCollections.map((name) => [name, []]), ["deleted", Object.fromEntries(kpopCollections.map((name) => [name, []]))]]);
}

function kpopValidRecord(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0 && record.id.length < 200;
}

function kpopValidState(value) {
  return Boolean(value) && typeof value === "object" && kpopCollections.every((name) => value[name] === undefined || Array.isArray(value[name]));
}

function kpopNormalizeState(value) {
  const out = kpopEmptyState();
  if (!value || typeof value !== "object") return out;
  for (const name of kpopCollections) {
    const tombstones = new Map();
    for (const item of value.deleted?.[name] || []) {
      if (item && typeof item.id === "string") tombstones.set(item.id, item.at || "");
    }
    out.deleted[name] = [...tombstones].map(([id, at]) => ({ id, at })).slice(-500);
    out[name] = (Array.isArray(value[name]) ? value[name] : []).filter(kpopValidRecord)
      .filter((record) => !tombstones.has(record.id) || String(record.updatedAt || "") > String(tombstones.get(record.id) || ""));
  }
  return out;
}

function kpopNewer(a, b) {
  return String(a?.updatedAt || "") >= String(b?.updatedAt || "");
}

/** Record-by-record merge: the newer updatedAt wins; a tombstone newer than a record removes it on both sides. */
function kpopMergeState(local, remote) {
  const a = kpopNormalizeState(local);
  const b = kpopNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of kpopCollections) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || kpopNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return kpopNormalizeState(merged);
}

function kpopGetState() {
  if (!kpopState) {
    try {
      const saved = localStorage.getItem(kpopStorageKey);
      kpopState = kpopNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load K-pop data.", error);
      kpopState = kpopEmptyState();
    }
  }
  return kpopState;
}

function kpopSaveState() {
  try {
    localStorage.setItem(kpopStorageKey, JSON.stringify(kpopGetState()));
  } catch (error) {
    console.error("Could not save K-pop data.", error);
    if (typeof showNotice === "function") showNotice("K-pop data couldn’t be saved on this device (storage is full or blocked).");
  }
  kpopOnChange?.();
}

function kpopReplaceState(value) {
  kpopState = kpopNormalizeState(value);
  try { localStorage.setItem(kpopStorageKey, JSON.stringify(kpopState)); } catch { /* optional */ }
}

/** Add or update one record in a collection (stamps updatedAt). */
function kpopPut(collection, record) {
  const state = kpopGetState();
  const stamped = { ...record, updatedAt: new Date().toISOString() };
  state[collection] = [...state[collection].filter((item) => item.id !== record.id), stamped];
  state.deleted[collection] = state.deleted[collection].filter((item) => item.id !== record.id);
  kpopSaveState();
  return stamped;
}

function kpopRemove(collection, id) {
  const state = kpopGetState();
  state[collection] = state[collection].filter((item) => item.id !== id);
  state.deleted[collection] = [...state.deleted[collection].filter((item) => item.id !== id), { id, at: new Date().toISOString() }];
  kpopSaveState();
}

function kpopHas(collection, id) {
  return kpopGetState()[collection].some((item) => item.id === id);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { kpopCollections, kpopEmptyState, kpopNormalizeState, kpopMergeState, kpopValidState };
}
