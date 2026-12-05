// Personal UFC data (My UFC): favorite fighters, followed divisions, bookmarked events, watchlists, saved comparisons,
// saved Statistics Lab filters, scorecards and pick'em picks. Kept in localStorage and synced with the account like the
// other channels (merged record by record: the newer change wins; deletions are remembered as tombstones).
// Loaded up front (tiny) so account sync works on every page; the UFC hub itself is lazy-loaded.

const ufcStorageKey = "seven-channels.ufc.v1";
const ufcCollections = ["favorites", "divisions", "events", "watchlists", "comparisons", "filters", "scorecards", "picks"];
let ufcState = null;
let ufcOnChange = null;

function ufcEmptyState() {
  return Object.fromEntries([...ufcCollections.map((name) => [name, []]), ["deleted", Object.fromEntries(ufcCollections.map((name) => [name, []]))]]);
}

function ufcValidRecord(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0 && record.id.length < 200;
}

function ufcValidState(value) {
  return Boolean(value) && typeof value === "object" && ufcCollections.every((name) => value[name] === undefined || Array.isArray(value[name]));
}

function ufcNormalizeState(value) {
  const out = ufcEmptyState();
  if (!value || typeof value !== "object") return out;
  for (const name of ufcCollections) {
    const tombstones = new Map();
    for (const item of value.deleted?.[name] || []) {
      if (item && typeof item.id === "string") tombstones.set(item.id, item.at || "");
    }
    out.deleted[name] = [...tombstones].map(([id, at]) => ({ id, at })).slice(-500);
    out[name] = (Array.isArray(value[name]) ? value[name] : []).filter(ufcValidRecord)
      .filter((record) => !tombstones.has(record.id) || String(record.updatedAt || "") > String(tombstones.get(record.id) || ""));
  }
  return out;
}

function ufcNewer(a, b) {
  return String(a?.updatedAt || "") >= String(b?.updatedAt || "");
}

/** Record-by-record merge: the newer updatedAt wins; a tombstone newer than a record removes it on both sides. */
function ufcMergeState(local, remote) {
  const a = ufcNormalizeState(local);
  const b = ufcNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of ufcCollections) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || ufcNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return ufcNormalizeState(merged);
}

function ufcGetState() {
  if (!ufcState) {
    try {
      const saved = localStorage.getItem(ufcStorageKey);
      ufcState = ufcNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load UFC data.", error);
      ufcState = ufcEmptyState();
    }
  }
  return ufcState;
}

function ufcSaveState() {
  try {
    localStorage.setItem(ufcStorageKey, JSON.stringify(ufcGetState()));
  } catch (error) {
    console.error("Could not save UFC data.", error);
    if (typeof showNotice === "function") showNotice("UFC data couldn’t be saved on this device (storage is full or blocked).");
  }
  ufcOnChange?.();
}

function ufcReplaceState(value) {
  ufcState = ufcNormalizeState(value);
  try { localStorage.setItem(ufcStorageKey, JSON.stringify(ufcState)); } catch { /* optional */ }
}

/** Add or update one record in a collection (stamps updatedAt). */
function ufcPut(collection, record) {
  const state = ufcGetState();
  const stamped = { ...record, updatedAt: new Date().toISOString() };
  state[collection] = [...state[collection].filter((item) => item.id !== record.id), stamped];
  state.deleted[collection] = state.deleted[collection].filter((item) => item.id !== record.id);
  ufcSaveState();
  return stamped;
}

function ufcRemove(collection, id) {
  const state = ufcGetState();
  state[collection] = state[collection].filter((item) => item.id !== id);
  state.deleted[collection] = [...state.deleted[collection].filter((item) => item.id !== id), { id, at: new Date().toISOString() }];
  ufcSaveState();
}

function ufcHas(collection, id) {
  return ufcGetState()[collection].some((item) => item.id === id);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ufcCollections, ufcEmptyState, ufcNormalizeState, ufcMergeState, ufcValidState };
}
