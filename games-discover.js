// Video Games hub: discovery. Recommendations explained by shared developers, franchises, engines, credited people
// (Wikidata) and IGDB themes/keywords; transparent categories (each with its rule); "What should I play tonight?";
// and a side-by-side compare. No similarity scores or machine-learning claims: every pick names its connection.

gmViews.discover = function discover(route) {
  if (route.sub === "tonight") return gmTonightView();
  if (route.sub === "categories") return gmCategoriesView(route);
  if (route.sub === "compare") return gmCompareView(route);
  return gmForYouView();
};

/** Seeds from games you rated 8+, completed or favourited. */
async function gmSeeds() {
  const liked = gdEntries().filter((e) => e.game?.id && ((e.rating && e.rating >= 8) || ["completed", "hundred"].includes(gdStatusOf(e)) || gamesLibHas("favorites", `game:${e.game.id}`))
    && !(e.rating && e.rating < 6));
  const details = await gdDetails(liked.slice(0, 40).map((e) => e.game.id));
  const cw = await gdCrosswalk().catch(() => ({ games: {} }));
  const seeds = { developers: new Set(), franchises: new Set(), engines: new Set(), people: new Set(), themes: new Set(), keywords: new Set(), games: [] };
  const themeCount = new Map(), keywordCount = new Map();
  for (const d of details.values()) {
    seeds.games.push(d);
    for (const [cid, , roles] of d.companies || []) if (roles.includes("d")) seeds.developers.add(cid);
    for (const [fid] of [...(d.franchises || []), ...(d.collections || [])]) seeds.franchises.add(fid);
    for (const [eid] of d.engines || []) seeds.engines.add(eid);
    for (const t of d.themes || []) themeCount.set(t, (themeCount.get(t) || 0) + 1);
    for (const k of d.keywords || []) keywordCount.set(k, (keywordCount.get(k) || 0) + 1);
    const credits = cw.games?.[String(d.id)]?.credits || {};
    for (const role of ["director", "composer", "writer", "designer"]) for (const pid of credits[role] || []) seeds.people.add(pid);
  }
  [...themeCount].sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([t]) => seeds.themes.add(t));
  [...keywordCount].filter(([, n]) => n >= 2).slice(0, 12).forEach(([k]) => seeds.keywords.add(k));
  return seeds;
}

/** Personal recommendations over the 2,500 most popular catalog games (plus games connected to your seeds). */
async function gmPersonalRecs(index, limit = 24) {
  const seeds = await gmSeeds();
  if (!seeds.games.length) return [];
  const [facets, cw, people, companies] = await Promise.all([gdFacets().catch(() => null), gdCrosswalk().catch(() => ({ games: {} })), gdPeople().catch(() => ({})), gdCompanies().catch(() => ({}))]);
  const mine = new Set(gdEntries().map((e) => e.game?.id).filter(Boolean));
  const names = new Map(Object.entries(people).map(([qid, p]) => [qid, p.n]));
  const pool = index.games.filter((g) => !g.type && !mine.has(g.id) && (g.pop || 1e9) < 2500);
  // Games by seed developers/people are added even when less popular.
  for (const cid of seeds.developers) for (const gid of companies[cid]?.developed || []) { const g = index.byId.get(gid); if (g && !mine.has(gid) && !g.type && !pool.includes(g)) pool.push(g); }
  for (const pid of seeds.people) for (const ids of Object.values(people[pid]?.roles || {})) for (const gid of ids) { const g = index.byId.get(gid); if (g && !mine.has(gid) && !g.type && !pool.includes(g)) pool.push(g); }
  const candidates = pool.map((g) => {
    const f = facets?.map.get(g.id) || {};
    const companiesRow = [...(f.developers || []).map((cid) => [cid, companies[cid]?.name || "a studio", "d"])];
    const franchises = g.series ? [[g.series, gmFranchiseName(g.series)]] : [];
    return { id: g.id, detail: { name: g.name, cover: g.cover, companies: companiesRow, franchises, engines: (f.engines || []).map((e) => [e, "its engine"]), themes: f.themes || [], keywords: f.keywords || [], rating: f.rating, criticScore: f.critic },
      credits: cw.games?.[String(g.id)]?.credits || {} };
  });
  return gdRecommend(candidates, seeds, { names, limit, exclude: mine });
}

let gmFranchiseNames = new Map();
gdFranchises().then((list) => { gmFranchiseNames = new Map(list.map((f) => [f.id, f.name])); }).catch(() => {});
function gmFranchiseName(id) {
  return gmFranchiseNames.get(id) || "a series you like";
}

function gmForYouView() {
  const page = element("div", "gm-discover");
  page.append(element("h2", "gm-page-title", "Discover"), gmNote("Picks come from developers, series, engines, credited people (Wikidata) and IGDB themes they share with games you rated 8+, completed or starred. Each says why."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const index = await gdIndex();
    const picks = await gmPersonalRecs(index, 36);
    const nodes = [];
    if (!picks.length) nodes.push(gmEmpty("Rate or complete a few games to get personal picks. Meanwhile:", gmLink("#games/discover/tonight", "What should I play tonight?", "gm-button is-primary")));
    else {
      // Group by the first reason's kind, e.g. "Because you like this studio".
      const groups = new Map();
      for (const p of picks) {
        const r = p.reasons[0] || "";
        const key = /^Developed by/.test(r) ? "Because you like these studios" : /^Part of/.test(r) ? "Because you like these series" : /^(Directed|Music|Written|Designed|Produced|Voiced) by/.test(r) ? "Because of the people behind them" : "Because you played games like these";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      }
      for (const [title, list] of groups) {
        const card = gmCard(title);
        const grid = element("div", "gm-reco-row");
        for (const p of list) { const item = element("div", "gm-reco"); item.append(gmGameCard(index.byId.get(p.id)), element("small", "gm-reco-why", p.reasons.join(" · "))); grid.append(item); }
        card.append(grid);
        nodes.push(card);
      }
    }
    nodes.push(await gmCategoryTeasers(index));
    return nodes;
  }, { height: 420 });
  return page;
}

// Categories are filters over IGDB data; the rule is shown with each.
const gmCategories = [
  ["challenging", "Challenging combat", "IGDB keywords: difficult, soulslike, permadeath, bullet hell", (f) => f.keywords?.some((k) => /difficult|souls|permadeath|bullet hell/i.test(k))],
  ["story", "Storytelling", "Adventure or RPG with an IGDB rating of 85+", (f) => f.genres?.some((g) => /Adventure|Role-playing/.test(g)) && (f.rating || 0) >= 85],
  ["gems", "Hidden gems", "IGDB community rating 82+, outside the 1,500 most visited", null],
  ["relaxing", "Relaxing", "Simulator or puzzle games, or the keywords relaxing/cozy/farming", (f) => f.genres?.some((g) => /Simulator|Puzzle/.test(g)) || f.keywords?.some((k) => /relaxing|cozy|farming/i.test(k))],
  ["short", "Short games", "Main story under 6 hours (IGDB players)", (f) => f.ttb && f.ttb < 6],
  ["longrpg", "Long RPGs", "Role-playing, main story over 50 hours", (f) => f.genres?.includes("Role-playing (RPG)") && f.ttb > 50],
  ["openworld", "Open worlds", "IGDB theme: Open world, rating 80+", (f) => f.themes?.includes("Open world") && (f.rating || 0) >= 80],
  ["sims", "Simulations", "IGDB genre: Simulator, rating 75+", (f) => f.genres?.includes("Simulator") && (f.rating || 0) >= 75],
  ["competitive", "Competitive multiplayer", "IGDB modes include Multiplayer or Battle Royale, no single player", (f) => f.modes?.some((m) => /Multiplayer|Battle Royale/.test(m)) && !f.modes?.includes("Single player")],
  ["indie", "Underrated indies", "IGDB genre: Indie, rating 80+, outside the 1,000 most visited", null],
  ["racing", "Racing", "IGDB genre: Racing, rating 75+", (f) => f.genres?.includes("Racing") && (f.rating || 0) >= 75],
  ["horror", "Horror", "IGDB theme: Horror, rating 75+", (f) => f.themes?.includes("Horror") && (f.rating || 0) >= 75],
];

function gmCategoryList(index, facets, key) {
  const cat = gmCategories.find((c) => c[0] === key);
  if (!cat || !facets) return [];
  const rated = (g) => facets.map.get(g.id)?.rating || 0;
  if (key === "gems") return index.games.filter((g) => !g.type && (g.pop || 1e9) > 1500 && rated(g) >= 82).sort((a, b) => rated(b) - rated(a));
  if (key === "indie") return index.games.filter((g) => !g.type && (g.pop || 1e9) > 1000 && facets.map.get(g.id)?.genres.includes("Indie") && rated(g) >= 80).sort((a, b) => rated(b) - rated(a));
  return index.games.filter((g) => !g.type && facets.map.get(g.id) && cat[3](facets.map.get(g.id))).sort((a, b) => (a.pop || 1e9) - (b.pop || 1e9));
}

async function gmCategoryTeasers(index) {
  const facets = await gdFacets().catch(() => null);
  const box = element("div", "gm-category-teasers");
  if (!facets) return gmEmpty("Categories need the catalog's filter data.");
  for (const [key, label, rule] of gmCategories.slice(0, 6)) {
    const card = gmCard(label, { kicker: rule, more: `#games/discover/categories?c=${key}` });
    card.append(gmShelf(gmCategoryList(index, facets, key).slice(0, 14)));
    box.append(card);
  }
  return box;
}

function gmCategoriesView(route) {
  const params = gmParams(route.raw);
  const key = params.get("c") || "";
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Categories"), gmChipRow([["", "All"], ...gmCategories.map(([k, l]) => [k, l]), ["generation", "By generation"], ["developer", "By developer"]], key,
    (v) => gmSetParams("#games/discover/categories", new URLSearchParams(v ? { c: v } : {})), "Category"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [index, facets] = await Promise.all([gdIndex(), gdFacets().catch(() => null)]);
    if (!key) return gmCategoryTeasers(index);
    if (key === "generation") {
      const platforms = await gdPlatforms().catch(() => []);
      const gens = [...new Set(platforms.filter((p) => p.generation && p.type === "Console").map((p) => p.generation))].sort((a, b) => a - b);
      const nodes = [];
      for (const gen of gens) {
        const pl = platforms.filter((p) => p.generation === gen && p.type === "Console");
        const years = pl.map((p) => Number(String(p.released).slice(0, 4))).filter(Boolean);
        if (!years.length) continue;
        const from = Math.min(...years), to = from + 7;
        const games = index.games.filter((g) => !g.type && g.year >= from && g.year < to && g.families.some((f) => ["ps", "xb", "ns", "sega"].includes(f))).sort((a, b) => (a.pop || 1e9) - (b.pop || 1e9));
        const card = gmCard(`Generation ${gen}`, { kicker: `${pl.slice(0, 4).map((p) => p.name).join(", ")} · ${from}–${to - 1} (approx.)` });
        card.append(gmShelf(games.slice(0, 14)));
        nodes.push(card);
      }
      return nodes.length ? [...nodes, gmNote("Generations from IGDB's platform data; the year span starts at the generation's first console release.")] : gmEmpty("Platform data isn't available yet.");
    }
    if (key === "developer") {
      const companies = await gdCompanies();
      const top = Object.entries(companies).filter(([, c]) => (c.developed || []).length >= 10).sort((a, b) => b[1].developed.length - a[1].developed.length).slice(0, 12);
      return top.map(([id, c]) => { const card = gmCard(c.name, { more: `#games/company/${id}`, moreText: "Profile" }); card.append(gmShelf(c.developed.map((g) => index.byId.get(g)).filter(Boolean).reverse().slice(0, 14))); return card; });
    }
    const cat = gmCategories.find((c) => c[0] === key);
    return [gmNote(`Rule: ${cat[2]}.`), gmGrid(gmCategoryList(index, facets, key).slice(0, 120))];
  }, { height: 400 });
  return page;
}

// ---------- tonight ----------

function gmTonightView() {
  const page = element("div", "gm-tonight");
  page.append(element("h2", "gm-page-title", "What should I play tonight?"), gmNote("Picks from your library (or the whole catalog) with the reasons, an estimate of what's left (IGDB time to beat minus your recorded time) and ratings."));
  const answers = gmLocal().tonight || { minutes: 60, scope: "library" };
  const form = element("form", "gm-tonight-form");
  const field = (label, control) => { const w = element("label", "gm-filter"); w.append(element("span", "", label), control); return w; };
  const sel = (name, options) => { const s = element("select", "gm-select"); for (const [v, t] of options) { const o = element("option", "", t); o.value = v; o.selected = String(answers[name] ?? "") === String(v); s.append(o); } s.name = name; return s; };
  form.append(
    field("Time tonight", sel("minutes", [[30, "30 minutes"], [60, "An hour"], [120, "Two hours"], [240, "An evening"], [900, "A weekend"]])),
    field("Mood", sel("mood", [["", "Any"], ...Object.entries(gdMoods).map(([k, m]) => [k, m.label])])),
    field("From", sel("scope", [["library", "My library"], ["unfinished", "Unfinished games"], ["all", "Whole catalog"]])),
    field("Players", sel("players", [["", "Either"], ["solo", "Single player"], ["multi", "Multiplayer"]])),
    field("Platform", sel("family", [["", "Any"], ...Object.entries(gdFamilyLabels)])),
    field("Max length", sel("maxHours", [["", "Any"], [3, "≤ 3 h left"], [10, "≤ 10 h"], [25, "≤ 25 h"]])),
  );
  const go = element("button", "gm-button is-primary", "Find something");
  go.type = "submit";
  form.append(go);
  const results = element("div", "gm-tonight-results");
  const run = async () => {
    const data = Object.fromEntries(new FormData(form));
    const a = { minutes: Number(data.minutes) || 60, mood: data.mood || "", scope: data.scope, players: data.players || "", family: data.family || "", maxHours: Number(data.maxHours) || 0 };
    gmSaveLocal({ tonight: a });
    results.replaceChildren(gmSkeleton(200));
    try {
      const index = await gdIndex();
      const facets = await gdFacets().catch(() => null);
      let candidates;
      if (a.scope === "all") {
        const pool = index.games.filter((g) => !g.type && (g.pop || 1e9) < 3000);
        candidates = pool.map((g) => { const f = facets?.map.get(g.id) || {}; return { id: g.id, detail: { name: g.name, cover: g.cover, families: g.families, genres: f.genres, themes: f.themes, keywords: f.keywords, modes: f.modes, timeToBeat: f.ttb ? { main: f.ttb } : null, criticScore: f.critic ? Math.round(f.critic) : undefined }, entry: gdEntry(g.id) }; });
      } else {
        const list = gdEntries().filter((e) => e.game?.id);
        const details = await gdDetails(list.map((e) => e.game.id));
        candidates = list.map((e) => ({ id: e.game.id, detail: details.get(e.game.id) || e.game, entry: e }));
      }
      const picks = gdTonight(candidates, { ...a, scope: a.scope === "all" ? "all" : a.scope });
      if (!picks.length) return results.replaceChildren(gmEmpty(a.scope === "all" ? "Nothing matches all of that." : "Nothing in your library matches — try the whole catalog or fewer filters."));
      const top = picks.slice(0, 12);
      const lead = top[0];
      const grid = element("div", "gm-reco-grid");
      for (const p of top) {
        const item = element("div", "gm-reco");
        const g = index.byId.get(p.id) || { id: p.id, name: p.detail.name, cover: p.detail.cover };
        item.append(gmGameCard(g, { note: p.status ? gdStatusLabels[p.status] : "Not in your library" }), element("small", "gm-reco-why", p.why.join(" · ")));
        grid.append(item);
      }
      results.replaceChildren(element("h3", "gm-card-title", `Tonight: ${lead.detail.name}`), grid, gmButton("Shuffle", run, "gm-button is-quiet"));
    } catch (error) {
      results.replaceChildren(gmEmpty(gmMissing(error) ? "The catalog isn't available here yet." : "Couldn't build picks right now."));
    }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
  page.append(form, results);
  return page;
}

// ---------- compare ----------

function gmCompareView(route) {
  const params = gmParams(route.raw);
  const ids = (params.get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, 4);
  const page = element("div", "gm-compare");
  page.append(element("h2", "gm-page-title", "Compare games"));
  const picker = element("div", "gm-filters");
  const input = element("input", "gm-input");
  input.placeholder = "Add a game…";
  input.setAttribute("aria-label", "Add a game to compare");
  const suggest = element("div", "gm-suggest");
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await gmSearch(input.value, { types: ["game"], limit: 6 }).catch(() => []) : [];
      suggest.replaceChildren(...hits.map((h) => gmButton(h.name, () => { params.set("ids", [...ids, h.id].join(",")); gmSetParams("#games/discover/compare", params); }, "gm-chip")));
    }, 200);
  });
  picker.append(input, suggest);
  page.append(picker);
  if (!ids.length) { page.append(gmEmpty("Add up to four games to compare them side by side.")); return page; }
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const details = await gdDetails(ids);
    const [tech, cw] = await Promise.all([Promise.all(ids.map((id) => gdTech(id).catch(() => null))), gdCrosswalk().catch(() => ({ games: {} }))]);
    const games = ids.map((id, i) => ({ d: details.get(id), t: tech[i] })).filter((x) => x.d);
    const table = element("table", "gm-table is-compare");
    const head = table.createTHead().insertRow();
    head.append(element("th", "", ""));
    for (const { d } of games) {
      const th = element("th");
      th.append(gmCover(d, "gm-cover is-small"), gmLink(gmGameHref(d), d.name), gmButton("✕", () => { params.set("ids", ids.filter((x) => x !== d.id).join(",")); gmSetParams("#games/discover/compare", params); }, "gm-chip"));
      head.append(th);
    }
    const body = table.createTBody();
    const row = (label, fn) => { const tr = body.insertRow(); tr.append(element("th", "", label)); for (const g of games) tr.append(element("td", "", String(fn(g) ?? "—"))); };
    row("Released", ({ d }) => gmDate(d.released));
    row("Developer", ({ d }) => (d.companies || []).filter((c) => c[2].includes("d")).map((c) => c[1]).join(", ") || (d.developers || []).join(", "));
    row("Genres", ({ d }) => (d.genres || []).join(", "));
    row("Critics (IGDB)", ({ d }) => d.criticScore ?? "—");
    row("Community (IGDB)", ({ d }) => d.rating ?? "—");
    row("Main story", ({ d }) => (d.timeToBeat?.main ? gmHours(d.timeToBeat.main) : "—"));
    row("Completionist", ({ d }) => (d.timeToBeat?.complete ? gmHours(d.timeToBeat.complete) : "—"));
    row("Engine", ({ d }) => (d.engines || []).map((e) => e[1]).join(", "));
    row("Composer", ({ d }) => (cw.games?.[String(d.id)]?.credits?.composer || []).length ? "listed on Wikidata" : "—");
    row("Ultrawide (PCGW)", ({ t }) => t?.video?.ultrawidescreen?.state || "—");
    row("Upscaling (PCGW)", ({ t }) => t?.video?.upscaling?.state || "—");
    row("Your status", ({ d }) => (gdEntry(d.id) ? gdStatusLabels[gdStatusOf(gdEntry(d.id))] : ""));
    row("Your hours", ({ d }) => (gdEntry(d.id) ? gmHours(gdRecordedMinutes(gdEntry(d.id)) / 60) : ""));
    const wrap = element("div", "gm-table-wrap");
    wrap.append(table);
    return wrap;
  }, { height: 300 });
  return page;
}
