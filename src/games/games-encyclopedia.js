// Video Games hub: encyclopedia. Creative contributors (directors, composers, writers, producers, designers, voice
// actors) from Wikidata credits, with frequent collaborators and links to the same person in Music Lab, Anime or
// K-pop (MusicBrainz id / Wikidata QID); the game page's franchise tab; and the history explorer (platforms by
// generation from IGDB, games by year, On This Day).

const gmRoleLabels = { director: "Director", composer: "Composer", writer: "Writer", producer: "Producer", designer: "Designer", voice: "Voice actor" };

function gmPeopleDirectory(route) {
  const params = gmParams(route.raw);
  const role = params.get("role") || "composer";
  const page = element("div");
  page.append(element("h2", "gm-page-title", "People"), gmNote("Credits from Wikidata (CC0) for catalog games. Coverage depends on Wikidata — a missing credit isn't evidence someone didn't work on a game."));
  page.append(gmChipRow(Object.entries(gmRoleLabels), role, (v) => gmSetParams("#games/database/people", new URLSearchParams({ role: v })), "Role"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const people = await gdPeople();
    const list = Object.entries(people).filter(([, p]) => (p.roles[role] || []).length).sort((a, b) => b[1].roles[role].length - a[1].roles[role].length);
    if (!list.length) return gmEmpty("No credits for this role yet.");
    return gmBars(list.slice(0, 100).map(([qid, p]) => [p.n, p.roles[role].length, `#games/person/${qid}`]), { format: (v) => `${v} games` });
  }, { height: 400 });
  return page;
}

gmViews.person = function personPage(route) {
  const page = element("div", "gm-entity-page");
  gmAsync(page, async () => {
    const [people, index, cw] = await Promise.all([gdPeople(), gdIndex(), gdCrosswalk().catch(() => ({ games: {} }))]);
    const p = people[route.id];
    if (!p) return gmEmpty("This person isn't in the credits data.", gmExternal(`https://www.wikidata.org/wiki/${encodeURIComponent(route.id)}`, "Wikidata", "gm-button"));
    gmRemember({ href: `#games/person/${route.id}`, title: p.n, kind: Object.keys(p.roles).map((r) => gmRoleLabels[r]).join(", ") });
    const head = element("div", "gm-entity-head");
    const text = element("div");
    text.append(element("span", "gm-kicker", Object.keys(p.roles).map((r) => gmRoleLabels[r]).join(" · ")), element("h2", "gm-page-title", p.n));
    const links = element("div", "gm-link-list");
    links.append(gmExternal(`https://www.wikidata.org/wiki/${route.id}`, "Wikidata", "gm-link-pill"));
    if (p.mb) links.append(gmExternal(`https://musicbrainz.org/artist/${p.mb}`, "MusicBrainz", "gm-link-pill"));
    text.append(links);
    // The same person elsewhere on Seven Channels: Music Lab (MusicBrainz id), K-pop (QID), Anime (crosswalk QID/MBID).
    if (typeof mcIndex === "function") {
      mcIndex().then((music) => {
        const entity = (p.mb && music.byMb.get(p.mb)) || music.byId.get(route.id);
        if (entity) links.append(gmLink(["group", "idol", "soloist"].includes(entity.t) ? mcHref(entity) : mcPersonHref(entity), ["group", "idol", "soloist"].includes(entity.t) ? "K-pop profile" : "Music Lab profile", "gm-link-pill is-internal"));
      }).catch(() => {});
    }
    fetch(new URL("data/anime/crosswalk.json", location.href)).then((r) => (r.ok ? r.json() : null)).then((anime) => {
      const hit = Object.entries(anime?.staff || {}).find(([, s]) => s.qid === route.id || (p.mb && s.mb === p.mb));
      if (hit) links.append(gmLink(`#anime/person/${hit[0]}`, "Anime credits", "gm-link-pill is-internal"));
    }).catch(() => {});
    head.append(text, gmFavButton({ key: `person:${route.id}`, kind: "person", title: p.n, href: `#games/person/${route.id}` }));
    const nodes = [head];
    const all = [...new Set(Object.values(p.roles).flat())].map((id) => index.byId.get(id)).filter(Boolean).sort((a, b) => (a.year || 9999) - (b.year || 9999));
    const years = all.map((g) => g.year).filter(Boolean);
    const stats = element("div", "gm-stat-row");
    stats.append(gmStat(all.length, "credited games"), gmStat(years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "—", "career span (catalog)"),
      gmStat(gdEntries().filter((e) => all.some((g) => g.id === e.game?.id)).length, "in your library"));
    nodes.push(stats);
    for (const [role, ids] of Object.entries(p.roles)) {
      const card = gmCard(`${gmRoleLabels[role]} (${ids.length})`);
      card.append(gmShelf(ids.map((id) => index.byId.get(id)).filter(Boolean).sort((a, b) => (a.year || 9999) - (b.year || 9999)), { note: (g) => String(g.year || "") }));
      nodes.push(card);
    }
    // Frequent collaborators: people credited on the same games (any role), at least twice.
    const counts = new Map();
    for (const g of all) for (const [r, list] of Object.entries(cw.games?.[String(g.id)]?.credits || {})) for (const other of list) if (other !== route.id) counts.set(other, (counts.get(other) || 0) + 1);
    const collab = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 20);
    const card = gmCard("Frequent collaborators", { kicker: "Credited on the same games (2+)" });
    card.append(collab.length ? gmBars(collab.map(([qid, n]) => [people[qid]?.n || qid, n, `#games/person/${qid}`]), { format: (v) => `${v} games` }) : gmEmpty("No repeat collaborators in the credits data."));
    nodes.push(card);
    // Studios worked with.
    const details = await gdDetails(all.slice(-40).map((g) => g.id));
    const studios = new Map();
    for (const d of details.values()) for (const [cid, name, roles] of d.companies || []) if (roles.includes("d")) studios.set(cid, [name, (studios.get(cid)?.[1] || 0) + 1]);
    if (studios.size) { const s = gmCard("Studios", { kicker: "Developers of their credited games" }); s.append(gmBars([...studios].sort((a, b) => b[1][1] - a[1][1]).slice(0, 10).map(([cid, [name, n]]) => [name, n, `#games/company/${cid}`]))); nodes.push(s); }
    return nodes;
  }, { height: 400 });
  return page;
};

/** Game page: Credits (Wikidata people + IGDB companies with roles). */
function gmGameCredits(game) {
  const box = element("div", "gm-two-col is-even");
  const companies = gmCard("Companies", { kicker: "IGDB roles" });
  const groups = [["d", "Developer"], ["p", "Publisher"], ["o", "Porting"], ["s", "Supporting"]];
  let any = false;
  for (const [code, label] of groups) {
    const list = (game.companies || []).filter((c) => c[2].includes(code));
    if (!list.length) continue;
    any = true;
    const p = element("p");
    p.append(element("b", "", `${label}: `));
    list.forEach(([cid, name], i) => { if (i) p.append(", "); p.append(gmLink(`#games/company/${cid}`, name)); });
    companies.append(p);
  }
  if (!any) companies.append(gmEmpty((game.developers || []).length ? `Developer: ${game.developers.join(", ")}` : "No company credits in IGDB."));
  const people = gmCard("People", { kicker: "Wikidata credits" });
  gmAsync(people, async () => {
    const [cw, all] = await Promise.all([gdCrosswalk(), gdPeople()]);
    const credits = cw.games?.[String(game.id)]?.credits || {};
    if (!Object.keys(credits).length) return [gmEmpty("Wikidata has no people credited on this game yet."), gmNote("IGDB doesn't publish individual credits; MobyGames does but has no free API.")];
    const nodes = [];
    for (const [role, list] of Object.entries(credits)) {
      const p = element("p");
      p.append(element("b", "", `${gmRoleLabels[role]}: `));
      list.forEach((qid, i) => { if (i) p.append(", "); p.append(gmLink(`#games/person/${qid}`, all[qid]?.n || qid)); });
      nodes.push(p);
    }
    return nodes;
  }, { height: 100 });
  box.append(companies, people);
  return box;
}

/** Game page: Franchise (IGDB series/franchise members, explorer). */
function gmGameFranchise(game) {
  const box = element("div");
  gmAsync(box, async () => {
    const [franchises, index, curated] = await Promise.all([gdFranchises().catch(() => []), gdIndex(), gdLoad("data/games-curated/play-orders.json").then((d) => d.orders || []).catch(() => [])]);
    const ids = [...(game.franchises || []), ...(game.collections || [])].map((x) => x[0]);
    const groups = franchises.filter((f) => ids.includes(f.id));
    if (!groups.length) return gmEmpty("This game isn't part of a series in the catalog.");
    const nodes = [];
    for (const f of groups.slice(0, 2)) {
      const details = await gdDetails(f.games);
      const games = f.games.map((id) => ({ ...(index.byId.get(id) || {}), ...(details.get(id) || {}), id })).filter((g) => g.name);
      const card = gmCard(f.name, { more: `#games/franchise/${f.id}`, moreText: "Franchise page" });
      card.append(gmFranchiseExplorer(games, curated.find((c) => String(c.franchise) === String(f.id)), game.id));
      nodes.push(card);
    }
    return nodes;
  }, { height: 300 });
  return box;
}

// ---------- history ----------

gmViews.history = function history(route) {
  if (route.sub === "platforms") return gmPlatformsView();
  if (route.sub === "today") return gmTodayView();
  const params = gmParams(route.raw);
  const page = element("div", "gm-history");
  page.append(element("h2", "gm-page-title", "Gaming history"), gmNote("Each year's most visited releases in the catalog (IGDB) and the platforms launched that year. Explore by decade, platform family or genre."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [index, platforms, facets] = await Promise.all([gdIndex(), gdPlatforms().catch(() => []), gdFacets().catch(() => null)]);
    const years = [...new Set(index.games.map((g) => g.year).filter((y) => y && y <= new Date().getFullYear()))].sort((a, b) => a - b);
    const decade = Number(params.get("decade")) || Math.floor(years[years.length - 1] / 10) * 10;
    const family = params.get("family") || "";
    const genre = params.get("genre") || "";
    const controls = element("div", "gm-filters");
    controls.append(gmChipRow([...new Set(years.map((y) => Math.floor(y / 10) * 10))].map((d) => [String(d), `${d}s`]), String(decade), (v) => { params.set("decade", v); gmSetParams("#games/history", params); }, "Decade"),
      gmSelect("Platform", Object.entries(gdFamilyLabels), family, (v) => { params.set("family", v); gmSetParams("#games/history", params); }),
      ...(facets ? [gmSelect("Genre", facets.genres.slice().sort().map((g) => [g, g]), genre, (v) => { params.set("genre", v); gmSetParams("#games/history", params); })] : []));
    const timeline = element("ol", "gm-history-timeline");
    for (const year of years.filter((y) => y >= decade && y < decade + 10).reverse()) {
      const games = index.games.filter((g) => g.year === year && !g.type && (!family || g.families.includes(family)) && (!genre || facets?.map.get(g.id)?.genres.includes(genre))).sort((a, b) => (a.pop || 1e9) - (b.pop || 1e9));
      const launched = platforms.filter((p) => String(p.released).startsWith(String(year)) && ["Console", "Portable console"].includes(p.type));
      if (!games.length && !launched.length) continue;
      const li = element("li", "gm-history-year");
      li.append(element("b", "gm-history-label", String(year)));
      const body = element("div");
      if (launched.length) { const p = element("p", "gm-muted"); p.append("🕹 ", launched.map((x) => x.name).join(", "), " launched"); body.append(p); }
      body.append(gmShelf(games.slice(0, 10)));
      li.append(body);
      timeline.append(li);
    }
    return [controls, timeline];
  }, { height: 500 });
  return page;
};

function gmPlatformsView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Platforms by generation"), gmNote("IGDB's platform list: generation, family, first release date and how many catalog games list each platform."));
  gmAsync(page, async () => {
    const platforms = await gdPlatforms();
    const consoles = platforms.filter((p) => p.generation);
    if (!consoles.length) return gmEmpty("Platform data isn't available yet.");
    const nodes = [];
    for (const gen of [...new Set(consoles.map((p) => p.generation))].sort((a, b) => a - b)) {
      const list = consoles.filter((p) => p.generation === gen);
      const card = gmCard(`Generation ${gen}`);
      const grid = element("div", "gm-platform-grid");
      for (const p of list) {
        const el = element("div", "gm-platform");
        if (p.logo) { const img = document.createElement("img"); img.src = gdImg(p.logo, "t_logo_med"); img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; el.append(img); }
        el.append(element("strong", "", p.name), element("small", "", [p.family, p.released ? gmDate(p.released) : "", p.games ? `${p.games} catalog games` : ""].filter(Boolean).join(" · ")));
        grid.append(el);
      }
      card.append(grid);
      nodes.push(card);
    }
    return nodes;
  }, { height: 400 });
  return page;
}

function gmTodayView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", `On this day — ${gmDate(new Date().toISOString(), { month: "long", day: "numeric" })}`), gmNote("Releases with a full date on IGDB, among the 1,500 most visited games, plus platforms launched on this day."));
  gmAsync(page, async () => {
    const [index, platforms] = await Promise.all([gdIndex(), gdPlatforms().catch(() => [])]);
    const games = await gmOnThisDay(index);
    const md = new Date().toISOString().slice(5, 10);
    const launched = platforms.filter((p) => String(p.released).slice(5, 10) === md);
    const nodes = [];
    if (launched.length) { const c = gmCard("Platforms launched"); const l = element("ul", "gm-mini-list"); launched.forEach((p) => l.append(element("li", "", `${p.name} · ${String(p.released).slice(0, 4)}`))); c.append(l); nodes.push(c); }
    const c = gmCard(`Released on this day (${games.length})`);
    const ol = element("ol", "gm-history-timeline is-compact");
    for (const g of games) { const li = element("li", "gm-history-year"); li.append(element("b", "gm-history-label", g.released.slice(0, 4)), gmGameCard(g, { note: `${new Date().getFullYear() - Number(g.released.slice(0, 4))} years ago` })); ol.append(li); }
    c.append(games.length ? ol : gmEmpty("None among the loaded games."));
    nodes.push(c);
    return nodes;
  }, { height: 400 });
  return page;
}
