// Live Events data layer: private plans and journal, OpenStreetMap geocoding, manual setlists and the setlist.fm snapshot.

const liveStorageKey = "seven-channels.live-events.v1";
try { localStorage.removeItem("seven-channels.live-events-local.v1"); localStorage.removeItem("seven-channels.live-events-cache.v1"); } catch { /* storage is optional */ }
const livePlanStatuses = ["Interested", "Planning", "Ticket Purchased", "Attending", "Attended", "Cancelled"];
const liveLimits = { title: 200, text: 2000, note: 4000, song: 200, songs: 120, photos: 12 };

let liveState = null;
let liveOnChange = null;

function liveText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function liveId(prefix) {
  return `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

function liveDateTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : "";
}

function liveDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00`)) ? value : "";
}

function liveTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value) ? value.slice(0, 5) : "";
}

function liveUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href.slice(0, 600) : "";
  } catch {
    return "";
  }
}

function liveMoney(value) {
  return Number.isFinite(value) && value >= 0 && value < 1e7 ? Math.round(value * 100) / 100 : null;
}

function liveMbid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ? value : "";
}

function liveEventId(value) { return typeof value === "string" && /^[\w-]{1,80}$/.test(value) ? value : ""; }

function liveCoords(value) {
  if (!value || typeof value !== "object") return null;
  const lat = Number(value.lat);
  const lon = Number(value.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const source = value.source === "openstreetmap" ? value.source : "";
  return source ? { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, source, label: liveText(value.label, 300) } : null;
}

function liveToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

// ---------- Setlists ----------

// Manual entry: one song per line; a line "Encore" (or "Encore:", "--- encore ---") starts the encore.
function liveParseSetlist(text) {
  const songs = [];
  let encore = 0;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim();
    if (!line) continue;
    if (/^[-=\s]*encore\s*(\d+)?[:\s-]*$/i.test(line)) {
      encore += 1;
      continue;
    }
    songs.push({ name: line.slice(0, liveLimits.song), encore });
  }
  return songs.slice(0, liveLimits.songs);
}

function liveSetlistText(songs) {
  const lines = [];
  let encore = 0;
  for (const song of songs || []) {
    while (song.encore > encore) {
      encore += 1;
      lines.push(encore === 1 ? "Encore" : `Encore ${encore}`);
    }
    lines.push(song.name);
  }
  return lines.join("\n");
}

function liveNormalizeSetlist(value) {
  if (!value || typeof value !== "object") return null;
  const songs = (Array.isArray(value.songs) ? value.songs : []).map((song) => ({ name: liveText(song?.name, liveLimits.song), encore: Number.isInteger(song?.encore) && song.encore >= 0 && song.encore < 5 ? song.encore : 0 }))
    .filter((song) => song.name).slice(0, liveLimits.songs);
  if (!songs.length) return null;
  const source = value.source === "setlist.fm" ? "setlist.fm" : "manual";
  return { songs, source, url: source === "setlist.fm" ? liveUrl(value.url || "") : "", tour: liveText(value.tour, 200), edited: source === "setlist.fm" && value.edited === true };
}

function liveNormalizeEventSnapshot(value) {
  if (!value || typeof value !== "object" || !liveEventId(value.id)) return null;
  return {
    id: value.id, name: liveText(value.name, liveLimits.title), url: liveUrl(value.url || ""), date: liveDate(value.date), time: liveTime(value.time),
    dateTime: liveDateTime(value.dateTime), timezone: liveText(value.timezone, 60), status: liveText(value.status, 30), image: liveUrl(value.image || ""),
    attractions: (Array.isArray(value.attractions) ? value.attractions : []).slice(0, 12).map((item) => ({ id: liveText(item?.id, 40), name: liveText(item?.name, 200), mbid: liveMbid(item?.mbid || ""), image: liveUrl(item?.image || "") })).filter((item) => item.name),
    venue: { id: liveText(value.venue?.id, 40), name: liveText(value.venue?.name, 200), city: liveText(value.venue?.city, 120), state: liveText(value.venue?.state, 20),
      country: liveText(value.venue?.country, 80), countryCode: liveText(value.venue?.countryCode, 4), address: liveText(value.venue?.address, 200), coords: liveCoords(value.venue?.coords) },
    genre: liveText(value.genre, 60), fetchedAt: liveDateTime(value.fetchedAt)
  };
}

// ---------- Records ----------

function liveNormalizePlan(value) {
  if (!value || typeof value.id !== "string" || !value.id) return null;
  const event = liveNormalizeEventSnapshot(value.event);
  if (!event) return null;
  return {
    id: value.id.slice(0, 80), event, status: livePlanStatuses.includes(value.status) ? value.status : "Interested",
    price: liveMoney(value.price), expenses: liveMoney(value.expenses), currency: liveText(value.currency, 3).toUpperCase(),
    seat: liveText(value.seat, 200), travel: liveText(value.travel, liveLimits.text), hotel: liveText(value.hotel, liveLimits.text),
    friends: liveText(value.friends, 500), notes: liveText(value.notes, liveLimits.note), journalId: typeof value.journalId === "string" ? value.journalId.slice(0, 80) : "",
    createdAt: liveDateTime(value.createdAt), updatedAt: liveDateTime(value.updatedAt)
  };
}

function liveNormalizeEntry(value) {
  if (!value || typeof value.id !== "string" || !value.id) return null;
  const artist = liveText(value.artist?.name ?? value.artist, 200);
  const date = liveDate(value.date);
  if (!artist || !date) return null;
  return {
    id: value.id.slice(0, 80), date, artist: { name: artist, mbid: liveMbid(value.artist?.mbid || "") },
    venue: liveText(value.venue, 200), city: liveText(value.city, 120), country: liveText(value.country, 80), tour: liveText(value.tour, 200),
    seat: liveText(value.seat, 200), price: liveMoney(value.price), currency: liveText(value.currency, 3).toUpperCase(),
    rating: Number.isInteger(value.rating) && value.rating >= 1 && value.rating <= 10 ? value.rating : null,
    favorite: liveText(value.favorite, 200), notes: liveText(value.notes, liveLimits.note),
    photos: (Array.isArray(value.photos) ? value.photos : []).map(liveUrl).filter(Boolean).slice(0, liveLimits.photos),
    lineup: (Array.isArray(value.lineup) ? value.lineup : []).map((name) => liveText(name, 200)).filter(Boolean).slice(0, 20),
    setlist: liveNormalizeSetlist(value.setlist), coords: liveCoords(value.coords), eventId: liveEventId(value.eventId || ""),
    createdAt: liveDateTime(value.createdAt), updatedAt: liveDateTime(value.updatedAt)
  };
}

const liveCollections = { plans: liveNormalizePlan, journal: liveNormalizeEntry };

function liveNormalizeState(value) {
  const source = value && typeof value === "object" ? value : {};
  const state = { deleted: {} };
  for (const [name, normalize] of Object.entries(liveCollections)) {
    state.deleted[name] = [...new Set((Array.isArray(source.deleted?.[name]) ? source.deleted[name] : []).filter((id) => typeof id === "string" && id))].sort();
    const gone = new Set(state.deleted[name]);
    const map = new Map();
    for (const record of (Array.isArray(source[name]) ? source[name] : []).map(normalize)) {
      if (record && !gone.has(record.id) && !map.has(record.id)) map.set(record.id, record);
    }
    state[name] = [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
  }
  return state;
}

function liveValidState(value) {
  return Boolean(value && typeof value === "object" && Array.isArray(value.journal) && Array.isArray(value.plans));
}

function liveNewer(a, b) {
  const left = Date.parse(a?.updatedAt || "") || 0;
  const right = Date.parse(b?.updatedAt || "") || 0;
  return left !== right ? left > right : JSON.stringify(a) > JSON.stringify(b);
}

function liveMergeState(local, remote) {
  const a = liveNormalizeState(local);
  const b = liveNormalizeState(remote);
  const merged = { deleted: {} };
  for (const name of Object.keys(liveCollections)) {
    merged.deleted[name] = [...a.deleted[name], ...b.deleted[name]];
    const map = new Map();
    for (const record of [...b[name], ...a[name]]) {
      const previous = map.get(record.id);
      if (!previous || liveNewer(record, previous)) map.set(record.id, record);
    }
    merged[name] = [...map.values()];
  }
  return liveNormalizeState(merged);
}

function liveGetState() {
  if (!liveState) {
    try {
      const saved = localStorage.getItem(liveStorageKey);
      liveState = liveNormalizeState(saved ? JSON.parse(saved) : {});
    } catch (error) {
      console.error("Could not load Live Events data.", error);
      if (typeof showNotice === "function") showNotice("Saved Live Events data couldn’t be read. New entries can still be saved.");
      liveState = liveNormalizeState({});
    }
  }
  return liveState;
}

function livePersist() {
  try {
    localStorage.setItem(liveStorageKey, JSON.stringify(liveState));
    return true;
  } catch (error) {
    console.error("Could not save Live Events data.", error);
    if (typeof showNotice === "function") showNotice("Your browser couldn’t save this Live Events change. Check your storage settings.");
    return false;
  }
}

function liveReplaceState(value) {
  liveState = liveNormalizeState(value);
  livePersist();
}

function liveCommit(mutate) {
  const next = structuredClone(liveGetState());
  mutate(next, new Date().toISOString());
  liveState = liveNormalizeState(next);
  const saved = livePersist();
  liveOnChange?.();
  return saved;
}

function liveUpsert(collection, record) {
  return liveCommit((next, now) => {
    const index = next[collection].findIndex((item) => item.id === record.id);
    const updated = { ...(index >= 0 ? next[collection][index] : { createdAt: now }), ...record, updatedAt: now };
    if (index >= 0) next[collection][index] = updated;
    else next[collection].push(updated);
  });
}

function liveRemove(collection, id) {
  return liveCommit((next) => {
    next[collection] = next[collection].filter((item) => item.id !== id);
    next.deleted[collection] = [...new Set([...next.deleted[collection], id])];
    if (collection === "journal") for (const plan of next.plans) if (plan.journalId === id) plan.journalId = "";
  });
}

// ---------- OpenStreetMap Nominatim geocoding ----------

// Nominatim's policy allows occasional, user-triggered lookups (max 1 per second) with attribution.
let liveGeocodeLast = 0;
async function liveGeocode(query) {
  const wait = liveGeocodeLast + 1100 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  liveGeocodeLast = Date.now();
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: query, format: "jsonv2", limit: "5", addressdetails: "1" })}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`The OpenStreetMap lookup failed (${response.status}).`);
  const rows = await response.json();
  return rows.map((row) => ({ lat: Number(row.lat), lon: Number(row.lon), label: row.display_name, country: row.address?.country || "", city: row.address?.city || row.address?.town || row.address?.village || "" }))
    .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon));
}

// ---------- setlist.fm snapshot (built by GitHub Actions) ----------

let liveSetlists = null;
let liveSetlistsPromise = null;

function liveLoadSetlists() {
  if (!liveSetlistsPromise) {
    liveSetlistsPromise = fetch("data/setlists.json")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        liveSetlists = data && Array.isArray(data.artists) ? data : { artists: [], generatedAt: "", configured: false };
        return liveSetlists;
      })
      .catch(() => {
        liveSetlists = { artists: [], generatedAt: "", error: true };
        return liveSetlists;
      });
  }
  return liveSetlistsPromise;
}

function liveSetlistsFor(mbid) {
  return liveSetlists?.artists?.find((artist) => artist.mbid === mbid)?.setlists || [];
}

// The setlist.fm setlist for an artist on a given date, if the snapshot has it.
function liveFindSetlist(mbid, date) {
  return mbid ? liveSetlistsFor(mbid).find((setlist) => setlist.date === date) || null : null;
}

function liveSetlistFromSnapshot(setlist) {
  const songs = [];
  setlist.sets.forEach((set) => {
    for (const name of set.songs) songs.push({ name, encore: set.encore || 0 });
  });
  return { songs, source: "setlist.fm", url: setlist.url, tour: setlist.tour || "" };
}

// ---------- Cross-channel ----------

// For Creator Studio: upcoming concerts you plan to attend, as vlog ideas.
function liveEventsPlannedConcerts() {
  const today = liveToday();
  return liveGetState().plans.filter((plan) => ["Planning", "Ticket Purchased", "Attending"].includes(plan.status) && plan.event.date >= today)
    .sort((a, b) => a.event.date.localeCompare(b.event.date))
    .map((plan) => ({ title: `Concert vlog: ${plan.event.attractions[0]?.name || plan.event.name}`, date: plan.event.date, venue: plan.event.venue.name, href: `#live/event/${plan.event.id}` }));
}

function liveGuideCells() {
  const state = liveGetState();
  const today = liveToday();
  const next = state.plans.filter((plan) => plan.event.date >= today && ["Ticket Purchased", "Attending", "Planning"].includes(plan.status)).sort((a, b) => a.event.date.localeCompare(b.event.date))[0];
  const seen = state.journal.length;
  const last = [...state.journal].sort((a, b) => b.date.localeCompare(a.date))[0];
  return [
    next ? { title: next.event.attractions[0]?.name || next.event.name, note: `${new Date(`${next.event.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${next.event.venue.city}` } : { title: "", note: "" },
    state.plans.length ? { title: `${state.plans.length} planned show${state.plans.length === 1 ? "" : "s"}`, note: "" } : { title: "", note: "" },
    seen ? { title: `${seen} concert${seen === 1 ? "" : "s"} attended`, note: last ? `Last: ${last.artist.name}` : "" } : { title: "", note: "" }
  ];
}
