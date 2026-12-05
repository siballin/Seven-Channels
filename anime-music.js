// Anime hub: music. Openings, endings and insert songs from AnimeThemes (snapshot, or live for any title), composers
// from AniList credits, soundtracks through Wikidata's MusicBrainz release-group links, and links into the shared music
// database: an artist or composer opens their Music Lab profile or K-pop page when the name or MusicBrainz id matches
// exactly. Theme videos are linked on animethemes.moe, never copied.

/** Music-database entities by folded name (exact matches only) for linking theme artists. */
let anMusicNamesPromise = null;
function anMusicNames() {
  anMusicNamesPromise ||= (typeof mcIndex === "function" ? mcIndex() : Promise.reject(new Error("no music index"))).then((music) => {
    const byName = new Map();
    for (const e of music.list) for (const name of [e.n, e.ko, ...(e.aka || [])]) if (name && !byName.has(anFold(name))) byName.set(anFold(name), e);
    return { byName, music };
  }).catch(() => ({ byName: new Map(), music: null }));
  return anMusicNamesPromise;
}

function anMusicHref(entity) {
  return ["group", "idol", "soloist"].includes(entity.t) ? mcHref(entity) : mcPersonHref(entity);
}

function anThemeLabel(theme) {
  return `${theme.type || "Theme"}${theme.seq > 1 || theme.type ? theme.seq || "" : ""}`;
}

/** One theme row: label, song, artists (linked into the music database when matched), episodes, video link, favourite. */
function anThemeRow(theme, media, names) {
  const row = element("div", `an-theme${theme.spoiler ? " is-spoiler" : ""}`);
  row.append(element("span", `an-theme-type is-${String(theme.type).toLowerCase()}`, anThemeLabel(theme)));
  const text = element("div", "an-theme-text");
  text.append(element("strong", "", theme.song || "Untitled"));
  const by = element("small");
  (theme.artists || []).forEach(([name, as], i) => {
    if (i) by.append(", ");
    const entity = names.byName.get(anFold(name));
    by.append(entity ? anLink(anMusicHref(entity), name, "is-linked") : name);
    if (as) by.append(` (as ${as})`);
  });
  if (!(theme.artists || []).length) by.append("Artist not listed");
  text.append(by);
  if (media) text.append(anLink(anHref(media), anTitleOf(media), "an-theme-title"));
  if (theme.episodes) text.append(element("small", "an-muted", `Episodes ${theme.episodes}`));
  const actions = element("div", "an-theme-actions");
  if (theme.video) actions.append(anExternal(theme.video, "▶ AnimeThemes", "an-mini-link"));
  const key = `theme:${media?.id || "x"}:${theme.slug || anFold(theme.song)}`;
  actions.append(anFavButton({ key, kind: "theme", title: theme.song || "Theme", subtitle: `${anThemeLabel(theme)} · ${media ? anTitleOf(media) : ""}`, href: media ? `#anime/title/${media.id}/music` : "" }));
  row.append(text, actions);
  return row;
}

/** A title's Music tab: themes (snapshot or live), composers and soundtrack links. */
function anTitleMusic(m, ctx) {
  const box = element("div", "an-title-grid");
  const main = element("div", "an-title-main");
  const side = element("aside", "an-title-side");
  const themes = anCard("Opening & ending themes", { kicker: "AnimeThemes" });
  anAsync(themes, async () => {
    const [all, names] = await Promise.all([anThemes().catch(() => ({})), anMusicNames()]);
    let list = all[String(m.id)];
    let live = false;
    if (!list) { list = await anLiveThemes(m.id); live = true; }
    if (!list?.length) return anEmpty("AnimeThemes has no themes for this title.");
    const settings = anSpoilerSettings(animeGetState(), m.id);
    const sorted = [...list].sort((a, b) => String(a.type).localeCompare(String(b.type)) || (a.seq || 0) - (b.seq || 0));
    const rows = sorted.map((t) => (t.spoiler && settings.protect && !settings.showAll
      ? anButton(`${anThemeLabel(t)} — marked as a spoiler by AnimeThemes; show`, (event) => event.currentTarget.replaceWith(anThemeRow(t, null, names)), "an-spoiler is-block")
      : anThemeRow(t, null, names)));
    return [...rows, anNote(`${live ? "Loaded live from" : "From"} AnimeThemes. Linked artists open their Music Lab or K-pop page (exact name match).`)];
  }, { height: 200 });
  main.append(themes);
  const composers = ctx.detail.staff.filter(([, role]) => anRoleGroup(role) === "music");
  const card = anCard("Music staff", { kicker: "AniList credits" });
  if (!composers.length) card.append(anEmpty("No music credits listed."));
  else {
    const list = element("div", "an-staff-list");
    for (const [pid, role] of composers) {
      const p = ctx.peopleById.get(pid);
      const link = anLink(`#anime/person/${pid}`, "", "an-staff-item");
      link.append(anPortrait(p?.image, p?.name || "", "sm"), element("strong", "", p?.name || `Person ${pid}`), element("small", "", role));
      list.append(link);
    }
    card.append(list);
  }
  side.append(card);
  const ost = anCard("Soundtrack", { kicker: "MusicBrainz" });
  anAsync(ost, async () => {
    const cw = await anCrosswalk().catch(() => ({}));
    const rg = cw.media?.[String(m.id)]?.mbrg;
    if (!rg) return [anEmpty("Wikidata links no MusicBrainz release for this title."), anExternal(`https://musicbrainz.org/search?type=release_group&query=${encodeURIComponent(m.romaji || anTitleOf(m))}`, "Search MusicBrainz", "an-mini-link")];
    const link = anExternal(`https://musicbrainz.org/release-group/${rg}`, "", "an-ost");
    const cover = element("span", "an-ost-cover");
    const img = document.createElement("img");
    img.src = mcCoverUrl(rg, 250);
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => img.remove(), { once: true });
    cover.append(img);
    link.append(cover, element("span", "", "Open the release on MusicBrainz"));
    return link;
  }, { height: 100 });
  side.append(ost);
  box.append(main, side);
  return box;
}

anViews.music = function music(route) {
  const sub = route.sub || "";
  if (sub === "artists") return anThemeArtistsView();
  if (sub === "composers") return anComposersView();
  if (sub === "mine") return anMySongsView();
  return anThemesView(route);
};

function anThemesView(route) {
  const params = anParams(route.raw);
  const page = element("div", "an-music");
  page.append(element("h2", "an-page-title", "Anime themes"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, all, names] = await Promise.all([anIndex(), anThemes(), anMusicNames()]);
    const rows = [];
    for (const [id, themes] of Object.entries(all)) {
      const m = index.byId.get(Number(id));
      if (!m) continue;
      for (const t of themes) rows.push({ t, m });
    }
    if (!rows.length) return anEmpty("Theme data hasn't been collected yet — title pages load themes live from AnimeThemes.");
    const q = params.get("q") || "";
    const type = params.get("type") || "";
    const scope = params.get("scope") || "season";
    const now = anCurrentSeason();
    let list = rows;
    if (type) list = list.filter((r) => r.t.type === type);
    if (scope === "season") list = list.filter((r) => r.m.season === now.season && r.m.year === now.year);
    if (scope === "mine") { const mine = new Set(anEntries().map((e) => Number(e.meta?.id))); list = list.filter((r) => mine.has(r.m.id)); }
    if (q) list = list.filter((r) => anMatch(q, r.t.song) || (r.t.artists || []).some(([n]) => anMatch(q, n)) || anMatch(q, anTitleOf(r.m)));
    list.sort((a, b) => (b.m.popularity || 0) - (a.m.popularity || 0) || String(a.t.type).localeCompare(String(b.t.type)) || a.t.seq - b.t.seq);
    const filters = element("form", "an-filters");
    const input = element("input", "an-input");
    input.type = "search";
    input.value = q;
    input.placeholder = "Song, artist or title";
    input.setAttribute("aria-label", "Search themes");
    filters.addEventListener("submit", (event) => { event.preventDefault(); params.set("q", input.value.trim()); params.set("scope", "all"); anSetParams("#anime/music", params); });
    filters.append(input, anChipRow([["season", "This season"], ["mine", "From my list"], ["all", "All titles"]], scope, (v) => { params.set("scope", v); anSetParams("#anime/music", params); }, "Scope"),
      anChipRow([["", "OP & ED"], ["OP", "Openings"], ["ED", "Endings"], ["IN", "Insert songs"]], type, (v) => { params.set("type", v); anSetParams("#anime/music", params); }, "Type"));
    const listBox = element("div", "an-theme-list");
    list.slice(0, 150).forEach((r) => listBox.append(r.t.spoiler ? anButton(`${anThemeLabel(r.t)} · ${anTitleOf(r.m)} — spoiler; show`, (e) => e.currentTarget.replaceWith(anThemeRow(r.t, r.m, names)), "an-spoiler is-block") : anThemeRow(r.t, r.m, names)));
    return [filters, element("p", "an-muted", `${list.length.toLocaleString()} themes`), list.length ? listBox : anEmpty("No themes match."), anNote("Themes from AnimeThemes (animethemes.moe), linked by AniList id.")];
  }, { height: 400 });
  return page;
}

function anThemeArtistsView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Theme artists"), anNote("Artists by the number of anime themes they perform in the snapshot. Linked names open Music Lab or K-pop."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [all, names] = await Promise.all([anThemes(), anMusicNames()]);
    const counts = new Map();
    for (const themes of Object.values(all)) for (const t of themes) for (const [name] of t.artists || []) counts.set(name, (counts.get(name) || 0) + 1);
    const rows = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 80);
    if (!rows.length) return anEmpty("Theme data hasn't been collected yet.");
    return anBars(rows.map(([name, n]) => { const e = names.byName.get(anFold(name)); return [`${name}${e ? " ↗" : ""}`, n, e ? anMusicHref(e) : `#anime/music?q=${encodeURIComponent(name)}&scope=all`]; }), { format: (v) => `${v} themes` });
  }, { height: 400 });
  return page;
}

function anComposersView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "Composers"), anNote("People credited with \"Music\" on AniList, by number of titles in the snapshot."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const people = await anPeople();
    const list = people.list.filter((p) => (p.occupations || []).some((o) => /composer|music/i.test(o))).sort((a, b) => b.credits - a.credits).slice(0, 120);
    const grid = element("div", "an-people-grid");
    for (const p of list) {
      const card = anLink(`#anime/person/${p.id}`, "", "an-person-card");
      card.append(anPortrait(p.image, p.name, "lg"), element("strong", "", p.name), element("small", "", `${p.credits} credits`));
      grid.append(card);
    }
    return list.length ? grid : anEmpty("No composers in the snapshot yet.");
  }, { height: 400 });
  return page;
}

function anMySongsView() {
  const page = element("div");
  page.append(element("h2", "an-page-title", "My songs"));
  const favs = animeGetState().favorites.filter((f) => f.id.startsWith("theme:"));
  if (!favs.length) { page.append(anEmpty("Star a theme on any title's Music tab to keep it here.", anLink("#anime/music", "Browse themes", "an-button"))); return page; }
  const list = element("div", "an-theme-list");
  for (const f of favs) {
    const row = element("div", "an-theme");
    const text = element("div", "an-theme-text");
    text.append(element("strong", "", f.title), element("small", "", f.subtitle || ""));
    row.append(element("span", "an-theme-type", "★"), text, f.href ? anLink(f.href, "Open", "an-mini-link") : element("span"));
    list.append(row);
  }
  page.append(list, anNote("Theme favourites stay in your anime library; songs you rate in Music Lab stay there."));
  return page;
}
