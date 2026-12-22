// Video Games hub (#games…): shell, navigation, UI kit, search and the Overview. Section files (games-db.js,
// games-discover.js, games-library.js, games-tech.js, games-deals.js, games-encyclopedia.js, games-music.js,
// games-guides.js, games-modules.js, games-racing.js, games-media.js) register views on gmViews.
// Data: the IGDB catalog (data/games-catalog), the research layer (data/games-research: Wikidata, PCGamingWiki,
// Steam, CheapShark), the sidebar feeds (data/games-sidebar.json), the Game Informer calendar, your Steam library
// (data/steam.json) and live CheapShark / Speedrun.com. The classic Video Games list (games-hub.js, games-more.js)
// keeps working and lives under My Library → Classic list. Nothing is invented: a panel without data says so.

const gmSections = [
  ["", "Overview"], ["discover", "Discover"], ["database", "Database"], ["library", "My Library"], ["releases", "Releases"], ["guides", "Guides"],
  ["lab", "Performance Lab"], ["deals", "Deals"], ["achievements", "Achievements"], ["music", "Music"], ["stats", "Statistics"], ["news", "News"], ["history", "History"]
];
const gmSubnav = {
  discover: [["", "For you"], ["tonight", "Play tonight"], ["categories", "Categories"], ["compare", "Compare"]],
  database: [["", "Games"], ["companies", "Companies"], ["franchises", "Franchises"], ["engines", "Engines"], ["people", "People"]],
  library: [["", "Library"], ["backlog", "Backlog"], ["playthroughs", "Playthroughs"], ["journal", "Journal"], ["lists", "Lists & tiers"], ["collection", "Collection"],
    ["screenshots", "Screenshots"], ["steam", "Steam"], ["import", "Import & export"], ["settings", "Spoilers & display"], ["classic", "Classic list"]],
  releases: [["", "Calendar"], ["agenda", "Agenda"], ["events", "Showcases & events"], ["informer", "Game Informer list"]],
  guides: [["", "My guides"], ["maps", "Maps & collectibles"], ["mods", "Mods"], ["speedruns", "Speedruns"], ["modules", "Game tools"]],
  lab: [["", "Overview"], ["setup", "My setup"], ["benchmarks", "Benchmarks"], ["accessibility", "Accessibility"], ["racing", "Sim Racing Lab"]],
  deals: [["", "Deals"], ["wishlist", "Wishlist prices"], ["subscriptions", "Subscriptions"], ["free", "Free games"]],
  stats: [["", "My statistics"], ["wrapped", "Wrapped"], ["players", "Player counts"], ["top", "My top 10"]],
  news: [["", "Headlines"], ["patches", "Patch notes"], ["trailers", "Trailers"], ["esports", "Esports"]],
  history: [["", "Timeline"], ["platforms", "Platforms"], ["today", "On This Day"]],
};

(function gmStyles() {
  if (typeof document === "undefined" || document.getElementById("games-css")) return;
  const link = document.createElement("link");
  link.id = "games-css";
  link.rel = "stylesheet";
  link.href = "src/games/games.css";
  document.head.append(link);
})();

const gmViews = {};
let gmCtx = {};

// ---------- UI kit ----------

function gmLink(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  return link;
}

function gmExternal(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function gmButton(text, onClick, className = "gm-button") {
  const button = element("button", className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function gmCard(title, { kicker = "", more = null, moreText = "See all", className = "" } = {}) {
  const section = element("section", `gm-card ${className}`.trim());
  const head = element("div", "gm-card-head");
  const titles = element("div");
  if (kicker) titles.append(element("span", "gm-kicker", kicker));
  if (title) titles.append(element("h3", "gm-card-title", title));
  head.append(titles);
  if (more) head.append(gmLink(more, `${moreText} →`, "gm-more"));
  section.append(head);
  return section;
}

function gmEmpty(text, action = null) {
  const box = element("div", "gm-empty");
  box.append(element("p", "", text));
  if (action) box.append(action);
  return box;
}

function gmNote(text) {
  return element("p", "gm-note", text);
}

function gmSkeleton(height = 160) {
  const box = element("div", "gm-skeleton");
  box.style.height = `${height}px`;
  box.setAttribute("aria-hidden", "true");
  return box;
}

function gmMissing(error) {
  return /data\/games-(catalog|research)\/.+unavailable/.test(String(error?.message || ""));
}

/** Fill a slot inside the box asynchronously (a card keeps its heading). */
function gmAsync(box, load, { height = 160, failText = "This data isn't available right now." } = {}) {
  const slot = element("div", "gm-async");
  slot.append(gmSkeleton(height));
  box.append(slot);
  Promise.resolve().then(load).then((nodes) => {
    slot.replaceChildren(...[].concat(nodes || []).filter(Boolean));
  }).catch((error) => {
    console.warn("Games hub:", error);
    slot.replaceChildren(gmEmpty(gmMissing(error) ? "This part of the games database hasn't been built yet; it's refreshed with each site update." : failText));
  });
  return box;
}

function gmDate(value, options = { year: "numeric", month: "short", day: "numeric" }) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) return new Date(`${text}-01T12:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short" });
  const date = new Date(/T/.test(text) ? text : `${text.slice(0, 10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, options) : text;
}

function gmDaysUntil(day) {
  const target = new Date(`${String(day).slice(0, 10)}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

function gmCountdown(day) {
  const days = gmDaysUntil(day);
  const box = element("span", "gm-countdown", days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 ? `${days} days` : gmDate(day));
  box.title = `${gmDate(day, { dateStyle: "full" })} (the day listed by the source)`;
  return box;
}

function gmMoney(value, currency = "USD") {
  return Number.isFinite(value) ? value.toLocaleString(undefined, { style: "currency", currency }) : "—";
}

function gmHours(hours) {
  if (!Number.isFinite(hours)) return "—";
  return hours < 10 ? `${Math.round(hours * 10) / 10} h` : `${Math.round(hours)} h`;
}

function gmParams(raw) {
  return new URLSearchParams(String(raw || "").split("?")[1] || "");
}

function gmSetParams(base, params) {
  const query = new URLSearchParams([...params].filter(([, v]) => v !== "" && v !== null && v !== undefined)).toString();
  location.hash = `${base}${query ? `?${query}` : ""}`;
}

function gmRefresh() {
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function gmDownload(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function gmChipRow(options, current, onPick, label = "Filter") {
  const row = element("div", "gm-chip-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  for (const [value, text] of options) {
    const chip = gmButton(text, () => onPick(value), "gm-chip");
    chip.setAttribute("aria-pressed", String(value === current));
    row.append(chip);
  }
  return row;
}

function gmSelect(label, options, value, onChange, { any = "Any" } = {}) {
  const wrap = element("label", "gm-filter");
  wrap.append(element("span", "", label));
  const select = element("select", "gm-select");
  for (const [v, t] of [...(any === null ? [] : [["", any]]), ...options]) {
    const option = element("option", "", t);
    option.value = String(v);
    option.selected = String(value ?? "") === String(v);
    select.append(option);
  }
  select.addEventListener("change", () => onChange(select.value));
  wrap.append(select);
  return wrap;
}

function gmInput(label, value, { type = "text", placeholder = "", onChange = null, step = null, min = null } = {}) {
  const wrap = element("label", "gm-filter");
  wrap.append(element("span", "", label));
  const input = element("input", "gm-input");
  input.type = type;
  input.value = value ?? "";
  input.placeholder = placeholder;
  if (step !== null) input.step = step;
  if (min !== null) input.min = min;
  if (onChange) input.addEventListener("change", () => onChange(input.value));
  wrap.append(input);
  wrap.input = input;
  return wrap;
}

function gmStat(value, label, note = "") {
  const box = element("div", "gm-stat");
  box.append(element("b", "", String(value)), element("span", "", label));
  if (note) box.append(element("small", "", note));
  return box;
}

/** Horizontal bars: rows [[label, value, href?]]. */
function gmBars(rows, { format = (v) => String(v), max = null, empty = "No data yet." } = {}) {
  if (!rows.length) return gmEmpty(empty);
  const top = max || Math.max(...rows.map((r) => r[1]), 1);
  const list = element("div", "gm-bars");
  for (const [label, value, href] of rows) {
    const row = element(href ? "a" : "div", "gm-bar");
    if (href) row.href = href;
    const track = element("span", "gm-bar-track");
    const fill = element("span", "gm-bar-fill");
    fill.style.width = `${Math.max(2, (value / top) * 100)}%`;
    track.append(fill);
    row.append(element("span", "gm-bar-label", label), track, element("b", "", format(value)));
    list.append(row);
  }
  return list;
}

/** A small SVG line chart: series [{ label, points: [[x(Date|number), y]], dashed }]. Accessible description given. */
function gmLineChart(series, { height = 180, yFormat = (v) => String(Math.round(v)), describe = "" } = {}) {
  const ns = "http://www.w3.org/2000/svg";
  const pad = { l: 52, r: 12, t: 12, b: 26 };
  const all = series.flatMap((s) => s.points).filter((p) => Number.isFinite(+p[0]) && Number.isFinite(p[1]));
  const wrap = element("figure", "gm-chart");
  if (all.length < 2) { wrap.append(gmEmpty("Not enough data points yet.")); return wrap; }
  const xs = all.map((p) => +p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, Math.min(...ys)), y1 = Math.max(...ys) * 1.08 || 1;
  // Drawn at the card's real width (redrawn when it changes), so text keeps its size instead of being scaled with the chart.
  const draw = (width) => {
    const sx = (x) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (width - pad.l - pad.r);
    const sy = (y) => pad.t + (1 - (y - y0) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", describe || `${series.map((s) => s.label).join(", ")} over time`);
    for (let i = 0; i <= 3; i++) {
      const y = y0 + ((y1 - y0) * i) / 3;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", pad.l); line.setAttribute("x2", width - pad.r); line.setAttribute("y1", sy(y)); line.setAttribute("y2", sy(y));
      line.setAttribute("class", "gm-chart-grid");
      const text = document.createElementNS(ns, "text");
      text.setAttribute("x", pad.l - 6); text.setAttribute("y", sy(y) + 4); text.setAttribute("text-anchor", "end");
      text.textContent = yFormat(y);
      svg.append(line, text);
    }
    const isDate = all[0][0] instanceof Date;
    for (const [x, anchor] of [[x0, "start"], [x1, "end"]]) {
      const text = document.createElementNS(ns, "text");
      text.setAttribute("x", sx(x)); text.setAttribute("y", height - 6); text.setAttribute("text-anchor", anchor);
      text.textContent = isDate ? new Date(x).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }) : String(Math.round(x * 100) / 100);
      svg.append(text);
    }
    series.forEach((s, i) => {
      const pts = s.points.filter((p) => Number.isFinite(+p[0]) && Number.isFinite(p[1]));
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", pts.map((p, j) => `${j ? "L" : "M"}${sx(+p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(""));
      path.setAttribute("class", `gm-chart-line is-${i % 4}${s.dashed ? " is-dashed" : ""}`);
      svg.append(path);
    });
    return svg;
  };
  let drawn = 640;
  let svg = draw(drawn);
  wrap.append(svg);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.round(entry.contentRect.width));
      if (Math.abs(width - drawn) < 8) return;
      drawn = width;
      const next = draw(width);
      svg.replaceWith(next);
      svg = next;
    }).observe(wrap);
  }
  if (series.length > 1) {
    const legend = element("figcaption", "gm-legend");
    series.forEach((s, i) => { const item = element("span", `is-${i % 4}`); item.append(element("i"), s.label); legend.append(item); });
    wrap.append(legend);
  }
  return wrap;
}

function gmRing(fraction, label) {
  const box = element("div", "gm-ring");
  if(fraction>=1){box.classList.add("sc-achieved");box.title="Completed · "+label;}
  box.style.setProperty("--p", String(Math.max(0, Math.min(1, fraction || 0))));
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", `${label}: ${Math.round((fraction || 0) * 100)}%`);
  box.append(element("b", "", `${Math.round((fraction || 0) * 100)}%`), element("small", "", label));
  return box;
}

// ---------- artwork, cards and contextual colour ----------

function gmCover(game, className = "gm-cover") {
  const box = element("span", className);
  box.append(element("span", "gm-cover-fallback", String(game?.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("")));
  const id = game?.cover;
  if (id) {
    const img = document.createElement("img");
    img.src = gdImg(id, className.includes("is-big") || className.includes("is-hero") ? "t_cover_big" : "t_cover_big");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove(), { once: true });
    box.append(img);
  }
  return box;
}

function gmGameHref(game) {
  return `#games/game/${game.id}`;
}

function gmSub(game) {
  return [game.year || String(game.released || "").slice(0, 4), (game.families || []).map((f) => gdFamilyLabels[f] || f).join(" · "), game.type ? gdTypeLabels[game.type] : ""].filter(Boolean).join(" · ");
}

/** A cover card: art, title, year/platforms, your status. */
function gmGameCard(game, { note = "", rank = 0 } = {}) {
  const card = gmLink(gmGameHref(game), "", "gm-poster");
  card.append(gmCover(game));
  if (rank) card.append(element("span", "gm-rank", String(rank)));
  const entry = gdEntry(game.id);
  if (entry) card.append(element("span", `gm-status-dot is-${gdStatusOf(entry)}`, gdStatusLabels[gdStatusOf(entry)]));
  const text = element("span", "gm-poster-text");
  text.append(element("strong", "", game.name), element("small", "", note || gmSub(game)));
  card.append(text);
  return card;
}

function gmShelf(games, options = {}) {
  const row = element("div", "gm-shelf");
  games.forEach((g, i) => row.append(gmGameCard(g, { rank: options.ranked ? i + 1 : 0, note: options.note?.(g) || "" })));
  if (!games.length) return gmEmpty(options.empty || "Nothing here yet.");
  return row;
}

function gmGrid(games, options = {}) {
  const grid = element("div", "gm-grid");
  games.forEach((g, i) => grid.append(gmGameCard(g, { rank: options.ranked ? i + 1 : 0, note: options.note?.(g) || "" })));
  return grid;
}

// Contextual palette: sample the cover art's average and most saturated colour (falls back to a genre/theme preset).
const gmTintCache = new Map();
function gmArtTint(imageId) {
  if (!imageId) return Promise.resolve(null);
  if (!gmTintCache.has(imageId)) {
    gmTintCache.set(imageId, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 24; canvas.height = 32;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 24, 32);
          const data = ctx.getImageData(0, 0, 24, 32).data;
          let best = null, bestSat = -1, r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < data.length; i += 4) {
            const [R, G, B] = [data[i], data[i + 1], data[i + 2]];
            r += R; g += G; b += B; n += 1;
            const max = Math.max(R, G, B), min = Math.min(R, G, B);
            const sat = max ? (max - min) / max : 0;
            if (sat * (max / 255) > bestSat && max > 60) { bestSat = sat * (max / 255); best = [R, G, B]; }
          }
          resolve({ accent: best ? `rgb(${best.join(",")})` : null, base: `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})` });
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = gdImg(imageId, "t_cover_small");
    }));
  }
  return gmTintCache.get(imageId);
}

/** A style preset from IGDB genres/themes, complementing (not replacing) the site's design. */
function gmStylePreset(detail) {
  const tags = [...(detail?.genres || []), ...(detail?.themes || []), ...(detail?.keywords || [])].map((t) => String(t).toLowerCase());
  if (tags.some((t) => /horror/.test(t))) return "horror";
  if (tags.some((t) => /racing/.test(t))) return "racing";
  if (tags.some((t) => /^sport/.test(t))) return "sports";
  if (tags.some((t) => /cyberpunk|science fiction/.test(t))) return "neon";
  if (tags.some((t) => /fantasy/.test(t))) return "fantasy";
  if (tags.some((t) => /role-playing/.test(t))) return "editorial";
  return "default";
}

function gmApplyTint(node, detail) {
  node.dataset.gmStyle = gmStylePreset(detail);
  gmArtTint(detail?.cover).then((tint) => {
    if (!tint) return;
    if (tint.accent) node.style.setProperty("--gm-tint", tint.accent);
    node.style.setProperty("--gm-base", tint.base);
  });
}

function gmTrailer(id, title) {
  const wrap = element("div", "gm-trailer");
  wrap.style.backgroundImage = `url("https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg")`;
  wrap.append(gmButton("▶ Play", () => {
    const frame = document.createElement("iframe");
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1`;
    frame.title = title;
    frame.allow = "autoplay; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    wrap.replaceChildren(frame);
  }, "gm-trailer-play"));
  return wrap;
}

// ---------- local conveniences ----------

const gmLocalKey = "seven-channels.games-local.v1";
function gmLocal() {
  try { return JSON.parse(localStorage.getItem(gmLocalKey)) || {}; } catch { return {}; }
}
function gmSaveLocal(patch) {
  try { localStorage.setItem(gmLocalKey, JSON.stringify({ ...gmLocal(), ...patch })); } catch { /* optional */ }
}
function gmRemember(ref) {
  if (!ref?.href) return;
  const recent = (gmLocal().recent || []).filter((r) => r.href !== ref.href);
  recent.unshift({ ...ref, at: new Date().toISOString() });
  gmSaveLocal({ recent: recent.slice(0, 24) });
}

function gmFavButton(ref) {
  const button = element("button", "gm-fav", "☆");
  button.type = "button";
  const on = () => gamesLibHas("favorites", ref.key);
  const draw = () => {
    button.textContent = on() ? "★" : "☆";
    button.setAttribute("aria-pressed", String(on()));
    button.setAttribute("aria-label", `${on() ? "Remove from" : "Add to"} favourites: ${ref.title}`);
  };
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (on()) gamesLibRemove("favorites", ref.key);
    else gamesLibPut("favorites", { id: ref.key, kind: ref.kind || "", title: ref.title, href: ref.href || "", image: ref.image || "" });
    button.classList.remove("is-pop");
    void button.offsetWidth;
    button.classList.add("is-pop");
    draw();
  });
  draw();
  return button;
}

// ---------- spoilers ----------

function gmSpoilerSettings(gameId = null) {
  const list = gamesLibGetState().spoilers;
  const global = list.find((s) => s.id === "global") || {};
  const own = gameId ? list.find((s) => s.id === `g:${gameId}`) || {} : {};
  const completed = gameId && ["completed", "hundred"].includes(gdStatusOf(gdEntry(gameId) || {}));
  return { protect: own.protect ?? global.protect ?? true, storyline: own.storyline ?? (completed || global.storyline === true), hiddenAchievements: own.hiddenAchievements ?? global.hiddenAchievements ?? false,
    blurShots: global.blurShots ?? false };
}

/** Text that may spoil: hidden behind a reveal unless allowed for this game. */
function gmSpoilerText(text, gameId, label = "May contain story details") {
  const settings = gmSpoilerSettings(gameId);
  if (!settings.protect || settings.storyline) return element("p", "gm-prose", text);
  return gmButton(`${label} — show`, (event) => event.currentTarget.replaceWith(element("p", "gm-prose", text)), "gm-spoiler is-block");
}

// ---------- search ----------

function gmMatch(query, text) {
  const q = gdFold(query), t = gdFold(text);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(` ${q}`)) return 60;
  if (q.split(" ").every((w) => t.includes(w))) return 40;
  return 0;
}

/** Search games (names; alternative names when the detail is loaded), companies, franchises, engines and people. */
async function gmSearch(query, { types = null, limit = 30 } = {}) {
  const want = (t) => !types || types.includes(t);
  const out = [];
  const index = await gdIndex();
  if (want("game")) {
    const facets = await gdFacets().catch(() => null);
    for (const g of index.games) {
      let score = gmMatch(query, g.name), via = "";
      for (const alt of facets?.map.get(g.id)?.alt || []) { const s = gmMatch(query, alt); if (s > score) { score = s; via = alt; } }
      if (score) out.push({ kind: "game", id: g.id, name: g.name, via, score: score + (g.pop ? Math.max(0, 20 - Math.log2(g.pop)) : 0) + (g.type ? -5 : 0), item: g });
    }
  }
  const [companies, franchises, engines, people] = await Promise.all([
    want("company") ? gdCompanies().catch(() => ({})) : {}, want("franchise") ? gdFranchises().catch(() => []) : [],
    want("engine") ? gdEngines().catch(() => ({})) : {}, want("person") ? gdPeople().catch(() => ({})) : {},
  ]);
  for (const [id, c] of Object.entries(companies)) { const s = gmMatch(query, c.name); if (s) out.push({ kind: "company", id, name: c.name, score: s + Math.min(15, ((c.developed || []).length + (c.published || []).length) / 4), item: c }); }
  for (const f of franchises) { const s = gmMatch(query, f.name); if (s) out.push({ kind: "franchise", id: f.id, name: f.name, score: s + Math.min(12, f.games.length / 2), item: f }); }
  for (const [id, e] of Object.entries(engines)) { const s = gmMatch(query, e.name); if (s) out.push({ kind: "engine", id, name: e.name, score: s + Math.min(10, (e.games || []).length / 5), item: e }); }
  for (const [id, p] of Object.entries(people)) { const s = gmMatch(query, p.n); if (s) out.push({ kind: "person", id, name: p.n, score: s + Math.min(10, Object.values(p.roles).flat().length), item: p }); }
  // Collapse duplicates: a franchise and a same-named game both stay; identical (kind, name) pairs are merged.
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score).filter((h) => { const k = `${h.kind}:${gdFold(h.name)}:${h.kind === "game" ? h.id : ""}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

const gmKindLabels = { game: "Games", company: "Companies", franchise: "Franchises", engine: "Engines", person: "People" };
function gmSearchHref(hit) {
  return { game: `#games/game/${hit.id}`, company: `#games/company/${hit.id}`, franchise: `#games/franchise/${hit.id}`, engine: `#games/engine/${hit.id}`, person: `#games/person/${hit.id}` }[hit.kind];
}

function gmSearchBox() {
  const wrap = element("div", "gm-search");
  wrap.setAttribute("role", "search");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Search games, studios, franchises, engines, people (press / )";
  input.setAttribute("aria-label", "Search the games database");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  const filters = element("div", "gm-search-filters");
  let type = "";
  for (const [value, text] of [["", "All"], ["game", "Games"], ["company", "Companies"], ["franchise", "Franchises"], ["engine", "Engines"], ["person", "People"]]) {
    const chip = gmButton(text, () => { type = value; filters.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === chip))); run(); input.focus(); }, "gm-chip");
    chip.setAttribute("aria-pressed", String(value === type));
    chip.addEventListener("mousedown", (e) => e.preventDefault());
    filters.append(chip);
  }
  filters.hidden = true;
  const list = element("ul", "gm-search-results");
  list.id = `gm-search-${Math.random().toString(36).slice(2, 8)}`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  input.setAttribute("aria-controls", list.id);
  let active = -1, token = 0, hrefs = [];
  const close = () => { list.hidden = true; filters.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const go = (href, label) => {
    gmSaveLocal({ searches: [label, ...(gmLocal().searches || []).filter((s) => s !== label)].slice(0, 8) });
    close(); input.value = ""; location.hash = href;
  };
  const showRecent = () => {
    const recent = gmLocal().searches || [];
    if (!recent.length) return close();
    list.replaceChildren(element("li", "gm-search-group", "Recent searches"));
    hrefs = [];
    recent.forEach((text) => {
      const li = element("li", "gm-search-item", text);
      li.setAttribute("role", "option");
      li.addEventListener("mousedown", (e) => { e.preventDefault(); input.value = text; run(); });
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const run = async () => {
    const query = input.value.trim();
    if (query.length < 2) return showRecent();
    const my = ++token;
    let hits;
    try { hits = await gmSearch(query, { types: type ? [type] : null, limit: 24 }); } catch (error) {
      list.replaceChildren(element("li", "gm-search-group", gmMissing(error) ? "The games database isn't available here yet." : "Search isn't available right now."));
      list.hidden = false;
      return;
    }
    if (my !== token) return;
    list.replaceChildren();
    filters.hidden = false;
    hrefs = [];
    if (!hits.length) list.append(element("li", "gm-search-group", `No matches for “${query}”`));
    let last = "";
    for (const hit of hits) {
      if (hit.kind !== last) { list.append(element("li", "gm-search-group", gmKindLabels[hit.kind])); last = hit.kind; }
      const li = element("li", "gm-search-item");
      li.id = `${list.id}-${hrefs.length}`;
      li.setAttribute("role", "option");
      const thumb = hit.kind === "game" ? gmCover(hit.item, "gm-search-cover") : element("span", "gm-search-cover is-icon", { company: "🏢", franchise: "🗂", engine: "⚙", person: "👤" }[hit.kind]);
      const text = element("span", "gm-search-text");
      const sub = hit.kind === "game" ? gmSub(hit.item) : hit.kind === "company" ? `${(hit.item.developed || []).length} developed · ${(hit.item.published || []).length} published`
        : hit.kind === "franchise" ? `${hit.item.games.length} games` : hit.kind === "engine" ? `${(hit.item.games || []).length} games` : Object.keys(hit.item.roles).join(", ");
      text.append(element("strong", "", hit.name), element("small", "", [hit.via ? `also “${hit.via}”` : "", sub].filter(Boolean).join(" · ")));
      li.append(thumb, text);
      const href = gmSearchHref(hit);
      li.addEventListener("mousedown", (e) => { e.preventDefault(); go(href, hit.name); });
      hrefs.push([href, hit.name]);
      list.append(li);
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 160); });
  input.addEventListener("focus", () => { if (!input.value) showRecent(); });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", (event) => {
    const options = [...list.querySelectorAll(".gm-search-item")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options.forEach((o, i) => o.classList.toggle("is-active", i === active));
      if (options[active].id) input.setAttribute("aria-activedescendant", options[active].id);
      options[active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      const pick = hrefs[active >= 0 ? active : 0];
      if (!pick) return;
      event.preventDefault();
      go(pick[0], pick[1]);
    } else if (event.key === "Escape") close();
  });
  wrap.append(input, filters, list);
  return wrap;
}

if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable) return;
    const input = document.querySelector(".gm-hub .gm-search input");
    if (!input) return;
    event.preventDefault();
    event.stopPropagation();
    input.focus();
  }, true);
}

// ---------- shell ----------

function gmRoute(raw) {
  const path = String(raw || "").split("?")[0].replace(/^\/+|\/+$/g, "");
  const parts = path.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  const legacy = { top: ["stats", "top"], esports: ["news", "esports"] };
  if (legacy[parts[0]]) return { section: legacy[parts[0]][0], sub: legacy[parts[0]][1], nav: legacy[parts[0]][0], parts, raw };
  if (parts[0] === "releases" && !parts[1] && /^#games\/releases$/.test(location.hash)) return { section: "releases", sub: "", nav: "releases", parts, raw };
  const detail = { game: "database", company: "database", franchise: "database", engine: "database", person: "database", racing: "lab" };
  if (detail[parts[0]]) return { section: parts[0], id: parts[1] || "", tab: parts[2] || "", nav: detail[parts[0]], parts, raw };
  return { section: parts[0] || "", sub: parts[1] || "", rest: parts.slice(2), nav: parts[0] || "", parts, raw };
}

function createGamesPlatform(raw, ctx = {}) {
  gmCtx = ctx;
  const route = gmRoute(raw);
  const compact = gmLocal().compactNav;
  const hub = element("div", `gm-hub${compact ? " is-compact" : ""}`);
  const top = element("div", "gm-top");
  const brand = gmLink("#games", "", "gm-brand");
  brand.append(element("span", "gm-brand-mark", "▶"), element("span", "gm-brand-text", "GAMES"), element("small", "", "IGDB · Steam · PCGamingWiki"));
  const tools = element("div", "gm-top-tools");
  tools.append(gmLink("#games/library", "My Library", "gm-top-link"), gmButton(compact ? "Full nav" : "Compact", () => { gmSaveLocal({ compactNav: !compact }); gmRefresh(); }, "gm-top-link is-button"));
  top.append(brand, gmSearchBox(), tools);
  const nav = element("nav", "gm-nav");
  nav.setAttribute("aria-label", "Video Games sections");
  for (const [key, label] of gmSections) {
    const link = gmLink(key ? `#games/${key}` : "#games", label, "gm-nav-link");
    if ((route.nav || "") === key) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  hub.append(top, nav);
  const subs = gmSubnav[route.nav];
  if (subs && !route.id) {
    const sub = element("nav", "gm-subnav");
    sub.setAttribute("aria-label", "Section pages");
    for (const [key, label] of subs) {
      const link = gmLink(`#games/${route.nav}${key ? `/${key}` : ""}`, label, "gm-subnav-link");
      if ((route.sub || "") === key) link.setAttribute("aria-current", "page");
      sub.append(link);
    }
    hub.append(sub);
  }
  // Breadcrumbs on entity pages; recently viewed and favourites as quick links.
  if (route.id) {
    const crumbs = element("nav", "gm-crumbs");
    crumbs.setAttribute("aria-label", "Breadcrumb");
    const sectionLabel = Object.fromEntries(gmSections)[route.nav] || "Games";
    crumbs.append(gmLink("#games", "Games"), " / ", gmLink(`#games/${route.nav}`, sectionLabel), " / ", element("span", "", { game: "Game", company: "Company", franchise: "Franchise", engine: "Engine", person: "Person", racing: "Sim Racing Lab" }[route.section] || ""));
    hub.append(crumbs);
  }
  const body = element("div", "gm-body");
  const view = gmViews[route.section] || gmViews[""];
  try {
    body.append(view(route, ctx));
  } catch (error) {
    console.error(error);
    body.append(gmEmpty("This page couldn't be shown."));
  }
  hub.append(body);
  return hub;
}

// ---------- overview ----------

const gmOverviewBlocks = [["continue", "Continue playing"], ["trending", "Trending"], ["releases", "Releases"], ["recs", "Recommended"], ["wishlist", "Wishlist prices"], ["backlog", "Backlog picks"],
  ["news", "News"], ["patches", "Patch notes"], ["spotlight", "Developer spotlight"], ["soundtrack", "Soundtrack spotlight"], ["gems", "Hidden gems"], ["recent", "Recently viewed"],
  ["stats", "Your numbers"], ["today", "On this day"], ["achievements", "Recent achievements"]];

function gmLayout() {
  const saved = gamesLibGetState().layout.find((l) => l.id === "overview");
  const order = (saved?.order || []).filter((k) => gmOverviewBlocks.some(([b]) => b === k));
  const hidden = new Set(saved?.hidden || []);
  return { order: [...order, ...gmOverviewBlocks.map(([k]) => k).filter((k) => !order.includes(k))], hidden };
}

function gmWeek() {
  return Math.floor((Date.now() - Date.UTC(2020, 0, 6)) / (7 * 86400000));
}

gmViews[""] = function overview(route, ctx) {
  const page = element("div", "gm-overview");
  const hero = element("div", "gm-hero-slot");
  const bento = element("div", "gm-bento");
  page.append(hero, bento);
  Promise.all([gdIndex(), gdPopularity().catch(() => ({})), gdSidebar().catch(() => ({}))]).then(async ([index, popularity, sidebar]) => {
    const byPop = (list) => list.map((id) => index.byId.get(id)).filter(Boolean);
    const playing = byPop((popularity.playing || []).map(([id]) => id)).filter((g) => !g.type);
    const visits = byPop((popularity.visits || []).map(([id]) => id)).filter((g) => !g.type);
    const anticipated = byPop((popularity.mostWishlistedUpcoming || []).map(([id]) => id));
    const featured = playing[0] || visits[0] || index.games.find((g) => g.pop === 1);
    if (featured) hero.append(await gmHero(featured, playing[0] ? "Most played right now (IGDB)" : "Trending on IGDB"));
    const { order, hidden } = gmLayout();
    const blocks = {
      continue: () => {
        const card = gmCard("Continue playing", { kicker: "Your library", more: "#games/library?status=playing", className: "is-wide" });
        const list = gdEntries().filter((e) => ["playing", "replaying"].includes(gdStatusOf(e)));
        if (!list.length) card.append(gmEmpty("Games you're playing show here with your progress and a quick session log.", gmLink("#games/discover/tonight", "What should I play tonight?", "gm-button is-primary")));
        else card.append(gmContinue(list.slice(0, 6)));
        return card;
      },
      trending: () => { const c = gmCard("Trending", { kicker: "IGDB visits", more: "#games/database?sort=popular" }); c.append(gmShelf(visits.slice(0, 16), { ranked: true })); return c; },
      releases: () => {
        const c = gmCard("Coming soon", { kicker: "Most wishlisted upcoming (Steam via IGDB)", more: "#games/releases" });
        c.append(gmShelf(anticipated.slice(0, 16), { note: (g) => [g.year || "TBA", (g.families || []).map((f) => gdFamilyLabels[f]).join(" · ")].join(" · ") }));
        return c;
      },
      recs: () => { const c = gmCard("Recommended for you", { kicker: "Discovery", more: "#games/discover" }); gmAsync(c, () => gmRecommendShelf(index, 12), { height: 220 }); return c; },
      wishlist: () => { const c = gmCard("Wishlist prices", { kicker: "CheapShark", more: "#games/deals/wishlist" }); gmAsync(c, () => gmWishlistPrices(6), { height: 140 }); return c; },
      backlog: () => {
        const c = gmCard("Backlog picks", { kicker: "Shortest to finish", more: "#games/library/backlog" });
        const b = gdBacklog(entries);
        if (!b.shortest.length) c.append(gmEmpty("Add games with a time to beat to your backlog to see quick wins."));
        else { const l = element("ul", "gm-mini-list"); for (const r of b.shortest.slice(0, 5)) { const li = element("li"); li.append(gmLink(r.entry.game?.id ? `#games/game/${r.entry.game.id}` : "#games/library", r.entry.title), element("small", "", `${gmHours(r.left)} left (IGDB estimate − your time)`)); l.append(li); } c.append(l); }
        return c;
      },
      news: () => {
        const c = gmCard("Headlines", { kicker: "Gaming news", more: "#games/news", className: "is-wide" });
        c.append(gmNewsGrid((sidebar.news?.items || []).slice(0, 5), index));
        return c;
      },
      patches: () => { const c = gmCard("Patch notes", { kicker: "For your games (Steam)", more: "#games/news/patches" }); gmAsync(c, () => gmPatchList(5, true), { height: 140 }); return c; },
      spotlight: () => {
        const c = gmCard("", { kicker: "Developer of the week" });
        gmAsync(c, async () => {
          const companies = await gdCompanies();
          const big = Object.entries(companies).filter(([, co]) => (co.developed || []).length >= 8).sort((a, b) => b[1].developed.length - a[1].developed.length).slice(0, 52);
          if (!big.length) return gmEmpty("No company data yet.");
          const [id, co] = big[gmWeek() % big.length];
          const games = co.developed.map((gid) => index.byId.get(gid)).filter(Boolean).slice(-10).reverse();
          return [element("h3", "gm-card-title", co.name), gmNote([co.founded ? `Founded ${gmDate(co.founded)}` : "", `${co.developed.length} games in the catalog`].filter(Boolean).join(" · ")), gmShelf(games), gmLink(`#games/company/${id}`, "Company profile →", "gm-mini-link")];
        });
        return c;
      },
      soundtrack: () => {
        const c = gmCard("", { kicker: "Soundtrack spotlight" });
        gmAsync(c, async () => {
          const [cw, people] = await Promise.all([gdCrosswalk(), gdPeople()]);
          const composers = Object.entries(people).filter(([, p]) => (p.roles.composer || []).length >= 4).sort((a, b) => b[1].roles.composer.length - a[1].roles.composer.length).slice(0, 52);
          if (!composers.length) return gmEmpty("No composer credits yet.");
          const [qid, p] = composers[gmWeek() % composers.length];
          const games = p.roles.composer.map((gid) => index.byId.get(gid)).filter(Boolean);
          return [element("h3", "gm-card-title", p.n), gmNote(`Composer on ${games.length} catalog games (Wikidata credits).`), gmShelf(games.slice(0, 10)), gmLink(`#games/person/${qid}`, "Credits →", "gm-mini-link")];
        });
        return c;
      },
      gems: () => {
        const c = gmCard("Hidden gems", { kicker: "Well rated, less visited", more: "#games/discover/categories?c=gems" });
        gmAsync(c, async () => gmShelf(await gmHiddenGems(index, 14)), { height: 220 });
        return c;
      },
      recent: () => {
        const recent = gmLocal().recent || [];
        const c = gmCard("Recently viewed", { kicker: "This device" });
        if (!recent.length) c.append(gmEmpty("Games and studios you open appear here."));
        else { const l = element("ul", "gm-mini-list"); recent.slice(0, 8).forEach((r) => { const li = element("li"); li.append(gmLink(r.href, r.title), element("small", "", r.kind || "")); l.append(li); }); c.append(l); }
        const favs = gamesLibGetState().favorites.slice(-8).reverse();
        if (favs.length) { const f = element("div", "gm-link-list"); favs.forEach((x) => f.append(gmLink(x.href || "#games", `★ ${x.title}`, "gm-link-pill"))); c.append(element("h4", "gm-subhead", "Favourites"), f); }
        return c;
      },
      stats: () => {
        const s = gdStats(entries, gamesLibGetState());
        const c = gmCard("Your numbers", { kicker: "Recorded play", more: "#games/stats" });
        const row = element("div", "gm-stat-row");
        row.append(gmStat(s.total, "games"), gmStat(s.byStatus.completed + s.byStatus.hundred, "completed"), gmStat(`${s.recordedHours} h`, "recorded"), gmStat(s.meanRating ? s.meanRating.toFixed(1) : "—", "avg rating"));
        c.append(row);
        return c;
      },
      today: () => {
        const c = gmCard("On this day", { kicker: gmDate(new Date().toISOString(), { month: "long", day: "numeric" }), more: "#games/history/today" });
        gmAsync(c, async () => gmShelf((await gmOnThisDay(index)).slice(0, 12), { note: (g) => `Released ${String(g.released).slice(0, 4)}`, empty: "No releases with a full date on this day in the loaded shards." }), { height: 200 });
        return c;
      },
      achievements: () => {
        const c = gmCard("Recent achievements", { kicker: "Steam and your own", more: "#games/achievements" });
        gmAsync(c, () => gmRecentAchievements(6), { height: 120 });
        return c;
      },
    };
    for (const key of order) if (!hidden.has(key) && blocks[key]) bento.append(blocks[key]());
    page.append(gmLayoutEditor(), gmSources(index));
  }).catch((error) => {
    console.warn(error);
    page.replaceChildren(gmEmpty(gmMissing(error) ? "The games catalog isn't available here yet. Your list still works:" : "The games catalog couldn't be loaded. Your list still works:"));
    if (ctx.classic) page.append(ctx.classic());
  });
  return page;
};

async function gmHero(game, kicker) {
  const detail = await gdDetail(game.id).catch(() => null) || game;
  const hero = element("section", "gm-hero");
  const art = detail.artworks?.[0] || detail.screenshots?.[0];
  if (art) hero.style.setProperty("--gm-art", `url("${gdImg(art, "t_1080p")}")`);
  gmApplyTint(hero, detail);
  const text = element("div", "gm-hero-text");
  text.append(element("span", "gm-kicker", kicker), element("h2", "gm-hero-title", detail.name));
  text.append(element("p", "gm-hero-meta", [detail.released ? gmDate(detail.released) : game.year, (detail.genres || []).slice(0, 3).join(" · "), Number.isFinite(detail.criticScore) ? `Critics ${detail.criticScore} (IGDB)` : ""].filter(Boolean).join(" · ")));
  if (detail.summary) text.append(element("p", "gm-hero-summary", detail.summary));
  const actions = element("div", "gm-hero-actions");
  actions.append(gmLink(gmGameHref(game), "Open game", "gm-button is-primary"), gmStatusControl(detail));
  text.append(actions);
  hero.append(gmCover(detail, "gm-cover is-hero"), text);
  return hero;
}

/** Status select for a game (writes your channel entry; same entries the classic list uses). */
function gmStatusControl(detail, { onChange = null } = {}) {
  const select = element("select", "gm-select is-status");
  const entry = gdEntry(detail.id);
  select.setAttribute("aria-label", `Status for ${detail.name}`);
  for (const [value, text] of [["", entry ? "Remove…" : "Add to library…"], ...gdStatuses]) {
    const option = element("option", "", text);
    option.value = value;
    option.selected = entry ? gdStatusOf(entry) === value : value === "";
    select.append(option);
  }
  select.addEventListener("change", () => { gdSetStatus(detail, select.value || null); onChange ? onChange() : null; });
  return select;
}

function gmContinue(list) {
  const box = element("div", "gm-continue");
  for (const e of list) {
    const item = element("div", "gm-continue-item");
    const game = { id: e.game?.id, name: e.title, cover: e.game?.cover };
    const link = gmLink(e.game?.id ? gmGameHref(game) : "#games/library/classic", "", "gm-continue-link");
    const recorded = gdRecordedMinutes(e) / 60;
    const ttb = e.game?.timeToBeat?.main;
    link.append(gmCover(game, "gm-cover is-small"), element("strong", "", e.title), element("small", "", [`${gmHours(recorded)} recorded`, ttb ? `~${gmHours(ttb)} main story (IGDB)` : "", e.platform].filter(Boolean).join(" · ")));
    if (ttb) { const bar = element("span", "gm-progress"); bar.style.setProperty("--p", String(Math.min(1, recorded / ttb))); bar.title = "Recorded time against IGDB's main-story estimate"; link.append(bar); }
    const actions = element("div", "gm-continue-actions");
    actions.append(gmQuickSession(e));
    item.append(link, actions);
    box.append(item);
  }
  return box;
}

/** Log a quick session (minutes) on an entry; stored in entry.sessions like the classic list. */
function gmQuickSession(entry) {
  const form = element("form", "gm-quick-session");
  const input = element("input", "gm-input");
  input.type = "number";
  input.min = "1";
  input.max = "1440";
  input.placeholder = "min";
  input.setAttribute("aria-label", `Minutes played on ${entry.title}`);
  const save = element("button", "gm-button", "Log");
  save.type = "submit";
  form.append(input, save);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const minutes = Math.round(Number(input.value));
    if (!(minutes > 0 && minutes <= 1440)) return input.focus();
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    entry.sessions = [...(Array.isArray(entry.sessions) ? entry.sessions : []), { date: day, minutes }];
    saveEntries();
    input.value = "";
    save.textContent = "✓";
    setTimeout(() => { save.textContent = "Log"; }, 1200);
  });
  return form;
}

async function gmRecommendShelf(index, limit = 12) {
  const picks = await gmPersonalRecs(index, limit);
  if (!picks.length) return gmEmpty("Rate a few games 8+ or mark them completed, and picks with reasons appear here.", gmLink("#games/discover/tonight", "Try “Play tonight”", "gm-button"));
  const grid = element("div", "gm-reco-row");
  for (const p of picks) {
    const item = element("div", "gm-reco");
    item.append(gmGameCard(index.byId.get(p.id) || { id: p.id, name: p.detail.name, cover: p.detail.cover }), element("small", "gm-reco-why", p.reasons.join(" · ")));
    grid.append(item);
  }
  return grid;
}

async function gmHiddenGems(index, limit) {
  const pool = index.games.filter((g) => !g.type && g.pop && g.pop > 150).slice(0, 4000);
  const details = await gdDetails(pool.slice(0, 600).map((g) => g.id));
  return [...details.values()].filter((d) => (d.rating || 0) >= 82 && (d.ratingCount || 0) >= 20 && (d.ratingCount || 0) < 400).sort((a, b) => b.rating - a.rating).slice(0, limit)
    .map((d) => index.byId.get(d.id) || d);
}

async function gmOnThisDay(index) {
  const md = new Date().toISOString().slice(5, 10);
  const pool = index.games.filter((g) => !g.type && g.pop).sort((a, b) => a.pop - b.pop).slice(0, 1500);
  const details = await gdDetails(pool.map((g) => g.id));
  return [...details.values()].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.released || "") && d.released.slice(5) === md && d.released.slice(0, 4) < String(new Date().getFullYear()))
    .sort((a, b) => a.released.localeCompare(b.released)).map((d) => ({ ...(index.byId.get(d.id) || {}), ...d }));
}

function gmNewsGrid(items, index) {
  if (!items.length) return gmEmpty("No headlines yet.");
  const grid = element("div", "gm-news-grid");
  items.forEach((item, i) => {
    const card = gmExternal(item.url, "", `gm-news-card${i === 0 ? " is-lead" : ""}`);
    if (item.image) { const img = document.createElement("img"); img.src = item.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; img.addEventListener("error", () => img.remove(), { once: true }); card.append(img); }
    const text = element("span", "gm-news-text");
    text.append(element("small", "gm-news-source", [item.source, gmNewsLabel(item.title), item.published ? gmDate(item.published) : ""].filter(Boolean).join(" · ")), element("strong", "", item.title));
    card.append(text);
    grid.append(card);
  });
  return grid;
}

/** A label from the headline itself: rumour, opinion/review, official announcement or reporting. */
function gmNewsLabel(title) {
  const t = String(title || "");
  if (/\b(rumou?r|leak(ed|s)?|reportedly|insider)\b/i.test(t)) return "Rumour";
  if (/\breview\b|\bopinion\b|\bi (think|played)\b|\bwhy .+ (is|was)\b/i.test(t)) return "Review / opinion";
  if (/\b(announced|announces|officially|confirmed|revealed|launch(es)? today|out now)\b/i.test(t)) return "Announcement";
  return "Reporting";
}

function gmLayoutEditor() {
  const box = element("details", "gm-layout-editor");
  box.append(element("summary", "", "Customise this page"));
  const { order, hidden } = gmLayout();
  const list = element("ol", "gm-layout-list");
  const save = (newOrder, newHidden) => { gamesLibPut("layout", { id: "overview", order: newOrder, hidden: [...newHidden] }); gmRefresh(); };
  order.forEach((key, i) => {
    const label = Object.fromEntries(gmOverviewBlocks)[key];
    const li = element("li");
    const toggle = element("label", "gm-check");
    const cb = element("input");
    cb.type = "checkbox";
    cb.checked = !hidden.has(key);
    cb.addEventListener("change", () => { const h = new Set(hidden); cb.checked ? h.delete(key) : h.add(key); save(order, h); });
    toggle.append(cb, ` ${label}`);
    const up = gmButton("↑", () => { const o = [...order]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; save(o, hidden); }, "gm-step-btn");
    up.disabled = i === 0;
    up.setAttribute("aria-label", `Move ${label} up`);
    const down = gmButton("↓", () => { const o = [...order]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; save(o, hidden); }, "gm-step-btn");
    down.disabled = i === order.length - 1;
    down.setAttribute("aria-label", `Move ${label} down`);
    li.append(toggle, up, down);
    list.append(li);
  });
  box.append(list);
  return box;
}

function gmSources(index) {
  const p = element("p", "gm-source-note");
  p.append(`Game data: IGDB (Twitch) · credits, soundtracks and adaptations: Wikidata (CC0) · technical data: PCGamingWiki (CC BY-NC-SA) · player counts: Steam (Steam only) · prices: CheapShark (USD). Catalog ${index.generatedAt ? gmDate(index.generatedAt) : ""}. `,
    gmExternal("https://www.igdb.com/", "IGDB"), " · ", gmExternal("https://www.pcgamingwiki.com/", "PCGamingWiki"), " · ", gmExternal("https://www.cheapshark.com/", "CheapShark"));
  return p;
}

if (typeof module !== "undefined" && module.exports) module.exports = { gmRoute, gmMatch, gmNewsLabel, gmStylePreset };
