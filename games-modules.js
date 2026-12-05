// Video Games hub: game tool modules. Modules (RPG, fighting, shooter, strategy, open world, MMO, survival, sports,
// racing) and franchise research hubs (Kingdom Hearts, Final Fantasy…) are tables defined in
// data/games-curated/templates/modules.json and filled in by you — no proprietary game data is bundled. A module is
// offered for a game only when its IGDB genres, themes, keywords or modes match. Rows can be ticked off, filtered,
// spoiler-hidden and imported from or exported to CSV.

const gmModulesData = () => gdLoad("data/games-curated/templates/modules.json");

function gmModuleMatches(mod, detail) {
  const m = mod.match || {};
  if ((m.genres || []).some((g) => (detail.genres || []).includes(g))) return true;
  if ((m.themes || []).some((t) => (detail.themes || []).includes(t))) return true;
  if ((m.keywords || []).some((k) => (detail.keywords || []).map((x) => String(x).toLowerCase()).includes(k))) return true;
  if ((mod.modes || []).some((x) => (detail.modes || []).includes(x))) return true;
  return false;
}

function gmFranchiseMatches(tpl, detail) {
  const names = [detail.name, ...(detail.franchises || []).map((f) => f[1]), ...(detail.collections || []).map((c) => c[1])];
  return names.some((n) => gdFold(n).includes(gdFold(tpl.match)));
}

/** One module table: rows with optional check-off, spoiler gating, CSV import/export. Rows live in your library ("saved", kind "module"). */
function gmModuleTable(gameId, scope, table) {
  const card = gmCard(table.label);
  const key = `${scope}:${table.id}`;
  const rows = gamesLibGetState().saved.filter((s) => s.kind === "module" && s.game === gameId && s.table === key);
  const protect = table.spoiler && gmSpoilerSettings(gameId).protect && !gmSpoilerSettings(gameId).storyline;
  if (rows.length) {
    const t = element("table", "gm-table is-module");
    t.createTHead().insertRow().append(...(table.check ? [element("th", "", "✓")] : []), ...table.fields.map(([, label]) => element("th", "", label)), element("th", "", ""));
    const body = t.createTBody();
    for (const r of rows) {
      const tr = body.insertRow();
      if (table.check) {
        const td = element("td");
        const cb = element("input");
        cb.type = "checkbox";
        cb.checked = Boolean(r.done);
        cb.setAttribute("aria-label", "Done");
        cb.addEventListener("change", () => gamesLibPut("saved", { ...r, done: cb.checked }));
        td.append(cb);
        tr.append(td);
      }
      table.fields.forEach(([k], i) => {
        const td = element("td");
        const value = r.values?.[k] || "";
        if (protect && i > 0 && value && !r.done) td.append(gmButton("Spoiler — show", (ev) => ev.currentTarget.replaceWith(value), "gm-spoiler"));
        else td.append(value);
        tr.append(td);
      });
      const del = element("td");
      del.append(gmButton("✕", () => { gamesLibRemove("saved", r.id); tr.remove(); }, "gm-step-btn"));
      tr.append(del);
    }
    const wrap = element("div", "gm-table-wrap");
    wrap.append(t);
    card.append(wrap);
    if (table.check) card.append(element("small", "gm-muted", `${rows.filter((r) => r.done).length}/${rows.length} done`));
  }
  const form = element("form", "gm-form-grid");
  const inputs = table.fields.map(([k, label]) => { const f = gmInput(label, ""); f.input.dataset.key = k; form.append(f); return f.input; });
  const add = element("button", "gm-button", "Add row");
  add.type = "submit";
  form.append(add);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const values = Object.fromEntries(inputs.map((i) => [i.dataset.key, i.value.trim().slice(0, 300)]));
    if (!Object.values(values).some(Boolean)) return;
    gamesLibPut("saved", { id: `mod:${gameId}:${key}:${Date.now().toString(36)}`, kind: "module", game: gameId, table: key, values, done: false });
    gmRefresh();
  });
  const csv = element("details", "gm-csv");
  csv.append(element("summary", "", "CSV import / export"));
  const file = element("input");
  file.type = "file";
  file.accept = ".csv,text/csv";
  file.setAttribute("aria-label", `Import ${table.label} from CSV`);
  file.addEventListener("change", async () => {
    const text = await file.files?.[0]?.text();
    if (!text) return;
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const head = lines[0].split(",").map((h) => gdFold(h));
    const cols = table.fields.map(([k, label]) => head.findIndex((h) => h === gdFold(label) || h === gdFold(k)));
    lines.slice(1, 501).forEach((line, n) => {
      const cells = line.split(",");
      const values = Object.fromEntries(table.fields.map(([k], i) => [k, cols[i] >= 0 ? (cells[cols[i]] || "").trim().slice(0, 300) : ""]));
      if (Object.values(values).some(Boolean)) gamesLibPut("saved", { id: `mod:${gameId}:${key}:${Date.now().toString(36)}${n}`, kind: "module", game: gameId, table: key, values, done: false });
    });
    gmRefresh();
  });
  csv.append(file, gmButton("Export CSV", () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    gmDownload(`${table.id}.csv`, [table.fields.map(([, l]) => esc(l)).join(","), ...rows.map((r) => table.fields.map(([k]) => esc(r.values?.[k])).join(","))].join("\n"), "text/csv");
  }, "gm-button is-quiet"));
  card.append(form, csv);
  return card;
}

/** Game page: Tools — the modules that apply to this game. */
function gmGameTools(game) {
  const box = element("div");
  gmAsync(box, async () => {
    const data = await gmModulesData();
    const modules = (data.modules || []).filter((m) => gmModuleMatches(m, game));
    const franchises = (data.franchises || []).filter((f) => gmFranchiseMatches(f, game));
    if (!modules.length && !franchises.length) return gmEmpty("No tool module applies to this game's genres yet. Guides, checklists and maps work for every game.", gmLink(`#games/guides?game=${game.id}`, "Open guides", "gm-button"));
    const nodes = [];
    for (const f of franchises) {
      nodes.push(element("h3", "gm-section-title", f.label), gmNote(f.note || ""));
      const links = element("div", "gm-link-list");
      for (const [id, name] of [...(game.franchises || []), ...(game.collections || [])]) links.append(gmLink(`#games/franchise/${id}`, `Play order: ${name}`, "gm-link-pill is-internal"));
      links.append(gmLink(`#games/game/${game.id}/achievements`, "Trophies", "gm-link-pill is-internal"), gmLink(`#games/game/${game.id}/soundtrack`, "Soundtrack", "gm-link-pill is-internal"),
        gmLink(`#games/library/playthroughs`, "Playthrough dashboards", "gm-link-pill is-internal"));
      nodes.push(links, ...f.tables.map((t) => gmModuleTable(game.id, f.id, t)));
    }
    for (const m of modules) {
      nodes.push(element("h3", "gm-section-title", m.label));
      if (m.link) nodes.push(gmLink(`${m.link}?game=${game.id}`, "Open the Sim Racing Lab →", "gm-button"));
      nodes.push(...m.tables.map((t) => gmModuleTable(game.id, m.id, t)));
    }
    nodes.push(gmNote("Your tables are private to you and sync with your account. Note the game edition and patch for ratings, builds and frame data — values change between versions."));
    return nodes;
  }, { height: 200 });
  return box;
}

gmViews.modules = function modulesView(route) {
  const params = gmParams(route.raw);
  const gameId = Number(params.get("game")) || 0;
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Game tools"), gmNote("Genre modules and franchise research hubs: tables you fill in (builds, bosses, combos, loadouts, squads, recipes…). Pick a game to see the ones that apply."));
  page.append(gmGamePicker("#games/guides/modules", params));
  if (!gameId) {
    gmAsync(page, async () => {
      const data = await gmModulesData();
      const list = element("ul", "gm-mini-list");
      for (const m of [...data.modules, ...data.franchises]) list.append(element("li", "", `${m.label} — ${(m.tables || []).map((t) => t.label).join(", ") || "links to the Sim Racing Lab"}`));
      return list;
    });
    return page;
  }
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => { const d = await gdDetail(gameId); return d ? [element("h3", "gm-card-title", d.name), gmGameTools(d)] : gmEmpty("Game not found."); });
  return page;
};
