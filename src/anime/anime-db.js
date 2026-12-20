// Anime hub: the database (anime and manga, filters and views) and title pages (overview, episodes, characters, staff,
// music, franchise, stats, media). Titles outside the snapshot load live from AniList with the same fields.

const anSorts = [["popularity", "Most popular"], ["score", "Highest rated"], ["trending", "Trending"], ["favourites", "Most favourited"], ["newest", "Newest"], ["oldest", "Oldest"], ["title", "Title A–Z"]];

function anSortList(list, sort) {
  const by = {
    popularity: (a, b) => (b.popularity || 0) - (a.popularity || 0), score: (a, b) => (b.score || 0) - (a.score || 0), trending: (a, b) => (b.trending || 0) - (a.trending || 0),
    favourites: (a, b) => (b.favourites || 0) - (a.favourites || 0), newest: (a, b) => String(b.start || "").localeCompare(String(a.start || "")),
    oldest: (a, b) => String(a.start || "9999").localeCompare(String(b.start || "9999")), title: (a, b) => anTitleOf(a).localeCompare(anTitleOf(b)),
  }[sort] || ((a, b) => (b.popularity || 0) - (a.popularity || 0));
  return [...list].sort(by);
}

/** Filter media rows with the database's URL parameters. */
function anFilterMedia(list, params, index) {
  const get = (k) => params.get(k) || "";
  const q = get("q"), genre = get("genre"), tag = get("tag"), format = get("format"), status = get("status"), source = get("source"), studio = Number(get("studio")) || 0;
  const season = get("season"), year = Number(get("year")) || 0, decade = Number(get("decade")) || 0, country = get("country"), mine = get("mine");
  const eps = get("eps"), minScore = Number(get("minScore")) || 0, length = get("length");
  return list.filter((m) => {
    if (q && ![m.english, m.romaji, m.native, ...(m.synonyms || [])].some((t) => anMatch(q, t))) return false;
    if (genre && !(m.genres || []).includes(genre)) return false;
    if (tag && !(m.tags || []).some((t) => t[0] === tag)) return false;
    if (format && m.format !== format) return false;
    if (status && m.status !== status) return false;
    if (source && m.source !== source) return false;
    if (studio && !(m.studios || []).some((s) => s[0] === studio)) return false;
    if (season && m.season !== season) return false;
    if (year && m.year !== year) return false;
    if (decade && !(m.year >= decade && m.year < decade + 10)) return false;
    if (country && m.country !== country) return false;
    if (minScore && !((m.score || 0) >= minScore)) return false;
    if (eps === "short" && !(m.episodes && m.episodes <= 13)) return false;
    if (eps === "cour2" && !(m.episodes > 13 && m.episodes <= 26)) return false;
    if (eps === "long" && !(m.episodes > 26)) return false;
    if (length === "short" && !(m.duration && m.duration <= 15)) return false;
    if (length === "full" && !(m.duration && m.duration > 15)) return false;
    if (mine) {
      const status = m.type === "ANIME" ? (anEntry(m.id) ? anStatusOf(anEntry(m.id)) : "") : anReading(m.id)?.status || "";
      if (mine === "none" ? status : mine === "any" ? !status : status !== mine) return false;
    }
    return true;
  });
}

function anSelectFilter(label, key, options, params, base) {
  const wrap = element("label", "an-filter");
  wrap.append(element("span", "", label));
  const select = element("select", "an-select");
  for (const [value, text] of [["", "Any"], ...options]) {
    const option = element("option", "", text);
    option.value = String(value);
    option.selected = (params.get(key) || "") === String(value);
    select.append(option);
  }
  select.addEventListener("change", () => { params.set(key, select.value); params.delete("page"); anSetParams(base, params); });
  wrap.append(select);
  return wrap;
}

function anDatabaseView(route, type) {
  const base = type === "MANGA" ? "#anime/manga" : "#anime/database";
  const params = anParams(route.raw);
  const page = element("div", "an-database");
  const head = element("div", "an-page-head");
  head.append(element("h2", "an-page-title", type === "MANGA" ? "Manga & light novels" : "Anime database"));
  page.append(head);
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const pool = type === "MANGA" ? index.manga : index.anime;
    const filters = element("form", "an-filters");
    filters.addEventListener("submit", (event) => event.preventDefault());
    const search = element("input", "an-input");
    search.type = "search";
    search.placeholder = "Filter by title (any language)";
    search.value = params.get("q") || "";
    search.setAttribute("aria-label", "Filter by title");
    let timer = null;
    search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { params.set("q", search.value.trim()); anSetParams(base, params); }, 400); });
    const genres = [...new Set(pool.flatMap((m) => m.genres || []))].sort();
    const tags = [...new Map(pool.flatMap((m) => (m.tags || []).filter((t) => !t[2]).map((t) => [t[0], t[0]]))).keys()].sort();
    const years = [...new Set(pool.map((m) => m.year).filter(Boolean))].sort((a, b) => b - a);
    const formats = [...new Set(pool.map((m) => m.format).filter(Boolean))];
    const studios = [...index.studios.values()].filter((s) => s.anim && s.count >= 3).sort((a, b) => a.name.localeCompare(b.name));
    filters.append(search,
      anSelectFilter("Genre", "genre", genres.map((g) => [g, g]), params, base),
      anSelectFilter("Tag", "tag", tags.map((t) => [t, t]), params, base),
      anSelectFilter("Format", "format", formats.map((f) => [f, anFormatLabels[f] || f]), params, base),
      anSelectFilter("Status", "status", [["RELEASING", type === "MANGA" ? "Publishing" : "Airing"], ["FINISHED", "Finished"], ["NOT_YET_RELEASED", "Not yet released"], ["HIATUS", "Hiatus"], ["CANCELLED", "Cancelled"]], params, base),
      anSelectFilter("Year", "year", years.map((y) => [y, y]), params, base),
      anSelectFilter("Decade", "decade", [...new Set(years.map((y) => Math.floor(y / 10) * 10))].map((d) => [d, `${d}s`]), params, base),
      ...(type === "ANIME" ? [anSelectFilter("Season", "season", anSeasons.map((s) => [s, anSeasonLabels[s]]), params, base),
        anSelectFilter("Studio", "studio", studios.map((s) => [s.id, s.name]), params, base),
        anSelectFilter("Episodes", "eps", [["short", "≤13"], ["cour2", "14–26"], ["long", "27+"]], params, base),
        anSelectFilter("Episode length", "length", [["short", "Shorts (≤15 min)"], ["full", "Full length"]], params, base)] : []),
      anSelectFilter("Source", "source", Object.entries(anSourceLabels), params, base),
      anSelectFilter("Country", "country", [["JP", "Japan"], ["KR", "South Korea"], ["CN", "China"], ["TW", "Taiwan"]], params, base),
      anSelectFilter("AniList score", "minScore", [[80, "80%+"], [75, "75%+"], [70, "70%+"], [60, "60%+"]], params, base),
      anSelectFilter("My list", "mine", [["any", "On my list"], ["none", "Not on my list"], ...(type === "MANGA" ? anMangaStatuses : anStatuses)], params, base),
      anSelectFilter("Sort", "sort", anSorts, params, base));
    const list = anSortList(anFilterMedia(pool, params, index), params.get("sort") || "popularity");
    const viewMode = params.get("view") || anLocal().dbView || "poster";
    const views = anChipRow([["poster", "Posters"], ["list", "List"], ["table", "Table"]], viewMode, (v) => { anSaveLocal({ dbView: v }); params.set("view", v); anSetParams(base, params); }, "View");
    const pageNo = Math.max(1, Number(params.get("page")) || 1);
    const per = viewMode === "table" ? 100 : 60;
    const shown = list.slice((pageNo - 1) * per, pageNo * per);
    const summary = element("div", "an-db-summary");
    const active = [...params].filter(([k, v]) => v && !["sort", "view", "page"].includes(k));
    summary.append(element("span", "", `${list.length.toLocaleString()} of ${pool.length.toLocaleString()} titles`), views);
    if (active.length) summary.append(anButton("Clear filters", () => anSetParams(base, new URLSearchParams()), "an-button is-quiet"));
    const results = viewMode === "table" ? anMediaTable(shown, type) : viewMode === "list" ? anMediaList(shown) : anGrid(shown);
    const pager = element("div", "an-pager");
    if (pageNo > 1) pager.append(anButton("← Previous", () => { params.set("page", pageNo - 1); anSetParams(base, params); }));
    pager.append(element("span", "", `Page ${pageNo} of ${Math.max(1, Math.ceil(list.length / per))}`));
    if (pageNo * per < list.length) pager.append(anButton("Next →", () => { params.set("page", pageNo + 1); anSetParams(base, params); }));
    return [filters, summary, shown.length ? results : anEmpty("Nothing matches these filters."), pager,
      anNote(`The snapshot holds AniList's most popular ${type === "MANGA" ? "manga and novels" : "anime"} plus recent and upcoming seasons; use search for anything else.`)];
  }, { height: 400 });
  return page;
}

function anMediaList(list) {
  const box = element("div", "an-media-list");
  for (const m of list) {
    const row = element("div", "an-media-row");
    const link = anLink(anHref(m), "", "an-media-row-link");
    const text = element("span");
    text.append(element("strong", "", anTitleOf(m)), element("small", "", [anSub(m), (m.genres || []).slice(0, 3).join(", ")].filter(Boolean).join(" · ")));
    link.append(anCover(m, "an-cover is-small"), text, element("b", "an-score", anScore(m.score)));
    row.append(link, anTrackControls(m, { compact: true }));
    box.append(row);
  }
  return box;
}

function anMediaTable(list, type) {
  const wrap = element("div", "an-table-wrap");
  const table = element("table", "an-table");
  const head = element("tr");
  for (const h of ["Title", "Format", "Year", type === "MANGA" ? "Chapters" : "Episodes", "AniList", "Popularity", "Mine"]) head.append(element("th", "", h));
  table.append(element("thead"), element("tbody"));
  table.tHead.append(head);
  for (const m of list) {
    const tr = element("tr");
    const title = element("td");
    title.append(anLink(anHref(m), anTitleOf(m)));
    const mine = m.type === "ANIME" ? (anEntry(m.id) ? anStatusLabels[anStatusOf(anEntry(m.id))] : "") : anReading(m.id) ? anMangaLabel(anReading(m.id).status) : "";
    tr.append(title, element("td", "", anFormat(m)), element("td", "", String(m.year || "")), element("td", "", String((type === "MANGA" ? m.chapters : m.episodes) || "—")),
      element("td", "", anScore(m.score)), element("td", "", (m.popularity || 0).toLocaleString()), element("td", "", mine));
    table.tBodies[0].append(tr);
  }
  wrap.append(table);
  return wrap;
}

anViews.database = (route) => anDatabaseView(route, "ANIME");

// ---------- title pages ----------

const anLiveDetailQuery = `query ($id: Int) { Media(id: $id) {
  id idMal type format status season seasonYear episodes duration chapters volumes countryOfOrigin source isAdult
  title { romaji english native } synonyms startDate { year month day } endDate { year month day }
  coverImage { large color } bannerImage genres tags { name rank isMediaSpoiler isGeneralSpoiler } averageScore popularity favourites trending
  trailer { id site } nextAiringEpisode { airingAt episode }
  studios { edges { isMain node { id name isAnimationStudio } } }
  relations { edges { relationType node { id type format title { romaji english } coverImage { large } startDate { year } } } }
  description(asHtml: false) externalLinks { site url type language } streamingEpisodes { title thumbnail url site }
  rankings { rank type allTime season year context }
  staff(perPage: 50, sort: RELEVANCE) { edges { role node { id name { full native } image { medium } } } }
  characters(perPage: 25, sort: [ROLE, RELEVANCE]) { edges { role node { id name { full native } image { medium } }
    voiceActorRoles { roleNotes voiceActor { id name { full native } image { medium } languageV2 } } } }
  recommendations(perPage: 12, sort: RATING_DESC) { nodes { rating mediaRecommendation { id type format title { romaji english } coverImage { large } averageScore seasonYear } } }
  stats { scoreDistribution { score amount } statusDistribution { status amount } }
  airingSchedule(perPage: 50) { nodes { airingAt episode } } } }`;

const anFuzzy = (d) => (d?.year ? [d.year, d.month, d.day].filter(Boolean).map((v, i) => (i ? String(v).padStart(2, "0") : v)).join("-") : "");

/** Snapshot title + details, or the same shape from live AniList. Returns { media, detail, people, chars, live }. */
async function anLoadTitle(id) {
  const index = await anIndex().catch(() => null);
  const row = index?.byId.get(Number(id)) || null;
  const snapshot = await anDetail(id).catch(() => null);
  if (row && snapshot) {
    const [people, chars] = await Promise.all([anPeople().catch(() => null), anCharacters().catch(() => null)]);
    return { media: row, detail: snapshot, peopleById: people?.byId || new Map(), charsById: chars?.byId || new Map(), relations: snapshot.media?.relations || [], index, live: false };
  }
  const data = await anAniList(anLiveDetailQuery, { id: Number(id) });
  const m = data?.Media;
  if (!m) throw new Error("Not found on AniList");
  const media = {
    id: m.id, mal: m.idMal, type: m.type, format: m.format, status: m.status, season: m.season, year: m.seasonYear || m.startDate?.year, episodes: m.episodes, duration: m.duration,
    chapters: m.chapters, volumes: m.volumes, country: m.countryOfOrigin, source: m.source, romaji: m.title?.romaji || "", english: m.title?.english || "", native: m.title?.native || "",
    synonyms: m.synonyms || [], start: anFuzzy(m.startDate), end: anFuzzy(m.endDate), cover: m.coverImage?.large || "", color: m.coverImage?.color || "", banner: m.bannerImage || "",
    genres: m.genres || [], tags: (m.tags || []).map((t) => [t.name, t.rank || 0, t.isMediaSpoiler || t.isGeneralSpoiler ? 1 : 0]), score: m.averageScore, popularity: m.popularity,
    favourites: m.favourites, trending: m.trending, trailer: m.trailer?.site === "youtube" ? m.trailer.id : "", next: m.nextAiringEpisode ? [m.nextAiringEpisode.airingAt, m.nextAiringEpisode.episode] : null,
    studios: (m.studios?.edges || []).map((e) => [e.node.id, e.node.isAnimationStudio ? 1 : 0, e.isMain ? 1 : 0]),
  };
  media.title = media.english || media.romaji;
  const peopleById = new Map(), charsById = new Map(), studioNames = new Map((m.studios?.edges || []).map((e) => [e.node.id, e.node.name]));
  const addPerson = (n, lang = "") => { if (n?.id) peopleById.set(n.id, { id: n.id, name: n.name?.full || "", native: n.name?.native || "", image: n.image?.medium || "", language: lang }); };
  const detail = {
    id: m.id, desc: m.description || "", links: (m.externalLinks || []).map((l) => [l.site, l.url, l.type, l.language]),
    episodes: (m.streamingEpisodes || []).map((e) => [e.title || "", e.thumbnail || "", e.url || "", e.site || ""]),
    rankings: (m.rankings || []).map((r) => [r.rank, r.type, r.allTime ? 1 : 0, r.season, r.year, r.context]),
    staff: (m.staff?.edges || []).map((e) => { addPerson(e.node); return [e.node.id, e.role || ""]; }),
    cast: (m.characters?.edges || []).map((e) => {
      charsById.set(e.node.id, { id: e.node.id, name: e.node.name?.full || "", native: e.node.name?.native || "", image: e.node.image?.medium || "" });
      return [e.node.id, e.role, (e.voiceActorRoles || []).map((r) => { addPerson(r.voiceActor, r.voiceActor?.languageV2); return [r.voiceActor.id, r.voiceActor.languageV2 || "", r.roleNotes || ""]; })];
    }),
    recs: (m.recommendations?.nodes || []).filter((n) => n.mediaRecommendation).map((n) => [n.mediaRecommendation.id, n.rating || 0, n.mediaRecommendation]),
    scores: (m.stats?.scoreDistribution || []).map((s) => [s.score, s.amount]), statuses: (m.stats?.statusDistribution || []).map((s) => [s.status, s.amount]),
    airing: (m.airingSchedule?.nodes || []).map((n) => [n.airingAt, n.episode]),
  };
  const relations = (m.relations?.edges || []).map((e) => [e.relationType, e.node.id, e.node.type, e.node.format, e.node]);
  return { media, detail, peopleById, charsById, relations, index, live: true, studioNames };
}

function anStudioName(id, ctx) {
  return ctx.index?.studios.get(id)?.name || ctx.studioNames?.get(id) || `Studio ${id}`;
}

const anTitleTabs = [["", "Overview"], ["episodes", "Episodes"], ["characters", "Characters"], ["staff", "Staff"], ["music", "Music"], ["franchise", "Franchise"], ["stats", "Stats"], ["media", "Media"]];

anViews.title = function titlePage(route) {
  const page = element("div", "an-title-page");
  anAsync(page, async () => {
    const ctx = await anLoadTitle(route.id);
    const m = ctx.media;
    anRemember({ href: anHref(m), title: anTitleOf(m), kind: m.type === "MANGA" ? anFormat(m) || "Manga" : anFormat(m) || "Anime" });
    const nodes = [anTitleHero(m, ctx)];
    const tabs = element("nav", "an-tabs");
    tabs.setAttribute("aria-label", "Title pages");
    const visible = m.type === "MANGA" ? anTitleTabs.filter(([k]) => ["", "characters", "staff", "franchise", "stats"].includes(k)) : anTitleTabs;
    for (const [key, label] of visible) {
      const link = anLink(`#anime/title/${m.id}${key ? `/${key}` : ""}`, label, "an-tab");
      if ((route.tab || "") === key) link.setAttribute("aria-current", "page");
      tabs.append(link);
    }
    nodes.push(tabs);
    const body = element("div", "an-title-body");
    const tab = route.tab || "";
    const render = { "": anTitleOverview, episodes: anTitleEpisodes, characters: anTitleCharacters, staff: anTitleStaff, music: anTitleMusic, franchise: anTitleFranchise, stats: anTitleStats, media: anTitleMedia }[tab] || anTitleOverview;
    body.append(render(m, ctx));
    nodes.push(body);
    if (ctx.live) nodes.push(anNote("Loaded live from AniList (this title isn't in the daily snapshot yet)."));
    return nodes;
  }, { height: 420, failText: "This title couldn't be loaded from AniList." });
  return page;
};

function anTitleHero(m, ctx) {
  const hero = element("section", "an-title-hero");
  if (m.banner) hero.style.setProperty("--an-banner", `url("${m.banner}")`);
  if (m.color) hero.style.setProperty("--an-tint", m.color);
  const text = element("div", "an-title-text");
  text.append(element("span", "an-kicker", [anFormat(m), m.type === "MANGA" ? "" : anSeasonText(m), m.status ? m.status.replace(/_/g, " ").toLowerCase() : ""].filter(Boolean).join(" · ")));
  const h = element("h2", "an-title-name", anTitleOf(m));
  text.append(h);
  const alt = [m.romaji, m.english, m.native].filter((t) => t && t !== anTitleOf(m));
  if (alt.length) text.append(element("p", "an-title-alt", alt.join(" · ")));
  const facts = element("div", "an-title-facts");
  const fact = (label, value) => { if (value) { const f = element("span"); f.append(element("small", "", label), element("b", "", String(value))); facts.append(f); } };
  fact("AniList score", m.score ? `${m.score}%` : "");
  fact("Popularity", m.popularity ? m.popularity.toLocaleString() : "");
  fact(m.type === "MANGA" ? "Chapters" : "Episodes", m.type === "MANGA" ? m.chapters : m.episodes);
  if (m.type === "MANGA") fact("Volumes", m.volumes);
  else fact("Length", m.duration ? `${m.duration} min` : "");
  fact("Source", anSourceLabels[m.source] || "");
  fact("Aired", [anDate(m.start), m.end && m.end !== m.start ? anDate(m.end) : ""].filter(Boolean).join(" – "));
  text.append(facts);
  const studios = (m.studios || []).filter(([, anim, main]) => anim && main);
  if (studios.length) {
    const p = element("p", "an-title-studios");
    p.append("Animation: ");
    studios.forEach(([id], i) => { if (i) p.append(", "); p.append(anLink(`#anime/studio/${id}`, anStudioName(id, ctx))); });
    text.append(p);
  }
  const actions = element("div", "an-title-actions");
  actions.append(anTrackControls(m), anFavButton({ key: `${m.type === "MANGA" ? "manga" : "anime"}:${m.id}`, kind: m.type === "MANGA" ? "manga" : "anime", title: anTitleOf(m), image: m.cover, href: anHref(m), subtitle: anSub(m) }));
  if (m.next) actions.append(element("span", "an-next-ep", `Episode ${m.next[1]} `), anCountdown(m.next[0]));
  text.append(actions);
  hero.append(anCover(m, "an-cover is-title"), text);
  return hero;
}

function anTitleOverview(m, ctx) {
  const grid = element("div", "an-title-grid");
  const main = element("div", "an-title-main");
  const side = element("aside", "an-title-side");
  const about = anCard("Synopsis");
  about.append(ctx.detail.desc ? anRichText(ctx.detail.desc, { mediaId: m.id }) : anEmpty("AniList has no synopsis for this title."));
  if (m.synonyms?.length) about.append(anNote(`Also known as ${m.synonyms.join(" · ")}`));
  main.append(about);
  const tags = anCard("Genres & tags", { kicker: "AniList tags with vote share" });
  const genres = element("div", "an-chips");
  for (const g of m.genres || []) genres.append(anLink(`#anime/${m.type === "MANGA" ? "manga" : "database"}?genre=${encodeURIComponent(g)}`, g, "an-chip is-genre"));
  tags.append(genres, anTagChips(m.tags, m.id));
  main.append(tags);
  main.append(anReviewCard(m));
  const recs = (ctx.detail.recs || []).map(([id, rating, node]) => [ctx.index?.byId.get(id) || (node ? { id, type: node.type, format: node.format, english: node.title?.english, romaji: node.title?.romaji, cover: node.coverImage?.large, score: node.averageScore, year: node.seasonYear } : null), rating]).filter(([x]) => x);
  if (recs.length) {
    const card = anCard("AniList users also recommend", { kicker: "Community recommendations" });
    card.append(anRow(recs.map(([x]) => x), { note: (x) => `${recs.find(([y]) => y === x)[1]} user votes` }));
    main.append(card);
  }
  // Source and adaptations: relations of type SOURCE/ADAPTATION.
  const related = (ctx.relations || []).filter(([rel]) => ["SOURCE", "ADAPTATION", "PREQUEL", "SEQUEL", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "PARENT"].includes(rel));
  if (related.length) {
    const card = anCard("Related", { more: `#anime/title/${m.id}/franchise`, moreText: "Franchise" });
    const list = element("ul", "an-mini-list");
    for (const [rel, id, type, format, node] of related) {
      const other = ctx.index?.byId.get(id);
      const li = element("li");
      li.append(element("small", "an-rel", rel.replace(/_/g, " ").toLowerCase()), anLink(`#anime/title/${id}`, other ? anTitleOf(other) : node?.title?.english || node?.title?.romaji || `AniList #${id}`),
        element("small", "", [anFormatLabels[format] || format, other?.year || node?.startDate?.year].filter(Boolean).join(" · ")));
      list.append(li);
    }
    card.append(list);
    main.append(card);
  }
  const where = anCard("Where to watch", { more: `#anime/title/${m.id}/media`, moreText: "Providers" });
  const streams = (ctx.detail.links || []).filter((l) => l[2] === "STREAMING");
  if (streams.length) {
    const list = element("div", "an-link-list");
    for (const [site, url, , lang] of streams) list.append(anExternal(url, `${site}${lang ? ` (${lang})` : ""}`, "an-link-pill"));
    where.append(list, anNote("Official streaming links listed on AniList; availability varies by region."));
  } else where.append(anEmpty("AniList lists no official streaming links."));
  side.append(where);
  const links = (ctx.detail.links || []).filter((l) => l[2] !== "STREAMING");
  const ext = anCard("Links");
  const list = element("div", "an-link-list");
  list.append(anExternal(`https://anilist.co/${m.type === "MANGA" ? "manga" : "anime"}/${m.id}`, "AniList", "an-link-pill"));
  if (m.mal) list.append(anExternal(`https://myanimelist.net/${m.type === "MANGA" ? "manga" : "anime"}/${m.mal}`, "MyAnimeList", "an-link-pill"));
  for (const [site, url] of links.slice(0, 10)) list.append(anExternal(url, site, "an-link-pill"));
  ext.append(list);
  anCrosswalk().then((cw) => {
    const row = cw.media?.[String(m.id)];
    if (!row) return;
    if (row.tmdbMovie) list.append(anLink(`#movies/movie/${row.tmdbMovie}`, "In Movies", "an-link-pill is-internal"));
    if (row.tmdbTv) list.append(anLink(`#movies/show/${row.tmdbTv}`, "TV record in Movies", "an-link-pill is-internal"));
    // Wikidata stores IGDB's slug; the games research crosswalk maps slugs to catalog ids (games adapted from this anime
    // also come from that crosswalk, through Wikidata's "based on" links).
    fetch(new URL("data/games-research/crosswalk.json", location.href)).then((r) => (r.ok ? r.json() : null)).then((games) => {
      const id = row.igdb && games?.slugs?.[row.igdb];
      if (id) list.append(anLink(`#games/game/${id}`, "Game in Games", "an-link-pill is-internal"));
      for (const [gid, g] of Object.entries(games?.games || {})) {
        for (const a of g.adaptations || []) if (String(a.anilist) === String(m.id) && String(gid) !== String(id)) list.append(anLink(`#games/game/${gid}`, a.dir === "to" ? "Game based on this" : "Game in Games", "an-link-pill is-internal"));
      }
    }).catch(() => {});
    if (row.qid) list.append(anExternal(`https://www.wikidata.org/wiki/${row.qid}`, "Wikidata", "an-link-pill"));
  }).catch(() => {});
  side.append(ext);
  const studio = anCard("Make something", { kicker: "Creator Studio" });
  studio.append(anButton("Add a review / reaction idea", () => {
    if (typeof creatorStudioAddIdea !== "function") return;
    creatorStudioAddIdea({ title: `${anTitleOf(m)} — review`, category: "Anime", description: `${anSub(m)}. AniList: https://anilist.co/anime/${m.id}`, platform: "youtube" });
    studio.append(anNote("Added to Creator Studio's idea board."));
  }));
  side.append(studio);
  grid.append(main, side);
  return grid;
}

/** Your review: overall plus category scores (story, animation, sound, characters, enjoyment), spoiler-tagged. */
function anReviewCard(m) {
  const card = anCard("Your review", { kicker: "Private to you", more: "#anime/library/journal", moreText: "Journal" });
  const id = `r:${m.id}`;
  const review = animeGetState().reviews.find((r) => r.id === id) || {};
  const form = element("form", "an-review-form");
  const cats = [["story", "Story"], ["animation", "Animation"], ["sound", "Sound"], ["characters", "Characters"], ["enjoyment", "Enjoyment"]];
  const scores = element("div", "an-review-scores");
  const selects = {};
  for (const [key, label] of cats) {
    const wrap = element("label", "an-filter");
    wrap.append(element("span", "", label));
    selects[key] = anRatingSelect(review.scores?.[key], () => {}, label);
    wrap.append(selects[key]);
    scores.append(wrap);
  }
  const text = element("textarea", "an-input");
  text.rows = 4;
  text.placeholder = "What stayed with you?";
  text.value = review.text || "";
  text.setAttribute("aria-label", "Review text");
  const spoiler = element("label", "an-check");
  const box = element("input");
  box.type = "checkbox";
  box.checked = Boolean(review.spoiler);
  spoiler.append(box, " Contains spoilers");
  const save = element("button", "an-button is-primary", review.text ? "Update review" : "Save review");
  save.type = "submit";
  const status = element("small", "an-muted", review.updatedAt ? `Saved ${anDate(review.updatedAt)}` : "");
  form.append(scores, text, spoiler, save, status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(cats.map(([key]) => [key, Number(selects[key].value) || null]).filter(([, v]) => v));
    animePut("reviews", { id, aid: m.id, title: anTitleOf(m), text: text.value.trim().slice(0, 8000), spoiler: box.checked, scores: values, at: review.at || new Date().toISOString() });
    status.textContent = "Saved.";
  });
  card.append(form);
  return card;
}

// ---------- episodes ----------

function anTitleEpisodes(m, ctx) {
  const box = element("div", "an-episodes");
  const entry = anEntry(m.id);
  const watched = entry ? anProgress(entry, m).watched : 0;
  const settings = anSpoilerSettings(animeGetState(), m.id);
  const total = m.episodes || Math.max(ctx.detail.episodes.length, ...(ctx.detail.airing || []).map((a) => a[1]), m.next ? m.next[1] - 1 : 0, 0);
  const airing = new Map((ctx.detail.airing || []).map(([at, ep]) => [ep, at]));
  // Streaming episode titles look like "Episode 5 - Title"; index them by number when they say one.
  const streamed = new Map();
  for (const [title, thumb, url, site] of ctx.detail.episodes || []) {
    const n = Number((/(?:episode|ep\.?)\s*(\d+)/i.exec(title) || [])[1]);
    if (n && !streamed.has(n)) streamed.set(n, { title: title.replace(/^(?:episode|ep\.?)\s*\d+\s*[-–:]\s*/i, ""), thumb, url, site });
  }
  const head = element("div", "an-episodes-head");
  head.append(element("p", "an-muted", `${total || "Unknown number of"} episodes${m.duration ? ` · ${m.duration} min each` : ""}. Episode details past your progress are hidden${settings.showAll ? " (spoilers allowed for this title)" : ""}.`));
  head.append(anButton(settings.showAll ? "Hide future episode details" : "Show all episode details", () => {
    animePut("spoilers", { id: `m:${m.id}`, showAll: !settings.showAll });
    box.replaceWith(anTitleEpisodes(m, ctx));
  }, "an-button is-quiet"));
  box.append(head);
  const list = element("ol", "an-episode-list");
  const tmdbBox = element("div");
  const rateOf = (n) => animeGetState().reviews.find((r) => r.id === `ep:${m.id}:${n}`)?.rating || null;
  for (let n = 1; n <= Math.min(total, 2000); n++) {
    const li = element("li", `an-episode${n <= watched ? " is-watched" : ""}`);
    const visible = anEpisodeVisible(n, watched, settings);
    const info = streamed.get(n);
    const label = element("div", "an-episode-text");
    label.append(element("b", "", `Episode ${n}`));
    if (info?.title) label.append(element("span", visible ? "" : "an-blurred", visible ? info.title : "Title hidden until you're closer"));
    const at = airing.get(n);
    if (at) label.append(element("small", "", at * 1000 > Date.now() ? `Airs ${anTime(at, { dateStyle: "medium", timeStyle: "short" })}` : `Aired ${anTime(at, { dateStyle: "medium" })}`));
    const actions = element("div", "an-episode-actions");
    if (info?.url) actions.append(anExternal(info.url, info.site || "Watch", "an-mini-link"));
    if (!(at && at * 1000 > Date.now())) {
      actions.append(anButton(n <= watched ? "✓" : "Watched", () => {
        const current = anEntry(m.id) || anSetStatus(m, "watching");
        if (n > (Number(current.progress) || 0)) {
          current.progress = n;
          if (anStatusOf(current) === "plan") { current.animeStatus = "watching"; current.status = "now"; }
          animePut("episodes", { id: `ep:${m.id}:${n}:${Date.now()}`, aid: m.id, ep: n, at: new Date().toISOString() });
          saveEntries();
          if (m.episodes && n >= m.episodes) anSetStatus(m, "completed");
        }
        box.replaceWith(anTitleEpisodes(m, ctx));
      }, `an-step-btn${n <= watched ? " is-done" : ""}`));
      if (n <= watched) {
        const rate = anRatingSelect(rateOf(n), (rating) => animePut("reviews", { id: `ep:${m.id}:${n}`, aid: m.id, ep: n, rating, title: `${anTitleOf(m)} · Episode ${n}` }), `Rate episode ${n}`);
        actions.append(rate);
      }
    }
    li.append(label, actions);
    list.append(li);
  }
  box.append(total ? list : anEmpty("AniList doesn't list the episodes yet."), tmdbBox);
  // TMDB episode titles, synopses and credits when Wikidata links a TMDB TV record (through the Movies proxy).
  anCrosswalk().then(async (cw) => {
    const tv = cw.media?.[String(m.id)]?.tmdbTv;
    if (!tv || typeof tmdb !== "function") return;
    const card = anCard("Episode guide from TMDB", { kicker: "TMDB groups seasons its own way" });
    tmdbBox.append(card);
    const show = await tmdb(`/tv/${tv}`).catch(() => null);
    if (!show) return card.append(anEmpty("TMDB isn't reachable right now."));
    const seasons = (show.seasons || []).filter((s) => s.season_number > 0);
    const pick = element("select", "an-select");
    pick.setAttribute("aria-label", "TMDB season");
    for (const s of seasons) { const o = element("option", "", `${s.name} (${s.episode_count} ep)`); o.value = s.season_number; pick.append(o); }
    const out = element("div");
    const load = async () => {
      out.replaceChildren(anSkeleton(120));
      const season = await tmdb(`/tv/${tv}/season/${pick.value}`).catch(() => null);
      if (!season) return out.replaceChildren(anEmpty("Couldn't load this season from TMDB."));
      const ol = element("ol", "an-tmdb-episodes");
      let shownCount = 0;
      for (const ep of season.episodes || []) {
        const li = element("li");
        const absolute = shownCount + 1;
        shownCount += 1;
        const visible = Number(pick.value) > 1 || anEpisodeVisible(absolute, watched, settings);
        li.append(element("b", "", `${ep.episode_number}. ${visible ? ep.name : "Hidden"}`), element("small", "", [ep.air_date ? anDate(ep.air_date) : "", ep.runtime ? `${ep.runtime} min` : ""].filter(Boolean).join(" · ")));
        if (ep.overview) li.append(visible ? element("p", "", ep.overview) : anButton("Show synopsis (may spoil)", (event) => event.currentTarget.replaceWith(element("p", "", ep.overview)), "an-spoiler"));
        const crew = (ep.crew || []).filter((c) => ["Director", "Writer", "Screenplay", "Storyboard"].includes(c.job)).map((c) => `${c.job}: ${c.name}`);
        if (crew.length) li.append(element("small", "an-muted", crew.join(" · ")));
        ol.append(li);
      }
      out.replaceChildren(ol, anNote("Episode data © TMDB; numbering may differ from AniList's."));
    };
    pick.addEventListener("change", load);
    card.append(pick, out);
    if (seasons.length) load(); else card.append(anEmpty("TMDB has no seasons for this show."));
  }).catch(() => {});
  return box;
}

// ---------- characters & staff ----------

function anTitleCharacters(m, ctx) {
  const box = element("div");
  const langs = [...new Set(ctx.detail.cast.flatMap(([, , vas]) => vas.map((v) => v[1])).filter(Boolean))];
  let lang = anLocal().voiceLanguage && langs.includes(anLocal().voiceLanguage) ? anLocal().voiceLanguage : langs.includes("Japanese") ? "Japanese" : langs[0] || "";
  const grid = element("div", "an-cast-grid");
  const draw = () => {
    grid.replaceChildren();
    for (const [cid, role, vas] of ctx.detail.cast) {
      const c = ctx.charsById.get(cid) || { id: cid, name: `Character ${cid}` };
      const card = element("div", "an-cast");
      const who = anLink(`#anime/character/${cid}`, "", "an-cast-char");
      who.append(anPortrait(c.image, c.name, "md"), element("strong", "", c.name), element("small", "", role ? role.toLowerCase() : ""));
      card.append(who);
      for (const [pid, l, notes] of vas.filter((v) => !lang || v[1] === lang)) {
        const p = ctx.peopleById.get(pid) || { name: `Person ${pid}` };
        const va = anLink(`#anime/person/${pid}`, "", "an-cast-va");
        va.append(anPortrait(p.image, p.name, "sm"), element("span", "", p.name), element("small", "", [l, notes].filter(Boolean).join(" · ")));
        card.append(va);
      }
      grid.append(card);
    }
  };
  if (langs.length > 1) box.append(anChipRow(langs.map((l) => [l, l]), lang, (v) => { lang = v; anSaveLocal({ voiceLanguage: v }); box.querySelectorAll(".an-chip-row .an-chip").forEach((c) => c.setAttribute("aria-pressed", String(c.textContent === v))); draw(); }, "Voice language"));
  draw();
  box.append(ctx.detail.cast.length ? grid : anEmpty("AniList lists no characters for this title."));
  if (ctx.detail.cast.length >= 25) box.append(anNote("The 25 main characters by role; AniList has the full cast."), anExternal(`https://anilist.co/${m.type === "MANGA" ? "manga" : "anime"}/${m.id}/characters`, "Full cast on AniList", "an-mini-link"));
  return box;
}

function anTitleStaff(m, ctx) {
  const box = element("div", "an-staff");
  const groups = new Map();
  for (const [pid, role] of ctx.detail.staff) {
    const group = anRoleGroup(role);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push([pid, role]);
  }
  const order = [...anRoleGroups.map(([k]) => k), "other"];
  for (const key of order) {
    const rows = groups.get(key);
    if (!rows) continue;
    const card = anCard(anRoleLabels[key]);
    const list = element("div", "an-staff-list");
    for (const [pid, role] of rows) {
      const p = ctx.peopleById.get(pid) || { name: `Person ${pid}` };
      const link = anLink(`#anime/person/${pid}`, "", "an-staff-item");
      link.append(anPortrait(p.image, p.name, "sm"), element("strong", "", p.name), element("small", "", role));
      list.append(link);
    }
    card.append(list);
    box.append(card);
  }
  if (!ctx.detail.staff.length) box.append(anEmpty("AniList lists no staff for this title."));
  if (ctx.detail.staffMore) box.append(anNote("Staff list shortened to AniList's most relevant credits."), anExternal(`https://anilist.co/anime/${m.id}/staff`, "Full staff on AniList", "an-mini-link"));
  box.append(anNote("Credits as listed on AniList. Key animation episode credits feed the Sakuga lab."), anLink(`#anime/people/sakuga?title=${m.id}`, "Open in the Sakuga lab →", "an-mini-link"));
  return box;
}

// ---------- stats & media ----------

function anTitleStats(m, ctx) {
  const box = element("div", "an-title-grid is-even");
  const scores = anCard("AniList score distribution", { kicker: "User ratings" });
  scores.append(anBars((ctx.detail.scores || []).map(([s, n]) => [`${s}`, n]), { format: (v) => v.toLocaleString(), empty: "AniList has no score data." }));
  const statuses = anCard("What AniList users are doing", { kicker: "Status distribution" });
  statuses.append(anBars((ctx.detail.statuses || []).map(([s, n]) => [s.charAt(0) + s.slice(1).toLowerCase(), n]), { format: (v) => v.toLocaleString(), empty: "No status data." }));
  const ranks = anCard("Rankings", { kicker: "From AniList" });
  const list = element("ul", "an-mini-list");
  for (const [rank, type, allTime, season, year, context] of ctx.detail.rankings || []) list.append(element("li", "", `#${rank} ${context}${!allTime ? ` (${[season ? anSeasonLabels[season] : "", year].filter(Boolean).join(" ")})` : ""}`));
  ranks.append(list.children.length ? list : anEmpty("No rankings listed."));
  const facts = anCard("Numbers");
  const row = element("div", "an-stat-row");
  row.append(anStat(anScore(m.score), "average score"), anStat((m.popularity || 0).toLocaleString(), "users with it listed"), anStat((m.favourites || 0).toLocaleString(), "favourites"));
  facts.append(row, anNote("AniList figures; the score is a weighted average of user ratings."));
  box.append(facts, scores, statuses, ranks);
  return box;
}

function anTitleMedia(m, ctx) {
  const box = element("div", "an-title-grid is-even");
  if (m.trailer) {
    const card = anCard("Trailer", { kicker: "YouTube" });
    card.append(anTrailer(m.trailer, anTitleOf(m)));
    box.append(card);
  }
  const art = anCard("Official artwork", { kicker: "AniList" });
  const gallery = element("div", "an-art");
  if (m.banner) { const img = document.createElement("img"); img.src = m.banner; img.alt = `${anTitleOf(m)} banner`; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; gallery.append(img); }
  if (m.cover) { const img = document.createElement("img"); img.src = (m.cover || "").replace("/medium/", "/large/"); img.alt = `${anTitleOf(m)} cover`; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; gallery.append(img); }
  art.append(gallery.children.length ? gallery : anEmpty("No artwork on AniList."));
  box.append(art);
  box.append(anProvidersCard(m));
  return box;
}

/** A YouTube trailer that loads only when asked (privacy-enhanced embed). */
function anTrailer(id, title) {
  const wrap = element("div", "an-trailer");
  const button = anButton(`▶ Play trailer`, () => {
    const frame = document.createElement("iframe");
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1`;
    frame.title = `${title} trailer`;
    frame.allow = "autoplay; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    wrap.replaceChildren(frame);
  }, "an-trailer-play");
  wrap.style.backgroundImage = `url("https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg")`;
  wrap.append(button);
  return wrap;
}

/** Streaming providers by region from TMDB (JustWatch data), when Wikidata links a TMDB record. */
function anProvidersCard(m) {
  const card = anCard("Streaming providers", { kicker: "TMDB · JustWatch" });
  anAsync(card, async () => {
    const cw = await anCrosswalk().catch(() => ({}));
    const row = cw.media?.[String(m.id)];
    const path = row?.tmdbMovie ? `/movie/${row.tmdbMovie}/watch/providers` : row?.tmdbTv ? `/tv/${row.tmdbTv}/watch/providers` : null;
    if (!path) return anEmpty("No TMDB record is linked for this title on Wikidata, so regional providers aren't available. AniList's official links are on the Overview.");
    if (typeof tmdb !== "function") return anEmpty("TMDB isn't available.");
    const data = await tmdb(path).catch(() => null);
    if (!data) return anEmpty("TMDB isn't reachable right now.");
    const regions = Object.keys(data.results || {}).sort();
    if (!regions.length) return anEmpty("TMDB lists no providers for any region.");
    const guess = (navigator.language || "en-US").split("-")[1] || "US";
    let region = regions.includes(anLocal().region) ? anLocal().region : regions.includes(guess) ? guess : regions[0];
    const select = element("select", "an-select");
    select.setAttribute("aria-label", "Region");
    for (const r of regions) { const o = element("option", "", r); o.value = r; o.selected = r === region; select.append(o); }
    const out = element("div");
    const draw = () => {
      const result = data.results[region] || {};
      out.replaceChildren();
      for (const [key, label] of [["flatrate", "Stream"], ["free", "Free"], ["ads", "With ads"], ["rent", "Rent"], ["buy", "Buy"]]) {
        if (!result[key]?.length) continue;
        out.append(element("h4", "an-subhead", label));
        const list = element("div", "an-link-list");
        for (const p of result[key]) list.append(element("span", "an-link-pill", p.provider_name));
        out.append(list);
      }
      if (result.link) out.append(anExternal(result.link, "See offers on TMDB / JustWatch", "an-mini-link"));
    };
    select.addEventListener("change", () => { region = select.value; anSaveLocal({ region }); draw(); });
    draw();
    return [select, out, anNote(`Provider data by JustWatch via TMDB, checked ${anDate(new Date().toISOString())}.`)];
  });
  return card;
}
