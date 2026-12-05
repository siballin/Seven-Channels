// Anime hub: studios (animation studios apart from producers and licensors), staff, voice actors and characters, the
// creative network (director–studio, composer–director, co-credits and co-casts from AniList credits), and the Sakuga
// lab (AniList key-animation and animation-director credits by episode, with links out to Sakugabooru; no clips hosted).

anViews.people = function people(route) {
  const sub = route.sub || "";
  if (sub === "staff") return anPeopleDirectory(route, "staff");
  if (sub === "voices") return anPeopleDirectory(route, "voices");
  if (sub === "characters") return anCharacterDirectory(route);
  if (sub === "network") return anNetworkView(route);
  if (sub === "sakuga") return anSakugaView(route);
  return anStudioDirectory(route);
};

// ---------- studios ----------

function anStudioDirectory(route) {
  const params = anParams(route.raw);
  const kind = params.get("kind") || "anim";
  const page = element("div");
  page.append(element("h2", "an-page-title", "Studios"));
  page.append(anChipRow([["anim", "Animation studios"], ["other", "Producers & licensors"]], kind, (v) => anSetParams("#anime/people", new URLSearchParams({ kind: v })), "Kind"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    const list = [...index.studios.values()].filter((s) => (kind === "anim" ? s.anim : !s.anim));
    const grid = element("div", "an-studio-grid");
    for (const s of list.slice(0, 240)) {
      const works = index.anime.filter((m) => (m.studios || []).some(([id, , main]) => id === s.id && (main || !s.anim))).sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
      const card = anLink(`#anime/studio/${s.id}`, "", "an-studio-card");
      const covers = element("span", "an-studio-covers");
      works.slice(0, 3).forEach((m) => covers.append(anCover(m, "an-cover is-tiny")));
      const scored = works.filter((m) => m.score);
      card.append(covers, element("strong", "", s.name), element("small", "", [`${s.count} titles`, scored.length ? `avg ${Math.round(scored.reduce((a, m) => a + m.score, 0) / scored.length)}%` : "", s.founded ? `est. ${String(s.founded).slice(0, 4)}` : ""].filter(Boolean).join(" · ")));
      grid.append(card);
    }
    return [grid, anNote("AniList marks which companies are animation studios; the rest are producers, licensors and distributors. Counts are titles in the snapshot.")];
  }, { height: 400 });
  return page;
}

anViews.studio = function studioPage(route) {
  const page = element("div", "an-entity-page");
  anAsync(page, async () => {
    const [index, studios] = await Promise.all([anIndex(), anStudiosData().catch(() => ({}))]);
    const id = Number(route.id);
    const s = studios[String(id)] || null;
    const row = index.studios.get(id);
    if (!s && !row) return anEmpty("This studio isn't in the snapshot.");
    const name = s?.n || row.name;
    anRemember({ href: `#anime/studio/${id}`, title: name, kind: "Studio" });
    const works = (s?.media || []).map(([mid, main]) => [index.byId.get(mid), main]).filter(([m]) => m).sort((a, b) => String(b[0].start || "").localeCompare(String(a[0].start || "")));
    const main = works.filter(([, isMain]) => isMain).map(([m]) => m);
    const supporting = works.filter(([, isMain]) => !isMain).map(([m]) => m);
    const head = element("div", "an-entity-head");
    const text = element("div");
    text.append(element("span", "an-kicker", (s?.anim ?? row?.anim) ? "Animation studio" : "Company"), element("h2", "an-page-title", name),
      element("p", "an-muted", [s?.founded ? `Founded ${anDate(s.founded)}` : "", `${works.length} titles in the snapshot`].filter(Boolean).join(" · ")));
    const links = element("div", "an-link-list");
    links.append(anExternal(`https://anilist.co/studio/${id}`, "AniList", "an-link-pill"));
    if (s?.website) links.append(anExternal(s.website, "Website", "an-link-pill"));
    if (s?.qid) links.append(anExternal(`https://www.wikidata.org/wiki/${s.qid}`, "Wikidata", "an-link-pill"));
    text.append(links);
    head.append(text, anFavButton({ key: `studio:${id}`, kind: "studio", title: name, href: `#anime/studio/${id}` }));
    const scored = main.filter((m) => m.score);
    const stats = element("div", "an-stat-row");
    stats.append(anStat(main.length, (s?.anim ?? true) ? "as main studio" : "as company"), anStat(scored.length ? `${Math.round(scored.reduce((a, m) => a + m.score, 0) / scored.length)}%` : "—", "average AniList score", `${scored.length} rated`),
      anStat(anEntries().filter((e) => main.some((m) => m.id === Number(e.meta?.id))).length, "on your list"));
    const genres = new Map(), years = new Map();
    for (const m of main) {
      for (const g of m.genres || []) genres.set(g, (genres.get(g) || 0) + 1);
      if (m.year) years.set(m.year, (years.get(m.year) || 0) + 1);
    }
    const profile = element("div", "an-title-grid is-even");
    const g = anCard("Genres");
    g.append(anBars([...genres].sort((a, b) => b[1] - a[1]).slice(0, 10)));
    const y = anCard("Output by year");
    y.append(anBars([...years].sort((a, b) => b[0] - a[0]).slice(0, 15).map(([year, n]) => [String(year), n])));
    profile.append(g, y);
    const best = anCard("Highest rated");
    best.append(anRow([...main].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 12)));
    const all = anCard(`All titles (${main.length})`);
    all.append(anGrid(main));
    // Frequent directors at this studio, from the creative network (director–studio edges).
    const directors = anCard("Directors who work here most", { kicker: "From AniList credits" });
    anAsync(directors, async () => {
      const [edges, people] = await Promise.all([anGraph(), anPeople().catch(() => null)]);
      const rows = edges.filter(([a, b, , k]) => k === "director-studio" && b === `s${id}`).sort((a, b) => b[2] - a[2]).slice(0, 12);
      if (!rows.length) return anEmpty("No director credits for this studio in the snapshot.");
      return anBars(rows.map(([a, , n]) => [people?.byId.get(Number(a.slice(1)))?.name || a, n, `#anime/person/${a.slice(1)}`]), { format: (v) => `${v} title${v === 1 ? "" : "s"}` });
    }, { height: 120 });
    const nodes = [head, stats, profile, best, directors, all];
    if (supporting.length) { const c = anCard(`Supporting or other roles (${supporting.length})`); c.append(anRow(supporting.slice(0, 30))); nodes.push(c); }
    return nodes;
  }, { height: 400 });
  return page;
};

// ---------- people ----------

function anPeopleDirectory(route, kind) {
  const params = anParams(route.raw);
  const page = element("div");
  page.append(element("h2", "an-page-title", kind === "voices" ? "Voice actors" : "Staff"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const people = await anPeople();
    const q = params.get("q") || "";
    const lang = params.get("lang") || "";
    const occ = params.get("occ") || "";
    let list = kind === "voices" ? people.list.filter((p) => p.voices > 0) : people.list.filter((p) => p.credits > 0);
    const langs = [...new Set(people.list.filter((p) => p.voices > 0).map((p) => p.language).filter(Boolean))].sort();
    const occupations = [...new Map(people.list.flatMap((p) => p.occupations || []).map((o) => [o, o])).keys()].sort();
    if (lang) list = list.filter((p) => p.language === lang);
    if (occ) list = list.filter((p) => (p.occupations || []).includes(occ));
    if (q) list = list.filter((p) => [p.name, p.native, ...(p.alt || [])].some((n) => anMatch(q, n)));
    list = [...list].sort((a, b) => (kind === "voices" ? b.voices - a.voices : b.credits - a.credits));
    const base = `#anime/people/${kind}`;
    const filters = element("form", "an-filters");
    filters.addEventListener("submit", (event) => { event.preventDefault(); params.set("q", input.value.trim()); anSetParams(base, params); });
    const input = element("input", "an-input");
    input.type = "search";
    input.value = q;
    input.placeholder = "Name (any script)";
    input.setAttribute("aria-label", "Filter by name");
    filters.append(input, kind === "voices" ? anSelectFilter("Language", "lang", langs.map((l) => [l, l]), params, base) : anSelectFilter("Occupation", "occ", occupations.map((o) => [o, o]), params, base));
    const grid = element("div", "an-people-grid");
    for (const p of list.slice(0, 180)) {
      const card = anLink(`#anime/person/${p.id}`, "", "an-person-card");
      card.append(anPortrait(p.image, p.name, "lg"), element("strong", "", p.name), element("small", "", [p.native, kind === "voices" ? `${p.voices} roles${p.language ? ` · ${p.language}` : ""}` : `${p.credits} credits`].filter(Boolean).join(" · ")));
      grid.append(card);
    }
    return [filters, element("p", "an-muted", `${list.length.toLocaleString()} people`), grid, anNote("Counts are credits on titles in the snapshot, not full careers.")];
  }, { height: 400 });
  return page;
}

anViews.person = function personPage(route) {
  const page = element("div", "an-entity-page");
  anAsync(page, async () => {
    const id = Number(route.id);
    const [index, person] = await Promise.all([anIndex(), anPerson(id)]);
    let p = person;
    if (!p) {
      const live = await anAniList(`query ($id: Int) { Staff(id: $id) { id name { full native alternative } image { medium } primaryOccupations languageV2 description
        staffMedia(perPage: 50, sort: POPULARITY_DESC) { edges { staffRole node { id } } } characters(perPage: 50, sort: FAVOURITES_DESC) { edges { node { id name { full } } media { id } } } } }`, { id });
      const s = live?.Staff;
      if (!s) return anEmpty("This person isn't on AniList.");
      p = { id, n: s.name?.full, native: s.name?.native, alt: s.name?.alternative || [], img: s.image?.medium, occ: s.primaryOccupations || [], lang: s.languageV2 || "", desc: s.description || "",
        credits: (s.staffMedia?.edges || []).map((e) => [e.node.id, e.staffRole]), voices: (s.characters?.edges || []).flatMap((e) => (e.media || []).slice(0, 1).map((m) => [m.id, e.node.id, s.languageV2])), live: true };
    }
    anRemember({ href: `#anime/person/${id}`, title: p.n, kind: (p.occ || [])[0] || "Person" });
    const head = element("div", "an-entity-head");
    head.append(anPortrait(p.img, p.n, "xl"));
    const text = element("div");
    text.append(element("span", "an-kicker", (p.occ || []).join(" · ") || (p.voices?.length ? "Voice actor" : "Staff")), element("h2", "an-page-title", p.n));
    if (p.native || p.alt?.length) text.append(element("p", "an-muted", [p.native, ...(p.alt || [])].filter(Boolean).join(" · ")));
    const links = element("div", "an-link-list");
    links.append(anExternal(`https://anilist.co/staff/${id}`, "AniList", "an-link-pill"));
    if (p.qid) links.append(anExternal(`https://www.wikidata.org/wiki/${p.qid}`, "Wikidata", "an-link-pill"));
    if (p.mb) links.append(anExternal(`https://musicbrainz.org/artist/${p.mb}`, "MusicBrainz", "an-link-pill"));
    text.append(links);
    // The same person in the shared music database (Music Lab profile or K-pop artist), matched by MusicBrainz id or Wikidata QID only.
    if ((p.mb || p.qid) && typeof mcIndex === "function") {
      mcIndex().then((music) => {
        const entity = (p.mb && music.byMb.get(p.mb)) || (p.qid && music.byId.get(p.qid)) || null;
        if (!entity) return;
        const href = ["group", "idol", "soloist"].includes(entity.t) ? mcHref(entity) : mcPersonHref(entity);
        links.append(anLink(href, ["group", "idol", "soloist"].includes(entity.t) ? "K-pop profile" : "Music Lab profile", "an-link-pill is-internal"));
      }).catch(() => {});
    }
    head.append(text, anFavButton({ key: `person:${id}`, kind: "person", title: p.n, image: p.img, href: `#anime/person/${id}` }));
    const nodes = [head];
    if (p.desc) { const about = anCard("About"); about.append(anRichText(p.desc)); nodes.push(about); }
    const credits = (p.credits || []).map(([mid, role]) => [index.byId.get(mid), role]).filter(([m]) => m);
    const voices = (p.voices || []).map(([mid, cid, lang]) => [index.byId.get(mid), cid, lang]).filter(([m]) => m);
    const stats = element("div", "an-stat-row");
    const scored = [...new Set(credits.map(([m]) => m))].filter((m) => m.score);
    stats.append(anStat(credits.length, "staff credits"), anStat(voices.length, "voice roles"),
      anStat(scored.length ? `${Math.round(scored.reduce((a, m) => a + m.score, 0) / scored.length)}%` : "—", "average AniList score", "titles in the snapshot"));
    nodes.push(stats);
    if (voices.length) {
      const chars = await anCharacters().catch(() => null);
      const card = anCard(`Voice roles (${voices.length})`);
      const grid = element("div", "an-cast-grid");
      for (const [m, cid, lang] of voices.sort((a, b) => String(b[0].start || "").localeCompare(String(a[0].start || "")))) {
        const c = chars?.byId.get(cid);
        const item = element("div", "an-cast");
        const who = anLink(`#anime/character/${cid}`, "", "an-cast-char");
        who.append(anPortrait(c?.image, c?.name || "", "md"), element("strong", "", c?.name || `Character ${cid}`), element("small", "", lang || ""));
        const on = anLink(anHref(m), "", "an-cast-va");
        on.append(anCover(m, "an-cover is-tiny"), element("span", "", anTitleOf(m)), element("small", "", String(m.year || "")));
        item.append(who, on);
        grid.append(item);
      }
      card.append(grid);
      nodes.push(card);
    }
    if (credits.length) {
      const groups = new Map();
      for (const [m, role] of credits) { const g = anRoleGroup(role); if (!groups.has(g)) groups.set(g, []); groups.get(g).push([m, role]); }
      const card = anCard(`Staff credits (${credits.length})`, { kicker: "Grouped by role" });
      for (const key of [...anRoleGroups.map(([k]) => k), "other"]) {
        const rows = groups.get(key);
        if (!rows) continue;
        card.append(element("h4", "an-subhead", `${anRoleLabels[key]} (${rows.length})`));
        const list = element("ul", "an-credit-list");
        for (const [m, role] of rows.sort((a, b) => String(b[0].start || "").localeCompare(String(a[0].start || "")))) {
          const li = element("li");
          li.append(element("small", "", String(m.year || "")), anLink(anHref(m), anTitleOf(m)), element("small", "an-muted", role));
          const eps = anRoleEpisodes(role);
          if (eps.length && key === "keyAnimation") li.append(element("small", "an-sakuga-eps", `eps ${eps.join(", ")}`));
          list.append(li);
        }
        card.append(list);
      }
      nodes.push(card);
      if (credits.some(([, role]) => ["keyAnimation", "animationDirector"].includes(anRoleGroup(role)))) {
        nodes.push(anExternal(`https://www.sakugabooru.com/post?tags=${encodeURIComponent(p.n.toLowerCase().replace(/\s+/g, "_"))}`, "Search Sakugabooru for this animator ↗", "an-mini-link"));
      }
    }
    nodes.push(anCollaborators(`p${id}`));
    if (p.live) nodes.push(anNote("Loaded live from AniList (not in the daily snapshot)."));
    return nodes;
  }, { height: 400 });
  return page;
};

/** Frequent collaborators from the creative network. */
function anCollaborators(node) {
  const card = anCard("Frequent collaborators", { kicker: "Shared AniList credits", more: `#anime/people/network?focus=${node}`, moreText: "Network" });
  anAsync(card, async () => {
    const [edges, people, index] = await Promise.all([anGraph(), anPeople().catch(() => null), anIndex()]);
    const rows = edges.filter(([a, b]) => a === node || b === node).map(([a, b, n, kind]) => [a === node ? b : a, n, kind]).sort((x, y) => y[1] - x[1]).slice(0, 16);
    if (!rows.length) return anEmpty("No repeat collaborations in the snapshot.");
    const kindText = { "director-studio": "directed for", "composer-director": "composer & director", co: "key staff together", cast: "cast together" };
    return anBars(rows.map(([other, n, kind]) => [`${other.startsWith("s") ? index.studios.get(Number(other.slice(1)))?.name : people?.byId.get(Number(other.slice(1)))?.name || other} · ${kindText[kind]}`, n,
      other.startsWith("s") ? `#anime/studio/${other.slice(1)}` : `#anime/person/${other.slice(1)}`]), { format: (v) => `${v}×` });
  }, { height: 120 });
  return card;
}

// ---------- characters ----------

function anCharacterDirectory(route) {
  const params = anParams(route.raw);
  const page = element("div");
  page.append(element("h2", "an-page-title", "Characters"), anNote("Descriptions can contain spoilers; they're hidden by default on character pages."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [chars, index] = await Promise.all([anCharacters(), anIndex()]);
    const q = params.get("q") || "";
    let list = chars.list;
    if (q) list = list.filter((c) => [c.name, c.native, ...(c.alt || [])].some((n) => anMatch(q, n)));
    const filters = element("form", "an-filters");
    const input = element("input", "an-input");
    input.type = "search";
    input.value = q;
    input.placeholder = "Character name";
    input.setAttribute("aria-label", "Filter characters");
    filters.append(input);
    filters.addEventListener("submit", (event) => { event.preventDefault(); anSetParams("#anime/people/characters", new URLSearchParams({ q: input.value.trim() })); });
    const grid = element("div", "an-people-grid");
    for (const c of list.slice(0, 180)) {
      const card = anLink(`#anime/character/${c.id}`, "", "an-person-card");
      const from = index.byId.get((c.media || [])[0]);
      card.append(anPortrait(c.image, c.name, "lg"), element("strong", "", c.name), element("small", "", [from ? anTitleOf(from) : "", c.favourites ? `♥ ${c.favourites.toLocaleString()}` : ""].filter(Boolean).join(" · ")));
      grid.append(card);
    }
    return [filters, grid];
  }, { height: 400 });
  return page;
}

anViews.character = function characterPage(route) {
  const page = element("div", "an-entity-page");
  anAsync(page, async () => {
    const id = Number(route.id);
    const [index, c, people] = await Promise.all([anIndex(), anCharacter(id), anPeople().catch(() => null)]);
    if (!c) return anEmpty("This character isn't in the snapshot.", anExternal(`https://anilist.co/character/${id}`, "Open on AniList", "an-button"));
    anRemember({ href: `#anime/character/${id}`, title: c.n, kind: "Character" });
    const media = (c.media || []).map(([mid, role]) => [index.byId.get(mid), role]).filter(([m]) => m);
    // Spoiler protection: the description shows only once you've started any title the character is in, unless allowed.
    const started = media.some(([m]) => anEntry(m.id) && (anProgress(anEntry(m.id), m).watched > 0 || anStatusOf(anEntry(m.id)) === "completed"));
    const head = element("div", "an-entity-head");
    head.append(anPortrait(c.img, c.n, "xl"));
    const text = element("div");
    text.append(element("span", "an-kicker", "Character"), element("h2", "an-page-title", c.n));
    if (c.native || c.alt?.length) text.append(element("p", "an-muted", [c.native, ...(c.alt || [])].filter(Boolean).join(" · ")));
    text.append(element("p", "an-muted", [c.gender, c.fav ? `${c.fav.toLocaleString()} AniList favourites` : ""].filter(Boolean).join(" · ")));
    head.append(text, anFavButton({ key: `character:${id}`, kind: "character", title: c.n, image: c.img, href: `#anime/character/${id}` }));
    const about = anCard("Description", { kicker: started ? "Spoilers inside are hidden" : "Hidden until you start their series" });
    if (!c.desc) about.append(anEmpty("AniList has no description."));
    else if (started || !anSpoilerSettings(animeGetState(), null).protect) about.append(anRichText(c.desc, { mediaId: media[0]?.[0]?.id }));
    else about.append(anButton("Show description (may contain spoilers)", (event) => event.currentTarget.replaceWith(anRichText(c.desc, { mediaId: media[0]?.[0]?.id })), "an-spoiler is-block"));
    const appears = anCard(`Appears in (${media.length})`);
    appears.append(anRow(media.map(([m]) => m), { note: (m) => `${media.find(([x]) => x === m)[1]?.toLowerCase() || ""} · ${anFormat(m)} ${m.year || ""}` }));
    const voiced = anCard("Voiced by");
    const list = element("div", "an-staff-list");
    for (const [pid, lang, mid] of c.voices || []) {
      const p = people?.byId.get(pid);
      const link = anLink(`#anime/person/${pid}`, "", "an-staff-item");
      link.append(anPortrait(p?.image, p?.name || "", "sm"), element("strong", "", p?.name || `Person ${pid}`), element("small", "", [lang, index.byId.get(mid) ? anTitleOf(index.byId.get(mid)) : ""].filter(Boolean).join(" · ")));
      list.append(link);
    }
    voiced.append(list.children.length ? list : anEmpty("No voice actors listed."));
    return [head, about, voiced, appears];
  }, { height: 400 });
  return page;
};

// ---------- creative network ----------

function anNetworkView(route) {
  const params = anParams(route.raw);
  const focus = params.get("focus") || "";
  const page = element("div", "an-network");
  page.append(element("h2", "an-page-title", "Creative network"), anNote("Who works with whom, from AniList credits in the snapshot: directors and the studios they direct for, composers and directors, key staff on the same titles (2+ times) and voice actors cast together (2+ times)."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [edges, people, index] = await Promise.all([anGraph(), anPeople(), anIndex()]);
    const nameOf = (node) => (node.startsWith("s") ? index.studios.get(Number(node.slice(1)))?.name : people.byId.get(Number(node.slice(1)))?.name) || node;
    const kinds = params.get("kind") || "";
    const degree = new Map();
    for (const [a, b, n, k] of edges) if (!kinds || k === kinds) { degree.set(a, (degree.get(a) || 0) + n); degree.set(b, (degree.get(b) || 0) + n); }
    const center = focus || [...degree].sort((x, y) => y[1] - x[1])[0]?.[0];
    const controls = element("div", "an-filters");
    controls.append(anChipRow([["", "All links"], ["director-studio", "Director–studio"], ["composer-director", "Composer–director"], ["co", "Key staff"], ["cast", "Voice casts"]], kinds,
      (v) => { params.set("kind", v); anSetParams("#anime/people/network", params); }, "Link type"));
    const input = element("input", "an-input");
    input.placeholder = "Centre on a person…";
    input.setAttribute("aria-label", "Centre the network on a person");
    const suggest = element("div", "an-suggest");
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const hits = input.value.trim().length > 1 ? await anSearch(input.value, { types: ["person", "studio"], limit: 6 }) : [];
        suggest.replaceChildren(...hits.map((h) => anButton(h.name, () => { params.set("focus", `${h.kind === "studio" ? "s" : "p"}${h.id}`); anSetParams("#anime/people/network", params); }, "an-chip")));
      }, 200);
    });
    controls.append(input, suggest);
    if (!center) return [controls, anEmpty("No network data in the snapshot.")];
    const neighbours = edges.filter(([a, b, , k]) => (a === center || b === center) && (!kinds || k === kinds)).map(([a, b, n, k]) => [a === center ? b : a, n, k]).sort((x, y) => y[1] - x[1]).slice(0, 24);
    return [controls, anEgoGraph(center, neighbours, nameOf), anCollaborators(center)];
  }, { height: 500 });
  return page;
}

/** A radial ego network: the centre with its strongest links; click a node to re-centre. */
function anEgoGraph(center, neighbours, nameOf) {
  const ns = "http://www.w3.org/2000/svg";
  const size = 560, mid = size / 2, radius = 210;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("class", "an-ego");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${nameOf(center)} and ${neighbours.length} collaborators`);
  const max = Math.max(1, ...neighbours.map((n) => n[1]));
  const colors = { "director-studio": "var(--an-c1)", "composer-director": "var(--an-c2)", co: "var(--an-c3)", cast: "var(--an-c4)" };
  neighbours.forEach(([node, n, kind], i) => {
    const angle = (i / neighbours.length) * Math.PI * 2 - Math.PI / 2;
    const x = mid + Math.cos(angle) * radius, y = mid + Math.sin(angle) * radius;
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", mid); line.setAttribute("y1", mid); line.setAttribute("x2", x); line.setAttribute("y2", y);
    line.setAttribute("stroke", colors[kind]);
    line.setAttribute("stroke-width", String(1 + (n / max) * 5));
    line.setAttribute("opacity", "0.55");
    svg.append(line);
    const link = document.createElementNS(ns, "a");
    link.setAttribute("href", `#anime/people/network?focus=${node}`);
    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("cx", x); circle.setAttribute("cy", y); circle.setAttribute("r", String(6 + (n / max) * 8));
    circle.setAttribute("fill", node.startsWith("s") ? "var(--an-c1)" : "var(--an-accent)");
    const label = document.createElementNS(ns, "text");
    label.setAttribute("x", x + (Math.cos(angle) >= 0 ? 16 : -16));
    label.setAttribute("y", y + 4);
    label.setAttribute("text-anchor", Math.cos(angle) >= 0 ? "start" : "end");
    label.textContent = `${nameOf(node)} (${n})`;
    const title = document.createElementNS(ns, "title");
    title.textContent = `${nameOf(node)}: ${n} shared · ${kind}`;
    link.append(circle, label, title);
    svg.append(link);
  });
  const centre = document.createElementNS(ns, "circle");
  centre.setAttribute("cx", mid); centre.setAttribute("cy", mid); centre.setAttribute("r", "18");
  centre.setAttribute("fill", "var(--an-accent)");
  const label = document.createElementNS(ns, "text");
  label.setAttribute("x", mid); label.setAttribute("y", mid + 38);
  label.setAttribute("text-anchor", "middle");
  label.setAttribute("class", "is-centre");
  label.textContent = nameOf(center);
  svg.append(centre, label);
  const wrap = element("div", "an-ego-wrap");
  const legend = element("div", "an-legend");
  for (const [k, text] of [["director-studio", "Director–studio"], ["composer-director", "Composer–director"], ["co", "Key staff"], ["cast", "Voice cast"]]) {
    const item = element("span");
    const swatch = element("i");
    swatch.style.background = colors[k];
    item.append(swatch, text);
    legend.append(item);
  }
  const href = center.startsWith("s") ? `#anime/studio/${center.slice(1)}` : `#anime/person/${center.slice(1)}`;
  wrap.append(svg, legend, anLink(href, `Open ${nameOf(center)} →`, "an-mini-link"));
  return wrap;
}

// ---------- sakuga lab ----------

function anSakugaView(route) {
  const params = anParams(route.raw);
  const titleId = Number(params.get("title")) || 0;
  const page = element("div", "an-sakuga");
  page.append(element("h2", "an-page-title", "Sakuga lab"), anNote("Animation credits by episode as listed on AniList (\"credited on AniList\"), with searches on Sakugabooru for the people. Pick a title."));
  const picker = element("div", "an-filters");
  const input = element("input", "an-input");
  input.placeholder = "Find a title…";
  input.setAttribute("aria-label", "Find a title for the Sakuga lab");
  const suggest = element("div", "an-suggest");
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await anSearch(input.value, { types: ["anime"], limit: 6 }) : [];
      suggest.replaceChildren(...hits.map((h) => anButton(h.name, () => anSetParams("#anime/people/sakuga", new URLSearchParams({ title: h.id })), "an-chip")));
    }, 200);
  });
  picker.append(input, suggest);
  page.append(picker);
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    if (!titleId) {
      const picks = index.anime.filter((m) => m.status === "RELEASING").slice(0, 12);
      const card = anCard("Airing now");
      card.append(anRow(picks, { note: () => "Open in the lab" }));
      card.querySelectorAll("a.an-poster").forEach((a, i) => { a.href = `#anime/people/sakuga?title=${picks[i].id}`; });
      return card;
    }
    const ctx = await anLoadTitle(titleId);
    const rows = ctx.detail.staff.filter(([, role]) => ["keyAnimation", "animationDirector", "episodeDirector", "storyboard"].includes(anRoleGroup(role)));
    const byEpisode = new Map();
    const general = [];
    for (const [pid, role] of rows) {
      const eps = anRoleEpisodes(role);
      if (!eps.length) general.push([pid, role]);
      for (const ep of eps) { if (!byEpisode.has(ep)) byEpisode.set(ep, []); byEpisode.get(ep).push([pid, role]); }
    }
    const head = anCard(anTitleOf(ctx.media), { kicker: "Sakuga lab", more: anHref(ctx.media), moreText: "Title page" });
    head.append(element("p", "an-muted", `${rows.length} animation-related credits listed${ctx.detail.staffMore ? " (AniList's list is longer than the snapshot holds)" : ""}.`));
    const nodes = [head];
    const settings = anSpoilerSettings(animeGetState(), titleId);
    const watched = anEntry(titleId) ? anProgress(anEntry(titleId), ctx.media).watched : 0;
    for (const ep of [...byEpisode.keys()].sort((a, b) => a - b)) {
      const card = anCard(`Episode ${ep}`);
      if (!anEpisodeVisible(ep, watched, settings) && settings.protect) card.classList.add("is-ahead");
      const list = element("div", "an-staff-list");
      for (const [pid, role] of byEpisode.get(ep)) {
        const p = ctx.peopleById.get(pid);
        const item = element("div", "an-staff-item");
        item.append(anLink(`#anime/person/${pid}`, p?.name || `Person ${pid}`), element("small", "", role.replace(/\s*\(eps?[^)]*\)/i, "")),
          anExternal(`https://www.sakugabooru.com/post?tags=${encodeURIComponent((p?.name || "").toLowerCase().replace(/\s+/g, "_"))}`, "Sakugabooru ↗", "an-mini-link"));
        list.append(item);
      }
      card.append(list);
      nodes.push(card);
    }
    if (general.length) {
      const card = anCard("Credited without episode numbers");
      card.append(anBars(general.map(([pid, role]) => [`${ctx.peopleById.get(pid)?.name || pid} — ${role}`, 1, `#anime/person/${pid}`]), { format: () => "" }));
      nodes.push(card);
    }
    if (!rows.length) nodes.push(anEmpty("AniList lists no animation credits for this title in the snapshot."));
    nodes.push(anNote("Sakugabooru tags don't always match AniList's romanisation; search there if a link finds nothing."));
    return nodes;
  }, { height: 300 });
  return page;
}
