// Video Games hub: music. Soundtracks are MusicBrainz release groups linked on Wikidata (the game's own P436 or its
// soundtrack item's), composers are Wikidata credits with MusicBrainz ids, and both link into the shared music
// database: a composer opens their Music Lab profile (or K-pop page) when the MusicBrainz id matches, and soundtrack
// ratings and favourites are kept in Music Lab's library so both channels show the same thing.

/** Game page: Soundtrack. */
function gmGameSoundtrack(game) {
  const box = element("div", "gm-two-col");
  const main = element("div", "gm-col-main");
  const side = element("aside", "gm-col-side");
  box.append(main, side);
  const albums = gmCard("Soundtrack releases", { kicker: "MusicBrainz via Wikidata" });
  main.append(albums);
  gmAsync(albums, async () => {
    const cw = await gdCrosswalk();
    const groups = cw.games?.[String(game.id)]?.soundtracks || [];
    if (!groups.length) return [gmEmpty("Wikidata links no soundtrack release for this game yet."), gmExternal(`https://musicbrainz.org/search?type=release_group&query=${encodeURIComponent(`${game.name} soundtrack`)}`, "Search MusicBrainz", "gm-mini-link")];
    const nodes = [];
    for (const rg of groups) {
      const card = element("div", "gm-ost-card");
      const cover = element("span", "gm-ost-cover");
      const img = document.createElement("img");
      img.src = mcCoverUrl(rg, 250);
      img.alt = "";
      img.loading = "lazy";
      img.addEventListener("error", () => img.remove(), { once: true });
      cover.append(img);
      const text = element("div");
      const title = element("strong", "", "Loading…");
      text.append(title);
      card.append(cover, text);
      nodes.push(card);
      // Title and tracks from MusicBrainz (public API, browser-friendly), first official release of the group.
      fetch(`https://musicbrainz.org/ws/2/release-group/${rg}?inc=releases&fmt=json`).then((r) => (r.ok ? r.json() : null)).then(async (data) => {
        title.textContent = data?.title || "Soundtrack";
        text.append(element("small", "gm-muted", [data?.["first-release-date"] ? gmDate(data["first-release-date"]) : "", data?.["primary-type"] || ""].filter(Boolean).join(" · ")));
        const actions = element("div", "gm-ost-actions");
        const ref = { key: `album:${rg}`, title: data?.title || `${game.name} soundtrack`, subtitle: game.name, release: rg };
        const item = typeof mcLibraryItem === "function" ? mcLibraryItem(ref.key) : null;
        if (typeof mcLibraryUpdate === "function") {
          const fav = gmButton(item?.favorite ? "★ Favourite" : "☆ Favourite", () => { mcLibraryUpdate(ref, { favorite: !(mcLibraryItem(ref.key)?.favorite) }); fav.textContent = mcLibraryItem(ref.key)?.favorite ? "★ Favourite" : "☆ Favourite"; }, "gm-button is-quiet");
          actions.append(fav, gmRatingSelect(item?.rating, (r) => mcLibraryUpdate(ref, { rating: r }), "Rate the soundtrack (shared with Music Lab)"));
        }
        actions.append(gmExternal(`https://musicbrainz.org/release-group/${rg}`, "MusicBrainz", "gm-mini-link"));
        text.append(actions);
        const release = (data?.releases || []).find((r) => r.status === "Official") || data?.releases?.[0];
        if (!release) return;
        const tracks = await fetch(`https://musicbrainz.org/ws/2/release/${release.id}?inc=recordings&fmt=json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const list = element("ol", "gm-tracklist");
        for (const medium of tracks?.media || []) for (const t of medium.tracks || []) list.append(element("li", "", `${t.title}${t.length ? ` · ${Math.floor(t.length / 60000)}:${String(Math.round((t.length % 60000) / 1000)).padStart(2, "0")}` : ""}`));
        if (list.children.length) { const d = element("details"); d.append(element("summary", "", `${list.children.length} tracks`), list); text.append(d); }
      }).catch(() => { title.textContent = "Soundtrack"; });
    }
    return [...nodes, gmNote("Soundtrack ratings and favourites are stored in Music Lab's library, so they show in both channels.")];
  }, { height: 160 });
  const composers = gmCard("Composers", { kicker: "Wikidata credits" });
  side.append(composers);
  gmAsync(composers, async () => {
    const [cw, people] = await Promise.all([gdCrosswalk(), gdPeople()]);
    const list = cw.games?.[String(game.id)]?.credits?.composer || [];
    if (!list.length) return gmEmpty("No composer credited on Wikidata.");
    const music = typeof mcIndex === "function" ? await mcIndex().catch(() => null) : null;
    const box2 = element("div", "gm-person-list");
    for (const qid of list) {
      const p = people[qid] || { n: qid, roles: {} };
      const row = element("div", "gm-person-row");
      row.append(gmLink(`#games/person/${qid}`, p.n), element("small", "gm-muted", `${(p.roles.composer || []).length} catalog games`));
      const entity = music && ((p.mb && music.byMb.get(p.mb)) || music.byId.get(qid));
      if (entity) row.append(gmLink(["group", "idol", "soloist"].includes(entity.t) ? mcHref(entity) : mcPersonHref(entity), "Music Lab ↗", "gm-mini-link"));
      else if (p.mb) row.append(gmExternal(`https://musicbrainz.org/artist/${p.mb}`, "MusicBrainz ↗", "gm-mini-link"));
      box2.append(row);
    }
    return box2;
  }, { height: 100 });
  return box;
}

gmViews.music = function music(route) {
  const page = element("div", "gm-music");
  page.append(element("h2", "gm-page-title", "Game music"), gmNote("Composers and soundtracks from Wikidata and MusicBrainz, connected to Music Lab. Rate soundtracks on a game's Soundtrack tab — ratings are shared with Music Lab."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const [people, cw, index] = await Promise.all([gdPeople(), gdCrosswalk(), gdIndex()]);
    const composers = Object.entries(people).filter(([, p]) => (p.roles.composer || []).length).sort((a, b) => b[1].roles.composer.length - a[1].roles.composer.length);
    const music = typeof mcIndex === "function" ? await mcIndex().catch(() => null) : null;
    const top = gmCard("Composers", { kicker: "Most credited in the catalog", more: "#games/database/people?role=composer" });
    const grid = element("div", "gm-composer-grid");
    for (const [qid, p] of composers.slice(0, 36)) {
      const card = element("div", "gm-composer");
      const games = p.roles.composer.map((id) => index.byId.get(id)).filter(Boolean);
      const covers = element("span", "gm-composer-covers");
      games.slice(-3).forEach((g) => covers.append(gmCover(g, "gm-cover is-tiny")));
      const entity = music && ((p.mb && music.byMb.get(p.mb)) || music.byId.get(qid));
      card.append(covers, gmLink(`#games/person/${qid}`, p.n, "gm-composer-name"), element("small", "", `${games.length} games`));
      if (entity) card.append(gmLink(mcPersonHref(entity), "Music Lab profile", "gm-mini-link"));
      grid.append(card);
    }
    top.append(grid);
    const withOst = Object.entries(cw.games || {}).filter(([, g]) => g.soundtracks?.length).map(([id]) => index.byId.get(Number(id))).filter(Boolean).sort((a, b) => (a.pop || 1e9) - (b.pop || 1e9));
    const ost = gmCard("Games with linked soundtracks", { kicker: `${withOst.length} on Wikidata/MusicBrainz` });
    ost.append(gmShelf(withOst.slice(0, 24), { note: () => "Soundtrack linked" }));
    const shelf = ost.querySelectorAll("a.gm-poster");
    shelf.forEach((a) => { a.href = `${a.getAttribute("href")}/soundtrack`; });
    const mine = gmCard("From your library", { kicker: "Composers of games you've played" });
    const counts = new Map();
    for (const e of gdEntries()) for (const qid of cw.games?.[String(e.game?.id)]?.credits?.composer || []) counts.set(qid, (counts.get(qid) || 0) + 1);
    mine.append(counts.size ? gmBars([...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([qid, n]) => [people[qid]?.n || qid, n, `#games/person/${qid}`]), { format: (v) => `${v} of your games` }) : gmEmpty("Add games to see their composers."));
    return [mine, top, ost];
  }, { height: 400 });
  return page;
};
