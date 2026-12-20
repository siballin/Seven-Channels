// Video Games hub: the database (every catalog game with filters, four views and pagination), game pages (overview,
// reception, my progress, technical, deals, achievements, soundtrack, credits, franchise, guides, media, players,
// speedruns, tools) with art-derived colours, and company, franchise and engine pages.

const gmDbSorts = [["popular", "Most popular"], ["critic", "Critic score"], ["rating", "Community rating"], ["newest", "Newest"], ["oldest", "Oldest"], ["name", "A–Z"], ["short", "Shortest"], ["long", "Longest"]];

gmViews.database = function database(route) {
  if (route.sub === "companies") return gmCompanyDirectory(route);
  if (route.sub === "franchises") return gmFranchiseDirectory(route);
  if (route.sub === "engines") return gmEngineDirectory(route);
  if (route.sub === "people") return gmPeopleDirectory(route);
  const params = gmParams(route.raw);
  const base = "#games/database";
  const page = element("div", "gm-database");
  page.append(element("h2", "gm-page-title", "Game database"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [index, facets, companies, engines] = await Promise.all([gdIndex(), gdFacets().catch(() => null), gdCompanies().catch(() => ({})), gdEngines().catch(() => ({}))]);
    const get = (k) => params.get(k) || "";
    const set = (k) => (v) => { params.set(k, v); params.delete("page"); gmSetParams(base, params); };
    const q = get("q");
    const lib = new Map(gdEntries().filter((e) => e.game?.id).map((e) => [e.game.id, e]));
    let list = index.games.filter((g) => {
      if (q && !gmMatch(q, g.name)) return false;
      if (get("type") === "main" && g.type) return false;
      if (get("type") && get("type") !== "main" && String(g.type) !== get("type")) return false;
      if (!get("type") && !q && [1, 2].includes(g.type)) return false; // DLC and expansions only when asked for or searched
      if (get("family") && !g.families.includes(get("family"))) return false;
      if (get("year") && String(g.year) !== get("year")) return false;
      if (get("decade") && !(g.year >= Number(get("decade")) && g.year < Number(get("decade")) + 10)) return false;
      if (get("upcoming") && !(g.year >= new Date().getFullYear() && !lib.has(g.id))) return false;
      const mine = lib.get(g.id);
      if (get("mine") === "any" && !mine) return false;
      if (get("mine") === "none" && mine) return false;
      if (get("mine") && !["any", "none"].includes(get("mine")) && (!mine || gdStatusOf(mine) !== get("mine"))) return false;
      if (facets) {
        const f = facets.map.get(g.id);
        if (!f && ["genre", "theme", "perspective", "mode", "engine", "developer", "publisher", "minCritic", "ttb", "keyword"].some((k) => get(k))) return false;
        if (f) {
          if (get("genre") && !f.genres.includes(get("genre"))) return false;
          if (get("theme") && !f.themes.includes(get("theme"))) return false;
          if (get("perspective") && !f.perspectives.includes(get("perspective"))) return false;
          if (get("mode") && !f.modes.includes(get("mode"))) return false;
          if (get("engine") && !f.engines.includes(Number(get("engine")))) return false;
          if (get("developer") && !f.developers.includes(Number(get("developer")))) return false;
          if (get("publisher") && !f.publishers.includes(Number(get("publisher")))) return false;
          if (get("keyword") && !f.keywords.includes(get("keyword"))) return false;
          if (get("minCritic") && !((f.critic || 0) >= Number(get("minCritic")))) return false;
          if (get("ttb") === "short" && !(f.ttb && f.ttb <= 10)) return false;
          if (get("ttb") === "mid" && !(f.ttb && f.ttb > 10 && f.ttb <= 30)) return false;
          if (get("ttb") === "long" && !(f.ttb && f.ttb > 30)) return false;
        }
      }
      if (get("franchise") && String(g.series) !== get("franchise")) return false;
      return true;
    });
    const fOf = (g) => facets?.map.get(g.id) || {};
    const sort = get("sort") || "popular";
    const cmp = {
      popular: (a, b) => (a.pop || 1e9) - (b.pop || 1e9), critic: (a, b) => (fOf(b).critic || 0) - (fOf(a).critic || 0), rating: (a, b) => (fOf(b).rating || 0) - (fOf(a).rating || 0),
      newest: (a, b) => (b.year || 0) - (a.year || 0), oldest: (a, b) => (a.year || 9999) - (b.year || 9999), name: (a, b) => a.name.localeCompare(b.name),
      short: (a, b) => (fOf(a).ttb || 1e9) - (fOf(b).ttb || 1e9), long: (a, b) => (fOf(b).ttb || 0) - (fOf(a).ttb || 0),
    }[sort];
    list = [...list].sort(cmp);
    const filters = element("form", "gm-filters");
    filters.addEventListener("submit", (e) => { e.preventDefault(); params.set("q", search.value.trim()); params.delete("page"); gmSetParams(base, params); });
    const search = element("input", "gm-input");
    search.type = "search";
    search.value = q;
    search.placeholder = "Filter by title";
    search.setAttribute("aria-label", "Filter by title");
    const years = [...new Set(index.games.map((g) => g.year).filter(Boolean))].sort((a, b) => b - a);
    const topCompanies = (key) => Object.entries(companies).filter(([, c]) => (c[key] || []).length >= 6).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, c]) => [id, c.name]);
    filters.append(search,
      gmSelect("Platform", Object.entries(gdFamilyLabels), get("family"), set("family")),
      gmSelect("Type", [["main", "Main games only"], ["1", "DLC"], ["2", "Expansions"], ["8", "Remakes"], ["9", "Remasters"], ["11", "Ports"]], get("type"), set("type")),
      ...(facets ? [gmSelect("Genre", facets.genres.slice().sort().map((g) => [g, g]), get("genre"), set("genre")),
        gmSelect("Theme", facets.themes.slice().sort().map((g) => [g, g]), get("theme"), set("theme")),
        gmSelect("Perspective", facets.perspectives.map((g) => [g, g]), get("perspective"), set("perspective")),
        gmSelect("Mode", facets.modes.map((g) => [g, g]), get("mode"), set("mode")),
        gmSelect("Developer", topCompanies("developed"), get("developer"), set("developer")),
        gmSelect("Publisher", topCompanies("published"), get("publisher"), set("publisher")),
        gmSelect("Engine", Object.entries(engines).filter(([, e]) => (e.games || []).length >= 3).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, e]) => [id, e.name]), get("engine"), set("engine")),
        gmSelect("Time to beat", [["short", "≤ 10 h"], ["mid", "10–30 h"], ["long", "30 h +"]], get("ttb"), set("ttb")),
        gmSelect("Critic score", [[90, "90+"], [80, "80+"], [70, "70+"]], get("minCritic"), set("minCritic"))] : []),
      gmSelect("Year", years.map((y) => [y, y]), get("year"), set("year")),
      gmSelect("Decade", [...new Set(years.map((y) => Math.floor(y / 10) * 10))].map((d) => [d, `${d}s`]), get("decade"), set("decade")),
      gmSelect("My library", [["any", "In my library"], ["none", "Not in my library"], ...gdStatuses], get("mine"), set("mine")),
      gmSelect("Sort", gmDbSorts, sort, set("sort"), { any: null }));
    const view = get("view") || gmLocal().dbView || "grid";
    const per = view === "table" ? 100 : 60;
    const pageNo = Math.max(1, Number(get("page")) || 1);
    const shown = list.slice((pageNo - 1) * per, pageNo * per);
    const summary = element("div", "gm-db-summary");
    summary.append(element("span", "", `${list.length.toLocaleString()} games`), gmChipRow([["grid", "Grid"], ["wall", "Poster wall"], ["list", "List"], ["table", "Table"]], view,
      (v) => { gmSaveLocal({ dbView: v }); params.set("view", v); gmSetParams(base, params); }, "View"));
    if ([...params].some(([k, v]) => v && !["sort", "view", "page"].includes(k))) summary.append(gmButton("Clear filters", () => gmSetParams(base, new URLSearchParams()), "gm-button is-quiet"));
    let results;
    if (view === "table") results = gmGameTable(shown, fOf);
    else if (view === "list") results = gmGameList(shown, fOf);
    else if (view === "wall") {
      results = element("div", "gm-wall");
      for (const g of shown) { const a = gmLink(gmGameHref(g), "", "gm-wall-item"); a.title = g.name; a.setAttribute("aria-label", g.name); a.append(gmCover(g)); results.append(a); }
    }
    else results = gmGrid(shown);
    const pager = element("div", "gm-pager");
    if (pageNo > 1) pager.append(gmButton("← Previous", () => { params.set("page", pageNo - 1); gmSetParams(base, params); }));
    pager.append(element("span", "", `Page ${pageNo} of ${Math.max(1, Math.ceil(list.length / per))}`));
    if (pageNo * per < list.length) pager.append(gmButton("Next →", () => { params.set("page", pageNo + 1); gmSetParams(base, params); }));
    return [filters, summary, shown.length ? results : gmEmpty("No games match these filters."), pager,
      gmNote(`IGDB's catalog of rated or anticipated games (${index.games.length.toLocaleString()}). ${facets ? "" : "Genre, developer and engine filters appear once the catalog's filter data is built."}`)];
  }, { height: 480 });
  return page;
};

function gmGameList(games, fOf) {
  const box = element("div", "gm-media-list");
  for (const g of games) {
    const f = fOf(g);
    const row = element("div", "gm-media-row");
    const link = gmLink(gmGameHref(g), "", "gm-media-row-link");
    const text = element("span");
    text.append(element("strong", "", g.name), element("small", "", [gmSub(g), (f.genres || []).slice(0, 3).join(", "), f.ttb ? `~${gmHours(f.ttb)} main (IGDB)` : ""].filter(Boolean).join(" · ")));
    link.append(gmCover(g, "gm-cover is-small"), text, element("b", "gm-score", f.critic ? String(Math.round(f.critic)) : "—"));
    row.append(link, gmStatusControl({ ...g, released: g.year ? String(g.year) : "" }));
    box.append(row);
  }
  return box;
}

function gmGameTable(games, fOf) {
  const wrap = element("div", "gm-table-wrap");
  const table = element("table", "gm-table");
  table.createTHead().append(element("tr"));
  for (const h of ["Game", "Year", "Platforms", "Genres", "Critic (IGDB)", "Community (IGDB)", "Main story", "Mine"]) table.tHead.rows[0].append(element("th", "", h));
  const body = table.createTBody();
  for (const g of games) {
    const f = fOf(g);
    const tr = body.insertRow();
    const name = element("td");
    name.append(gmLink(gmGameHref(g), g.name));
    const mine = gdEntry(g.id);
    tr.append(name, element("td", "", String(g.year || "")), element("td", "", g.families.map((x) => gdFamilyLabels[x]).join(", ")), element("td", "", (f.genres || []).slice(0, 2).join(", ")),
      element("td", "", f.critic ? String(Math.round(f.critic)) : "—"), element("td", "", f.rating ? String(Math.round(f.rating)) : "—"), element("td", "", f.ttb ? gmHours(f.ttb) : "—"),
      element("td", "", mine ? gdStatusLabels[gdStatusOf(mine)] : ""));
  }
  wrap.append(table);
  return wrap;
}

// ---------- game page ----------

const gmGameTabs = [["", "Overview"], ["reception", "Reception"], ["progress", "My progress"], ["tech", "Technical"], ["deals", "Deals"], ["achievements", "Achievements"],
  ["soundtrack", "Soundtrack"], ["credits", "Credits"], ["franchise", "Franchise"], ["guides", "Guides"], ["media", "Media"], ["players", "Players"], ["speedruns", "Speedruns"], ["tools", "Tools"]];

gmViews.game = function gamePage(route) {
  const page = element("div", "gm-game-page");
  gmAsync(page, async () => {
    const id = Number(route.id);
    const [detail, index] = await Promise.all([gdDetail(id), gdIndex().catch(() => null)]);
    if (!detail) return gmEmpty("This game isn't in the catalog.", gmExternal(`https://www.igdb.com/search?q=${id}`, "Search IGDB", "gm-button"));
    const row = index?.byId.get(id) || {};
    const game = { ...row, ...detail, id, families: detail.families || row.families || [] };
    gmRemember({ href: gmGameHref(game), title: game.name, kind: gdTypeLabels[game.type] || "Game" });
    gmApplyTint(page, game);
    const tabs = element("nav", "gm-tabs");
    tabs.setAttribute("aria-label", "Game pages");
    for (const [key, label] of gmGameTabs) {
      const link = gmLink(`#games/game/${id}${key ? `/${key}` : ""}`, label, "gm-tab");
      if ((route.tab || "") === key) link.setAttribute("aria-current", "page");
      tabs.append(link);
    }
    const body = element("div", "gm-game-body");
    const views = { "": gmGameOverview, reception: gmGameReception, progress: gmGameProgress, tech: gmGameTech, deals: gmGameDeals, achievements: gmGameAchievements, soundtrack: gmGameSoundtrack,
      credits: gmGameCredits, franchise: gmGameFranchise, guides: gmGameGuides, media: gmGameMedia, players: gmGamePlayers, speedruns: gmGameSpeedruns, tools: gmGameTools };
    const render = views[route.tab || ""] || gmGameOverview;
    body.append(render(game, index));
    return [gmGameHero(game), tabs, body];
  }, { height: 480, failText: "This game couldn't be loaded." });
  return page;
};

function gmGameHero(game) {
  const hero = element("section", "gm-game-hero");
  const art = game.artworks?.[0] || game.screenshots?.[0];
  if (art) hero.style.setProperty("--gm-art", `url("${gdImg(art, "t_1080p")}")`);
  const text = element("div", "gm-game-text");
  text.append(element("span", "gm-kicker", [gdTypeLabels[game.type] || "Game", game.released ? gmDate(game.released) : "", (game.genres || []).slice(0, 3).join(" · ")].filter(Boolean).join(" · ")));
  text.append(element("h2", "gm-game-title", game.name));
  if (game.alt?.length) text.append(element("p", "gm-game-alt", `Also known as ${game.alt.slice(0, 4).join(" · ")}`));
  const facts = element("div", "gm-game-facts");
  const fact = (label, value) => { if (value) { const f = element("span"); f.append(element("small", "", label), element("b", "", String(value))); facts.append(f); } };
  fact("Critics (IGDB)", Number.isFinite(game.criticScore) ? `${game.criticScore} · ${game.criticCount} reviews` : "");
  fact("Community (IGDB)", Number.isFinite(game.rating) ? `${game.rating} · ${game.ratingCount} ratings` : "");
  fact("Main story", game.timeToBeat?.main ? `${gmHours(game.timeToBeat.main)} (IGDB players)` : "");
  fact("Platforms", (game.platforms || []).slice(0, 6).join(", "));
  text.append(facts);
  const by = element("p", "gm-game-by");
  const devs = (game.companies || []).filter((c) => c[2].includes("d"));
  const pubs = (game.companies || []).filter((c) => c[2].includes("p") && !c[2].includes("d"));
  if (devs.length) { by.append("By "); devs.slice(0, 3).forEach(([cid, name], i) => { if (i) by.append(", "); by.append(gmLink(`#games/company/${cid}`, name)); }); }
  else if (game.developers?.length) by.append(`By ${game.developers.join(", ")}`);
  if (pubs.length) { by.append(" · published by "); pubs.slice(0, 2).forEach(([cid, name], i) => { if (i) by.append(", "); by.append(gmLink(`#games/company/${cid}`, name)); }); }
  if (by.childNodes.length) text.append(by);
  const actions = element("div", "gm-game-actions");
  const entry = gdEntry(game.id);
  actions.append(gmStatusControl(game, { onChange: gmRefresh }), gmFavButton({ key: `game:${game.id}`, kind: "game", title: game.name, href: gmGameHref(game), image: game.cover }));
  if (entry) actions.append(gmRatingSelect(entry.rating, (r) => { gdUpdate(entry, { rating: r }); }), gmQuickSession(entry));
  actions.append(gmButton("Send to Creator Studio", () => {
    if (typeof creatorStudioAddIdea !== "function") return;
    creatorStudioAddIdea({ title: `${game.name} — video idea`, category: "Gaming", description: `${(game.genres || []).join(", ")}. IGDB: ${game.url || ""}`, platform: "youtube" });
    actions.append(element("small", "gm-muted", "Added to Creator Studio ideas."));
  }, "gm-button is-quiet"));
  text.append(actions);
  hero.append(gmCover(game, "gm-cover is-hero"), text);
  return hero;
}

function gmRatingSelect(current, onPick, label = "Your rating") {
  const select = element("select", "gm-select is-rating");
  select.setAttribute("aria-label", label);
  for (const v of ["", 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) {
    const o = element("option", "", v ? `${v}/10` : "Rate…");
    o.value = String(v);
    o.selected = Number(current) === Number(v) || (!current && v === "");
    select.append(o);
  }
  select.addEventListener("change", () => onPick(Number(select.value) || null));
  return select;
}

function gmTwoCol(main, side) {
  const grid = element("div", "gm-two-col");
  const m = element("div", "gm-col-main"); m.append(...main.filter(Boolean));
  const s = element("aside", "gm-col-side"); s.append(...side.filter(Boolean));
  grid.append(m, s);
  return grid;
}

function gmGameOverview(game, index) {
  const about = gmCard("About");
  if (game.summary) about.append(element("p", "gm-prose", game.summary));
  if (game.storyline) about.append(element("h4", "gm-subhead", "Story"), gmSpoilerText(game.storyline, game.id, "Story synopsis"));
  if (!game.summary && !game.storyline) about.append(gmEmpty("IGDB has no description."));
  const tags = gmCard("Gameplay");
  const chips = element("div", "gm-chips");
  for (const g of game.genres || []) chips.append(gmLink(`#games/database?genre=${encodeURIComponent(g)}`, g, "gm-chip is-genre"));
  for (const t of game.themes || []) chips.append(gmLink(`#games/database?theme=${encodeURIComponent(t)}`, t, "gm-chip"));
  for (const p of game.perspectives || []) chips.append(gmLink(`#games/database?perspective=${encodeURIComponent(p)}`, p, "gm-chip"));
  for (const m of game.modes || []) chips.append(gmLink(`#games/database?mode=${encodeURIComponent(m)}`, m, "gm-chip"));
  tags.append(chips);
  if (game.keywords?.length) tags.append(element("p", "gm-muted", `Keywords: ${game.keywords.join(", ")}`));
  if (game.multiplayer) {
    const m = game.multiplayer;
    tags.append(element("p", "gm-muted", ["Multiplayer:", m.onlineMax ? `online up to ${m.onlineMax}` : "", m.localMax ? `local up to ${m.localMax}` : "", m.onlineCoopMax ? `online co-op ${m.onlineCoopMax}` : "",
      m.localCoopMax ? `local co-op ${m.localCoopMax}` : "", m.campaignCoop ? "campaign co-op" : "", m.splitscreen ? "split screen" : ""].filter(Boolean).join(" ")));
  }
  const media = game.videos?.length || game.video ? gmCard("Trailer") : null;
  if (media) { const v = game.videos?.[0] || [game.video, "Trailer"]; media.append(gmTrailer(v[0], `${game.name} — ${v[1] || "trailer"}`)); }
  const shots = (game.screenshots || []).length ? gmCard("Screenshots", { more: `#games/game/${game.id}/media`, moreText: "Media" }) : null;
  if (shots) { const strip = element("div", "gm-shot-strip"); (game.screenshots || []).slice(0, 4).forEach((s) => { const img = document.createElement("img"); img.src = gdImg(s, "t_screenshot_med"); img.alt = `${game.name} screenshot`; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; strip.append(img); }); shots.append(strip); }
  const related = gmCard("Related", { more: `#games/game/${game.id}/franchise`, moreText: "Franchise" });
  gmAsync(related, async () => {
    const ids = [...(game.dlcs || []), ...(game.expansions || []), ...(game.standalone || []), ...(game.remakes || []), ...(game.remasters || []), ...(game.parent ? [game.parent] : []), ...(game.similar || [])];
    const rows = ids.map((i) => index?.byId.get(i)).filter(Boolean);
    const label = (g) => (game.parent === g.id ? "Base game" : (game.dlcs || []).includes(g.id) ? "DLC" : (game.expansions || []).includes(g.id) ? "Expansion" : (game.remakes || []).includes(g.id) ? "Remake"
      : (game.remasters || []).includes(g.id) ? "Remaster" : "Similar (IGDB)");
    return rows.length ? gmShelf(rows, { note: label }) : gmEmpty("No related games in the catalog.");
  }, { height: 200 });
  const facts = gmCard("Details");
  const dl = element("dl", "gm-facts");
  const add = (k, v) => { if (v && (!(v instanceof Array) || v.length)) { dl.append(element("dt", "", k)); const dd = element("dd"); v instanceof Node ? dd.append(v) : dd.append(String(v)); dl.append(dd); } };
  const engineLinks = element("span");
  (game.engines || []).forEach(([eid, name], i) => { if (i) engineLinks.append(", "); engineLinks.append(gmLink(`#games/engine/${eid}`, name)); });
  add("Engine", game.engines?.length ? engineLinks : "");
  const series = element("span");
  [...(game.franchises || []), ...(game.collections || [])].filter((x, i, a) => a.findIndex((y) => y[0] === x[0]) === i).forEach(([fid, name], i) => { if (i) series.append(", "); series.append(gmLink(`#games/franchise/${fid}`, name)); });
  add("Series", series.childNodes.length ? series : "");
  add("Age ratings", (game.ages || []).map(([o, r]) => `${o} ${r}`).join(" · "));
  add("Languages", (game.languages || []).length ? `${game.languages.length} (${game.languages.filter(([, k]) => k.includes("a")).length} with audio)` : "");
  add("Release dates", (game.releases || []).slice(0, 6).map(([p, d, human, region]) => `${p}: ${d ? gmDate(d) : human}${region && region !== "worldwide" ? ` (${region})` : ""}`).join(" · "));
  facts.append(dl.children.length ? dl : gmEmpty("No extra details in IGDB."));
  const stores = gmCard("Where to get it");
  const list = element("div", "gm-link-list");
  for (const [name, url] of Object.entries(game.stores || {})) list.append(gmExternal(url, name, "gm-link-pill"));
  if (game.url) list.append(gmExternal(game.url, "IGDB", "gm-link-pill"));
  if (game.steam) list.append(gmExternal(`https://www.protondb.com/app/${game.steam}`, "ProtonDB", "gm-link-pill"), gmExternal(`https://steamdb.info/app/${game.steam}/`, "SteamDB", "gm-link-pill"));
  stores.append(list, gmLink(`#games/game/${game.id}/deals`, "Compare prices →", "gm-mini-link"));
  const cross = gmCard("Across Seven Channels");
  gmAsync(cross, () => gmCrossLinks(game), { height: 60 });
  return gmTwoCol([about, media, shots, tags, related], [stores, facts, cross, gmLibraryCard(game)]);
}

async function gmCrossLinks(game) {
  const cw = await gdCrosswalk().catch(() => null);
  const row = cw?.games?.[String(game.id)];
  const list = element("div", "gm-link-list");
  for (const a of row?.adaptations || []) {
    if (a.anilist) list.append(gmLink(`#anime/title/${a.anilist}`, `${a.dir === "from" ? "Anime adaptation" : "Based on anime"}: ${a.title}`, "gm-link-pill is-internal"));
    if (a.tmdb) list.append(gmLink(`#movies/movie/${a.tmdb}`, `${a.dir === "from" ? "Film adaptation" : "Based on film"}: ${a.title}`, "gm-link-pill is-internal"));
    if (a.tmdbtv) list.append(gmLink(`#movies/show/${a.tmdbtv}`, `${a.dir === "from" ? "Series adaptation" : "Based on series"}: ${a.title}`, "gm-link-pill is-internal"));
  }
  if (row?.soundtracks?.length) list.append(gmLink(`#games/game/${game.id}/soundtrack`, "Soundtrack (MusicBrainz)", "gm-link-pill is-internal"));
  if ((game.genres || []).includes("Racing")) list.append(gmLink(`#games/racing?game=${game.id}`, "Sim Racing Lab", "gm-link-pill is-internal"));
  if ((game.genres || []).includes("Sport")) list.append(gmLink("#sports", "Sports channel", "gm-link-pill is-internal"));
  list.append(gmLink(`#live?q=${encodeURIComponent(game.name)}`, "Events (Live Events)", "gm-link-pill is-internal"));
  if (row?.qid) list.append(gmExternal(`https://www.wikidata.org/wiki/${row.qid}`, "Wikidata", "gm-link-pill"));
  return list;
}

/** Ownership details for this game (format, platform, purchase, priority, difficulty). */
function gmLibraryCard(game) {
  const card = gmCard("My copy", { kicker: "Library" });
  const entry = gdEntry(game.id);
  if (!entry) { card.append(gmEmpty("Add the game to your library to track ownership, purchases and progress.")); return card; }
  const lib = gdLib(game.id) || {};
  const save = (patch) => gdPutLib(game.id, patch);
  const form = element("div", "gm-form-grid");
  form.append(
    gmSelect("Format", [["digital", "Digital"], ["physical", "Physical"], ["subscription", "Subscription"], ["none", "Not owned"]], lib.format, (v) => save({ format: v, owned: v === "digital" || v === "physical" })),
    gmInput("Platform", entry.platform, { placeholder: "PS5, PC…", onChange: (v) => gdUpdate(entry, { platform: v.slice(0, 40) }) }),
    gmInput("Purchased", lib.purchased, { type: "date", onChange: (v) => save({ purchased: v }) }),
    gmInput("Price paid", lib.price, { type: "number", step: "0.01", min: "0", onChange: (v) => save({ price: v === "" ? null : Number(v) }) }),
    gmSelect("Priority", [["high", "High"], ["medium", "Medium"], ["low", "Low"]], lib.priority, (v) => save({ priority: v })),
    gmInput("Difficulty", lib.difficulty, { placeholder: "Normal, Critical…", onChange: (v) => save({ difficulty: v.slice(0, 40) }) }),
    gmInput("Hours (recorded)", entry.hours ?? "", { type: "number", step: "0.1", min: "0", onChange: (v) => gdUpdate(entry, { hours: v === "" ? null : Number(v) }) }),
    gmInput("Price target", lib.target, { type: "number", step: "0.01", min: "0", onChange: (v) => save({ target: v === "" ? null : Number(v) }) }));
  card.append(form, gmNote("Hours are what you record (or Steam's play time); estimates from IGDB are shown separately."));
  return card;
}

function gmGameReception(game) {
  const box = element("div", "gm-two-col is-even");
  const scores = gmCard("Ratings", { kicker: "Each source on its own scale" });
  const row = element("div", "gm-stat-row");
  row.append(gmStat(Number.isFinite(game.criticScore) ? game.criticScore : "—", "Critic average (IGDB, 0–100)", game.criticCount ? `${game.criticCount} critic reviews` : "no critic data"),
    gmStat(Number.isFinite(game.rating) ? game.rating : "—", "Community (IGDB, 0–100)", game.ratingCount ? `${game.ratingCount} ratings` : ""));
  const entry = gdEntry(game.id);
  row.append(gmStat(entry?.rating ? `${entry.rating}/10` : "—", "Your rating (1–10)"));
  scores.append(row, gmNote("IGDB's critic score aggregates published reviews; Metacritic and OpenCritic don't offer free APIs, so they're linked rather than shown."),
    gmExternal(`https://www.metacritic.com/search/${encodeURIComponent(game.name)}/`, "Metacritic", "gm-mini-link"), " · ", gmExternal(`https://opencritic.com/search?q=${encodeURIComponent(game.name)}`, "OpenCritic", "gm-mini-link"));
  box.append(scores, gmReviewCard(game));
  const players = gmCard("Steam activity", { more: `#games/game/${game.id}/players`, moreText: "Chart" });
  gmAsync(players, async () => {
    if (!game.steam) return gmEmpty("No Steam version linked.");
    const s = gdPlayerSummary((await gdPlayers())[String(game.steam)] || []);
    return s ? [element("p", "", `${s.latest.toLocaleString()} playing on Steam (${gmDate(s.latestDay)}), peak ${s.peak.toLocaleString()} in our ${s.days}-day history.`), gmNote("Steam only — not the total across platforms.")] : gmEmpty("Not tracked yet.");
  }, { height: 60 });
  box.append(players);
  return box;
}

/** Your review with optional category ratings, a configurable scale and a spoiler flag. */
function gmReviewCard(game) {
  const card = gmCard("Your review", { kicker: "Private to you", more: "#games/library/journal", moreText: "Journal" });
  const id = `r:${game.id}`;
  const review = gamesLibGetState().reviews.find((r) => r.id === id) || {};
  const cats = [["story", "Story"], ["gameplay", "Gameplay"], ["combat", "Combat"], ["graphics", "Graphics"], ["art", "Art direction"], ["soundtrack", "Soundtrack"], ["world", "World design"],
    ["characters", "Characters"], ["performance", "Performance"], ["replay", "Replayability"], ["enjoyment", "Enjoyment"]];
  const scale = review.scale || gmLocal().reviewScale || 10;
  const form = element("form", "gm-review-form");
  const scaleSel = gmSelect("Scale", [[5, "5 stars"], [10, "1–10"], [100, "1–100"]], scale, (v) => { gmSaveLocal({ reviewScale: Number(v) }); card.replaceWith(gmReviewCard(game)); }, { any: null });
  const grid = element("div", "gm-form-grid");
  const inputs = {};
  for (const [key, label] of cats) {
    const field = gmInput(label, review.scores?.[key] ?? "", { type: "number", min: "1", step: scale === 5 ? "0.5" : "1" });
    field.input.max = String(scale);
    inputs[key] = field.input;
    grid.append(field);
  }
  const text = element("textarea", "gm-input");
  text.rows = 4;
  text.value = review.text || "";
  text.placeholder = "What stood out?";
  text.setAttribute("aria-label", "Review text");
  const spoiler = element("label", "gm-check");
  const box = element("input");
  box.type = "checkbox";
  box.checked = Boolean(review.spoiler);
  spoiler.append(box, " Contains spoilers");
  const save = element("button", "gm-button is-primary", review.text ? "Update review" : "Save review");
  save.type = "submit";
  const status = element("small", "gm-muted", review.updatedAt ? `Saved ${gmDate(review.updatedAt)}` : "");
  form.append(scaleSel, grid, text, spoiler, save, status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const scores = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, Number(i.value)]).filter(([, v]) => v > 0 && v <= scale));
    gamesLibPut("reviews", { id, game: game.id, title: game.name, cover: game.cover || "", text: text.value.trim().slice(0, 10000), spoiler: box.checked, scale, scores, at: review.at || new Date().toISOString() });
    status.textContent = "Saved.";
  });
  card.append(form);
  if (review.text) card.append(gmButton("Share card (PNG)", () => gmReviewImage(game, { ...review }), "gm-button is-quiet"));
  return card;
}

/** A shareable review card drawn on a canvas with IGDB cover art (falls back to text if the image can't be used). */
function gmReviewImage(game, review) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200; canvas.height = 630;
  const ctx = canvas.getContext("2d");
  const finish = (withArt) => {
    ctx.fillStyle = "rgba(10,10,20,.82)";
    ctx.fillRect(0, 0, 1200, 630);
    if (withArt) ctx.drawImage(withArt, 60, 60, 340, 510);
    ctx.fillStyle = "#fff";
    ctx.font = "800 54px Unbounded, system-ui, sans-serif";
    ctx.fillText(game.name.slice(0, 26), 440, 140);
    ctx.font = "600 30px Manrope, system-ui, sans-serif";
    const overall = review.scores?.enjoyment || gdEntry(game.id)?.rating;
    ctx.fillText(overall ? `My rating: ${overall}/${review.scale || 10}` : "My review", 440, 200);
    const words = (review.spoiler ? "Review contains spoilers — read it in Seven Channels." : review.text || "").split(/\s+/);
    let line = "", y = 270;
    ctx.font = "500 28px Manrope, system-ui, sans-serif";
    for (const w of words) { if (ctx.measureText(`${line} ${w}`).width > 680) { ctx.fillText(line, 440, y); y += 40; line = w; if (y > 540) break; } else line = line ? `${line} ${w}` : w; }
    if (y <= 540) ctx.fillText(line, 440, y);
    ctx.font = "600 22px Manrope, system-ui, sans-serif";
    ctx.fillText("Seven Channels · art via IGDB", 440, 590);
    canvas.toBlob((blob) => { if (blob) { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${gdFold(game.name).replace(/ /g, "-")}-review.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); } });
  };
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => { try { ctx.drawImage(img, -200, -200, 1600, 1100); finish(img); } catch { finish(null); } };
  img.onerror = () => finish(null);
  img.src = gdImg(game.cover, "t_cover_big");
}

function gmGameMedia(game) {
  const box = element("div", "gm-media-page");
  const videos = game.videos || (game.video ? [[game.video, "Trailer"]] : []);
  if (videos.length) {
    const card = gmCard("Videos", { kicker: "Official, via IGDB" });
    const grid = element("div", "gm-trailer-grid");
    for (const [vid, name] of videos) { const item = element("div", "gm-trailer-item"); item.append(gmTrailer(vid, `${game.name} — ${name}`), element("small", "", name || "Video")); grid.append(item); }
    card.append(grid);
    box.append(card);
  }
  const art = [...(game.artworks || []).map((a) => ["Artwork", a]), ...(game.screenshots || []).map((s) => ["Screenshot", s])];
  const card = gmCard("Artwork & screenshots", { kicker: "IGDB" });
  if (!art.length) card.append(gmEmpty("No images on IGDB."));
  else {
    const grid = element("div", "gm-masonry");
    const blur = gmSpoilerSettings(game.id).blurShots;
    for (const [kind, image] of art) {
      const a = gmExternal(gdImg(image, "t_1080p"), "", `gm-masonry-item${blur ? " is-blurred" : ""}`);
      const img = document.createElement("img");
      img.src = gdImg(image, "t_screenshot_big");
      img.alt = `${game.name} ${kind.toLowerCase()}`;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      a.append(img);
      grid.append(a);
    }
    card.append(grid);
  }
  box.append(card);
  return box;
}

// ---------- companies, franchises, engines ----------

function gmCompanyDirectory(route) {
  const params = gmParams(route.raw);
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Companies"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [companies, index] = await Promise.all([gdCompanies(), gdIndex()]);
    const role = params.get("role") || "developed";
    const q = params.get("q") || "";
    let list = Object.entries(companies).filter(([, c]) => (c[role] || []).length).filter(([, c]) => !q || gmMatch(q, c.name)).sort((a, b) => b[1][role].length - a[1][role].length);
    const form = element("form", "gm-filters");
    const input = element("input", "gm-input");
    input.type = "search"; input.value = q; input.placeholder = "Company name"; input.setAttribute("aria-label", "Filter companies");
    form.append(input, gmChipRow([["developed", "Developers"], ["published", "Publishers"]], role, (v) => { params.set("role", v); gmSetParams("#games/database/companies", params); }, "Role"));
    form.addEventListener("submit", (e) => { e.preventDefault(); params.set("q", input.value.trim()); gmSetParams("#games/database/companies", params); });
    const grid = element("div", "gm-company-grid");
    for (const [id, c] of list.slice(0, 200)) {
      const card = gmLink(`#games/company/${id}`, "", "gm-company-card");
      if (c.logo) { const img = document.createElement("img"); img.src = gdImg(c.logo, "t_logo_med"); img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; card.append(img); }
      else card.append(element("span", "gm-company-mark", c.name.slice(0, 2)));
      const games = c[role].slice(-3).map((g) => index.byId.get(g)?.name).filter(Boolean);
      card.append(element("strong", "", c.name), element("small", "", `${c[role].length} ${role === "developed" ? "developed" : "published"} · ${games.join(", ")}`));
      grid.append(card);
    }
    return [form, grid, gmNote("Roles are IGDB's: developer, publisher, porting and supporting studio are kept apart.")];
  }, { height: 400 });
  return page;
}

gmViews.company = function companyPage(route) {
  const page = element("div", "gm-entity-page");
  gmAsync(page, async () => {
    const [companies, index] = await Promise.all([gdCompanies(), gdIndex()]);
    const c = companies[route.id];
    if (!c) return gmEmpty("This company isn't in the catalog.");
    gmRemember({ href: `#games/company/${route.id}`, title: c.name, kind: "Company" });
    const head = element("div", "gm-entity-head");
    if (c.logo) { const img = document.createElement("img"); img.src = gdImg(c.logo, "t_logo_med"); img.alt = ""; img.className = "gm-entity-logo"; img.referrerPolicy = "no-referrer"; head.append(img); }
    const text = element("div");
    text.append(element("span", "gm-kicker", [c.developed?.length ? "Developer" : "", c.published?.length ? "Publisher" : ""].filter(Boolean).join(" & ") || "Company"), element("h2", "gm-page-title", c.name));
    const facts = [c.founded ? `Founded ${gmDate(c.founded)}` : "", c.status, c.parent ? "" : ""].filter(Boolean);
    if (facts.length) text.append(element("p", "gm-muted", facts.join(" · ")));
    const rel = element("p", "gm-muted");
    if (c.parent) rel.append("Parent: ", gmLink(`#games/company/${c.parent[0]}`, c.parent[1] || "parent company"));
    if (c.renamedTo) { if (rel.childNodes.length) rel.append(" · "); rel.append("Now: ", gmLink(`#games/company/${c.renamedTo[0]}`, c.renamedTo[1])); }
    if (rel.childNodes.length) text.append(rel);
    const links = element("div", "gm-link-list");
    if (c.site) links.append(gmExternal(c.site, "Website", "gm-link-pill"));
    text.append(links);
    head.append(text, gmFavButton({ key: `company:${route.id}`, kind: "company", title: c.name, href: `#games/company/${route.id}` }));
    const nodes = [head];
    if (c.about) { const about = gmCard("About"); about.append(element("p", "gm-prose", c.about)); nodes.push(about); }
    const dev = (c.developed || []).map((g) => index.byId.get(g)).filter(Boolean);
    const pub = (c.published || []).map((g) => index.byId.get(g)).filter(Boolean);
    const stats = element("div", "gm-stat-row");
    const years = [...dev, ...pub].map((g) => g.year).filter(Boolean);
    stats.append(gmStat(dev.length, "developed"), gmStat(pub.length, "published"), gmStat(years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "—", "active (catalog)"),
      gmStat(gdEntries().filter((e) => [...(c.developed || []), ...(c.published || [])].includes(e.game?.id)).length, "in your library"));
    nodes.push(stats);
    const byYear = new Map();
    for (const g of dev) if (g.year) byYear.set(g.year, (byYear.get(g.year) || 0) + 1);
    if (byYear.size > 2) { const card = gmCard("Output by year", { kicker: "Developed games in the catalog" }); card.append(gmBars([...byYear].sort((a, b) => a[0] - b[0]).map(([y, n]) => [String(y), n]))); nodes.push(card); }
    if (c.subsidiaries?.length) {
      const card = gmCard("Subsidiaries", { kicker: "IGDB parent links" });
      const list = element("div", "gm-link-list");
      for (const sid of c.subsidiaries) list.append(gmLink(`#games/company/${sid}`, companies[sid]?.name || `Company ${sid}`, "gm-link-pill"));
      card.append(list);
      nodes.push(card);
    }
    if (dev.length) { const card = gmCard(`Developed (${dev.length})`); card.append(gmGrid([...dev].reverse())); nodes.push(card); }
    if (pub.length) { const card = gmCard(`Published (${pub.length})`); card.append(gmShelf([...pub].reverse().slice(0, 40))); nodes.push(card); }
    // Engines used and franchises worked on, from the developed games' details.
    const details = await gdDetails(dev.slice(-40).map((g) => g.id));
    const engines = new Map(), series = new Map();
    for (const d of details.values()) { for (const [eid, name] of d.engines || []) engines.set(eid, name); for (const [fid, name] of d.franchises || []) series.set(fid, name); }
    if (engines.size || series.size) {
      const card = gmCard("Engines & franchises", { kicker: "From its recent games" });
      const list = element("div", "gm-link-list");
      for (const [eid, name] of engines) list.append(gmLink(`#games/engine/${eid}`, `⚙ ${name}`, "gm-link-pill"));
      for (const [fid, name] of series) list.append(gmLink(`#games/franchise/${fid}`, `🗂 ${name}`, "gm-link-pill"));
      card.append(list);
      nodes.push(card);
    }
    nodes.push(gmNote("Company data from IGDB. Acquisitions and ownership changes appear through IGDB's parent and renamed-company links."));
    return nodes;
  }, { height: 400 });
  return page;
};

function gmFranchiseDirectory() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Franchises & series"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [franchises, index] = await Promise.all([gdFranchises(), gdIndex()]);
    const done = new Set(gdEntries().filter((e) => ["completed", "hundred"].includes(gdStatusOf(e))).map((e) => e.game?.id));
    const grid = element("div", "gm-franchise-grid");
    for (const f of franchises.slice(0, 240)) {
      const games = f.games.map((g) => index.byId.get(g)).filter(Boolean);
      const lead = games.find((g) => g.cover) || games[0];
      const completed = f.games.filter((g) => done.has(g)).length;
      const card = gmLink(`#games/franchise/${f.id}`, "", "gm-franchise-card");
      if (lead) card.append(gmCover(lead, "gm-cover is-small"));
      const text = element("span");
      text.append(element("strong", "", f.name), element("small", "", `${games.length} games${completed ? ` · ${completed} completed` : ""}`));
      const bar = element("span", "gm-progress");
      bar.style.setProperty("--p", String(games.length ? completed / games.length : 0));
      text.append(bar);
      card.append(text);
      grid.append(card);
    }
    return franchises.length ? grid : gmEmpty("No franchise data yet.");
  }, { height: 400 });
  return page;
}

gmViews.franchise = function franchisePage(route) {
  const page = element("div", "gm-entity-page");
  gmAsync(page, async () => {
    const [franchises, index, curated] = await Promise.all([gdFranchises(), gdIndex(), gdLoad("data/games-curated/play-orders.json").then((d) => d.orders || []).catch(() => [])]);
    const f = franchises.find((x) => String(x.id) === String(route.id));
    if (!f) return gmEmpty("This franchise isn't in the catalog.");
    gmRemember({ href: `#games/franchise/${f.id}`, title: f.name, kind: "Franchise" });
    const details = await gdDetails(f.games);
    const games = f.games.map((id) => ({ ...(index.byId.get(id) || {}), ...(details.get(id) || {}), id })).filter((g) => g.name);
    return [element("span", "gm-kicker", "Franchise"), element("h2", "gm-page-title", f.name), gmFranchiseExplorer(games, curated.find((c) => String(c.franchise) === String(f.id)), f.id)];
  }, { height: 400 });
  return page;
};

function gmFranchiseExplorer(games, curated, currentId = null) {
  const box = element("div", "gm-franchise");
  const done = new Map(gdEntries().filter((e) => ["completed", "hundred"].includes(gdStatusOf(e))).map((e) => [e.game?.id, e.finished || "9999"]));
  const main = games.filter((g) => !g.type || [0, 8, 9, 10].includes(g.type));
  const completed = main.filter((g) => done.has(g.id)).length;
  const row = element("div", "gm-stat-row");
  row.append(gmRing(main.length ? completed / main.length : 0, "of main games completed"), gmStat(main.length, "main games"), gmStat(games.length - main.length, "DLC, expansions & ports"),
    gmStat(`${Math.round(main.reduce((a, g) => a + (g.timeToBeat?.main || 0), 0))} h`, "main stories (IGDB estimates)"));
  const modes = [["release", "Release order"], ["main", "Main games"], ["platform", "On a platform"], ["personal", "My completion order"], ...(curated ? [["curated", "Recommended (cited)"]] : [])];
  let mode = "release", family = "pc";
  const list = element("ol", "gm-timeline");
  const note = gmNote("");
  const draw = () => {
    list.replaceChildren();
    let order = mode === "curated" ? curated.order.map((id) => games.find((g) => g.id === id)).filter(Boolean) : gdFranchiseOrder(games, mode, { family, completedOn: done });
    note.textContent = { release: "By IGDB release date.", main: "Main games, remakes and remasters by release date; DLC and ports left out.", platform: `Games released on ${gdFamilyLabels[family]}.`,
      personal: "The order you completed them in.", curated: curated ? `Recommended order from ${curated.source}${curated.url ? ` (${curated.url})` : ""}. Recommended orders are subjective.` : "" }[mode];
    if (!order.length) list.append(element("li", "gm-muted", "Nothing for this order."));
    for (const g of order) {
      const li = element("li", `gm-timeline-item${g.id === currentId ? " is-current" : ""}${done.has(g.id) ? " is-done" : ""}`);
      const link = gmLink(gmGameHref(g), "", "gm-timeline-link");
      link.append(gmCover(g, "gm-cover is-tiny"));
      const text = element("span");
      text.append(element("strong", "", g.name), element("small", "", [g.released ? gmDate(g.released) : g.year, gdTypeLabels[g.type] || "", g.timeToBeat?.main ? `~${gmHours(g.timeToBeat.main)}` : ""].filter(Boolean).join(" · ")));
      link.append(text);
      const entry = gdEntry(g.id);
      li.append(element("span", "gm-timeline-year", String(g.year || "")), link, element("span", `gm-status-pill${entry ? ` is-${gdStatusOf(entry)}` : ""}`, entry ? gdStatusLabels[gdStatusOf(entry)] : "Not in library"));
      list.append(li);
    }
  };
  const chips = gmChipRow(modes, mode, (v) => { mode = v; chips.querySelectorAll(".gm-chip").forEach((c, i) => c.setAttribute("aria-pressed", String(modes[i][0] === v))); familySel.hidden = v !== "platform"; draw(); }, "Order");
  const familySel = gmSelect("Platform", Object.entries(gdFamilyLabels), family, (v) => { family = v; draw(); }, { any: null });
  familySel.hidden = true;
  draw();
  box.append(row, chips, familySel, note, list, gmNote("Story chronology isn't in IGDB; it's only offered when a cited order is curated in data/games-curated/play-orders.json."));
  return box;
}

function gmEngineDirectory() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Game engines"), gmNote("Engines don't decide how a game looks or runs; these pages list documented facts and the games built on each."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const engines = await gdEngines();
    const list = Object.entries(engines).filter(([, e]) => (e.games || []).length).sort((a, b) => b[1].games.length - a[1].games.length);
    return gmBars(list.slice(0, 80).map(([id, e]) => [e.name, e.games.length, `#games/engine/${id}`]), { format: (v) => `${v} games` });
  }, { height: 400 });
  return page;
}

gmViews.engine = function enginePage(route) {
  const page = element("div", "gm-entity-page");
  gmAsync(page, async () => {
    const [engines, index] = await Promise.all([gdEngines(), gdIndex()]);
    const e = engines[route.id];
    if (!e) return gmEmpty("This engine isn't in the catalog.");
    gmRemember({ href: `#games/engine/${route.id}`, title: e.name, kind: "Engine" });
    const games = (e.games || []).map((g) => index.byId.get(g)).filter(Boolean);
    const head = element("div", "gm-entity-head");
    if (e.logo) { const img = document.createElement("img"); img.src = gdImg(e.logo, "t_logo_med"); img.alt = ""; img.className = "gm-entity-logo"; img.referrerPolicy = "no-referrer"; head.append(img); }
    const text = element("div");
    text.append(element("span", "gm-kicker", "Game engine"), element("h2", "gm-page-title", e.name));
    if (e.companies?.length) { const p = element("p", "gm-muted"); p.append("By "); e.companies.forEach(([cid, name], i) => { if (i) p.append(", "); p.append(gmLink(`#games/company/${cid}`, name)); }); text.append(p); }
    if (e.platforms?.length) text.append(element("p", "gm-muted", `Platforms: ${e.platforms.join(", ")}`));
    head.append(text);
    const nodes = [head];
    if (e.about) { const about = gmCard("About"); about.append(element("p", "gm-prose", e.about)); nodes.push(about); }
    const years = new Map();
    for (const g of games) if (g.year) years.set(g.year, (years.get(g.year) || 0) + 1);
    if (years.size > 2) { const c = gmCard("Games per year", { kicker: "Catalog games using it" }); c.append(gmBars([...years].sort((a, b) => a[0] - b[0]).map(([y, n]) => [String(y), n]))); nodes.push(c); }
    const c = gmCard(`Games (${games.length})`);
    c.append(gmGrid([...games].reverse().slice(0, 120)));
    nodes.push(c);
    return nodes;
  }, { height: 400 });
  return page;
};
