// Anime hub: My Library. Dashboard, tracker (Watching, Completed, Plan to Watch, On Hold, Dropped, Rewatching), journal
// (episode diary and reviews), lists and tier lists, personal statistics, challenges, Wrapped, the physical collection,
// imports (AniList username, MyAnimeList XML) and exports, spoiler and display settings, and the classic list.
// Your anime stay channel entries; extras live in anime-state.js and sync with your account.

anViews.library = function library(route, ctx) {
  const views = { tracker: anTrackerView, journal: anJournalView, lists: anListsView, stats: anMyStatsView, challenges: anChallengesView, wrapped: anWrappedView,
    collection: anCollectionView, import: anImportView, settings: anSettingsView, classic: anClassicView };
  return (views[route.sub] || anDashboardView)(route, ctx);
};

function anLibraryIndex() {
  return anIndex().catch(() => ({ byId: new Map(), byMal: new Map(), anime: [], manga: [], media: [], studios: new Map() }));
}

/** A media row for an entry, even when the title isn't in the snapshot (falls back to the entry's saved AniList data). */
function anEntryMedia(entry, index) {
  return index.byId.get(Number(entry.meta?.id)) || { id: Number(entry.meta?.id) || 0, type: "ANIME", english: entry.meta?.title || entry.title, romaji: entry.meta?.altTitle || "",
    cover: entry.meta?.poster || "", episodes: entry.meta?.episodes || null, year: entry.meta?.year, format: entry.meta?.format, genres: entry.meta?.genres || [] };
}

// ---------- dashboard ----------

function anDashboardView(route, ctx) {
  const page = element("div", "an-bento is-library");
  anAsync(page, async () => {
    const index = await anLibraryIndex();
    const state = animeGetState();
    const stats = anStats(entries, state, index.byId);
    const nodes = [];
    const head = anCard("Your anime", { kicker: "Library", className: "is-wide" });
    const row = element("div", "an-stat-row");
    for (const [status, label] of anStatuses) {
      const stat = anLink(`#anime/library/tracker?status=${status}`, "", "an-stat is-link");
      stat.append(element("b", "", String(stats.byStatus[status])), element("span", "", label));
      row.append(stat);
    }
    head.append(row);
    nodes.push(head);
    const watching = anEntries().filter((e) => ["watching", "rewatching"].includes(anStatusOf(e)));
    const cont = anCard("Continue watching", { more: "#anime/library/tracker" });
    if (watching.length) {
      const list = element("div", "an-continue");
      for (const e of watching.slice(0, 6)) {
        const m = anEntryMedia(e, index);
        const linked = e.meta?.source === "anilist";
        const item = element("div", "an-continue-item");
        const link = anLink(linked ? anHref(m) : "#anime/library/classic", "", "an-continue-link");
        const p = anProgress(e, m);
        link.append(anCover(m, "an-cover is-small"), element("strong", "", anTitleOf(m)), element("small", "", `${p.watched}${p.total ? ` / ${p.total}` : ""} ep`));
        item.append(link, linked ? anTrackControls(m, { compact: true }) : element("small", "an-muted", "Not linked to AniList — edit it in the classic list"));
        list.append(item);
      }
      cont.append(list);
    } else cont.append(anEmpty("Nothing in progress."));
    nodes.push(cont);
    const reading = state.manga.filter((r) => r.status === "reading");
    const read = anCard("Continue reading", { more: "#anime/manga/reading" });
    read.append(reading.length ? anRow(reading.slice(0, 8).map((r) => index.byId.get(r.mid) || { id: r.mid, type: "MANGA", english: r.title }), { note: (m) => `ch ${anReading(m.id)?.chapter || 0}` }) : anEmpty("No manga in progress."));
    nodes.push(read);
    const diary = anCard("Recent episodes", { kicker: "Diary", more: "#anime/library/journal" });
    const logs = [...state.episodes].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8);
    if (logs.length) {
      const list = element("ul", "an-mini-list");
      for (const log of logs) {
        const m = index.byId.get(log.aid);
        const li = element("li");
        li.append(anLink(`#anime/title/${log.aid}/episodes`, m ? anTitleOf(m) : `AniList #${log.aid}`), element("small", "", `Episode ${log.ep} · ${anDate(log.at)}`));
        list.append(li);
      }
      diary.append(list);
    } else diary.append(anEmpty("Episodes you mark watched appear here."));
    nodes.push(diary);
    const favs = anCard("Favourites", { kicker: "Titles, people, characters, studios" });
    if (state.favorites.length) {
      const list = element("div", "an-link-list");
      for (const f of state.favorites.slice(-30).reverse()) list.append(f.href ? anLink(f.href, `${f.title}`, "an-link-pill") : element("span", "an-link-pill", f.title));
      favs.append(list);
    } else favs.append(anEmpty("Star anything to keep it here."));
    nodes.push(favs);
    const mini = anCard("This year", { more: "#anime/library/wrapped", moreText: "Wrapped" });
    const year = new Date().getFullYear();
    const yearStats = anStats(entries, state, index.byId, { year });
    const r2 = element("div", "an-stat-row");
    r2.append(anStat(yearStats.loggedEpisodes, "episodes logged"), anStat(state.tracker.filter((t) => String(t.completedAt || "").startsWith(String(year))).length, "completed"), anStat(yearStats.bestStreak, "best day streak"));
    mini.append(r2);
    nodes.push(mini);
    // Live Events: anime concerts, screenings and conventions through your Ticketmaster key.
    const events = anCard("Concerts, screenings & conventions", { kicker: "Live Events" });
    const form = element("form", "an-filters");
    const input = element("input", "an-input");
    input.value = "anime";
    input.setAttribute("aria-label", "Event search");
    const go = element("button", "an-button", "Search Ticketmaster");
    go.type = "submit";
    const out = element("div");
    form.append(input, go);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      out.replaceChildren(anSkeleton(80));
      if (typeof liveSearchEvents !== "function") return out.replaceChildren(anEmpty("Live Events isn't available."));
      try {
        const result = await liveSearchEvents({ keyword: input.value.trim() || "anime", size: 12 });
        const list = element("ul", "an-mini-list");
        for (const ev of result.events || result || []) {
          const li = element("li");
          li.append(anExternal(ev.url || "#", ev.name || ev.title || "Event"), element("small", "", [ev.date || ev.start || "", ev.venue || ev.city || ""].filter(Boolean).join(" · ")));
          list.append(li);
        }
        out.replaceChildren(list.children.length ? list : anEmpty("No events found."), anLink("#live", "Plan it in Live Events →", "an-mini-link"));
      } catch (error) {
        out.replaceChildren(anEmpty(/key/i.test(String(error?.message)) ? "Add your Ticketmaster key in Live Events to search." : "Event search isn't available right now."), anLink("#live", "Open Live Events", "an-mini-link"));
      }
    });
    events.append(form, out);
    nodes.push(events);
    const studio = anCard("Creator Studio queue", { kicker: "Video ideas" });
    const ideas = typeof creatorGetState === "function" ? (creatorGetState().ideas || []).filter((i) => i.category === "Anime").slice(-6) : [];
    studio.append(ideas.length ? (() => { const l = element("ul", "an-mini-list"); ideas.forEach((i) => l.append(element("li", "", i.title))); return l; })() : anEmpty("Add review ideas from any title page."), anLink("#creator", "Open Creator Studio →", "an-mini-link"));
    nodes.push(studio);
    return nodes;
  }, { height: 400 });
  return page;
}

// ---------- tracker ----------

function anTrackerView(route) {
  const params = anParams(route.raw);
  const status = params.get("status") || "watching";
  const sort = params.get("sort") || "updated";
  const page = element("div", "an-tracker");
  page.append(element("h2", "an-page-title", "Tracker"));
  const counts = Object.fromEntries(anStatuses.map(([s]) => [s, anEntries().filter((e) => anStatusOf(e) === s).length]));
  page.append(anChipRow(anStatuses.map(([s, l]) => [s, `${l} (${counts[s]})`]), status, (v) => { params.set("status", v); anSetParams("#anime/library/tracker", params); }, "Status"),
    anChipRow([["updated", "Recently updated"], ["title", "Title"], ["rating", "Your rating"], ["progress", "Progress"], ["priority", "Priority"]], sort, (v) => { params.set("sort", v); anSetParams("#anime/library/tracker", params); }, "Sort"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    let list = anEntries().filter((e) => anStatusOf(e) === status);
    const prio = { high: 0, medium: 1, low: 2 };
    list.sort({
      updated: (a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")), title: (a, b) => a.title.localeCompare(b.title),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0), progress: (a, b) => (anProgress(b, anEntryMedia(b, index)).percent || 0) - (anProgress(a, anEntryMedia(a, index)).percent || 0),
      priority: (a, b) => (prio[anExtra(a.meta?.id)?.priority] ?? 3) - (prio[anExtra(b.meta?.id)?.priority] ?? 3),
    }[sort] || (() => 0));
    if (!list.length) return anEmpty(`Nothing marked ${anStatusLabels[status].toLowerCase()}.`, anLink("#anime/database", "Find something", "an-button"));
    const rows = element("div", "an-media-list");
    for (const e of list) {
      const m = anEntryMedia(e, index);
      const extra = anExtra(m.id) || {};
      const row = element("div", "an-media-row is-tracker");
      const link = anLink(e.meta?.source === "anilist" ? anHref(m) : "#anime/library/classic", "", "an-media-row-link");
      const text = element("span");
      const p = anProgress(e, m);
      text.append(element("strong", "", anTitleOf(m) || e.title), element("small", "", [anFormat(m), p.total ? `${p.watched}/${p.total} ep` : `${p.watched} ep`, extra.startedAt ? `started ${anDate(extra.startedAt)}` : "",
        extra.completedAt ? `finished ${anDate(extra.completedAt)}` : "", extra.rewatch ? `rewatched ${extra.rewatch}×` : ""].filter(Boolean).join(" · ")));
      if (e.note) text.append(element("small", "an-muted", e.note));
      link.append(anCover(m, "an-cover is-small"), text);
      const tools = element("div", "an-tracker-tools");
      if (e.meta?.source === "anilist") tools.append(anTrackControls(m, { compact: true, onChange: anRefresh }));
      else tools.append(element("small", "an-muted", "Not linked to AniList — edit in the classic list"));
      const priority = element("select", "an-select");
      priority.setAttribute("aria-label", "Priority");
      for (const [v, t] of [["", "Priority"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]]) { const o = element("option", "", t); o.value = v; o.selected = (extra.priority || "") === v; priority.append(o); }
      priority.addEventListener("change", () => anPutExtra(m.id, { priority: priority.value }));
      const notes = anButton("Notes", () => {
        const text2 = prompt(`Notes for ${anTitleOf(m)}`, extra.notes || "");
        if (text2 !== null) anPutExtra(m.id, { notes: text2.slice(0, 2000) });
      }, "an-button is-quiet");
      tools.append(priority, notes);
      row.append(link, tools);
      rows.append(row);
    }
    return rows;
  }, { height: 300 });
  return page;
}

// ---------- journal ----------

function anJournalView() {
  const page = element("div", "an-journal");
  page.append(element("h2", "an-page-title", "Journal"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    const state = animeGetState();
    const items = [
      ...state.reviews.filter((r) => r.id.startsWith("r:")).map((r) => ({ at: r.updatedAt || r.at, kind: "review", r })),
      ...state.episodes.map((log) => ({ at: log.at, kind: "episode", log })),
      ...state.reviews.filter((r) => r.id.startsWith("ep:")).map((r) => ({ at: r.updatedAt, kind: "eprating", r })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (!items.length) return anEmpty("Mark episodes watched, rate them and write reviews from any title page.");
    const months = new Map();
    for (const item of items.slice(0, 400)) { const key = String(item.at).slice(0, 7); if (!months.has(key)) months.set(key, []); months.get(key).push(item); }
    const nodes = [];
    for (const [month, list] of months) {
      const card = anCard(anDate(month));
      const ul = element("ul", "an-journal-list");
      for (const item of list) {
        const li = element("li", `is-${item.kind}`);
        const mid = item.kind === "episode" ? item.log.aid : item.r.aid;
        const m = index.byId.get(mid);
        const title = m ? anTitleOf(m) : item.r?.title || `AniList #${mid}`;
        li.append(element("small", "", anDate(item.at, { month: "short", day: "numeric" })));
        if (item.kind === "episode") li.append(anLink(`#anime/title/${mid}/episodes`, `${title} — episode ${item.log.ep}`));
        if (item.kind === "eprating") li.append(anLink(`#anime/title/${mid}/episodes`, `${title} — episode ${item.r.ep} rated ${item.r.rating}/10`));
        if (item.kind === "review") {
          li.append(anLink(anHref({ id: mid }), `Review: ${title}`));
          const scores = Object.entries(item.r.scores || {}).map(([k, v]) => `${k} ${v}`).join(" · ");
          if (scores) li.append(element("small", "an-muted", scores));
          if (item.r.text) li.append(item.r.spoiler ? anButton("Review contains spoilers — show", (e) => e.currentTarget.replaceWith(element("p", "", item.r.text)), "an-spoiler is-block") : element("p", "", item.r.text));
        }
        ul.append(li);
      }
      card.append(ul);
      nodes.push(card);
    }
    return nodes;
  }, { height: 300 });
  return page;
}

// ---------- lists & tiers ----------

const anTiers = ["S", "A", "B", "C", "D"];

function anListsView(route) {
  const params = anParams(route.raw);
  const id = params.get("list") || "";
  const page = element("div", "an-lists");
  page.append(element("h2", "an-page-title", "Lists & tier lists"));
  const lists = animeGetState().lists;
  const create = element("form", "an-filters");
  const name = element("input", "an-input");
  name.placeholder = "New list name";
  name.setAttribute("aria-label", "New list name");
  const kind = element("select", "an-select");
  kind.setAttribute("aria-label", "List type");
  for (const [v, t] of [["list", "Ranked list"], ["tier", "Tier list"]]) { const o = element("option", "", t); o.value = v; kind.append(o); }
  const add = element("button", "an-button is-primary", "Create");
  add.type = "submit";
  create.append(name, kind, add);
  create.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!name.value.trim()) return;
    const record = animePut("lists", { id: `l:${Date.now().toString(36)}`, name: name.value.trim().slice(0, 80), kind: kind.value, items: [] });
    anSetParams("#anime/library/lists", new URLSearchParams({ list: record.id }));
  });
  page.append(create);
  const nav = element("div", "an-link-list");
  for (const l of lists) {
    const link = anLink(`#anime/library/lists?list=${l.id}`, `${l.name} (${l.items.length})`, "an-link-pill");
    if (l.id === id) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  page.append(lists.length ? nav : anEmpty("Make a ranked list or an S–D tier list."));
  const list = lists.find((l) => l.id === id);
  if (!list) return page;
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    const save = (items) => { animePut("lists", { ...list, items }); anRefresh(); };
    const picker = element("div", "an-filters");
    const input = element("input", "an-input");
    input.placeholder = "Add a title…";
    input.setAttribute("aria-label", "Add a title to the list");
    const suggest = element("div", "an-suggest");
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const hits = input.value.trim().length > 1 ? await anSearch(input.value, { types: ["anime", "manga"], limit: 6 }) : [];
        suggest.replaceChildren(...hits.map((h) => anButton(h.name, () => save([...list.items.filter((i) => i.id !== h.id), { id: h.id, tier: list.kind === "tier" ? "B" : "" }]), "an-chip")));
      }, 200);
    });
    picker.append(input, suggest, anButton("Delete list", () => { if (confirm(`Delete “${list.name}”?`)) { animeRemove("lists", list.id); anSetParams("#anime/library/lists", new URLSearchParams()); } }, "an-button is-quiet"),
      anButton("Copy as text", () => {
        const text = list.kind === "tier" ? anTiers.map((t) => `${t}: ${list.items.filter((i) => i.tier === t).map((i) => anTitleOf(index.byId.get(i.id) || { english: `#${i.id}` })).join(", ")}`).join("\n")
          : list.items.map((i, n) => `${n + 1}. ${anTitleOf(index.byId.get(i.id) || { english: `#${i.id}` })}`).join("\n");
        navigator.clipboard?.writeText(`${list.name}\n${text}`);
      }, "an-button is-quiet"));
    const item = (i, n) => {
      const m = index.byId.get(i.id) || { id: i.id, english: `AniList #${i.id}`, type: "ANIME" };
      const row = element("div", "an-list-item");
      row.append(element("span", "an-list-n", list.kind === "tier" ? "" : String(n + 1)), anCover(m, "an-cover is-tiny"), anLink(anHref(m), anTitleOf(m)));
      const tools = element("span", "an-list-tools");
      if (list.kind === "tier") {
        const tier = element("select", "an-select");
        tier.setAttribute("aria-label", `Tier for ${anTitleOf(m)}`);
        for (const t of anTiers) { const o = element("option", "", t); o.value = t; o.selected = i.tier === t; tier.append(o); }
        tier.addEventListener("change", () => save(list.items.map((x) => (x.id === i.id ? { ...x, tier: tier.value } : x))));
        tools.append(tier);
      } else {
        const up = anButton("↑", () => { const items = [...list.items]; [items[n - 1], items[n]] = [items[n], items[n - 1]]; save(items); }, "an-step-btn");
        up.disabled = n === 0;
        up.setAttribute("aria-label", `Move ${anTitleOf(m)} up`);
        const down = anButton("↓", () => { const items = [...list.items]; [items[n + 1], items[n]] = [items[n], items[n + 1]]; save(items); }, "an-step-btn");
        down.disabled = n === list.items.length - 1;
        down.setAttribute("aria-label", `Move ${anTitleOf(m)} down`);
        tools.append(up, down);
      }
      const remove = anButton("✕", () => save(list.items.filter((x) => x.id !== i.id)), "an-step-btn");
      remove.setAttribute("aria-label", `Remove ${anTitleOf(m)}`);
      tools.append(remove);
      row.append(tools);
      return row;
    };
    const body = element("div", list.kind === "tier" ? "an-tiers" : "an-ranked");
    if (list.kind === "tier") {
      for (const t of anTiers) {
        const tierRow = element("div", `an-tier is-${t.toLowerCase()}`);
        tierRow.append(element("b", "an-tier-label", t));
        const items = element("div", "an-tier-items");
        list.items.filter((i) => i.tier === t).forEach((i) => items.append(item(i, list.items.indexOf(i))));
        tierRow.append(items);
        body.append(tierRow);
      }
    } else list.items.forEach((i, n) => body.append(item(i, n)));
    return [element("h3", "an-card-title", list.name), picker, list.items.length ? body : anEmpty("Add titles with the search above.")];
  }, { height: 200 });
  return page;
}

// ---------- statistics ----------

function anHeatmap(days) {
  const set = new Map();
  for (const d of days) set.set(d, (set.get(d) || 0) + 1);
  const grid = element("div", "an-heatmap");
  grid.setAttribute("role", "img");
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today.getTime() - 364 * 86400000);
  start.setDate(start.getDate() - start.getDay());
  let active = 0;
  for (let t = start.getTime(); t <= today.getTime(); t += 86400000) {
    const key = anDayKey(t / 1000);
    const n = set.get(key) || 0;
    if (n) active += 1;
    const cell = element("span", `an-heat is-${Math.min(4, n)}`);
    cell.title = `${anDate(key)}: ${n} episode${n === 1 ? "" : "s"}`;
    grid.append(cell);
  }
  grid.setAttribute("aria-label", `Episodes logged per day over the last year: ${active} active days`);
  return grid;
}

function anMyStatsView() {
  const page = element("div", "an-mystats");
  page.append(element("h2", "an-page-title", "My statistics"), anNote("Estimated time multiplies episodes by AniList's episode length; logged episodes count only those you marked here."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    const state = animeGetState();
    const s = anStats(entries, state, index.byId);
    if (!s.total) return anEmpty("Add titles to see your statistics.");
    const row = element("div", "an-stat-row");
    row.append(anStat(s.total, "titles"), anStat(s.episodes.toLocaleString(), "episodes watched"), anStat(`${s.estimatedHours.toLocaleString()} h`, "estimated time", "episodes × length"),
      anStat(s.loggedEpisodes, "episodes logged", "in your diary"), anStat(s.meanRating ? s.meanRating.toFixed(1) : "—", "average rating"),
      anStat(s.completionRate !== null ? `${Math.round(s.completionRate * 100)}%` : "—", "completion rate", "completed ÷ (completed + dropped)"), anStat(s.bestStreak, "best day streak"));
    const studioNames = (id) => index.studios.get(id)?.name || id;
    const grid = element("div", "an-title-grid is-even");
    const c = (title, node) => { const card = anCard(title); card.append(node); grid.append(card); };
    c("Ratings", anBars(s.ratings.map((n, i) => [`${i + 1}`, n]).reverse(), { empty: "No ratings yet." }));
    c("Genres", anBars(s.genres.slice(0, 10)));
    c("Studios", anBars(s.studios.slice(0, 10).map(([id, n]) => [studioNames(id), n, `#anime/studio/${id}`])));
    c("Decades", anBars([...s.decades].sort((a, b) => a[0].localeCompare(b[0]))));
    c("Formats", anBars(s.formats.map(([f, n]) => [anFormatLabels[f] || f, n])));
    c("Completed by month", anBars(s.months.slice(-12).map(([m, n]) => [anDate(m), n]), { empty: "Completion dates start when you mark titles completed here." }));
    const heat = anCard("Viewing heatmap", { kicker: "Episodes logged per day" });
    heat.append(anHeatmap(state.episodes.map((l) => String(l.at).slice(0, 10))));
    const statuses = anCard("By status");
    statuses.append(anBars(anStatuses.map(([k, l]) => [l, s.byStatus[k], `#anime/library/tracker?status=${k}`])));
    return [row, heat, statuses, grid];
  }, { height: 400 });
  return page;
}

// ---------- challenges ----------

function anChallengesView() {
  const page = element("div", "an-challenges");
  page.append(element("h2", "an-page-title", "Challenges"), anNote("Goals checked against your own list and diary; nothing counts unless it's recorded."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    const state = animeGetState();
    const year = new Date().getFullYear();
    const goal = state.challenges.find((c) => c.id === `goal:${year}`);
    const completedThisYear = state.tracker.filter((t) => String(t.completedAt || "").startsWith(String(year)));
    const done = new Set(anEntries().filter((e) => anStatusOf(e) === "completed").map((e) => Number(e.meta?.id)));
    const completedMedia = [...done].map((id) => index.byId.get(id)).filter(Boolean);
    const nodes = [];
    const yearly = anCard(`${year} goal`);
    const input = element("input", "an-input");
    input.type = "number";
    input.min = "1";
    input.max = "1000";
    input.value = goal?.target || "";
    input.placeholder = "Titles to complete";
    input.setAttribute("aria-label", `Titles to complete in ${year}`);
    input.addEventListener("change", () => { animePut("challenges", { id: `goal:${year}`, target: Number(input.value) || 0 }); anRefresh(); });
    yearly.append(input);
    if (goal?.target) {
      const bar = element("span", "an-progress is-big");
      bar.style.setProperty("--p", String(Math.min(1, completedThisYear.length / goal.target)));
      yearly.append(bar, element("p", "", `${completedThisYear.length} of ${goal.target} completed this year`));
    }
    nodes.push(yearly);
    const badges = [
      ["Decade explorer", "Complete a title from every decade 1980s–2020s", () => { const ds = new Set(completedMedia.map((m) => Math.floor((m.year || 0) / 10) * 10)); return [[1980, 1990, 2000, 2010, 2020].filter((d) => ds.has(d)).length, 5]; }],
      ["Genre sampler", "Complete titles in 10 different genres", () => [new Set(completedMedia.flatMap((m) => m.genres || [])).size, 10]],
      ["Studio hopper", "Complete titles from 15 animation studios", () => [new Set(completedMedia.flatMap((m) => (m.studios || []).filter(([, a, main]) => a && main).map(([id]) => id))).size, 15]],
      ["Film festival", "Complete 10 anime films", () => [completedMedia.filter((m) => m.format === "MOVIE").length, 10]],
      ["Long haul", "Complete a series of 100+ episodes", () => [completedMedia.some((m) => m.episodes >= 100) ? 1 : 0, 1]],
      ["Classic", "Complete 5 titles from before 1995", () => [completedMedia.filter((m) => m.year && m.year < 1995).length, 5]],
      ["Weekly viewer", "Log episodes on 7 days in a row", () => [Math.min(7, anStats(entries, state, index.byId).bestStreak), 7]],
      ["Reader", "Finish 5 manga or novels", () => [state.manga.filter((r) => r.status === "completed").length, 5]],
    ];
    const grid = element("div", "an-badges");
    for (const [title, rule, fn] of badges) {
      const [have, need] = fn();
      const badge = element("div", `an-badge${have >= need ? " is-earned" : ""}`);
      const bar = element("span", "an-progress");
      bar.style.setProperty("--p", String(Math.min(1, have / need)));
      badge.append(element("strong", "", `${have >= need ? "🏅 " : ""}${title}`), element("small", "", rule), bar, element("small", "an-muted", `${Math.min(have, need)} / ${need}`));
      grid.append(badge);
    }
    nodes.push(grid);
    // Trivia from the snapshot: which studio animated a title you completed?
    const trivia = anCard("Quick trivia", { kicker: "From your completed titles" });
    const pool = completedMedia.filter((m) => (m.studios || []).some(([, a, main]) => a && main));
    if (pool.length >= 1 && index.studios.size > 4) {
      const m = pool[Math.floor(Math.random() * pool.length)];
      const answer = (m.studios.find(([, a, main]) => a && main) || [])[0];
      const others = [...index.studios.values()].filter((s) => s.anim && s.id !== answer).sort(() => Math.random() - 0.5).slice(0, 3).map((s) => s.id);
      const options = [answer, ...others].sort(() => Math.random() - 0.5);
      trivia.append(element("p", "", `Which studio animated ${anTitleOf(m)}?`));
      const row = element("div", "an-chip-row");
      const result = element("p", "an-muted");
      for (const sid of options) row.append(anButton(index.studios.get(sid)?.name || sid, () => { result.textContent = sid === answer ? "Correct!" : `It was ${index.studios.get(answer)?.name}.`; }, "an-chip"));
      trivia.append(row, result, anButton("Another", anRefresh, "an-button is-quiet"));
    } else trivia.append(anEmpty("Complete a few titles to unlock trivia."));
    nodes.push(trivia);
    return nodes;
  }, { height: 300 });
  return page;
}

// ---------- wrapped ----------

function anWrappedView(route) {
  const params = anParams(route.raw);
  const year = Number(params.get("year")) || new Date().getFullYear();
  const page = element("div", "an-wrapped");
  page.append(element("h2", "an-page-title", `Anime Wrapped ${year}`));
  page.append(anChipRow([year - 1, year, ...(year < new Date().getFullYear() ? [year + 1] : [])].map((y) => [String(y), String(y)]), String(year), (v) => anSetParams("#anime/library/wrapped", new URLSearchParams({ year: v })), "Year"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anLibraryIndex();
    const state = animeGetState();
    const s = anStats(entries, state, index.byId, { year });
    const completed = state.tracker.filter((t) => String(t.completedAt || "").startsWith(String(year))).map((t) => index.byId.get(Number(t.id.slice(2)))).filter(Boolean);
    if (!s.loggedEpisodes && !completed.length) return anEmpty(`Nothing recorded for ${year} yet — Wrapped uses completion dates and episodes logged here.`);
    const slides = element("div", "an-wrapped-slides");
    const slide = (big, label, extra = null) => { const el = element("div", "an-wrapped-slide"); el.append(element("b", "", String(big)), element("span", "", label)); if (extra) el.append(extra); slides.append(el); };
    slide(completed.length, "titles completed");
    slide(s.loggedEpisodes, "episodes logged");
    slide(s.activeDays.length, "days with anime");
    if (s.genres[0]) slide(s.genres[0][0], "your top genre");
    if (s.studios[0]) slide(index.studios.get(s.studios[0][0])?.name || "", "your top studio");
    slide(s.bestStreak, "day best streak");
    const months = new Map();
    for (const log of state.episodes.filter((l) => String(l.at).startsWith(String(year)))) months.set(String(log.at).slice(5, 7), (months.get(String(log.at).slice(5, 7)) || 0) + 1);
    const top = [...months].sort((a, b) => b[1] - a[1])[0];
    if (top) slide(new Date(year, Number(top[0]) - 1, 1).toLocaleDateString(undefined, { month: "long" }), `your biggest month (${top[1]} episodes)`);
    const best = [...completed].map((m) => [m, anEntry(m.id)?.rating || 0]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const card = anCard("Completed this year");
    card.append(anRow(completed));
    const shareText = `My anime ${year}: ${completed.length} completed, ${s.loggedEpisodes} episodes logged${s.genres[0] ? `, top genre ${s.genres[0][0]}` : ""}${best[0]?.[1] ? `, favourite ${anTitleOf(best[0][0])}` : ""}.`;
    return [slides, card, anButton("Copy summary", () => navigator.clipboard?.writeText(shareText), "an-button")];
  }, { height: 300 });
  return page;
}

// ---------- collection ----------

function anCollectionView() {
  const page = element("div", "an-collection");
  page.append(element("h2", "an-page-title", "Collection"), anNote("Blu-rays, manga volumes, art books, figures and merch you own. Photos are downscaled and kept with your library."));
  const items = animeGetState().collection;
  const form = element("form", "an-collection-form");
  const fields = {};
  for (const [key, label, type] of [["title", "Item", "text"], ["kind", "Type", "select"], ["related", "Series (optional)", "text"], ["price", "Price paid (optional)", "text"], ["photo", "Photo (optional)", "file"]]) {
    const wrap = element("label", "an-filter");
    wrap.append(element("span", "", label));
    let input;
    if (type === "select") {
      input = element("select", "an-select");
      for (const k of ["Blu-ray / DVD", "Manga volume", "Light novel", "Art book", "Figure", "Soundtrack", "Poster", "Other"]) { const o = element("option", "", k); o.value = k; input.append(o); }
    } else {
      input = element("input", "an-input");
      input.type = type;
      if (type === "file") input.accept = "image/*";
    }
    fields[key] = input;
    wrap.append(input);
    form.append(wrap);
  }
  const add = element("button", "an-button is-primary", "Add to collection");
  add.type = "submit";
  form.append(add);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!fields.title.value.trim()) return fields.title.focus();
    let image = "";
    const file = fields.photo.files?.[0];
    if (file) image = await anDownscale(file).catch(() => "");
    animePut("collection", { id: `c:${Date.now().toString(36)}`, title: fields.title.value.trim().slice(0, 120), kind: fields.kind.value, related: fields.related.value.trim().slice(0, 120),
      price: fields.price.value.trim().slice(0, 20), image, at: new Date().toISOString() });
    anRefresh();
  });
  page.append(form);
  if (!items.length) { page.append(anEmpty("Nothing in your collection yet.")); return page; }
  const kinds = new Map();
  for (const i of items) kinds.set(i.kind, (kinds.get(i.kind) || 0) + 1);
  page.append(element("p", "an-muted", [...kinds].map(([k, n]) => `${n} ${k}`).join(" · ")));
  const shelf = element("div", "an-shelf");
  for (const i of [...items].reverse()) {
    const card = element("div", "an-shelf-item");
    const pic = element("span", "an-shelf-pic");
    if (i.image) { const img = document.createElement("img"); img.src = i.image; img.alt = ""; pic.append(img); } else pic.textContent = i.kind?.[0] || "?";
    card.append(pic, element("strong", "", i.title), element("small", "", [i.kind, i.related, i.price].filter(Boolean).join(" · ")),
      anButton("Remove", () => { if (confirm(`Remove “${i.title}”?`)) { animeRemove("collection", i.id); anRefresh(); } }, "an-button is-quiet"));
    shelf.append(card);
  }
  page.append(shelf);
  return page;
}

function anDownscale(file, max = 480) {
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

// ---------- import & export ----------

const anListQuery = `query ($name: String) { MediaListCollection(userName: $name, type: ANIME) { lists { entries {
  status progress score(format: POINT_10_DECIMAL) repeat notes startedAt { year month day } completedAt { year month day }
  media { id idMal episodes format seasonYear genres title { romaji english } coverImage { large } } } } } }`;

function anImportView() {
  const page = element("div", "an-import");
  page.append(element("h2", "an-page-title", "Import & export"));
  const out = element("div", "an-import-plan");
  // AniList by username (public lists only; no login).
  const anilist = anCard("From AniList", { kicker: "Public list by username" });
  const form = element("form", "an-filters");
  const user = element("input", "an-input");
  user.placeholder = "AniList username";
  user.setAttribute("aria-label", "AniList username");
  const go = element("button", "an-button is-primary", "Load list");
  go.type = "submit";
  form.append(user, go);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!user.value.trim()) return;
    out.replaceChildren(anSkeleton(120));
    try {
      const data = await anAniList(anListQuery, { name: user.value.trim() });
      const rows = anParseAniList(data);
      const media = new Map();
      for (const list of data?.MediaListCollection?.lists || []) for (const e of list.entries || []) if (e.media) media.set(e.media.id, e.media);
      anShowPlan(out, rows, media, "AniList");
    } catch (error) {
      out.replaceChildren(anEmpty(/private|not found/i.test(String(error?.message)) ? "That list is private or the user doesn't exist." : "Couldn't load the list from AniList."));
    }
  });
  anilist.append(form, anNote("Reads the public list through AniList's API. Nothing is sent anywhere else."));
  // MyAnimeList XML export file.
  const mal = anCard("From MyAnimeList", { kicker: "Export file (.xml or .xml.gz unzipped)" });
  const file = element("input");
  file.type = "file";
  file.accept = ".xml,text/xml";
  file.setAttribute("aria-label", "MyAnimeList export file");
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    out.replaceChildren(anSkeleton(120));
    const rows = anParseMalXml(await f.text());
    if (!rows.length) return out.replaceChildren(anEmpty("No anime found in that file. Export your anime list from MyAnimeList (Profile → Export) and unzip it first."));
    const index = await anLibraryIndex();
    const map = new Map([...index.byMal].map(([mal, m]) => [mal, m.id]));
    // MAL ids not in the snapshot: ask AniList for them in batches of 50.
    const missing = rows.map((r) => r.malId).filter((id) => !map.has(id));
    const media = new Map();
    for (let i = 0; i < missing.length && i < 1000; i += 50) {
      const data = await anAniList(`query ($ids: [Int]) { Page(perPage: 50) { media(idMal_in: $ids, type: ANIME) { id idMal episodes format seasonYear genres title { romaji english } coverImage { large } } } }`, { ids: missing.slice(i, i + 50) }).catch(() => null);
      for (const m of data?.Page?.media || []) { map.set(m.idMal, m.id); media.set(m.id, m); }
    }
    anShowPlan(out, rows, media, "MyAnimeList", map);
  });
  mal.append(file, anNote("Read in your browser; the file isn't uploaded. Titles are matched by MyAnimeList id through AniList."));
  // Exports.
  const exp = anCard("Export", { kicker: "Your anime list" });
  const index = anLibraryIndex();
  exp.append(anButton("JSON (everything)", () => anDownload(`anime-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ entries: anEntries(), library: animeGetState() }, null, 2), "application/json")),
    anButton("CSV", () => {
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = [["title", "anilist_id", "status", "progress", "rating", "started", "completed", "notes"].join(",")];
      for (const e of anEntries()) { const x = anExtra(e.meta?.id) || {}; rows.push([e.title, e.meta?.id || "", anStatusOf(e), e.progress || 0, e.rating || "", x.startedAt || "", x.completedAt || "", e.note || ""].map(esc).join(",")); }
      anDownload("anime.csv", rows.join("\n"), "text/csv");
    }),
    anButton("MyAnimeList XML", async () => anDownload("anime-mal.xml", anMalXml(anEntries(), (await index).byId), "text/xml")));
  exp.append(anNote("The XML imports into MyAnimeList (titles need a MAL id in the snapshot)."));
  const sources = element("div", "an-title-grid is-even");
  sources.append(anilist, mal);
  page.append(sources);
  page.append(out, exp);
  return page;
}

/** Show an import plan: new titles, unchanged, conflicts with a per-field choice, unmatched; then apply. */
function anShowPlan(out, rows, liveMedia, source, malMap = new Map()) {
  anLibraryIndex().then((index) => {
    const plan = anPlanImport(anEntries(), rows, malMap);
    const mediaFor = (id) => index.byId.get(Number(id)) || (liveMedia.get(Number(id)) ? (() => {
      const m = liveMedia.get(Number(id));
      return { id: m.id, mal: m.idMal, type: "ANIME", english: m.title?.english || "", romaji: m.title?.romaji || "", cover: m.coverImage?.large || "", episodes: m.episodes, format: m.format, year: m.seasonYear, genres: m.genres || [] };
    })() : null);
    const card = anCard(`Import from ${source}`, { kicker: `${rows.length} titles read` });
    const summary = element("div", "an-stat-row");
    summary.append(anStat(plan.add.length, "new"), anStat(plan.conflicts.length, "differ"), anStat(plan.same.length, "already match"), anStat(plan.unmatched.length, "couldn't match"));
    card.append(summary);
    const choices = new Map();
    if (plan.conflicts.length) {
      card.append(element("h4", "an-subhead", "Choose what to keep"));
      const table = element("table", "an-table");
      table.append(element("tbody"));
      for (const c of plan.conflicts) {
        for (const d of c.diffs) {
          const tr = element("tr");
          const pick = element("select", "an-select");
          pick.setAttribute("aria-label", `${d.field} for ${c.entry.title}`);
          for (const [v, t] of [["mine", `Keep mine (${d.mine ?? "—"})`], ["theirs", `Use ${source} (${d.theirs ?? "—"})`]]) { const o = element("option", "", t); o.value = v; pick.append(o); }
          choices.set(`${c.row.anilistId}:${d.field}`, pick);
          tr.append(element("td", "", c.entry.title), element("td", "", d.field), element("td"));
          tr.lastChild.append(pick);
          table.tBodies[0].append(tr);
        }
      }
      const wrap = element("div", "an-table-wrap");
      wrap.append(table);
      card.append(wrap, anButton(`Use ${source} for all`, () => choices.forEach((s) => { s.value = "theirs"; }), "an-button is-quiet"));
    }
    if (plan.unmatched.length) card.append(anNote(`Not matched: ${plan.unmatched.slice(0, 20).map((r) => r.title).join(", ")}${plan.unmatched.length > 20 ? "…" : ""}`));
    const apply = anButton(`Import ${plan.add.length} new${plan.conflicts.length ? " and apply choices" : ""}`, () => {
      let added = 0;
      for (const row of plan.add) {
        const m = mediaFor(row.anilistId);
        if (!m) continue;
        const entry = anSetStatus(m, row.status);
        entry.progress = row.watched || (row.status === "completed" ? m.episodes || 0 : 0);
        if (row.score) entry.rating = Math.max(1, Math.min(10, Math.round(row.score)));
        if (row.notes) entry.note = row.notes.slice(0, 280);
        const extra = { ...(anExtra(m.id) || { id: `a:${m.id}` }) };
        if (row.start) extra.startedAt = row.start;
        if (row.finish) extra.completedAt = row.finish;
        if (row.rewatch) extra.rewatch = row.rewatch;
        if (row.tags?.length) extra.tags = row.tags;
        animePut("tracker", extra);
        added += 1;
      }
      for (const c of plan.conflicts) {
        for (const d of c.diffs) {
          if (choices.get(`${c.row.anilistId}:${d.field}`)?.value !== "theirs") continue;
          if (d.field === "status") { c.entry.animeStatus = d.theirs; c.entry.status = anEntryStatusFor(d.theirs); }
          if (d.field === "progress") c.entry.progress = d.theirs;
          if (d.field === "rating") c.entry.rating = Math.max(1, Math.min(10, Math.round(d.theirs)));
        }
      }
      saveEntries();
      out.replaceChildren(anEmpty(`Imported ${added} titles${plan.conflicts.length ? " and applied your choices" : ""}.`, anLink("#anime/library/tracker", "Open the tracker", "an-button")));
    }, "an-button is-primary");
    card.append(apply);
    out.replaceChildren(card);
  });
}

// ---------- settings ----------

function anSettingsView() {
  const page = element("div", "an-settings");
  page.append(element("h2", "an-page-title", "Spoilers & display"));
  const state = animeGetState();
  const global = state.spoilers.find((s) => s.id === "global") || { id: "global", protect: true, blur: true, hideTags: true };
  const card = anCard("Spoiler protection", { kicker: "Everywhere in the anime hub" });
  for (const [key, label, hint] of [["protect", "Protect me from spoilers", "Hide spoiler-marked text, future episode details and spoiler songs"], ["blur", "Blur hidden text instead of replacing it", "You can still click to reveal"], ["hideTags", "Hide spoiler tags", "AniList marks some tags as spoilers"]]) {
    const wrap = element("label", "an-check");
    const box = element("input");
    box.type = "checkbox";
    box.checked = global[key] !== false;
    box.addEventListener("change", () => animePut("spoilers", { ...global, [key]: box.checked }));
    const text = element("span");
    text.append(element("b", "", label), element("small", "", hint));
    wrap.append(box, text);
    card.append(wrap);
  }
  const overrides = state.spoilers.filter((s) => s.id.startsWith("m:"));
  if (overrides.length) card.append(anNote(`${overrides.length} title${overrides.length === 1 ? " allows" : "s allow"} all episode details.`), anButton("Reset per-title choices", () => { overrides.forEach((o) => animeRemove("spoilers", o.id)); anRefresh(); }, "an-button is-quiet"));
  const display = anCard("Titles", { kicker: "This device" });
  display.append(anChipRow([["english", "English"], ["romaji", "Romaji"], ["native", "Native (日本語)"]], anLocal().titleLanguage || "english", (v) => { anSaveLocal({ titleLanguage: v }); anRefresh(); }, "Title language"),
    anNote("When a title has no English name, the romaji name is used."));
  page.append(card, display);
  return page;
}

// ---------- classic list ----------

function anClassicView(route, ctx) {
  const page = element("div", "an-classic");
  page.append(element("h2", "an-page-title", "Classic list"), anNote("The original Anime planner: add titles by hand (with AniList lookup), notes and +1 episode buttons. Same entries as the tracker."));
  if (ctx.planner) page.append(ctx.planner);
  if (ctx.mediaHub) page.append(ctx.mediaHub());
  if (ctx.resources) page.append(ctx.resources);
  if (ctx.reddit) page.append(ctx.reddit());
  return page;
}
