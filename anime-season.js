// Anime hub: seasonal browser (any season in the snapshot, grouped into new series, sequels, films, ONAs, OVAs and
// shorts; season comparison) and the airing schedule (week, day, agenda, calendar) from AniList's airing times in your
// time zone, with countdowns, .ics export and "remind me" alerts. Only AniList's listed times are shown.

/** Ids of titles that continue something: the target of a SEQUEL link (or the source of a PREQUEL link) in a franchise. */
async function anSequelIds() {
  const franchises = await anFranchises().catch(() => []);
  const out = new Set();
  for (const f of franchises) for (const [a, b, rel] of f.edges) {
    if (rel === "SEQUEL") out.add(b);
    if (rel === "PREQUEL") out.add(a);
  }
  return out;
}

function anSeasonKey({ season, year }) {
  return `${year}-${season.toLowerCase()}`;
}

function anParseSeasonKey(text) {
  const match = /^(\d{4})-(winter|spring|summer|fall)$/i.exec(text || "");
  return match ? { year: Number(match[1]), season: match[2].toUpperCase() } : null;
}

anViews.seasonal = function seasonal(route) {
  const params = anParams(route.raw);
  const current = anParseSeasonKey(route.sub) || anCurrentSeason();
  const page = element("div", "an-seasonal");
  const head = element("div", "an-season-head");
  const prev = anShiftSeason(current, -1), next = anShiftSeason(current, 1);
  head.append(anLink(`#anime/seasonal/${anSeasonKey(prev)}`, `← ${anSeasonLabels[prev.season]} ${prev.year}`, "an-button is-quiet"),
    element("h2", "an-page-title", `${anSeasonLabels[current.season]} ${current.year}`),
    anLink(`#anime/seasonal/${anSeasonKey(next)}`, `${anSeasonLabels[next.season]} ${next.year} →`, "an-button is-quiet"));
  page.append(head);
  const group = params.get("group") || "";
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, sequels] = await Promise.all([anIndex(), anSequelIds()]);
    const list = index.anime.filter((m) => m.season === current.season && m.year === current.year);
    if (!list.length) return anEmpty("The snapshot has no titles for this season. It covers about three years back and the next two seasons, plus the most popular titles of all time.");
    const groups = [
      ["tv", "New TV series", (m) => ["TV"].includes(m.format) && !sequels.has(m.id)],
      ["sequels", "Sequels & continuing", (m) => ["TV", "TV_SHORT", "ONA"].includes(m.format) && sequels.has(m.id)],
      ["films", "Films", (m) => m.format === "MOVIE"],
      ["ona", "ONA (streaming originals)", (m) => m.format === "ONA" && !sequels.has(m.id)],
      ["ova", "OVAs & specials", (m) => ["OVA", "SPECIAL"].includes(m.format)],
      ["shorts", "Shorts", (m) => m.format === "TV_SHORT" && !sequels.has(m.id)],
      ["other", "Music videos & other", (m) => !["TV", "TV_SHORT", "ONA", "MOVIE", "OVA", "SPECIAL"].includes(m.format)],
    ];
    const kind = params.get("kind") || "";
    const filterKind = (m) => !kind || (kind === "original" ? m.source === "ORIGINAL" : kind === "adaptation" ? m.source && m.source !== "ORIGINAL" : kind === "mine" ? Boolean(anEntry(m.id)) : true);
    const sort = params.get("sort") || "popularity";
    const controls = element("div", "an-filters");
    controls.append(anChipRow([["", "All"], ...groups.map(([k, l]) => [k, l])], group, (v) => { params.set("group", v); anSetParams(`#anime/seasonal/${anSeasonKey(current)}`, params); }, "Format"),
      anChipRow([["", "Any source"], ["original", "Originals"], ["adaptation", "Adaptations"], ["mine", "On my list"]], kind, (v) => { params.set("kind", v); anSetParams(`#anime/seasonal/${anSeasonKey(current)}`, params); }, "Source"),
      anChipRow([["popularity", "Popular"], ["score", "Score"], ["newest", "Start date"], ["title", "A–Z"]], sort, (v) => { params.set("sort", v); anSetParams(`#anime/seasonal/${anSeasonKey(current)}`, params); }, "Sort"));
    const nodes = [controls];
    for (const [key, label, test] of groups) {
      if (group && group !== key) continue;
      const items = anSortList(list.filter((m) => test(m) && filterKind(m)), sort);
      if (!items.length) continue;
      const card = anCard(`${label} (${items.length})`);
      card.append(anGrid(items, { note: (m) => [anFormat(m), m.episodes ? `${m.episodes} ep` : "", m.next ? `ep ${m.next[1]} ${anTime(m.next[0])}` : m.start ? anDate(m.start) : "",
        (m.studios || []).filter(([, a, main]) => a && main).map(([id]) => index.studios.get(id)?.name).filter(Boolean).slice(0, 1)[0]].filter(Boolean).join(" · ") }));
      nodes.push(card);
    }
    nodes.push(anSeasonCompare(index, current));
    return nodes;
  }, { height: 480 });
  return page;
};

function anSeasonCompare(index, current) {
  const card = anCard("Compare seasons", { kicker: "Genres and studios" });
  const other = anShiftSeason(current, -4);
  const select = element("select", "an-select");
  select.setAttribute("aria-label", "Season to compare with");
  const keys = [...new Set(index.anime.filter((m) => m.season && m.year).map((m) => anSeasonKey(m)))].sort().reverse();
  for (const key of keys) { const o = element("option", "", key.replace("-", " ")); o.value = key; o.selected = key === anSeasonKey(other); select.append(o); }
  const out = element("div", "an-compare-seasons");
  const draw = () => {
    const b = anParseSeasonKey(select.value);
    const pick = (s) => index.anime.filter((m) => m.season === s.season && m.year === s.year);
    const columns = [[current, pick(current)], [b, pick(b)]];
    out.replaceChildren(...columns.map(([s, list]) => {
      const col = element("div");
      const genres = new Map(), studios = new Map();
      for (const m of list) {
        for (const g of m.genres || []) genres.set(g, (genres.get(g) || 0) + 1);
        for (const [id, anim, main] of m.studios || []) if (anim && main) studios.set(id, (studios.get(id) || 0) + 1);
      }
      const scored = list.filter((m) => m.score);
      col.append(element("h4", "an-subhead", `${anSeasonLabels[s.season]} ${s.year}`),
        element("p", "an-muted", `${list.length} titles · ${list.filter((m) => m.format === "TV").length} TV · average AniList score ${scored.length ? Math.round(scored.reduce((a, m) => a + m.score, 0) / scored.length) : "—"}% (${scored.length} rated)`),
        anBars([...genres].sort((x, y) => y[1] - x[1]).slice(0, 8)),
        element("h4", "an-subhead", "Busiest studios"),
        anBars([...studios].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([id, n]) => [index.studios.get(id)?.name || id, n, `#anime/studio/${id}`])));
      return col;
    }));
  };
  select.addEventListener("change", draw);
  card.append(select, out);
  draw();
  return card;
}

// ---------- schedule ----------

/** Upcoming airings in your time zone: AniList's 14-day schedule plus each airing title's next episode. */
async function anAirings() {
  const [index, schedule] = await Promise.all([anIndex(), anSchedule().catch(() => ({ rows: [] }))]);
  const seen = new Set();
  const rows = [];
  for (const [mid, at, ep] of schedule.rows || []) {
    const m = index.byId.get(mid);
    if (!m || seen.has(`${mid}:${ep}`)) continue;
    seen.add(`${mid}:${ep}`);
    rows.push({ media: m, at, ep });
  }
  for (const m of index.anime) {
    if (m.next && !seen.has(`${m.id}:${m.next[1]}`)) { seen.add(`${m.id}:${m.next[1]}`); rows.push({ media: m, at: m.next[0], ep: m.next[1] }); }
  }
  return { index, rows: rows.filter((r) => r.at * 1000 > Date.now() - 6 * 3600000).sort((a, b) => a.at - b.at), generatedAt: schedule.generatedAt };
}

function anReminded(mid) {
  return animeHas("saved", `notify:${mid}`);
}

function anAiringItem(row) {
  const item = element("div", `an-airing${anEntry(row.media.id) ? " is-mine" : ""}`);
  const link = anLink(anHref(row.media), "", "an-airing-link");
  const text = element("span");
  text.append(element("strong", "", anTitleOf(row.media)), element("small", "", `Episode ${row.ep}${row.media.episodes ? ` of ${row.media.episodes}` : ""} · ${anTime(row.at, { hour: "numeric", minute: "2-digit" })}`));
  link.append(anCover(row.media, "an-cover is-tiny"), text);
  const bell = anButton(anReminded(row.media.id) ? "🔔" : "🔕", () => {
    if (anReminded(row.media.id)) animeRemove("saved", `notify:${row.media.id}`);
    else animePut("saved", { id: `notify:${row.media.id}`, kind: "notify", mid: row.media.id, title: anTitleOf(row.media) });
    bell.textContent = anReminded(row.media.id) ? "🔔" : "🔕";
  }, "an-bell");
  bell.setAttribute("aria-label", `Episode alerts for ${anTitleOf(row.media)}`);
  bell.title = "Alerts through Seven Channels notifications (turn them on in Settings)";
  item.append(link, anCountdown(row.at), bell);
  return item;
}

function anDayKey(unix) {
  const d = new Date(unix * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

anViews.schedule = function schedule(route) {
  const params = anParams(route.raw);
  const mode = route.sub || "";
  const filter = params.get("show") || anLocal().scheduleFilter || "all";
  const page = element("div", "an-schedule");
  page.append(element("h2", "an-page-title", "Airing schedule"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const { rows, generatedAt } = await anAirings();
    const favIds = new Set(animeGetState().favorites.filter((f) => f.id.startsWith("anime:")).map((f) => Number(f.id.slice(6))));
    const shown = rows.filter((r) => filter === "mine" ? Boolean(anEntry(r.media.id)) : filter === "watching" ? ["watching", "rewatching"].includes(anStatusOf(anEntry(r.media.id) || {})) && Boolean(anEntry(r.media.id))
      : filter === "favorites" ? favIds.has(r.media.id) : filter === "tv" ? ["TV", "TV_SHORT", "ONA"].includes(r.media.format) : true);
    const controls = element("div", "an-filters");
    controls.append(anChipRow([["all", "Everything"], ["tv", "Series"], ["mine", "On my list"], ["watching", "Watching"], ["favorites", "Favourites"]], filter, (v) => {
      anSaveLocal({ scheduleFilter: v }); params.set("show", v); anSetParams(`#anime/schedule${mode ? `/${mode}` : ""}`, params);
    }, "Show"), anButton("Export .ics", () => {
      const events = shown.slice(0, 300).map((r) => ({ id: `anime-${r.media.id}-${r.ep}`, title: `${anTitleOf(r.media)} — episode ${r.ep}`, start: new Date(r.at * 1000).toISOString(),
        end: new Date((r.at + (r.media.duration || 24) * 60) * 1000).toISOString(), url: `https://anilist.co/anime/${r.media.id}`, description: "Airing time from AniList" }));
      anDownload("anime-schedule.ics", mcIcs(events, new Date(), "Seven Channels Anime"), "text/calendar");
    }, "an-button is-quiet"));
    const nodes = [controls];
    if (!shown.length) nodes.push(anEmpty(filter === "all" ? "No upcoming episodes in the snapshot." : "Nothing on this filter airs in the next two weeks."));
    else if (mode === "day") {
      const today = anDayKey(Date.now() / 1000);
      const tomorrow = anDayKey(Date.now() / 1000 + 86400);
      for (const [key, label] of [[today, "Today"], [tomorrow, "Tomorrow"]]) {
        const card = anCard(label);
        const list = shown.filter((r) => anDayKey(r.at) === key);
        list.forEach((r) => card.append(anAiringItem(r)));
        if (!list.length) card.append(anEmpty("Nothing listed."));
        nodes.push(card);
      }
    } else if (mode === "agenda") {
      const days = new Map();
      for (const r of shown) { const key = anDayKey(r.at); if (!days.has(key)) days.set(key, []); days.get(key).push(r); }
      for (const [key, list] of days) {
        const card = anCard(anDate(key, { weekday: "long", month: "long", day: "numeric" }));
        list.forEach((r) => card.append(anAiringItem(r)));
        nodes.push(card);
      }
    } else if (mode === "month") {
      const grid = element("div", "an-month");
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - start.getDay());
      for (const name of [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }))) grid.append(element("b", "an-month-head", name));
      for (let i = 0; i < 21; i++) {
        const day = new Date(start.getTime() + i * 86400000);
        const key = anDayKey(day.getTime() / 1000);
        const cell = element("div", `an-month-cell${key === anDayKey(Date.now() / 1000) ? " is-today" : ""}`);
        cell.append(element("span", "an-month-day", String(day.getDate())));
        const list = shown.filter((r) => anDayKey(r.at) === key);
        for (const r of list.slice(0, 4)) cell.append(anLink(anHref(r.media), `${anTitleOf(r.media)} ${r.ep}`, "an-month-item"));
        if (list.length > 4) cell.append(element("small", "", `+${list.length - 4} more`));
        grid.append(cell);
      }
      nodes.push(grid);
    } else {
      const week = element("div", "an-week");
      for (let i = 0; i < 7; i++) {
        const key = anDayKey(Date.now() / 1000 + i * 86400);
        const col = element("div", "an-week-day");
        col.append(element("h4", "an-subhead", i === 0 ? "Today" : anDate(key, { weekday: "long", day: "numeric" })));
        const list = shown.filter((r) => anDayKey(r.at) === key);
        list.forEach((r) => col.append(anAiringItem(r)));
        if (!list.length) col.append(element("small", "an-muted", "—"));
        week.append(col);
      }
      nodes.push(week);
    }
    nodes.push(anNote(`Times from AniList's airing schedule in your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone}); delays appear when AniList updates. Snapshot ${generatedAt ? anDate(generatedAt) : ""}. Streaming releases can be later than broadcast.`));
    return nodes;
  }, { height: 480 });
  return page;
};
