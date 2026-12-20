// K-pop hub (#kpop…): shell, navigation, search, shared pieces and the Overview. The other kpop-*.js files add the
// sections. Data: the shared music database (music-core.js, data/music/), the idol directory (idols.js, data/idols/),
// Wikipedia records (data/kpop/records.json), YouTube statistics (data/kpop/youtube.json, official channels), the
// KPOP OFFICIAL release calendar and news/videos (data/kpop-sidebar.json). Personal data: kpop-state.js plus Music Lab's
// library for ratings, favorites and credit corrections of songs, releases and people (shared with Music Lab).
// Nothing is invented: a panel without data says so and links to where it would come from.

const kpSections = [
  ["", "Overview"], ["discover", "Discover"], ["artists", "Artists"], ["music", "Music"], ["credits", "Credits"], ["charts", "Charts"],
  ["calendar", "Calendar"], ["history", "History"], ["media", "Media"], ["news", "News"], ["library", "My Library"]
];
const kpSubnav = {
  artists: [["", "Directory"], ["agencies", "Agencies"], ["family", "Family trees"], ["survival", "Survival shows"]],
  music: [["", "Releases"], ["comebacks", "Comeback Center"]],
  credits: [["", "Producer Explorer"], ["network", "Creative network"], ["compare", "Compare"], ["roles", "By role"]],
  charts: [["", "Chart Lab"], ["shows", "Music shows"], ["awards", "Awards"], ["sales", "Album sales"]],
  history: [["", "Timeline"], ["today", "On This Day"]],
  media: [["", "Videos"], ["gallery", "Gallery"], ["concerts", "Concerts & tours"], ["map", "World map"]],
  library: [["", "Dashboard"], ["ratings", "Ratings & reviews"], ["journal", "Journal"], ["lists", "Lists & tiers"], ["collection", "Albums"],
    ["photocards", "Photocards"], ["concerts", "Concerts"], ["wrapped", "Wrapped"], ["trivia", "Trivia"], ["studio", "Reaction queue"]]
};

(function kpStyles() {
  if (typeof document === "undefined" || document.getElementById("kpop-css")) return;
  const link = document.createElement("link");
  link.id = "kpop-css";
  link.rel = "stylesheet";
  link.href = "src/kpop/kpop.css";
  document.head.append(link);
})();

// ---------- data ----------

const kpRecords = () => mcLoad("data/kpop/records.json");
const kpYoutube = () => mcLoad("data/kpop/youtube.json");
const kpSidebar = () => mcLoad("data/kpop-sidebar.json");

/** Idol directory rows with their kind: { groups: Map, people: Map, list }. */
let kpDirectoryPromise = null;
function kpDirectory() {
  kpDirectoryPromise ||= Promise.all([idolsIndex(), idolsGroups()]).then(([index, groups]) => {
    const people = new Map((index.people || []).map((row) => [row.id, { ...row, kind: row.g?.length ? "idol" : "soloist" }]));
    const groupRows = new Map((index.groups || []).map((row) => [row.id, { ...row, kind: "group", record: groups[row.id] || null }]));
    return { people, groups: groupRows, groupRecords: groups, list: [...groupRows.values(), ...people.values()], index };
  });
  kpDirectoryPromise.catch(() => { kpDirectoryPromise = null; });
  return kpDirectoryPromise;
}

/** Upcoming and recent releases from the KPOP OFFICIAL calendar (idols.js), matched to directory artists by name. */
async function kpComebacks() {
  const [calendar, directory] = await Promise.all([idolsCalendar(), kpDirectory()]);
  const byName = new Map();
  for (const row of directory.list) for (const name of [row.n, ...(row.a || [])]) if (name) byName.set(mcFold(name), row);
  const nameOf = new Map(calendar.names.map((item) => [`${item.taxonomy}:${item.id}`, item.name]));
  return calendar.releases.map((release) => {
    const artistNames = release.artists.map((artist) => nameOf.get(`${artist.taxonomy}:${artist.id}`)).filter(Boolean);
    const lead = artistNames[0] || release.title.split(/\s[–-]\s/)[0].replace(/\s(\d+\w* )?(Mini |Full |Single |Digital |Repackage |Special |Debut |Spinoff |Japanese )*(Album|EP|Single).*$/i, "");
    const match = byName.get(mcFold(lead.replace(/\s*\(.*\)$/, ""))) || null;
    const [, title = release.title] = release.title.match(/\s[–-]\s(.+?)(\s\(\d{4}\))?$/) || [];
    const type = (release.title.match(/\s((?:\d+\w*\s)?(?:[\w-]+\s)*?(?:Album|EP|Single|OST))\s[–-]/i) || [])[1] || "";
    return { ...release, artistName: lead, artist: match, releaseTitle: title, type, source: "KPOP OFFICIAL", status: "Listed by KPOP OFFICIAL" };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- small pieces ----------

function kpLink(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  return link;
}

function kpExternal(href, text, className = "") {
  const link = element("a", className, text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function kpSection(title, { kicker = "", more = null, moreText = "See all", className = "" } = {}) {
  const section = element("section", `kp-card ${className}`.trim());
  const head = element("div", "kp-card-head");
  const titles = element("div");
  if (kicker) titles.append(element("span", "kp-kicker", kicker));
  titles.append(element("h3", "kp-card-title", title));
  head.append(titles);
  if (more) head.append(kpLink(more, `${moreText} →`, "kp-more"));
  section.append(head);
  return section;
}

function kpEmpty(text, action = null) {
  const box = element("div", "kp-empty");
  box.append(element("p", "", text));
  if (action) box.append(action);
  return box;
}

function kpNote(text) {
  return element("p", "kp-note", text);
}

function kpSkeleton(height = 160) {
  const box = element("div", "kp-skeleton");
  box.style.height = `${height}px`;
  box.setAttribute("aria-hidden", "true");
  return box;
}

function kpDate(value, options = { year: "numeric", month: "short", day: "numeric" }) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) return new Date(`${text}-01T12:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short" });
  const date = new Date(/T/.test(text) ? text : `${text.slice(0, 10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, options) : text;
}

function kpDaysUntil(date) {
  const target = new Date(`${String(date).slice(0, 10)}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

function kpWhen(date) {
  const days = kpDaysUntil(date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1 && days < 7) return `In ${days} days`;
  if (days < 0 && days > -7) return `${-days} day${days === -1 ? "" : "s"} ago`;
  return kpDate(date);
}

/** A countdown to a date (midnight local when only a day is known, since sources rarely publish a time). */
function kpCountdown(date) {
  const box = element("span", "kp-countdown");
  const target = new Date(/T/.test(date) ? date : `${date}T00:00:00`).getTime();
  const draw = () => {
    const left = target - Date.now();
    if (left <= 0) { box.textContent = "Out now"; return false; }
    const days = Math.floor(left / 86400000);
    const hours = Math.floor((left % 86400000) / 3600000);
    const minutes = Math.floor((left % 3600000) / 60000);
    box.replaceChildren(...[[days, "d"], [hours, "h"], [minutes, "m"]].map(([value, unit]) => {
      const cell = element("span", "kp-count-cell");
      cell.append(element("b", "", String(value).padStart(2, "0")), element("small", "", unit));
      return cell;
    }));
    return true;
  };
  if (draw()) {
    const timer = setInterval(() => { if (!box.isConnected || !draw()) clearInterval(timer); }, 30000);
  }
  box.setAttribute("aria-label", `Releases ${kpDate(date)}`);
  box.title = /T/.test(date) ? "" : "Counts down to midnight your time; the source lists the day, not the hour.";
  return box;
}

/** Cover Art Archive artwork for a release group, with a typographic fallback. */
function kpCover(releaseGroupId, title = "", size = 250, className = "kp-cover") {
  const box = element("span", className);
  box.style.setProperty("--kp-hue", String(mcHue(releaseGroupId || title)));
  box.append(element("span", "kp-cover-fallback", [...String(title || "♪")].slice(0, 2).join("").toUpperCase()));
  if (releaseGroupId) {
    const image = document.createElement("img");
    image.src = mcCoverUrl(releaseGroupId, size);
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("load", () => box.classList.add("has-art"), { once: true });
    image.addEventListener("error", () => image.remove(), { once: true });
    box.append(image);
  }
  return box;
}

function kpPortrait(url, name, size = "md") {
  const box = element("span", `kp-portrait is-${size}`);
  box.append(idolsPhoto(url, name, "kp-portrait-img"));
  return box;
}

function kpTypeLabel(type) {
  return { group: "Group", idol: "Idol", soloist: "Soloist", contributor: "Producer / writer", release: "Release", song: "Song", agency: "Agency" }[type] || type;
}

/** One release card: cover, title, artist and year; opens the release page. */
function kpReleaseCard(release, names = new Map(), { showArtist = true } = {}) {
  const card = kpLink(`#kpop/release/${release.id}`, "", "kp-release-card");
  card.append(kpCover(release.id, release.title, 250));
  const text = element("span", "kp-release-text");
  text.append(element("strong", "", release.title));
  const artist = (release.artists || []).map((id) => names.get(id)).filter(Boolean).join(", ");
  text.append(element("small", "", [showArtist ? artist : "", [release.type, (release.secondary || []).join(" · ")].filter(Boolean).join(" · "), String(release.date || "").slice(0, 4)].filter(Boolean).join(" · ")));
  card.append(text);
  return card;
}

/** Names for ids across the registry (artists, idols, contributors). */
async function kpNames() {
  const index = await mcIndex();
  return new Map(index.list.map((entity) => [entity.id, entity.n]));
}

// ---------- favorites, recent, local conveniences ----------

/**
 * A favorite toggle. Songs, releases and people are kept in Music Lab's library (shared with Music Lab: song:<recording>,
 * album:<release>, person:<id>); artists, idols and everything else in the K-pop library.
 */
function kpFavButton(ref, { label = "Favorite" } = {}) {
  const button = element("button", "kp-fav", "☆");
  button.type = "button";
  const shared = /^(song|album|person):/.test(ref.key);
  const isOn = () => shared ? Boolean(mcLibraryItem(ref.key)?.favorite) : kpopHas("favorites", ref.key);
  const draw = () => {
    const on = isOn();
    button.textContent = on ? "★" : "☆";
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", `${on ? "Remove from" : "Add to"} favorites: ${ref.title}`);
    button.title = shared ? `${label} (shared with Music Lab)` : label;
  };
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const on = isOn();
    if (shared) mcLibraryUpdate({ key: ref.key, title: ref.title, subtitle: ref.subtitle || "", image: ref.image || "", release: ref.release || "" }, { favorite: !on });
    else if (on) kpopRemove("favorites", ref.key);
    else kpopPut("favorites", { id: ref.key, kind: ref.kind || "", title: ref.title, subtitle: ref.subtitle || "", image: ref.image || "" });
    button.classList.remove("is-pop");
    void button.offsetWidth;
    button.classList.add("is-pop");
    draw();
  });
  draw();
  return button;
}

const kpLocalKey = "seven-channels.kpop-local.v1";
function kpLocal() {
  try { return JSON.parse(localStorage.getItem(kpLocalKey)) || {}; } catch { return {}; }
}
function kpSaveLocal(patch) {
  try { localStorage.setItem(kpLocalKey, JSON.stringify({ ...kpLocal(), ...patch })); } catch { /* optional */ }
}

/** Recently viewed entities (this device). */
function kpRemember(ref) {
  if (!ref?.href) return;
  const recent = (kpLocal().recent || []).filter((item) => item.href !== ref.href);
  recent.unshift({ ...ref, at: new Date().toISOString() });
  kpSaveLocal({ recent: recent.slice(0, 24) });
}

// ---------- search ----------

function kpSearchBox() {
  const wrap = element("div", "kp-search");
  wrap.setAttribute("role", "search");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Search artists, idols, producers, albums, songs (press / )";
  input.setAttribute("aria-label", "Search K-pop and Music Lab");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  const list = element("ul", "kp-search-results");
  list.id = `kp-search-${Math.random().toString(36).slice(2, 8)}`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  input.setAttribute("aria-controls", list.id);
  const filters = element("div", "kp-search-filters");
  let type = "";
  for (const [value, text] of [["", "All"], ["group", "Groups"], ["idol", "Idols"], ["soloist", "Soloists"], ["contributor", "Producers"], ["release", "Releases"], ["song", "Songs"]]) {
    const chip = element("button", "kp-chip", text);
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(value === type));
    chip.addEventListener("mousedown", (event) => event.preventDefault());
    chip.addEventListener("click", () => {
      type = value;
      filters.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button === chip)));
      run();
      input.focus();
    });
    filters.append(chip);
  }
  filters.hidden = true;
  let active = -1;
  let token = 0;
  let items = [];
  const close = () => { list.hidden = true; filters.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const go = (href, label) => {
    const searches = [label, ...(kpLocal().searches || []).filter((item) => item !== label)].slice(0, 8);
    kpSaveLocal({ searches });
    close();
    input.value = "";
    location.hash = href;
  };
  const showRecent = () => {
    const recent = kpLocal().searches || [];
    if (!recent.length) return close();
    list.replaceChildren(element("li", "kp-search-group", "Recent searches"));
    items = recent.map((text) => ({ text }));
    recent.forEach((text, i) => {
      const li = element("li", "kp-search-item", text);
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.addEventListener("mousedown", (event) => { event.preventDefault(); input.value = text; run(); });
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const run = async () => {
    const query = input.value.trim();
    if (!query) return showRecent();
    const my = ++token;
    let results;
    try {
      const [found, names] = await Promise.all([mcSearch(query, { types: type ? [type] : null, limit: 24 }), kpNames()]);
      results = found.map(({ record, via }) => ({ record, via, names }));
    } catch {
      list.replaceChildren(element("li", "kp-search-group", "Search data isn't available yet."));
      list.hidden = false;
      return;
    }
    if (my !== token) return;
    list.replaceChildren();
    items = [];
    filters.hidden = false;
    if (!results.length) list.append(element("li", "kp-search-group", `No matches for “${query}”`));
    let lastType = "";
    for (const { record, via, names } of results) {
      if (record.t !== lastType) { list.append(element("li", "kp-search-group", kpTypeLabel(record.t))); lastType = record.t; }
      const href = mcHref(record);
      const li = element("li", "kp-search-item");
      li.id = `${list.id}-${items.length}`;
      li.setAttribute("role", "option");
      const thumb = record.t === "release" ? kpCover(record.id, record.n, 250, "kp-search-cover")
        : record.t === "song" ? kpCover(record.song?.release, record.n, 250, "kp-search-cover") : kpPortrait(record.img, record.n, "xs");
      const text = element("span", "kp-search-text");
      const sub = record.t === "release" ? [(record.release.artists || []).map((id) => names.get(id)).filter(Boolean).join(", "), record.release.type, String(record.release.date || "").slice(0, 4)]
        : record.t === "song" ? [(record.song.artists || []).map((id) => names.get(id)).filter(Boolean).join(", ")]
          : record.t === "contributor" ? [Object.keys(record.roles || {}).slice(0, 3).map((role) => mcRoleLabels[role] || role).join(", "), record.cr ? `${record.cr} K-pop credits` : "Music Lab profile"]
            : [record.ko, (record.ag || []).join(", "), record.d ? `debut ${String(record.d).slice(0, 4)}` : ""];
      text.append(element("strong", "", record.n), element("small", "", [via ? `also “${via}”` : "", ...sub].filter(Boolean).join(" · ")));
      li.append(thumb, text);
      li.addEventListener("mousedown", (event) => { event.preventDefault(); go(href, record.n); });
      items.push({ href, text: record.n });
      list.append(li);
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 140); });
  input.addEventListener("focus", () => { if (!input.value) showRecent(); });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", (event) => {
    const options = [...list.querySelectorAll(".kp-search-item")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options.forEach((option, i) => option.classList.toggle("is-active", i === active));
      input.setAttribute("aria-activedescendant", options[active].id);
      options[active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      const pick = items[active >= 0 ? active : 0];
      if (!pick) return;
      event.preventDefault();
      if (pick.href) go(pick.href, pick.text);
      else { input.value = pick.text; run(); }
    } else if (event.key === "Escape") close();
  });
  wrap.append(input, filters, list);
  return wrap;
}

// "/" focuses the hub search from anywhere on a K-pop page.
if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable) return;
    const input = document.querySelector(".kp-hub .kp-search input");
    if (!input) return;
    event.preventDefault();
    event.stopPropagation();
    input.focus();
  }, true);
}

// ---------- shell ----------

function kpRoute(raw) {
  const route = String(raw || "").replace(/^\/+|\/+$/g, "");
  const parts = route.split("/").filter(Boolean);
  if (parts[0] === "idols") return { section: "artists", sub: "", parts: [] };
  if (parts[0] === "idol" || parts[0] === "group") return { section: "artist", id: parts[1], parts: [] };
  const map = { artist: "artists", release: "music", song: "music", agency: "artists", show: "charts", award: "charts" };
  if (map[parts[0]]) return { section: parts[0], id: decodeURIComponent(parts[1] || ""), tab: parts[2] || "", nav: map[parts[0]], parts };
  if (parts[0] === "credits" && parts[1] === "person") return { section: "person", id: decodeURIComponent(parts[2] || ""), nav: "credits", parts };
  return { section: parts[0] || "", sub: parts[1] || "", rest: parts.slice(2), nav: parts[0] || "", parts };
}

function createKpopHub(raw) {
  const route = kpRoute(raw);
  const hub = element("div", "kp-hub");
  const top = element("div", "kp-top");
  const brand = kpLink("#kpop", "", "kp-brand");
  brand.append(element("span", "kp-brand-mark", "K"), element("span", "kp-brand-text", "K-POP"), element("small", "", "with Music Lab"));
  const musicLab = kpLink("#music", "Music Lab ↗", "kp-top-link");
  musicLab.title = "Deeper cross-genre research on the same database";
  top.append(brand, kpSearchBox(), musicLab);
  const nav = element("nav", "kp-nav");
  nav.setAttribute("aria-label", "K-pop sections");
  const activeNav = route.nav ?? route.section;
  for (const [id, label] of kpSections) {
    const link = kpLink(id ? `#kpop/${id}` : "#kpop", label, id === activeNav ? "is-active" : "");
    if (id === activeNav) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const body = element("div", "kp-body");
  hub.append(top, nav);
  const sub = kpSubnav[route.section];
  if (sub && !route.id) {
    const subnav = element("nav", "kp-subnav");
    subnav.setAttribute("aria-label", `${kpSections.find(([id]) => id === route.section)?.[1] || ""} pages`);
    for (const [id, label] of sub) {
      const link = kpLink(`#kpop/${route.section}${id ? `/${id}` : ""}`, label, id === route.sub ? "is-active" : "");
      if (id === route.sub) link.setAttribute("aria-current", "page");
      subnav.append(link);
    }
    hub.append(subnav);
  }
  hub.append(body);
  const views = {
    "": () => kpOverview(body),
    discover: () => typeof kpDiscoverView === "function" && kpDiscoverView(body, route.sub),
    artists: () => route.sub === "agencies" ? kpAgenciesView(body) : route.sub === "family" ? kpFamilyView(body, route.rest?.[0])
      : route.sub === "survival" ? kpSurvivalView(body, route.rest?.[0]) : kpDirectoryView(body),
    artist: () => kpArtistPage(body, route.id, route.tab),
    agency: () => kpAgencyPage(body, route.id),
    music: () => route.sub === "comebacks" ? kpComebackCenter(body) : kpReleasesView(body),
    release: () => kpReleasePage(body, route.id),
    song: () => kpSongPage(body, route.id),
    credits: () => route.sub === "network" ? kpNetworkView(body, route.rest?.[0]) : route.sub === "compare" ? kpCompareView(body, route.rest?.[0]) : route.sub === "roles" ? kpRolesView(body, route.rest?.[0]) : kpProducerExplorer(body),
    person: () => kpPersonPage(body, route.id),
    charts: () => route.sub === "shows" ? kpShowsView(body, route.rest?.[0]) : route.sub === "awards" ? kpAwardsView(body, route.rest?.[0]) : route.sub === "sales" ? kpSalesView(body) : kpChartLab(body),
    show: () => kpShowsView(body, route.id),
    award: () => kpAwardsView(body, route.id),
    calendar: () => kpCalendarView(body),
    history: () => route.sub === "today" ? kpOnThisDayView(body) : kpHistoryView(body),
    media: () => route.sub === "gallery" ? kpGalleryView(body) : route.sub === "concerts" ? kpConcertsView(body) : route.sub === "map" ? kpWorldMap(body) : kpVideosView(body),
    news: () => kpNewsView(body),
    library: () => kpLibraryView(body, route.sub)
  };
  const view = views[route.section] || views[""];
  try {
    const result = view();
    if (result && typeof result.catch === "function") result.catch((error) => kpFail(body, error));
  } catch (error) {
    kpFail(body, error);
  }
  hub.append(kpSourcesFooter());
  return hub;
}

function kpFail(body, error) {
  console.error(error);
  body.replaceChildren(kpEmpty("This page couldn't load its data right now. Try again in a moment.", kpLink("#kpop", "Back to the K-pop overview", "kp-button")));
}

function kpSourcesFooter() {
  const footer = element("footer", "kp-sources");
  footer.append("Data: ", kpExternal("https://musicbrainz.org/", "MusicBrainz"), " (CC0) · ", kpExternal("https://coverartarchive.org/", "Cover Art Archive"),
    " · ", kpExternal("https://www.wikidata.org/", "Wikidata"), " · ", kpExternal("https://en.wikipedia.org/", "Wikipedia"), " (CC BY-SA) · ",
    kpExternal("https://kpopofficial.com/kpop-comebacks/", "KPOP OFFICIAL"), " · YouTube (official channels) · ", kpLink("#music", "Music Lab"),
    ". Ratings, collections and notes are yours; nothing here is an official chart unless it names one.");
  return footer;
}

/** Page header with breadcrumbs. */
function kpHeader(title, crumbs = [], { kicker = "", sub = "" } = {}) {
  const head = element("header", "kp-page-head");
  if (crumbs.length) {
    const nav = element("nav", "kp-crumbs");
    nav.setAttribute("aria-label", "Breadcrumb");
    crumbs.forEach(([label, href], i) => {
      if (i) nav.append(element("span", "", " / "));
      nav.append(href ? kpLink(href, label) : element("span", "", label));
    });
    head.append(nav);
  }
  if (kicker) head.append(element("span", "kp-kicker", kicker));
  head.append(element("h2", "kp-page-title", title));
  if (sub) head.append(element("p", "kp-page-sub", sub));
  return head;
}

// ---------- overview ----------

function kpWeekSeed() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  return `${now.getFullYear()}-${Math.floor((now - start) / (7 * 86400000))}`;
}

/** A deterministic weekly pick from a list (the same for everyone all week). */
function kpWeeklyPick(list, salt) {
  if (!list.length) return null;
  return list[mcHue(`${kpWeekSeed()}-${salt}`) % list.length];
}

async function kpOverview(body) {
  body.replaceChildren(kpSkeleton(420));
  const [directory, releasesData, names, index] = await Promise.all([kpDirectory(), mcReleases().catch(() => ({ list: [], byArtist: new Map() })), kpNames().catch(() => new Map()), mcIndex().catch(() => null)]);
  const [comebacks, records, sidebar, youtube] = await Promise.all([kpComebacks().catch(() => []), kpRecords().catch(() => null), kpSidebar().catch(() => null), kpYoutube().catch(() => null)]);
  const today = idolsToday();
  const favoriteIds = new Set(kpopGetState().favorites.map((item) => item.id.replace(/^artist:/, "")));
  const upcoming = comebacks.filter((item) => item.date >= today);
  const favUpcoming = upcoming.filter((item) => item.artist && favoriteIds.has(item.artist.id));
  const bento = element("div", "kp-bento");

  // Featured artist: a favorite with a comeback, else the next comeback by a directory artist with a photo.
  const featured = favUpcoming[0] || upcoming.find((item) => item.artist?.p) || upcoming[0];
  const hero = element("section", "kp-hero kp-cell is-hero");
  if (featured) {
    const artist = featured.artist;
    if (artist?.p) {
      const backdrop = element("div", "kp-hero-art");
      backdrop.append(idolsPhoto(artist.p, artist.n, "kp-hero-img"));
      hero.append(backdrop);
    }
    const text = element("div", "kp-hero-text");
    text.append(element("span", "kp-chip is-solid", kpDaysUntil(featured.date) <= 0 ? "Out now" : "Next comeback"), element("p", "kp-hero-kicker", kpWhen(featured.date)));
    text.append(element("h2", "kp-hero-title", artist?.n || featured.artistName), element("p", "kp-hero-sub", [featured.type, featured.releaseTitle].filter(Boolean).join(" · ")));
    text.append(kpCountdown(featured.date));
    const actions = element("div", "kp-hero-actions");
    if (artist) actions.append(kpLink(`#kpop/artist/${artist.id}`, "Artist profile", "kp-button is-primary"));
    actions.append(kpLink("#kpop/music/comebacks", "Comeback Center", "kp-button"));
    if (featured.url) actions.append(kpExternal(featured.url, "Source ↗", "kp-button is-ghost"));
    text.append(actions, kpNote("Release date as listed by KPOP OFFICIAL; dates can change."));
    hero.append(text);
  } else {
    // No listed comeback: feature the newest album or EP by a directory artist instead.
    const recent = releasesData.list.find((release) => ["Album", "EP"].includes(release.type) && !(release.secondary || []).length && release.date && release.date <= today
      && (release.artists || []).some((id) => directory.groups.get(id)?.p || directory.people.get(id)?.p));
    const artist = recent && (recent.artists || []).map((id) => directory.groups.get(id) || directory.people.get(id)).find(Boolean);
    if (recent && artist) {
      const backdrop = element("div", "kp-hero-art");
      backdrop.append(idolsPhoto(artist.p, artist.n, "kp-hero-img"));
      hero.append(backdrop);
      const text = element("div", "kp-hero-text");
      text.append(element("span", "kp-chip is-solid", "Latest release"), element("p", "kp-hero-kicker", kpDate(recent.date, { year: "numeric", month: "long", day: "numeric" })),
        element("h2", "kp-hero-title", artist.n), element("p", "kp-hero-sub", [recent.type, recent.title].join(" · ")));
      const actions = element("div", "kp-hero-actions");
      actions.append(kpLink(`#kpop/release/${recent.id}`, "Tracklist & credits", "kp-button is-primary"), kpLink(`#kpop/artist/${artist.id}`, "Artist profile", "kp-button"), kpLink("#kpop/music/comebacks", "Comeback Center", "kp-button is-ghost"));
      text.append(actions, kpNote("No upcoming releases are listed on the KPOP OFFICIAL calendar right now, so this shows the newest album or EP from MusicBrainz."));
      hero.append(text);
    } else hero.append(kpEmpty("No upcoming releases are listed on the KPOP OFFICIAL calendar right now."));
  }
  bento.append(hero);

  // Upcoming comebacks.
  const comebackCard = kpSection("Upcoming comebacks", { kicker: "Comeback Center", more: "#kpop/music/comebacks", className: "kp-cell is-tall" });
  const list = element("ol", "kp-comeback-list");
  for (const item of upcoming.slice(0, 9)) {
    const li = element("li", favoriteIds.has(item.artist?.id) ? "is-fav" : "");
    li.append(element("time", "kp-comeback-date", kpDate(item.date, { month: "short", day: "numeric" })));
    const text = element("span", "kp-comeback-text");
    text.append(item.artist ? kpLink(`#kpop/artist/${item.artist.id}`, item.artist.n, "kp-strong-link") : element("strong", "", item.artistName),
      element("small", "", [item.type, item.releaseTitle].filter(Boolean).join(" · ")));
    li.append(item.artist ? kpPortrait(item.artist.p, item.artist.n, "xs") : element("span", "kp-portrait is-xs"), text);
    list.append(li);
  }
  comebackCard.append(upcoming.length ? list : kpEmpty("Nothing dated on the calendar yet."));
  bento.append(comebackCard);

  // Latest releases carousel (MusicBrainz).
  const latest = releasesData.list.filter((release) => release.date && release.date <= today && ["Album", "EP", "Single"].includes(release.type)).slice(0, 18);
  const latestCard = kpSection("Latest releases", { kicker: "From MusicBrainz", more: "#kpop/music", className: "kp-cell is-wide" });
  const row = element("div", "kp-carousel");
  for (const release of latest) row.append(kpReleaseCard(release, names));
  latestCard.append(latest.length ? row : kpEmpty("Release data is still being collected from MusicBrainz."));
  bento.append(latestCard);

  // Favorites' updates.
  const favCard = kpSection("Your artists", { kicker: "Following", more: "#kpop/library", className: "kp-cell" });
  const favArtists = [...favoriteIds].map((id) => directory.groups.get(id) || directory.people.get(id)).filter(Boolean);
  if (!favArtists.length) favCard.append(kpEmpty("Star artists on their profiles to see their releases and comebacks here.", kpLink("#kpop/artists", "Browse artists", "kp-button")));
  else {
    const ul = element("ul", "kp-mini-list");
    for (const artist of favArtists.slice(0, 6)) {
      const next = upcoming.find((item) => item.artist?.id === artist.id);
      const last = (releasesData.byArtist.get(artist.id) || []).find((release) => release.date && release.date <= today);
      const li = element("li");
      li.append(kpPortrait(artist.p, artist.n, "sm"));
      const text = element("span");
      text.append(kpLink(`#kpop/artist/${artist.id}`, artist.n, "kp-strong-link"),
        element("small", "", next ? `Comeback ${kpWhen(next.date)}: ${next.releaseTitle}` : last ? `Latest: ${last.title} (${kpDate(last.date)})` : "No release data yet"));
      li.append(text);
      ul.append(li);
    }
    favCard.append(ul);
  }
  bento.append(favCard);

  // Chart and music show highlights (Wikipedia).
  const chartCard = kpSection("Chart & music show highlights", { kicker: "Circle Chart · music shows", more: "#kpop/charts", className: "kp-cell" });
  if (records) {
    const digital = (records.charts?.digital || []).slice(-1)[0];
    const album = (records.charts?.album || []).slice(-1)[0];
    const ul = element("ul", "kp-mini-list is-plain");
    for (const [label, entry] of [["Circle Digital Chart No. 1", digital], ["Circle Album Chart No. 1", album]]) {
      if (!entry) continue;
      const li = element("li");
      li.append(element("span", "kp-mini-label", label));
      const text = element("span");
      text.append(element("strong", "", entry.title), element("small", "", [entry.artistId ? "" : entry.artist, `week of ${kpDate(entry.week)}`].filter(Boolean).join(" · ")));
      if (entry.artistId) text.insertBefore(kpLink(`#kpop/artist/${entry.artistId}`, `${entry.artist} — `, "kp-inline-link"), text.firstChild);
      li.append(text);
      ul.append(li);
    }
    for (const show of records.shows || []) {
      const win = show.wins[show.wins.length - 1];
      if (!win) continue;
      const li = element("li");
      li.append(element("span", "kp-mini-label", show.name));
      const text = element("span");
      text.append(win.artistId ? kpLink(`#kpop/artist/${win.artistId}`, win.artist, "kp-strong-link") : element("strong", "", win.artist),
        element("small", "", `“${win.song}” · ${kpDate(win.date)}${win.tripleCrown ? " · Triple Crown" : ""}`));
      li.append(text);
      ul.append(li);
    }
    chartCard.append(ul.childElementCount ? ul : kpEmpty("No chart records yet."));
  } else chartCard.append(kpEmpty("Chart and music show records are built daily from Wikipedia."));
  bento.append(chartCard);

  // Album of the week, artist of the week, producer spotlight (deterministic weekly picks over real entities).
  const recentAlbums = releasesData.list.filter((release) => ["Album", "EP"].includes(release.type) && release.credited && release.date && kpDaysUntil(release.date) > -120 && release.date <= today);
  const albumPick = kpWeeklyPick(recentAlbums, "album");
  const albumCard = kpSection("Album of the week", { kicker: "Picked weekly from recent releases with credits", className: "kp-cell is-album" });
  if (albumPick) {
    const link = kpLink(`#kpop/release/${albumPick.id}`, "", "kp-feature-album");
    link.append(kpCover(albumPick.id, albumPick.title, 500, "kp-cover is-large"));
    const text = element("span");
    text.append(element("strong", "", albumPick.title), element("small", "", [(albumPick.artists || []).map((id) => names.get(id)).filter(Boolean).join(", "), albumPick.type, kpDate(albumPick.date)].filter(Boolean).join(" · ")));
    link.append(text);
    albumCard.append(link);
  } else albumCard.append(kpEmpty("No recent albums with credits yet."));
  bento.append(albumCard);

  const artistsWithRecent = [...new Set(recentAlbums.flatMap((release) => release.artists || []))].map((id) => directory.groups.get(id) || directory.people.get(id)).filter((row) => row?.p);
  const artistPick = kpWeeklyPick(artistsWithRecent, "artist");
  const artistCard = kpSection("Artist of the week", { kicker: "Picked weekly from artists with a recent album", className: "kp-cell is-artist" });
  if (artistPick) {
    const link = kpLink(`#kpop/artist/${artistPick.id}`, "", "kp-feature-artist");
    link.append(kpPortrait(artistPick.p, artistPick.n, "xl"));
    const text = element("span");
    text.append(element("strong", "", artistPick.n), element("small", "", [artistPick.k, (artistPick.ag || []).join(", "), artistPick.d ? `debut ${String(artistPick.d).slice(0, 4)}` : ""].filter(Boolean).join(" · ")));
    link.append(text);
    artistCard.append(link);
  } else artistCard.append(kpEmpty("Artist picks appear once release data is in."));
  bento.append(artistCard);

  const producers = (index?.list || []).filter((entity) => entity.t === "contributor" && entity.cr >= 6 && entity.y?.[1] >= String(new Date().getFullYear() - 1) && (entity.roles?.production || entity.roles?.composition));
  const producerPick = kpWeeklyPick(producers, "producer");
  const producerCard = kpSection("Producer spotlight", { kicker: "Credited on recent K-pop releases", more: "#kpop/credits", className: "kp-cell" });
  if (producerPick) {
    const roles = Object.entries(producerPick.roles || {}).filter(([role]) => mcCreativeRoles.has(role)).slice(0, 3).map(([role, n]) => `${mcRoleLabels[role]} ${n}`).join(" · ");
    const card = element("div", "kp-spotlight");
    card.append(kpPortrait(producerPick.img, producerPick.n, "lg"));
    const text = element("div");
    text.append(element("strong", "kp-spotlight-name", producerPick.n), element("small", "", roles), element("small", "", `Credited ${producerPick.y?.[0]}–${producerPick.y?.[1]}`));
    const actions = element("div", "kp-actions");
    actions.append(kpLink(mcKpopPersonHref(producerPick), "K-pop credits", "kp-button"), kpLink(mcPersonHref(producerPick), "Explore in Music Lab", "kp-button is-primary"));
    text.append(actions);
    card.append(text);
    producerCard.append(card);
  } else producerCard.append(kpEmpty("Credits are still being collected from MusicBrainz."));
  bento.append(producerCard);

  // Recent music videos (official channels).
  const videoCard = kpSection("New music videos", { kicker: "Official channels", more: "#kpop/media", className: "kp-cell is-wide" });
  const videos = kpVideoList(youtube, sidebar).filter((video) => video.kind === "mv").slice(0, 8);
  if (videos.length) {
    const grid = element("div", "kp-video-row");
    for (const video of videos) grid.append(kpVideoCard(video, names));
    videoCard.append(grid);
  } else videoCard.append(kpEmpty("Music videos appear here once the daily YouTube refresh runs."));
  bento.append(videoCard);

  // Birthdays (next 7 days).
  const birthdayCard = kpSection("Birthdays this week", { kicker: "Idol birthdays", more: "#kpop/calendar", className: "kp-cell" });
  const birthdays = [...directory.people.values()].map((person) => ({ person, days: idolsBirthdayIn(person.b, today) })).filter((item) => item.days !== null && item.days <= 7)
    .sort((a, b) => a.days - b.days).slice(0, 8);
  if (birthdays.length) {
    const ul = element("ul", "kp-mini-list");
    for (const { person, days } of birthdays) {
      const li = element("li", days === 0 ? "is-today" : "");
      li.append(kpPortrait(person.p, person.n, "sm"));
      const text = element("span");
      const groups = (person.g || []).map((id) => directory.groups.get(id)?.n).filter(Boolean);
      text.append(kpLink(`#kpop/artist/${person.id}`, person.n, "kp-strong-link"), element("small", "", [days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`, groups.join(", ")].filter(Boolean).join(" · ")));
      li.append(text);
      ul.append(li);
    }
    birthdayCard.append(ul);
  } else birthdayCard.append(kpEmpty("No birthdays in the directory this week."));
  bento.append(birthdayCard);

  // On this day.
  const todayCard = kpSection("On this day in K-pop", { kicker: kpDate(today, { month: "long", day: "numeric" }), more: "#kpop/history/today", className: "kp-cell" });
  const events = kpOnThisDay(today, directory, releasesData, records).slice(0, 6);
  if (events.length) {
    const ul = element("ul", "kp-mini-list is-plain");
    for (const event of events) {
      const li = element("li");
      li.append(element("span", "kp-mini-label", event.year));
      const text = element("span");
      text.append(event.href ? kpLink(event.href, event.title, "kp-strong-link") : element("strong", "", event.title), element("small", "", event.detail));
      li.append(text);
      ul.append(li);
    }
    todayCard.append(ul);
  } else todayCard.append(kpEmpty("Nothing on record for today's date yet."));
  bento.append(todayCard);

  // Recommendations (documented connections).
  const recCard = kpSection("Recommended for you", { kicker: "Why: shared producers, writers and artists", more: "#kpop/discover", className: "kp-cell is-wide" });
  if (typeof kpRecommendations === "function") {
    recCard.append(kpSkeleton(140));
    kpRecommendations(8).then((recs) => {
      recCard.querySelector(".kp-skeleton")?.remove();
      if (!recs.length) { recCard.append(kpEmpty("Favorite or rate artists, releases and producers to get recommendations with reasons.", kpLink("#kpop/discover", "Open Discover", "kp-button"))); return; }
      const grid = element("div", "kp-rec-row");
      for (const rec of recs) {
        const card = kpReleaseCard(rec.release, names);
        card.append(element("small", "kp-why", rec.reasons[0] || ""));
        grid.append(card);
      }
      recCard.append(grid);
    }).catch(() => recCard.querySelector(".kp-skeleton")?.replaceWith(kpEmpty("Recommendations are unavailable right now.")));
  }
  bento.append(recCard);

  // News.
  const newsCard = kpSection("Industry news", { kicker: "Headlines", more: "#kpop/news", className: "kp-cell is-news" });
  const news = (sidebar?.news?.items || []).slice(0, 5);
  if (news.length) {
    const ul = element("ul", "kp-news-mini");
    for (const item of news) {
      const li = element("li");
      li.append(kpExternal(item.url, item.title, "kp-news-link"), element("small", "", [kpHost(item.url), kpWhen(item.published)].join(" · ")));
      ul.append(li);
    }
    newsCard.append(ul);
  } else newsCard.append(kpEmpty("News is refreshed daily."));
  bento.append(newsCard);

  // Recently viewed and collection.
  const recent = kpLocal().recent || [];
  const recentCard = kpSection("Recently viewed", { className: "kp-cell" });
  if (recent.length) {
    const ul = element("ul", "kp-chip-list");
    for (const item of recent.slice(0, 10)) ul.append(kpLink(item.href, item.title, "kp-chip"));
    recentCard.append(ul);
  } else recentCard.append(kpEmpty("Pages you open show up here (on this device)."));
  bento.append(recentCard);
  const collection = kpopGetState().collection.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6);
  const shelfCard = kpSection("Your collection", { kicker: "Recently added", more: "#kpop/library/collection", className: "kp-cell" });
  if (collection.length) {
    const shelf = element("div", "kp-shelf-mini");
    for (const item of collection) {
      const link = kpLink(item.release ? `#kpop/release/${item.release}` : "#kpop/library/collection", "", "kp-shelf-item");
      link.append(kpCover(item.release, item.title, 250), element("small", "", item.title));
      shelf.append(link);
    }
    shelfCard.append(shelf);
  } else shelfCard.append(kpEmpty("Track albums, versions and photocards in My Library.", kpLink("#kpop/library/collection", "Start a collection", "kp-button")));
  bento.append(shelfCard);

  body.replaceChildren(bento, kpCoverageNote(index));
}

function kpHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** How much of the shared database is filled in (MusicBrainz is fetched gradually). */
function kpCoverageNote(index) {
  const coverage = index?.meta?.coverage;
  if (!coverage) return kpNote("The shared music database is being built; credits appear as they're collected.");
  const note = element("p", "kp-note kp-coverage");
  note.append(`Shared music database: ${coverage.artistsFetched.toLocaleString()} of ${coverage.artists.toLocaleString()} artists, `,
    `${coverage.releaseGroupsWithCredits.toLocaleString()} of ${coverage.releaseGroups.toLocaleString()} releases with credits, ${coverage.contributors.toLocaleString()} contributors. `,
    "It fills in daily from MusicBrainz; anything missing there is missing here too. ", kpLink("#music", "Music Lab"), " uses the same records.");
  return note;
}

/** Events on this month-day: releases (MusicBrainz full dates), debuts (full dates), music show wins, idol birthdays. */
function kpOnThisDay(today, directory, releasesData, records) {
  const md = today.slice(5);
  const year = Number(today.slice(0, 4));
  const out = [];
  for (const release of releasesData?.list || []) {
    if (release.date?.length === 10 && release.date.slice(5) === md && Number(release.date.slice(0, 4)) < year && ["Album", "EP", "Single"].includes(release.type)) {
      out.push({ year: release.date.slice(0, 4), title: release.title, href: `#kpop/release/${release.id}`, detail: `${release.type} released · ${year - Number(release.date.slice(0, 4))} years ago`, kind: "release" });
    }
  }
  for (const group of directory.groups.values()) {
    if (group.d?.length === 10 && group.d.slice(5) === md && Number(group.d.slice(0, 4)) < year) {
      out.push({ year: group.d.slice(0, 4), title: group.n, href: `#kpop/artist/${group.id}`, detail: `Debut · ${year - Number(group.d.slice(0, 4))}th anniversary`, kind: "debut" });
    }
  }
  for (const show of records?.shows || []) {
    for (const win of show.wins) {
      if (win.date.slice(5) === md && Number(win.date.slice(0, 4)) < year) {
        out.push({ year: win.date.slice(0, 4), title: `${win.artist} won ${show.name}`, href: win.artistId ? `#kpop/artist/${win.artistId}` : "", detail: `“${win.song}”`, kind: "win" });
      }
    }
  }
  for (const person of directory.people.values()) {
    if (person.b?.length === 10 && person.b.slice(5) === md) {
      out.push({ year: person.b.slice(0, 4), title: `${person.n} was born`, href: `#kpop/artist/${person.id}`, detail: "Birthday", kind: "birthday" });
    }
  }
  const order = { debut: 0, release: 1, win: 2, birthday: 3 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || a.year.localeCompare(b.year));
}

/** Videos from youtube.json (official channels, daily statistics) or, without it, the news feed's recent MVs. */
function kpVideoList(youtube, sidebar) {
  const list = [];
  for (const [id, video] of Object.entries(youtube?.videos || {})) {
    const points = video.h || [];
    const last = points[points.length - 1];
    const weekAgo = points.find((point) => point[0] >= new Date(Date.now() - 8 * 86400000).toISOString().slice(0, 10));
    list.push({ id, title: video.t, artistId: video.a, published: video.p, kind: video.k, channel: video.ch, views: last?.[1] ?? null, likes: last?.[2] ?? null,
      growth: last && weekAgo && weekAgo !== last ? last[1] - weekAgo[1] : null, history: points, song: video.s || "", source: "youtube" });
  }
  if (!list.length) {
    for (const item of sidebar?.videos?.items || []) {
      const id = (String(item.url).match(/[?&]v=([\w-]{11})/) || [])[1];
      if (id) list.push({ id, title: item.title, published: item.published, kind: /\bm\/?v\b|music video/i.test(item.title) ? "mv" : "other", views: null, source: "feed" });
    }
  }
  return list.sort((a, b) => String(b.published).localeCompare(String(a.published)));
}

function kpVideoCard(video, names = new Map()) {
  const card = kpExternal(`https://www.youtube.com/watch?v=${video.id}`, "", "kp-video-card");
  const thumb = element("span", "kp-video-thumb");
  const image = document.createElement("img");
  image.src = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
  image.alt = "";
  image.loading = "lazy";
  thumb.append(image, element("span", "kp-play", "▶"));
  const text = element("span", "kp-video-text");
  text.append(element("strong", "", video.title));
  text.append(element("small", "", [names.get(video.artistId), video.views != null ? `${kpCompact(video.views)} views` : "", kpWhen(video.published)].filter(Boolean).join(" · ")));
  card.append(thumb, text);
  return card;
}

function kpCompact(value) {
  if (value == null || !Number.isFinite(Number(value))) return "–";
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Number(value));
}

/** Small inline SVG helper shared by the chart views. */
function kpSvg(tag, attrs = {}, text = "") {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
}

/** Line chart for one or more series [{ label, points: [[x(number), y]], className }]. */
function kpLineChart(series, { width = 640, height = 220, xFormat = (x) => String(x), yFormat = kpCompact, label = "Chart" } = {}) {
  const pad = { l: 52, r: 14, t: 12, b: 28 };
  const all = series.flatMap((s) => s.points);
  const svg = kpSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "kp-svg", role: "img", "aria-label": label });
  if (!all.length) return svg;
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(0, ...ys), Math.max(...ys) || 1];
  const sx = (x) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (width - pad.l - pad.r);
  const sy = (y) => height - pad.b - ((y - y0) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
  for (let i = 0; i <= 4; i += 1) {
    const value = y0 + ((y1 - y0) * i) / 4;
    svg.append(kpSvg("line", { x1: pad.l, x2: width - pad.r, y1: sy(value), y2: sy(value), class: "kp-grid" }));
    svg.append(kpSvg("text", { x: pad.l - 6, y: sy(value) + 4, "text-anchor": "end", class: "kp-axis" }, yFormat(value)));
  }
  for (const x of [x0, (x0 + x1) / 2, x1]) svg.append(kpSvg("text", { x: sx(x), y: height - 8, "text-anchor": "middle", class: "kp-axis" }, xFormat(x)));
  series.forEach((s, i) => {
    const points = [...s.points].sort((a, b) => a[0] - b[0]);
    svg.append(kpSvg("polyline", { points: points.map((p) => `${sx(p[0])},${sy(p[1])}`).join(" "), class: `kp-line ${s.className || `is-c${i % 6}`}` }));
    const lastPoint = points[points.length - 1];
    if (lastPoint) {
      const dot = kpSvg("circle", { cx: sx(lastPoint[0]), cy: sy(lastPoint[1]), r: 3.5, class: `kp-dot ${s.className || `is-c${i % 6}`}` });
      dot.append(kpSvg("title", {}, `${s.label}: ${yFormat(lastPoint[1])}`));
      svg.append(dot);
    }
  });
  return svg;
}

function kpLegend(series) {
  const legend = element("div", "kp-legend");
  series.forEach((s, i) => legend.append(element("span", `kp-legend-item ${s.className || `is-c${i % 6}`}`, s.label)));
  return legend;
}

/** Horizontal bars: rows [{ label, value, href, sub }]. */
function kpBars(rows, { format = (v) => String(v), max = null } = {}) {
  const list = element("ol", "kp-bars");
  const top = max ?? Math.max(1, ...rows.map((row) => row.value));
  for (const row of rows) {
    const li = element("li");
    const label = row.href ? kpLink(row.href, row.label, "kp-bar-label") : element("span", "kp-bar-label", row.label);
    const bar = element("span", "kp-bar");
    bar.style.setProperty("--w", `${Math.max(2, (row.value / top) * 100)}%`);
    li.append(label, bar, element("b", "kp-bar-value", format(row.value)));
    if (row.sub) li.append(element("small", "kp-bar-sub", row.sub));
    list.append(li);
  }
  return list;
}

/** A segmented control: options [[value, label]]; calls onChange(value). */
function kpSeg(options, value, onChange, label = "View") {
  const seg = element("div", "kp-seg");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", label);
  for (const [optionValue, text] of options) {
    const button = element("button", "", text);
    button.type = "button";
    button.setAttribute("aria-pressed", String(optionValue === value));
    button.addEventListener("click", () => {
      seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      onChange(optionValue);
    });
    seg.append(button);
  }
  return seg;
}

/** Download text as a file. */
function kpDownload(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = element("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
