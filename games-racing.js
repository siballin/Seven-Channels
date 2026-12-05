// Video Games hub: Sim Racing Lab. Your sessions in Automobilista 2, Assetto Corsa / ACC, iRacing, Gran Turismo,
// Forza and other sims: cars, tracks (circuit names and maps shared with the Motorsports channel), laps and sectors,
// setups (tyres, suspension, aero, gearing, brake bias, differential, fuel), weather, force-feedback and wheel
// profiles from your shared hardware, and charts: lap progression, sector comparison, consistency, setup diffs and a
// telemetry overlay from CSV exports. Sim laps are kept apart from real-world motorsport records.

const gmSims = ["Automobilista 2", "Assetto Corsa", "Assetto Corsa Competizione", "Assetto Corsa EVO", "iRacing", "Gran Turismo 7", "Forza Motorsport", "Le Mans Ultimate", "rFactor 2", "F1 25", "RaceRoom", "BeamNG.drive", "Other"];
const gmSetupFields = [["tyrePressures", "Tyre pressures (FL/FR/RL/RR)"], ["compound", "Compound"], ["camber", "Camber"], ["toe", "Toe"], ["springs", "Springs"], ["dampers", "Dampers (bump/rebound)"], ["arb", "Anti-roll bars"],
  ["rideHeight", "Ride height"], ["aero", "Aero (wing / splitter)"], ["gearing", "Gear ratios / final drive"], ["brakeBias", "Brake bias"], ["diff", "Differential (power/coast/preload)"], ["fuel", "Fuel"], ["tc", "TC / ABS"], ["notes", "Notes"]];

let gmTracksPromise = null;
function gmTracks() {
  gmTracksPromise ||= fetch(new URL("data/motorsports/tracks.json", location.href)).then((r) => (r.ok ? r.json() : { circuits: {} })).then((d) => d.circuits || {}).catch(() => ({}));
  return gmTracksPromise;
}

function gmTrackMap(circuits, name) {
  const key = Object.keys(circuits).find((k) => gdFold(k) === gdFold(name) || gdFold(circuits[k].article || "") === gdFold(name) || gdFold(k).includes(gdFold(name)) && gdFold(name).length > 5);
  const map = key && (circuits[key].maps || []).find((m) => !/oval|motorcycle|kart/i.test(m.caption)) || (key && circuits[key].maps?.[0]);
  if (!map?.url) return null;
  const fig = element("figure", "gm-track-map");
  const img = document.createElement("img");
  img.src = map.url;
  img.alt = `${key} layout`;
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  fig.append(img, element("figcaption", "", `${key} — map from Wikipedia (as used in Motorsports)`));
  return fig;
}

gmViews.racing = function racing(route) {
  const params = gmParams(route.raw);
  const page = element("div", "gm-racing");
  page.append(element("span", "gm-kicker", "Performance Lab"), element("h2", "gm-page-title", "Sim Racing Lab"),
    gmNote("Your sim laps, setups and telemetry. These are simulator records, kept apart from real-world motorsport results in the Motorsports channel."));
  const state = gamesLibGetState();
  const laps = state.laps;
  const combos = [...new Map(laps.map((l) => [`${l.sim}|${l.track}|${l.car}`, { sim: l.sim, track: l.track, car: l.car }])).values()];
  const pick = params.get("combo") || (combos[0] ? `${combos[0].sim}|${combos[0].track}|${combos[0].car}` : "");
  const profile = gearActiveProfile();
  const rig = gmCard("Rig", { kicker: "Shared hardware profile", more: "#games/lab/setup", moreText: "Edit" });
  rig.append(element("p", "gm-muted", profile ? [profile.wheel && `Wheel: ${profile.wheel}`, profile.pedals && `Pedals: ${profile.pedals}`, profile.shifter && `Shifter: ${profile.shifter}`, profile.display && `Display: ${profile.display}`].filter(Boolean).join(" · ") || "No wheel or pedals saved yet." : "No hardware profile yet."));
  page.append(rig);
  // Log laps
  const log = gmCard("Log a session", { kicker: "Manual entry or a CSV of laps" });
  const form = element("form", "gm-form-grid");
  const datalistId = `gm-tracks-${Math.random().toString(36).slice(2, 7)}`;
  const tracks = element("datalist");
  tracks.id = datalistId;
  gmTracks().then((c) => Object.keys(c).sort().forEach((k) => { const o = element("option"); o.value = k; tracks.append(o); }));
  const [lastSim, lastTrack, lastCar] = pick.split("|");
  const sim = gmSelect("Sim", gmSims.map((s) => [s, s]), lastSim || "Automobilista 2", () => {}, { any: null });
  const track = gmInput("Track", lastTrack || "", { placeholder: "Circuit and layout" });
  track.input.setAttribute("list", datalistId);
  const car = gmInput("Car / class", lastCar || "", { placeholder: "e.g. Porsche 963 (GTP)" });
  const date = gmInput("Date", new Date().toISOString().slice(0, 10), { type: "date" });
  const weather = gmSelect("Conditions", [["dry", "Dry"], ["damp", "Damp"], ["wet", "Wet"], ["night", "Night"], ["mixed", "Mixed"]], "dry", () => {}, { any: null });
  const temps = gmInput("Track / air temp", "", { placeholder: "32 °C / 24 °C" });
  const lapText = element("textarea", "gm-input");
  lapText.rows = 4;
  lapText.placeholder = "One lap per line: lap time, then optional sectors — e.g.\n1:42.315 33.201 38.904 30.210\n1:41.980 33.050 38.812 30.118 *  (a * marks an invalid lap)";
  lapText.setAttribute("aria-label", "Laps");
  const setupSel = gmSelect("Setup", state.setups.map((s) => [s.id, `${s.name} (${s.car})`]), "", () => {});
  const add = element("button", "gm-button is-primary", "Save laps");
  add.type = "submit";
  form.append(sim, track, car, date, weather, temps, setupSel, lapText, add, tracks);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const selects = form.querySelectorAll("select");
    const rows = lapText.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const session = Date.now().toString(36);
    let n = 0;
    for (const line of rows) {
      const parts = line.replace(/,/g, " ").split(/\s+/);
      const ms = gdParseLap(parts[0]);
      if (!ms) continue;
      const sectors = parts.slice(1).map(gdParseLap).filter(Number.isFinite);
      gamesLibPut("laps", { id: `lap:${session}:${n++}`, session, sim: selects[0].value, track: track.input.value.trim().slice(0, 80), car: car.input.value.trim().slice(0, 80), date: date.input.value, conditions: selects[1].value,
        temps: temps.input.value.slice(0, 30), setup: selects[2].value, ms, sectors, invalid: /\*/.test(line), hardware: profile ? { wheel: profile.wheel || "", pedals: profile.pedals || "" } : null });
    }
    if (n) gmSetParams("#games/racing", new URLSearchParams({ combo: `${selects[0].value}|${track.input.value.trim()}|${car.input.value.trim()}` }));
  });
  log.append(form);
  page.append(log);
  if (combos.length) {
    page.append(gmChipRow(combos.map((c) => [`${c.sim}|${c.track}|${c.car}`, `${c.track} · ${c.car}`]), pick, (v) => gmSetParams("#games/racing", new URLSearchParams({ combo: v })), "Track and car"));
    const [s, t, c] = pick.split("|");
    const mine = laps.filter((l) => l.sim === s && l.track === t && l.car === c).sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
    const stats = gdLapStats(mine);
    const head = gmCard(`${t} · ${c}`, { kicker: s });
    if (stats) {
      const row = element("div", "gm-stat-row");
      row.append(gmStat(gdFormatLap(stats.best.ms), "personal best", gmDate(stats.best.date)), gmStat(stats.theoretical ? gdFormatLap(stats.theoretical) : "—", "theoretical best", "best sectors combined"),
        gmStat(gdFormatLap(stats.average), "average"), gmStat(`±${(stats.stdDev / 1000).toFixed(3)} s`, "consistency (std dev)"), gmStat(stats.laps, "valid laps"));
      head.append(row);
      head.append(gmLineChart([{ label: "Lap time", points: mine.filter((l) => !l.invalid).map((l, i) => [i + 1, l.ms / 1000]) }], { yFormat: (v) => `${v.toFixed(1)}s`, describe: `Lap time progression at ${t}` }));
      if (stats.sectorBest.length) {
        const last = mine.filter((l) => !l.invalid && l.sectors?.length).slice(-1)[0];
        head.append(element("h4", "gm-subhead", "Sectors — last valid lap vs your best"), gmBars(stats.sectorBest.map((best, i) => [`S${i + 1}: ${gdFormatLap(last?.sectors?.[i])} (best ${gdFormatLap(best)})`, Math.max(0, ((last?.sectors?.[i] || best) - best) / 1000)]), { format: (v) => `+${v.toFixed(3)}s`, empty: "No sector times." }));
      }
      const sessions = new Map();
      for (const l of mine) { if (!sessions.has(l.session)) sessions.set(l.session, []); sessions.get(l.session).push(l); }
      const t2 = element("table", "gm-table");
      t2.createTHead().insertRow().append(...["Session", "Conditions", "Laps", "Best", "Average", "Consistency", "Setup", ""].map((h) => element("th", "", h)));
      const body = t2.createTBody();
      for (const [sid, list] of [...sessions].reverse()) {
        const st = gdLapStats(list);
        const tr = body.insertRow();
        const del = element("td");
        del.append(gmButton("✕", () => { if (confirm("Delete this session's laps?")) { list.forEach((l) => gamesLibRemove("laps", l.id)); gmRefresh(); } }, "gm-step-btn"));
        tr.append(element("td", "", gmDate(list[0].date)), element("td", "", [list[0].conditions, list[0].temps].filter(Boolean).join(" · ")), element("td", "", String(list.length)),
          element("td", "", st ? gdFormatLap(st.best.ms) : "—"), element("td", "", st ? gdFormatLap(st.average) : "—"), element("td", "", st ? `±${(st.stdDev / 1000).toFixed(3)}s` : "—"),
          element("td", "", state.setups.find((x) => x.id === list[0].setup)?.name || ""), del);
      }
      const wrap = element("div", "gm-table-wrap");
      wrap.append(t2);
      head.append(element("h4", "gm-subhead", "Sessions"), wrap);
    } else head.append(gmEmpty("No valid laps for this combination yet."));
    page.append(head);
    const map = element("div");
    gmTracks().then((circuits) => { const fig = gmTrackMap(circuits, t); if (fig) map.append(fig); });
    page.append(map);
  }
  page.append(gmSetupsCard(params), gmTelemetryCard());
  return page;
};

function gmSetupsCard(params) {
  const card = gmCard("Car setups", { kicker: "Saved setups and a side-by-side diff" });
  const setups = gamesLibGetState().setups;
  const compare = (params.get("compare") || "").split(",").filter(Boolean);
  if (setups.length) {
    const row = element("div", "gm-chip-row");
    for (const s of setups) {
      const chip = gmButton(`${s.name} · ${s.car}`, () => { const next = compare.includes(s.id) ? compare.filter((x) => x !== s.id) : [...compare, s.id].slice(-3); params.set("compare", next.join(",")); gmSetParams("#games/racing", params); }, "gm-chip");
      chip.setAttribute("aria-pressed", String(compare.includes(s.id)));
      row.append(chip);
    }
    card.append(row);
    const chosen = setups.filter((s) => compare.includes(s.id));
    if (chosen.length) {
      const table = element("table", "gm-table is-compare");
      table.createTHead().insertRow().append(element("th", "", ""), ...chosen.map((s) => element("th", "", `${s.name} (${s.sim})`)));
      const body = table.createTBody();
      for (const [k, label] of gmSetupFields) {
        const values = chosen.map((s) => s.values?.[k] || "");
        if (!values.some(Boolean)) continue;
        const tr = body.insertRow();
        tr.className = new Set(values).size > 1 ? "is-diff" : "";
        tr.append(element("th", "", label), ...values.map((v) => element("td", "", v)));
      }
      const wrap = element("div", "gm-table-wrap");
      wrap.append(table);
      card.append(wrap, gmNote("Rows that differ are highlighted."));
    }
  }
  const form = element("form", "gm-form-grid");
  const name = gmInput("Setup name", "", { placeholder: "Quali, race, wet…" });
  const sim = gmSelect("Sim", gmSims.map((s) => [s, s]), "Automobilista 2", () => {}, { any: null });
  const car = gmInput("Car", "");
  const track = gmInput("Track", "");
  const inputs = gmSetupFields.map(([k, label]) => { const f = gmInput(label, ""); f.input.dataset.key = k; return f; });
  const ffb = gmInput("Force feedback / wheel settings", "", { placeholder: "FFB gain, rotation, filters…" });
  const save = element("button", "gm-button", "Save setup");
  save.type = "submit";
  form.append(name, sim, car, track, ...inputs, ffb, save);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.input.value.trim()) return name.input.focus();
    gamesLibPut("setups", { id: `setup:${Date.now().toString(36)}`, name: name.input.value.trim().slice(0, 60), sim: form.querySelector("select").value, car: car.input.value.slice(0, 80), track: track.input.value.slice(0, 80),
      values: Object.fromEntries(inputs.map((f) => [f.input.dataset.key, f.input.value.slice(0, 200)])), ffb: ffb.input.value.slice(0, 300), wheel: gearActiveProfile()?.wheel || "" });
    gmRefresh();
  });
  const details = element("details");
  details.append(element("summary", "", "Add a setup"), form);
  card.append(details);
  return card;
}

function gmTelemetryCard() {
  const card = gmCard("Telemetry overlay", { kicker: "CSV export (speed, throttle, brake, steering vs time or distance)" });
  const files = [];
  const out = element("div");
  const input = element("input");
  input.type = "file";
  input.accept = ".csv,text/csv,.txt";
  input.multiple = true;
  input.setAttribute("aria-label", "Telemetry CSV files");
  input.addEventListener("change", async () => {
    files.length = 0;
    for (const f of [...(input.files || [])].slice(0, 3)) { const t = gdParseTelemetry(await f.text()); if (t) files.push([f.name, t]); }
    if (!files.length) return out.replaceChildren(gmEmpty("No usable columns found. The CSV needs a header with speed and/or throttle columns (time or distance optional)."));
    const xKey = files.every(([, t]) => t.distance) ? "distance" : files.every(([, t]) => t.time) ? "time" : null;
    const x = (t, i) => (xKey ? t[xKey][i] : i);
    const charts = [];
    for (const [key, label, fmt] of [["speed", "Speed", (v) => `${Math.round(v)}`], ["throttle", "Throttle", (v) => v.toFixed(1)], ["brake", "Brake", (v) => v.toFixed(1)], ["steer", "Steering", (v) => v.toFixed(1)]]) {
      if (!files.some(([, t]) => t[key])) continue;
      charts.push(element("h4", "gm-subhead", label), gmLineChart(files.filter(([, t]) => t[key]).map(([name, t]) => ({ label: name, points: t[key].map((v, i) => [x(t, i), v]).filter((_, i) => i % Math.ceil(t[key].length / 600 || 1) === 0) })),
        { height: 150, yFormat: fmt, describe: `${label} trace from ${files.map(([n]) => n).join(" and ")}` }));
    }
    out.replaceChildren(element("p", "gm-muted", `${files.map(([n, t]) => `${n}: ${t.rows} rows`).join(" · ")} · x-axis: ${xKey || "sample"}`), ...charts);
  });
  card.append(input, gmNote("Read in your browser and not saved (telemetry files are large). Export from MoTeC i2, Second Monitor, SimHub or your sim's own logger as CSV."), out);
  return card;
}
