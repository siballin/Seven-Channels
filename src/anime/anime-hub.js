// Anime hub (#anime…): shell, navigation, search, shared pieces and the Overview. The other anime-*.js files add the
// sections. Data: the AniList snapshot in data/anime/ (scripts/build_anime.py: catalog, details, people, characters,
// studios, franchises, schedule), AnimeThemes (themes.json, or live), the Wikidata crosswalk (TMDB, IGDB, MusicBrainz
// ids), TMDB through the Movies channel's proxy, and live AniList for anything the snapshot doesn't hold.
// Personal data: your anime entries (channel "anime", as before) plus anime-state.js; anime films with a TMDB id use
// the Movies channel's record; theme songs and composers link to the shared music database (Music Lab, K-pop).
// Nothing is invented: a panel without data says so.

const anSections = [
  ["", "Overview"], ["discover", "Discover"], ["seasonal", "Seasonal"], ["schedule", "Schedule"], ["database", "Database"], ["manga", "Manga"],
  ["people", "Studios & Staff"], ["music", "Music"], ["stats", "Statistics"], ["history", "History"], ["news", "News"], ["library", "My Library"]
];
const anSubnav = {
  discover: [["", "For you"], ["categories", "Categories"], ["quiz", "Mood quiz"], ["roulette", "Roulette"], ["compare", "Compare"]],
  schedule: [["", "Week"], ["day", "Today"], ["agenda", "Agenda"], ["month", "Calendar"]],
  manga: [["", "Database"], ["reading", "Reading tracker"], ["adaptations", "Adaptations"]],
  people: [["", "Studios"], ["staff", "Staff"], ["voices", "Voice actors"], ["characters", "Characters"], ["network", "Creative network"], ["sakuga", "Sakuga lab"]],
  music: [["", "Themes"], ["artists", "Artists"], ["composers", "Composers"], ["mine", "My songs"]],
  stats: [["", "Catalog analytics"], ["franchises", "Franchises"]],
  history: [["", "Timeline"], ["today", "On This Day"]],
  news: [["", "News"], ["trailers", "Trailers"], ["gallery", "Gallery"], ["streaming", "Where to watch"]],
  library: [["", "Dashboard"], ["tracker", "Tracker"], ["journal", "Journal"], ["lists", "Lists & tiers"], ["stats", "My stats"], ["challenges", "Challenges"],
    ["wrapped", "Wrapped"], ["collection", "Collection"], ["import", "Import & export"], ["settings", "Spoilers & display"], ["classic", "Classic list"]]
};

(function anStyles() {
  if (typeof document === "undefined" || document.getElementById("anime-css")) return;
  const link = document.createElement("link");
  link.id = "anime-css";
  link.rel = "stylesheet";
  link.href = "src/anime/anime.css";
  document.head.append(link);
})();

// Views registered by the section files: anViews[name](route, ctx) -> Node.
const anViews = {};
let anCtx = {};

// ---------- small pieces ----------

function anLink(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  return link;
}

function anExternal(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function anButton(text, onClick, className = "an-button") {
  const button = element("button", className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function anCard(title, { kicker = "", more = null, moreText = "See all", className = "" } = {}) {
  const section = element("section", `an-card ${className}`.trim());
  const head = element("div", "an-card-head");
  const titles = element("div");
  if (kicker) titles.append(element("span", "an-kicker", kicker));
  titles.append(element("h3", "an-card-title", title));
  head.append(titles);
  if (more) head.append(anLink(more, `${moreText} →`, "an-more"));
  section.append(head);
  return section;
}

function anEmpty(text, action = null) {
  const box = element("div", "an-empty");
  box.append(element("p", "", text));
  if (action) box.append(action);
  return box;
}

function anNote(text) {
  return element("p", "an-note", text);
}

function anSkeleton(height = 160) {
  const box = element("div", "an-skeleton");
  box.style.height = `${height}px`;
  box.setAttribute("aria-hidden", "true");
  return box;
}

/** Fill a box asynchronously: a skeleton while loading, a plain message if the data can't be read. */
function anAsync(box, load, { height = 160, failText = "This data isn't available right now." } = {}) {
  // Fill a slot inside the box so a card keeps its heading.
  const slot = element("div", "an-async");
  slot.append(anSkeleton(height));
  box.append(slot);
  Promise.resolve().then(load).then((nodes) => {
    slot.replaceChildren(...[].concat(nodes || []).filter(Boolean));
  }).catch((error) => {
    console.warn("Anime hub:", error);
    slot.replaceChildren(anEmpty(anDataMissing(error) ? "The anime database hasn't been built yet. It's refreshed daily from AniList; live panels still work." : failText));
  });
  return box;
}

function anDataMissing(error) {
  return /data\/anime\/.+unavailable/.test(String(error?.message || ""));
}

function anDate(value, options = { year: "numeric", month: "short", day: "numeric" }) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) return new Date(`${text}-01T12:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short" });
  const date = new Date(/T/.test(text) ? text : `${text.slice(0, 10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, options) : text;
}

function anTime(unixSeconds, options = { weekday: "short", hour: "numeric", minute: "2-digit" }) {
  return new Date(unixSeconds * 1000).toLocaleString(undefined, options);
}

/** A live countdown to an AniList airing time (unix seconds). */
function anCountdown(unixSeconds) {
  const box = element("span", "an-countdown");
  const draw = () => {
    const left = unixSeconds * 1000 - Date.now();
    if (left <= 0) { box.textContent = "Aired"; return false; }
    const d = Math.floor(left / 86400000), h = Math.floor((left % 86400000) / 3600000), m = Math.floor((left % 3600000) / 60000);
    box.textContent = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
    return true;
  };
  if (draw()) {
    const timer = setInterval(() => { if (!box.isConnected || !draw()) clearInterval(timer); }, 30000);
  }
  box.title = `Airs ${anTime(unixSeconds, { dateStyle: "full", timeStyle: "short" })} (your time zone; AniList's schedule)`;
  return box;
}

function anScore(score) {
  return score ? `${score}%` : "—";
}

function anFormat(media) {
  return anFormatLabels[media?.format] || media?.format || "";
}

/** The title in the language you chose (Spoilers & display), falling back through the others. */
function anTitleOf(media) {
  if (!media) return "";
  const pref = anLocal().titleLanguage || "english";
  const order = pref === "romaji" ? ["romaji", "english", "native"] : pref === "native" ? ["native", "romaji", "english"] : ["english", "romaji", "native"];
  for (const key of order) if (media[key]) return media[key];
  return media.title || "";
}

function anSeasonText(media) {
  return [media.season ? anSeasonLabels[media.season] : "", media.year || ""].filter(Boolean).join(" ");
}

function anSub(media) {
  return [anFormat(media), anSeasonText(media) || String(media.start || "").slice(0, 4),
    media.type === "MANGA" ? (media.chapters ? `${media.chapters} ch` : "") : media.episodes ? `${media.episodes} ep` : ""].filter(Boolean).join(" · ");
}

function anHref(media) {
  return `#anime/title/${media.id}`;
}

/** Cover image with a typographic fallback tinted by AniList's cover colour. */
function anCover(media, className = "an-cover") {
  const box = element("span", className);
  if (media?.color) box.style.setProperty("--an-tint", media.color);
  box.append(element("span", "an-cover-fallback", [...String(anTitleOf(media) || "?")].slice(0, 2).join("")));
  if (media?.cover) {
    const image = document.createElement("img");
    image.src = media.cover;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.remove(), { once: true });
    box.append(image);
  }
  return box;
}

function anPortrait(url, name, size = "md") {
  const box = element("span", `an-portrait is-${size}`);
  box.append(element("span", "an-portrait-fallback", String(name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("")));
  if (url) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.remove(), { once: true });
    box.append(image);
  }
  return box;
}

/** A poster card: cover, title, format/season, score, and your status when it's on your list. */
function anPosterCard(media, { note = "", rank = 0 } = {}) {
  const card = anLink(anHref(media), "", "an-poster");
  card.append(anCover(media));
  if (rank) card.append(element("span", "an-rank", String(rank)));
  const entry = media.type === "ANIME" ? anEntry(media.id) : null;
  const reading = media.type === "MANGA" ? anReading(media.id) : null;
  if (entry || reading) card.append(element("span", `an-status-dot is-${entry ? anStatusOf(entry) : reading.status}`, entry ? anStatusLabels[anStatusOf(entry)] : anMangaLabel(reading.status)));
  const text = element("span", "an-poster-text");
  text.append(element("strong", "", anTitleOf(media)), element("small", "", note || anSub(media)));
  if (media.score) text.append(element("small", "an-poster-score", `★ ${media.score}% on AniList`));
  card.append(text);
  return card;
}

function anRow(list, options = {}) {
  const row = element("div", `an-row ${options.className || ""}`.trim());
  list.forEach((media, i) => row.append(anPosterCard(media, { rank: options.ranked ? i + 1 : 0, note: options.note?.(media) || "" })));
  return row;
}

function anGrid(list, options = {}) {
  const grid = element("div", "an-grid");
  list.forEach((media, i) => grid.append(anPosterCard(media, { rank: options.ranked ? i + 1 : 0, note: options.note?.(media) || "" })));
  return grid;
}

/** Text with AniList's spoiler spans hidden behind a reveal button (unless you allow spoilers for this title). */
function anRichText(text, { mediaId = null, className = "an-rich" } = {}) {
  const box = element("div", className);
  const settings = anSpoilerSettings(animeGetState(), mediaId);
  const paragraphs = [];
  let current = element("p");
  for (const segment of anSpoilerSegments(text)) {
    const pieces = segment.text.split(/\n{2,}/);
    pieces.forEach((piece, i) => {
      if (i > 0) { paragraphs.push(current); current = element("p"); }
      if (!segment.spoiler || !settings.protect || settings.showAll) {
        piece.split("\n").forEach((line, j) => { if (j) current.append(document.createElement("br")); current.append(line); });
      } else {
        const spoiler = element("button", "an-spoiler", settings.blur ? piece : "Spoiler — show");
        spoiler.type = "button";
        spoiler.title = "Spoiler — click to show";
        spoiler.setAttribute("aria-label", "Hidden spoiler; activate to show");
        spoiler.addEventListener("click", () => { spoiler.replaceWith(piece); }, { once: true });
        current.append(spoiler);
      }
    });
  }
  paragraphs.push(current);
  box.append(...paragraphs.filter((p) => p.textContent.trim() || p.querySelector("button")));
  return box;
}

/** AniList tags as chips; spoiler tags hidden behind one reveal unless your settings show them. */
function anTagChips(tags, mediaId = null) {
  const wrap = element("div", "an-chips");
  const settings = anSpoilerSettings(animeGetState(), mediaId);
  const hidden = [];
  for (const [name, rank, spoiler] of tags || []) {
    const chip = anLink(`#anime/database?tag=${encodeURIComponent(name)}`, `${name}${rank ? ` ${rank}%` : ""}`, `an-chip${spoiler ? " is-spoiler" : ""}`);
    chip.title = `${rank}% of AniList voters say this tag applies${spoiler ? " (spoiler tag)" : ""}`;
    if (spoiler && settings.hideTags && !settings.showAll) hidden.push(chip);
    else wrap.append(chip);
  }
  if (hidden.length) {
    const reveal = anButton(`Show ${hidden.length} spoiler tag${hidden.length === 1 ? "" : "s"}`, () => reveal.replaceWith(...hidden), "an-chip is-reveal");
    wrap.append(reveal);
  }
  return wrap;
}

/** Simple horizontal bars: rows [[label, value, href?]]. */
function anBars(rows, { format = (v) => String(v), max = null, empty = "No data yet." } = {}) {
  if (!rows.length) return anEmpty(empty);
  const top = max || Math.max(...rows.map((r) => r[1]), 1);
  const list = element("div", "an-bars");
  for (const [label, value, href] of rows) {
    const row = element(href ? "a" : "div", "an-bar");
    if (href) row.href = href;
    const fill = element("span", "an-bar-fill");
    fill.style.width = `${Math.max(2, (value / top) * 100)}%`;
    row.append(element("span", "an-bar-label", label), element("span", "an-bar-track"), element("b", "", format(value)));
    row.querySelector(".an-bar-track").append(fill);
    list.append(row);
  }
  return list;
}

function anStat(value, label, note = "") {
  const box = element("div", "an-stat");
  box.append(element("b", "", String(value)), element("span", "", label));
  if (note) box.append(element("small", "", note));
  return box;
}

function anChipRow(options, current, onPick, label = "Filter") {
  const row = element("div", "an-chip-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  for (const [value, text] of options) {
    const chip = anButton(text, () => onPick(value), "an-chip");
    chip.setAttribute("aria-pressed", String(value === current));
    row.append(chip);
  }
  return row;
}

function anDownload(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Re-render the current anime page (after a change that affects more than one panel). */
function anRefresh() {
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function anParams(raw) {
  return new URLSearchParams(String(raw || "").split("?")[1] || "");
}

function anSetParams(base, params) {
  const query = new URLSearchParams([...params].filter(([, v]) => v !== "" && v !== null && v !== undefined)).toString();
  location.hash = `${base}${query ? `?${query}` : ""}`;
}

// ---------- local conveniences (this device only) ----------

const anLocalKey = "seven-channels.anime-local.v1";
function anLocal() {
  try { return JSON.parse(localStorage.getItem(anLocalKey)) || {}; } catch { return {}; }
}
function anSaveLocal(patch) {
  try { localStorage.setItem(anLocalKey, JSON.stringify({ ...anLocal(), ...patch })); } catch { /* optional */ }
}

function anRemember(ref) {
  if (!ref?.href) return;
  const recent = (anLocal().recent || []).filter((item) => item.href !== ref.href);
  recent.unshift({ ...ref, at: new Date().toISOString() });
  anSaveLocal({ recent: recent.slice(0, 24) });
}

// ---------- personal records ----------

function anExtra(mediaId) {
  return animeGetState().tracker.find((t) => t.id === `a:${mediaId}`) || null;
}

function anPutExtra(mediaId, patch) {
  animePut("tracker", { ...(anExtra(mediaId) || { id: `a:${mediaId}` }), ...patch });
}

function anReading(mangaId) {
  return animeGetState().manga.find((r) => r.id === `m:${mangaId}`) || null;
}

function anMangaLabel(status) {
  return Object.fromEntries(anMangaStatuses)[status] || status;
}

function anIsFavorite(key) {
  return animeHas("favorites", key);
}

/** A favourite toggle for titles, characters, people, studios and songs (kept in your anime library). */
function anFavButton(ref) {
  const button = element("button", "an-fav", "☆");
  button.type = "button";
  const draw = () => {
    const on = anIsFavorite(ref.key);
    button.textContent = on ? "★" : "☆";
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", `${on ? "Remove from" : "Add to"} favourites: ${ref.title}`);
  };
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (anIsFavorite(ref.key)) animeRemove("favorites", ref.key);
    else animePut("favorites", { id: ref.key, kind: ref.kind || "", title: ref.title, subtitle: ref.subtitle || "", image: ref.image || "", href: ref.href || "" });
    draw();
  });
  draw();
  return button;
}

/** The TMDB movie id for an anime film, if Wikidata links one (then the Movies channel's record is used). */
async function anFilmTmdb(media) {
  if (media?.format !== "MOVIE") return null;
  const crosswalk = await anCrosswalk().catch(() => ({}));
  return crosswalk.media?.[String(media.id)]?.tmdbMovie || null;
}

/**
 * Status, progress and rating controls for a title. Anime films linked to TMDB write the Movies channel's record
 * (one record for both channels); everything else writes your anime entry as before.
 */
function anTrackControls(media, { compact = false, onChange = null } = {}) {
  const box = element("div", `an-track${compact ? " is-compact" : ""}`);
  const draw = async () => {
    box.replaceChildren();
    if (media.type === "MANGA") return box.append(anReadingControls(media, () => { draw(); onChange?.(); }));
    const tmdbId = await anFilmTmdb(media);
    if (tmdbId && typeof mdbEntry === "function") {
      const movie = { id: String(tmdbId), title: anTitleOf(media), year: media.year, poster: "" };
      const entry = mdbEntry(tmdbId);
      const select = element("select", "an-select");
      select.setAttribute("aria-label", "Status (shared with Movies)");
      for (const [value, text] of [["", "Add to Movies…"], ["next", "Watchlist"], ["now", "Watching"], ["done", "Watched"]]) {
        const option = element("option", "", text);
        option.value = value;
        option.selected = (entry?.status || "") === value;
        select.append(option);
      }
      select.addEventListener("change", () => { mdbSetStatus(movie, select.value || null); draw(); onChange?.(); });
      box.append(select, anRatingSelect(entry?.rating, (rating) => { mdbSetRating(movie, rating); draw(); onChange?.(); }, "Rating (shared with Movies)"));
      if (!compact) box.append(anLink(`#movies/movie/${tmdbId}`, "Same record in Movies ↗", "an-mini-link"));
      return;
    }
    const entry = anEntry(media.id);
    const select = element("select", "an-select");
    select.setAttribute("aria-label", `Status for ${anTitleOf(media)}`);
    for (const [value, text] of [["", entry ? "Remove…" : "Add to list…"], ...anStatuses]) {
      const option = element("option", "", text);
      option.value = value;
      option.selected = entry ? anStatusOf(entry) === value : value === "";
      select.append(option);
    }
    select.addEventListener("change", () => { anSetStatus(media, select.value || null); draw(); onChange?.(); });
    box.append(select);
    if (entry) {
      const progress = anProgress(entry, media);
      const step = element("div", "an-step");
      step.append(anButton("−", () => { entry.progress = Math.max(0, progress.watched - 1); saveEntries(); draw(); onChange?.(); }, "an-step-btn"),
        element("span", "an-step-value", `${progress.watched}${progress.total ? ` / ${progress.total}` : ""} ep`),
        anButton("+1", () => { anWatchNext(media); draw(); onChange?.(); }, "an-step-btn is-plus"));
      step.querySelector(".an-step-btn").setAttribute("aria-label", "One episode fewer");
      step.querySelector(".is-plus").setAttribute("aria-label", "Mark the next episode watched");
      box.append(step, anRatingSelect(entry.rating, (rating) => { anSetRating(media, rating); draw(); onChange?.(); }));
      if (!compact && progress.minutesLeft) box.append(element("small", "an-muted", `About ${Math.round(progress.minutesLeft / 6) / 10} h left (episodes × AniList's episode length)`));
    }
  };
  draw();
  return box;
}

function anRatingSelect(current, onPick, label = "Your rating") {
  const select = element("select", "an-select is-rating");
  select.setAttribute("aria-label", label);
  for (const value of ["", 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) {
    const option = element("option", "", value ? `${value}/10` : "Rate…");
    option.value = String(value);
    option.selected = Number(current) === Number(value) || (!current && value === "");
    select.append(option);
  }
  select.addEventListener("change", () => onPick(Number(select.value) || null));
  return select;
}

/** Manga reading controls (kept apart from anime progress). */
function anReadingControls(media, onChange) {
  const box = element("div", "an-track");
  const record = anReading(media.id);
  const select = element("select", "an-select");
  select.setAttribute("aria-label", `Reading status for ${anTitleOf(media)}`);
  for (const [value, text] of [["", record ? "Remove…" : "Add to reading…"], ...anMangaStatuses]) {
    const option = element("option", "", text);
    option.value = value;
    option.selected = record ? record.status === value : value === "";
    select.append(option);
  }
  select.addEventListener("change", () => {
    if (!select.value) animeRemove("manga", `m:${media.id}`);
    else animePut("manga", { ...(record || { id: `m:${media.id}`, mid: media.id, chapter: 0, volume: 0, startedAt: new Date().toISOString().slice(0, 10) }), status: select.value, title: anTitleOf(media),
      ...(select.value === "completed" ? { chapter: media.chapters || record?.chapter || 0, volume: media.volumes || record?.volume || 0, completedAt: new Date().toISOString().slice(0, 10) } : {}) });
    onChange();
  });
  box.append(select);
  if (record) {
    for (const [field, label, total] of [["chapter", "ch", media.chapters], ["volume", "vol", media.volumes]]) {
      const step = element("div", "an-step");
      step.append(anButton("−", () => { animePut("manga", { ...record, [field]: Math.max(0, (record[field] || 0) - 1) }); onChange(); }, "an-step-btn"),
        element("span", "an-step-value", `${record[field] || 0}${total ? ` / ${total}` : ""} ${label}`),
        anButton("+1", () => { animePut("manga", { ...record, [field]: (record[field] || 0) + 1, status: record.status === "plan" ? "reading" : record.status }); onChange(); }, "an-step-btn is-plus"));
      box.append(step);
    }
    box.append(anRatingSelect(record.rating, (rating) => { animePut("manga", { ...record, rating }); onChange(); }));
  }
  return box;
}

// ---------- search ----------

function anMatch(query, text) {
  const q = anFold(query), t = anFold(text);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(` ${q}`)) return 60;
  if (t.includes(q)) return 40;
  return 0;
}

/** Search across anime, manga, people, characters and studios in the snapshot; romaji, English, native and synonyms. */
async function anSearch(query, { types = null, limit = 30 } = {}) {
  const want = (t) => !types || types.includes(t);
  const out = [];
  const index = await anIndex();
  if (want("anime") || want("manga")) {
    for (const m of index.media) {
      if (!want(m.type === "ANIME" ? "anime" : "manga")) continue;
      let best = 0, via = "";
      for (const name of [m.english, m.romaji, m.native, ...(m.synonyms || [])]) {
        const score = anMatch(query, name);
        if (score > best) { best = score; via = name; }
      }
      if (best) out.push({ kind: m.type === "ANIME" ? "anime" : "manga", id: m.id, name: anTitleOf(m), via: via !== anTitleOf(m) ? via : "", score: best + Math.min(19, Math.log10((m.popularity || 0) + 1) * 3), item: m });
    }
  }
  if (want("studio")) {
    for (const s of index.studios.values()) {
      const score = anMatch(query, s.name);
      if (score) out.push({ kind: "studio", id: s.id, name: s.name, score: score + Math.min(15, s.count / 10), item: s });
    }
  }
  const [people, characters] = await Promise.all([want("person") ? anPeople().catch(() => null) : null, want("character") ? anCharacters().catch(() => null) : null]);
  for (const p of people?.list || []) {
    let best = 0, via = "";
    for (const name of [p.name, p.native, ...(p.alt || [])]) { const score = anMatch(query, name); if (score > best) { best = score; via = name; } }
    if (best) out.push({ kind: "person", id: p.id, name: p.name, via: via !== p.name ? via : "", score: best + Math.min(15, (p.credits + p.voices) / 4), item: p });
  }
  for (const c of characters?.list || []) {
    let best = 0, via = "";
    for (const name of [c.name, c.native, ...(c.alt || [])]) { const score = anMatch(query, name); if (score > best) { best = score; via = name; } }
    if (best) out.push({ kind: "character", id: c.id, name: c.name, via: via !== c.name ? via : "", score: best + Math.min(12, Math.log10((c.favourites || 0) + 1) * 3), item: c });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

function anSearchHref(hit) {
  return { anime: `#anime/title/${hit.id}`, manga: `#anime/title/${hit.id}`, studio: `#anime/studio/${hit.id}`, person: `#anime/person/${hit.id}`, character: `#anime/character/${hit.id}` }[hit.kind];
}

const anKindLabels = { anime: "Anime", manga: "Manga & novels", studio: "Studios", person: "People", character: "Characters" };

function anSearchBox() {
  const wrap = element("div", "an-search");
  wrap.setAttribute("role", "search");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Search anime, manga, people, characters, studios (press / )";
  input.setAttribute("aria-label", "Search the anime database");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  const list = element("ul", "an-search-results");
  list.id = `an-search-${Math.random().toString(36).slice(2, 8)}`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  input.setAttribute("aria-controls", list.id);
  let active = -1, token = 0, hrefs = [];
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const go = (href) => { close(); input.value = ""; location.hash = href; };
  const run = async () => {
    const query = input.value.trim();
    if (query.length < 2) return close();
    const my = ++token;
    let hits;
    try { hits = await anSearch(query, { limit: 24 }); } catch (error) {
      list.replaceChildren(element("li", "an-search-group", anDataMissing(error) ? "The anime database hasn't been built yet." : "Search isn't available right now."));
      list.hidden = false;
      return;
    }
    if (my !== token) return;
    list.replaceChildren();
    hrefs = [];
    if (!hits.length) list.append(element("li", "an-search-group", `No matches for “${query}”`));
    const groups = new Map();
    for (const hit of hits) { if (!groups.has(hit.kind)) groups.set(hit.kind, []); groups.get(hit.kind).push(hit); }
    for (const [kind, group] of groups) {
      list.append(element("li", "an-search-group", anKindLabels[kind]));
      for (const hit of group) {
        const li = element("li", "an-search-item");
        li.id = `${list.id}-${hrefs.length}`;
        li.setAttribute("role", "option");
        const thumb = kind === "anime" || kind === "manga" ? anCover(hit.item, "an-search-cover") : kind === "studio" ? element("span", "an-search-cover is-studio", "🏢") : anPortrait(hit.item.image, hit.name, "xs");
        const text = element("span", "an-search-text");
        const sub = kind === "anime" || kind === "manga" ? anSub(hit.item) : kind === "studio" ? `${hit.item.count} titles${hit.item.anim ? "" : " · company"}`
          : kind === "person" ? [(hit.item.occupations || []).join(", "), hit.item.native].filter(Boolean).join(" · ") : hit.item.native || "";
        text.append(element("strong", "", hit.name), element("small", "", [hit.via ? `also “${hit.via}”` : "", sub].filter(Boolean).join(" · ")));
        li.append(thumb, text);
        const href = anSearchHref(hit);
        li.addEventListener("mousedown", (event) => { event.preventDefault(); go(href); });
        hrefs.push(href);
        list.append(li);
      }
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 160); });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", (event) => {
    const options = [...list.querySelectorAll(".an-search-item")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options.forEach((option, i) => option.classList.toggle("is-active", i === active));
      input.setAttribute("aria-activedescendant", options[active].id);
      options[active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      const href = hrefs[active >= 0 ? active : 0];
      if (!href) return;
      event.preventDefault();
      go(href);
    } else if (event.key === "Escape") close();
  });
  wrap.append(input, list);
  return wrap;
}

if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable) return;
    const input = document.querySelector(".an-hub .an-search input");
    if (!input) return;
    event.preventDefault();
    event.stopPropagation();
    input.focus();
  }, true);
}

// ---------- shell ----------

function anRoute(raw) {
  const path = String(raw || "").split("?")[0].replace(/^\/+|\/+$/g, "");
  const parts = path.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  const detail = { title: "database", studio: "people", person: "people", character: "people", franchise: "stats" };
  if (detail[parts[0]]) return { section: parts[0], id: parts[1] || "", tab: parts[2] || "", nav: detail[parts[0]], parts, raw };
  return { section: parts[0] || "", sub: parts[1] || "", rest: parts.slice(2), nav: parts[0] || "", parts, raw };
}

function createAnimeHub(raw, ctx = {}) {
  anCtx = ctx;
  const route = anRoute(raw);
  const hub = element("div", "an-hub");
  const top = element("div", "an-top");
  const brand = anLink("#anime", "", "an-brand");
  brand.append(element("span", "an-brand-mark", "ア"), element("span", "an-brand-text", "ANIME"), element("small", "", "AniList data"));
  top.append(brand, anSearchBox(), anLink("#anime/library", "My Library", "an-top-link"));
  const nav = element("nav", "an-nav");
  nav.setAttribute("aria-label", "Anime sections");
  for (const [key, label] of anSections) {
    const link = anLink(key ? `#anime/${key}` : "#anime", label, "an-nav-link");
    if ((route.nav || "") === key) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  hub.append(top, nav);
  const subs = anSubnav[route.nav];
  if (subs && anViews[route.section] && !route.id) {
    const sub = element("nav", "an-subnav");
    sub.setAttribute("aria-label", "Section pages");
    for (const [key, label] of subs) {
      const link = anLink(`#anime/${route.nav}${key ? `/${key}` : ""}`, label, "an-subnav-link");
      if ((route.sub || "") === key) link.setAttribute("aria-current", "page");
      sub.append(link);
    }
    hub.append(sub);
  }
  const body = element("div", "an-body");
  const view = anViews[route.section] || anViews[""];
  try {
    body.append(view(route, ctx));
  } catch (error) {
    console.error(error);
    body.append(anEmpty("This page couldn't be shown."));
  }
  hub.append(body);
  return hub;
}

// ---------- overview ----------

function anWeekNumber(date = new Date()) {
  return Math.floor((date - new Date(2020, 0, 6)) / (7 * 86400000));
}

/** Seeds for recommendations from your highly rated and favourite titles: studios, tags and genres (and people where loaded). */
function anSeeds(index) {
  const seeds = { studios: new Set(), tags: new Set(), genres: new Set(), people: new Set(), titles: [] };
  const favs = new Set(animeGetState().favorites.filter((f) => f.id.startsWith("anime:")).map((f) => Number(f.id.slice(6))));
  const genreCount = new Map();
  for (const entry of anEntries()) {
    const m = index.byId.get(Number(entry.meta?.id));
    if (!m) continue;
    const liked = (entry.rating && entry.rating >= 8) || favs.has(m.id) || (!entry.rating && anStatusOf(entry) === "completed");
    if (!liked) continue;
    seeds.titles.push(m);
    for (const [sid, anim] of m.studios || []) if (anim) seeds.studios.add(sid);
    for (const [name, rank, spoiler] of m.tags || []) if (!spoiler && rank >= 70) seeds.tags.add(name);
    for (const g of m.genres || []) genreCount.set(g, (genreCount.get(g) || 0) + 1);
  }
  [...genreCount].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([g]) => seeds.genres.add(g));
  return seeds;
}

function anRecommendFromIndex(index, seeds, limit = 18) {
  const mine = new Set(anEntries().map((e) => Number(e.meta?.id)));
  const names = new Map([...index.studios.values()].map((s) => [`s${s.id}`, s.name]));
  const candidates = index.anime.filter((m) => !mine.has(m.id) && m.status !== "NOT_YET_RELEASED" && (m.popularity || 0) > 2000)
    .map((m) => ({ ...m, studios: (m.studios || []).map(([id, anim, main]) => [id, "", anim, main]) }));
  return anRecommend(candidates, seeds, { names, limit, exclude: mine });
}

anViews[""] = function overview(route, ctx) {
  const page = element("div", "an-overview");
  const hero = element("div", "an-hero-slot");
  const bento = element("div", "an-bento");
  page.append(hero, bento);
  anIndex().then((index) => {
    const now = anCurrentSeason();
    const airing = index.anime.filter((m) => m.status === "RELEASING");
    const lead = [...airing].sort((a, b) => (b.trending || 0) - (a.trending || 0)).find((m) => m.banner) || airing[0];
    if (lead) hero.append(anHero(lead, "Trending now on AniList"));

    const cont = anCard("Continue watching", { kicker: "Your list", more: "#anime/library/tracker", moreText: "Tracker", className: "is-wide" });
    const watching = anEntries().filter((e) => ["watching", "rewatching"].includes(anStatusOf(e)));
    if (!watching.length) cont.append(anEmpty("Titles you're watching show here with a +1 button.", anLink("#anime/seasonal", "Browse this season", "an-button")));
    else {
      const list = element("div", "an-continue");
      for (const entry of watching.slice(0, 8)) {
        const linked = entry.meta?.source === "anilist";
        const m = index.byId.get(Number(entry.meta?.id)) || { id: Number(entry.meta?.id), type: "ANIME", english: entry.title, cover: entry.meta?.poster, episodes: entry.meta?.episodes };
        const item = element("div", "an-continue-item");
        const link = anLink(linked ? anHref(m) : "#anime/library/classic", "", "an-continue-link");
        const p = anProgress(entry, m);
        link.append(anCover(m, "an-cover is-small"), element("strong", "", anTitleOf(m) || entry.title), element("small", "", `${p.watched}${p.total ? ` / ${p.total}` : ""} episodes${m.next ? ` · ep ${m.next[1]} ${anTime(m.next[0])}` : ""}`));
        const bar = element("span", "an-progress");
        bar.style.setProperty("--p", String(p.percent || 0));
        link.append(bar);
        item.append(link, linked ? anTrackControls(m, { compact: true }) : element("small", "an-muted", "Not linked to AniList — edit it in the classic list"));
        list.append(item);
      }
      cont.append(list);
    }
    bento.append(cont);

    const next = anCard("Airing next", { kicker: "Schedule", more: "#anime/schedule", moreText: "Week view" });
    anAsync(next, async () => {
      const schedule = await anSchedule();
      const soon = (schedule.rows || []).filter(([, at]) => at * 1000 > Date.now()).slice(0, 7);
      if (!soon.length) return anEmpty("No upcoming episodes in the snapshot.");
      const list = element("ul", "an-mini-list");
      for (const [mid, at, ep] of soon) {
        const m = index.byId.get(mid);
        if (!m) continue;
        const li = element("li");
        li.append(anLink(anHref(m), anTitleOf(m)), element("small", "", `Ep ${ep} · ${anTime(at)}`), anCountdown(at));
        list.append(li);
      }
      return list;
    }, { height: 200 });
    bento.append(next);

    const trending = anCard("Trending", { kicker: "AniList trending", more: "#anime/database?sort=trending" });
    trending.append(anRow([...index.anime].sort((a, b) => (b.trending || 0) - (a.trending || 0)).slice(0, 12), { ranked: true }));
    bento.append(trending);

    const season = anCard(`${anSeasonLabels[now.season]} ${now.year}`, { kicker: "This season", more: "#anime/seasonal" });
    season.append(anRow(index.anime.filter((m) => m.season === now.season && m.year === now.year).slice(0, 12)));
    bento.append(season);

    const seeds = anSeeds(index);
    const recs = anCard("Recommended for you", { kicker: "Discovery", more: "#anime/discover" });
    if (!seeds.titles.length) recs.append(anEmpty("Rate a few titles 8+ or mark them completed, and picks with reasons appear here.", anLink("#anime/discover/quiz", "Take the mood quiz", "an-button")));
    else {
      const picks = anRecommendFromIndex(index, seeds, 10);
      const list = element("div", "an-reco-list");
      for (const pick of picks) {
        const item = element("div", "an-reco");
        item.append(anPosterCard(pick.media), element("small", "an-reco-why", pick.reasons.join(" · ")));
        list.append(item);
      }
      recs.append(picks.length ? list : anEmpty("No connected titles found yet."));
    }
    bento.append(recs);

    const upcoming = anCard("Coming soon", { kicker: "Not yet released", more: "#anime/seasonal" });
    upcoming.append(anRow(index.anime.filter((m) => m.status === "NOT_YET_RELEASED").slice(0, 12), { note: (m) => [anFormat(m), anSeasonText(m) || m.start || "TBA"].filter(Boolean).join(" · ") }));
    bento.append(upcoming);

    // Weekly spotlight: one animation studio, rotated by week, among the 40 with the most titles in the snapshot.
    const studios = [...index.studios.values()].filter((s) => s.anim).slice(0, 40);
    if (studios.length) {
      const studio = studios[anWeekNumber() % studios.length];
      const spot = anCard(studio.name, { kicker: "Studio of the week", more: `#anime/studio/${studio.id}`, moreText: "Studio page" });
      const works = index.anime.filter((m) => (m.studios || []).some(([id, anim, main]) => id === studio.id && main)).sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 8);
      spot.append(anNote(`${studio.count} titles in the database${studio.founded ? ` · founded ${String(studio.founded).slice(0, 4)}` : ""}. Rotates weekly.`), anRow(works));
      bento.append(spot);
    }

    const gems = anCard("Hidden gems", { kicker: "High score, low popularity", more: "#anime/discover/categories" });
    gems.append(anRow(anHiddenGems(index).slice(0, 12)), anNote("AniList average 78%+ among the less-watched half of finished titles."));
    bento.append(gems);

    const films = anCard("Films", { kicker: "Top rated", more: "#anime/database?format=MOVIE&sort=score" });
    films.append(anRow(index.anime.filter((m) => m.format === "MOVIE" && m.score).sort((a, b) => b.score - a.score).slice(0, 12)));
    bento.append(films);

    const manga = anCard("Manga picks", { kicker: "Publishing now", more: "#anime/manga" });
    manga.append(anRow(index.manga.filter((m) => m.status === "RELEASING").slice(0, 12)));
    bento.append(manga);

    const today = anCard("On this day", { kicker: anDate(new Date().toISOString(), { month: "long", day: "numeric" }), more: "#anime/history/today" });
    const md = new Date().toISOString().slice(5, 10);
    const born = index.anime.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.start || "") && m.start.slice(5) === md).slice(0, 8);
    today.append(born.length ? anRow(born, { note: (m) => `Premiered ${m.start.slice(0, 4)}` }) : anEmpty("No premieres with a full date on this day."));
    bento.append(today);

    const recent = anLocal().recent || [];
    if (recent.length) {
      const card = anCard("Recently viewed", { kicker: "This device" });
      const list = element("ul", "an-mini-list");
      for (const item of recent.slice(0, 8)) {
        const li = element("li");
        li.append(anLink(item.href, item.title), element("small", "", item.kind || ""));
        list.append(li);
      }
      card.append(list);
      card.classList.add("is-wide");
      bento.append(card);
    }

    const mini = anCard("Your numbers", { kicker: "Statistics", more: "#anime/library/stats" });
    const stats = anStats(entries, animeGetState(), index.byId);
    const row = element("div", "an-stat-row");
    row.append(anStat(stats.total, "on your list"), anStat(stats.byStatus.completed, "completed"), anStat(stats.episodes, "episodes"), anStat(`${stats.estimatedHours} h`, "estimated", "episodes × length"));
    mini.append(row);
    // Your numbers sits just before On this day so the two share a row (design: a single card, then a row beside it).
    bento.insertBefore(mini, today);

    if (ctx.news) {
      const news = anCard("News", { kicker: "Anime News Network and more", more: "#anime/news" });
      news.append(ctx.news());
      bento.append(news);
    }
    page.append(anSourceNote(index));
  }).catch((error) => {
    console.warn(error);
    page.replaceChildren(anEmpty(anDataMissing(error) ? "The anime database hasn't been built yet — it's refreshed daily from AniList. Meanwhile, here's the live schedule and your list."
      : "The anime database couldn't be loaded."));
    if (ctx.mediaHub) page.append(ctx.mediaHub());
    if (ctx.planner) page.append(ctx.planner);
  });
  return page;
};

function anHiddenGems(index) {
  const finished = index.anime.filter((m) => m.status === "FINISHED" && m.score);
  const pops = finished.map((m) => m.popularity || 0).sort((a, b) => a - b);
  const median = pops[Math.floor(pops.length / 2)] || 0;
  return finished.filter((m) => m.score >= 78 && (m.popularity || 0) < median).sort((a, b) => b.score - a.score);
}

function anHero(media, kicker) {
  const hero = element("section", "an-hero");
  if (media.banner) hero.style.setProperty("--an-banner", `url("${media.banner}")`);
  if (media.color) hero.style.setProperty("--an-tint", media.color);
  const text = element("div", "an-hero-text");
  text.append(element("span", "an-kicker", kicker), element("h2", "an-hero-title", anTitleOf(media)));
  if (media.native) text.append(element("p", "an-hero-native", media.native));
  text.append(element("p", "an-hero-meta", [anSub(media), media.score ? `${media.score}% on AniList` : "", media.next ? `Episode ${media.next[1]} ${anTime(media.next[0])}` : ""].filter(Boolean).join(" · ")));
  const actions = element("div", "an-hero-actions");
  actions.append(anLink(anHref(media), "Open", "an-button is-primary"), anTrackControls(media, { compact: true }));
  text.append(actions);
  hero.append(anCover(media, "an-cover is-hero"), text);
  return hero;
}

function anSourceNote(index) {
  const meta = index.meta || {};
  const note = element("p", "an-source-note");
  note.append(`Data: AniList${meta.coverage?.themes ? ", AnimeThemes" : ""}, Wikidata (CC0). Snapshot ${index.generatedAt ? anDate(index.generatedAt) : "date unknown"}; scores are AniList user averages. `,
    anExternal("https://anilist.co/", "AniList"), " · ", anExternal("https://animethemes.moe/", "AnimeThemes"));
  return note;
}

if (typeof module !== "undefined" && module.exports) module.exports = { anRoute, anMatch };
