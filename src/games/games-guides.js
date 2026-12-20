// Video Games hub: guides and progress research. Your own guides (checklists, strategies, notes and discoveries per
// game, chapter and playthrough — no copyrighted walkthroughs are reproduced; official and community wikis are
// linked), maps and collectibles as your own markers on your own image or a blank grid (no proprietary map assets),
// mod lists linking to official hosts, Speedrun.com leaderboards (live) with personal bests kept apart, and the
// achievement center (Steam's data for your account plus manual tracking, hidden achievements behind spoilers).

gmViews.guides = function guides(route) {
  if (route.sub === "maps") return gmMapsView(route);
  if (route.sub === "mods") return gmModsView(route);
  if (route.sub === "speedruns") return gmSpeedrunsView(route);
  if (route.sub === "modules") return gmViews.modules(route);
  return gmGuidesView(route);
};

function gmGamePicker(base, params, label = "Choose a game") {
  const box = element("div", "gm-filters");
  const input = element("input", "gm-input");
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  const suggest = element("div", "gm-suggest");
  const mine = gdEntries().filter((e) => e.game?.id && gdUnfinished.has(gdStatusOf(e))).slice(0, 8);
  suggest.append(...mine.map((e) => gmButton(e.title, () => { params.set("game", e.game.id); gmSetParams(base, params); }, "gm-chip")));
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await gmSearch(input.value, { types: ["game"], limit: 6 }).catch(() => []) : [];
      suggest.replaceChildren(...hits.map((h) => gmButton(h.name, () => { params.set("game", h.id); gmSetParams(base, params); }, "gm-chip")));
    }, 200);
  });
  box.append(input, suggest);
  return box;
}

// ---------- checklists & guides ----------

const gmChecklistKinds = [["objective", "Objectives & quests"], ["collectible", "Collectibles"], ["boss", "Bosses"], ["missable", "Missables"], ["achievement", "Achievement goals"], ["strategy", "Strategies & builds"], ["note", "Discoveries & notes"]];

/** Checklist items for a game (optionally one playthrough): add, tick, filter by chapter, and spoiler-gate items marked as such. */
function gmChecklistPanel(gameId, playthroughId = "") {
  const box = element("div", "gm-checklists");
  const state = gamesLibGetState();
  const items = state.checklists.filter((c) => c.game === gameId);
  const done = (c) => (playthroughId ? (c.doneIn || []).includes(playthroughId) : Boolean(c.done));
  const chapterSetting = state.spoilers.find((s) => s.id === `g:${gameId}`)?.chapter ?? null;
  const chapters = [...new Set(items.map((c) => c.chapter).filter((x) => x !== "" && x !== null && x !== undefined))].sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)));
  const head = element("div", "gm-filters");
  const total = items.filter((c) => c.kind !== "note" && c.kind !== "strategy");
  head.append(gmRing(total.length ? total.filter(done).length / total.length : 0, "checked off"),
    gmSelect("I'm up to chapter", chapters.map((c) => [c, String(c)]), chapterSetting ?? "", (v) => { gamesLibPut("spoilers", { ...(state.spoilers.find((s) => s.id === `g:${gameId}`) || { id: `g:${gameId}` }), chapter: v === "" ? null : v }); gmRefresh(); }, { any: "Not set (hide spoilers)" }));
  box.append(head);
  for (const [kind, label] of gmChecklistKinds) {
    const list = items.filter((c) => c.kind === kind);
    if (!list.length) continue;
    const group = element("div", "gm-check-group");
    group.append(element("h4", "gm-subhead", `${label} (${list.filter(done).length}/${list.length})`));
    const ul = element("ul", "gm-check-list");
    for (const c of list.sort((a, b) => String(a.chapter ?? "").localeCompare(String(b.chapter ?? ""), undefined, { numeric: true }))) {
      const li = element("li", done(c) ? "is-done" : "");
      const ahead = c.spoiler && (chapterSetting === null || (c.chapter !== "" && c.chapter !== undefined && Number(c.chapter) > Number(chapterSetting)));
      const box2 = element("input");
      box2.type = "checkbox";
      box2.checked = done(c);
      box2.setAttribute("aria-label", `Mark ${ahead ? "hidden item" : c.text} done`);
      box2.addEventListener("change", () => {
        if (playthroughId) gamesLibPut("checklists", { ...c, doneIn: box2.checked ? [...new Set([...(c.doneIn || []), playthroughId])] : (c.doneIn || []).filter((x) => x !== playthroughId) });
        else gamesLibPut("checklists", { ...c, done: box2.checked, doneAt: box2.checked ? new Date().toISOString().slice(0, 10) : "" });
        li.classList.toggle("is-done", box2.checked);
      });
      const text = ahead ? gmButton("Spoiler (later chapter) — show", (ev) => ev.currentTarget.replaceWith(element("span", "", c.text)), "gm-spoiler") : element("span", "", c.text);
      li.append(box2, text);
      if (c.chapter !== undefined && c.chapter !== "") li.append(element("small", "gm-muted", `ch. ${c.chapter}`));
      if (c.where) li.append(element("small", "gm-muted", c.where));
      if (c.link) li.append(gmExternal(c.link, "source", "gm-mini-link"));
      li.append(gmButton("✕", () => { gamesLibRemove("checklists", c.id); li.remove(); }, "gm-step-btn"));
      ul.append(li);
    }
    group.append(ul);
    box.append(group);
  }
  const form = element("form", "gm-form-grid");
  const kind = gmSelect("Type", gmChecklistKinds, "objective", () => {}, { any: null });
  const text = gmInput("Item", "", { placeholder: "e.g. Defeat the secret boss, 12/20 treasures in Chapter 3" });
  const chapter = gmInput("Chapter", "", { placeholder: "number or name" });
  const where = gmInput("Where / how", "");
  const link = gmInput("Source link (optional)", "", { type: "url", placeholder: "https://…" });
  const spoiler = element("label", "gm-check");
  const sp = element("input");
  sp.type = "checkbox";
  spoiler.append(sp, " Spoiler");
  const add = element("button", "gm-button", "Add item");
  add.type = "submit";
  form.append(kind, text, chapter, where, link, spoiler, add);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!text.input.value.trim()) return text.input.focus();
    const url = link.input.value.trim();
    gamesLibPut("checklists", { id: `ck:${gameId}:${Date.now().toString(36)}`, game: gameId, kind: form.querySelector("select").value, text: text.input.value.trim().slice(0, 300), chapter: chapter.input.value.trim().slice(0, 30),
      where: where.input.value.trim().slice(0, 200), link: /^https:\/\//.test(url) ? url : "", spoiler: sp.checked, done: false });
    gmRefresh();
  });
  box.append(form);
  return box;
}

function gmGuidesView(route) {
  const params = gmParams(route.raw);
  const gameId = Number(params.get("game")) || 0;
  const page = element("div", "gm-guides");
  page.append(element("h2", "gm-page-title", "My guides"), gmNote("Your own checklists, strategies, build notes and discoveries — filtered by how far you've got, so later-chapter spoilers stay hidden. Full walkthroughs aren't reproduced; link the sources you use."));
  page.append(gmGamePicker("#games/guides", params));
  if (!gameId) {
    const counts = new Map();
    for (const c of gamesLibGetState().checklists) counts.set(c.game, (counts.get(c.game) || 0) + 1);
    if (!counts.size) page.append(gmEmpty("Pick a game to start a guide."));
    else {
      const card = gmCard("Your guides");
      const box = element("div");
      gmAsync(box, async () => { const index = await gdIndex(); return gmBars([...counts].map(([id, n]) => [index.byId.get(id)?.name || `IGDB #${id}`, n, `#games/guides?game=${id}`]), { format: (v) => `${v} items` }); });
      card.append(box);
      page.append(card);
    }
    return page;
  }
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const detail = await gdDetail(gameId);
    if (!detail) return gmEmpty("Game not found.");
    const nodes = [element("h3", "gm-card-title", detail.name)];
    const runs = gamesLibGetState().playthroughs.filter((p) => p.game === gameId);
    const run = params.get("run") || "";
    if (runs.length) nodes.push(gmChipRow([["", "Overall"], ...runs.map((p) => [p.id, p.label])], run, (v) => { params.set("run", v); gmSetParams("#games/guides", params); }, "Playthrough"));
    nodes.push(gmChecklistPanel(gameId, run), gmGuideLinks(detail));
    return nodes;
  }, { height: 200 });
  return page;
}

function gmGuideLinks(game) {
  const card = gmCard("Sources", { kicker: "Official sites and community wikis" });
  const list = element("div", "gm-link-list");
  for (const [name, url] of Object.entries(game.stores || {})) list.append(gmExternal(url, name, "gm-link-pill"));
  list.append(gmExternal(`https://www.google.com/search?q=${encodeURIComponent(`${game.name} wiki`)}`, "Find the wiki", "gm-link-pill"),
    gmExternal(`https://gamefaqs.gamespot.com/search?game=${encodeURIComponent(game.name)}`, "GameFAQs", "gm-link-pill"));
  if (game.steam) list.append(gmExternal(`https://steamcommunity.com/app/${game.steam}/guides/`, "Steam guides", "gm-link-pill"));
  card.append(list);
  return card;
}

/** Game page: Guides. */
function gmGameGuides(game) {
  const box = element("div");
  box.append(gmChecklistPanel(game.id), gmGuideLinks(game), gmLink(`#games/guides?game=${game.id}`, "Open in My guides →", "gm-mini-link"));
  return box;
}

// ---------- maps & collectibles ----------

function gmMapsView(route) {
  const params = gmParams(route.raw);
  const gameId = Number(params.get("game")) || 0;
  const page = element("div", "gm-maps");
  page.append(element("h2", "gm-page-title", "Maps & collectibles"), gmNote("Place your own markers on a map image you upload (e.g. your own screenshot of the in-game map) or on a blank grid. No proprietary map assets are copied; markers sync with your account."));
  page.append(gmGamePicker("#games/guides/maps", params));
  if (!gameId) return page;
  const state = gamesLibGetState();
  const mapId = `map:${gameId}`;
  const map = state.saved.find((s) => s.id === mapId) || { id: mapId, kind: "map", game: gameId, image: "", markers: [] };
  const categories = [["collectible", "Collectible", "#e8b23a"], ["quest", "Quest", "#4fa3ff"], ["side", "Side quest", "#8b6cff"], ["boss", "Boss", "#ff5a5a"], ["travel", "Fast travel", "#2fb6a3"], ["resource", "Resource", "#7bc96f"], ["poi", "Point of interest", "#ffffff"]];
  const filter = new Set((params.get("show") || categories.map((c) => c[0]).join(",")).split(","));
  const save = (patch) => { gamesLibPut("saved", { ...map, ...patch }); gmRefresh(); };
  const upload = gmInput("Map image", "", { type: "file" });
  upload.input.accept = "image/*";
  upload.input.addEventListener("change", async () => { const f = upload.input.files?.[0]; if (f) save({ image: await gmDownscale(f, 1400).catch(() => "") }); });
  const legend = element("div", "gm-chip-row");
  for (const [k, l, color] of categories) {
    const chip = gmButton(l, () => { filter.has(k) ? filter.delete(k) : filter.add(k); params.set("show", [...filter].join(",")); gmSetParams("#games/guides/maps", params); }, "gm-chip");
    chip.style.setProperty("--gm-pin", color);
    chip.setAttribute("aria-pressed", String(filter.has(k)));
    legend.append(chip);
  }
  const kindSel = gmSelect("New marker type", categories.map(([k, l]) => [k, l]), "collectible", () => {}, { any: null });
  const board = element("div", `gm-map-board${map.image ? "" : " is-grid"}`);
  if (map.image) { const img = document.createElement("img"); img.src = map.image; img.alt = "Your map image"; board.append(img); }
  board.setAttribute("aria-label", "Map: click to add a marker");
  board.addEventListener("click", (e) => {
    if (e.target.closest(".gm-pin")) return;
    const rect = board.getBoundingClientRect();
    const label = prompt("Marker label");
    if (!label) return;
    save({ markers: [...map.markers, { id: Date.now().toString(36), x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height, kind: kindSel.querySelector("select").value, label: label.slice(0, 80), done: false }] });
  });
  const list = element("ul", "gm-check-list");
  for (const m of map.markers.filter((m) => filter.has(m.kind))) {
    const color = categories.find((c) => c[0] === m.kind)?.[2] || "#fff";
    const pin = gmButton("", () => save({ markers: map.markers.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) }), `gm-pin${m.done ? " is-done" : ""}`);
    pin.style.left = `${m.x * 100}%`;
    pin.style.top = `${m.y * 100}%`;
    pin.style.setProperty("--gm-pin", color);
    pin.title = `${m.label} (${m.kind})${m.done ? " — done" : ""}`;
    pin.setAttribute("aria-label", `${m.label}, ${m.kind}${m.done ? ", done" : ""}; toggle done`);
    board.append(pin);
    const li = element("li", m.done ? "is-done" : "");
    const cb = element("input");
    cb.type = "checkbox";
    cb.checked = m.done;
    cb.setAttribute("aria-label", `Done: ${m.label}`);
    cb.addEventListener("change", () => save({ markers: map.markers.map((x) => (x.id === m.id ? { ...x, done: cb.checked } : x)) }));
    li.append(cb, element("span", "", m.label), element("small", "gm-muted", categories.find((c) => c[0] === m.kind)?.[1] || ""), gmButton("✕", () => save({ markers: map.markers.filter((x) => x.id !== m.id) }), "gm-step-btn"));
    list.append(li);
  }
  const doneCount = map.markers.filter((m) => m.done).length;
  page.append(upload, legend, kindSel, gmNote(`${doneCount}/${map.markers.length} markers done. Click the map to add one; click a marker to toggle it. The list below is the keyboard-friendly alternative.`), board, list);
  return page;
}

// ---------- mods ----------

function gmModsView(route) {
  const params = gmParams(route.raw);
  const gameId = Number(params.get("game")) || 0;
  const page = element("div", "gm-mods");
  page.append(element("h2", "gm-page-title", "Mods"), gmNote("Keep your own mod lists with links to the official hosts (Nexus Mods, Steam Workshop, mod.io, ModDB, Thunderstore). Community mods are labelled as such; nothing is downloaded or hosted here, and anti-cheat circumvention or piracy tools aren't supported."));
  page.append(gmGamePicker("#games/guides/mods", params));
  if (!gameId) return page;
  const mods = gamesLibGetState().mods.filter((m) => m.game === gameId);
  const hosts = /^(https:\/\/)(www\.)?(nexusmods\.com|steamcommunity\.com|mod\.io|moddb\.com|thunderstore\.io|github\.com|curseforge\.com)\//;
  const form = element("form", "gm-form-grid");
  const f = { name: gmInput("Mod", ""), url: gmInput("Link (official host)", "", { type: "url", placeholder: "https://www.nexusmods.com/…" }), version: gmInput("Mod version", ""), gameVersion: gmInput("Needs game version", ""),
    deps: gmInput("Requires", "", { placeholder: "Other mods, script extender…" }) };
  const kind = gmSelect("Kind", [["graphics", "Graphics"], ["qol", "Quality of life"], ["gameplay", "Gameplay"], ["expansion", "Community expansion"], ["accessibility", "Accessibility"], ["fix", "Fix / patch"]], "qol", () => {}, { any: null });
  const notes = element("textarea", "gm-input");
  notes.rows = 2; notes.placeholder = "Install notes, load order…"; notes.setAttribute("aria-label", "Notes");
  const add = element("button", "gm-button is-primary", "Add mod");
  add.type = "submit";
  const msg = element("small", "gm-muted");
  form.append(...Object.values(f), kind, notes, add, msg);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = f.url.input.value.trim();
    if (!f.name.input.value.trim()) return f.name.input.focus();
    if (url && !hosts.test(url)) { msg.textContent = "Use a link on an official mod host (Nexus Mods, Steam Workshop, mod.io, ModDB, Thunderstore, CurseForge, GitHub)."; return; }
    gamesLibPut("mods", { id: `mod:${Date.now().toString(36)}`, game: gameId, name: f.name.input.value.trim().slice(0, 100), url, version: f.version.input.value.slice(0, 30), gameVersion: f.gameVersion.input.value.slice(0, 30),
      deps: f.deps.input.value.slice(0, 200), kind: form.querySelector("select").value, notes: notes.value.slice(0, 1000), enabled: true, order: mods.length });
    gmRefresh();
  });
  const list = element("ol", "gm-order-list");
  for (const m of mods.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const li = element("li", `gm-order-item${m.enabled ? "" : " is-off"}`);
    const toggle = element("input");
    toggle.type = "checkbox";
    toggle.checked = m.enabled !== false;
    toggle.setAttribute("aria-label", `Enabled: ${m.name}`);
    toggle.addEventListener("change", () => gamesLibPut("mods", { ...m, enabled: toggle.checked }));
    li.append(toggle, m.url ? gmExternal(m.url, m.name) : element("strong", "", m.name), element("small", "gm-muted", ["Community mod", m.kind, m.version, m.gameVersion ? `game ${m.gameVersion}` : "", m.deps ? `needs ${m.deps}` : ""].filter(Boolean).join(" · ")),
      gmButton("✕", () => { gamesLibRemove("mods", m.id); gmRefresh(); }, "gm-step-btn"));
    list.append(li);
  }
  page.append(form, mods.length ? list : gmEmpty("No mods saved for this game."));
  return page;
}

// ---------- speedruns ----------

const gmSpeedrunCache = new Map();
function gmSpeedrunGet(path) {
  if (!gmSpeedrunCache.has(path)) {
    const p = fetch(`https://www.speedrun.com/api/v1/${path}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    p.catch(() => gmSpeedrunCache.delete(path));
    gmSpeedrunCache.set(path, p);
  }
  return gmSpeedrunCache.get(path);
}

function gmRunTime(seconds) {
  if (!Number.isFinite(seconds)) return "—";
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${s.toFixed(s % 1 ? 3 : 0).padStart(2, "0")}`;
}

/** Game page: Speedruns — Speedrun.com categories and leaderboards (live), plus your PBs and attempts (separate). */
function gmGameSpeedruns(game) {
  const box = element("div");
  const board = gmCard("Leaderboards", { kicker: "Speedrun.com (verified runs; live)" });
  box.append(board);
  gmAsync(board, async () => {
    const found = await gmSpeedrunGet(`games?name=${encodeURIComponent(game.name)}&max=5&embed=categories`);
    const g = (found.data || []).find((x) => gdFold(x.names?.international) === gdFold(game.name)) || found.data?.[0];
    if (!g) return gmEmpty("No Speedrun.com page found for this game.");
    const cats = (g.categories?.data || []).filter((c) => c.type === "per-game");
    const head = element("p", "gm-muted");
    head.append(gmExternal(g.weblink, g.names.international), ` · timing: ${(g.ruleset?.["run-times"] || []).join(", ")}${g.ruleset?.["emulators-allowed"] ? " · emulators allowed" : ""}`);
    const select = element("select", "gm-select");
    select.setAttribute("aria-label", "Category");
    for (const c of cats) { const o = element("option", "", c.name); o.value = c.id; select.append(o); }
    const out = element("div");
    const load = async () => {
      out.replaceChildren(gmSkeleton(120));
      try {
        const lb = await gmSpeedrunGet(`leaderboards/${g.id}/category/${select.value}?top=10&embed=players,platforms`);
        const players = new Map((lb.data.players?.data || []).map((p) => [p.id, p.names?.international || p.name || "Guest"]));
        const platforms = new Map((lb.data.platforms?.data || []).map((p) => [p.id, p.name]));
        const table = element("table", "gm-table");
        table.createTHead().insertRow().append(...["#", "Runner", "Time", "Platform", "Date", ""].map((h) => element("th", "", h)));
        const body = table.createTBody();
        for (const r of lb.data.runs || []) {
          const tr = body.insertRow();
          const link = element("td");
          link.append(gmExternal(r.run.weblink, "Run"));
          tr.append(element("td", "", String(r.place)), element("td", "", r.run.players.map((p) => players.get(p.id) || p.name || "Guest").join(", ")), element("td", "", gmRunTime(r.run.times.primary_t)),
            element("td", "", platforms.get(r.run.system?.platform) || ""), element("td", "", gmDate(r.run.date)), link);
        }
        const wrap = element("div", "gm-table-wrap");
        wrap.append(table);
        out.replaceChildren(wrap);
      } catch { out.replaceChildren(gmEmpty("Couldn't load this leaderboard.")); }
    };
    select.addEventListener("change", load);
    if (cats.length) load(); else out.append(gmEmpty("No full-game categories."));
    return [head, select, out];
  }, { height: 200, failText: "Speedrun.com isn't reachable right now." });
  const mine = gmCard("My runs", { kicker: "Personal bests and attempts — separate from casual completion times" });
  const runs = gamesLibGetState().saved.filter((s) => s.kind === "speedrun" && s.game === game.id);
  if (runs.length) {
    const byCat = new Map();
    for (const r of runs) { if (!byCat.has(r.category)) byCat.set(r.category, []); byCat.get(r.category).push(r); }
    for (const [cat, list] of byCat) {
      const best = list.reduce((a, r) => (r.seconds < a.seconds ? r : a), list[0]);
      mine.append(element("p", "", `${cat}: PB ${gmRunTime(best.seconds)} (${gmDate(best.date)}) · ${list.length} attempts`));
      if (list.length > 1) mine.append(gmLineChart([{ label: cat, points: list.map((r) => [new Date(r.date), r.seconds]) }], { height: 140, yFormat: gmRunTime, describe: `Your ${cat} times` }));
    }
  }
  const form = element("form", "gm-filters");
  const cat = gmInput("Category", "", { placeholder: "Any%, 100%…" });
  const time = gmInput("Time", "", { placeholder: "1:23:45.6" });
  const date = gmInput("Date", new Date().toISOString().slice(0, 10), { type: "date" });
  const splits = gmInput("Splits / route notes", "");
  const add = element("button", "gm-button", "Log run");
  add.type = "submit";
  form.append(cat, time, date, splits, add);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const parts = time.input.value.trim().split(":").map(Number);
    if (!parts.length || parts.some((x) => !Number.isFinite(x))) return time.input.focus();
    const seconds = parts.reduce((a, x) => a * 60 + x, 0);
    gamesLibPut("saved", { id: `run:${game.id}:${Date.now().toString(36)}`, kind: "speedrun", game: game.id, category: cat.input.value.trim().slice(0, 40) || "Any%", seconds, date: date.input.value, notes: splits.input.value.slice(0, 500) });
    gmRefresh();
  });
  mine.append(form);
  box.append(mine);
  return box;
}

function gmSpeedrunsView(route) {
  const params = gmParams(route.raw);
  const gameId = Number(params.get("game")) || 0;
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Speedruns"), gmNote("Leaderboards from Speedrun.com (live; runs show their verification by being on the board, plus platform and timing method). Your own attempts are kept separately."));
  page.append(gmGamePicker("#games/guides/speedruns", params));
  if (!gameId) return page;
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => { const d = await gdDetail(gameId); return d ? [element("h3", "gm-card-title", d.name), gmGameSpeedruns(d)] : gmEmpty("Game not found."); });
  return page;
}

// ---------- achievements ----------

let gmSteamPromise = null;
function gmSteam() {
  gmSteamPromise ||= (typeof gamesLoadSteam === "function" ? gamesLoadSteam() : Promise.resolve(null)).catch(() => null);
  return gmSteamPromise;
}

async function gmRecentAchievements(limit = 6) {
  const steam = await gmSteam();
  const manual = gamesLibGetState().achievements.filter((a) => a.unlocked).sort((a, b) => String(b.unlocked).localeCompare(String(a.unlocked))).slice(0, limit);
  const nodes = [];
  if (manual.length) { const ul = element("ul", "gm-mini-list"); manual.forEach((a) => ul.append(element("li", "", `🏆 ${a.name} — ${a.title} · ${gmDate(a.unlocked)}`))); nodes.push(ul); }
  if (steam?.achievements) {
    const rows = Object.entries(steam.achievements).map(([appid, s]) => [appid, s, steam.games.find((g) => String(g[0]) === appid)?.[1] || appid]).filter(([, s]) => s.total).sort((a, b) => b[1].unlocked / b[1].total - a[1].unlocked / a[1].total).slice(0, limit);
    nodes.push(gmBars(rows.map(([appid, s, name]) => [name, Math.round((s.unlocked / s.total) * 100)]), { format: (v) => `${v}%`, max: 100 }), gmNote("Steam completion for your most-played games."));
  }
  return nodes.length ? nodes : gmEmpty("Achievements from Steam (if connected) and ones you track appear here.");
}

/** Game page: Achievements — Steam (your account) if linked, plus manual tracking with hidden-achievement spoilers. */
function gmGameAchievements(game) {
  const box = element("div");
  const steamCard = gmCard("Steam", { kicker: "Your account, via the Steam Web API" });
  box.append(steamCard);
  gmAsync(steamCard, async () => {
    const steam = await gmSteam();
    const stats = game.steam && steam?.achievements?.[String(game.steam)];
    if (!stats) return gmEmpty(game.steam ? "No Steam achievement data for this game (only your most-played and recent games are fetched)." : "No Steam version linked.");
    const nodes = [element("div", "gm-stat-row")];
    nodes[0].append(gmRing(stats.unlocked / stats.total, "unlocked"), gmStat(`${stats.unlocked}/${stats.total}`, "achievements"));
    if (stats.rare?.length) {
      const ul = element("ul", "gm-achievement-list");
      for (const a of stats.rare) {
        const li = element("li");
        if (a.icon) { const img = document.createElement("img"); img.src = a.icon; img.alt = ""; img.referrerPolicy = "no-referrer"; li.append(img); }
        const t = element("span");
        t.append(element("strong", "", a.name), element("small", "gm-muted", [a.description, Number.isFinite(a.percent) ? `${a.percent}% of players (rarity)` : ""].filter(Boolean).join(" · ")));
        li.append(t);
        ul.append(li);
      }
      nodes.push(element("h4", "gm-subhead", "Your rarest unlocked"), ul);
    }
    return nodes;
  }, { height: 100 });
  const manual = gmCard("Tracked achievements & trophies", { kicker: "PlayStation, Xbox, in-game or your own goals" });
  const list = gamesLibGetState().achievements.filter((a) => a.game === game.id);
  const showHidden = gmSpoilerSettings(game.id).hiddenAchievements;
  if (list.length) {
    const done = list.filter((a) => a.unlocked).length;
    manual.append(gmRing(done / list.length, "of tracked"), element("p", "gm-muted", `${done}/${list.length}${list.some((a) => a.platinum && a.unlocked) ? " · 🏆 Platinum" : ""}`));
    const ul = element("ul", "gm-check-list");
    for (const a of list) {
      const li = element("li", a.unlocked ? "is-done" : "");
      const cb = element("input");
      cb.type = "checkbox";
      cb.checked = Boolean(a.unlocked);
      cb.setAttribute("aria-label", `Unlocked: ${a.hidden && !showHidden ? "hidden achievement" : a.name}`);
      cb.addEventListener("change", () => { gamesLibPut("achievements", { ...a, unlocked: cb.checked ? new Date().toISOString().slice(0, 10) : "" }); if (cb.checked) li.classList.add("is-unlocking"); li.classList.toggle("is-done", cb.checked); });
      const label = a.hidden && !showHidden && !a.unlocked ? gmButton("Hidden achievement — show", (ev) => ev.currentTarget.replaceWith(element("span", "", `${a.name}${a.description ? ` — ${a.description}` : ""}`)), "gm-spoiler")
        : element("span", "", `${a.name}${a.description ? ` — ${a.description}` : ""}`);
      li.append(cb, label, element("small", "gm-muted", [a.platform, a.missable ? "missable" : "", a.platinum ? "platinum" : "", a.unlocked ? gmDate(a.unlocked) : ""].filter(Boolean).join(" · ")), gmButton("✕", () => { gamesLibRemove("achievements", a.id); li.remove(); }, "gm-step-btn"));
      ul.append(li);
    }
    manual.append(ul);
  }
  const form = element("form", "gm-form-grid");
  const name = gmInput("Achievement", "");
  const desc = gmInput("Description", "");
  const platform = gmSelect("Platform", [["PlayStation", "PlayStation"], ["Xbox", "Xbox"], ["Steam", "Steam"], ["Nintendo", "Nintendo"], ["In-game", "In-game"], ["Goal", "Personal goal"]], "PlayStation", () => {}, { any: null });
  const flags = element("div", "gm-chip-row");
  const flag = (label) => { const l = element("label", "gm-check"); const c = element("input"); c.type = "checkbox"; l.append(c, ` ${label}`); flags.append(l); return c; };
  const hidden = flag("Hidden"), missable = flag("Missable"), platinum = flag("Platinum / 100%");
  const add = element("button", "gm-button", "Track");
  add.type = "submit";
  form.append(name, desc, platform, flags, add);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.input.value.trim()) return name.input.focus();
    gamesLibPut("achievements", { id: `ach:${game.id}:${Date.now().toString(36)}`, game: game.id, title: game.name, name: name.input.value.trim().slice(0, 120), description: desc.input.value.slice(0, 300),
      platform: form.querySelector("select").value, hidden: hidden.checked, missable: missable.checked, platinum: platinum.checked, unlocked: "" });
    gmRefresh();
  });
  manual.append(form, gmNote("PlayStation and Xbox don't offer open trophy APIs, so trophies are tracked by hand."));
  box.append(manual);
  return box;
}

gmViews.achievements = function achievements() {
  const page = element("div", "gm-achievements");
  page.append(element("h2", "gm-page-title", "Achievements & trophies"));
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const steam = await gmSteam();
    const manual = gamesLibGetState().achievements;
    const nodes = [];
    const row = element("div", "gm-stat-row");
    const steamRows = Object.entries(steam?.achievements || {});
    const steamUnlocked = steamRows.reduce((a, [, s]) => a + (s.unlocked || 0), 0);
    const perfect = steamRows.filter(([, s]) => s.total && s.unlocked === s.total).length;
    row.append(gmStat(steamUnlocked, "Steam unlocked", steamRows.length ? `in ${steamRows.length} games` : "Steam not connected"), gmStat(perfect, "100% on Steam"),
      gmStat(manual.filter((a) => a.unlocked).length, "tracked unlocked"), gmStat(manual.filter((a) => a.platinum && a.unlocked).length, "platinums"));
    nodes.push(row);
    if (steamRows.length) {
      const card = gmCard("Trophy cabinet", { kicker: "Steam completion" });
      const index = await gdIndex().catch(() => null);
      const grid = element("div", "gm-cabinet");
      for (const [appid, s] of steamRows.sort((a, b) => b[1].unlocked / b[1].total - a[1].unlocked / a[1].total)) {
        const name = steam.games.find((g) => String(g[0]) === appid)?.[1] || appid;
        const g = index?.bySteam.get(Number(appid));
        const el = gmLink(g ? `#games/game/${g.id}/achievements` : "#games/achievements", "", "gm-cabinet-item");
        el.append(element("img", ""));
        el.firstChild.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/capsule_184x69.jpg`;
        el.firstChild.alt = "";
        el.firstChild.loading = "lazy";
        const bar = element("span", "gm-progress");
        bar.style.setProperty("--p", String(s.unlocked / s.total));
        el.append(element("strong", "", name), element("small", "", `${s.unlocked}/${s.total}${s.unlocked === s.total ? " · 100%" : ""}`), bar);
        grid.append(el);
      }
      card.append(grid);
      nodes.push(card);
    }
    const timeline = manual.filter((a) => a.unlocked).sort((a, b) => String(b.unlocked).localeCompare(String(a.unlocked)));
    const card = gmCard("Timeline", { kicker: "Tracked unlocks" });
    if (timeline.length) { const ul = element("ul", "gm-journal-list"); timeline.slice(0, 60).forEach((a) => { const li = element("li"); li.append(element("small", "", gmDate(a.unlocked)), gmLink(`#games/game/${a.game}/achievements`, `${a.name} — ${a.title}`)); ul.append(li); }); card.append(ul); }
    else card.append(gmEmpty("Track trophies and achievements from a game's Achievements tab."));
    nodes.push(card);
    return nodes;
  }, { height: 300 });
  return page;
};
