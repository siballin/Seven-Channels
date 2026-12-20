// UFC hub shell (lazy, Sports channel): #sports/ufc[/section[/id]]. Navigation, search, shared visual pieces, and the
// Overview, Live, Events, event pages, Calendar and News sections. Fighters, the Analyzer, the Statistics Lab, rankings,
// champions, history, prospects and My UFC live in ufc-fighters.js, ufc-analyzer.js, ufc-lab.js and ufc-personal.js.
// Data: data/ufc (scripts/build_ufc.py) plus ESPN's public MMA API for live and upcoming cards.

const ufcSections = [["", "Overview"], ["live", "Live"], ["events", "Events"], ["fighters", "Fighters"], ["rankings", "Rankings"],
  ["analyzer", "Fight Analyzer"], ["stats", "Statistics"], ["champions", "Champions"], ["history", "History"], ["news", "News"],
  ["predictions", "Predictions"], ["prospects", "Prospects"], ["calendar", "Calendar"], ["my", "My UFC"]];
const ufcEspnSite = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc";
const ufcEspnWeb = "https://site.web.api.espn.com/apis/common/v3/sports/mma";

(function ufcStyles() {
  if (typeof document === "undefined" || document.getElementById("ufc-css")) return;
  const link = document.createElement("link");
  link.id = "ufc-css";
  link.rel = "stylesheet";
  link.href = "src/ufc/ufc.css";
  document.head.append(link);
})();

// ---------- shared pieces ----------

function ufcHref(path = "") {
  return `#sports/ufc${path ? `/${path}` : ""}`;
}

function ufcA(path, text, className = "") {
  const link = element("a", className, text);
  link.href = ufcHref(path);
  return link;
}

function ufcFighterLink(fighter, text = null, className = "ufc-flink") {
  if (!fighter?.id) return element("span", className, text || fighter?.n || fighter?.name || "");
  return ufcA(`fighter/${fighter.id}`, text || fighter.n, className);
}

const ufcSilhouetteSvg = '<svg viewBox="0 0 100 120" aria-hidden="true"><circle cx="50" cy="34" r="20"/><path d="M14 120c0-26 16-44 36-44s36 18 36 44z"/></svg>';

/** Portrait: ESPN headshot (or stance photo) when matched, else a silhouette with initials. */
function ufcPortrait(fighter, { size = "md", stance = false, mirror = false } = {}) {
  const box = element("span", `ufc-portrait is-${size}${mirror ? " is-mirror" : ""}`);
  box.innerHTML = ufcSilhouetteSvg;
  box.dataset.initials = String(fighter?.n || fighter?.name || "").split(/\s+/).map((part) => part[0] || "").slice(0, 2).join("");
  const url = fighter?.headshot || (stance && fighter?.stance) || (typeof ufcPortraitUrl === "function" ? ufcPortraitUrl(fighter, stance) : null);
  if (url && /^https:\/\//.test(url)) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("load", () => box.classList.add("has-photo"), { once: true });
    image.addEventListener("error", () => image.remove(), { once: true });
    box.append(image);
  }
  return box;
}

function ufcPortraitUrl(fighter, stance = false) {
  if (!fighter?.espn) return null;
  return stance ? `https://a.espncdn.com/i/headshots/mma/players/stance/left/${fighter.espn}.png` : `https://a.espncdn.com/i/headshots/mma/players/full/${fighter.espn}.png`;
}

function ufcFlag(fighter) {
  const src = fighter?.flag;
  if (!src || !/^https:\/\//.test(src)) return fighter?.cc ? element("span", "ufc-country", fighter.cc) : document.createTextNode("");
  const image = document.createElement("img");
  image.className = "ufc-flag";
  image.src = src;
  image.alt = fighter.cc || "";
  image.title = fighter.cc || "";
  image.loading = "lazy";
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

const ufcBeltSvg = '<svg viewBox="0 0 120 48" aria-hidden="true" class="ufc-belt"><rect x="2" y="16" width="116" height="16" rx="6" class="ufc-belt-strap"/><ellipse cx="60" cy="24" rx="26" ry="20" class="ufc-belt-plate"/><ellipse cx="60" cy="24" rx="17" ry="12" class="ufc-belt-inner"/><text x="60" y="28" text-anchor="middle" class="ufc-belt-text">UFC</text><circle cx="22" cy="24" r="6" class="ufc-belt-gem"/><circle cx="98" cy="24" r="6" class="ufc-belt-gem"/></svg>';

function ufcBelt(label = "Champion") {
  const span = element("span", "ufc-belt-wrap");
  span.innerHTML = ufcBeltSvg;
  span.title = label;
  span.setAttribute("aria-label", label);
  return span;
}

function ufcRankBadge(fighter) {
  if (fighter?.champ) {
    const badge = element("span", "ufc-badge is-champ");
    badge.append(ufcBelt(`${fighter.champ} champion`), `${fighter.champ.replace("Women's ", "W ")} champion`);
    return badge;
  }
  const ranks = Object.entries(fighter?.rank || {}).filter(([division]) => !/pound/i.test(division));
  if (!ranks.length) return null;
  const [division, rank] = ranks[0];
  return element("span", "ufc-badge", rank === 0 ? `${division} champion` : `#${rank} ${division}`);
}

function ufcSection(title, { kicker = "", className = "", action = null } = {}) {
  const section = element("section", `ufc-card ${className}`);
  const head = element("header", "ufc-card-head");
  const titles = element("div");
  if (kicker) titles.append(element("span", "ufc-kicker", kicker));
  titles.append(element("h4", "ufc-card-title", title));
  head.append(titles);
  if (action) head.append(action);
  section.append(head);
  return section;
}

function ufcNote(text, className = "ufc-note") {
  return element("p", className, text);
}

function ufcEmpty(text) {
  const box = element("div", "ufc-empty");
  box.append(element("p", "", text));
  return box;
}

function ufcSkeleton(height = 160) {
  const block = element("span", "ufc-skeleton");
  block.style.height = `${height}px`;
  return block;
}

function ufcDate(iso, options = { month: "short", day: "numeric", year: "numeric" }) {
  const time = Date.parse(iso || "");
  return Number.isFinite(time) ? new Date(/T/.test(iso) ? time : `${iso}T12:00:00`).toLocaleDateString(undefined, options) : "";
}

function ufcDateTime(iso) {
  const time = Date.parse(iso || "");
  return Number.isFinite(time) ? new Date(time).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
}

/** A live countdown (days/hours/minutes, seconds in the last hour) that stops itself when removed from the page. */
function ufcCountdown(iso) {
  const node = element("span", "ufc-countdown");
  const target = Date.parse(iso || "");
  const tick = () => {
    if (!node.isConnected && node.dataset.started) return clearInterval(timer);
    node.dataset.started = "1";
    const ms = target - Date.now();
    if (!Number.isFinite(ms)) return node.replaceChildren();
    if (ms <= 0) return node.replaceChildren(element("b", "", "Under way"));
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const parts = d ? [[d, "d"], [h, "h"], [m, "m"]] : [[h, "h"], [m, "m"], [s, "s"]];
    node.replaceChildren(...parts.map(([value, unit]) => { const cell = element("span", "ufc-count-cell"); cell.append(element("b", "", String(value).padStart(2, "0")), element("small", "", unit)); return cell; }));
  };
  const timer = setInterval(tick, 1000);
  tick();
  return node;
}

function ufcMethodTag(method, label) {
  return element("span", `ufc-method is-${String(method || "other").toLowerCase()}`, label || method || "");
}

function ufcResultTag(result) {
  return element("span", `ufc-result is-${String(result || "").toLowerCase()}`, result === "W" ? "Win" : result === "L" ? "Loss" : result === "D" ? "Draw" : result === "NC" ? "NC" : result || "");
}

function ufcFormStrip(form) {
  const strip = element("span", "ufc-form");
  strip.setAttribute("aria-label", `Last ${form.length} UFC results: ${[...form].join(" ")}`);
  for (const r of form) strip.append(element("i", `is-${r === "W" ? "w" : r === "L" ? "l" : "d"}`, r));
  return strip;
}

/** ESPN JSON (cached; live calls use a short ttl). */
function ufcEspn(url, ttl = 5 * 60 * 1000) {
  return typeof shFetch === "function" ? shFetch(url, ttl) : fetch(url).then((response) => response.json());
}

/** The fighter in our index for an ESPN competitor (by ESPN id, then by name). */
function ufcMatch(person, index) {
  if (!person || !index) return null;
  const espnId = String(person.espn || person.id || person.athlete?.id || "");
  const byEspn = espnId ? index.list.find((f) => f.espn === espnId) : null;
  return byEspn || index.byName.get(ufcFold(person.name || person.athlete?.displayName || "")) || null;
}

/** ESPN fight center card -> { name, date, venue, location, segments: [{ name, bouts: [...] }] }. */
function ufcParseCenter(center) {
  const segments = [];
  for (const [key, card] of Object.entries(center?.cards || {})) {
    const bouts = (card.competitions || []).map((competition) => {
      const status = competition.status || {};
      return {
        id: String(competition.id), date: competition.date, weight: competition.type?.text || competition.type?.abbreviation || "", note: competition.note || "",
        title: (competition.types || []).some((type) => /title/i.test(type.text || "")), state: status.type?.state || "pre",
        result: status.result?.displayName || "", resultShort: status.result?.shortDisplayName || "", round: status.period, clock: status.displayClock,
        judges: competition.judgesScores || "", match: competition.matchNumber,
        fighters: [...(competition.competitors || [])].sort((a, b) => (a.order || 9) - (b.order || 9)).map((competitor) => {
          const athlete = competitor.athlete || {};
          return { espn: String(athlete.id || competitor.id || ""), name: athlete.displayName || "", record: competitor.displayRecord || "", winner: competitor.winner === true,
            headshot: athlete.headshot?.href || "", stance: (athlete.images || []).find((img) => (img.rel || []).includes("leftStance"))?.href || "",
            flag: athlete.flag?.href || "", country: athlete.country || athlete.flag?.alt || "", height: athlete.displayHeight || "", reach: athlete.displayReach || "",
            stanceName: athlete.stance?.text || "", age: athlete.age || null,
            stats: Object.fromEntries((competitor.stats || []).map((stat) => [stat.name, stat.displayValue])) };
        }),
      };
    });
    segments.push({ key, name: card.displayName || key, bouts });
  }
  return { espnId: String(center?.event?.id || ""), name: center?.event?.name || "", date: center?.event?.date || "", venue: center?.venue?.fullName || "",
    location: center?.venue?.displayNameLocation || "", segments };
}

/** The current ESPN event (live, else next, else latest) with its fight center card. */
async function ufcCurrentCard(ttl = 5 * 60 * 1000) {
  const board = await ufcEspn(`${ufcEspnSite}/scoreboard`, ttl);
  const event = (board.events || [])[0];
  if (!event) return { board, card: null };
  const center = await ufcEspn(`${ufcEspnWeb}/ufc/fightcenter/${event.id}`, ttl).catch(() => null);
  return { board, event, card: center ? ufcParseCenter(center) : null };
}

function ufcBoutKey(bout) {
  return `bout-${bout.id}`;
}

/** Face-off: two fighters, big portraits, names, records, a centre block. */
function ufcFaceoff(left, right, { center = null, big = false, index = null } = {}) {
  const box = element("div", `ufc-faceoff${big ? " is-big" : ""}`);
  [left, right].forEach((person, side) => {
    const fighter = index ? ufcMatch(person, index) || null : null;
    const shown = { ...(fighter || {}), ...person, n: person.name || fighter?.n, espn: person.espn || fighter?.espn };
    const col = element("div", `ufc-faceoff-side is-${side ? "blue" : "red"}${person.winner ? " is-winner" : ""}`);
    col.append(ufcPortrait(shown, { size: big ? "xl" : "lg", stance: big, mirror: side === 1 }));
    const info = element("div", "ufc-faceoff-info");
    const name = fighter ? ufcFighterLink(fighter, shown.n, "ufc-faceoff-name") : element("strong", "ufc-faceoff-name", shown.n || "TBA");
    info.append(name);
    const meta = element("div", "ufc-faceoff-meta");
    meta.append(ufcFlag({ flag: person.flag || fighter?.flag, cc: person.country || fighter?.cc }), element("span", "", [person.record || (fighter ? ufcRecordText(fighter.rec) + " UFC" : ""), person.country || fighter?.cc].filter(Boolean).join(" · ")));
    info.append(meta);
    const badge = fighter ? ufcRankBadge(fighter) : null;
    if (badge) info.append(badge);
    if (person.winner) info.append(element("span", "ufc-win-tag", "Winner"));
    col.append(info);
    box.append(col);
    if (!side) box.append(center || element("span", "ufc-vs", "VS"));
  });
  return box;
}

// ---------- shell ----------

function createUfcHub(route = "") {
  const parts = String(route || "").split("/").filter(Boolean);
  const section = parts[0] || "";
  const param = parts.slice(1).join("/");
  const hub = element("div", "ufc-hub");
  const top = element("header", "ufc-top");
  const brand = element("a", "ufc-brand");
  brand.href = ufcHref();
  brand.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true" class="ufc-oct"><polygon points="12,2 28,2 38,12 38,28 28,38 12,38 2,28 2,12"/></svg>';
  brand.append(element("span", "", "UFC"), element("small", "", "Seven Channels fight hub"));
  const back = element("a", "ufc-back", "← Sports");
  back.href = "#sports";
  top.append(brand, ufcSearchBox(), back);
  const nav = element("nav", "ufc-nav");
  nav.setAttribute("aria-label", "UFC sections");
  const active = { event: "events", fighter: "fighters", scorecards: "my", picks: "my" }[section] ?? section;
  for (const [id, label] of ufcSections) {
    const link = ufcA(id, label, id === active ? "is-active" : "");
    if (id === active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const body = element("main", "ufc-body");
  body.append(ufcSkeleton(320));
  hub.append(top, nav, body);
  const views = {
    "": () => ufcOverview(body), live: () => ufcLive(body), events: () => ufcEventsView(body), event: () => ufcEventPage(body, param),
    fighters: () => typeof ufcFightersView === "function" && ufcFightersView(body), fighter: () => typeof ufcFighterPage === "function" && ufcFighterPage(body, param),
    rankings: () => typeof ufcRankingsView === "function" && ufcRankingsView(body, param), analyzer: () => typeof ufcAnalyzerView === "function" && ufcAnalyzerView(body, param),
    stats: () => typeof ufcStatsLab === "function" && ufcStatsLab(body), champions: () => typeof ufcChampionsView === "function" && ufcChampionsView(body, param),
    history: () => typeof ufcHistoryView === "function" && ufcHistoryView(body), news: () => ufcNewsView(body),
    predictions: () => typeof ufcPredictionsView === "function" && ufcPredictionsView(body), prospects: () => typeof ufcProspectsView === "function" && ufcProspectsView(body),
    calendar: () => ufcCalendarView(body), my: () => typeof ufcMyView === "function" && ufcMyView(body, param),
    scorecards: () => typeof ufcScorecardView === "function" && ufcScorecardView(body, param), picks: () => typeof ufcPicksView === "function" && ufcPicksView(body),
  };
  const view = views[section];
  Promise.resolve(view ? view() : body.replaceChildren(ufcEmpty("That page doesn’t exist."), ufcA("", "UFC overview →", "ufc-more"))).catch((error) => {
    console.error("UFC view failed.", error);
    body.replaceChildren(ufcEmpty("This part of the UFC hub couldn’t load. Try again in a moment."));
  });
  hub.append(ufcSourcesFooter());
  return hub;
}

function ufcSourcesFooter() {
  const footer = element("footer", "ufc-sources");
  footer.append(element("span", "", "Data: "));
  const add = (text, href) => {
    const link = element("a", "", text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    footer.append(link, " · ");
  };
  add("UFC Stats via Greco1899/scrape_ufc_stats (GPL-3.0)", "https://github.com/Greco1899/scrape_ufc_stats");
  add("Wikipedia (CC BY-SA)", "https://en.wikipedia.org/wiki/UFC_rankings");
  add("ESPN", "https://www.espn.com/mma/");
  footer.append(element("span", "", "Elo, style scores and predictions are Seven Channels’ own calculations, not official UFC figures."));
  ufcIndex().then((index) => footer.append(element("span", "ufc-updated", ` Updated ${ufcDateTime(index.data.generatedAt)}.`))).catch(() => {});
  return footer;
}

/** Hub search: fighters (name or nickname), events, weight classes, and "A vs B" comparisons. */
function ufcSearchBox() {
  const wrap = element("div", "ufc-search");
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Search fighters, events, divisions — or “Jones vs Miocic”";
  input.setAttribute("aria-label", "Search the UFC hub");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  const list = element("ul", "ufc-search-results");
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrap.append(input, list);
  let active = -1;
  const go = (href) => { location.hash = href.slice(1); list.hidden = true; input.value = ""; };
  const run = async () => {
    const query = ufcFold(input.value);
    if (query.length < 2) { list.hidden = true; input.setAttribute("aria-expanded", "false"); return; }
    const [index, events] = await Promise.all([ufcIndex(), ufcEvents().catch(() => ({ events: [] }))]);
    const items = [];
    const versus = query.split(/\s+vs?\.?\s+/);
    if (versus.length === 2 && versus[0] && versus[1]) {
      const find = (q) => index.list.find((f) => ufcFold(f.n).includes(q)) || null;
      const a = find(versus[0]);
      const b = find(versus[1]);
      if (a && b && a.id !== b.id) {
        items.push({ group: "Compare", text: `${a.n} vs ${b.n}`, detail: "Fight Analyzer", href: ufcHref(`analyzer/${a.id}-vs-${b.id}`) });
        const met = (events.events || []).filter((e) => e.main && [e.main.a, e.main.b].includes(a.id) && [e.main.a, e.main.b].includes(b.id));
        met.slice(0, 2).forEach((e) => items.push({ group: "Fights", text: e.name, detail: ufcDate(e.date), href: ufcHref(`event/${e.id}`) }));
      }
    }
    const fighters = index.list.filter((f) => ufcFold(f.n).includes(query) || ufcFold(f.nk || "").includes(query)).slice(0, 8);
    fighters.forEach((f) => items.push({ group: "Fighters", text: f.n, detail: [f.div, ufcRecordText(f.rec)].filter(Boolean).join(" · "), href: ufcHref(`fighter/${f.id}`) }));
    (events.events || []).filter((e) => ufcFold(e.name).includes(query)).slice(0, 5)
      .forEach((e) => items.push({ group: "Events", text: e.name, detail: ufcDate(e.date), href: ufcHref(`event/${e.id}`) }));
    (index.data.divisions || []).filter((d) => ufcFold(d).includes(query)).slice(0, 3)
      .forEach((d) => items.push({ group: "Weight classes", text: d, detail: "Rankings", href: ufcHref(`rankings/${encodeURIComponent(d)}`) }));
    list.replaceChildren();
    let group = "";
    items.forEach((item, position) => {
      if (item.group !== group) { group = item.group; list.append(element("li", "ufc-search-group", group)); }
      const row = element("li", "ufc-search-item");
      row.setAttribute("role", "option");
      row.id = `ufc-opt-${position}`;
      row.dataset.href = item.href;
      row.append(element("strong", "", item.text), element("small", "", item.detail || ""));
      row.addEventListener("mousedown", (event) => { event.preventDefault(); go(item.href); });
      list.append(row);
    });
    if (!items.length) list.append(element("li", "ufc-search-group", "No matches"));
    active = -1;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 120); });
  input.addEventListener("keydown", (event) => {
    const options = [...list.querySelectorAll(".ufc-search-item")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      active = Math.max(0, Math.min(options.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)));
      options.forEach((option, i) => option.classList.toggle("is-active", i === active));
      if (options[active]) input.setAttribute("aria-activedescendant", options[active].id);
    } else if (event.key === "Enter" && options.length) {
      event.preventDefault();
      go((options[active] || options[0]).dataset.href);
    } else if (event.key === "Escape") {
      list.hidden = true;
    }
  });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 150));
  return wrap;
}

// ---------- overview ----------

async function ufcOverview(body) {
  const [index, events, rankings, champions, model] = await Promise.all([ufcIndex(), ufcEvents(), ufcRankings().catch(() => null), ufcChampions().catch(() => null), ufcModel().catch(() => null)]);
  const grid = element("div", "ufc-bento");
  const heroCell = element("div", "ufc-cell is-hero");
  heroCell.append(ufcSkeleton(360));
  grid.append(heroCell);
  body.replaceChildren(grid);

  // Hero: the live or next event from ESPN, with its main event face-off.
  ufcCurrentCard().then(({ event, card }) => {
    if (!card || !card.segments.length) throw new Error("No card");
    const all = card.segments.flatMap((segment) => segment.bouts);
    const main = card.segments[0]?.bouts[0] || all[0];
    const live = all.some((bout) => bout.state === "in");
    const done = all.length && all.every((bout) => bout.state === "post");
    const hero = element("section", `ufc-hero${live ? " is-live" : ""}`);
    const kicker = element("div", "ufc-hero-kicker");
    kicker.append(element("span", "ufc-chip", live ? "Live now" : done ? "Results" : "Next event"), element("span", "", [ufcDateTime(card.date || event.date), card.venue].filter(Boolean).join(" · ")));
    hero.append(kicker, element("h3", "ufc-hero-title", card.name || event.name));
    if (main) {
      const center = element("div", "ufc-hero-center");
      center.append(element("span", "ufc-hero-weight", `${main.title ? "Title fight · " : ""}${main.weight}`));
      if (!done && !live) center.append(ufcCountdown(card.date || event.date));
      if (main.state === "post") center.append(element("strong", "ufc-hero-result", main.result));
      hero.append(ufcFaceoff(main.fighters[0], main.fighters[1], { big: true, index, center }));
      const a = ufcMatch(main.fighters[0], index);
      const b = ufcMatch(main.fighters[1], index);
      const actions = element("div", "ufc-hero-actions");
      if (a && b) actions.append(ufcA(`analyzer/${a.id}-vs-${b.id}`, "Analyze the main event", "ufc-button is-primary"));
      actions.append(ufcA(`event/espn-${card.espnId}`, "Full card", "ufc-button"), ufcA(live ? "live" : "calendar", live ? "Live fight center" : "Calendar", "ufc-button"));
      hero.append(actions);
    }
    heroCell.replaceChildren(hero);
    // Upcoming card list beside the hero.
    const cardCell = element("div", "ufc-cell is-card");
    const box = ufcSection(done ? "Results" : "The card", { kicker: card.name });
    for (const segment of card.segments) {
      box.append(element("h5", "ufc-seg", segment.name));
      const list = element("ol", "ufc-bout-list");
      for (const bout of segment.bouts) list.append(ufcBoutRow(bout, index));
      box.append(list);
    }
    cardCell.append(box);
    heroCell.after(cardCell);
    // Title fights on this card.
    const titles = all.filter((bout) => bout.title);
    if (titles.length) {
      const cell = element("div", "ufc-cell is-titles");
      const titleBox = ufcSection("Title fights", { kicker: "On the next card" });
      titles.forEach((bout) => titleBox.append(ufcFaceoff(bout.fighters[0], bout.fighters[1], { index, center: ufcBelt(bout.weight) })));
      cell.append(titleBox);
      cardCell.after(cell);
    }
    ufcFavoritesUpdate(grid, index, all);
  }).catch(() => {
    const upcoming = (events.events || [])[0];
    const hero = element("section", "ufc-hero");
    hero.append(element("span", "ufc-chip", "Latest event"), element("h3", "ufc-hero-title", upcoming?.name || "UFC"), ufcNote("ESPN’s live card isn’t reachable right now; showing the latest completed event."));
    if (upcoming) hero.append(ufcA(`event/${upcoming.id}`, "See the results", "ufc-button is-primary"));
    heroCell.replaceChildren(hero);
  });

  // Recent results: the latest completed events from the database.
  const recent = (events.events || []).slice(0, 3);
  const resultsCell = element("div", "ufc-cell is-results");
  const resultsBox = ufcSection("Recent results", { action: ufcA("events", "All events →", "ufc-more") });
  for (const event of recent) {
    const row = element("a", "ufc-event-row");
    row.href = ufcHref(`event/${event.id}`);
    const a = index.byId.get(event.main?.a);
    const b = index.byId.get(event.main?.b);
    const faces = element("span", "ufc-mini-faces");
    faces.append(ufcPortrait(a, { size: "sm" }), ufcPortrait(b, { size: "sm" }));
    const text = element("span", "ufc-event-text");
    const winner = event.main?.ra === "W" ? a : event.main?.ra === "L" ? b : null;
    text.append(element("strong", "", event.name), element("small", "", [ufcDate(event.date), winner ? `${winner.n} won by ${event.main.l}` : event.main?.l].filter(Boolean).join(" · ")));
    row.append(faces, text);
    resultsBox.append(row);
  }
  resultsCell.append(resultsBox);
  grid.append(resultsCell);

  // Champions strip.
  if (champions?.current?.length) {
    const cell = element("div", "ufc-cell is-champs");
    const box = ufcSection("Current champions", { kicker: "Undisputed", action: ufcA("champions", "Championship center →", "ufc-more") });
    const strip = element("div", "ufc-champ-strip");
    for (const champ of champions.current) {
      const fighter = index.byId.get(champ.id);
      const item = element(fighter ? "a" : "div", "ufc-champ");
      if (fighter) item.href = ufcHref(`fighter/${fighter.id}`);
      item.append(ufcPortrait(fighter || { n: champ.name }, { size: "md" }), element("span", "ufc-champ-div", champ.division), element("strong", "", champ.name),
        element("small", "", `${champ.defenses ?? 0} defense${champ.defenses === 1 ? "" : "s"} · since ${champ.since}`));
      strip.append(item);
    }
    box.append(strip);
    cell.append(box);
    grid.append(cell);
  }

  // Pound-for-pound.
  for (const key of ["Men's Pound-for-Pound", "Women's Pound-for-Pound"]) {
    const rows = rankings?.divisions?.[key];
    if (!rows?.length) continue;
    const cell = element("div", "ufc-cell is-p4p");
    const box = ufcSection(key.replace("-", " ").replace("-", " "), { kicker: "Official UFC rankings", action: ufcA(`rankings/${encodeURIComponent(key)}`, "Full list →", "ufc-more") });
    const list = element("ol", "ufc-rank-list");
    for (const row of rows.slice(0, 5)) {
      const fighter = index.byId.get(row.id);
      const item = element("li");
      item.append(element("b", "ufc-rank-num", String(row.rank)), ufcPortrait(fighter || { n: row.name }, { size: "sm" }), fighter ? ufcFighterLink(fighter) : element("span", "", row.name),
        element("small", "", row.record || ""));
      list.append(item);
    }
    box.append(list);
    cell.append(box);
    grid.append(cell);
  }

  // Recent finishes from the last two events' bouts.
  const finishCell = element("div", "ufc-cell is-finishes");
  const finishBox = ufcSection("Recent knockouts & submissions");
  finishCell.append(finishBox);
  grid.append(finishCell);
  Promise.all(recent.slice(0, 3).map((event) => ufcEventFights(event).then((fights) => fights.map((fight) => ({ ...fight, event }))))).then((lists) => {
    const finishes = lists.flat().filter((fight) => ["KO", "SUB"].includes(fight.m) && fight.ra !== "NC").slice(0, 6);
    if (!finishes.length) return finishBox.append(ufcNote("No finishes in the latest events."));
    for (const fight of finishes) {
      const winner = index.byId.get(fight.ra === "W" ? fight.a : fight.b);
      const loser = index.byId.get(fight.ra === "W" ? fight.b : fight.a);
      const row = element("div", "ufc-finish");
      row.append(ufcPortrait(winner, { size: "sm" }), element("span", "ufc-finish-text"));
      row.lastChild.append(ufcFighterLink(winner), element("small", "", ` def. ${loser?.n || ""} · ${fight.l}${fight.dt ? ` (${fight.dt})` : ""} · R${fight.rd} ${fight.t}`));
      row.append(ufcMethodTag(fight.m, fight.m === "KO" ? "KO/TKO" : "SUB"));
      finishBox.append(row);
    }
  }).catch(() => finishBox.append(ufcNote("Unavailable right now.")));

  // On a roll: active fighters on win streaks of 3+, by Elo; rising prospects; the top-rated fighter's spotlight.
  const roll = index.list.filter((f) => f.act && f.streak >= 3).sort((a, b) => b.streak - a.streak || b.elo - a.elo).slice(0, 6);
  if (roll.length) {
    const cell = element("div", "ufc-cell is-trending");
    const box = ufcSection("On a roll", { kicker: "Longest active UFC win streaks" });
    const list = element("div", "ufc-chip-list");
    roll.forEach((f) => { const chip = element("a", "ufc-person-chip"); chip.href = ufcHref(`fighter/${f.id}`); chip.append(ufcPortrait(f, { size: "sm" }), element("span", "", f.n), element("b", "", `W${f.streak}`)); list.append(chip); });
    box.append(list);
    cell.append(box);
    grid.append(cell);
  }
  const prospects = index.list.filter((f) => f.act && f.nf >= 2 && f.nf <= 6 && f.rec[1] === 0 && (ufcAge(f.dob) ?? 99) <= 29).sort((a, b) => b.elo - a.elo).slice(0, 5);
  if (prospects.length) {
    const cell = element("div", "ufc-cell is-prospects");
    const box = ufcSection("Rising prospects", { kicker: "Unbeaten in the UFC, 29 or younger", action: ufcA("prospects", "Prospect watch →", "ufc-more") });
    prospects.forEach((f) => { const row = element("div", "ufc-person-row"); row.append(ufcPortrait(f, { size: "sm" }), ufcFighterLink(f), element("small", "", `${ufcRecordText(f.rec)} UFC · ${f.div} · age ${ufcAge(f.dob)}`)); box.append(row); });
    cell.append(box);
    grid.append(cell);
  }
  const spotlight = index.list.filter((f) => f.act).sort((a, b) => b.elo - a.elo)[0];
  if (spotlight) {
    const cell = element("div", "ufc-cell is-spotlight");
    const box = ufcSection("Performance spotlight", { kicker: "Highest Seven Channels Elo among active fighters" });
    const row = element("div", "ufc-spot");
    row.append(ufcPortrait(spotlight, { size: "lg", stance: true }));
    const text = element("div");
    text.append(ufcFighterLink(spotlight, null, "ufc-spot-name"), element("span", "ufc-big-num", String(spotlight.elo)), element("small", "", `Elo · peak ${spotlight.peak} · ${ufcRecordText(spotlight.rec)} UFC · ${spotlight.tw} title-fight wins`));
    if (spotlight.styles?.length) text.append(element("small", "ufc-styles", spotlight.styles.join(" · ")));
    row.append(text);
    box.append(row);
    cell.append(box);
    grid.append(cell);
  }

  // News and announcements.
  const newsCell = element("div", "ufc-cell is-news");
  const newsBox = ufcSection("Latest UFC news", { action: ufcA("news", "More news →", "ufc-more") });
  newsCell.append(newsBox);
  grid.append(newsCell);
  ufcEspn(`${ufcEspnSite}/news?limit=12`, 10 * 60 * 1000).then((data) => {
    const stories = typeof snArticles === "function" ? snArticles(data, "ufc").slice(0, 5) : [];
    if (!stories.length) return newsBox.append(ufcNote("No news right now."));
    const listBox = element("div", "ufc-news-mini");
    stories.forEach((story, i) => listBox.append(snStory(story, i === 0 ? "card" : "line")));
    newsBox.append(listBox);
  }).catch(() => newsBox.append(ufcNote("News is unavailable right now.")));
  ufcUpcoming().then((up) => {
    const changes = (up.changes || []).slice(-6).reverse();
    if (!changes.length) return;
    const cell = element("div", "ufc-cell is-announce");
    const box = ufcSection("Card changes", { kicker: "Since earlier checks of ESPN’s card" });
    changes.forEach((change) => box.append(element("p", `ufc-change is-${change.type}`, `${change.type === "added" ? "Added" : "Removed"}: ${change.fighters.join(" vs ")} · ${change.event} (${ufcDate(change.date)})`)));
    cell.append(box);
    grid.append(cell);
  }).catch(() => {});
  if (model?.validated) {
    const cell = element("div", "ufc-cell is-model");
    const box = ufcSection("Prediction model", { kicker: "Backtested, Seven Channels estimate", action: ufcA("predictions", "Predictions →", "ufc-more") });
    const bt = model.backtest.model;
    box.append(element("span", "ufc-big-num", `${Math.round(bt.accuracy * 100)}%`), ufcNote(`Picked the winner in ${Math.round(bt.accuracy * 100)}% of ${bt.n.toLocaleString()} UFC fights since ${model.backtest.from}, each predicted only from earlier fights. Brier score ${bt.brier} (Elo alone ${model.backtest.elo.brier}; coin flip 0.25).`));
    cell.append(box);
    grid.append(cell);
  }
}

function ufcFavoritesUpdate(grid, index, bouts) {
  const favorites = typeof ufcGetState === "function" ? ufcGetState().favorites : [];
  if (!favorites.length) return;
  const cell = element("div", "ufc-cell is-favs");
  const box = ufcSection("Your fighters", { action: ufcA("my", "My UFC →", "ufc-more") });
  for (const fav of favorites.slice(0, 6)) {
    const fighter = index.byId.get(fav.id);
    if (!fighter) continue;
    const booked = bouts.find((bout) => bout.fighters.some((person) => ufcMatch(person, index)?.id === fighter.id));
    const row = element("div", "ufc-person-row");
    row.append(ufcPortrait(fighter, { size: "sm" }), ufcFighterLink(fighter),
      element("small", "", booked ? `Fights ${ufcDateTime(booked.date)}${booked.state === "post" ? ` · ${booked.result}` : ""}` : `Last fight ${ufcDate(fighter.last)} · ${fighter.form ? fighter.form.slice(-1) === "W" ? "won" : fighter.form.slice(-1) === "L" ? "lost" : "drew" : ""}`));
    box.append(row);
  }
  cell.append(box);
  grid.querySelector(".is-results")?.after(cell);
}

function ufcBoutRow(bout, index) {
  const row = element("li", `ufc-bout${bout.state === "in" ? " is-live" : ""}`);
  bout.fighters.forEach((person, side) => {
    const fighter = ufcMatch(person, index);
    const cell = element("span", `ufc-bout-side${person.winner ? " is-winner" : ""}${side ? " is-right" : ""}`);
    cell.append(ufcPortrait({ ...(fighter || {}), n: person.name, headshot: person.headshot, espn: person.espn || fighter?.espn }, { size: "xs" }));
    cell.append(fighter ? ufcFighterLink(fighter, person.name) : element("span", "", person.name), element("small", "", person.record || ""));
    row.append(cell);
    if (!side) {
      const mid = element("span", "ufc-bout-mid");
      mid.append(element("small", "", bout.weight + (bout.title ? " · Title" : "")));
      mid.append(element("b", "", bout.state === "post" ? (bout.resultShort || bout.result) : bout.state === "in" ? `R${bout.round} ${bout.clock}` : new Date(bout.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })));
      row.append(mid);
    }
  });
  return row;
}

// ---------- events ----------

async function ufcEventsView(body) {
  const [events, upcomingCalendar] = await Promise.all([ufcEvents(), ufcEspn(`${ufcEspnSite}/scoreboard`).then((board) => board.leagues?.[0]?.calendar || []).catch(() => [])]);
  const now = Date.now();
  const upcoming = upcomingCalendar.filter((c) => Date.parse(c.endDate || c.startDate) >= now).map((c) => ({ id: null, name: c.label, date: c.startDate, upcoming: true }));
  const all = [...upcoming, ...(events.events || [])];
  const state = { query: "", kind: "", year: "", country: "", when: "", shown: 40 };
  const controls = element("div", "ufc-controls");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search events";
  search.setAttribute("aria-label", "Search events");
  const select = (label, options) => {
    const node = document.createElement("select");
    node.setAttribute("aria-label", label);
    options.forEach(([value, text]) => { const option = element("option", "", text); option.value = value; node.append(option); });
    return node;
  };
  const years = [...new Set((events.events || []).map((e) => String(e.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const countries = [...new Set((events.events || []).map((e) => e.country).filter(Boolean))].sort();
  const kind = select("Event type", [["", "All events"], ["numbered", "Numbered events"], ["fight-night", "Fight Nights"], ["tuf", "TUF finales"], ["other", "Other"]]);
  const when = select("Upcoming or completed", [["", "Upcoming and completed"], ["upcoming", "Upcoming"], ["past", "Completed"]]);
  const year = select("Year", [["", "Every year"], ...years.map((y) => [y, y])]);
  const country = select("Country", [["", "Every country"], ...countries.map((c) => [c, c])]);
  controls.append(search, kind, when, year, country);
  const list = element("div", "ufc-event-grid");
  const more = element("button", "ufc-button", "Show more");
  more.type = "button";
  const count = element("p", "ufc-note");
  body.replaceChildren(element("h3", "ufc-page-title", "Event center"), controls, count, list, more);
  const draw = () => {
    const query = ufcFold(state.query);
    const rows = all.filter((e) => (!query || ufcFold(e.name).includes(query)) && (!state.kind || e.kind === state.kind || (e.upcoming && state.kind === (/^UFC \d+/.test(e.name) ? "numbered" : /Fight Night/.test(e.name) ? "fight-night" : "other")))
      && (!state.year || String(e.date).startsWith(state.year)) && (!state.country || e.country === state.country) && (!state.when || (state.when === "upcoming") === Boolean(e.upcoming)));
    count.textContent = `${rows.length.toLocaleString()} event${rows.length === 1 ? "" : "s"}`;
    list.replaceChildren(...rows.slice(0, state.shown).map((e) => ufcEventCard(e)));
    more.hidden = rows.length <= state.shown;
  };
  search.addEventListener("input", () => { state.query = search.value; state.shown = 40; draw(); });
  for (const [node, key] of [[kind, "kind"], [when, "when"], [year, "year"], [country, "country"]]) node.addEventListener("change", () => { state[key] = node.value; state.shown = 40; draw(); });
  more.addEventListener("click", () => { state.shown += 40; draw(); });
  draw();
  ufcIndex().then((index) => list.querySelectorAll("[data-main]").forEach((node) => {
    const [a, b] = node.dataset.main.split(",").map((id) => index.byId.get(id));
    node.replaceChildren(ufcPortrait(a, { size: "sm" }), ufcPortrait(b, { size: "sm" }));
  }));
}

function ufcEventCard(event) {
  const card = element("a", `ufc-event-card${event.upcoming ? " is-upcoming" : ""} is-${event.kind || "other"}`);
  card.href = event.upcoming ? ufcHref("calendar") : ufcHref(`event/${event.id}`);
  const banner = element("span", "ufc-event-banner");
  banner.append(element("span", "ufc-event-kind", event.upcoming ? "Upcoming" : event.kind === "numbered" ? "Numbered" : event.kind === "fight-night" ? "Fight Night" : event.kind === "tuf" ? "TUF" : "Event"));
  if (event.main) {
    const faces = element("span", "ufc-mini-faces");
    faces.dataset.main = `${event.main.a},${event.main.b}`;
    banner.append(faces);
  }
  card.append(banner, element("strong", "", event.name), element("small", "", [event.upcoming ? ufcDateTime(event.date) : ufcDate(event.date), event.location].filter(Boolean).join(" · ")));
  const facts = [event.fights ? `${event.fights} fights` : "", event.titles ? `${event.titles} title fight${event.titles === 1 ? "" : "s"}` : "", event.attendance ? `${event.attendance.toLocaleString()} fans` : ""].filter(Boolean);
  if (facts.length) card.append(element("small", "ufc-event-facts", facts.join(" · ")));
  return card;
}

async function ufcEventPage(body, id) {
  const index = await ufcIndex();
  if (id.startsWith("espn-")) return ufcEspnEventPage(body, id.slice(5), index);
  const events = await ufcEvents();
  const event = (events.events || []).find((e) => e.id === id);
  if (!event) return body.replaceChildren(ufcEmpty("Event not found."), ufcA("events", "All events →", "ufc-more"));
  const fights = await ufcEventFights(event);
  const banner = element("header", `ufc-event-hero is-${event.kind}`);
  banner.append(element("span", "ufc-chip", event.kind === "numbered" ? "Numbered event" : event.kind === "fight-night" ? "Fight Night" : "UFC event"), element("h3", "ufc-hero-title", event.name),
    element("p", "ufc-hero-meta", [ufcDate(event.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }), event.venue, event.location].filter(Boolean).join(" · ")));
  const facts = element("div", "ufc-event-facts-row");
  for (const [label, value] of [["Fights", fights.length], ["Title fights", event.titles || 0], ["Finishes", fights.filter((f) => ["KO", "SUB"].includes(f.m)).length], ["Attendance", event.attendance ? event.attendance.toLocaleString() : "–"]]) {
    const tile = element("div", "ufc-fact");
    tile.append(element("b", "", String(value)), element("small", "", label));
    facts.append(tile);
  }
  banner.append(facts);
  const bookmark = element("button", "ufc-button", "");
  bookmark.type = "button";
  const sync = () => { bookmark.textContent = ufcHas("events", event.id) ? "★ Bookmarked" : "☆ Bookmark event"; bookmark.setAttribute("aria-pressed", String(ufcHas("events", event.id))); };
  bookmark.addEventListener("click", () => { ufcHas("events", event.id) ? ufcRemove("events", event.id) : ufcPut("events", { id: event.id, name: event.name, date: event.date }); sync(); });
  sync();
  banner.append(bookmark);
  const parts = [banner];
  const bonuses = event.bonuses;
  if (bonuses && (bonuses.fotn?.length || bonuses.potn?.length)) {
    const box = ufcSection("Bonuses", { kicker: "From Wikipedia" });
    if (bonuses.fotn?.length) box.append(element("p", "", `Fight of the Night: ${bonuses.fotn.map((pair) => pair.join(" vs ")).join("; ")}`));
    if (bonuses.potn?.length) box.append(element("p", "", `Performance bonuses: ${bonuses.potn.join(", ")}`));
    parts.push(box);
  }
  const card = ufcSection("Fight card", { kicker: "Main event first · results from UFC Stats" });
  card.append(ufcNote("UFC Stats doesn’t record which bouts were on the main or preliminary card for past events, so bouts are listed in running order from the main event down."));
  fights.forEach((fight, position) => card.append(ufcFightDetail(fight, index, position)));
  parts.push(card);
  body.replaceChildren(...parts);
}

/** One completed bout: both fighters, result, method, time, and an expandable round-by-round statistics panel. */
function ufcFightDetail(fight, index, position = 0) {
  const a = index.byId.get(fight.a);
  const b = index.byId.get(fight.b);
  const item = element("article", `ufc-fight${fight.ti ? " is-title" : ""}`);
  const head = element("div", "ufc-fight-head");
  head.append(element("span", "ufc-fight-order", position === 0 ? "Main event" : position === 1 ? "Co-main" : `Bout ${position + 1}`),
    element("span", "ufc-fight-div", `${fight.div}${fight.ti ? ` · ${fight.ti === "interim" ? "Interim title" : "Title"}` : ""}`));
  if (fight.ti) head.append(ufcBelt("Title fight"));
  item.append(head);
  const row = element("div", "ufc-fight-row");
  [[a, fight.ra], [b, fight.rb]].forEach(([fighter, result], side) => {
    const cell = element("div", `ufc-fight-side${result === "W" ? " is-winner" : ""}${side ? " is-right" : ""}`);
    cell.append(ufcPortrait(fighter, { size: "md", mirror: side === 1 }));
    const info = element("div");
    info.append(ufcFighterLink(fighter, fighter?.n || "Unknown"), ufcResultTag(result));
    cell.append(info);
    row.append(cell);
    if (!side) {
      const mid = element("div", "ufc-fight-mid");
      mid.append(ufcMethodTag(fight.m, fight.l), element("small", "", [fight.rd ? `Round ${fight.rd}` : "", fight.t].filter(Boolean).join(", ")));
      if (fight.dt) mid.append(element("small", "ufc-fight-detail", fight.dt));
      if (fight.j?.length) mid.append(element("small", "ufc-judges", fight.j.map((j) => `${j.judge}: ${j.scores.join("–")}`).join(" · ")));
      row.append(mid);
    }
  });
  item.append(row);
  const actions = element("div", "ufc-fight-actions");
  const toggle = element("button", "ufc-button is-small", "Round-by-round stats");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  if (a && b) actions.append(ufcA(`analyzer/${a.id}-vs-${b.id}`, "Open in Fight Analyzer", "ufc-button is-small"));
  actions.append(toggle);
  if (fight.ref) actions.append(element("small", "ufc-ref", `Referee: ${fight.ref}`));
  item.append(actions);
  let panel = null;
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) { panel?.remove(); panel = null; return; }
    panel = ufcFightStatsPanel(fight, a, b);
    item.append(panel);
  });
  if (!fight.sa) toggle.disabled = true, toggle.title = "UFC Stats has no statistics for this fight";
  return item;
}

function ufcFightStatsPanel(fight, a, b) {
  const panel = element("div", "ufc-fight-stats");
  const rows = [["Knockdowns", "kd"], ["Sig. strikes", "sig"], ["Total strikes", "tot"], ["Takedowns", "td"], ["Sub. attempts", "sub"], ["Control", "ctrl"],
    ["Head", "head"], ["Body", "body"], ["Leg", "leg"], ["Distance", "dis"], ["Clinch", "cli"], ["Ground", "gnd"]];
  const fmt = (arr, key) => {
    if (!arr) return ["–", 0];
    if (key === "ctrl") { const s = arr[UFC_STAT_INDEX.ctrl]; return [`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, s]; }
    if (key === "kd" || key === "sub") return [String(arr[UFC_STAT_INDEX[key]]), arr[UFC_STAT_INDEX[key]]];
    const landed = arr[UFC_STAT_INDEX[`${key}L`]];
    const thrown = arr[UFC_STAT_INDEX[`${key}A`]];
    return [`${landed}/${thrown}`, landed];
  };
  const table = element("div", "ufc-compare");
  const header = element("div", "ufc-compare-head");
  header.append(element("strong", "", a?.n || ""), element("span", "", "Totals"), element("strong", "", b?.n || ""));
  table.append(header);
  for (const [label, key] of rows) table.append(ufcCompareRow(label, ...fmt(fight.sa, key), ...fmt(fight.sb, key)));
  panel.append(table);
  // Significant strikes landed per round.
  const record = fight.rs || null;
  if (!record && fight.a) {
    ufcFighterRecord(fight.a).then((rec) => {
      const mine = rec.fights.find((f) => f.f === fight.id);
      if (mine?.rs?.length) panel.append(ufcRoundBars(mine.rs, a, b));
    }).catch(() => {});
  }
  return panel;
}

function ufcCompareRow(label, leftText, leftValue, rightText, rightValue) {
  const row = element("div", "ufc-compare-row");
  const total = (leftValue || 0) + (rightValue || 0) || 1;
  const bar = element("div", "ufc-compare-bar");
  const l = element("i", "is-red");
  l.style.width = `${((leftValue || 0) / total) * 100}%`;
  const r = element("i", "is-blue");
  r.style.width = `${((rightValue || 0) / total) * 100}%`;
  bar.append(l, r);
  row.append(element("b", leftValue > rightValue ? "is-lead" : "", leftText), element("span", "", label), element("b", rightValue > leftValue ? "is-lead" : "", rightText), bar);
  return row;
}

function ufcRoundBars(rounds, a, b) {
  const box = element("div", "ufc-rounds");
  box.append(element("h5", "", "Significant strikes landed by round"));
  const max = Math.max(1, ...rounds.flatMap(([, mine, theirs]) => [mine?.[UFC_STAT_INDEX.sigL] || 0, theirs?.[UFC_STAT_INDEX.sigL] || 0]));
  for (const [round, mine, theirs] of rounds) {
    const row = element("div", "ufc-round");
    row.append(element("small", "", `R${round}`));
    for (const [arr, cls] of [[mine, "is-red"], [theirs, "is-blue"]]) {
      const bar = element("i", cls);
      const value = arr?.[UFC_STAT_INDEX.sigL] || 0;
      bar.style.setProperty("--w", `${(value / max) * 100}%`);
      bar.title = `${cls === "is-red" ? a?.n : b?.n}: ${value}`;
      bar.append(element("span", "", String(value)));
      row.append(bar);
    }
    box.append(row);
  }
  return box;
}

/** Upcoming or recent card straight from ESPN's fight center (segments, times, flags, records, results). */
async function ufcEspnEventPage(body, espnId, index) {
  const [center, upcoming] = await Promise.all([ufcEspn(`${ufcEspnWeb}/ufc/fightcenter/${encodeURIComponent(espnId)}`, 60 * 1000), ufcUpcoming().catch(() => ({ changes: [] }))]);
  const card = ufcParseCenter(center);
  const hero = element("header", "ufc-event-hero is-numbered");
  hero.append(element("span", "ufc-chip", "From ESPN’s fight center"), element("h3", "ufc-hero-title", card.name),
    element("p", "ufc-hero-meta", [ufcDateTime(card.date), card.venue, card.location].filter(Boolean).join(" · ")));
  const start = card.segments.flatMap((s) => s.bouts).map((b) => Date.parse(b.date)).filter(Number.isFinite).sort((x, y) => x - y)[0];
  if (start && start > Date.now()) hero.append(ufcCountdown(new Date(start).toISOString()));
  const parts = [hero];
  for (const segment of card.segments) {
    const box = ufcSection(segment.name, { kicker: segment.bouts[0] ? `Starts ${ufcDateTime(segment.bouts.map((b) => b.date).sort().slice(-1)[0])} (your time)` : "" });
    for (const bout of segment.bouts) {
      const item = element("article", `ufc-fight${bout.title ? " is-title" : ""}`);
      const head = element("div", "ufc-fight-head");
      head.append(element("span", "ufc-fight-div", `${bout.weight}${bout.title ? " · Title fight" : ""}`), element("small", "", bout.note || ""));
      if (bout.title) head.append(ufcBelt("Title fight"));
      item.append(head, ufcFaceoff(bout.fighters[0], bout.fighters[1], { index, center: element("div", "ufc-fight-mid", bout.state === "post" ? bout.result : bout.state === "in" ? `Live · R${bout.round} ${bout.clock}` : new Date(bout.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })) }));
      if (bout.state === "post" && bout.judges) item.append(ufcNote(`Judges: ${bout.judges}`));
      const a = ufcMatch(bout.fighters[0], index);
      const b = ufcMatch(bout.fighters[1], index);
      const actions = element("div", "ufc-fight-actions");
      if (a && b) actions.append(ufcA(`analyzer/${a.id}-vs-${b.id}`, "Open in Fight Analyzer", "ufc-button is-small"));
      actions.append(ufcA(`scorecards/${bout.id}`, "Score this fight", "ufc-button is-small"), ufcA("picks", "Make a pick", "ufc-button is-small"));
      item.append(actions);
      box.append(item);
    }
    parts.push(box);
  }
  const changes = (upcoming.changes || []).filter((change) => change.event === card.name);
  if (changes.length) {
    const box = ufcSection("Card changes", { kicker: "Added and removed bouts since earlier checks" });
    changes.forEach((change) => box.append(element("p", `ufc-change is-${change.type}`, `${change.type === "added" ? "Added" : "Removed"} ${ufcDate(change.date)}: ${change.fighters.join(" vs ")}`)));
    parts.push(box);
  }
  body.replaceChildren(...parts);
}

// ---------- live ----------

/**
 * Live fight center from ESPN's fight center (refreshes every 30 s while the event is live). Statistics are ESPN's as
 * of the last refresh, labelled with that time; outside a live event the latest card's final numbers are shown.
 */
async function ufcLive(body) {
  const index = await ufcIndex();
  let timer = null;
  const draw = async () => {
    if (!body.isConnected && timer) return clearInterval(timer);
    let current;
    try {
      current = await ufcCurrentCard(25 * 1000);
    } catch {
      return body.replaceChildren(ufcEmpty("ESPN’s live data isn’t reachable right now."));
    }
    const { card } = current;
    if (!card) return body.replaceChildren(ufcEmpty("No UFC card is listed right now."));
    const bouts = card.segments.flatMap((segment) => segment.bouts.map((bout) => ({ ...bout, segment: segment.name })));
    const liveBout = bouts.find((bout) => bout.state === "in");
    const done = bouts.filter((bout) => bout.state === "post");
    const isLive = Boolean(liveBout) || (done.length > 0 && done.length < bouts.length);
    const parts = [];
    const head = element("header", `ufc-live-head${isLive ? " is-live" : ""}`);
    head.append(element("span", "ufc-chip", isLive ? "● Live" : done.length === bouts.length && bouts.length ? "Final" : "Not started"), element("h3", "ufc-hero-title", card.name),
      element("small", "ufc-fresh", `ESPN data as of ${new Date().toLocaleTimeString()}${isLive ? " · refreshes every 30 seconds" : ""}`));
    const progress = element("div", "ufc-progress");
    progress.style.setProperty("--p", `${bouts.length ? (done.length / bouts.length) * 100 : 0}%`);
    progress.append(element("i"), element("small", "", `${done.length} of ${bouts.length} bouts complete`));
    head.append(progress);
    parts.push(head);
    const featured = liveBout || done.slice().sort((x, y) => String(y.date).localeCompare(String(x.date)))[0] || bouts[bouts.length - 1];
    if (featured) {
      const box = ufcSection(liveBout ? "Current fight" : featured.state === "post" ? "Latest result" : "Next fight", { kicker: `${featured.weight}${featured.title ? " · Title fight" : ""}` });
      const center = element("div", "ufc-live-center");
      if (featured.state === "in") center.append(element("b", "ufc-live-round", `Round ${featured.round}`), element("span", "ufc-live-clock", featured.clock || ""));
      else center.append(element("b", "", featured.state === "post" ? featured.result : ufcDateTime(featured.date)));
      box.append(ufcFaceoff(featured.fighters[0], featured.fighters[1], { big: true, index, center }));
      const statsA = featured.fighters[0].stats || {};
      const statsB = featured.fighters[1].stats || {};
      if (Object.keys(statsA).length && Object.keys(statsB).length) {
        const compare = element("div", "ufc-compare");
        const labels = { knockDowns: "Knockdowns", sigStrikes: "Significant strikes", totalStrikes: "Total strikes", headStrikes: "Head", bodyStrikes: "Body", legStrikes: "Leg", takedowns: "Takedowns", submissions: "Sub. attempts", timeInControl: "Control time" };
        for (const [key, label] of Object.entries(labels)) {
          if (statsA[key] == null || statsB[key] == null) continue;
          const value = (text) => key === "timeInControl" ? (String(text).split(":").reduce((m, s) => m * 60 + Number(s), 0)) : Number(String(text).split("/")[0]) || 0;
          compare.append(ufcCompareRow(label, statsA[key], value(statsA[key]), statsB[key], value(statsB[key])));
        }
        box.append(compare, ufcNote(featured.state === "in" ? "Live statistics from ESPN (totals so far, as of the time above)." : "Fight totals from ESPN (post-fight)."));
      } else {
        box.append(ufcNote(featured.state === "pre" ? "Statistics appear once the fight starts." : "ESPN hasn’t published statistics for this fight; final numbers arrive with UFC Stats, usually within a day."));
      }
      parts.push(box);
    }
    const timeline = ufcSection("Event timeline");
    const list = element("ol", "ufc-timeline");
    for (const bout of [...bouts].sort((x, y) => String(x.date).localeCompare(String(y.date)))) {
      const item = element("li", `is-${bout.state}`);
      item.append(element("small", "", `${bout.segment} · ${new Date(bout.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`),
        element("strong", "", bout.fighters.map((p) => `${p.winner ? "✓ " : ""}${p.name}`).join(" vs ")),
        element("span", "", bout.state === "post" ? `${bout.result}${bout.round ? ` · R${bout.round} ${bout.clock}` : ""}` : bout.state === "in" ? `Live · R${bout.round} ${bout.clock}` : bout.weight));
      list.append(item);
    }
    timeline.append(list);
    parts.push(timeline);
    body.replaceChildren(...parts);
    if (!isLive && timer) { clearInterval(timer); timer = null; }
    if (isLive && !timer) timer = setInterval(draw, 30 * 1000);
  };
  await draw();
}

// ---------- calendar ----------

async function ufcCalendarView(body) {
  const [board, wiki, index] = await Promise.all([ufcEspn(`${ufcEspnSite}/scoreboard`).catch(() => null), ufcLoad("data/ufc/wiki.json").catch(() => ({})), ufcIndex()]);
  const now = Date.now();
  const fromEspn = (board?.leagues?.[0]?.calendar || []).filter((c) => Date.parse(c.endDate || c.startDate) >= now - 86400000)
    .map((c) => ({ id: `espn-${c.label}`, name: c.label, start: c.startDate, end: c.endDate, source: "ESPN" }));
  const known = new Set(fromEspn.map((e) => ufcFold(e.name).slice(0, 14)));
  const fromWiki = ((wiki.events || {}).scheduled || []).filter((e) => e.date && Date.parse(e.date) >= now - 86400000 && !known.has(ufcFold(e.name).slice(0, 14)))
    .map((e) => ({ id: `wiki-${e.name}`, name: e.name, start: `${e.date}T23:00:00Z`, location: [e.venue, e.location].filter(Boolean).join(", "), source: "Wikipedia (announced)", dateOnly: true }));
  const events = [...fromEspn, ...fromWiki].sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const nextCard = board?.events?.[0] ? await ufcEspn(`${ufcEspnWeb}/ufc/fightcenter/${board.events[0].id}`).then(ufcParseCenter).catch(() => null) : null;
  const favorites = new Set((typeof ufcGetState === "function" ? ufcGetState().favorites : []).map((f) => f.id));
  const favAppearances = nextCard ? nextCard.segments.flatMap((s) => s.bouts).filter((bout) => bout.fighters.some((p) => favorites.has(ufcMatch(p, index)?.id))) : [];
  let mode = "agenda";
  let month = new Date();
  month.setDate(1);
  const tabs = element("div", "ufc-seg");
  const area = element("div", "ufc-cal-area");
  const exportAll = element("button", "ufc-button", "Export all to calendar (.ics)");
  exportAll.type = "button";
  exportAll.addEventListener("click", () => ufcDownload("ufc-events.ics", ufcIcs(events)));
  body.replaceChildren(element("h3", "ufc-page-title", "UFC calendar"), tabs, exportAll, area,
    ufcNote("Times are shown in your time zone. Announced events from Wikipedia show the date only until ESPN lists the card."));
  if (favAppearances.length) {
    const box = ufcSection("Your fighters on the next card");
    favAppearances.forEach((bout) => box.append(element("p", "", `${bout.fighters.map((p) => p.name).join(" vs ")} · ${ufcDateTime(bout.date)}`)));
    body.insertBefore(box, area);
  }
  const titleNames = new Set(nextCard ? nextCard.segments.flatMap((s) => s.bouts).filter((b) => b.title).map(() => nextCard.name) : []);
  const eventCard = (event) => {
    const card = element("div", `ufc-cal-event${/^UFC \d+/.test(event.name) ? " is-numbered" : ""}`);
    card.append(element("strong", "", event.name), element("small", "", `${event.dateOnly ? ufcDate(event.start) : ufcDateTime(event.start)} · ${event.source}${event.location ? ` · ${event.location}` : ""}`));
    if (titleNames.has(event.name)) card.append(element("span", "ufc-badge is-champ", "Title fight on the card"));
    if (Date.parse(event.start) > now) card.append(ufcCountdown(event.start));
    const add = element("button", "ufc-button is-small", "Add to calendar");
    add.type = "button";
    add.addEventListener("click", () => ufcDownload(`${ufcFold(event.name).replace(/\s+/g, "-")}.ics`, ufcIcs([event])));
    card.append(add);
    return card;
  };
  const draw = () => {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    if (mode === "agenda") {
      area.replaceChildren(...(events.length ? events.map(eventCard) : [ufcEmpty("No upcoming events are listed.")]));
      return;
    }
    if (mode === "week") {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const weeks = [];
      for (let w = 0; w < 6; w++) {
        const from = start.getTime() + w * 7 * 86400000;
        const inWeek = events.filter((e) => Date.parse(e.start) >= from && Date.parse(e.start) < from + 7 * 86400000);
        const row = element("div", "ufc-week");
        row.append(element("h5", "", `Week of ${new Date(from).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`), ...(inWeek.length ? inWeek.map(eventCard) : [element("p", "ufc-note", "No events")]));
        weeks.push(row);
      }
      area.replaceChildren(...weeks);
      return;
    }
    const grid = element("div", "ufc-month");
    const head = element("div", "ufc-month-head");
    const prev = element("button", "ufc-button is-small", "‹");
    const next = element("button", "ufc-button is-small", "›");
    prev.type = next.type = "button";
    prev.setAttribute("aria-label", "Previous month");
    next.setAttribute("aria-label", "Next month");
    prev.addEventListener("click", () => { month.setMonth(month.getMonth() - 1); draw(); });
    next.addEventListener("click", () => { month.setMonth(month.getMonth() + 1); draw(); });
    head.append(prev, element("strong", "", month.toLocaleDateString(undefined, { month: "long", year: "numeric" })), next);
    const days = element("div", "ufc-month-grid");
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach((d) => days.append(element("small", "ufc-dow", d)));
    const first = new Date(month);
    for (let i = 0; i < first.getDay(); i++) days.append(element("span", "ufc-day is-blank"));
    const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= length; d++) {
      const day = element("div", "ufc-day");
      day.append(element("b", "", String(d)));
      const onDay = events.filter((e) => { const t = new Date(Date.parse(e.start)); return t.getFullYear() === month.getFullYear() && t.getMonth() === month.getMonth() && t.getDate() === d; });
      onDay.forEach((e) => day.append(element("span", `ufc-day-event${/^UFC \d+/.test(e.name) ? " is-numbered" : ""}`, e.name.replace("UFC Fight Night", "UFC FN"))));
      if (onDay.length) day.classList.add("has-event");
      days.append(day);
    }
    grid.append(head, days);
    area.replaceChildren(grid);
  };
  for (const [id, label] of [["agenda", "Agenda"], ["week", "Week"], ["month", "Month"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.mode = id;
    button.addEventListener("click", () => { mode = id; draw(); });
    tabs.append(button);
  }
  draw();
}

function ufcDownload(name, text, type = "text/calendar") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- news ----------

async function ufcNewsView(body) {
  const index = await ufcIndex();
  body.replaceChildren(element("h3", "ufc-page-title", "UFC news"), ufcSkeleton(300));
  let data;
  try {
    data = await ufcEspn(`${ufcEspnSite}/news?limit=50`, 10 * 60 * 1000);
  } catch {
    return body.replaceChildren(element("h3", "ufc-page-title", "UFC news"), ufcEmpty("News is unavailable right now."));
  }
  const stories = typeof snArticles === "function" ? snArticles(data, "ufc") : [];
  const raw = new Map((data.articles || []).map((article) => [String(article.id), article]));
  const kinds = [...new Set(stories.map((s) => s.kind))];
  const tags = [...new Set(stories.flatMap((s) => s.tags))].slice(0, 10);
  let filter = "";
  const chips = element("div", "ufc-chip-list");
  const area = element("div", "ufc-news");
  const draw = () => {
    chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === filter)));
    const list = stories.filter((s) => !filter || s.kind === filter || s.tags.includes(filter));
    if (!list.length) return area.replaceChildren(ufcEmpty("No stories for this filter."));
    const lead = list.find((s) => s.image) || list[0];
    const rest = list.filter((s) => s !== lead);
    const grid = element("div", "ufc-news-grid");
    grid.append(ufcNewsStory(lead, raw, index, "lead"));
    const cards = element("div", "ufc-news-cards");
    rest.slice(0, 6).forEach((s) => cards.append(ufcNewsStory(s, raw, index, "card")));
    grid.append(cards);
    const more = element("ol", "ufc-news-list");
    rest.slice(6, 30).forEach((s) => { const li = element("li"); li.append(ufcNewsStory(s, raw, index, "line")); more.append(li); });
    area.replaceChildren(grid, more);
  };
  for (const [value, label] of [["", "All"], ...kinds.map((k) => [k, k]), ...tags.map((t) => [t, t])]) {
    const chip = element("button", "ufc-chip-button", label);
    chip.type = "button";
    chip.dataset.value = value;
    chip.addEventListener("click", () => { filter = value; draw(); });
    chips.append(chip);
  }
  const highlights = element("a", "ufc-button", "Official UFC highlights on YouTube ↗");
  highlights.href = "https://www.youtube.com/@UFC/videos";
  highlights.target = "_blank";
  highlights.rel = "noopener noreferrer";
  body.replaceChildren(element("h3", "ufc-page-title", "UFC news"), chips, area, highlights, ufcNote("Headlines, summaries and photos from ESPN, linked to the full stories. Stories tagged with a fighter link to their profile here."));
  draw();
}

/** A news story with links to the profiles of the fighters ESPN tagged in it. */
function ufcNewsStory(story, raw, index, variant) {
  const node = typeof snStory === "function" ? snStory(story, variant) : element("a", "", story.headline);
  const article = raw.get(story.id);
  const people = (article?.categories || []).filter((c) => c.type === "athlete").map((c) => index.list.find((f) => f.espn === String(c.athleteId || c.athlete?.id)) || null).filter(Boolean);
  if (people.length) {
    const tags = element("div", "ufc-news-people");
    people.slice(0, 4).forEach((f) => tags.append(ufcFighterLink(f, f.n, "ufc-tag")));
    node.append(tags);
  }
  return node;
}
