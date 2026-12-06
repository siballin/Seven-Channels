// Video Games hub: releases (Game Informer's dated list + IGDB release dates and windows for anticipated games, month /
// week / agenda views, wishlist and platform filters, countdowns, .ics export), showcases and events (IGDB events and
// Wikipedia's showcase list), news (the channel's feeds, de-duplicated and labelled), patch notes (official Steam
// announcements), trailers, esports (the existing PandaScore data) and Steam player counts (Steam only).

async function gmReleaseItems() {
  const [informer, index, popularity] = await Promise.all([fetch(new URL("data/game-releases.json", location.href)).then((r) => (r.ok ? r.json() : { releases: [] })).catch(() => ({ releases: [] })),
    gdIndex().catch(() => null), gdPopularity().catch(() => ({}))]);
  const today = new Date().toISOString().slice(0, 10);
  const items = [];
  const seen = new Set();
  const byName = new Map((index?.games || []).map((g) => [g.key, g]));
  for (const r of informer.releases || []) {
    if (!r.date) continue;
    const g = byName.get(gdFold(r.title));
    const key = `${gdFold(r.title)}|${r.date}`;
    seen.add(gdFold(r.title));
    items.push({ key, date: r.date, exact: true, title: r.title, platforms: r.platforms || [], url: r.url, cover: r.cover, game: g || null, source: "Game Informer" });
  }
  // IGDB release dates (exact or windows) for the most anticipated and most visited upcoming games.
  if (index) {
    const upcoming = [...new Set([...(popularity.mostWishlistedUpcoming || []).map(([id]) => id), ...index.games.filter((g) => g.year >= new Date().getFullYear() && (g.pop || 1e9) < 3000).map((g) => g.id)])].slice(0, 240);
    const details = await gdDetails(upcoming);
    for (const d of details.values()) {
      if (seen.has(gdFold(d.name))) continue;
      const future = (d.releases || []).filter(([, day, human, , status]) => (day ? day >= today : human) && !/cancel/i.test(status || ""));
      if (!future.length) continue;
      const exact = future.find(([, day, human]) => day && !human);
      const first = exact || future[0];
      const window = !exact ? first[2] || String(first[1]).slice(0, 4) : "";
      items.push({ key: `igdb:${d.id}`, date: exact ? first[1] : first[1] || `${window.match(/\d{4}/)?.[0] || ""}-12-31`, exact: Boolean(exact), window, title: d.name,
        platforms: [...new Set(future.map((r) => r[0]))], game: { ...(index.byId.get(d.id) || {}), ...d }, source: "IGDB", status: first[4] });
    }
  }
  return items.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function gmReleaseRow(item) {
  const row = element("div", `gm-release${gmIsWishlisted(item) ? " is-wish" : ""}`);
  const art = item.game ? gmCover(item.game, "gm-cover is-tiny") : element("span", "gm-cover is-tiny");
  if (!item.game && item.cover) { const img = document.createElement("img"); img.src = item.cover; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; art.append(img); }
  const text = element("span");
  const title = item.game?.id ? gmLink(gmGameHref(item.game), item.title) : item.url ? gmExternal(item.url, item.title) : element("strong", "", item.title);
  text.append(title, element("small", "", [item.platforms.slice(0, 4).join(", "), item.exact ? gmDate(item.date) : `Window: ${item.window || "TBA"}`, item.source].filter(Boolean).join(" · ")));
  row.append(art, text, item.exact ? gmCountdown(item.date) : element("span", "gm-window", item.window || "TBA"));
  return row;
}

function gmIsWishlisted(item) {
  return gdEntries().some((e) => (item.game?.id && e.game?.id === item.game.id) || gdFold(e.title) === gdFold(item.title));
}

gmViews.releases = function releases(route) {
  if (route.sub === "informer") { const p = element("div"); p.append(typeof gamesCalendar === "function" ? gamesCalendar() : gmEmpty("Unavailable.")); return p; }
  if (route.sub === "events") return gmEventsView();
  const params = gmParams(route.raw);
  const mode = route.sub === "agenda" ? "agenda" : params.get("view") || "month";
  const page = element("div", "gm-releases");
  page.append(element("h2", "gm-page-title", "Release calendar"), gmNote("Exact dates from Game Informer's schedule and IGDB; release windows (a quarter, season or year) are shown as windows, never as exact days. Dates can change."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const all = await gmReleaseItems();
    const family = params.get("family") || "";
    const only = params.get("only") || "";
    const famTest = (item) => !family || item.platforms.some((p) => gdFamilyOfPlatform(p) === family) || (item.game?.families || []).includes(family);
    const items = all.filter((i) => famTest(i) && (!only || (only === "wish" ? gmIsWishlisted(i) : only === "exact" ? i.exact : !i.exact)));
    const controls = element("div", "gm-filters");
    controls.append(gmSelect("Platform", Object.entries(gdFamilyLabels), family, (v) => { params.set("family", v); gmSetParams(`#games/releases${route.sub ? `/${route.sub}` : ""}`, params); }),
      gmChipRow([["", "Everything"], ["wish", "My games & wishlist"], ["exact", "Exact dates"], ["window", "Windows only"]], only, (v) => { params.set("only", v); gmSetParams(`#games/releases${route.sub ? `/${route.sub}` : ""}`, params); }, "Show"),
      ...(route.sub ? [] : [gmChipRow([["month", "Month"], ["week", "Week"]], mode, (v) => { params.set("view", v); gmSetParams("#games/releases", params); }, "View")]),
      gmButton("Export .ics", () => {
        const events = items.filter((i) => i.exact && i.date >= new Date().toISOString().slice(0, 10)).slice(0, 400).map((i) => ({ id: `game-${gdFold(i.title).replace(/ /g, "-")}-${i.date}`, title: `${i.title} releases`, start: i.date, allDay: true, url: i.url || i.game?.url || "", description: `${i.platforms.join(", ")} · ${i.source}` }));
        gmDownload("game-releases.ics", mcIcs(events, new Date(), "Seven Channels Games"), "text/calendar");
      }, "gm-button is-quiet"));
    const today = new Date().toISOString().slice(0, 10);
    const nodes = [controls];
    if (mode === "agenda") {
      const upcoming = items.filter((i) => i.date >= today).slice(0, 200);
      const groups = new Map();
      for (const i of upcoming) { const k = i.exact ? i.date.slice(0, 7) : "windows"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
      for (const [k, list] of groups) { const c = gmCard(k === "windows" ? "Release windows" : gmDate(k)); list.forEach((i) => c.append(gmReleaseRow(i))); nodes.push(c); }
    } else if (mode === "week") {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const week = element("div", "gm-week");
      for (let d = 0; d < 7; d++) {
        const day = new Date(start.getTime() + d * 86400000).toISOString().slice(0, 10);
        const col = element("div", "gm-week-day");
        col.append(element("h4", "gm-subhead", d === 0 ? "Today" : gmDate(day, { weekday: "short", day: "numeric" })));
        const list = items.filter((i) => i.exact && i.date === day);
        list.forEach((i) => col.append(gmReleaseRow(i)));
        if (!list.length) col.append(element("small", "gm-muted", "—"));
        week.append(col);
      }
      nodes.push(week);
    } else {
      const month = params.get("month") || today.slice(0, 7);
      const [y, m] = month.split("-").map(Number);
      const shift = (n) => { const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
      const nav = element("div", "gm-month-nav");
      nav.append(gmButton(`← ${gmDate(shift(-1))}`, () => { params.set("month", shift(-1)); gmSetParams("#games/releases", params); }, "gm-button is-quiet"), element("h3", "gm-card-title", gmDate(month)),
        gmButton(`${gmDate(shift(1))} →`, () => { params.set("month", shift(1)); gmSetParams("#games/releases", params); }, "gm-button is-quiet"));
      const grid = element("div", "gm-month");
      for (const name of [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }))) grid.append(element("b", "gm-month-head", name));
      const first = new Date(y, m - 1, 1);
      for (let i = 0; i < first.getDay(); i++) grid.append(element("span", "gm-month-cell is-blank"));
      const days = new Date(y, m, 0).getDate();
      for (let d = 1; d <= days; d++) {
        const day = `${month}-${String(d).padStart(2, "0")}`;
        const cell = element("div", `gm-month-cell${day === today ? " is-today" : ""}`);
        cell.append(element("span", "gm-month-day", String(d)));
        const list = items.filter((i) => i.exact && i.date === day);
        for (const i of list.slice(0, 4)) cell.append(i.game?.id ? gmLink(gmGameHref(i.game), i.title, `gm-month-item${gmIsWishlisted(i) ? " is-wish" : ""}`) : element("span", "gm-month-item", i.title));
        if (list.length > 4) cell.append(element("small", "", `+${list.length - 4} more`));
        grid.append(cell);
      }
      const windows = items.filter((i) => !i.exact && String(i.window).includes(String(y))).slice(0, 30);
      nodes.push(nav, grid);
      if (windows.length) { const c = gmCard(`Release windows in ${y}`, { kicker: "Not exact dates" }); windows.forEach((i) => c.append(gmReleaseRow(i))); nodes.push(c); }
    }
    return nodes;
  }, { height: 480 });
  return page;
};

function gmEventsView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Showcases & events"), gmNote("IGDB's event calendar and Wikipedia's list of showcases and award shows (Nintendo Direct, State of Play, Xbox showcases, Summer Game Fest, The Game Awards, Gamescom…). Times in your time zone."));
  gmAsync(page, async () => {
    const [events, sidebar] = await Promise.all([gdEvents().catch(() => []), gdSidebar().catch(() => ({}))]);
    const now = Date.now();
    const upcoming = events.filter((e) => Date.parse(e.end || e.start) >= now - 86400000).sort((a, b) => a.start.localeCompare(b.start));
    const past = events.filter((e) => Date.parse(e.end || e.start) < now - 86400000).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 12);
    const index = await gdIndex().catch(() => null);
    const card = (e) => {
      const c = gmCard(e.name, { kicker: new Date(e.start).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) });
      if (e.about) c.append(element("p", "gm-muted", e.about));
      const links = element("div", "gm-link-list");
      if (e.stream) links.append(gmExternal(e.stream, "Watch", "gm-link-pill"));
      e.links.forEach((l) => links.append(gmExternal(l, new URL(l).hostname.replace(/^www\./, ""), "gm-link-pill")));
      c.append(links);
      const games = (e.games || []).map((id) => index?.byId.get(id)).filter(Boolean);
      if (games.length) c.append(gmShelf(games.slice(0, 12)));
      return c;
    };
    const nodes = [];
    if (upcoming.length) nodes.push(element("h3", "gm-section-title", "Upcoming"), ...upcoming.map(card));
    const shows = sidebar.showcases?.items || [];
    if (shows.length) { const c = gmCard("Also announced", { kicker: "Wikipedia" }); const l = element("ul", "gm-mini-list"); shows.forEach((s) => { const li = element("li"); li.append(element("strong", "", gmDate(s.start)), ` ${s.text}`); l.append(li); }); c.append(l); nodes.push(c); }
    if (past.length) nodes.push(element("h3", "gm-section-title", "Recent"), ...past.map(card));
    return nodes.length ? nodes : gmEmpty("No events listed.");
  }, { height: 300 });
  return page;
}

// ---------- news ----------

gmViews.news = function news(route, ctx) {
  if (route.sub === "patches") { const p = element("div"); p.append(element("h2", "gm-page-title", "Patch notes"), gmNote("Official announcements from each game's Steam news feed that look like updates (patch, hotfix, version…). Links go to the official post.")); gmAsync(p, () => gmPatchList(80, false), { height: 300 }); return p; }
  if (route.sub === "trailers") return gmTrailersView();
  if (route.sub === "esports") { const p = element("div"); p.append(typeof gamesEsportsPage === "function" ? gamesEsportsPage() : gmEmpty("Esports isn't available."), gmLink("#sports", "More in the Sports channel →", "gm-mini-link")); return p; }
  const page = element("div", "gm-news");
  page.append(element("h2", "gm-page-title", "Headlines"));
  gmAsync(page, async () => {
    const [sidebar, index] = await Promise.all([gdSidebar(), gdIndex().catch(() => null)]);
    const items = gmDedupeNews(sidebar.news?.items || []);
    const nodes = [gmNote("From IGN, GameSpot, Polygon, PC Gamer, Eurogamer and Kotaku feeds; repeats of the same story are folded together. Labels come from the headline wording (rumour, review/opinion, announcement, reporting) — open the source for the full story.")];
    nodes.push(gmNewsGrid(items.slice(0, 9), index));
    if (items.length > 9) {
      const list = element("ul", "gm-news-list");
      for (const i of items.slice(9, 60)) {
        const li = element("li");
        li.append(element("small", "", [i.source, gmNewsLabel(i.title), i.published ? gmDate(i.published) : ""].filter(Boolean).join(" · ")), gmExternal(i.url, i.title));
        if (i.also?.length) li.append(element("small", "gm-muted", `Also: ${i.also.join(", ")}`));
        const game = gmNewsGame(i.title, index);
        if (game) li.append(gmLink(gmGameHref(game), `→ ${game.name}`, "gm-mini-link"));
        list.append(li);
      }
      nodes.push(list);
    }
    if (ctx.news) { const card = gmCard("Channel news", { kicker: "Seven Channels feed" }); card.append(ctx.news()); nodes.push(card); }
    return nodes;
  }, { height: 400 });
  return page;
};

/** Fold near-identical headlines (same story from several outlets) into one item with "also" sources. */
function gmDedupeNews(items) {
  const out = [];
  const words = (t) => new Set(gdFold(t).split(" ").filter((w) => w.length > 3));
  for (const item of items) {
    const w = words(item.title);
    const dup = out.find((o) => { const ow = words(o.title); const common = [...w].filter((x) => ow.has(x)).length; return common >= Math.max(3, Math.min(w.size, ow.size) * 0.6); });
    if (dup) { dup.also = [...new Set([...(dup.also || []), item.source])].filter((s) => s !== dup.source); continue; }
    out.push({ ...item });
  }
  return out;
}

/** A related game for a headline: an exact (folded) title match on one of the 3,000 most visited games. */
function gmNewsGame(title, index) {
  if (!index) return null;
  const t = ` ${gdFold(title)} `;
  return index.games.filter((g) => !g.type && (g.pop || 1e9) < 3000 && g.key.length > 4).find((g) => t.includes(` ${g.key} `)) || null;
}

async function gmPatchList(limit = 20, mineOnly = false) {
  const [patches, index] = await Promise.all([gdPatches(), gdIndex().catch(() => null)]);
  const mine = new Set(gdEntries().map((e) => e.steamAppId || index?.byId.get(e.game?.id)?.steam).filter(Boolean));
  const rows = [];
  for (const [appid, items] of Object.entries(patches)) {
    if (mineOnly && !mine.has(Number(appid))) continue;
    const game = index?.bySteam.get(Number(appid));
    for (const p of items) rows.push({ ...p, appid, game });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return gmEmpty(mineOnly ? "No recent patch notes for games in your library (Steam games only)." : "No patch notes collected yet.");
  const list = element("ul", "gm-patch-list");
  for (const p of rows.slice(0, limit)) {
    const li = element("li");
    li.append(element("small", "", [gmDate(p.date), p.version ? `v${p.version}` : "", mine.has(Number(p.appid)) ? "in your library" : ""].filter(Boolean).join(" · ")),
      p.url ? gmExternal(p.url, p.title) : element("strong", "", p.title));
    if (p.game) li.append(gmLink(gmGameHref(p.game), p.game.name, "gm-mini-link"));
    if (p.excerpt) li.append(element("p", "gm-muted", p.excerpt));
    list.append(li);
  }
  return list;
}

function gmTrailersView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Trailers"), gmNote("New trailers from official YouTube channels (PlayStation, Xbox, Nintendo, IGN, GameSpot). Videos load only when you press play."));
  gmAsync(page, async () => {
    const sidebar = await gdSidebar();
    const items = sidebar.trailers?.items || [];
    if (!items.length) return gmEmpty("No trailers right now.");
    const grid = element("div", "gm-trailer-grid");
    for (const t of items.slice(0, 30)) { const item = element("div", "gm-trailer-item"); item.append(gmTrailer(t.videoId, t.title), element("strong", "", t.title), element("small", "", [t.channel, gmDate(t.published)].filter(Boolean).join(" · "))); grid.append(item); }
    return grid;
  }, { height: 300 });
  return page;
}

// ---------- player counts ----------

function gmGamePlayers(game) {
  const box = element("div");
  gmAsync(box, async () => {
    if (!game.steam) return gmEmpty("No Steam version is linked, so there's no player data (other platforms don't publish counts).");
    const points = (await gdPlayers())[String(game.steam)] || [];
    const s = gdPlayerSummary(points);
    if (!s) return gmEmpty("This game isn't tracked yet. Player counts are recorded daily for the most popular Steam games and your library.");
    const row = element("div", "gm-stat-row");
    row.append(gmStat(s.latest.toLocaleString(), "playing now", `Steam · ${gmDate(s.latestDay)}`), gmStat(s.peak.toLocaleString(), "highest reading", gmDate(s.peakDay)), gmStat(s.avg30.toLocaleString(), "30-day average"), gmStat(s.days, "days recorded"));
    return [row, gmLineChart([{ label: "Daily peak", points: points.map((p) => [new Date(p[0]), p[2]]) }, { label: "Latest reading", points: points.map((p) => [new Date(p[0]), p[1]]), dashed: true }],
      { yFormat: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))), describe: `Steam concurrent players for ${game.name}` }),
      gmNote("Steam concurrent players only — not the total across platforms. Readings are taken when the site updates, so the daily peak is the highest reading we saw, not Steam's true daily peak.")];
  }, { height: 240 });
  return box;
}

function gmPlayersView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Player counts"), gmNote("Steam concurrent players from our daily readings (Steam only; other platforms don't publish counts)."));
  gmAsync(page, async () => {
    const [players, index] = await Promise.all([gdPlayers(), gdIndex()]);
    const rows = Object.entries(players).map(([appid, points]) => ({ appid, s: gdPlayerSummary(points), game: index.bySteam.get(Number(appid)) })).filter((r) => r.s && r.game);
    if (!rows.length) return gmEmpty("No player data collected yet.");
    const top = rows.sort((a, b) => b.s.latest - a.s.latest).slice(0, 40);
    const mine = new Set(gdEntries().map((e) => e.game?.id));
    const yours = rows.filter((r) => mine.has(r.game.id));
    const nodes = [gmCard("Most played on Steam now", { kicker: "Latest reading" })];
    nodes[0].append(gmBars(top.map((r) => [r.game.name, r.s.latest, `#games/game/${r.game.id}/players`]), { format: (v) => v.toLocaleString() }));
    if (yours.length) { const c = gmCard("Your games"); c.append(gmBars(yours.sort((a, b) => b.s.latest - a.s.latest).map((r) => [r.game.name, r.s.latest, `#games/game/${r.game.id}/players`]), { format: (v) => v.toLocaleString() })); nodes.push(c); }
    return nodes;
  }, { height: 400 });
  return page;
}
