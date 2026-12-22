// Movies database views (Movies channel): TMDB client, unified search, movie pages (#movies/movie/<id>),
// person pages (#movies/person/<id>), actor and director directories, and the data/attribution page.
// Loaded on first visit with movies-discover.js and movies-personal.js. Saved data and pure logic: movies-data.js.
//
// TMDB access, in order of preference (no TMDB credential is ever in this file or the repository):
//   1. "proxy"    — the Supabase Edge Function in supabase/functions/tmdb holds the token (URL from data/movies/config.json)
//   2. "token"    — a TMDB read token the visitor saved in this browser only (About & data page)
//   3. "snapshot" — the daily files in data/movies/ built by scripts/build_movies.py in GitHub Actions
// This product uses the TMDB API but is not endorsed or certified by TMDB.

const mdbImageBase = "https://image.tmdb.org/t/p/";
const mdbTokenKey = "seven-channels.tmdb-token";
const mdbSpoilerKey = "seven-channels.movies.show-spoilers";
const mdbCache = new Map();
const mdbState = { config: undefined, mode: null, failures: 0 };

(function mdbStyles() {
  if (document.getElementById("movies-css")) return;
  const link = document.createElement("link");
  link.id = "movies-css";
  link.rel = "stylesheet";
  link.href = "src/movies/movies.css";
  document.head.append(link);
})();

// ---------- data access ----------

function mdbFetchJson(url, options = {}) {
  return fetch(url, options).then(async (response) => {
    if (response.status === 404) return null;
    if (!response.ok) {
      const error = new Error(response.status === 401 ? "TMDB rejected the access token." : response.status === 429 ? "TMDB is limiting requests; try again in a moment." : `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  });
}

function mdbSnapshot(name) {
  const key = `snapshot:${name}`;
  if (!mdbCache.has(key)) {
    mdbCache.set(key, { at: Date.now(), promise: mdbFetchJson(new URL(`data/movies/${name}.json`, location.href), { cache: "no-cache" }).catch((error) => { mdbCache.delete(key); throw error; }) });
  }
  return mdbCache.get(key).promise;
}

async function mdbConfig() {
  if (mdbState.config === undefined) mdbState.config = await mdbSnapshot("config").catch(() => null);
  return mdbState.config;
}

function mdbToken() {
  try { return localStorage.getItem(mdbTokenKey) || ""; } catch { return ""; }
}

async function mdbMode() {
  const config = await mdbConfig();
  if (config?.proxy && mdbState.failures < 3) return "proxy";
  if (mdbToken()) return "token";
  return "snapshot";
}

async function mdbLive() {
  return (await mdbMode()) !== "snapshot";
}

/** GET a TMDB v3 path through the proxy or this browser's token. Responses are cached for the session (30 min). */
async function tmdb(path, params = {}) {
  const mode = await mdbMode();
  if (mode === "snapshot") {
    const error = new Error("Live TMDB data isn’t connected.");
    error.offline = true;
    throw error;
  }
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ""));
  const key = `${path}?${query}`;
  const hit = mdbCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.promise;
  let promise;
  if (mode === "proxy") {
    query.set("path", path);
    promise = mdbFetchJson(`${mdbState.config.proxy}?${query}`).catch((error) => {
      if (!error.status) mdbState.failures++; // network / CORS failure: after three, fall back to the device token or snapshot
      throw error;
    });
  } else {
    promise = mdbFetchJson(`https://api.themoviedb.org/3/${path}?${query}`, { headers: { Authorization: `Bearer ${mdbToken()}`, Accept: "application/json" } });
  }
  mdbCache.set(key, { at: Date.now(), promise: promise.catch((error) => { mdbCache.delete(key); throw error; }) });
  return promise;
}

function mdbImg(path, size = "w185") {
  return path ? `${mdbImageBase}${size}${path}` : "";
}

// A movie from any source (TMDB result, credit, snapshot record, cached meta) -> one shape.
function mdbMovie(raw) {
  if (!raw) return null;
  if (raw.t !== undefined && raw.id) {
    return { id: String(raw.id), title: raw.t, original: raw.ot || "", year: raw.y || null, date: raw.d || "", poster: raw.p || "", backdrop: raw.b || "",
      vote: raw.va || 0, votes: raw.vc || 0, popularity: raw.pop || 0, genreIds: raw.g || raw.gi || [], language: raw.l || raw.lang || "" };
  }
  return { id: String(raw.id), title: raw.title || raw.original_title || raw.name || "", original: raw.original_title || "",
    year: Number(String(raw.release_date || "").slice(0, 4)) || null, date: raw.release_date || "", poster: raw.poster_path || "", backdrop: raw.backdrop_path || "",
    vote: raw.vote_average || 0, votes: raw.vote_count || 0, popularity: raw.popularity || 0, genreIds: raw.genre_ids || (raw.genres || []).map((genre) => genre.id),
    language: raw.original_language || "", character: raw.character || "", job: raw.job || "" };
}

// ---------- your library ----------

function mdbTracked() {
  return movieTrackedMap(entries, movieLibActive("links"));
}

function mdbWatched() {
  return movieWatchedIds(entries, movieLibActive("diary"), movieLibActive("links"));
}

function mdbEntry(tmdbId) {
  return mdbTracked().get(String(tmdbId)) || null;
}

// Create or update the saved entry for a TMDB movie. Existing entries (including Wikidata ones) keep their own data.
function mdbSetStatus(movie, status) {
  let entry = mdbEntry(movie.id);
  if (!status) {
    if (!entry) return;
    if (!confirm(`Remove “${entry.title}” from your movies? Its rating and diary entries are kept in the diary.`)) return;
    entries = entries.filter((item) => item.id !== entry.id);
    saveEntries();
    return;
  }
  if (!entry) {
    entry = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      channel: "movies", title: movie.title, note: "", status,
      created: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase(),
      meta: mdbEntryMeta(movie),
    };
    entries = [entry, ...entries];
  } else {
    entry.status = status;
  }
  saveEntries();
}

function mdbSetRating(movie, rating) {
  let entry = mdbEntry(movie.id);
  if (!entry) {
    mdbSetStatus(movie, "done");
    entry = mdbEntry(movie.id);
  }
  if (rating) entry.rating = rating;
  else delete entry.rating;
  saveEntries();
}

function mdbEntryMeta(movie) {
  const record = movieMetaGet(movie.id);
  return cleanMediaMeta({
    source: "tmdb", id: String(movie.id), title: movie.title, year: movie.year || record?.y, poster: mdbImg(movie.poster || record?.p, "w185"),
    url: `https://www.themoviedb.org/movie/${movie.id}`, genres: record?.g || movie.genres || [], runtime: record?.rt || movie.runtime,
    director: (record?.dir || []).map(([, name]) => name).slice(0, 2).join(" & "), imdb: record?.imdb || movie.imdb || "",
  }, "movies");
}

function mdbFavorite(tmdbId) {
  return movieLibActive("favorites").some((item) => item.tmdbId === String(tmdbId));
}

function mdbToggleFavorite(movie) {
  const id = `fav-${movie.id}`;
  if (mdbFavorite(movie.id)) movieLibRemove("favorites", id);
  else movieLibPut("favorites", { id, tmdbId: String(movie.id), title: movie.title, year: movie.year, poster: movie.poster });
}

// Cache details (for stats and recommendations) whenever a movie page is opened.
function mdbRemember(details) {
  const record = movieMetaFromDetails(details);
  if (record) movieMetaPut(record);
  // Fill in poster / runtime on TMDB-sourced entries saved before details were known.
  const entry = mdbEntry(details.id);
  if (entry?.meta?.source === "tmdb" && record && (!entry.meta.runtime || !entry.meta.director)) {
    entry.meta = mdbEntryMeta({ id: String(details.id), title: entry.meta.title || record.t, year: record.y, poster: record.p });
    saveEntries();
  }
}

// ---------- shared UI ----------

function mdbNode(tag, className, text) {
  return element(tag, className, text);
}

function mdbLink(text, href, className = "") {
  const link = mdbNode("a", className, text);
  link.href = href;
  return link;
}

function mdbExternal(text, href, className = "") {
  const link = mdbLink(text, href, className);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function mdbImage(path, size, alt, className, retina) {
  const image = document.createElement("img");
  image.className = className || "";
  image.alt = alt || "";
  image.loading = "lazy";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  image.src = mdbImg(path, size);
  if (retina) image.srcset = `${mdbImg(path, size)} 1x, ${mdbImg(path, retina)} 2x`;
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

function mdbPoster(path, title, className = "mdb-poster") {
  const frame = mdbNode("span", className);
  frame.dataset.fallback = (title || "?").slice(0, 1).toUpperCase();
  if (path) frame.append(mdbImage(path, "w185", "", "", "w342"));
  return frame;
}

function mdbPortrait(path, name, className = "mdb-portrait") {
  const frame = mdbNode("span", className);
  frame.dataset.fallback = (name || "?").split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
  if (path) frame.append(mdbImage(path, "w185", "", "", "h632"));
  return frame;
}

function mdbBadge(tmdbId) {
  const entry = mdbEntry(tmdbId);
  const watched = mdbWatched().has(String(tmdbId));
  if (!entry && !watched) return null;
  const label = entry?.status === "done" || watched ? `Seen${entry?.rating ? ` ★${entry.rating}` : ""}` : entry.status === "now" ? "Watching" : "Watchlist";
  return mdbNode("span", `mdb-badge is-${entry?.status === "next" && !watched ? "watchlist" : watched || entry?.status === "done" ? "seen" : "watching"}`, label);
}

// Poster card linking to the movie page.
function mdbCard(raw, { extra = "", reason = "" } = {}) {
  const movie = mdbMovie(raw);
  const card = mdbLink("", `#movies/movie/${movie.id}`, "mdb-card");
  card.setAttribute("aria-label", `${movie.title}${movie.year ? ` (${movie.year})` : ""}`);
  const art = mdbPoster(movie.poster, movie.title);
  const badge = mdbBadge(movie.id);
  if (badge) art.append(badge);
  card.append(art, mdbNode("strong", "mdb-card-title", movie.title));
  const facts = [movie.year, movie.vote && movie.votes >= 10 ? `★ ${movie.vote.toFixed(1)}` : "", extra].filter(Boolean).join(" · ");
  if (facts) card.append(mdbNode("small", "mdb-card-meta", facts));
  if (reason) card.append(mdbNode("small", "mdb-card-reason", reason));
  return card;
}

function mdbPersonCard(person, sub = "") {
  const card = mdbLink("", `#movies/person/${person.id}`, "mdb-person-card");
  card.append(mdbPortrait(person.p ?? person.profile_path, person.n ?? person.name), mdbNode("strong", "", person.n ?? person.name));
  if (sub) card.append(mdbNode("small", "", sub));
  return card;
}

function mdbGrid(movies, options = {}) {
  const grid = mdbNode("div", "mdb-grid");
  for (const movie of movies) grid.append(mdbCard(movie, typeof options === "function" ? options(movie) : options));
  return grid;
}

function mdbRow(title, movies, { href = "", note = "" } = {}) {
  const section = mdbNode("section", "mdb-row");
  const head = mdbNode("div", "mdb-row-head");
  head.append(mdbNode("h3", "", title));
  if (href) head.append(mdbLink("See all", href, "mdb-more"));
  section.append(head);
  if (note) section.append(mdbNode("p", "mdb-note", note));
  const track = mdbNode("div", "mdb-track");
  for (const movie of movies) track.append(mdbCard(movie));
  section.append(movies.length ? track : mdbEmpty("Nothing here right now."));
  return section;
}

function mdbSkeletonGrid(count = 12) {
  const grid = mdbNode("div", "mdb-grid");
  grid.setAttribute("aria-busy", "true");
  grid.setAttribute("aria-label", "Loading");
  for (let index = 0; index < count; index++) {
    const card = mdbNode("div", "mdb-card is-skeleton");
    card.append(mdbNode("span", "mdb-poster mdb-skeleton"), mdbNode("span", "mdb-skeleton mdb-skeleton-line"), mdbNode("span", "mdb-skeleton mdb-skeleton-line is-short"));
    grid.append(card);
  }
  return grid;
}

function mdbEmpty(text, action) {
  const box = mdbNode("div", "mdb-empty");
  box.append(mdbNode("p", "", text));
  if (action) box.append(action);
  return box;
}

function mdbError(error, retry) {
  const box = mdbNode("div", "mdb-error");
  box.setAttribute("role", "alert");
  if (error?.offline) {
    box.classList.add("is-offline");
    box.append(mdbNode("p", "", "This needs live TMDB data, which isn’t connected yet."), mdbLink("How to connect TMDB", "#movies/about", "mdb-more"));
    return box;
  }
  box.append(mdbNode("p", "", `Couldn’t load this from TMDB: ${error?.message || "unknown error"}`));
  if (retry) {
    const button = mdbNode("button", "secondary", "Try again");
    button.type = "button";
    button.addEventListener("click", retry);
    box.append(button);
  }
  return box;
}

function mdbPanel(title, className = "") {
  const panel = mdbNode("section", `mdb-panel ${className}`.trim());
  if (title) panel.append(mdbNode("h3", "", title));
  return panel;
}

function mdbSelect(choices, value, label) {
  const select = document.createElement("select");
  for (const [optionValue, text] of choices) select.append(new Option(text, optionValue));
  if (value !== undefined) select.value = value;
  if (label) select.setAttribute("aria-label", label);
  return select;
}

function mdbField(label, control, hint) {
  const field = mdbNode("label", "field mdb-field");
  field.append(mdbNode("span", "mdb-field-label", label), control);
  if (hint) field.append(mdbNode("small", "mdb-note", hint));
  return field;
}

function mdbAttribution({ justWatch = false } = {}) {
  const footer = mdbNode("footer", "mdb-attribution");
  const logo = mdbExternal("", "https://www.themoviedb.org", "mdb-tmdb-logo");
  logo.setAttribute("aria-label", "The Movie Database (TMDB)");
  const image = document.createElement("img");
  image.src = "assets/tmdb-logo.svg";
  image.alt = "TMDB";
  image.width = 92;
  image.height = 12;
  image.addEventListener("error", () => { image.remove(); logo.textContent = "TMDB"; }, { once: true });
  logo.append(image);
  footer.append(logo, mdbNode("span", "", "This product uses the TMDB API but is not endorsed or certified by TMDB."));
  if (justWatch) footer.append(mdbNode("span", "", " Streaming availability data from JustWatch."));
  return footer;
}

function mdbSpoilersShown() {
  try { return localStorage.getItem(mdbSpoilerKey) === "1"; } catch { return false; }
}

// Text that stays blurred until revealed (reviews marked as spoilers).
function mdbSpoiler(text, spoiler) {
  const box = mdbNode("div", `mdb-spoiler${spoiler && !mdbSpoilersShown() ? " is-hidden" : ""}`);
  box.append(mdbNode("p", "", text));
  if (spoiler && !mdbSpoilersShown()) {
    const reveal = mdbNode("button", "secondary mdb-reveal", "Contains spoilers — show");
    reveal.type = "button";
    reveal.addEventListener("click", () => { box.classList.remove("is-hidden"); reveal.remove(); });
    box.append(reveal);
  }
  return box;
}

function mdbRuntime(minutes) {
  if (!minutes) return "";
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

function mdbDate(iso, options = { year: "numeric", month: "short", day: "numeric" }) {
  const time = Date.parse(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, options) : "";
}

const mdbLanguageNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "language" }) : null;
const mdbRegionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
function mdbLanguage(code) {
  try { return code ? mdbLanguageNames?.of(code) || code : ""; } catch { return code; }
}
function mdbCountry(code) {
  try { return code ? mdbRegionNames?.of(code) || code : ""; } catch { return code; }
}

// ---------- unified search (movies, actors, directors) ----------

let mdbSnapshotIndexPromise = null;
function mdbSnapshotIndex() {
  if (!mdbSnapshotIndexPromise) {
    mdbSnapshotIndexPromise = Promise.all([mdbSnapshot("movies").catch(() => null), mdbSnapshot("people/actors").catch(() => null), mdbSnapshot("people/directors").catch(() => null)])
      .then(([movies, actors, directors]) => ({
        movies: (movies?.movies || []).map((movie) => ({ ...movie, fold: movieFoldTitle(movie.t) })),
        actors: actors?.people || [], directors: directors?.people || [],
        people: new Map([...(actors?.people || []), ...(directors?.people || [])].map((person) => [String(person.id), person])),
      }));
  }
  return mdbSnapshotIndexPromise;
}

function mdbFoldName(value) {
  return String(value || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Search -> { movies: [movie], actors: [person], directors: [person], source } grouped by entity type. */
async function mdbSearch(query, { limit = 6 } = {}) {
  const text = query.trim();
  if (text.length < 2) return { movies: [], shows: [], actors: [], directors: [], source: "" };
  if (await mdbLive()) {
    const [multi, people] = await Promise.all([tmdb("search/multi", { query: text, include_adult: "false" }), tmdb("search/person", { query: text, include_adult: "false" })]);
    const movies = (multi?.results || []).filter((item) => item.media_type === "movie").slice(0, limit);
    const shows = (multi?.results || []).filter((item) => item.media_type === "tv").slice(0, limit);
    const persons = new Map();
    for (const person of [...(multi?.results || []).filter((item) => item.media_type === "person"), ...(people?.results || [])]) if (!persons.has(person.id)) persons.set(person.id, person);
    const all = [...persons.values()];
    const shape = (person) => ({ id: person.id, name: person.name, profile_path: person.profile_path, known: (person.known_for || []).map((item) => item.title || item.name).filter(Boolean).slice(0, 2), department: person.known_for_department });
    return { movies, shows, actors: all.filter((person) => person.known_for_department === "Acting").slice(0, limit).map(shape),
      directors: all.filter((person) => ["Directing", "Writing", "Production"].includes(person.known_for_department)).slice(0, limit).map(shape), source: "live" };
  }
  const index = await mdbSnapshotIndex();
  const fold = movieFoldTitle(text);
  const nameFold = mdbFoldName(text);
  const movies = index.movies.filter((movie) => movie.fold.includes(fold)).sort((a, b) => Number(b.fold.startsWith(fold)) - Number(a.fold.startsWith(fold)) || b.vc - a.vc).slice(0, limit);
  const people = (list) => list.filter((person) => mdbFoldName(person.n).includes(nameFold)).slice(0, limit)
    .map((person) => ({ id: person.id, name: person.n, profile_path: person.p, known: (person.k || []).map(([, title]) => title).slice(0, 2) }));
  return { movies, shows: [], actors: people(index.actors), directors: people(index.directors), source: "snapshot" };
}

function createMovieSearch({ autofocus = false } = {}) {
  const wrap = mdbNode("div", "mdb-search");
  wrap.setAttribute("role", "search");
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Search movies, shows and people";
  input.autocomplete = "off";
  input.maxLength = 80;
  input.setAttribute("aria-label", "Search movies, TV shows, actors and directors");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", "mdb-search-results");
  const results = mdbNode("div", "mdb-search-results");
  results.id = "mdb-search-results";
  results.setAttribute("role", "listbox");
  results.hidden = true;
  wrap.append(input, results);
  let timer = 0;
  let token = 0;
  let active = -1;
  const options = () => [...results.querySelectorAll("[role=option]")];
  const close = () => { results.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; input.removeAttribute("aria-activedescendant"); };
  const open = () => { results.hidden = false; input.setAttribute("aria-expanded", "true"); };
  const option = (href, image, title, sub) => {
    const link = mdbLink("", href, "mdb-search-option");
    link.setAttribute("role", "option");
    link.id = `mdb-option-${Math.random().toString(36).slice(2, 9)}`;
    link.tabIndex = -1;
    link.append(image, mdbNode("span", "", ""));
    link.lastChild.append(mdbNode("strong", "", title), mdbNode("small", "", sub));
    link.addEventListener("click", close);
    return link;
  };
  const run = async () => {
    const query = input.value.trim();
    const mine = ++token;
    if (query.length < 2) return close();
    results.replaceChildren(mdbNode("p", "mdb-note mdb-search-status", "Searching…"));
    open();
    try {
      const found = await mdbSearch(query);
      if (mine !== token) return;
      results.replaceChildren();
      const group = (label, items, make) => {
        if (!items.length) return;
        const box = mdbNode("div", "mdb-search-group");
        box.setAttribute("role", "group");
        box.setAttribute("aria-label", label);
        box.append(mdbNode("h4", "", label), ...items.map(make));
        results.append(box);
      };
      group("Movies", found.movies, (raw) => { const movie = mdbMovie(raw); return option(`#movies/movie/${movie.id}`, mdbPoster(movie.poster, movie.title, "mdb-thumb"), movie.title, [movie.year, movie.vote && movie.votes > 10 ? `★ ${movie.vote.toFixed(1)}` : ""].filter(Boolean).join(" · ")); });
      group("TV shows", found.shows || [], (raw) => { const show = mdbShow(raw); return option(`#movies/show/${show.id}`, mdbPoster(show.poster, show.title, "mdb-thumb"), show.title, ["TV", show.year, show.vote && show.votes > 10 ? `★ ${show.vote.toFixed(1)}` : ""].filter(Boolean).join(" · ")); });
      group("Actors", found.actors, (person) => option(`#movies/person/${person.id}`, mdbPortrait(person.profile_path, person.name, "mdb-thumb is-round"), person.name, person.known.length ? `Known for ${person.known.join(", ")}` : "Actor"));
      group("Directors & filmmakers", found.directors, (person) => option(`#movies/person/${person.id}`, mdbPortrait(person.profile_path, person.name, "mdb-thumb is-round"), person.name, person.known.length ? `Known for ${person.known.join(", ")}` : person.department || "Director"));
      if (!results.children.length) results.append(mdbNode("p", "mdb-note mdb-search-status", `No matches for “${query}”.`));
      const all = mdbLink(`See all results for “${query}”`, `#movies/search?q=${encodeURIComponent(query)}`, "mdb-search-all");
      all.addEventListener("click", close);
      results.append(all);
      if (found.source === "snapshot") results.append(mdbNode("p", "mdb-note mdb-search-status", "Searching the offline catalog (widely seen films). Connect TMDB for every film and person."));
    } catch (error) {
      if (mine !== token) return;
      results.replaceChildren(mdbNode("p", "mdb-note mdb-search-status", error.offline ? "Search needs TMDB or the daily snapshot, and neither is available yet." : `Search failed: ${error.message}`));
    }
  };
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  input.addEventListener("focus", () => { if (results.children.length && input.value.trim().length >= 2) open(); });
  input.addEventListener("keydown", (event) => {
    const list = options();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!list.length) return;
      event.preventDefault();
      open();
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      list.forEach((item, index) => item.setAttribute("aria-selected", String(index === active)));
      input.setAttribute("aria-activedescendant", list[active].id);
      list[active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0 && list[active]) list[active].click();
      else if (input.value.trim().length >= 2) location.hash = `#movies/search?q=${encodeURIComponent(input.value.trim())}`;
      close();
    } else if (event.key === "Escape") {
      close();
    }
  });
  wrap.mdbClose = close;
  if (!mdbState.searchListener) {
    mdbState.searchListener = true;
    document.addEventListener("click", (event) => {
      for (const box of document.querySelectorAll(".mdb-search")) if (!box.contains(event.target)) box.mdbClose?.();
    });
  }
  if (autofocus) setTimeout(() => input.focus(), 0);
  return wrap;
}

function createMovieSearchPage(query) {
  const root = mdbNode("div", "mdb-stack");
  const panel = mdbPanel(`Results for “${query}”`);
  root.append(panel);
  panel.append(mdbSkeletonGrid(6));
  mdbSearch(query, { limit: 40 }).then((found) => {
    panel.replaceChildren(mdbNode("h3", "", `Results for “${query}”`));
    const section = (label, node) => { panel.append(mdbNode("h4", "mdb-subhead", label), node); };
    if (found.movies.length) section(`Movies (${found.movies.length})`, mdbGrid(found.movies));
    if (found.shows?.length) { const grid = mdbNode("div", "mdb-grid"); for (const show of found.shows) grid.append(mdbShowCard(show)); section(`TV shows (${found.shows.length})`, grid); }
    const people = (list) => { const grid = mdbNode("div", "mdb-people-grid"); for (const person of list) grid.append(mdbPersonCard(person, person.known.join(", "))); return grid; };
    if (found.actors.length) section(`Actors (${found.actors.length})`, people(found.actors));
    if (found.directors.length) section(`Directors & filmmakers (${found.directors.length})`, people(found.directors));
    if (!found.movies.length && !found.shows?.length && !found.actors.length && !found.directors.length) panel.append(mdbEmpty("No movies, shows or people match. Check the spelling, or try fewer words."));
    if (found.source === "snapshot") panel.append(mdbNode("p", "mdb-note", "These results come from the offline catalog of widely seen films. Connect TMDB to search everything."));
  }).catch((error) => panel.replaceChildren(mdbError(error, () => root.replaceWith(createMovieSearchPage(query)))));
  return root;
}

// ---------- movie page ----------

function mdbCertification(details) {
  const pick = (country) => {
    const block = details.release_dates?.results?.find((item) => item.iso_3166_1 === country);
    const dates = (block?.release_dates || []).filter((item) => item.certification);
    return (dates.find((item) => item.type === 3) || dates[0])?.certification || "";
  };
  const us = pick("US");
  if (us) return { value: us, country: "US" };
  for (const country of details.origin_country || []) {
    const value = pick(country);
    if (value) return { value, country };
  }
  return null;
}

function createMoviePage(tmdbId) {
  const root = mdbNode("article", "mdb-movie");
  root.append(mdbNode("div", "mdb-hero is-skeleton"), mdbSkeletonGrid(6));
  const load = async () => {
    try {
      const details = await tmdb(`movie/${tmdbId}`, { append_to_response: "credits,videos,images,release_dates,watch/providers,similar,recommendations,external_ids", include_image_language: "en,null" });
      if (!details) {
        root.replaceChildren(mdbEmpty("TMDB has no movie with this id."));
        return;
      }
      mdbRemember(details);
      renderMoviePage(root, details);
    } catch (error) {
      if (error.offline) {
        const index = await mdbSnapshotIndex().catch(() => null);
        const record = index?.movies.find((movie) => String(movie.id) === String(tmdbId));
        root.replaceChildren();
        if (record) renderMovieSnapshot(root, record);
        root.append(mdbError(error));
        return;
      }
      root.replaceChildren(mdbError(error, load));
    }
  };
  load();
  return root;
}

// Without live TMDB: what the daily snapshot knows (title, year, poster, rating), plus your controls.
function renderMovieSnapshot(root, record) {
  const movie = mdbMovie(record);
  const hero = mdbNode("header", "mdb-hero");
  if (movie.backdrop) hero.style.setProperty("--backdrop", `url("${mdbImg(movie.backdrop, "w1280")}")`);
  const copy = mdbNode("div", "mdb-hero-copy");
  copy.append(mdbNode("h2", "", movie.title), mdbNode("p", "mdb-hero-facts", [movie.year, movie.votes ? `★ ${movie.vote.toFixed(1)} TMDB (${movie.votes.toLocaleString()} votes)` : ""].filter(Boolean).join(" · ")));
  hero.append(mdbPoster(movie.poster, movie.title, "mdb-poster is-large"), copy);
  root.append(hero, renderMyControls(movie));
}

function renderMoviePage(root, details) {
  const movie = { ...mdbMovie(details), runtime: details.runtime, genres: (details.genres || []).map((genre) => genre.name), imdb: details.imdb_id };
  const crew = details.credits?.crew || [];
  const cast = details.credits?.cast || [];
  const byJob = (jobs) => {
    const seen = new Map();
    for (const member of crew) if (jobs.includes(member.job) && !seen.has(member.id)) seen.set(member.id, member);
    return [...seen.values()];
  };
  const directors = byJob(["Director"]);
  const writers = byJob(["Screenplay", "Writer", "Story", "Novel", "Author", "Original Story"]);
  const certification = mdbCertification(details);
  document.title = `${movie.title}${movie.year ? ` (${movie.year})` : ""} · Movies · Seven Channels`;

  // Hero.
  const hero = mdbNode("header", "mdb-hero");
  if (details.backdrop_path) hero.style.setProperty("--backdrop", `url("${mdbImg(details.backdrop_path, "w1280")}")`);
  const copy = mdbNode("div", "mdb-hero-copy");
  const title = mdbNode("h2", "", movie.title);
  copy.append(title);
  if (details.original_title && details.original_title !== details.title) copy.append(mdbNode("p", "mdb-original", `Original title: ${details.original_title}`));
  const facts = [movie.year, mdbRuntime(details.runtime), certification ? `${certification.value}${certification.country !== "US" ? ` (${certification.country})` : ""}` : "",
    mdbLanguage(details.original_language), (details.origin_country || []).map(mdbCountry).join(", ")].filter(Boolean);
  copy.append(mdbNode("p", "mdb-hero-facts", facts.join(" · ")));
  const genres = mdbNode("div", "mdb-chips");
  for (const genre of details.genres || []) genres.append(mdbLink(genre.name, `#movies/discover?genres=${genre.id}`, "mdb-chip"));
  copy.append(genres);
  if (details.vote_count) {
    const score = mdbNode("p", "mdb-score");
    score.append(mdbNode("strong", "", details.vote_average.toFixed(1)), mdbNode("span", "", ` / 10 on TMDB · ${details.vote_count.toLocaleString()} votes`));
    copy.append(score);
  }
  if (details.tagline) copy.append(mdbNode("p", "mdb-tagline", details.tagline));
  if (directors.length) {
    const line = mdbNode("p", "mdb-credit-line");
    line.append(mdbNode("span", "", directors.length > 1 ? "Directors " : "Director "));
    directors.forEach((person, index) => line.append(index ? ", " : "", mdbLink(person.name, `#movies/person/${person.id}`)));
    copy.append(line);
  }
  hero.append(mdbPoster(details.poster_path, movie.title, "mdb-poster is-large"), copy);
  root.replaceChildren(hero);

  const layout = mdbNode("div", "mdb-movie-layout");
  const main = mdbNode("div", "mdb-stack");
  const side = mdbNode("aside", "mdb-stack");
  layout.append(main, side);
  root.append(layout);

  // Overview (plot can be hidden with the spoiler setting).
  const about = mdbPanel("Synopsis");
  if (details.overview) about.append(mdbSpoiler(details.overview, false));
  else about.append(mdbNode("p", "mdb-note", "TMDB has no synopsis for this film yet."));
  main.append(about);

  // Cast.
  if (cast.length) {
    const panel = mdbPanel(`Cast (${cast.length})`);
    const grid = mdbNode("div", "mdb-people-grid");
    const show = (count) => {
      grid.replaceChildren(...cast.slice(0, count).map((member) => mdbPersonCard(member, member.character || "")));
    };
    show(18);
    panel.append(grid);
    if (cast.length > 18) {
      const more = mdbNode("button", "secondary", `Show all ${cast.length}`);
      more.type = "button";
      more.addEventListener("click", () => { show(cast.length); more.remove(); });
      panel.append(more);
    }
    main.append(panel);
  }

  // Crew by role.
  const crewPanel = mdbPanel("Crew");
  const roles = [["Directed by", ["Director"]], ["Written by", ["Screenplay", "Writer", "Story", "Novel", "Author", "Original Story"]],
    ["Cinematography", ["Director of Photography"]], ["Music", ["Original Music Composer", "Music"]], ["Editing", ["Editor"]],
    ["Produced by", ["Producer"]], ["Executive producers", ["Executive Producer"]], ["Production design", ["Production Design"]],
    ["Costume design", ["Costume Design"]], ["Casting", ["Casting"]]];
  const list = mdbNode("dl", "mdb-crew");
  for (const [label, jobs] of roles) {
    const people = byJob(jobs);
    if (!people.length) continue;
    const dd = mdbNode("dd");
    people.slice(0, 8).forEach((person, index) => dd.append(index ? ", " : "", mdbLink(person.name, `#movies/person/${person.id}`)));
    if (people.length > 8) dd.append(` and ${people.length - 8} more`);
    list.append(mdbNode("dt", "", label), dd);
  }
  if (list.children.length) crewPanel.append(list);
  else crewPanel.append(mdbNode("p", "mdb-note", "TMDB lists no crew for this film yet."));
  if (crew.length) {
    const all = document.createElement("details");
    all.append(mdbNode("summary", "", `Full crew (${crew.length})`));
    const departments = new Map();
    for (const member of crew) departments.set(member.department, [...(departments.get(member.department) || []), member]);
    const full = mdbNode("dl", "mdb-crew");
    for (const [department, members] of [...departments.entries()].sort()) {
      const dd = mdbNode("dd");
      members.forEach((member, index) => dd.append(index ? ", " : "", mdbLink(member.name, `#movies/person/${member.id}`), ` (${member.job})`));
      full.append(mdbNode("dt", "", department), dd);
    }
    all.append(full);
    crewPanel.append(all);
  }
  main.append(crewPanel);

  // Trailers (YouTube, loaded only when played) and images.
  const videos = (details.videos?.results || []).filter((video) => video.site === "YouTube" && ["Trailer", "Teaser"].includes(video.type))
    .sort((a, b) => Number(b.official) - Number(a.official) || (a.type === "Trailer" ? -1 : 1)).slice(0, 4);
  if (videos.length) {
    const panel = mdbPanel("Trailers");
    const row = mdbNode("div", "mdb-videos");
    for (const video of videos) {
      const button = mdbNode("button", "mdb-video");
      button.type = "button";
      button.setAttribute("aria-label", `Play ${video.name}`);
      const thumb = document.createElement("img");
      thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.key)}/hqdefault.jpg`;
      thumb.alt = "";
      thumb.loading = "lazy";
      button.append(thumb, mdbNode("span", "mdb-play", "▶"), mdbNode("span", "mdb-video-title", video.name));
      button.addEventListener("click", () => {
        const frame = document.createElement("iframe");
        frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.key)}?autoplay=1`;
        frame.title = video.name;
        frame.allow = "autoplay; encrypted-media; picture-in-picture";
        frame.allowFullscreen = true;
        frame.className = "mdb-video-frame";
        button.replaceWith(frame);
      });
      row.append(button);
    }
    panel.append(row);
    main.append(panel);
  }
  const stills = [...(details.images?.backdrops || [])].slice(0, 12);
  if (stills.length) {
    const panel = mdbPanel("Stills");
    const row = mdbNode("div", "mdb-stills");
    for (const still of stills) {
      const link = mdbExternal("", mdbImg(still.file_path, "original"), "mdb-still");
      link.setAttribute("aria-label", "Open still in full size");
      link.append(mdbImage(still.file_path, "w300", "", "", "w780"));
      row.append(link);
    }
    panel.append(row);
    main.append(panel);
  }

  // Your controls and history.
  side.append(renderMyControls(movie, details));

  // Details panel.
  const facts2 = mdbPanel("Details");
  const dl = mdbNode("dl", "mdb-facts");
  const add = (label, value) => { if (value) dl.append(mdbNode("dt", "", label), typeof value === "string" ? mdbNode("dd", "", value) : (() => { const dd = mdbNode("dd"); dd.append(value); return dd; })()); };
  add("Release date", details.release_date ? mdbDate(details.release_date) : "");
  add("Runtime", mdbRuntime(details.runtime));
  add("Original language", mdbLanguage(details.original_language));
  add("Country", (details.origin_country?.length ? details.origin_country : (details.production_countries || []).map((country) => country.iso_3166_1)).map(mdbCountry).join(", "));
  if (writers.length) {
    const span = mdbNode("span");
    writers.slice(0, 5).forEach((person, index) => span.append(index ? ", " : "", mdbLink(person.name, `#movies/person/${person.id}`)));
    add("Writers", span);
  }
  add("Production", (details.production_companies || []).slice(0, 5).map((company) => company.name).join(", "));
  add("Status", details.status && details.status !== "Released" ? details.status : "");
  add("Budget", details.budget ? `$${details.budget.toLocaleString()}` : "");
  add("Box office", details.revenue ? `$${details.revenue.toLocaleString()}` : "");
  facts2.append(dl);
  const links = mdbNode("div", "mdb-chips");
  links.append(mdbExternal("TMDB ↗", `https://www.themoviedb.org/movie/${details.id}`, "mdb-chip"));
  if (details.imdb_id) links.append(mdbExternal("IMDb ↗", `https://www.imdb.com/title/${details.imdb_id}/`, "mdb-chip"));
  if (details.external_ids?.wikidata_id) links.append(mdbExternal("Wikidata ↗", `https://www.wikidata.org/wiki/${details.external_ids.wikidata_id}`, "mdb-chip"));
  facts2.append(links);
  side.append(facts2);

  // Where to watch (US), from JustWatch via TMDB.
  const watch = mdbPanel("Where to watch (US)");
  const providers = details["watch/providers"]?.results?.US;
  if (!providers) {
    watch.append(mdbNode("p", "mdb-note", "No US streaming, rental or purchase options are listed right now."));
  } else {
    for (const [key, label] of [["flatrate", "Stream"], ["free", "Free"], ["ads", "With ads"], ["rent", "Rent"], ["buy", "Buy"]]) {
      if (!providers[key]?.length) continue;
      const row = mdbNode("div", "mdb-providers");
      row.append(mdbNode("span", "mdb-field-label", label));
      for (const provider of providers[key]) {
        const logo = mdbImage(provider.logo_path, "w92", provider.provider_name, "mdb-provider");
        logo.title = provider.provider_name;
        row.append(logo);
      }
      watch.append(row);
    }
    if (providers.link) watch.append(mdbExternal("See prices and links on TMDB ↗", providers.link, "mdb-more"));
  }
  watch.append(mdbNode("p", "mdb-note", "Availability data from JustWatch."));
  side.append(watch);

  // Franchise / collection.
  if (details.belongs_to_collection) {
    const panel = mdbPanel(details.belongs_to_collection.name);
    panel.append(mdbSkeletonGrid(4));
    main.append(panel);
    tmdb(`collection/${details.belongs_to_collection.id}`).then((collection) => {
      const parts = (collection?.parts || []).sort((a, b) => String(a.release_date || "9999").localeCompare(String(b.release_date || "9999")));
      panel.replaceChildren(mdbNode("h3", "", `${details.belongs_to_collection.name} (${parts.length} films, in release order)`), mdbGrid(parts, (part) => ({ extra: String(part.id) === String(details.id) ? "This film" : "" })));
    }).catch(() => panel.replaceChildren(mdbNode("h3", "", details.belongs_to_collection.name), mdbNode("p", "mdb-note", "The rest of this series couldn’t be loaded.")));
  }

  // Recommended and similar.
  const recommended = (details.recommendations?.results || []).slice(0, 18);
  const similar = (details.similar?.results || []).slice(0, 18);
  if (recommended.length) main.append(mdbRow("Recommended", recommended, { note: "Popular among people who watched this film (TMDB recommendations)." }));
  if (similar.length) main.append(mdbRow("Similar movies", similar, { note: "Matched on genres and keywords by TMDB." }));
  root.append(mdbAttribution({ justWatch: Boolean(providers) }));
}

// Watch status, rating, favorite, diary and lists for one movie.
function renderMyControls(movie, details = null) {
  const panel = mdbPanel("Your movie", "mdb-mine");
  const draw = () => {
    panel.replaceChildren(mdbNode("h3", "", "Your movie"));
    const entry = mdbEntry(movie.id);
    const status = mdbSelect([["", "Not in your movies"], ["next", "Watchlist"], ["now", "Watching"], ["done", "Seen"]], entry?.status || "", "Status");
    status.addEventListener("change", () => { mdbSetStatus(movie, status.value); draw(); });
    const rating = mdbSelect([["", "No rating"], ...Array.from({ length: 10 }, (_, index) => [String(10 - index), `★ ${10 - index}/10`])], entry?.rating ? String(entry.rating) : "", "Your rating");
    rating.addEventListener("change", () => { mdbSetRating(movie, Number(rating.value) || null); draw(); });
    const favorite = mdbNode("button", `secondary mdb-fav${mdbFavorite(movie.id) ? " is-on" : ""}`, mdbFavorite(movie.id) ? "♥ Favorite" : "♡ Add to favorites");
    favorite.type = "button";
    favorite.setAttribute("aria-pressed", String(mdbFavorite(movie.id)));
    favorite.addEventListener("click", () => { mdbToggleFavorite(movie); draw(); });
    const controls = mdbNode("div", "mdb-form-grid");
    controls.append(mdbField("Status", status), mdbField("Rating", rating));
    panel.append(controls, favorite);
    if (entry && entry.meta?.source === "wikidata") panel.append(mdbNode("p", "mdb-note", `Linked to your saved entry “${entry.title}”.`));
    // Diary.
    const history = movieLibActive("diary").filter((item) => item.tmdbId === String(movie.id)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    panel.append(mdbNode("h4", "mdb-subhead", `Your viewings (${history.length})`));
    if (history.length) {
      const list = mdbNode("ul", "mdb-history");
      for (const item of history) {
        const li = mdbNode("li");
        li.append(mdbNode("strong", "", item.date ? mdbDate(item.date) : "Undated"), mdbNode("span", "", [item.rating ? `★ ${item.rating}` : "", item.rewatch ? "Rewatch" : "", item.format].filter(Boolean).join(" · ")));
        if (item.review) li.append(mdbSpoiler(item.review, item.spoiler));
        if (item.notes) li.append(mdbNode("small", "mdb-note", item.notes));
        const edit = mdbNode("button", "secondary mdb-small", "Edit");
        edit.type = "button";
        edit.addEventListener("click", () => li.replaceWith(createDiaryForm(movie, item, draw)));
        const remove = mdbNode("button", "secondary mdb-small", "Delete");
        remove.type = "button";
        remove.addEventListener("click", () => { if (confirm("Delete this diary entry and its review?")) { movieLibRemove("diary", item.id); draw(); } });
        const actions = mdbNode("div", "mdb-actions");
        actions.append(edit, remove);
        li.append(actions);
        list.append(li);
      }
      panel.append(list);
    }
    const log = mdbNode("button", "", history.length || entry?.status === "done" ? "Log a rewatch" : "Log a viewing");
    log.type = "button";
    log.addEventListener("click", () => log.replaceWith(createDiaryForm(movie, null, draw)));
    panel.append(log);
    // Lists.
    const lists = movieLibActive("lists");
    const listRow = mdbNode("div", "mdb-actions");
    const pick = mdbSelect([["", lists.length ? "Add to a list…" : "No lists yet"], ...lists.map((list) => [list.id, `${list.name}${(list.items || []).some((item) => item.tmdbId === String(movie.id)) ? " ✓" : ""}`])], "", "Add to a list");
    pick.disabled = !lists.length;
    pick.addEventListener("change", () => {
      const list = lists.find((item) => item.id === pick.value);
      if (!list) return;
      if (!(list.items || []).some((item) => item.tmdbId === String(movie.id))) {
        movieLibPut("lists", { ...list, items: [...(list.items || []), { tmdbId: String(movie.id), title: movie.title, year: movie.year, poster: movie.poster }] });
      }
      draw();
    });
    listRow.append(pick, mdbLink("Manage lists", "#movies/lists", "mdb-more"));
    panel.append(listRow);
  };
  draw();
  return panel;
}

// Add or edit a diary entry (a viewing). Several entries per movie are allowed; the movie record isn't duplicated.
function createDiaryForm(movie, item, done) {
  const form = mdbNode("form", "mdb-diary-form");
  const previous = movieLibActive("diary").some((entry) => entry.tmdbId === String(movie.id) && entry.id !== item?.id);
  const date = Object.assign(document.createElement("input"), { type: "date", value: item?.date || new Date().toISOString().slice(0, 10), max: new Date(Date.now() + 86400000).toISOString().slice(0, 10) });
  const rating = mdbSelect([["", "No rating"], ...Array.from({ length: 10 }, (_, index) => [String(10 - index), `★ ${10 - index}/10`])], item?.rating ? String(item.rating) : String(mdbEntry(movie.id)?.rating || ""), "Rating");
  const format = mdbSelect([["", "Not recorded"], ["theater", "Theater"], ["streaming", "Streaming"], ["physical", "Physical media"], ["tv", "TV broadcast"], ["other", "Other"]], item?.format || "", "Format");
  const review = Object.assign(document.createElement("textarea"), { rows: 4, maxLength: 5000, placeholder: "Your review (optional)", value: item?.review || "" });
  const notes = Object.assign(document.createElement("input"), { type: "text", maxLength: 300, placeholder: "Where, with whom… (optional)", value: item?.notes || "" });
  const check = (label, checked) => {
    const wrap = mdbNode("label", "mdb-check");
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked });
    wrap.append(box, mdbNode("span", "", label));
    return [wrap, box];
  };
  const [rewatchField, rewatch] = check("Rewatch", item ? Boolean(item.rewatch) : previous || mdbEntry(movie.id)?.status === "done");
  const [spoilerField, spoiler] = check("Review contains spoilers", Boolean(item?.spoiler));
  const [rateField, rateMovie] = check("Also set as my rating for this movie", !item);
  const grid = mdbNode("div", "mdb-form-grid");
  grid.append(mdbField("Date watched", date), mdbField("Rating", rating), mdbField("Format", format));
  const save = mdbNode("button", "", item ? "Save changes" : "Add to diary");
  save.type = "submit";
  const cancel = mdbNode("button", "secondary", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", done);
  const actions = mdbNode("div", "mdb-actions");
  actions.append(save, cancel);
  form.append(grid, mdbField("Review", review), mdbField("Notes", notes), rewatchField, spoilerField, rateField, actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return;
    const value = Number(rating.value) || null;
    movieLibPut("diary", { id: item?.id, tmdbId: String(movie.id), title: movie.title, year: movie.year, poster: movie.poster, date: date.value, rating: value,
      review: review.value.trim(), spoiler: spoiler.checked && Boolean(review.value.trim()), rewatch: rewatch.checked, format: format.value, notes: notes.value.trim() });
    const entry = mdbEntry(movie.id);
    if (!entry || entry.status !== "done") mdbSetStatus(movie, "done");
    if (rateMovie.checked && value) mdbSetRating(movie, value);
    done();
  });
  return form;
}

// ---------- person page ----------

const mdbRoleTabs = [["acting", "Acting"], ["directing", "Directing"], ["writing", "Writing"], ["producing", "Producing"], ["crew", "Other crew"]];
const mdbPersonUi = { sort: "newest", show: "all" };

function mdbPersonCredits(person) {
  const credits = person.movie_credits || {};
  const unique = (list, jobLabel) => {
    const map = new Map();
    for (const credit of list) {
      const existing = map.get(credit.id);
      const label = jobLabel(credit);
      if (existing) { if (label && !existing.roles.includes(label)) existing.roles.push(label); continue; }
      map.set(credit.id, { ...credit, roles: label ? [label] : [] });
    }
    return [...map.values()];
  };
  const crew = credits.crew || [];
  return {
    acting: unique(credits.cast || [], (credit) => credit.character || ""),
    directing: unique(crew.filter((credit) => credit.job === "Director"), () => "Director"),
    writing: unique(crew.filter((credit) => credit.department === "Writing"), (credit) => credit.job),
    producing: unique(crew.filter((credit) => credit.department === "Production" && /Producer/.test(credit.job)), (credit) => credit.job),
    crew: unique(crew.filter((credit) => credit.job !== "Director" && credit.department !== "Writing" && !(credit.department === "Production" && /Producer/.test(credit.job))), (credit) => credit.job),
  };
}

function createPersonPage(personId) {
  const root = mdbNode("article", "mdb-person");
  root.append(mdbSkeletonGrid(8));
  const load = async () => {
    try {
      const person = await tmdb(`person/${personId}`, { append_to_response: "movie_credits,tv_credits,external_ids" });
      if (!person) { root.replaceChildren(mdbEmpty("TMDB has no person with this id.")); return; }
      renderPersonPage(root, person);
    } catch (error) {
      if (error.offline) {
        const index = await mdbSnapshotIndex().catch(() => null);
        const record = index?.people.get(String(personId));
        root.replaceChildren();
        if (record) {
          const header = mdbNode("header", "mdb-person-head");
          const copy = mdbNode("div", "mdb-stack");
          copy.append(mdbNode("h2", "", record.n), mdbNode("p", "mdb-note", [record.b ? `Born ${mdbDate(record.b)}` : "", record.bp].filter(Boolean).join(" · ")));
          const known = mdbNode("p", "");
          known.append("Known for ");
          (record.k || []).forEach(([id, title], index) => known.append(index ? ", " : "", mdbLink(title, `#movies/movie/${id}`)));
          copy.append(known);
          header.append(mdbPortrait(record.p, record.n, "mdb-portrait is-large"), copy);
          root.append(header);
        }
        root.append(mdbError(error));
        return;
      }
      root.replaceChildren(mdbError(error, load));
    }
  };
  load();
  return root;
}

function renderPersonPage(root, person) {
  document.title = `${person.name} · Movies & TV · Seven Channels`;
  const credits = mdbPersonCredits(person);
  const primary = person.known_for_department === "Directing" && credits.directing.length ? "directing"
    : person.known_for_department === "Writing" && credits.writing.length ? "writing" : credits.acting.length ? "acting"
      : mdbRoleTabs.find(([key]) => credits[key].length)?.[0] || "acting";
  let role = primary;
  const watched = mdbWatched();
  const tracked = mdbTracked();
  const ratingOf = (id) => Number(tracked.get(String(id))?.rating) || null;
  const today = new Date().toISOString().slice(0, 10);

  const header = mdbNode("header", "mdb-person-head");
  const copy = mdbNode("div", "mdb-stack");
  copy.append(mdbNode("h2", "", person.name));
  const born = person.birthday ? `Born ${mdbDate(person.birthday)}${person.place_of_birth ? ` in ${person.place_of_birth}` : ""}` : person.place_of_birth ? `Born in ${person.place_of_birth}` : "";
  const age = (from, to) => { if (!from) return null; const a = new Date(`${from}T12:00:00`); const b = to ? new Date(`${to}T12:00:00`) : new Date(); let years = b.getFullYear() - a.getFullYear(); if (b < new Date(b.getFullYear(), a.getMonth(), a.getDate())) years--; return years; };
  const life = [person.known_for_department ? `Known for ${person.known_for_department.toLowerCase()}` : "", born,
    person.deathday ? `Died ${mdbDate(person.deathday)} (aged ${age(person.birthday, person.deathday)})` : person.birthday ? `Age ${age(person.birthday)}` : ""].filter(Boolean);
  for (const line of life) copy.append(mdbNode("p", "mdb-note", line));
  if (person.biography) {
    const bio = mdbNode("div", "mdb-bio");
    const paragraphs = person.biography.split(/\n+/).filter(Boolean);
    paragraphs.forEach((text, index) => { const p = mdbNode("p", "", text); if (index > 1) p.hidden = true; bio.append(p); });
    if (paragraphs.length > 2) {
      const more = mdbNode("button", "secondary mdb-small", "Read full biography");
      more.type = "button";
      more.addEventListener("click", () => { bio.querySelectorAll("p[hidden]").forEach((p) => { p.hidden = false; }); more.remove(); });
      bio.append(more);
    }
    copy.append(bio);
  } else {
    copy.append(mdbNode("p", "mdb-note", "TMDB has no biography for this person yet."));
  }
  const links = mdbNode("div", "mdb-chips");
  links.append(mdbExternal("TMDB ↗", `https://www.themoviedb.org/person/${person.id}`, "mdb-chip"));
  if (person.imdb_id) links.append(mdbExternal("IMDb ↗", `https://www.imdb.com/name/${person.imdb_id}/`, "mdb-chip"));
  copy.append(links);
  header.append(mdbPortrait(person.profile_path, person.name, "mdb-portrait is-large"), copy);
  root.replaceChildren(header);

  const body = mdbNode("div", "mdb-stack");
  root.append(body);
  const tv = typeof mdbPersonTvPanel === "function" ? mdbPersonTvPanel(person) : null;
  if (tv) root.append(tv);
  root.append(mdbAttribution());

  const draw = () => {
    body.replaceChildren();
    const list = credits[role];
    const completion = movieCompletion(list, mdbWatched(), (id) => ratingOf(id));
    // Completion and highlights.
    const summary = mdbPanel(`${mdbRoleTabs.find(([key]) => key === role)[1]} filmography`);
    const tiles = mdbNode("div", "mdb-metrics");
    const tile = (label, value, note) => { const box = mdbNode("div", "mdb-metric"); box.append(mdbNode("span", "", label), mdbNode("strong", "", value), mdbNode("small", "", note)); tiles.append(box); };
    tile("Completion", `${Math.round(completion.percent * 100)}%`, `${completion.watched} of ${completion.total} released films seen`);
    tile("Remaining", String(completion.remaining), completion.remaining ? "released films you haven’t logged" : "You’ve seen them all");
    tile("Your favorite", completion.best ? `★ ${completion.best.rating}` : "—", completion.best ? completion.best.credit.title : "Rate films you’ve seen");
    const upcoming = list.filter((credit) => !credit.release_date || credit.release_date > today);
    tile("Upcoming", String(upcoming.length), upcoming.length ? "unreleased or undated" : "None announced");
    summary.append(tiles);
    const progress = mdbNode("div", "mdb-progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-valuenow", String(Math.round(completion.percent * 100)));
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    const fill = mdbNode("span");
    fill.style.width = `${completion.percent * 100}%`;
    progress.append(fill);
    const ring = tiles.firstElementChild.querySelector("strong");
    ring.classList.add("sc-watch-ring");
    ring.style.setProperty("--portion", String(completion.percent));
    summary.append(progress);
    if (completion.unwatched.length) {
      const add = mdbNode("button", "secondary", `Add ${completion.unwatched.filter((credit) => !mdbEntry(credit.id)).length} unseen films to your watchlist`);
      add.type = "button";
      add.disabled = !completion.unwatched.some((credit) => !mdbEntry(credit.id));
      add.addEventListener("click", () => {
        const pending = completion.unwatched.filter((credit) => !mdbEntry(credit.id));
        if (!pending.length || !confirm(`Add ${pending.length} films to your watchlist?`)) return;
        for (const credit of pending) mdbSetStatus(mdbMovie(credit), "next");
        draw();
      });
      summary.append(add);
    }
    body.append(summary);

    // Role tabs.
    const tabs = mdbNode("div", "mdb-tabs");
    tabs.setAttribute("role", "tablist");
    for (const [key, label] of mdbRoleTabs) {
      if (!credits[key].length) continue;
      const button = mdbNode("button", "secondary", `${label} (${credits[key].length})`);
      button.type = "button";
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(key === role));
      button.addEventListener("click", () => { role = key; draw(); });
      tabs.append(button);
    }

    // Highlights.
    const released = list.filter((credit) => credit.release_date && credit.release_date <= today);
    const rated = released.filter((credit) => credit.vote_count >= 50).sort((a, b) => b.vote_average - a.vote_average).slice(0, 8);
    const popular = [...released].sort((a, b) => b.popularity - a.popularity).slice(0, 8);
    if (popular.length) body.append(mdbRow("Most popular", popular));
    if (rated.length) body.append(mdbRow("Highest rated on TMDB", rated, { note: "Films with at least 50 votes." }));
    if (upcoming.length) body.append(mdbRow("Upcoming and in development", upcoming.sort((a, b) => String(a.release_date || "9999").localeCompare(String(b.release_date || "9999")))));

    // Career timeline (films per year).
    const years = new Map();
    for (const credit of released) { const year = Number(credit.release_date.slice(0, 4)); years.set(year, (years.get(year) || 0) + 1); }
    if (years.size > 1) {
      const panel = mdbPanel("Career timeline");
      const first = Math.min(...years.keys());
      const last = Math.max(...years.keys());
      const max = Math.max(...years.values());
      const span = last - first + 1;
      const width = Math.max(320, span * 10);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", `0 0 ${width} 90`);
      svg.setAttribute("class", "mdb-timeline");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", `${released.length} films from ${first} to ${last}; busiest year ${[...years.entries()].sort((a, b) => b[1] - a[1])[0][0]}`);
      for (const [year, count] of years) {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        const height = (count / max) * 60;
        rect.setAttribute("x", String(((year - first) / span) * width));
        rect.setAttribute("y", String(70 - height));
        rect.setAttribute("width", String(Math.max(3, width / span - 2)));
        rect.setAttribute("height", String(height));
        rect.setAttribute("rx", "2");
        const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
        title.textContent = `${year}: ${count} film${count === 1 ? "" : "s"}`;
        rect.append(title);
        svg.append(rect);
      }
      for (const year of [first, last]) {
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", String(year === first ? 0 : width));
        label.setAttribute("y", "86");
        label.setAttribute("text-anchor", year === first ? "start" : "end");
        label.textContent = String(year);
        svg.append(label);
      }
      const scroll = mdbNode("div", "mdb-scroll");
      scroll.append(svg);
      panel.append(scroll);
      body.append(panel);
    }

    // Full filmography explorer.
    const explorer = mdbPanel("Complete filmography");
    explorer.append(tabs);
    const controls = mdbNode("div", "mdb-form-grid");
    const sort = mdbSelect([["newest", "Release date (newest)"], ["oldest", "Chronological (oldest)"], ["rating", "TMDB rating"], ["popularity", "Popularity"], ["mine", "Your rating"]], mdbPersonUi.sort, "Sort");
    const show = mdbSelect([["all", "All films"], ["unseen", "Not seen"], ["seen", "Seen"]], mdbPersonUi.show, "Show");
    sort.addEventListener("change", () => { mdbPersonUi.sort = sort.value; draw(); });
    show.addEventListener("change", () => { mdbPersonUi.show = show.value; draw(); });
    controls.append(mdbField("Sort by", sort), mdbField("Show", show));
    explorer.append(controls);
    const nowWatched = mdbWatched();
    const rows = list.filter((credit) => mdbPersonUi.show === "all" || (mdbPersonUi.show === "seen") === nowWatched.has(String(credit.id)));
    const sorters = {
      newest: (a, b) => String(b.release_date || "9999").localeCompare(String(a.release_date || "9999")),
      oldest: (a, b) => String(a.release_date || "9999").localeCompare(String(b.release_date || "9999")),
      rating: (a, b) => (b.vote_count >= 20 ? b.vote_average : 0) - (a.vote_count >= 20 ? a.vote_average : 0),
      popularity: (a, b) => b.popularity - a.popularity,
      mine: (a, b) => (ratingOf(b.id) || 0) - (ratingOf(a.id) || 0),
    };
    rows.sort(sorters[mdbPersonUi.sort] || sorters.newest);
    const table = mdbNode("ul", "mdb-filmography");
    for (const credit of rows) {
      const movie = mdbMovie(credit);
      const seen = nowWatched.has(movie.id);
      const entry = mdbEntry(movie.id);
      const li = mdbNode("li", seen ? "is-seen" : "");
      const link = mdbLink("", `#movies/movie/${movie.id}`, "mdb-film-link");
      link.append(mdbPoster(movie.poster, movie.title, "mdb-thumb"));
      const text = mdbNode("span", "");
      text.append(mdbNode("strong", "", movie.title), mdbNode("small", "", [movie.year || "TBA", credit.roles.join(", "), credit.vote_count >= 20 ? `★ ${credit.vote_average.toFixed(1)}` : ""].filter(Boolean).join(" · ")));
      link.append(text);
      li.append(link);
      const actions = mdbNode("div", "mdb-actions");
      if (seen) {
        const rating = mdbSelect([["", "Rate"], ...Array.from({ length: 10 }, (_, index) => [String(10 - index), `★ ${10 - index}`])], entry?.rating ? String(entry.rating) : "", `Your rating for ${movie.title}`);
        rating.addEventListener("change", () => { mdbSetRating(movie, Number(rating.value) || null); });
        actions.append(mdbNode("span", "mdb-badge is-seen", "Seen"), rating);
      } else if (entry?.status === "next") {
        actions.append(mdbNode("span", "mdb-badge is-watchlist", "On watchlist"));
      } else {
        const add = mdbNode("button", "secondary mdb-small", "+ Watchlist");
        add.type = "button";
        add.addEventListener("click", () => { mdbSetStatus(movie, "next"); draw(); });
        actions.append(add);
        if (credit.release_date && credit.release_date <= today) {
          const seenButton = mdbNode("button", "secondary mdb-small", "Seen it");
          seenButton.type = "button";
          seenButton.addEventListener("click", () => { mdbSetStatus(movie, "done"); draw(); });
          actions.append(seenButton);
        }
      }
      li.append(actions);
      table.append(li);
    }
    explorer.append(rows.length ? table : mdbEmpty("No films match."));
    body.append(explorer);

    // Frequent collaborators (from the credits of their most-voted films in this role).
    const collaborators = mdbPanel("Frequent collaborators");
    collaborators.append(mdbNode("p", "mdb-note", "Loading…"));
    body.append(collaborators);
    mdbCollaborators(person.id, released, role).then((result) => {
      collaborators.replaceChildren(mdbNode("h3", "", "Frequent collaborators"));
      if (!result.groups.length) { collaborators.append(mdbNode("p", "mdb-note", "No repeat collaborators found in their best-known films.")); return; }
      for (const group of result.groups) {
        collaborators.append(mdbNode("h4", "mdb-subhead", group.label));
        const grid = mdbNode("div", "mdb-people-grid");
        for (const item of group.people) grid.append(mdbPersonCard(item, `${item.count} films together`));
        collaborators.append(grid);
      }
      collaborators.append(mdbNode("p", "mdb-note", `Based on the cast and crew of their ${result.sample} most-voted films in this role.`));
    }).catch((error) => collaborators.replaceChildren(mdbNode("h3", "", "Frequent collaborators"), mdbError(error)));
  };
  draw();
}

async function mdbCollaborators(personId, credits, role) {
  const sample = [...credits].sort((a, b) => b.vote_count - a.vote_count).slice(0, 20);
  const results = await Promise.all(sample.map((credit) => tmdb(`movie/${credit.id}/credits`).catch(() => null)));
  const tallies = { actors: new Map(), directors: new Map(), crew: new Map() };
  const add = (map, member, label) => {
    if (String(member.id) === String(personId)) return;
    const item = map.get(member.id) || { id: member.id, name: member.name, profile_path: member.profile_path, count: 0, films: new Set(), label };
    if (item.films.has(member.movie)) return;
    item.films.add(member.movie);
    item.count++;
    map.set(member.id, item);
  };
  results.forEach((data, index) => {
    if (!data) return;
    const movieId = sample[index].id;
    for (const member of (data.cast || []).slice(0, 10)) add(tallies.actors, { ...member, movie: movieId });
    for (const member of data.crew || []) {
      if (member.job === "Director") add(tallies.directors, { ...member, movie: movieId });
      else if (["Director of Photography", "Original Music Composer", "Editor", "Screenplay", "Writer", "Producer", "Production Design", "Casting"].includes(member.job)) add(tallies.crew, { ...member, movie: movieId }, member.job);
    }
  });
  const top = (map) => [...map.values()].filter((item) => item.count >= 2).sort((a, b) => b.count - a.count).slice(0, 12);
  const groups = [];
  if (role === "acting") {
    groups.push({ label: "Directors they’ve worked with most", people: top(tallies.directors) }, { label: "Co-stars", people: top(tallies.actors) });
  } else {
    groups.push({ label: "Frequent actors", people: top(tallies.actors) }, { label: "Recurring creative collaborators", people: top(tallies.crew).map((item) => ({ ...item, name: item.name })) });
  }
  return { groups: groups.filter((group) => group.people.length), sample: sample.length };
}

// ---------- people directories ----------

const mdbDirectoryUi = { actors: { q: "", country: "", decade: "", career: "", sort: "popularity", limit: 60 }, directors: { q: "", country: "", decade: "", career: "", sort: "popularity", limit: 60 } };

function createPeopleDirectory(kind) {
  const root = mdbNode("div", "mdb-stack");
  const nav = mdbNode("nav", "le-tabs mdb-subtabs");
  nav.setAttribute("aria-label", "People");
  for (const [key, label] of [["actors", "Actors"], ["directors", "Directors"]]) {
    const link = mdbLink(label, `#movies/people/${key}`);
    if (key === kind) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const panel = mdbPanel(kind === "actors" ? "Actors" : "Directors");
  panel.append(mdbSkeletonGrid(12));
  root.append(nav, panel);
  mdbSnapshot(`people/${kind}`).then(async (data) => {
    let people = data?.people || [];
    let source = "snapshot";
    if (!people.length && kind === "actors" && await mdbLive()) {
      const pages = await Promise.all([1, 2, 3, 4, 5].map((page) => tmdb("person/popular", { page }).catch(() => null)));
      people = pages.flatMap((page) => page?.results || []).filter((person) => person.known_for_department === "Acting")
        .map((person) => ({ id: person.id, n: person.name, p: person.profile_path, pop: person.popularity, k: (person.known_for || []).map((item) => [item.id, item.title || item.name]).slice(0, 3) }));
      source = "live";
    }
    if (!people.length) {
      panel.replaceChildren(mdbNode("h3", "", kind === "actors" ? "Actors" : "Directors"),
        mdbEmpty(`The ${kind} directory is built daily from TMDB and isn’t available yet. Search for anyone with the search bar above.`, mdbLink("How to connect TMDB", "#movies/about", "mdb-more")));
      return;
    }
    renderDirectory(panel, kind, people, source, data?.generatedAt);
  }).catch((error) => panel.replaceChildren(mdbError(error)));
  return root;
}

function renderDirectory(panel, kind, people, source, generatedAt) {
  const ui = mdbDirectoryUi[kind];
  const currentYear = new Date().getFullYear();
  const countries = [...new Set(people.map((person) => person.c).filter(Boolean))].sort();
  const decades = [...new Set(people.map((person) => (person.b ? Math.floor(Number(person.b.slice(0, 4)) / 10) * 10 : null)).filter(Boolean))].sort();
  panel.replaceChildren(mdbNode("h3", "", `${kind === "actors" ? "Actors" : "Directors"} (${people.length.toLocaleString()})`));
  const controls = mdbNode("div", "mdb-form-grid");
  const search = Object.assign(document.createElement("input"), { type: "search", placeholder: "Name", value: ui.q, maxLength: 60 });
  const country = mdbSelect([["", "Any"], ...countries.map((name) => [name, name])], ui.country, "Born in");
  const decade = mdbSelect([["", "Any"], ...decades.map((value) => [String(value), `${value}s`])], ui.decade, "Birth decade");
  const career = mdbSelect([["", "Everyone"], ["active", `Active (a film since ${currentYear - 5})`], ["historical", "Historical (deceased or no film since " + (currentYear - 5) + ")"]], ui.career, "Career");
  const sort = mdbSelect([["popularity", "Popularity on TMDB"], ["films", "Number of films"], ["name", "Name"], ["born", "Birth date (oldest)"]], ui.sort, "Sort");
  controls.append(mdbField("Search", search), mdbField("Born in", country, countries.length ? "From TMDB birthplaces" : "Not available"), mdbField("Birth decade", decade), mdbField("Career", career), mdbField("Sort by", sort));
  const status = mdbNode("p", "mdb-note");
  status.setAttribute("aria-live", "polite");
  const grid = mdbNode("div", "mdb-people-grid is-directory");
  const more = mdbNode("button", "secondary", "Show more");
  more.type = "button";
  panel.append(controls, status, grid, more);
  if (source === "live") panel.append(mdbNode("p", "mdb-note", "Showing people popular on TMDB right now; the full directory appears after the daily build."));
  else if (generatedAt) panel.append(mdbNode("p", "mdb-note", `Directory built ${mdbDate(generatedAt)} from TMDB: ${kind === "actors" ? "top-billed actors of widely seen films and people popular on TMDB" : "directors of widely seen films"}. Use search for anyone else.`));
  panel.append(mdbAttribution());
  const draw = () => {
    Object.assign(ui, { q: search.value.trim(), country: country.value, decade: decade.value, career: career.value, sort: sort.value });
    const fold = mdbFoldName(ui.q);
    let list = people.filter((person) => (!fold || mdbFoldName(person.n).includes(fold))
      && (!ui.country || person.c === ui.country)
      && (!ui.decade || (person.b && String(Math.floor(Number(person.b.slice(0, 4)) / 10) * 10) === ui.decade))
      && (!ui.career || (ui.career === "active" ? !person.dd && (person.ly || 0) >= currentYear - 5 : person.dd || (person.ly && person.ly < currentYear - 5))));
    const sorters = { popularity: (a, b) => (b.pop || 0) - (a.pop || 0), films: (a, b) => (b.mc || 0) - (a.mc || 0), name: (a, b) => a.n.localeCompare(b.n),
      born: (a, b) => String(a.b || "9999").localeCompare(String(b.b || "9999")) };
    list = list.sort(sorters[ui.sort] || sorters.popularity);
    status.textContent = `${list.length.toLocaleString()} ${list.length === 1 ? "person" : "people"}`;
    grid.replaceChildren(...list.slice(0, ui.limit).map((person) => {
      const sub = [person.mc ? `${person.mc} film${person.mc === 1 ? "" : "s"}` : "", person.fy && person.ly ? `${person.fy}–${person.dd ? person.ly : person.ly >= currentYear - 1 ? "now" : person.ly}` : "",
        (person.k || []).map(([, title]) => title).slice(0, 2).join(", ")].filter(Boolean).join(" · ");
      return mdbPersonCard(person, sub);
    }));
    more.hidden = list.length <= ui.limit;
  };
  let timer = 0;
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { ui.limit = 60; draw(); }, 150); });
  for (const control of [country, decade, career, sort]) control.addEventListener("change", () => { ui.limit = 60; draw(); });
  more.addEventListener("click", () => { ui.limit += 60; draw(); });
  draw();
}

// ---------- about, data sources and connection ----------

function createMoviesAbout() {
  const root = mdbNode("div", "mdb-stack");
  const panel = mdbPanel("About Movies data");
  root.append(panel);
  const status = mdbNode("p", "mdb-banner", "Checking the connection…");
  panel.append(status);
  Promise.all([mdbMode(), mdbConfig(), mdbSnapshot("home").catch(() => null)]).then(([mode, config, home]) => {
    status.textContent = mode === "proxy" ? "Connected to TMDB through this site’s secure proxy."
      : mode === "token" ? "Connected to TMDB with an access token saved in this browser only."
        : home ? `Offline mode: using the daily TMDB snapshot from ${mdbDate(home.generatedAt)}. Movie and person pages, full search and advanced filters need a live connection.`
          : "TMDB isn’t connected yet. Your saved movies, ratings, the release calendar and the Wikidata-based features keep working.";
  });
  panel.append(
    mdbNode("p", "", "Movie, people, image, trailer and rating data comes from The Movie Database (TMDB). Streaming availability comes from JustWatch through TMDB. The release calendar and older saved entries use Wikidata and Wikipedia. Your diary, reviews, ratings and lists are yours, are stored in this browser, and sync to your account when you’re signed in."),
    mdbAttribution({ justWatch: true }),
  );
  const setup = mdbPanel("Connecting TMDB (site owner)");
  setup.append(
    mdbNode("p", "", "No TMDB credential is stored in this site’s code or repository. There are two supported ways to connect:"),
  );
  const steps = mdbNode("ol", "mdb-steps");
  for (const text of [
    "Create a free TMDB account, then request an API key under Settings → API. Copy the “API Read Access Token”.",
    "Daily snapshot (discovery rows, directories, offline search): in GitHub, Settings → Secrets and variables → Actions → New repository secret named TMDB_TOKEN with the token.",
    "Live pages and search: deploy the proxy in supabase/functions/tmdb (supabase secrets set TMDB_TOKEN=…, then supabase functions deploy tmdb --no-verify-jwt) and add a repository variable TMDB_PROXY_URL with the function’s URL.",
  ]) steps.append(mdbNode("li", "", text));
  setup.append(steps);
  root.append(setup);

  const device = mdbPanel("Use your own TMDB token on this device");
  device.append(mdbNode("p", "", "If the proxy isn’t set up, you can paste your own TMDB API Read Access Token here. It stays in this browser’s storage on this device only — it isn’t synced, uploaded, or shared — and it’s sent only to api.themoviedb.org."));
  const form = mdbNode("form", "mdb-actions");
  const input = Object.assign(document.createElement("input"), { type: "password", placeholder: mdbToken() ? "A token is saved" : "Paste your API Read Access Token", autocomplete: "off", maxLength: 600 });
  input.setAttribute("aria-label", "TMDB API Read Access Token");
  const save = mdbNode("button", "", "Save and test");
  save.type = "submit";
  const remove = mdbNode("button", "secondary", "Remove token");
  remove.type = "button";
  remove.hidden = !mdbToken();
  const message = mdbNode("p", "mdb-note");
  message.setAttribute("role", "status");
  form.append(input, save, remove);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!/^[A-Za-z0-9._-]{20,600}$/.test(value)) { message.textContent = "That doesn’t look like a TMDB read access token."; return; }
    message.textContent = "Testing…";
    try {
      const response = await fetch("https://api.themoviedb.org/3/configuration", { headers: { Authorization: `Bearer ${value}`, Accept: "application/json" } });
      if (!response.ok) throw new Error(response.status === 401 ? "TMDB rejected this token." : `TMDB answered ${response.status}.`);
      localStorage.setItem(mdbTokenKey, value);
      mdbCache.clear();
      input.value = "";
      message.textContent = "Saved. Live TMDB data is on for this browser.";
      remove.hidden = false;
    } catch (error) {
      message.textContent = `Not saved: ${error.message}`;
    }
  });
  remove.addEventListener("click", () => {
    try { localStorage.removeItem(mdbTokenKey); } catch { /* ignore */ }
    mdbCache.clear();
    remove.hidden = true;
    message.textContent = "Removed from this browser.";
  });
  device.append(form, message);
  root.append(device);

  const prefs = mdbPanel("Spoilers");
  const [wrap, box] = (() => { const label = mdbNode("label", "mdb-check"); const input2 = Object.assign(document.createElement("input"), { type: "checkbox", checked: mdbSpoilersShown() }); label.append(input2, mdbNode("span", "", "Show reviews marked as spoilers without blurring")); return [label, input2]; })();
  box.addEventListener("change", () => { try { localStorage.setItem(mdbSpoilerKey, box.checked ? "1" : "0"); } catch { /* ignore */ } });
  prefs.append(wrap);
  root.append(prefs);
  return root;
}

// ---------- router ----------

const moviesTabs = [["discover", "Discover"], ["films", "Movies"], ["tv", "TV Shows"], ["people", "People"], ["diary", "Diary"], ["watchlist", "Watchlist"], ["lists", "Lists"], ["stats", "Statistics"]];

function moviesTabFor(route) {
  const part = route.split(/[/?]/)[1] || "discover";
  if (["movie", "search"].includes(part)) return "films";
  if (["show", "tv"].includes(part)) return "tv";
  if (["person", "people"].includes(part)) return "people";
  if (["list", "shared"].includes(part)) return "lists";
  return moviesTabs.some(([key]) => key === part) ? part : part === "about" ? "" : "discover";
}

function createMoviesNav(active) {
  const nav = mdbNode("nav", "le-tabs mdb-nav");
  nav.setAttribute("aria-label", "Movies & TV sections");
  for (const [key, label] of moviesTabs) {
    const link = mdbLink(label, key === "discover" ? "#movies" : key === "people" ? "#movies/people/actors" : `#movies/${key}`);
    if (key === active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  nav.append(mdbLink("About & data", "#movies/about", active === "" ? "is-about" : "is-about"));
  if (active === "") nav.lastChild.setAttribute("aria-current", "page");
  return nav;
}

// Everything under #movies except the Watchlist tab, which stays the original list (rendered by the app).
function createMoviesView(route) {
  const [path, query = ""] = route.split("?");
  const parts = path.split("/");
  const params = new URLSearchParams(query);
  document.title = "Movies & TV · Seven Channels";
  if (parts[1] === "show" && /^\d+$/.test(parts[2] || "")) {
    if (parts[3] === "season" && /^\d+$/.test(parts[4] || "")) return createSeasonPage(parts[2], parts[4]);
    return createShowPage(parts[2]);
  }
  if (parts[1] === "tv") return createTvBrowse(params);
  if (parts[1] === "movie" && /^\d+$/.test(parts[2] || "")) return createMoviePage(parts[2]);
  if (parts[1] === "person" && /^\d+$/.test(parts[2] || "")) return createPersonPage(parts[2]);
  if (parts[1] === "people") return createPeopleDirectory(parts[2] === "directors" ? "directors" : "actors");
  if (parts[1] === "search") return createMovieSearchPage(params.get("q") || "");
  if (parts[1] === "about") return createMoviesAbout();
  if (parts[1] === "films") return createFilmsBrowse();
  if (parts[1] === "diary") return createMovieDiary();
  if (parts[1] === "lists") return createMovieLists();
  if (parts[1] === "list" && parts[2]) return createMovieListPage(parts[2]);
  if (parts[1] === "shared") return createSharedList(params.get("d") || "");
  if (parts[1] === "stats") return createMovieStats();
  return createDiscover(params);
}
