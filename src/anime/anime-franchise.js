// Anime hub: franchises (connected AniList relations), viewing orders, adaptations and manga (database, reading
// tracker). Orders: release order, main story along SEQUEL links, everything, and alternative versions — all computed
// from AniList relations. A "recommended" order appears only when data/anime-curated/watch-orders.json cites a source.
// How much of a manga an anime adapts isn't in any source we use, so it's never estimated.

const anRelationLabels = { PREQUEL: "prequel", SEQUEL: "sequel", PARENT: "parent story", SIDE_STORY: "side story", SPIN_OFF: "spin-off", ALTERNATIVE: "alternative version",
  SUMMARY: "summary", COMPILATION: "compilation", CONTAINS: "contains", SOURCE: "source", ADAPTATION: "adaptation", CHARACTER: "shares characters", OTHER: "other" };

const anCurated = () => anLoad("data/anime-curated/watch-orders.json").then((d) => d.orders || []).catch(() => []);

async function anFranchiseOf(id) {
  const franchises = await anFranchises().catch(() => []);
  return franchises.find((f) => f.members.includes(Number(id))) || null;
}

function anTitleFranchise(m) {
  const box = element("div");
  anAsync(box, async () => {
    const group = await anFranchiseOf(m.id);
    if (!group) return anEmpty("No related titles in the snapshot. The Overview tab lists AniList's relations for this title.");
    return anFranchiseBody(group, m.id);
  }, { height: 300 });
  return box;
}

anViews.franchise = function franchisePage(route) {
  const page = element("div", "an-entity-page");
  anAsync(page, async () => {
    const franchises = await anFranchises();
    const group = franchises.find((f) => f.id === Number(route.id)) || franchises.find((f) => f.members.includes(Number(route.id)));
    if (!group) return anEmpty("This franchise isn't in the snapshot.");
    anRemember({ href: `#anime/franchise/${group.id}`, title: group.title, kind: "Franchise" });
    return [element("span", "an-kicker", "Franchise"), element("h2", "an-page-title", group.title), await anFranchiseBody(group, null)];
  }, { height: 400 });
  return page;
};

async function anFranchiseBody(group, currentId) {
  const [index, curated] = await Promise.all([anIndex(), anCurated()]);
  const box = element("div", "an-franchise");
  const cited = curated.find((c) => c.members?.some((id) => group.members.includes(id)));
  const modes = [["release", "Release order"], ["mainStory", "Main story"], ["completionist", "Everything"], ["alternative", "Alternative versions"], ...(cited ? [["curated", "Recommended (cited)"]] : [])];
  let mode = anLocal().franchiseMode && modes.some(([k]) => k === anLocal().franchiseMode) ? anLocal().franchiseMode : "release";
  const anime = group.members.map((id) => index.byId.get(id)).filter((m) => m?.type === "ANIME");
  const done = anime.filter((m) => anEntry(m.id) && anStatusOf(anEntry(m.id)) === "completed").length;
  const hours = anime.reduce((a, m) => a + (m.episodes || 0) * (m.duration || 0), 0) / 60;
  const summary = element("div", "an-stat-row");
  summary.append(anStat(anime.length, "anime entries"), anStat(group.members.length - anime.length, "manga & novels"), anStat(`${done}/${anime.length}`, "completed by you"),
    anStat(`${Math.round(hours)} h`, "to watch everything", "episodes × length"));
  const list = element("ol", "an-order");
  const draw = () => {
    list.replaceChildren();
    const order = anFranchiseOrder(group, index.byId, mode, cited || null);
    if (!order.length) list.append(element("li", "an-muted", mode === "alternative" ? "No alternative versions are linked." : "Nothing to order."));
    for (const m of order) {
      const li = element("li", `an-order-item${m.id === currentId ? " is-current" : ""}`);
      li.style.setProperty("--n",Math.min(list.childElementCount,10));
      if(m.year)li.dataset.year=String(m.year);
      const entry = anEntry(m.id);
      const link = anLink(anHref(m), "", "an-order-link");
      const edge = group.edges.find(([a, b]) => b === m.id && group.members.includes(a));
      link.append(anCover(m, "an-cover is-tiny"));
      const text = element("span");
      text.append(element("strong", "", anTitleOf(m)), element("small", "", [anFormat(m), m.year, m.episodes ? `${m.episodes} ep` : "", edge ? anRelationLabels[edge[2]] : ""].filter(Boolean).join(" · ")));
      link.append(text);
      li.append(link, element("span", `an-order-mark${entry ? ` is-${anStatusOf(entry)}` : ""}`, entry ? anStatusLabels[anStatusOf(entry)] : "Not on your list"));
      list.append(li);
    }
  };
  const chips = anChipRow(modes, mode, (v) => {
    mode = v;
    anSaveLocal({ franchiseMode: v });
    chips.querySelectorAll(".an-chip").forEach((c, i) => c.setAttribute("aria-pressed", String(modes[i][0] === v)));
    note.textContent = anOrderNote(v, cited);
    draw();
  }, "Viewing order");
  const note = anNote(anOrderNote(mode, cited));
  draw();
  const sources = group.members.map((id) => index.byId.get(id)).filter((m) => m && m.type === "MANGA");
  const sourceCard = anCard("Source material", { kicker: "Manga & novels in this franchise" });
  sourceCard.append(sources.length ? anRow(sources, { note: (m) => [anFormat(m), m.chapters ? `${m.chapters} ch` : "", m.volumes ? `${m.volumes} vol` : "", m.status === "RELEASING" ? "publishing" : m.status === "FINISHED" ? "finished" : ""].filter(Boolean).join(" · ") }) : anEmpty("No manga or novels linked."));
  sourceCard.append(anNote("How far each anime adapts the source isn't documented in AniList or Wikidata, so it isn't shown."));
  const relations = anCard("All links", { kicker: "AniList relations" });
  const rel = element("ul", "an-mini-list");
  for (const [a, b, type] of group.edges.slice(0, 120)) {
    const x = index.byId.get(a), y = index.byId.get(b);
    if (!x || !y) continue;
    const li = element("li");
    li.append(anLink(anHref(x), anTitleOf(x)), element("small", "an-rel", ` → ${anRelationLabels[type] || type} → `), anLink(anHref(y), anTitleOf(y)));
    rel.append(li);
  }
  relations.append(rel);
  const jump=element("div","sc-years");
  const years=[...new Set(group.members.map(id=>index.byId.get(id)?.year).filter(Boolean))].sort((a,b)=>a-b);
  if(years.length>1){
    for(const year of years){
      const button=element("button","sc-action",String(year));button.type="button";
      button.onclick=()=>{
        const item=Array.from(list.children).find(row=>row.dataset.year===String(year));
        if(item){item.querySelector("a")?.focus({preventScroll:true});item.scrollIntoView({block:"center"});}
      };
      jump.append(button);
    }
    const sync=()=>{for(const button of jump.children)button.hidden=!Array.from(list.children).some(row=>row.dataset.year===button.textContent)};
    chips.addEventListener("click",sync);sync();
  }
  box.append(summary, chips, note, jump, list, sourceCard, relations);
  return box;
}

function anOrderNote(mode, cited) {
  return {
    release: "Every anime entry by start date (AniList dates).",
    mainStory: "TV series, films and ONAs following AniList's sequel links from the earliest entry; side stories, recaps and specials are skipped.",
    completionist: "All anime entries, by start date — including specials, OVAs and recaps.",
    alternative: "Entries AniList links as alternative versions (remakes or retellings).",
    curated: cited ? `Order from ${cited.source}${cited.url ? ` (${cited.url})` : ""}.` : "",
  }[mode] || "";
}

/** Franchise directory (under Statistics → Franchises). */
function anFranchiseDirectory() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Franchises"), anNote("Groups of titles connected by AniList relations (sequels, side stories, adaptations…), named after their most popular anime."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, franchises] = await Promise.all([anIndex(), anFranchises()]);
    const grid = element("div", "an-franchise-grid");
    for (const f of franchises.slice(0, 150)) {
      const members = f.members.map((id) => index.byId.get(id)).filter(Boolean);
      const anime = members.filter((m) => m.type === "ANIME");
      const lead = index.byId.get(f.id);
      const done = anime.filter((m) => anEntry(m.id) && anStatusOf(anEntry(m.id)) === "completed").length;
      const card = anLink(`#anime/franchise/${f.id}`, "", "an-franchise-card");
      if (lead) card.append(anCover(lead, "an-cover is-small"));
      const text = element("span");
      text.append(element("strong", "", f.title), element("small", "", `${anime.length} anime · ${members.length - anime.length} manga/novels${done ? ` · ${done} completed` : ""}`));
      const bar = element("span", "an-progress");
      bar.style.setProperty("--p", String(anime.length ? done / anime.length : 0));
      text.append(bar);
      card.append(text);
      grid.append(card);
    }
    return franchises.length ? grid : anEmpty("No franchises in the snapshot yet.");
  }, { height: 400 });
  return page;
}

// ---------- manga ----------

anViews.manga = function manga(route) {
  if (route.sub === "reading") return anReadingView();
  if (route.sub === "adaptations") return anAdaptationsView();
  return anDatabaseView(route, "MANGA");
};

function anReadingView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Reading tracker"), anNote("Manga and novel progress (chapters and volumes) is kept apart from anime episodes."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const records = animeGetState().manga;
    if (!records.length) return anEmpty("Add manga from any manga page.", anLink("#anime/manga", "Browse manga", "an-button"));
    const nodes = [];
    for (const [status, label] of anMangaStatuses) {
      const rows = records.filter((r) => r.status === status);
      if (!rows.length) continue;
      const card = anCard(`${label} (${rows.length})`);
      for (const r of rows) {
        const m = index.byId.get(r.mid) || { id: r.mid, type: "MANGA", english: r.title };
        const row = element("div", "an-media-row");
        const link = anLink(anHref(m), "", "an-media-row-link");
        const text = element("span");
        text.append(element("strong", "", anTitleOf(m) || r.title), element("small", "", [`ch ${r.chapter || 0}${m.chapters ? `/${m.chapters}` : ""}`, `vol ${r.volume || 0}${m.volumes ? `/${m.volumes}` : ""}`, r.rating ? `${r.rating}/10` : ""].filter(Boolean).join(" · ")));
        link.append(anCover(m, "an-cover is-small"), text);
        row.append(link, anReadingControls(m, anRefresh));
        card.append(row);
      }
      nodes.push(card);
    }
    return nodes;
  }, { height: 300 });
  return page;
}

function anAdaptationsView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Adaptations"), anNote("Manga and novels with anime adaptations in the snapshot, linked through AniList's ADAPTATION / SOURCE relations. Coverage of the source isn't documented, so it isn't estimated."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, franchises] = await Promise.all([anIndex(), anFranchises()]);
    const rows = [];
    for (const f of franchises) {
      for (const [a, b, rel] of f.edges) {
        const x = index.byId.get(a), y = index.byId.get(b);
        if (!x || !y) continue;
        if (rel === "ADAPTATION" && x.type === "MANGA" && y.type === "ANIME") rows.push([x, y]);
        if (rel === "SOURCE" && x.type === "ANIME" && y.type === "MANGA") rows.push([y, x]);
      }
    }
    const bySource = new Map();
    for (const [src, anime] of rows) { if (!bySource.has(src.id)) bySource.set(src.id, { src, anime: new Map() }); bySource.get(src.id).anime.set(anime.id, anime); }
    const list = [...bySource.values()].sort((a, b) => (b.src.popularity || 0) - (a.src.popularity || 0)).slice(0, 80);
    if (!list.length) return anEmpty("No adaptations linked in the snapshot yet.");
    const box2 = element("div", "an-adapt-list");
    for (const { src, anime } of list) {
      const row = element("div", "an-adapt");
      row.append(anPosterCard(src, { note: [anFormat(src), src.chapters ? `${src.chapters} ch` : "", src.status === "RELEASING" ? "still publishing" : "finished"].filter(Boolean).join(" · ") }));
      const arrow = element("span", "an-adapt-arrow", "→");
      arrow.setAttribute("aria-hidden", "true");
      const adaptations = element("div", "an-row");
      [...anime.values()].sort((a, b) => String(a.start || "").localeCompare(String(b.start || ""))).forEach((m) => adaptations.append(anPosterCard(m)));
      row.append(arrow, adaptations);
      box2.append(row);
    }
    return box2;
  }, { height: 400 });
  return page;
}
