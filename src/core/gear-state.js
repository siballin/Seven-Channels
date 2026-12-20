// Shared hardware profiles (CPU, GPU, RAM, VRAM, storage, OS, monitor, controller, wheel, pedals, shifter and other
// peripherals). Used by Video Games (Performance Lab, Sim Racing Lab) today and meant for a Tech & Gear channel later:
// one store, so a change made in either place shows in both. The active profile id lives in settings ("active").
const gearStorageKey = "seven-channels.gear.v1";
const gearCollections = ["profiles", "peripherals", "settings"];
let gearState = null;
let gearOnChange = null;

function gearEmptyState() {
  return Object.fromEntries([...gearCollections.map((name) => [name, []]), ["deleted", Object.fromEntries(gearCollections.map((name) => [name, []]))]]);
}

function gearValidRecord(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0 && record.id.length < 200;
}

function gearValidState(value) {
  return Boolean(value) && typeof value === "object" && gearCollections.every((name) => value[name] === undefined || Array.isArray(value[name]));
}

function gearNormalizeState(value) {
  const out = gearEmptyState();
  if (!value || typeof value !== "object") return out;
  for (const name of gearCollections) {
    const tombstones = new Map();
    for (const item of value.deleted?.[name] || []) {
      if (item && typeof item.id === "string") tombstones.set(item.id, item.at || "");
    }
    out.deleted[name] = [...tombstones].map(([id, at]) => ({ id, at })).slice(-500);
    out[name] = (Array.isArray(value[name]) ? value[name] : []).filter(gearValidRecord)
      .filter((record) => !tombstones.has(record.id) || String(record.updatedAt || "") > String(tombstones.get(record.id) || ""));
  }
  return out;
}

function gearNewer(a, b) {
  return String(a?.updatedAt || "") >= String(b?.updatedAt || "");
}

/** Record-by-record merge: the newer updatedAt wins; a tombstone newer than a record removes it on both sides. */
function gearMergeState(local, remote) {
  const a = gearNormalizeState(local);
  const b = gearNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of gearCollections) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || gearNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return gearNormalizeState(merged);
}

function gearGetState() {
  if (!gearState) {
    try {
      const saved = localStorage.getItem(gearStorageKey);
      gearState = gearNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load gear data.", error);
      gearState = gearEmptyState();
    }
  }
  return gearState;
}

function gearSaveState() {
  try {
    localStorage.setItem(gearStorageKey, JSON.stringify(gearGetState()));
  } catch (error) {
    console.error("Could not save gear data.", error);
    if (typeof showNotice === "function") showNotice("gear data couldn’t be saved on this device (storage is full or blocked).");
  }
  gearOnChange?.();
}

function gearReplaceState(value) {
  gearState = gearNormalizeState(value);
  try { localStorage.setItem(gearStorageKey, JSON.stringify(gearState)); } catch { /* optional */ }
}

/** Add or update one record in a collection (stamps updatedAt). */
function gearPut(collection, record) {
  const state = gearGetState();
  const stamped = { ...record, updatedAt: new Date().toISOString() };
  state[collection] = [...state[collection].filter((item) => item.id !== record.id), stamped];
  state.deleted[collection] = state.deleted[collection].filter((item) => item.id !== record.id);
  gearSaveState();
  return stamped;
}

function gearRemove(collection, id) {
  const state = gearGetState();
  state[collection] = state[collection].filter((item) => item.id !== id);
  state.deleted[collection] = [...state.deleted[collection].filter((item) => item.id !== id), { id, at: new Date().toISOString() }];
  gearSaveState();
}

function gearHas(collection, id) {
  return gearGetState()[collection].some((item) => item.id === id);
}

/** The active hardware profile, or the first one, or null. */
function gearActiveProfile() {
  const state = gearGetState();
  const active = state.settings.find((s) => s.id === "active")?.profile;
  return state.profiles.find((p) => p.id === active) || state.profiles[0] || null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { gearCollections, gearEmptyState, gearNormalizeState, gearMergeState, gearValidState };
}
