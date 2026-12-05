// Anime hub: news (the channel's feeds: Anime News Network and others), trailers (AniList's YouTube trailers, embedded
// only when played), a gallery of official AniList artwork, a where-to-watch finder (AniList official links plus TMDB
// watch providers by region), catalog analytics over AniList data, and history (timeline and On This Day from
// AniList start dates and Wikidata studio founding dates).

anViews.news = function news(route, ctx) {
  const sub = route.sub || "";
  if (sub === "trailers") return anTrailersView();
  if (sub === "gallery") return anGalleryView();
  if (sub === "streaming") return anStreamingView(route);
  const page = element("div", "an-news");
  page.append(element("h2", "an-page-title", "News"));
  const grid = element("div", "an-title-grid");
  const main = element("div", "an-title-main");
  const side = element("aside", "an-title-side");
  if (ctx.news) main.append(ctx.news());
  else main.append(anEmpty("News isn't available."));
  main.append(anNote("Headlines from the channel's feeds (Anime News Network and others), labelled by source. Open the source for the full story."));
  if (ctx.reddit) side.append(ctx.reddit());
  grid.append(main, side);
  page.append(grid);
  return page;
};

function anTrailersView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Trailers"), anNote("Official trailers AniList links for airing and upcoming titles. Videos load from YouTube only when you press play."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const list = index.anime.filter((m) => m.trailer && ["RELEASING", "NOT_YET_RELEASED"].includes(m.status)).slice(0, 36);
    if (!list.length) return anEmpty("No trailers in the snapshot.");
    const grid = element("div", "an-trailer-grid");
    for (const m of list) {
      const item = element("div", "an-trailer-item");
      item.append(anTrailer(m.trailer, anTitleOf(m)), anLink(anHref(m), anTitleOf(m)), element("small", "", [anFormat(m), m.status === "NOT_YET_RELEASED" ? (anSeasonText(m) || "upcoming") : "airing"].filter(Boolean).join(" · ")));
      grid.append(item);
    }
    return grid;
  }, { height: 400 });
  return page;
}

function anGalleryView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Gallery"), anNote("Official banners and covers as published on AniList. Images stay on AniList's servers."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const list = index.anime.filter((m) => m.banner).slice(0, 48);
    const grid = element("div", "an-gallery");
    for (const m of list) {
      const link = anLink(anHref(m), "", "an-gallery-item");
      const img = document.createElement("img");
      img.src = m.banner;
      img.alt = `${anTitleOf(m)} banner`;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      link.append(img, element("span", "", anTitleOf(m)));
      grid.append(link);
    }
    return grid;
  }, { height: 400 });
  return page;
}

function anStreamingView(route) {
  const params = anParams(route.raw);
  const id = Number(params.get("id")) || 0;
  const page = element("div");
  page.append(element("h2", "an-page-title", "Where to watch"), anNote("Official links from AniList plus regional providers from TMDB (JustWatch data) when Wikidata links the title to TMDB."));
  const input = element("input", "an-input");
  input.placeholder = "Find a title…";
  input.setAttribute("aria-label", "Find a title");
  const suggest = element("div", "an-suggest");
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await anSearch(input.value, { types: ["anime"], limit: 6 }) : [];
      suggest.replaceChildren(...hits.map((h) => anButton(h.name, () => anSetParams("#anime/news/streaming", new URLSearchParams({ id: h.id })), "an-chip")));
    }, 200);
  });
  const filters = element("div", "an-filters");
  filters.append(input, suggest);
  page.append(filters);
  if (!id) return page;
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const ctx = await anLoadTitle(id);
    const official = anCard("Official links", { kicker: "AniList" });
    const streams = (ctx.detail.links || []).filter((l) => l[2] === "STREAMING");
    const list = element("div", "an-link-list");
    for (const [site, url, , lang] of streams) list.append(anExternal(url, `${site}${lang ? ` (${lang})` : ""}`, "an-link-pill"));
    official.append(streams.length ? list : anEmpty("AniList lists no official streaming links."));
    const grid = element("div", "an-title-grid is-even");
    grid.append(official, anProvidersCard(ctx.media));
    return [anHero(ctx.media, "Where to watch"), grid];
  }, { height: 300 });
  return page;
}

// ---------- catalog analytics ----------

anViews.stats = function stats(route) {
  if (route.sub === "franchises") return anFranchiseDirectory();
  const page = element("div", "an-analytics");
  page.append(element("h2", "an-page-title", "Catalog analytics"), anNote("Computed from the AniList snapshot (its most popular titles plus recent seasons), so it describes that sample, not all anime ever made. Averages show how many titles they include."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const anime = index.anime;
    const scored = anime.filter((m) => m.score);
    const avg = (list) => (list.length ? Math.round(list.reduce((a, m) => a + m.score, 0) / list.length) : null);
    const row = element("div", "an-stat-row");
    row.append(anStat(anime.length.toLocaleString(), "anime"), anStat(index.manga.length.toLocaleString(), "manga & novels"), anStat(index.studios.size.toLocaleString(), "companies"),
      anStat(`${avg(scored)}%`, "average AniList score", `${scored.length.toLocaleString()} scored titles`));
    const grid = element("div", "an-title-grid is-even");
    const card = (title, node, kicker = "") => { const c = anCard(title, { kicker }); c.append(node); grid.append(c); };
    const by = (key) => { const map = new Map(); for (const m of anime) { const k = key(m); if (k !== null && k !== undefined && k !== "") map.set(k, [...(map.get(k) || []), m]); } return map; };
    const decades = [...by((m) => (m.year ? Math.floor(m.year / 10) * 10 : null))].sort((a, b) => a[0] - b[0]);
    card("Titles by decade", anBars(decades.map(([d, l]) => [`${d}s`, l.length, `#anime/database?decade=${d}`])));
    card("Average score by decade", anBars(decades.map(([d, l]) => { const s = l.filter((m) => m.score); return [`${d}s (${s.length})`, avg(s) || 0]; }), { format: (v) => `${v}%`, max: 100 }), "AniList average, titles with a score");
    card("Formats", anBars([...by((m) => m.format)].sort((a, b) => b[1].length - a[1].length).map(([f, l]) => [anFormatLabels[f] || f, l.length, `#anime/database?format=${f}`])));
    card("Source material", anBars([...by((m) => m.source)].sort((a, b) => b[1].length - a[1].length).map(([s, l]) => [anSourceLabels[s] || s, l.length, `#anime/database?source=${s}`])));
    const genres = new Map();
    for (const m of anime) for (const g of m.genres || []) genres.set(g, [...(genres.get(g) || []), m]);
    card("Genres", anBars([...genres].sort((a, b) => b[1].length - a[1].length).map(([g, l]) => [g, l.length, `#anime/database?genre=${encodeURIComponent(g)}`])));
    card("Highest-scoring genres", anBars([...genres].filter(([, l]) => l.filter((m) => m.score).length >= 30).map(([g, l]) => [`${g} (${l.filter((m) => m.score).length})`, avg(l.filter((m) => m.score))]).sort((a, b) => b[1] - a[1]), { format: (v) => `${v}%`, max: 100 }), "30+ scored titles");
    const studios = new Map();
    for (const m of anime) for (const [id, anim, main] of m.studios || []) if (anim && main) studios.set(id, [...(studios.get(id) || []), m]);
    card("Most titles (animation studios)", anBars([...studios].sort((a, b) => b[1].length - a[1].length).slice(0, 15).map(([id, l]) => [index.studios.get(id)?.name || id, l.length, `#anime/studio/${id}`])));
    card("Highest average score (studios)", anBars([...studios].filter(([, l]) => l.filter((m) => m.score).length >= 10).map(([id, l]) => [`${index.studios.get(id)?.name || id} (${l.filter((m) => m.score).length})`, avg(l.filter((m) => m.score)), `#anime/studio/${id}`]).sort((a, b) => b[1] - a[1]).slice(0, 15), { format: (v) => `${v}%`, max: 100 }), "10+ scored titles");
    const eps = [...by((m) => (m.year && m.format === "TV" && m.episodes ? Math.floor(m.year / 5) * 5 : null))].sort((a, b) => a[0] - b[0]);
    card("Average TV episode count", anBars(eps.map(([y, l]) => [`${y}–${y + 4} (${l.length})`, Math.round(l.reduce((a, m) => a + m.episodes, 0) / l.length)]), { format: (v) => `${v} ep` }), "TV series, by start year");
    const countries = [...by((m) => m.country)].sort((a, b) => b[1].length - a[1].length);
    card("Country of origin", anBars(countries.map(([c, l]) => [c, l.length, `#anime/database?country=${c}`])));
    return [row, grid];
  }, { height: 500 });
  return page;
};

// ---------- history ----------

anViews.history = function history(route) {
  if (route.sub === "today") return anOnThisDayView();
  const params = anParams(route.raw);
  const page = element("div", "an-history");
  page.append(element("h2", "an-page-title", "Anime history"), anNote("A timeline from AniList start dates (the most popular titles of each year in the snapshot) and studio founding dates from Wikidata."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, studios] = await Promise.all([anIndex(), anStudiosData().catch(() => ({}))]);
    const years = [...new Set(index.anime.map((m) => m.year).filter(Boolean))].sort((a, b) => a - b);
    if (!years.length) return anEmpty("No dated titles.");
    const decade = Number(params.get("decade")) || Math.floor(years[years.length - 1] / 10) * 10;
    const decades = [...new Set(years.map((y) => Math.floor(y / 10) * 10))];
    const nodes = [anChipRow(decades.map((d) => [String(d), `${d}s`]), String(decade), (v) => anSetParams("#anime/history", new URLSearchParams({ decade: v })), "Decade")];
    const founded = new Map();
    for (const s of Object.values(studios)) if (s.founded && s.anim) { const y = Number(String(s.founded).slice(0, 4)); founded.set(y, [...(founded.get(y) || []), s]); }
    const timeline = element("ol", "an-timeline");
    for (const year of years.filter((y) => y >= decade && y < decade + 10).reverse()) {
      const li = element("li", "an-timeline-year");
      li.append(element("b", "an-timeline-label", String(year)));
      const body = element("div");
      const top = index.anime.filter((m) => m.year === year).slice(0, 8);
      body.append(anRow(top));
      for (const s of founded.get(year) || []) {
        const p = element("p", "an-muted");
        p.append("🏢 ", anLink(`#anime/studio/${s.id}`, s.n), ` founded${String(s.founded).length > 4 ? ` ${anDate(s.founded)}` : ""}`);
        body.append(p);
      }
      li.append(body);
      timeline.append(li);
    }
    nodes.push(timeline);
    return nodes;
  }, { height: 500 });
  return page;
};

function anOnThisDayView() {
  const page = element("div");
  const today = new Date();
  page.append(element("h2", "an-page-title", `On this day — ${anDate(today.toISOString(), { month: "long", day: "numeric" })}`), anNote("Premieres and series finales with a full date on AniList, plus studios founded on this day (Wikidata)."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, studios] = await Promise.all([anIndex(), anStudiosData().catch(() => ({}))]);
    const md = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const full = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
    const premieres = index.media.filter((m) => full(m.start) && m.start.slice(5) === md && m.start.slice(0, 4) < String(today.getFullYear())).sort((a, b) => a.start.localeCompare(b.start));
    const finales = index.anime.filter((m) => full(m.end) && m.end.slice(5) === md && m.end !== m.start && m.end.slice(0, 4) < String(today.getFullYear())).sort((a, b) => a.end.localeCompare(b.end));
    const nodes = [];
    const card = (title, list, field) => {
      const c = anCard(`${title} (${list.length})`);
      if (!list.length) c.append(anEmpty("None recorded."));
      const ol = element("ol", "an-timeline is-compact");
      for (const m of list.slice(0, 60)) {
        const li = element("li", "an-timeline-year");
        li.append(element("b", "an-timeline-label", m[field].slice(0, 4)), anPosterCard(m, { note: `${anFormat(m)} · ${today.getFullYear() - Number(m[field].slice(0, 4))} years ago` }));
        ol.append(li);
      }
      c.append(ol);
      nodes.push(c);
    };
    card("Premiered", premieres, "start");
    card("Ended", finales, "end");
    const born = Object.values(studios).filter((s) => /^\d{4}-\d{2}-\d{2}/.test(s.founded || "") && s.founded.slice(5, 10) === md);
    if (born.length) {
      const c = anCard("Studios founded");
      const list = element("ul", "an-mini-list");
      for (const s of born) { const li = element("li"); li.append(anLink(`#anime/studio/${s.id}`, s.n), element("small", "", s.founded.slice(0, 4))); list.append(li); }
      c.append(list);
      nodes.push(c);
    }
    return nodes;
  }, { height: 400 });
  return page;
}
