// Personal Video Games data beyond the channel's list entries: per-game library records (ownership, platform, format,
// purchase, priority, difficulty, 100% flag, price target), playthroughs, play sessions, reviews with category ratings,
// lists and tier lists, checklists (guides, collectibles, achievements, map markers), manual achievements, benchmark
// runs, graphics settings profiles, sim racing laps and setups, sports squads and builds, the physical collection,
// screenshots, mod lists, spoiler settings, saved items, goals and favourites.
// Games themselves stay channel entries (channel "games", IGDB-linked) exactly as before. Synced with the account
// record by record (newer wins; deletions remembered).
const gamesLibStorageKey = "seven-channels.games.v1";
const gamesLibCollections = ["library", "playthroughs", "sessions", "reviews", "lists", "checklists", "achievements", "benchmarks", "settingsProfiles", "laps", "setups", "sportsSquads", "collection", "screenshots", "mods", "spoilers", "layout", "saved", "goals", "favorites"];
let gamesLibState = null;
let gamesLibOnChange = null;

function gamesLibEmptyState() {
  return Object.fromEntries([...gamesLibCollections.map((name) => [name, []]), ["deleted", Object.fromEntries(gamesLibCollections.map((name) => [name, []]))]]);
}

function gamesLibValidRecord(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0 && record.id.length < 200;
}

function gamesLibValidState(value) {
  return Boolean(value) && typeof value === "object" && gamesLibCollections.every((name) => value[name] === undefined || Array.isArray(value[name]));
}

function gamesLibNormalizeState(value) {
  const out = gamesLibEmptyState();
  if (!value || typeof value !== "object") return out;
  for (const name of gamesLibCollections) {
    const tombstones = new Map();
    for (const item of value.deleted?.[name] || []) {
      if (item && typeof item.id === "string") tombstones.set(item.id, item.at || "");
    }
    out.deleted[name] = [...tombstones].map(([id, at]) => ({ id, at })).slice(-500);
    out[name] = (Array.isArray(value[name]) ? value[name] : []).filter(gamesLibValidRecord)
      .filter((record) => !tombstones.has(record.id) || String(record.updatedAt || "") > String(tombstones.get(record.id) || ""));
  }
  return out;
}

function gamesLibNewer(a, b) {
  return String(a?.updatedAt || "") >= String(b?.updatedAt || "");
}

/** Record-by-record merge: the newer updatedAt wins; a tombstone newer than a record removes it on both sides. */
function gamesLibMergeState(local, remote) {
  const a = gamesLibNormalizeState(local);
  const b = gamesLibNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of gamesLibCollections) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || gamesLibNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return gamesLibNormalizeState(merged);
}

function gamesLibGetState() {
  if (!gamesLibState) {
    try {
      const saved = localStorage.getItem(gamesLibStorageKey);
      gamesLibState = gamesLibNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load gamesLib data.", error);
      gamesLibState = gamesLibEmptyState();
    }
  }
  return gamesLibState;
}

function gamesLibSaveState() {
  try {
    localStorage.setItem(gamesLibStorageKey, JSON.stringify(gamesLibGetState()));
  } catch (error) {
    console.error("Could not save gamesLib data.", error);
    if (typeof showNotice === "function") showNotice("gamesLib data couldn’t be saved on this device (storage is full or blocked).");
  }
  gamesLibOnChange?.();
}

function gamesLibReplaceState(value) {
  gamesLibState = gamesLibNormalizeState(value);
  try { localStorage.setItem(gamesLibStorageKey, JSON.stringify(gamesLibState)); } catch { /* optional */ }
}

/** Add or update one record in a collection (stamps updatedAt). */
function gamesLibPut(collection, record) {
  const state = gamesLibGetState();
  const stamped = { ...record, updatedAt: new Date().toISOString() };
  state[collection] = [...state[collection].filter((item) => item.id !== record.id), stamped];
  state.deleted[collection] = state.deleted[collection].filter((item) => item.id !== record.id);
  gamesLibSaveState();
  return stamped;
}

function gamesLibRemove(collection, id) {
  const state = gamesLibGetState();
  state[collection] = state[collection].filter((item) => item.id !== id);
  state.deleted[collection] = [...state.deleted[collection].filter((item) => item.id !== id), { id, at: new Date().toISOString() }];
  gamesLibSaveState();
}

function gamesLibHas(collection, id) {
  return gamesLibGetState()[collection].some((item) => item.id === id);
}

/** Notification alerts for official patch notes posted today for Steam games you're playing (data/games-research/patches.json). */
async function gamesPatchAlerts(today) {
  const playing = new Map();
  for (const entry of (typeof entries !== "undefined" ? entries : [])) {
    if (entry.channel !== "games" || !Number.isInteger(entry.steamAppId)) continue;
    const status = entry.gameStatus || (entry.status === "now" ? "playing" : "");
    if (status === "playing" || status === "replaying") playing.set(String(entry.steamAppId), entry);
  }
  if (!playing.size) return [];
  const response = await fetch(new URL("data/games-research/patches.json", location.href));
  if (!response.ok) return [];
  const apps = (await response.json()).apps || {};
  const out = [];
  for (const [appid, entry] of playing) for (const p of apps[appid] || []) if (p.date === today) {
    out.push({ key: `patch:${appid}:${p.date}:${p.version || p.title}`, title: `${entry.title}: ${p.version ? `update ${p.version}` : "new update"}`, body: p.title, href: entry.game?.id ? `#games/game/${entry.game.id}` : "#games/news/patches" });
  }
  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { gamesLibCollections, gamesLibEmptyState, gamesLibNormalizeState, gamesLibMergeState, gamesLibValidState };
}
