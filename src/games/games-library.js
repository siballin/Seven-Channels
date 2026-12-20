// Video Games hub: My Library (every status, poster wall / shelf / list, filters, collections, bulk edit), the
// backlog manager (estimates kept apart from recorded time, goals), playthroughs (separate progress per run), the
// journal and reviews, lists and tier lists (drag or keyboard), the physical collection, screenshots, Steam, imports
// and exports, spoiler and display settings, the classic list, personal statistics and Wrapped.
// Games stay channel entries (shared with the classic list); extras live in games-state.js and sync with your account.

gmViews.library = function library(route, ctx) {
  const views = { backlog: gmBacklogView, playthroughs: gmPlaythroughsView, journal: gmJournalView, lists: gmListsView, collection: gmCollectionView, screenshots: gmScreenshotsView,
    steam: gmSteamView, import: gmImportView, settings: gmSettingsView, classic: gmClassicView };
  return (views[route.sub] || gmLibraryView)(route, ctx);
};

function gmEntryGame(e) {
  return { id: e.game?.id, name: e.title, cover: e.game?.cover, year: Number(String(e.game?.released || "").slice(0, 4)) || null, families: [] };
}

function gmLibraryView(route) {
  const params = gmParams(route.raw);
  const base = "#games/library";
  const page = element("div", "gm-library");
  const status = params.get("status") || "";
  const view = params.get("view") || gmLocal().libView || "wall";
  const sort = params.get("sort") || "updated";
  const all = gdEntries();
  const counts = Object.fromEntries(gdStatuses.map(([s]) => [s, all.filter((e) => gdStatusOf(e) === s).length]));
  page.append(element("h2", "gm-page-title", "My Library"));
  const s = gdStats(entries, gamesLibGetState());
  const top = element("div", "gm-stat-row");
  top.append(gmStat(s.total, "games"), gmStat(s.owned, "owned (marked)"), gmStat(counts.playing, "playing"), gmStat(counts.completed + counts.hundred, "completed"), gmStat(`${s.recordedHours} h`, "recorded"));
  page.append(top, gmChipRow([["", `All (${all.length})`], ...gdStatuses.map(([k, l]) => [k, `${l} (${counts[k]})`])], status, (v) => { params.set("status", v); gmSetParams(base, params); }, "Status"));
  const collections = gamesLibGetState().lists.filter((l) => l.kind === "collection");
  const controls = element("div", "gm-filters");
  const q = element("input", "gm-input");
  q.type = "search";
  q.value = params.get("q") || "";
  q.placeholder = "Filter your games";
  q.setAttribute("aria-label", "Filter your games");
  q.addEventListener("change", () => { params.set("q", q.value.trim()); gmSetParams(base, params); });
  controls.append(q,
    gmSelect("Platform", [...new Set(all.map((e) => e.platform).filter(Boolean))].sort().map((p) => [p, p]), params.get("platform"), (v) => { params.set("platform", v); gmSetParams(base, params); }),
    gmSelect("Format", [["digital", "Digital"], ["physical", "Physical"], ["subscription", "Subscription"]], params.get("format"), (v) => { params.set("format", v); gmSetParams(base, params); }),
    gmSelect("Collection", collections.map((c) => [c.id, c.name]), params.get("collection"), (v) => { params.set("collection", v); gmSetParams(base, params); }),
    gmSelect("Sort", [["updated", "Recently updated"], ["title", "Title"], ["rating", "Your rating"], ["hours", "Recorded hours"], ["priority", "Priority"], ["released", "Release date"], ["purchased", "Purchase date"]], sort,
      (v) => { params.set("sort", v); gmSetParams(base, params); }, { any: null }),
    gmChipRow([["wall", "Poster wall"], ["shelf", "Shelves"], ["list", "List"]], view, (v) => { gmSaveLocal({ libView: v }); params.set("view", v); gmSetParams(base, params); }, "View"));
  page.append(controls);
  const lib = new Map(gamesLibGetState().library.map((r) => [r.id, r]));
  const coll = collections.find((c) => c.id === params.get("collection"));
  let list = all.filter((e) => (!status || gdStatusOf(e) === status) && (!params.get("q") || gmMatch(params.get("q"), e.title)) && (!params.get("platform") || e.platform === params.get("platform"))
    && (!params.get("format") || lib.get(`g:${e.game?.id}`)?.format === params.get("format")) && (!coll || coll.items.some((i) => i.id === e.game?.id)));
  const prio = { high: 0, medium: 1, low: 2 };
  list.sort({
    updated: (a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")), title: (a, b) => a.title.localeCompare(b.title), rating: (a, b) => (b.rating || 0) - (a.rating || 0),
    hours: (a, b) => gdRecordedMinutes(b) - gdRecordedMinutes(a), priority: (a, b) => (prio[lib.get(`g:${a.game?.id}`)?.priority] ?? 3) - (prio[lib.get(`g:${b.game?.id}`)?.priority] ?? 3),
    released: (a, b) => String(b.game?.released || "").localeCompare(String(a.game?.released || "")), purchased: (a, b) => String(lib.get(`g:${b.game?.id}`)?.purchased || "").localeCompare(String(lib.get(`g:${a.game?.id}`)?.purchased || "")),
  }[sort]);
  if (coll) list = coll.items.map((i) => list.find((e) => e.game?.id === i.id)).filter(Boolean);
  if (!list.length) { page.append(gmEmpty(all.length ? "Nothing matches." : "Your library is empty. Add games from any game page, import from Steam or a CSV, or use the classic list.", gmLink("#games/library/import", "Import", "gm-button"))); return page; }
  // Bulk edit: select games, then set status, platform, format or add to a collection.
  const selected = new Set();
  const bulk = element("div", "gm-bulk");
  const bulkCount = element("span", "", "0 selected");
  const apply = (fn) => { for (const e of list) if (selected.has(e.id)) fn(e); saveEntries(); gmRefresh(); };
  bulk.append(bulkCount,
    gmSelect("Set status", gdStatuses, "", (v) => v && apply((e) => { e.gameStatus = v; e.status = gdEntryStatusFor(v); })),
    gmSelect("Set format", [["digital", "Digital"], ["physical", "Physical"], ["subscription", "Subscription"]], "", (v) => v && apply((e) => e.game?.id && gdPutLib(e.game.id, { format: v, owned: v !== "subscription" }))),
    gmSelect("Add to collection", [...collections.map((c) => [c.id, c.name]), ["new", "New collection…"]], "", (v) => {
      if (!v) return;
      let c = collections.find((x) => x.id === v);
      if (v === "new") { const name = prompt("Collection name"); if (!name) return; c = gamesLibPut("lists", { id: `c:${Date.now().toString(36)}`, kind: "collection", name: name.slice(0, 60), items: [] }); }
      const items = [...c.items];
      for (const e of list) if (selected.has(e.id) && e.game?.id && !items.some((i) => i.id === e.game.id)) items.push({ id: e.game.id });
      gamesLibPut("lists", { ...c, items });
      gmRefresh();
    }));
  bulk.hidden = true;
  const toggle = (e, box) => { box.checked ? selected.add(e.id) : selected.delete(e.id); bulkCount.textContent = `${selected.size} selected`; bulk.hidden = !selected.size; };
  page.append(bulk);
  const card = (e) => {
    const wrap = element("div", "gm-lib-item");
    const box = element("input", "gm-lib-check");
    box.type = "checkbox";
    box.setAttribute("aria-label", `Select ${e.title}`);
    box.addEventListener("change", () => toggle(e, box));
    const g = gmEntryGame(e);
    const link = gmLink(e.game?.id ? gmGameHref(g) : "#games/library/classic", "", "gm-poster");
    link.append(gmCover(g), element("span", `gm-status-dot is-${gdStatusOf(e)}`, gdStatusLabels[gdStatusOf(e)]));
    const text = element("span", "gm-poster-text");
    text.append(element("strong", "", e.title), element("small", "", [e.platform, gdRecordedMinutes(e) ? gmHours(gdRecordedMinutes(e) / 60) : "", e.rating ? `${e.rating}/10` : ""].filter(Boolean).join(" · ")));
    link.append(text);
    wrap.append(box, link);
    return wrap;
  };
  if (view === "shelf") {
    for (const [st, label] of gdStatuses) {
      const group = list.filter((e) => gdStatusOf(e) === st);
      if (!group.length) continue;
      const c = gmCard(`${label} (${group.length})`);
      const shelf = element("div", "gm-shelf");
      group.forEach((e) => shelf.append(card(e)));
      c.append(shelf);
      page.append(c);
    }
  } else if (view === "list") {
    const box = element("div", "gm-media-list");
    for (const e of list) {
      const row = element("div", "gm-media-row");
      const check = element("input", "gm-lib-check");
      check.type = "checkbox";
      check.setAttribute("aria-label", `Select ${e.title}`);
      check.addEventListener("change", () => toggle(e, check));
      const g = gmEntryGame(e);
      const link = gmLink(e.game?.id ? gmGameHref(g) : "#games/library/classic", "", "gm-media-row-link");
      const text = element("span");
      const l = lib.get(`g:${e.game?.id}`) || {};
      text.append(element("strong", "", e.title), element("small", "", [gdStatusLabels[gdStatusOf(e)], e.platform, l.format, l.purchased ? `bought ${gmDate(l.purchased)}` : "", gmHours(gdRecordedMinutes(e) / 60) + " recorded"].filter(Boolean).join(" · ")));
      link.append(gmCover(g, "gm-cover is-small"), text, element("b", "gm-score", e.rating ? `${e.rating}` : ""));
      row.append(check, link, gmQuickSession(e));
      box.append(row);
    }
    page.append(box);
  } else {
    const wall = element("div", "gm-grid is-wall");
    list.forEach((e) => wall.append(card(e)));
    page.append(wall);
  }
  if (coll) page.append(gmCollectionOrder(coll, list));
  return page;
}

/** Reorder a custom collection: drag and drop, with up/down buttons as the keyboard-accessible alternative. */
function gmCollectionOrder(coll, list) {
  const card = gmCard(`Order “${coll.name}”`, { kicker: "Drag, or use the arrows" });
  const ol = element("ol", "gm-order-list");
  const save = (items) => { gamesLibPut("lists", { ...coll, items }); gmRefresh(); };
  coll.items.forEach((item, i) => {
    const e = list.find((x) => x.game?.id === item.id);
    const li = element("li", "gm-order-item");
    li.draggable = true;
    li.dataset.index = String(i);
    li.addEventListener("dragstart", (ev) => ev.dataTransfer.setData("text/plain", String(i)));
    li.addEventListener("dragover", (ev) => ev.preventDefault());
    li.addEventListener("drop", (ev) => { ev.preventDefault(); const from = Number(ev.dataTransfer.getData("text/plain")); const items = [...coll.items]; const [m] = items.splice(from, 1); items.splice(i, 0, m); save(items); });
    const up = gmButton("↑", () => { const items = [...coll.items]; [items[i - 1], items[i]] = [items[i], items[i - 1]]; save(items); }, "gm-step-btn");
    up.disabled = i === 0;
    up.setAttribute("aria-label", "Move up");
    const down = gmButton("↓", () => { const items = [...coll.items]; [items[i + 1], items[i]] = [items[i], items[i + 1]]; save(items); }, "gm-step-btn");
    down.disabled = i === coll.items.length - 1;
    down.setAttribute("aria-label", "Move down");
    const remove = gmButton("✕", () => save(coll.items.filter((_, j) => j !== i)), "gm-step-btn");
    remove.setAttribute("aria-label", "Remove from collection");
    li.append(element("span", "gm-order-n", String(i + 1)), element("span", "", e?.title || `IGDB #${item.id}`), up, down, remove);
    ol.append(li);
  });
  card.append(ol);
  return card;
}

// ---------- backlog ----------

function gmBacklogView(route) {
  const params = gmParams(route.raw);
  const sort = params.get("sort") || "priority";
  const page = element("div", "gm-backlog");
  page.append(element("h2", "gm-page-title", "Backlog"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const list = gdEntries();
    const details = await gdDetails(list.map((e) => e.game?.id).filter(Boolean));
    const detailOf = (e) => details.get(e.game?.id);
    const b = gdBacklog(entries, detailOf);
    const head = element("div", "gm-stat-row");
    head.append(gmRing(b.completionRate || 0, "completed vs unfinished"), gmStat(b.unfinished, "unfinished games"), gmStat(`${b.estimatedRemainingHours} h`, "estimated left", `IGDB main story − your time, ${b.withEstimate} games`),
      gmStat(b.withoutEstimate, "without an estimate"), gmStat(b.averageLength ? gmHours(b.averageLength) : "—", "average main story"), gmStat(b.dropped, "dropped"));
    const nodes = [head, gmNote("Estimates use IGDB players' main-story times; recorded time is your own hours or sessions. They're never mixed.")];
    // Goals
    const goals = gamesLibGetState().goals;
    const goalCard = gmCard("Goals", { kicker: "Checked against your library" });
    const month = new Date().toISOString().slice(0, 7);
    const completedThisMonth = list.filter((e) => String(e.finished || "").startsWith(month)).length;
    const unfinishedNow = b.unfinished;
    for (const g of goals) {
      let have = 0, need = g.target || 1, text = g.label;
      if (g.kind === "monthly") { have = completedThisMonth; text = `Complete ${need} games in ${gmDate(month)}`; }
      if (g.kind === "reduce") { const start = g.start || unfinishedNow; need = Math.ceil(start * (g.target / 100)); have = Math.max(0, start - unfinishedNow); text = `Cut the backlog by ${g.target}% (from ${start})`; }
      if (g.kind === "franchise") { const f = (await gdFranchises().catch(() => [])).find((x) => String(x.id) === String(g.franchise)); const done = new Set(list.filter((e) => ["completed", "hundred"].includes(gdStatusOf(e))).map((e) => e.game?.id)); need = f?.games.length || 1; have = (f?.games || []).filter((id) => done.has(id)).length; text = `Finish ${f?.name || "a franchise"}`; }
      if (g.kind === "short") { have = list.filter((e) => ["completed", "hundred"].includes(gdStatusOf(e)) && (detailOf(e)?.timeToBeat?.main || 99) <= 10 && String(e.finished || "") >= (g.since || "")).length; text = `Finish ${need} short games (≤10 h)`; }
      const row = element("div", "gm-goal");
      const bar = element("span", "gm-progress is-big");
      bar.style.setProperty("--p", String(Math.min(1, have / need)));
      row.append(element("strong", "", text), bar, element("small", "", `${Math.min(have, need)} / ${need}`), gmButton("Remove", () => { gamesLibRemove("goals", g.id); gmRefresh(); }, "gm-button is-quiet"));
      goalCard.append(row);
    }
    const add = element("div", "gm-filters");
    add.append(gmSelect("Add a goal", [["monthly", "Complete N games this month"], ["reduce", "Reduce the backlog by N%"], ["short", "Finish N short games"], ["franchise", "Finish a franchise"]], "", async (kind) => {
      if (!kind) return;
      if (kind === "franchise") {
        const name = prompt("Franchise name (as in the database)");
        const f = name && (await gdFranchises().catch(() => [])).find((x) => gmMatch(name, x.name) >= 80);
        if (!f) return alert("Couldn't find that franchise.");
        gamesLibPut("goals", { id: `goal:${Date.now()}`, kind, franchise: f.id });
      } else {
        const n = Number(prompt(kind === "reduce" ? "Percent to cut" : "How many games?", kind === "reduce" ? "20" : "5"));
        if (!(n > 0)) return;
        gamesLibPut("goals", { id: `goal:${Date.now()}`, kind, target: n, start: kind === "reduce" ? unfinishedNow : undefined, since: new Date().toISOString().slice(0, 10) });
      }
      gmRefresh();
    }));
    goalCard.append(add);
    nodes.push(goalCard);
    // Sortable table of unfinished games.
    const lib = new Map(gamesLibGetState().library.map((r) => [r.id, r]));
    const prio = { high: 0, medium: 1, low: 2 };
    const rows = [...b.rows].sort({
      priority: (x, y) => (prio[lib.get(`g:${x.entry.game?.id}`)?.priority] ?? 3) - (prio[lib.get(`g:${y.entry.game?.id}`)?.priority] ?? 3),
      shortest: (x, y) => (x.left ?? 1e9) - (y.left ?? 1e9), longest: (x, y) => (y.left ?? -1) - (x.left ?? -1), rating: (x, y) => (detailOf(y.entry)?.rating || 0) - (detailOf(x.entry)?.rating || 0),
      released: (x, y) => String(detailOf(y.entry)?.released || "").localeCompare(String(detailOf(x.entry)?.released || "")),
      purchased: (x, y) => String(lib.get(`g:${y.entry.game?.id}`)?.purchased || "").localeCompare(String(lib.get(`g:${x.entry.game?.id}`)?.purchased || "")),
      progress: (x, y) => (y.main ? y.recordedHours / y.main : 0) - (x.main ? x.recordedHours / x.main : 0),
      genre: (x, y) => String((detailOf(x.entry)?.genres || ["~"])[0]).localeCompare(String((detailOf(y.entry)?.genres || ["~"])[0])),
      added: (x, y) => String(y.entry.created || "").localeCompare(String(x.entry.created || "")),
    }[sort] || (() => 0));
    const card = gmCard(`Unfinished (${rows.length})`);
    card.append(gmChipRow([["priority", "Priority"], ["shortest", "Shortest left"], ["longest", "Longest left"], ["rating", "Rating"], ["released", "Release date"], ["purchased", "Purchase date"], ["progress", "Progress"], ["genre", "Genre"], ["added", "Recently added"]],
      sort, (v) => { params.set("sort", v); gmSetParams("#games/library/backlog", params); }, "Sort"));
    const table = element("table", "gm-table");
    table.createTHead().insertRow().append(...["Game", "Status", "Priority", "Recorded", "Main story (IGDB)", "Left (estimate)", "Genre"].map((h) => element("th", "", h)));
    const body = table.createTBody();
    for (const r of rows) {
      const tr = body.insertRow();
      const name = element("td");
      name.append(r.entry.game?.id ? gmLink(`#games/game/${r.entry.game.id}`, r.entry.title) : r.entry.title);
      const pr = element("td");
      pr.append(gmSelect("", [["high", "High"], ["medium", "Medium"], ["low", "Low"]], lib.get(`g:${r.entry.game?.id}`)?.priority, (v) => r.entry.game?.id && gdPutLib(r.entry.game.id, { priority: v }), { any: "—" }));
      tr.append(name, element("td", "", gdStatusLabels[gdStatusOf(r.entry)]), pr, element("td", "", gmHours(r.recordedHours)), element("td", "", r.main ? gmHours(r.main) : "—"),
        element("td", "", r.left !== null ? gmHours(r.left) : "—"), element("td", "", (detailOf(r.entry)?.genres || [])[0] || ""));
    }
    const wrap = element("div", "gm-table-wrap");
    wrap.append(table);
    card.append(rows.length ? wrap : gmEmpty("No unfinished games."));
    nodes.push(card);
    // Subscription matches from the Game Pass lists (leaving soon first).
    const sidebar = await gdSidebar().catch(() => ({}));
    const pass = sidebar.gamePass?.items?.[0] || {};
    const titles = new Map(b.rows.map((r) => [gdFold(r.entry.title), r.entry]));
    const leaving = (pass.leaving || []).filter((x) => titles.has(gdFold(x.title)));
    if (leaving.length) { const c = gmCard("Leaving Game Pass soon", { kicker: "From your backlog (Xbox's US list)" }); const l = element("ul", "gm-mini-list"); leaving.forEach((x) => l.append(element("li", "", x.title))); c.append(l); nodes.push(c); }
    return nodes;
  }, { height: 400 });
  return page;
}

// ---------- playthroughs ----------

function gmPlaythroughForm(game, existing = null, onSave = gmRefresh) {
  const form = element("form", "gm-form-grid gm-playthrough-form");
  const p = existing || {};
  const f = {
    label: gmInput("Label", p.label, { placeholder: "e.g. Critical Mode, NG+, 100% run" }), platform: gmInput("Platform", p.platform, { placeholder: "PS5, PC…" }),
    difficulty: gmInput("Difficulty", p.difficulty), start: gmInput("Started", p.start || new Date().toISOString().slice(0, 10), { type: "date" }), end: gmInput("Finished", p.end, { type: "date" }),
    chapter: gmInput("Current chapter", p.chapter), main: gmInput("Main story %", p.main, { type: "number", min: "0" }), side: gmInput("Side content %", p.side, { type: "number", min: "0" }),
    hours: gmInput("Hours", p.hours, { type: "number", step: "0.1", min: "0" }), achievements: gmInput("Achievements earned", p.achievements, { type: "number", min: "0" }),
    collectibles: gmInput("Collectibles", p.collectibles, { placeholder: "e.g. 54/100 lucky emblems" }),
  };
  const kind = gmSelect("Kind", [["standard", "Standard"], ["ngplus", "New Game Plus"], ["completionist", "Completionist"], ["challenge", "Challenge run"], ["speedrun", "Speedrun attempt"]], p.kind || "standard", () => {}, { any: null });
  const build = element("textarea", "gm-input");
  build.rows = 2; build.placeholder = "Build / character / party configuration"; build.value = p.build || ""; build.setAttribute("aria-label", "Build");
  const notes = element("textarea", "gm-input");
  notes.rows = 2; notes.placeholder = "Notes"; notes.value = p.notes || ""; notes.setAttribute("aria-label", "Notes");
  const save = element("button", "gm-button is-primary", existing ? "Save playthrough" : "Start playthrough");
  save.type = "submit";
  form.append(...Object.values(f), kind, build, notes, save);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const num = (x) => (x.input.value === "" ? null : Number(x.input.value));
    gamesLibPut("playthroughs", { ...p, id: p.id || `pt:${game.id}:${Date.now().toString(36)}`, game: game.id, title: game.name, label: f.label.input.value.trim().slice(0, 60) || "Playthrough",
      platform: f.platform.input.value.slice(0, 40), difficulty: f.difficulty.input.value.slice(0, 40), start: f.start.input.value, end: f.end.input.value, chapter: f.chapter.input.value.slice(0, 80),
      main: num(f.main), side: num(f.side), hours: num(f.hours), achievements: num(f.achievements), collectibles: f.collectibles.input.value.slice(0, 80), kind: form.querySelector("select").value,
      build: build.value.slice(0, 2000), notes: notes.value.slice(0, 4000) });
    onSave();
  });
  return form;
}

function gmPlaythroughCard(p) {
  const card = gmCard(p.label, { kicker: `${p.title || ""}${p.kind && p.kind !== "standard" ? ` · ${p.kind}` : ""}`, more: `#games/library/playthroughs?id=${encodeURIComponent(p.id)}`, moreText: "Dashboard" });
  const row = element("div", "gm-stat-row");
  row.append(gmRing((p.main || 0) / 100, "main story"), gmRing((p.side || 0) / 100, "side content"), gmStat(p.hours ? gmHours(p.hours) : "—", "hours (this run)"),
    gmStat(p.end ? gmDate(p.end) : p.chapter || "in progress", p.end ? "finished" : "current"));
  card.append(row, element("p", "gm-muted", [p.platform, p.difficulty, p.collectibles, p.start ? `started ${gmDate(p.start)}` : ""].filter(Boolean).join(" · ")));
  return card;
}

function gmPlaythroughsView(route) {
  const params = gmParams(route.raw);
  const page = element("div", "gm-playthroughs");
  const all = gamesLibGetState().playthroughs;
  const id = params.get("id");
  if (id) {
    const p = all.find((x) => x.id === id);
    if (!p) { page.append(gmEmpty("That playthrough wasn't found.")); return page; }
    page.append(element("span", "gm-kicker", "Playthrough dashboard"), element("h2", "gm-page-title", `${p.title} — ${p.label}`), gmPlaythroughCard(p));
    const edit = gmCard("Update progress");
    edit.append(gmPlaythroughForm({ id: p.game, name: p.title }, p));
    const lists = gmCard("Checklists for this run", { kicker: "Guides & collectibles", more: `#games/guides?game=${p.game}`, moreText: "Guides" });
    lists.append(gmChecklistPanel(p.game, p.id));
    const delBtn = gmButton("Delete playthrough", () => { if (confirm("Delete this playthrough?")) { gamesLibRemove("playthroughs", p.id); location.hash = "#games/library/playthroughs"; } }, "gm-button is-quiet");
    if (p.build) { const b = gmCard("Build"); b.append(element("p", "gm-prose", p.build)); page.append(b); }
    page.append(edit, lists, delBtn);
    return page;
  }
  page.append(element("h2", "gm-page-title", "Playthroughs"), gmNote("Each run keeps its own progress, hours, difficulty and checklists — e.g. a Critical Mode run alongside a story run."));
  if (!all.length) page.append(gmEmpty("Start a playthrough from a game's “My progress” tab."));
  const active = all.filter((p) => !p.end), done = all.filter((p) => p.end);
  for (const [title, list] of [["In progress", active], ["Finished", done]]) {
    if (!list.length) continue;
    const wrap = element("div", "gm-card-grid");
    list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).forEach((p) => wrap.append(gmPlaythroughCard(p)));
    page.append(element("h3", "gm-section-title", title), wrap);
  }
  return page;
}

/** Game page: My progress (playthroughs, sessions, your copy). */
function gmGameProgress(game) {
  const box = element("div");
  const entry = gdEntry(game.id);
  const runs = gamesLibGetState().playthroughs.filter((p) => p.game === game.id);
  const head = element("div", "gm-stat-row");
  head.append(gmStat(entry ? gdStatusLabels[gdStatusOf(entry)] : "Not in library", "status"), gmStat(entry ? gmHours(gdRecordedMinutes(entry) / 60) : "—", "recorded"),
    gmStat(game.timeToBeat?.main ? gmHours(game.timeToBeat.main) : "—", "main story (IGDB)", "estimate"), gmStat(game.timeToBeat?.complete ? gmHours(game.timeToBeat.complete) : "—", "completionist (IGDB)", "estimate"),
    gmStat(runs.length, "playthroughs"));
  box.append(head);
  runs.forEach((p) => box.append(gmPlaythroughCard(p)));
  const add = gmCard(runs.length ? "Start another playthrough" : "Start a playthrough");
  add.append(gmPlaythroughForm(game));
  box.append(add);
  if (entry) {
    const sessions = gmCard("Sessions", { kicker: "Recorded play" });
    const list = (entry.sessions || []).slice().reverse();
    if (!list.length) sessions.append(gmEmpty("Log a session from the header."));
    else { const ul = element("ul", "gm-mini-list"); list.slice(0, 30).forEach((s) => ul.append(element("li", "", `${gmDate(s.date)} · ${s.minutes} min${s.note ? ` · ${s.note}` : ""}`))); sessions.append(ul); }
    box.append(sessions, gmLibraryCard(game));
  }
  return box;
}

// ---------- journal ----------

function gmJournalView() {
  const page = element("div", "gm-journal");
  page.append(element("h2", "gm-page-title", "Journal"));
  const state = gamesLibGetState();
  const items = [
    ...gdEntries().flatMap((e) => (e.sessions || []).map((s) => ({ at: s.date, kind: "session", e, s }))),
    ...state.reviews.map((r) => ({ at: (r.updatedAt || r.at || "").slice(0, 10), kind: "review", r })),
    ...gdEntries().filter((e) => e.finished).map((e) => ({ at: e.finished, kind: "finished", e })),
    ...state.playthroughs.map((p) => ({ at: p.start, kind: "started", p })),
  ].filter((x) => x.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!items.length) { page.append(gmEmpty("Sessions, reviews, completions and playthroughs you record appear here.")); return page; }
  const months = new Map();
  for (const it of items.slice(0, 500)) { const k = String(it.at).slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(it); }
  for (const [month, list] of months) {
    const card = gmCard(gmDate(month));
    const ul = element("ul", "gm-journal-list");
    for (const it of list) {
      const li = element("li", `is-${it.kind}`);
      li.append(element("small", "", gmDate(it.at, { month: "short", day: "numeric" })));
      if (it.kind === "session") li.append(it.e.game?.id ? gmLink(`#games/game/${it.e.game.id}`, it.e.title) : it.e.title, element("small", "gm-muted", `${it.s.minutes} min${it.s.note ? ` — ${it.s.note}` : ""}`));
      if (it.kind === "finished") li.append(element("span", "", "🏁 Finished "), it.e.game?.id ? gmLink(`#games/game/${it.e.game.id}`, it.e.title) : it.e.title);
      if (it.kind === "started") li.append(element("span", "", "▶ Started playthrough "), gmLink(`#games/library/playthroughs?id=${encodeURIComponent(it.p.id)}`, `${it.p.title} — ${it.p.label}`));
      if (it.kind === "review") {
        li.append(gmLink(`#games/game/${it.r.game}/reception`, `Review: ${it.r.title}`));
        const scores = Object.entries(it.r.scores || {}).map(([k, v]) => `${k} ${v}`).join(" · ");
        if (scores) li.append(element("small", "gm-muted", `${scores} (of ${it.r.scale || 10})`));
        if (it.r.text) li.append(it.r.spoiler ? gmButton("Contains spoilers — show", (ev) => ev.currentTarget.replaceWith(element("p", "", it.r.text)), "gm-spoiler is-block") : element("p", "", it.r.text));
      }
      ul.append(li);
    }
    card.append(ul);
    page.append(card);
  }
  return page;
}

// ---------- lists & tiers ----------

const gmTiers = ["S", "A", "B", "C", "D"];

function gmListsView(route) {
  const params = gmParams(route.raw);
  const page = element("div", "gm-lists");
  page.append(element("h2", "gm-page-title", "Lists & tier lists"));
  const lists = gamesLibGetState().lists.filter((l) => l.kind !== "collection");
  const create = element("form", "gm-filters");
  const name = element("input", "gm-input");
  name.placeholder = "New list (e.g. Favourite boss fights, GOTY 2026)";
  name.setAttribute("aria-label", "New list name");
  const kind = element("select", "gm-select");
  kind.setAttribute("aria-label", "List type");
  for (const [v, t] of [["ranked", "Ranked list"], ["tier", "Tier list"]]) { const o = element("option", "", t); o.value = v; kind.append(o); }
  const add = element("button", "gm-button is-primary", "Create");
  add.type = "submit";
  create.append(name, kind, add);
  create.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    const rec = gamesLibPut("lists", { id: `l:${Date.now().toString(36)}`, name: name.value.trim().slice(0, 80), kind: kind.value, items: [] });
    gmSetParams("#games/library/lists", new URLSearchParams({ list: rec.id }));
  });
  page.append(create);
  const nav = element("div", "gm-link-list");
  for (const l of lists) { const a = gmLink(`#games/library/lists?list=${l.id}`, `${l.name} (${l.items.length})`, "gm-link-pill"); if (l.id === params.get("list")) a.setAttribute("aria-current", "page"); nav.append(a); }
  page.append(lists.length ? nav : gmEmpty("Make a ranked list or an S–D tier list of games."));
  const list = lists.find((l) => l.id === params.get("list"));
  if (!list) return page;
  const save = (items, extra = {}) => { gamesLibPut("lists", { ...list, ...extra, items }); gmRefresh(); };
  const tools = element("div", "gm-filters");
  const input = element("input", "gm-input");
  input.placeholder = "Add a game…";
  input.setAttribute("aria-label", "Add a game to the list");
  const suggest = element("div", "gm-suggest");
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await gmSearch(input.value, { types: ["game"], limit: 6 }).catch(() => []) : [];
      suggest.replaceChildren(...hits.map((h) => gmButton(h.name, () => save([...list.items.filter((i) => i.id !== h.id), { id: h.id, name: h.name, cover: h.item.cover, tier: list.kind === "tier" ? "B" : "" }]), "gm-chip")));
    }, 200);
  });
  tools.append(input, suggest,
    gmButton("Duplicate", () => { const copy = gamesLibPut("lists", { ...list, id: `l:${Date.now().toString(36)}`, name: `${list.name} (copy)` }); gmSetParams("#games/library/lists", new URLSearchParams({ list: copy.id })); }, "gm-button is-quiet"),
    gmButton("Rename", () => { const n = prompt("List name", list.name); if (n) save(list.items, { name: n.slice(0, 80) }); }, "gm-button is-quiet"),
    gmButton("Export text", () => gmDownload(`${gdFold(list.name).replace(/ /g, "-")}.txt`, list.kind === "tier" ? gmTiers.map((t) => `${t}: ${list.items.filter((i) => i.tier === t).map((i) => i.name).join(", ")}`).join("\n") : list.items.map((i, n) => `${n + 1}. ${i.name}`).join("\n")), "gm-button is-quiet"),
    gmButton("Delete", () => { if (confirm(`Delete “${list.name}”?`)) { gamesLibRemove("lists", list.id); gmSetParams("#games/library/lists", new URLSearchParams()); } }, "gm-button is-quiet"));
  page.append(element("h3", "gm-card-title", list.name), tools);
  const item = (i, n) => {
    const row = element("div", "gm-list-item");
    row.draggable = true;
    row.addEventListener("dragstart", (ev) => ev.dataTransfer.setData("text/plain", String(i.id)));
    row.append(element("span", "gm-list-n", list.kind === "tier" ? "" : String(n + 1)), gmCover(i, "gm-cover is-tiny"), gmLink(`#games/game/${i.id}`, i.name));
    const tl = element("span", "gm-list-tools");
    if (list.kind === "tier") {
      const sel = element("select", "gm-select");
      sel.setAttribute("aria-label", `Tier for ${i.name}`);
      for (const t of gmTiers) { const o = element("option", "", t); o.value = t; o.selected = i.tier === t; sel.append(o); }
      sel.addEventListener("change", () => save(list.items.map((x) => (x.id === i.id ? { ...x, tier: sel.value } : x))));
      tl.append(sel);
    } else {
      const up = gmButton("↑", () => { const it = [...list.items]; [it[n - 1], it[n]] = [it[n], it[n - 1]]; save(it); }, "gm-step-btn");
      up.disabled = n === 0; up.setAttribute("aria-label", `Move ${i.name} up`);
      const down = gmButton("↓", () => { const it = [...list.items]; [it[n + 1], it[n]] = [it[n], it[n + 1]]; save(it); }, "gm-step-btn");
      down.disabled = n === list.items.length - 1; down.setAttribute("aria-label", `Move ${i.name} down`);
      tl.append(up, down);
    }
    const rm = gmButton("✕", () => save(list.items.filter((x) => x.id !== i.id)), "gm-step-btn");
    rm.setAttribute("aria-label", `Remove ${i.name}`);
    tl.append(rm);
    row.append(tl);
    return row;
  };
  const body = element("div", list.kind === "tier" ? "gm-tiers" : "gm-ranked");
  if (list.kind === "tier") {
    for (const t of gmTiers) {
      const tierRow = element("div", `gm-tier is-${t.toLowerCase()}`);
      tierRow.addEventListener("dragover", (ev) => ev.preventDefault());
      tierRow.addEventListener("drop", (ev) => { ev.preventDefault(); const id = Number(ev.dataTransfer.getData("text/plain")); save(list.items.map((x) => (x.id === id ? { ...x, tier: t } : x))); });
      tierRow.append(element("b", "gm-tier-label", t));
      const items = element("div", "gm-tier-items");
      list.items.filter((i) => i.tier === t).forEach((i) => items.append(item(i, list.items.indexOf(i))));
      tierRow.append(items);
      body.append(tierRow);
    }
  } else {
    list.items.forEach((i, n) => {
      const row = item(i, n);
      row.addEventListener("dragover", (ev) => ev.preventDefault());
      row.addEventListener("drop", (ev) => { ev.preventDefault(); const id = Number(ev.dataTransfer.getData("text/plain")); const it = [...list.items]; const from = it.findIndex((x) => x.id === id); const [m] = it.splice(from, 1); it.splice(n, 0, m); save(it); });
      body.append(row);
    });
  }
  page.append(list.items.length ? body : gmEmpty("Add games with the search above."), gmNote("Drag to reorder or change tier, or use the arrows and tier menus."));
  return page;
}

// ---------- collection & screenshots ----------

function gmDownscale(file, max = 720) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function gmCollectionView() {
  const page = element("div", "gm-collection");
  page.append(element("h2", "gm-page-title", "Physical collection"), gmNote("Games, consoles, controllers, collector's editions and memorabilia you own. Hardware items can link to your shared hardware profile. Values you enter are yours — no market prices are estimated."));
  const items = gamesLibGetState().collection;
  const form = element("form", "gm-form-grid");
  const f = { title: gmInput("Item", ""), edition: gmInput("Edition", "", { placeholder: "Collector's, Day One…" }), platform: gmInput("Platform", ""), purchased: gmInput("Purchased", "", { type: "date" }),
    price: gmInput("Price paid", "", { type: "number", step: "0.01", min: "0" }), photo: gmInput("Photo", "", { type: "file" }) };
  f.photo.input.accept = "image/*";
  const kind = gmSelect("Type", [["game", "Physical game"], ["console", "Console"], ["controller", "Controller"], ["collectors", "Collector's edition"], ["accessory", "Accessory"], ["retro", "Retro cartridge"], ["memorabilia", "Memorabilia"]], "game", () => {}, { any: null });
  const condition = gmSelect("Condition", [["sealed", "Sealed"], ["mint", "Mint"], ["good", "Good"], ["fair", "Fair"], ["poor", "Poor"]], "", () => {});
  const status = gmSelect("Status", [["owned", "Owned"], ["wishlist", "Wishlist"]], "owned", () => {}, { any: null });
  const notes = element("textarea", "gm-input");
  notes.rows = 2; notes.placeholder = "Notes"; notes.setAttribute("aria-label", "Notes");
  const add = element("button", "gm-button is-primary", "Add item");
  add.type = "submit";
  form.append(...Object.values(f), kind, condition, status, notes, add);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!f.title.input.value.trim()) return f.title.input.focus();
    const file = f.photo.input.files?.[0];
    const image = file ? await gmDownscale(file, 480).catch(() => "") : "";
    const selects = form.querySelectorAll("select");
    const rec = gamesLibPut("collection", { id: `c:${Date.now().toString(36)}`, title: f.title.input.value.trim().slice(0, 120), edition: f.edition.input.value.slice(0, 80), platform: f.platform.input.value.slice(0, 40),
      purchased: f.purchased.input.value, price: f.price.input.value === "" ? null : Number(f.price.input.value), kind: selects[0].value, condition: selects[1].value, status: selects[2].value, notes: notes.value.slice(0, 1000), image });
    if (["console", "controller", "accessory"].includes(rec.kind) && typeof gearPut === "function") gearPut("peripherals", { id: `col:${rec.id}`, kind: rec.kind, name: rec.title, source: "games-collection" });
    gmRefresh();
  });
  page.append(form);
  if (!items.length) { page.append(gmEmpty("Nothing in your collection yet.")); return page; }
  const totals = element("div", "gm-stat-row");
  totals.append(gmStat(items.filter((i) => i.status !== "wishlist").length, "owned items"), gmStat(items.filter((i) => i.status === "wishlist").length, "wishlist"), gmStat(gmMoney(items.reduce((a, i) => a + (Number(i.price) || 0), 0)), "spent (entered)"));
  page.append(totals, gmButton("Export CSV", () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    gmDownload("game-collection.csv", [["title", "type", "edition", "platform", "condition", "status", "purchased", "price", "notes"].join(","), ...items.map((i) => [i.title, i.kind, i.edition, i.platform, i.condition, i.status, i.purchased, i.price, i.notes].map(esc).join(","))].join("\n"), "text/csv");
  }, "gm-button is-quiet"));
  const shelf = element("div", "gm-collection-shelf");
  for (const i of [...items].reverse()) {
    const card = element("div", "gm-collection-item");
    const pic = element("span", "gm-collection-pic");
    if (i.image) { const img = document.createElement("img"); img.src = i.image; img.alt = ""; pic.append(img); } else pic.textContent = { console: "🕹", controller: "🎮", game: "💿", collectors: "📦", retro: "👾" }[i.kind] || "★";
    card.append(pic, element("strong", "", i.title), element("small", "", [i.edition, i.platform, i.condition, i.status === "wishlist" ? "wishlist" : "", i.price ? gmMoney(i.price) : ""].filter(Boolean).join(" · ")),
      gmButton("Remove", () => { if (confirm(`Remove “${i.title}”?`)) { gamesLibRemove("collection", i.id); gmRefresh(); } }, "gm-button is-quiet"));
    shelf.append(card);
  }
  page.append(shelf);
  return page;
}

function gmScreenshotsView(route) {
  const params = gmParams(route.raw);
  const page = element("div", "gm-screenshots");
  page.append(element("h2", "gm-page-title", "Screenshots & virtual photography"), gmNote("Images are downscaled before saving (they sync with your account, so very large libraries aren't practical). Send any shot to Creator Studio."));
  const shots = gamesLibGetState().screenshots;
  const form = element("form", "gm-form-grid");
  const file = gmInput("Image", "", { type: "file" });
  file.input.accept = "image/*";
  file.input.multiple = true;
  const game = gmInput("Game", params.get("game") || "", { placeholder: "Game title" });
  const caption = gmInput("Caption", "");
  const where = gmInput("Location in game", "");
  const settings = gmInput("Graphics settings", "", { placeholder: "e.g. Ultra, RT on, photo mode" });
  const save = element("button", "gm-button is-primary", "Add");
  save.type = "submit";
  form.append(file, game, caption, where, settings, save);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const files = [...(file.input.files || [])].slice(0, 6);
    if (!files.length) return;
    for (const f of files) {
      const image = await gmDownscale(f, 960).catch(() => "");
      if (!image) continue;
      gamesLibPut("screenshots", { id: `s:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, game: game.input.value.slice(0, 100), caption: caption.input.value.slice(0, 200),
        location: where.input.value.slice(0, 100), settings: settings.input.value.slice(0, 100), captured: (f.lastModified ? new Date(f.lastModified) : new Date()).toISOString().slice(0, 10), image, favorite: false });
    }
    gmRefresh();
  });
  page.append(form);
  const filter = params.get("filter") || "";
  const games = [...new Set(shots.map((s) => s.game).filter(Boolean))].sort();
  page.append(gmChipRow([["", "All"], ["fav", "★ Favourites"], ...games.map((g) => [g, g])], filter, (v) => { params.set("filter", v); gmSetParams("#games/library/screenshots", params); }, "Filter"));
  const list = shots.filter((s) => !filter || (filter === "fav" ? s.favorite : s.game === filter)).reverse();
  if (!list.length) { page.append(gmEmpty("No screenshots yet.")); return page; }
  const grid = element("div", "gm-masonry");
  for (const s of list) {
    const fig = element("figure", "gm-shot");
    const img = document.createElement("img");
    img.src = s.image;
    img.alt = s.caption || `${s.game} screenshot`;
    img.addEventListener("click", () => img.requestFullscreen?.());
    const cap = element("figcaption");
    cap.append(element("strong", "", s.caption || s.game || "Screenshot"), element("small", "", [s.game, s.location, s.settings, gmDate(s.captured)].filter(Boolean).join(" · ")));
    const actions = element("div", "gm-shot-actions");
    actions.append(gmButton(s.favorite ? "★" : "☆", () => { gamesLibPut("screenshots", { ...s, favorite: !s.favorite }); gmRefresh(); }, "gm-step-btn"),
      gmButton("To Creator Studio", () => { if (typeof creatorStudioAddIdea === "function") creatorStudioAddIdea({ title: `${s.game || "Game"} — ${s.caption || "screenshot"}`, category: "Gaming", description: `Screenshot saved ${s.captured}${s.location ? ` at ${s.location}` : ""}.`, platform: "youtube" }); }, "gm-step-btn"),
      gmButton("✕", () => { if (confirm("Delete this screenshot?")) { gamesLibRemove("screenshots", s.id); gmRefresh(); } }, "gm-step-btn"));
    fig.append(img, cap, actions);
    grid.append(fig);
  }
  page.append(grid);
  return page;
}

// ---------- Steam, import, settings, classic ----------

function gmSteamView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Steam"), gmNote("Your Steam library, play time and achievements come from Steam's Web API during each site update (your key stays in GitHub secrets). Import games into your library and keep hours in sync."));
  if (typeof gamesSteamPanel === "function") page.append(gamesSteamPanel());
  else page.append(gmEmpty("The Steam panel isn't available."));
  page.append(gmNote("PlayStation, Xbox and Nintendo don't offer open account APIs, so those libraries are added by hand or from a CSV."));
  return page;
}

function gmImportView() {
  const page = element("div", "gm-import");
  page.append(element("h2", "gm-page-title", "Import & export"));
  const out = element("div");
  const card = gmCard("Import a CSV", { kicker: "Backloggd export, a spreadsheet, or ours" });
  const file = element("input");
  file.type = "file";
  file.accept = ".csv,text/csv";
  file.setAttribute("aria-label", "Library CSV file");
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    const rows = gdParseLibraryCsv(await f.text());
    if (!rows.length) return out.replaceChildren(gmEmpty("No games found. The file needs a title (or name) column; platform, status, hours, rating and completion date are optional."));
    out.replaceChildren(gmSkeleton(120));
    const index = await gdIndex().catch(() => null);
    const byName = new Map((index?.games || []).filter((g) => !g.type).map((g) => [g.key, g]));
    const plan = rows.map((r) => ({ r, match: (r.igdb && index?.byId.get(r.igdb)) || byName.get(gdFold(r.title)) || null, existing: gdEntries().find((e) => gdFold(e.title) === gdFold(r.title) || (r.igdb && e.game?.id === r.igdb)) || null }));
    const add = plan.filter((p) => !p.existing), same = plan.filter((p) => p.existing);
    const table = element("table", "gm-table");
    table.createTHead().insertRow().append(...["Title", "Matched in catalog", "Status", "Hours", "Rating"].map((h) => element("th", "", h)));
    const body = table.createTBody();
    for (const p of add.slice(0, 300)) { const tr = body.insertRow(); tr.append(element("td", "", p.r.title), element("td", "", p.match ? `${p.match.name} (${p.match.year || "?"})` : "No — added as text"), element("td", "", gdStatusLabels[p.r.status]), element("td", "", p.r.hours ?? ""), element("td", "", p.r.rating ?? "")); }
    const wrap = element("div", "gm-table-wrap");
    wrap.append(table);
    const go = gmButton(`Import ${add.length} new games`, async () => {
      for (const p of add) {
        let entry;
        if (p.match) { const d = await gdDetail(p.match.id).catch(() => null); entry = gdSetStatus(d || { id: p.match.id, name: p.match.name, cover: p.match.cover }, p.r.status); }
        else { entry = { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, created: new Date().toLocaleDateString(), channel: "games", title: p.r.title, note: "", status: gdEntryStatusFor(p.r.status), gameStatus: p.r.status, platform: "", hours: null, rating: null, started: "", finished: "", game: null }; entries = [entry, ...entries]; }
        Object.assign(entry, { platform: p.r.platform || entry.platform, hours: p.r.hours ?? entry.hours, rating: p.r.rating ?? entry.rating, finished: p.r.finished || entry.finished });
      }
      saveEntries();
      out.replaceChildren(gmEmpty(`Imported ${add.length} games${same.length ? `; ${same.length} were already in your library and left unchanged` : ""}.`, gmLink("#games/library", "Open the library", "gm-button")));
    }, "gm-button is-primary");
    out.replaceChildren(element("p", "", `${add.length} new · ${same.length} already in your library (left unchanged)`), wrap, go);
  });
  card.append(file, gmNote("Read in your browser; nothing is uploaded. Titles are matched to the catalog by exact name."));
  const exp = gmCard("Export", { kicker: "Your library" });
  exp.append(gmButton("JSON (everything)", () => gmDownload(`games-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ entries: gdEntries(), library: gamesLibGetState(), hardware: gearGetState() }, null, 2), "application/json")),
    gmButton("CSV", () => {
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lib = new Map(gamesLibGetState().library.map((r) => [r.id, r]));
      gmDownload("games.csv", [["title", "igdb_id", "status", "platform", "hours", "rating", "started", "finished", "format", "purchased", "price"].join(","),
        ...gdEntries().map((e) => { const l = lib.get(`g:${e.game?.id}`) || {}; return [e.title, e.game?.id || "", gdStatusOf(e), e.platform, e.hours, e.rating, e.started, e.finished, l.format, l.purchased, l.price].map(esc).join(","); })].join("\n"), "text/csv");
    }));
  page.append(card, out, exp);
  return page;
}

function gmSettingsView() {
  const page = element("div", "gm-settings");
  page.append(element("h2", "gm-page-title", "Spoilers & display"));
  const list = gamesLibGetState().spoilers;
  const global = list.find((s) => s.id === "global") || { id: "global", protect: true };
  const card = gmCard("Spoiler protection", { kicker: "Everywhere in the games hub" });
  for (const [key, label, hint, def] of [["protect", "Protect me from spoilers", "Story synopses, spoiler-tagged reviews and hidden achievements stay hidden until revealed", true],
    ["storyline", "Show story synopses", "Otherwise only after you complete a game", false], ["hiddenAchievements", "Show hidden achievement descriptions", "", false], ["blurShots", "Blur screenshots on game pages", "For games you haven't started", false]]) {
    const wrap = element("label", "gm-check");
    const box = element("input");
    box.type = "checkbox";
    box.checked = global[key] ?? def;
    box.addEventListener("change", () => gamesLibPut("spoilers", { ...global, [key]: box.checked }));
    const text = element("span");
    text.append(element("b", "", label), element("small", "", hint));
    wrap.append(box, text);
    card.append(wrap);
  }
  card.append(gmNote("Per-game choices: a game's Guides tab lets you set how far you've got (chapter), and completing a game unlocks its synopsis."));
  const display = gmCard("Display", { kicker: "This device" });
  display.append(gmChipRow([["false", "Full navigation"], ["true", "Compact navigation"]], String(Boolean(gmLocal().compactNav)), (v) => { gmSaveLocal({ compactNav: v === "true" }); gmRefresh(); }, "Navigation"));
  page.append(card, display);
  return page;
}

function gmClassicView(route, ctx) {
  const page = element("div", "gm-classic");
  page.append(element("h2", "gm-page-title", "Classic list"), gmNote("The original Video Games list: catalog lookup, play sessions, picker, price alerts and clip ideas. Same entries as the library."));
  if (ctx.classic) page.append(ctx.classic());
  if (ctx.resources) page.append(ctx.resources);
  return page;
}

// ---------- statistics & Wrapped ----------

gmViews.stats = function stats(route) {
  if (route.sub === "wrapped") return gmWrappedView(route);
  if (route.sub === "players") return gmPlayersView(route);
  if (route.sub === "top") return typeof gamesTopPage === "function" ? gamesTopPage() : gmEmpty("Top 10 isn't available.");
  const page = element("div", "gm-mystats");
  page.append(element("h2", "gm-page-title", "My statistics"), gmNote("Calculated only from what you've recorded: statuses, hours and sessions, ratings, purchases and achievements. Owning a game isn't counted as playing it."));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const list = gdEntries();
    const details = await gdDetails(list.map((e) => e.game?.id).filter(Boolean));
    const s = gdStats(entries, gamesLibGetState(), (e) => details.get(e.game?.id));
    if (!s.total) return gmEmpty("Add games to see your statistics.");
    const row = element("div", "gm-stat-row");
    row.append(gmStat(s.total, "games"), gmStat(s.owned, "marked owned"), gmStat(s.byStatus.completed + s.byStatus.hundred, "completed"), gmStat(s.byStatus.dropped, "dropped"),
      gmStat(`${s.recordedHours} h`, "recorded play"), gmStat(s.meanRating ? s.meanRating.toFixed(1) : "—", "average rating"), gmStat(s.completionRate !== null ? `${Math.round(s.completionRate * 100)}%` : "—", "completion rate"),
      gmStat(s.achievements, "achievements logged"), gmStat(s.spent ? gmMoney(s.spent) : "—", "spent (entered)"), gmStat(s.costPerHour ? gmMoney(s.costPerHour) : "—", "per recorded hour"));
    const grid = element("div", "gm-two-col is-even");
    const c = (title, node) => { const card = gmCard(title); card.append(node); grid.append(card); };
    const monthly = new Map(s.months);
    const months = [...monthly].slice(-18);
    c("Monthly play (recorded)", months.length > 1 ? gmLineChart([{ label: "Hours", points: months.map(([m, min]) => [new Date(`${m}-15`), min / 60]) }], { yFormat: (v) => `${Math.round(v)}h`, describe: "Recorded hours per month" }) : gmEmpty("Log sessions to see monthly play."));
    c("Ratings", gmBars(s.ratings.map((n, i) => [`${i + 1}`, n]).reverse(), { empty: "No ratings yet." }));
    c("Genres", gmBars(s.genres.slice(0, 10)));
    c("Developers", gmBars(s.developers.slice(0, 10)));
    c("Franchises", gmBars(s.franchises.slice(0, 10)));
    c("Platforms", gmBars(s.platforms.slice(0, 10), { empty: "Set a platform on your games." }));
    const heat = gmCard("Play heatmap", { kicker: "Sessions per day, last year" });
    heat.append(gmHeatmap(list.flatMap((e) => (e.sessions || []).map((x) => [x.date, x.minutes]))));
    const status = gmCard("By status");
    status.append(gmBars(gdStatuses.map(([k, l]) => [l, s.byStatus[k], `#games/library?status=${k}`])));
    // Backlog growth: entries by creation month vs completions by month (where dates exist).
    const added = new Map(), finished = new Map();
    for (const e of list) { const d = new Date(e.created); if (Number.isFinite(d.getTime())) { const k = d.toISOString().slice(0, 7); added.set(k, (added.get(k) || 0) + 1); } if (e.finished) finished.set(e.finished.slice(0, 7), (finished.get(e.finished.slice(0, 7)) || 0) + 1); }
    const keys = [...new Set([...added.keys(), ...finished.keys()])].sort().slice(-18);
    const growth = gmCard("Backlog growth", { kicker: "Added vs finished per month" });
    growth.append(keys.length > 1 ? gmLineChart([{ label: "Added", points: keys.map((k) => [new Date(`${k}-15`), added.get(k) || 0]) }, { label: "Finished", points: keys.map((k) => [new Date(`${k}-15`), finished.get(k) || 0]), dashed: true }], { describe: "Games added and finished per month" }) : gmEmpty("Not enough dated activity yet."));
    return [row, heat, status, growth, grid];
  }, { height: 480 });
  return page;
};

function gmHeatmap(pairs) {
  const byDay = new Map();
  for (const [d, m] of pairs) byDay.set(d, (byDay.get(d) || 0) + (m || 0));
  const grid = element("div", "gm-heatmap");
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today.getTime() - 364 * 86400000);
  start.setDate(start.getDate() - start.getDay());
  let active = 0;
  for (let t = start.getTime(); t <= today.getTime(); t += 86400000) {
    const d = new Date(t);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const m = byDay.get(key) || 0;
    if (m) active += 1;
    const cell = element("span", `gm-heat is-${m === 0 ? 0 : m < 30 ? 1 : m < 90 ? 2 : m < 180 ? 3 : 4}`);
    cell.title = `${gmDate(key)}: ${m} min`;
    grid.append(cell);
  }
  grid.setAttribute("role", "img");
  grid.setAttribute("aria-label", `Play sessions over the last year: ${active} days with play`);
  return grid;
}

function gmWrappedView(route) {
  const params = gmParams(route.raw);
  const now = new Date();
  const period = params.get("p") || String(now.getFullYear());
  const page = element("div", "gm-wrapped");
  page.append(element("h2", "gm-page-title", `Gaming Wrapped — ${/^\d{4}-\d{2}$/.test(period) ? gmDate(period) : period}`));
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return d.toISOString().slice(0, 7); });
  page.append(gmChipRow([[String(now.getFullYear()), String(now.getFullYear())], [String(now.getFullYear() - 1), String(now.getFullYear() - 1)], ...months.slice(0, 6).map((m) => [m, gmDate(m)])], period,
    (v) => gmSetParams("#games/stats/wrapped", new URLSearchParams({ p: v })), "Period"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const list = gdEntries();
    const details = await gdDetails(list.map((e) => e.game?.id).filter(Boolean));
    const w = gdWrapped(entries, gamesLibGetState(), period, (e) => details.get(e.game?.id));
    if (!w.minutes && !w.completed.length && !w.purchases) return gmEmpty("Nothing recorded for this period — Wrapped only uses sessions, completion dates, ratings and purchases you've logged.");
    const slides = element("div", "gm-wrapped-slides");
    const slide = (big, label) => { const el = element("div", "gm-wrapped-slide"); el.append(element("b", "", String(big)), element("span", "", label)); slides.append(el); };
    slide(gmHours(w.minutes / 60), "played (recorded)");
    if (w.mostPlayed[0]) slide(w.mostPlayed[0].e.title, `most played · ${gmHours(w.mostPlayed[0].minutes / 60)}`);
    slide(w.completed.length, "games completed");
    if (w.topRated[0]) slide(w.topRated[0].title, `highest rated · ${w.topRated[0].rating}/10`);
    if (w.genres[0]) slide(w.genres[0][0], "top genre by play time");
    if (w.bestMonth && period.length === 4) slide(gmDate(w.bestMonth[0]), `best month · ${gmHours(w.bestMonth[1] / 60)}`);
    if (w.achievements) slide(w.achievements, "achievements logged");
    if (w.purchases) slide(w.purchases, `purchases · ${gmMoney(w.spent)}`);
    const most = gmCard("Most played");
    most.append(gmBars(w.mostPlayed.map(({ e, minutes }) => [e.title, minutes / 60, e.game?.id ? `#games/game/${e.game.id}` : null]), { format: gmHours }));
    const text = `My gaming ${period}: ${gmHours(w.minutes / 60)} played, ${w.completed.length} completed${w.mostPlayed[0] ? `, most played ${w.mostPlayed[0].e.title}` : ""}.`;
    return [slides, most, gmButton("Copy summary", () => navigator.clipboard?.writeText(text), "gm-button")];
  }, { height: 300 });
  return page;
}
