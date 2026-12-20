// Video Games hub: Performance Lab. PCGamingWiki's documented technical data per game (requirements, upscaling, frame
// generation, ray tracing, HDR, ultrawide, high frame rate, controllers, graphics APIs, known issues), your shared
// hardware profile (gear-state.js — the same records a Tech & Gear channel would use), compatibility against the
// documented requirements, manual benchmark logging with charts, graphics settings profiles, and accessibility
// features as documented. Never an estimated frame rate: only what you measure or what a source documents.

gmViews.lab = function lab(route) {
  if (route.sub === "setup") return gmSetupView();
  if (route.sub === "benchmarks") return gmBenchmarksView(route);
  if (route.sub === "accessibility") return gmAccessibilityView(route);
  if (route.sub === "racing") return gmViews.racing(route);
  return gmLabOverview();
};

const gmTechLabels = { ultrawidescreen: "Ultrawide", "4k_ultra_hd": "4K", hdr: "HDR", upscaling: "Upscaling (DLSS/FSR/XeSS)", frame_gen: "Frame generation", ray_tracing: "Ray tracing", "120_fps": "High frame rate (120+)",
  "60_fps": "60 FPS", fov: "Field of view slider", borderless_windowed: "Borderless windowed", color_blind: "Colour-blind modes", vsync: "V-sync", controller_support: "Controller support",
  full_controller: "Full controller support", controller_remap: "Controller remapping", key_remap: "Key remapping", steam_deck_prompts: "Steam Deck prompts", dualsense_adaptive_trigger_support: "DualSense adaptive triggers",
  controller_hotplug: "Controller hot-plugging", subtitles: "Subtitles", closed_captions: "Closed captions", surround_sound: "Surround sound", separate_volume: "Separate volume controls", mute_on_focus_lost: "Mute in background" };
const gmStateText = { true: "Yes", false: "No", limited: "Limited", hackable: "Possible with a fix", unknown: "Unknown", "n/a": "n/a", "always on": "Always on" };

function gmStateBadge(state) {
  const s = String(state || "unknown");
  return element("span", `gm-state is-${s.replace(/[^a-z]/g, "")}`, gmStateText[s] || s);
}

function gmTechTable(groups, fields = null) {
  const table = element("table", "gm-table is-tech");
  const body = table.createTBody();
  for (const group of ["video", "input", "audio"]) {
    for (const [key, value] of Object.entries(groups[group] || {})) {
      if (fields && !fields.includes(key)) continue;
      const tr = body.insertRow();
      const state = element("td");
      state.append(gmStateBadge(value.state));
      tr.append(element("th", "", gmTechLabels[key] || key.replace(/_/g, " ")), state, element("td", "gm-muted", value.note || ""));
    }
  }
  return table;
}

/** Game page: Technical. */
function gmGameTech(game) {
  const box = element("div");
  gmAsync(box, async () => {
    const tech = await gdTech(game.id);
    const profile = gearActiveProfile();
    const nodes = [];
    if (!tech) {
      nodes.push(gmEmpty("PCGamingWiki data for this game hasn't been collected yet (it's added gradually, most popular games first), or there's no PCGamingWiki page linked on Wikidata.",
        gmExternal(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.name)}`, "Search PCGamingWiki", "gm-button")));
    } else {
      const src = gmNote("");
      src.append("From ", gmExternal(tech.url, `PCGamingWiki: ${tech.page}`), ` (CC BY-NC-SA), checked ${gmDate(tech.at)}. States are PCGamingWiki's; versions and platforms can differ.`);
      nodes.push(src);
      for (const req of tech.requirements || []) {
        const card = gmCard(`System requirements · ${req.os}`, { kicker: "Documented by the publisher, via PCGamingWiki" });
        const grid = element("div", "gm-req-grid");
        for (const tier of req.tiers) {
          const col = element("div", "gm-req");
          col.append(element("h4", "gm-subhead", tier.label), element("small", "gm-muted", tier.target || ""));
          const dl = element("dl", "gm-facts");
          for (const [k, label] of [["os", "OS"], ["cpu", "Processor"], ["ram", "Memory"], ["gpu", "Graphics"], ["vram", "Video memory"], ["storage", "Storage"], ["directx", "DirectX"]]) {
            if (!tier[k]) continue;
            dl.append(element("dt", "", label), element("dd", "", Array.isArray(tier[k]) ? tier[k].join(" / ") : tier[k]));
          }
          col.append(dl);
          if (profile) {
            const compat = gdCompat(tier, profile);
            const list = element("ul", "gm-compat");
            for (const r of compat) { const li = element("li", `is-${r.status}`); li.append(element("b", "", { meets: "✓", below: "✗", check: "?", unknown: "·" }[r.status]), ` ${r.field}: ${r.have}`); list.append(li); }
            col.append(element("small", "gm-muted", `Your “${profile.name || "setup"}”:`), list);
          }
          grid.append(col);
        }
        card.append(grid);
        if (profile) card.append(gmNote("✓ meets the documented figure · ✗ below it · ? check (we only match CPUs and GPUs that are listed by name; we don't rank hardware). This isn't a performance prediction."));
        else card.append(gmNote(""), gmLink("#games/lab/setup", "Add your hardware to compare →", "gm-mini-link"));
        nodes.push(card);
      }
      const features = gmCard("Graphics, input & audio", { kicker: "PCGamingWiki" });
      features.append(gmTechTable(tech));
      nodes.push(features);
      if (tech.api || tech.engines) {
        const card = gmCard("Under the hood");
        const dl = element("dl", "gm-facts");
        if (tech.engines) dl.append(element("dt", "", "Engine"), element("dd", "", tech.engines.join(", ")));
        for (const [k, v] of Object.entries(tech.api || {})) dl.append(element("dt", "", k), element("dd", "", v));
        card.append(dl);
        nodes.push(card);
      }
      if (tech.issues) {
        const card = gmCard("Known issues", { kicker: "Headings from PCGamingWiki — open it for fixes" });
        for (const [key, label] of [["unresolved", "Unresolved"], ["fixed", "Fixed or with a fix"]]) {
          if (!tech.issues[key]) continue;
          card.append(element("h4", "gm-subhead", label));
          const ul = element("ul", "gm-mini-list");
          tech.issues[key].forEach((t) => ul.append(element("li", "", t)));
          card.append(ul);
        }
        card.append(gmExternal(`${tech.url}#Issues_fixed`, "Fixes on PCGamingWiki", "gm-mini-link"));
        nodes.push(card);
      }
    }
    if (game.steam) {
      const deck = gmCard("Linux & Steam Deck");
      deck.append(gmNote("ProtonDB has no official API, so its reports are linked rather than shown."), gmExternal(`https://www.protondb.com/app/${game.steam}`, "ProtonDB reports", "gm-mini-link"));
      nodes.push(deck);
    }
    nodes.push(gmBenchmarkPanel(game), gmSettingsProfiles(game));
    return nodes;
  }, { height: 300 });
  return box;
}

function gmLabOverview() {
  const page = element("div", "gm-lab");
  page.append(element("h2", "gm-page-title", "Performance Lab"), gmNote("Documented technical data from PCGamingWiki, your hardware profile, and benchmarks you measure yourself. Measured results are never mixed with estimates — there are no estimates here."));
  const profile = gearActiveProfile();
  const setup = gmCard("My setup", { kicker: "Shared hardware profile", more: "#games/lab/setup", moreText: "Edit" });
  if (!profile) setup.append(gmEmpty("Add your CPU, GPU, RAM and display to compare against game requirements.", gmLink("#games/lab/setup", "Add hardware", "gm-button is-primary")));
  else { const dl = element("dl", "gm-facts"); for (const [k, l] of [["cpu", "CPU"], ["gpu", "GPU"], ["ram", "RAM"], ["vram", "VRAM"], ["display", "Display"], ["os", "OS"], ["controller", "Controller"]]) if (profile[k]) dl.append(element("dt", "", l), element("dd", "", profile[k])); setup.append(dl); }
  page.append(setup);
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const list = gdEntries().filter((e) => e.game?.id && gdUnfinished.has(gdStatusOf(e)));
    const techs = await Promise.all(list.map(async (e) => [e, await gdTech(e.game.id).catch(() => null)]));
    const withTech = techs.filter(([, t]) => t);
    const card = gmCard("Your games at a glance", { kicker: "PCGamingWiki states for games you're playing or plan to" });
    if (!withTech.length) card.append(gmEmpty(list.length ? "No PCGamingWiki data for these games yet." : "Add games to your library to see their technical support."));
    else {
      const cols = ["upscaling", "frame_gen", "ray_tracing", "hdr", "ultrawidescreen", "120_fps", "full_controller"];
      const table = element("table", "gm-table is-tech");
      table.createTHead().insertRow().append(element("th", "", "Game"), ...cols.map((c) => element("th", "", gmTechLabels[c].replace(/ \(.*\)/, ""))));
      const body = table.createTBody();
      for (const [e, t] of withTech) {
        const tr = body.insertRow();
        const name = element("td");
        name.append(gmLink(`#games/game/${e.game.id}/tech`, e.title));
        tr.append(name);
        for (const c of cols) { const td = element("td"); const v = t.video?.[c] || t.input?.[c]; td.append(v ? gmStateBadge(v.state) : element("span", "gm-muted", "—")); tr.append(td); }
      }
      const wrap = element("div", "gm-table-wrap");
      wrap.append(table);
      card.append(wrap);
    }
    const runs = gamesLibGetState().benchmarks;
    const bench = gmCard("Recent benchmark runs", { kicker: "Measured by you", more: "#games/lab/benchmarks" });
    bench.append(runs.length ? gmBenchTable(runs.slice(-8).reverse()) : gmEmpty("Log a run from any game's Technical tab."));
    const engines = gmCard("Engines", { kicker: "Documented facts", more: "#games/database/engines" });
    gmAsync(engines, async () => { const e = await gdEngines(); return gmBars(Object.entries(e).sort((a, b) => (b[1].games || []).length - (a[1].games || []).length).slice(0, 8).map(([id, x]) => [x.name, (x.games || []).length, `#games/engine/${id}`]), { format: (v) => `${v} games` }); }, { height: 140 });
    return [card, bench, engines];
  }, { height: 240 });
  return page;
}

// ---------- shared hardware ----------

const gmGearFields = [["name", "Profile name", "Main PC"], ["cpu", "CPU", "AMD Ryzen 7 7800X3D"], ["gpu", "GPU", "Nvidia GeForce RTX 4070"], ["vram", "Video memory", "12 GB"], ["ram", "Memory", "32 GB"],
  ["storage", "Storage", "2 TB NVMe SSD"], ["storageFree", "Free storage", "600 GB"], ["os", "Operating system", "Windows 11"], ["display", "Monitor", "27\" 1440p"], ["resolution", "Resolution", "2560×1440"],
  ["refresh", "Refresh rate", "165 Hz"], ["hdr", "HDR", "HDR400"], ["controller", "Controller", "DualSense"], ["wheel", "Racing wheel", "Fanatec CSL DD 8 Nm"], ["pedals", "Pedals", "CSL Pedals LC"],
  ["shifter", "Shifter / handbrake", ""], ["other", "Other peripherals", "Headset, VR…"]];

function gmSetupView() {
  const page = element("div", "gm-setup");
  page.append(element("h2", "gm-page-title", "My setup"), gmNote("One shared hardware profile store (also meant for a Tech & Gear channel). Changes here show wherever hardware is used — compatibility panels, benchmarks and the Sim Racing Lab."));
  const state = gearGetState();
  const active = gearActiveProfile();
  const chips = gmChipRow([...state.profiles.map((p) => [p.id, p.name || "Profile"]), ["new", "+ New profile"]], active?.id || "new", (id) => {
    if (id === "new") { const rec = gearPut("profiles", { id: `hw:${Date.now().toString(36)}`, name: "New profile" }); gearPut("settings", { id: "active", profile: rec.id }); }
    else gearPut("settings", { id: "active", profile: id });
    gmRefresh();
  }, "Profile");
  page.append(chips);
  const profile = active || { id: `hw:${Date.now().toString(36)}`, name: "Main PC" };
  const form = element("form", "gm-form-grid");
  const inputs = {};
  for (const [key, label, placeholder] of gmGearFields) { const f = gmInput(label, profile[key], { placeholder }); inputs[key] = f.input; form.append(f); }
  const save = element("button", "gm-button is-primary", "Save hardware");
  save.type = "submit";
  const status = element("small", "gm-muted");
  form.append(save, status);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const rec = gearPut("profiles", { ...profile, ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim().slice(0, 80)])) });
    gearPut("settings", { id: "active", profile: rec.id });
    status.textContent = "Saved.";
  });
  page.append(form);
  if (active) page.append(gmButton("Delete this profile", () => { if (confirm("Delete this hardware profile?")) { gearRemove("profiles", active.id); gmRefresh(); } }, "gm-button is-quiet"));
  const peripherals = gearGetState().peripherals;
  if (peripherals.length) {
    const card = gmCard("Peripherals from your collection");
    const ul = element("ul", "gm-mini-list");
    peripherals.forEach((p) => ul.append(element("li", "", `${p.name} (${p.kind})`)));
    card.append(ul);
    page.append(card);
  }
  return page;
}

// ---------- benchmarks ----------

function gmBenchTable(runs) {
  const table = element("table", "gm-table");
  table.createTHead().insertRow().append(...["Date", "Game", "Version", "Resolution", "Preset / settings", "Upscaler", "Avg FPS", "1% low", "Hardware"].map((h) => element("th", "", h)));
  const body = table.createTBody();
  for (const r of runs) {
    const tr = body.insertRow();
    const g = element("td");
    g.append(gmLink(`#games/game/${r.game}/tech`, r.title || `#${r.game}`));
    tr.append(element("td", "", gmDate(r.date)), g, element("td", "", r.version || ""), element("td", "", r.resolution || ""), element("td", "", [r.preset, r.rt ? "RT on" : ""].filter(Boolean).join(", ")),
      element("td", "", r.upscaler || ""), element("td", "", r.avg ?? ""), element("td", "", r.low ?? ""), element("td", "gm-muted", [r.hardware?.gpu, r.hardware?.cpu].filter(Boolean).join(" · ")));
  }
  const wrap = element("div", "gm-table-wrap");
  wrap.append(table);
  return wrap;
}

/** Log a measured run: hardware is snapshotted from the active profile so later hardware changes don't rewrite history. */
function gmBenchmarkPanel(game) {
  const card = gmCard("My benchmark runs", { kicker: "Measured by you (FrameView, CapFrameX, in-game benchmark…)" });
  const runs = gamesLibGetState().benchmarks.filter((r) => r.game === game.id);
  if (runs.length) {
    card.append(gmBenchTable(runs));
    if (runs.length > 1) card.append(gmLineChart([{ label: "Average FPS", points: runs.map((r) => [new Date(r.date), Number(r.avg)]) }, { label: "1% low", points: runs.filter((r) => r.low).map((r) => [new Date(r.date), Number(r.low)]), dashed: true }],
      { describe: `Your measured frame rates for ${game.name} over time` }));
  }
  const form = element("form", "gm-form-grid");
  const f = { date: gmInput("Date", new Date().toISOString().slice(0, 10), { type: "date" }), version: gmInput("Game version", "", { placeholder: "e.g. 2.21" }), resolution: gmInput("Resolution", gearActiveProfile()?.resolution || "", { placeholder: "2560×1440" }),
    preset: gmInput("Preset / settings", "", { placeholder: "High, custom…" }), upscaler: gmInput("Upscaler", "", { placeholder: "DLSS Quality, FSR 3, off" }), avg: gmInput("Average FPS", "", { type: "number", step: "0.1", min: "0" }),
    low: gmInput("1% low FPS", "", { type: "number", step: "0.1", min: "0" }), tool: gmInput("Measured with", "", { placeholder: "CapFrameX, built-in benchmark…" }) };
  const rt = element("label", "gm-check");
  const rtBox = element("input");
  rtBox.type = "checkbox";
  rt.append(rtBox, " Ray tracing on");
  const csv = gmInput("Frame times CSV (optional)", "", { type: "file" });
  csv.input.accept = ".csv,text/csv";
  const save = element("button", "gm-button is-primary", "Log run");
  save.type = "submit";
  form.append(...Object.values(f), rt, csv, save);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const avg = Number(f.avg.input.value);
    if (!(avg > 0)) return f.avg.input.focus();
    let frametimes = null;
    const file = csv.input.files?.[0];
    if (file) {
      const lines = (await file.text()).split(/\r?\n/);
      const head = lines[0].toLowerCase().split(/[,;]/);
      const col = head.findIndex((h) => /msbetweenpresents|frametime|frame time|ms/.test(h));
      if (col >= 0) frametimes = lines.slice(1).map((l) => Number(l.split(/[,;]/)[col])).filter((x) => x > 0 && x < 1000).slice(0, 4000);
    }
    const hw = gearActiveProfile() || {};
    gamesLibPut("benchmarks", { id: `b:${Date.now().toString(36)}`, game: game.id, title: game.name, date: f.date.input.value, version: f.version.input.value.slice(0, 30), resolution: f.resolution.input.value.slice(0, 30),
      preset: f.preset.input.value.slice(0, 60), upscaler: f.upscaler.input.value.slice(0, 40), avg, low: Number(f.low.input.value) || null, rt: rtBox.checked, tool: f.tool.input.value.slice(0, 60),
      hardware: { cpu: hw.cpu || "", gpu: hw.gpu || "", ram: hw.ram || "", profile: hw.name || "" }, frametimes });
    gmRefresh();
  });
  card.append(form);
  const withFrames = runs.filter((r) => r.frametimes?.length);
  if (withFrames.length) {
    const last = withFrames[withFrames.length - 1];
    card.append(element("h4", "gm-subhead", `Frame times — ${gmDate(last.date)}`), gmLineChart([{ label: "ms per frame", points: last.frametimes.map((ms, i) => [i, ms]) }], { height: 160, yFormat: (v) => `${Math.round(v)}ms`, describe: "Frame time graph from your capture" }));
  }
  return card;
}

function gmBenchmarksView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Benchmarks"), gmNote("Runs you measured, each with the game version, settings and a snapshot of the hardware used. Compare your own runs across settings and hardware changes."));
  const runs = gamesLibGetState().benchmarks;
  if (!runs.length) { page.append(gmEmpty("Log runs from any game's Technical tab.")); return page; }
  const byGame = new Map();
  for (const r of runs) { if (!byGame.has(r.game)) byGame.set(r.game, []); byGame.get(r.game).push(r); }
  for (const [, list] of byGame) {
    const card = gmCard(list[0].title, { more: `#games/game/${list[0].game}/tech`, moreText: "Technical" });
    card.append(gmBenchTable(list), gmBars(list.map((r) => [`${r.resolution} ${r.preset}${r.upscaler ? ` + ${r.upscaler}` : ""}${r.rt ? " RT" : ""} (${r.hardware?.gpu || "?"})`, Number(r.avg)]), { format: (v) => `${Math.round(v)} fps` }));
    page.append(card);
  }
  return page;
}

function gmSettingsProfiles(game) {
  const card = gmCard("My graphics settings", { kicker: "Saved per game" });
  const profiles = gamesLibGetState().settingsProfiles.filter((p) => p.game === game.id);
  for (const p of profiles) {
    const row = element("div", "gm-settings-profile");
    row.append(element("strong", "", p.name), element("p", "gm-muted", p.settings), gmButton("✕", () => { gamesLibRemove("settingsProfiles", p.id); gmRefresh(); }, "gm-step-btn"));
    card.append(row);
  }
  const form = element("form", "gm-filters");
  const name = element("input", "gm-input");
  name.placeholder = "Profile name (e.g. 1440p RT, Steam Deck)";
  name.setAttribute("aria-label", "Settings profile name");
  const settings = element("textarea", "gm-input");
  settings.rows = 2;
  settings.placeholder = "Settings: preset, upscaler, frame cap, notable options…";
  settings.setAttribute("aria-label", "Settings");
  const save = element("button", "gm-button", "Save");
  save.type = "submit";
  form.append(name, settings, save);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    gamesLibPut("settingsProfiles", { id: `sp:${Date.now().toString(36)}`, game: game.id, name: name.value.trim().slice(0, 60), settings: settings.value.slice(0, 2000), hardware: gearActiveProfile()?.name || "" });
    gmRefresh();
  });
  card.append(form);
  return card;
}

// ---------- accessibility ----------

function gmAccessibilityView(route) {
  const params = gmParams(route.raw);
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Accessibility"), gmNote("Features as documented on PCGamingWiki for the PC version (subtitles, closed captions, colour-blind modes, remapping, controller support, field of view). Nothing is inferred; consoles can differ."));
  const want = (params.get("need") || "").split(",").filter(Boolean);
  const needs = [["subtitles", "Subtitles"], ["closed_captions", "Closed captions"], ["color_blind", "Colour-blind modes"], ["key_remap", "Key remapping"], ["controller_remap", "Controller remapping"], ["full_controller", "Full controller support"], ["fov", "FOV slider"]];
  const row = element("div", "gm-chip-row");
  for (const [k, l] of needs) {
    const chip = gmButton(l, () => { const next = want.includes(k) ? want.filter((x) => x !== k) : [...want, k]; gmSetParams("#games/lab/accessibility", new URLSearchParams(next.length ? { need: next.join(",") } : {})); }, "gm-chip");
    chip.setAttribute("aria-pressed", String(want.includes(k)));
    row.append(chip);
  }
  page.append(row);
  const box = element("div");
  page.append(box);
  gmAsync(box, async () => {
    const index = await gdIndex();
    const ids = [...new Set([...gdEntries().map((e) => e.game?.id).filter(Boolean), ...index.games.filter((g) => !g.type && (g.pop || 1e9) < 400).map((g) => g.id)])];
    const techs = (await Promise.all(ids.map(async (id) => [id, await gdTech(id).catch(() => null)]))).filter(([, t]) => t);
    const has = (t, k) => ["true", "always on"].includes((t.video?.[k] || t.input?.[k] || t.audio?.[k])?.state);
    const matches = techs.filter(([, t]) => want.every((k) => has(t, k)));
    if (!techs.length) return gmEmpty("No PCGamingWiki data collected yet.");
    const grid = element("div", "gm-grid");
    for (const [id] of matches.slice(0, 120)) { const g = index.byId.get(id); if (g) grid.append(gmGameCard(g)); }
    return [element("p", "gm-muted", `${matches.length} of ${techs.length} documented games (your library and the most visited)`), matches.length ? grid : gmEmpty("No documented game has all of these.")];
  }, { height: 300 });
  return page;
}
