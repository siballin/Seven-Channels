// UFC Statistics Lab (#sports/ufc/stats), rankings (#sports/ufc/rankings[/<division>]), the Championship center
// (#sports/ufc/champions[/<division>]), History (#sports/ufc/history) and Prospect Watch (#sports/ufc/prospects).
// Official rankings and champions come from Wikipedia's mirrors of the UFC's lists; Elo and style scores are labelled
// as Seven Channels' own.

const ufcLabColumns = [
  ["slpm", "SLpM"], ["sapm", "SApM"], ["diff", "Diff./min"], ["strAcc", "Str. Acc."], ["strDef", "Str. Def."], ["kdAvg", "KD/15"], ["kd", "Knockdowns"],
  ["tdAvg", "TD/15"], ["tdAcc", "TD Acc."], ["tdDef", "TD Def."], ["subAvg", "Sub/15"], ["ctrlShare", "Control %"],
  ["finish", "Finish %"], ["koRate", "KO %"], ["subRate", "Sub %"], ["wins", "UFC wins"], ["streak", "Win streak"], ["best", "Best streak"],
  ["titleWins", "Title-fight wins"], ["defenses", "Title defenses"], ["bonuses", "Bonuses"], ["elo", "Elo"],
];
const ufcLabState = { division: "", status: "active", minFights: 5, from: "", to: "", ageMin: "", ageMax: "", country: "", sample: "career", sort: "slpm", dir: -1, x: "slpm", y: "strAcc", shown: 50 };
const ufcScatterPairs = [["slpm", "strAcc", "Striking volume vs accuracy"], ["slpm", "sapm", "Output vs strikes absorbed"], ["tdAvg", "tdAcc", "Takedown frequency vs accuracy"],
  ["age", "winPct", "Age vs win percentage"], ["sos", "finish", "Finish rate vs opponent quality"], ["perYear", "winPct", "Activity vs performance"]];

function ufcLabValue(row, key) {
  return row[key];
}

function ufcLabRows(index, stats, champions, state) {
  const defenses = new Map();
  for (const reigns of Object.values(champions?.lineages || {})) for (const reign of reigns) if (reign.id) defenses.set(reign.id, (defenses.get(reign.id) || 0) + (reign.defenses || 0));
  const num = (v) => (v === "" || v == null ? null : Number(v));
  return index.list.filter((f) => {
    const age = ufcAge(f.dob);
    return (!state.division || f.div === state.division) && (state.status !== "active" || f.act) && f.nf >= Number(state.minFights || 0)
      && (!state.from || String(f.last) >= state.from) && (!state.to || String(f.first) <= state.to) && (!state.country || f.cc === state.country)
      && (num(state.ageMin) === null || (age ?? -1) >= num(state.ageMin)) && (num(state.ageMax) === null || (age ?? 999) <= num(state.ageMax));
  }).map((f) => {
    const s = stats.fighters?.[f.id] || {};
    const rates = state.sample === "l5" ? (s.l5 || {}) : s;
    const wins = f.rec[0];
    const years = f.first && f.last ? Math.max(0.5, (Date.parse(f.last) - Date.parse(f.first)) / (365.25 * 86400000)) : null;
    return { f, slpm: rates.slpm ?? null, sapm: rates.sapm ?? null, diff: rates.diff ?? null, strAcc: rates.strAcc ?? null, strDef: rates.strDef ?? null, kdAvg: rates.kdAvg ?? null,
      kd: s.kd ?? null, tdAvg: rates.tdAvg ?? null, tdAcc: rates.tdAcc ?? null, tdDef: rates.tdDef ?? null, subAvg: rates.subAvg ?? null, ctrlShare: rates.ctrlShare ?? null,
      finish: wins ? ((f.wm.KO || 0) + (f.wm.SUB || 0)) / wins : null, koRate: wins ? (f.wm.KO || 0) / wins : null, subRate: wins ? (f.wm.SUB || 0) / wins : null,
      wins, streak: f.streak, best: f.best, titleWins: f.tw, defenses: defenses.get(f.id) || 0, bonuses: f.bonus ? f.bonus.fotn + f.bonus.potn : 0, elo: f.elo,
      age: ufcAge(f.dob), winPct: wins + f.rec[1] ? wins / (wins + f.rec[1]) : null, sos: f.sos, perYear: years && f.nf >= 3 ? f.nf / years : null };
  });
}

function ufcLabFormat(key, value) {
  if (value == null || !Number.isFinite(value)) return "–";
  if (UFC_STATS[key]) return UFC_STATS[key].fmt(value);
  if (["finish", "koRate", "subRate", "winPct"].includes(key)) return `${Math.round(value * 100)}%`;
  if (key === "perYear") return value.toFixed(1);
  return String(Math.round(value));
}

async function ufcStatsLab(body) {
  const [index, stats, champions, history] = await Promise.all([ufcIndex(), ufcStats(), ufcChampions().catch(() => ({})), ufcHistory().catch(() => ({}))]);
  const state = ufcLabState;
  const controls = element("div", "ufc-controls is-wrap");
  const field = (label, node) => { const wrap = element("label", "ufc-field"); wrap.append(element("span", "", label), node); return wrap; };
  const select = (key, options, onChange = draw) => {
    const node = document.createElement("select");
    options.forEach(([value, text]) => { const option = element("option", "", text); option.value = value; node.append(option); });
    node.value = String(state[key]);
    node.addEventListener("change", () => { state[key] = node.value; state.shown = 50; onChange(); });
    return node;
  };
  const input = (key, type, placeholder = "") => {
    const node = document.createElement("input");
    node.type = type;
    node.placeholder = placeholder;
    node.value = state[key];
    node.addEventListener("change", () => { state[key] = node.value; state.shown = 50; draw(); });
    return node;
  };
  const countries = [...new Set(index.list.map((f) => f.cc).filter(Boolean))].sort();
  controls.append(field("Weight class", select("division", [["", "All divisions"], ...index.data.divisions.map((d) => [d, d])])),
    field("Fighters", select("status", [["active", "Active"], ["all", "All-time"]])), field("Min. UFC fights", select("minFights", [1, 3, 5, 8, 10, 15].map((n) => [String(n), `${n}+`]))),
    field("Sample", select("sample", [["career", "Career"], ["l5", "Last 5 fights"]])), field("Fought after", input("from", "date")), field("Debuted before", input("to", "date")),
    field("Age from", input("ageMin", "number")), field("Age to", input("ageMax", "number")), field("Country", select("country", [["", "Any country"], ...countries.map((c) => [c, c])])));
  const save = element("button", "ufc-button is-small", "Save these filters");
  save.type = "button";
  save.addEventListener("click", () => {
    const name = [state.division || "All divisions", state.status === "active" ? "active" : "all-time", `${state.minFights}+ fights`, state.sample === "l5" ? "last 5" : ""].filter(Boolean).join(", ");
    ufcPut("filters", { id: `lab-${Date.now()}`, name, filter: { ...state } });
    save.textContent = "Saved to My UFC";
  });
  const saved = ufcGetState().filters;
  if (saved.length) {
    controls.append(field("Saved filters", (() => {
      const node = document.createElement("select");
      node.append(element("option", "", "Load a saved filter…"));
      saved.forEach((item) => { const option = element("option", "", item.name); option.value = item.id; node.append(option); });
      node.addEventListener("change", () => { const item = saved.find((s) => s.id === node.value); if (item) { Object.assign(state, item.filter); ufcStatsLab(body); } });
      return node;
    })()));
  }
  controls.append(save);
  const table = element("div", "ufc-table-wrap");
  const count = element("p", "ufc-note");
  const more = element("button", "ufc-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { state.shown += 50; draw(); });
  const distBox = ufcSection("Distribution", { kicker: "" });
  const scatterBox = ufcSection("Scatterplot");
  const analyticsBox = ufcSection("Physical edges and outcomes", { kicker: "All decided UFC fights" });
  body.replaceChildren(element("h3", "ufc-page-title", "Statistics Lab"), controls, count, table, more, element("div", "ufc-two is-lab"), analyticsBox,
    ufcNote("Career statistics follow UFC Stats’ definitions. Title defenses come from Wikipedia’s championship lineages; bonuses from Wikipedia event pages (coverage grows as event pages are read). Click a column to sort."));
  body.querySelector(".is-lab").append(distBox, scatterBox);
  for (const key of ["reach", "age", "layoff"]) {
    const rows = history.analytics?.[key] || [];
    if (!rows.length) continue;
    const title = { reach: "Longer reach wins…", age: "Younger fighter wins…", layoff: "Win rate by days since the previous UFC fight" }[key];
    analyticsBox.append(element("h5", "", title));
    const max = Math.max(...rows.map((r) => r.winRate));
    rows.forEach((r) => {
      const line = element("div", "ufc-style-row");
      const bar = element("i");
      bar.style.setProperty("--p", `${(r.winRate / Math.max(max, 0.7)) * 100}%`);
      line.append(element("span", "", r.bucket), bar, element("b", "", `${Math.round(r.winRate * 100)}%`), element("small", "", `${r.n.toLocaleString()} fights`));
      analyticsBox.append(line);
    });
  }
  function draw() {
    const rows = ufcLabRows(index, stats, champions, state);
    const key = state.sort;
    rows.sort((a, b) => {
      const va = ufcLabValue(a, key);
      const vb = ufcLabValue(b, key);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va - vb) * state.dir;
    });
    count.textContent = `${rows.length.toLocaleString()} fighters match`;
    const t = element("table", "ufc-table ufc-lab-table");
    const head = element("tr");
    head.append(element("th", "", "#"), element("th", "", "Fighter"));
    for (const [col, label] of ufcLabColumns) {
      const th = element("th");
      const button = element("button", col === key ? "is-sorted" : "", `${label}${col === key ? (state.dir < 0 ? " ▼" : " ▲") : ""}`);
      button.type = "button";
      button.setAttribute("aria-label", `Sort by ${label}`);
      button.addEventListener("click", () => { if (state.sort === col) state.dir *= -1; else { state.sort = col; state.dir = UFC_STATS[col]?.better === "low" ? 1 : -1; } draw(); });
      th.append(button);
      if (col === key) th.setAttribute("aria-sort", state.dir < 0 ? "descending" : "ascending");
      head.append(th);
    }
    t.append(head);
    rows.slice(0, state.shown).forEach((row, i) => {
      const tr = element("tr");
      const name = element("td", "ufc-td-name");
      name.append(ufcPortrait(row.f, { size: "xs" }), ufcFighterLink(row.f));
      tr.append(element("td", "", String(i + 1)), name);
      for (const [col] of ufcLabColumns) tr.append(element("td", col === key ? "is-sorted" : "", ufcLabFormat(col, ufcLabValue(row, col))));
      t.append(tr);
    });
    table.replaceChildren(t);
    more.hidden = rows.length <= state.shown;
    // Distribution of the sorted column with the leader marked.
    const values = rows.map((r) => ufcLabValue(r, key)).filter(Number.isFinite);
    distBox.querySelector(".ufc-kicker")?.remove();
    distBox.querySelectorAll(".ufc-chart, .ufc-note").forEach((node) => node.remove());
    const leader = rows.find((r) => Number.isFinite(ufcLabValue(r, key)));
    distBox.append(ufcHistogram(values, { marker: leader ? ufcLabValue(leader, key) : null, label: `Distribution of ${key}`, format: (v) => ufcLabFormat(key, v) }));
    if (leader) distBox.append(ufcNote(`${(ufcLabColumns.find(([c]) => c === key) || [, key])[1]} across ${values.length} fighters; the line marks ${leader.f.n} (${ufcLabFormat(key, ufcLabValue(leader, key))}, ${ufcPercentile(ufcLabValue(leader, key), values)}th percentile).`));
    // Scatter.
    scatterBox.querySelectorAll(".ufc-chart, .ufc-seg, .ufc-note").forEach((node) => node.remove());
    const pairBar = element("div", "ufc-seg is-wrap");
    ufcScatterPairs.forEach(([x, y, label]) => {
      const button = element("button", "", label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(state.x === x && state.y === y));
      button.addEventListener("click", () => { state.x = x; state.y = y; draw(); });
      pairBar.append(button);
    });
    const labels = { age: "Age", winPct: "UFC win %", sos: "Avg. opponent Elo", finish: "Finish rate", perYear: "UFC fights per year" };
    const name = (k) => labels[k] || UFC_STATS[k]?.label || k;
    const points = rows.map((r) => ({ x: ufcLabValue(r, state.x), y: ufcLabValue(r, state.y), label: r.f.n, href: ufcHref(`fighter/${r.f.id}`), cls: r.f.g === "W" ? "is-blue" : "is-red" }));
    scatterBox.append(pairBar, ufcScatter(points, { xLabel: name(state.x), yLabel: name(state.y), format: (v) => ufcLabFormat(state.y, v), formatX: (v) => ufcLabFormat(state.x, v) }),
      ufcNote("Each dot is a fighter matching the filters (red: men, blue: women). Click a dot to open the profile."));
  }
  draw();
}

// ---------- rankings ----------

async function ufcRankingsView(body, param) {
  const [index, rankings, history] = await Promise.all([ufcIndex(), ufcRankings(), ufcLoad("data/ufc/rankings-history.json").catch(() => ({ snapshots: [] }))]);
  const divisions = Object.keys(rankings.divisions || {});
  const custom = decodeURIComponent(param || "") === "elo";
  const current = custom ? "elo" : divisions.includes(decodeURIComponent(param || "")) ? decodeURIComponent(param) : divisions[0];
  const pills = element("nav", "ufc-pills");
  for (const division of divisions) pills.append(ufcA(`rankings/${encodeURIComponent(division)}`, division.replace("Pound-for-Pound", "P4P"), division === current ? "is-active" : ""));
  pills.append(ufcA("rankings/elo", "Seven Channels Elo", current === "elo" ? "is-active is-custom" : "is-custom"));
  const parts = [element("h3", "ufc-page-title", "Rankings"), pills];
  if (current === "elo") {
    const box = ufcSection("Seven Channels Elo: top active fighters by division", { kicker: "Custom rating, not the official UFC rankings" });
    for (const division of index.data.divisions) {
      const top = index.list.filter((f) => f.act && f.div === division).sort((a, b) => b.elo - a.elo).slice(0, 5);
      if (!top.length) continue;
      box.append(element("h5", "ufc-seg", division));
      const list = element("ol", "ufc-rank-list");
      top.forEach((f, i) => { const li = element("li"); li.append(element("b", "ufc-rank-num", String(i + 1)), ufcPortrait(f, { size: "sm" }), ufcFighterLink(f), element("small", "", `Elo ${f.elo} · ${ufcRecordText(f.rec)}`)); list.append(li); });
      box.append(list);
    }
    body.replaceChildren(...parts, box);
    return;
  }
  const rows = rankings.divisions[current] || [];
  const previous = rankings.previous?.[current] || null;
  const champion = rows.find((row) => row.rank === 0);
  if (champion) {
    const fighter = index.byId.get(champion.id);
    const banner = element("header", "ufc-champ-banner");
    banner.append(ufcPortrait(fighter || { n: champion.name }, { size: "xl", stance: true }));
    const info = element("div");
    info.append(ufcBelt(`${current} champion`), element("span", "ufc-kicker", `${current} champion`), fighter ? ufcFighterLink(fighter, champion.name, "ufc-champ-name") : element("strong", "ufc-champ-name", champion.name),
      element("p", "", [champion.record ? `Pro record ${champion.record}` : "", champion.country].filter(Boolean).join(" · ")));
    banner.append(info);
    parts.push(banner);
  }
  const box = ufcSection(current, { kicker: `Official UFC rankings (via Wikipedia)${rankings.previousDate ? ` · movement since ${ufcDate(rankings.previousDate)}` : ""}` });
  const { card } = await ufcCurrentCard().catch(() => ({ card: null }));
  const booked = new Map();
  for (const bout of card?.segments.flatMap((s) => s.bouts) || []) {
    bout.fighters.forEach((p, i) => { const f = ufcMatch(p, index); if (f) booked.set(f.id, { opponent: bout.fighters[1 - i].name, date: bout.date }); });
  }
  const table = element("table", "ufc-table ufc-rank-table");
  const head = element("tr");
  ["#", "Move", "Fighter", "Record", "Form", "Last fight", "Days out", "Next fight"].forEach((h) => head.append(element("th", "", h)));
  table.append(head);
  for (const row of rows) {
    const fighter = index.byId.get(row.id);
    const before = previous ? previous.indexOf(row.name) : -1;
    const now = rows.indexOf(row);
    const move = !previous ? "" : before < 0 ? "New" : before > now ? `▲${before - now}` : before < now ? `▼${now - before}` : "–";
    const tr = element("tr", row.rank === 0 ? "is-champ" : "");
    const name = element("td", "ufc-td-name");
    name.append(ufcPortrait(fighter || { n: row.name }, { size: "xs" }), fighter ? ufcFighterLink(fighter, row.name) : element("span", "", row.name));
    const form = element("td");
    form.append(ufcFormStrip((fighter?.form || "").slice(-5)));
    const next = booked.get(row.id);
    tr.append(element("td", "ufc-rank-num", row.rank === 0 ? "C" : String(row.rank)), element("td", `ufc-move ${move.startsWith("▲") ? "is-up" : move.startsWith("▼") ? "is-down" : ""}`, move), name,
      element("td", "", row.record || (fighter ? ufcRecordText(fighter.rec) : "")), form, element("td", "", fighter ? ufcDate(fighter.last) : ""),
      element("td", "", fighter ? String(ufcDaysSince(fighter.last) ?? "") : ""), element("td", "", next ? `vs ${next.opponent} · ${ufcDate(next.date)}` : "–"));
    table.append(tr);
  }
  const wrap = element("div", "ufc-table-wrap");
  wrap.append(table);
  box.append(wrap, ufcNote(`Records are pro records from Wikipedia; form and last fight are UFC fights. Movement compares with the previous snapshot this site saved (${(history.snapshots || []).length} so far); snapshots began when the hub launched, so there’s no history before that.`));
  // Ranking progression for fighters still ranked, from saved snapshots.
  if ((history.snapshots || []).length >= 2) {
    const prog = ufcSection("Ranking progression", { kicker: "Positions in saved snapshots" });
    const top = rows.slice(0, 6).map((r) => r.name);
    const labels = history.snapshots.map((s) => s.date.slice(5));
    prog.append(ufcLineChart(top.map((name, i) => ({ name, values: history.snapshots.map((s) => { const p = (s.divisions[current] || []).indexOf(name); return p < 0 ? null : -p; }), cls: `is-c${i}` })), labels, { label: "Ranking progression", format: (v) => String(-Math.round(v)) }));
    parts.push(box, prog);
  } else parts.push(box);
  body.replaceChildren(...parts);
}

// ---------- champions ----------

function ufcParseWikiDate(text) {
  const time = Date.parse(String(text || "").replace(/(\d+)(st|nd|rd|th)/, "$1"));
  return Number.isFinite(time) ? time : null;
}

async function ufcChampionsView(body, param) {
  const [index, champions] = await Promise.all([ufcIndex(), ufcChampions()]);
  const lineages = champions.lineages || {};
  const parts = [element("h3", "ufc-page-title", "Championship center")];
  const grid = element("div", "ufc-champ-grid");
  for (const champ of champions.current || []) {
    const fighter = index.byId.get(champ.id);
    const card = element("a", "ufc-champ-card");
    card.href = ufcHref(`champions/${encodeURIComponent(champ.division)}`);
    const since = ufcParseWikiDate(champ.since);
    card.append(ufcBelt(`${champ.division} champion`), ufcPortrait(fighter || { n: champ.name }, { size: "lg", stance: true }), element("span", "ufc-kicker", champ.division), element("strong", "", champ.name),
      element("small", "", `${champ.defenses ?? 0} defense${champ.defenses === 1 ? "" : "s"}${since ? ` · ${Math.floor((Date.now() - since) / 86400000)} days as champion` : ""}`));
    grid.append(card);
  }
  parts.push(grid);
  // Records across divisions.
  const reigns = Object.entries(lineages).flatMap(([division, list]) => list.filter((r) => !r.interim).map((r) => ({ ...r, division })));
  const records = element("div", "ufc-two");
  const longest = ufcSection("Longest title reigns");
  reigns.filter((r) => r.days).sort((a, b) => b.days - a.days).slice(0, 8).forEach((r) => { const p = element("p", "ufc-record-row"); p.append(element("b", "", `${r.days.toLocaleString()} days`), ` ${r.champion} · ${r.division}`); longest.append(p); });
  const defenses = ufcSection("Most consecutive title defenses");
  reigns.sort((a, b) => b.defenses - a.defenses).slice(0, 8).forEach((r) => { const p = element("p", "ufc-record-row"); p.append(element("b", "", `${r.defenses}`), ` ${r.champion} · ${r.division} (${r.date})`); defenses.append(p); });
  records.append(longest, defenses);
  parts.push(records);
  const doubles = new Map();
  for (const r of reigns) if (r.id) doubles.set(r.id, new Set([...(doubles.get(r.id) || []), r.division]));
  const multi = [...doubles].filter(([, set]) => set.size >= 2);
  if (multi.length) {
    const box = ufcSection("Two-division champions", { kicker: "Undisputed reigns in more than one division" });
    multi.forEach(([id, set]) => { const f = index.byId.get(id); const row = element("div", "ufc-person-row"); row.append(ufcPortrait(f, { size: "sm" }), ufcFighterLink(f), element("small", "", [...set].join(" · "))); box.append(row); });
    parts.push(box);
  }
  // Lineage timelines.
  const division = decodeURIComponent(param || "") || Object.keys(lineages)[0];
  const pills = element("nav", "ufc-pills");
  Object.keys(lineages).forEach((d) => pills.append(ufcA(`champions/${encodeURIComponent(d)}`, d, d === division ? "is-active" : "")));
  const timeline = ufcSection(`${division} championship lineage`, { kicker: "From the first title to today (Wikipedia)" });
  const list = lineages[division] || [];
  const starts = list.map((r) => ufcParseWikiDate(r.date)).filter(Number.isFinite);
  const t0 = Math.min(...starts);
  const t1 = Date.now();
  const track = element("div", "ufc-lineage");
  for (const reign of list) {
    const start = ufcParseWikiDate(reign.date);
    if (!start) continue;
    const end = reign.days ? start + reign.days * 86400000 : t1;
    const row = element("div", `ufc-reign${reign.interim ? " is-interim" : ""}`);
    const bar = element("i");
    bar.style.left = `${((start - t0) / (t1 - t0)) * 100}%`;
    bar.style.width = `${Math.max(0.6, ((end - start) / (t1 - t0)) * 100)}%`;
    bar.title = `${reign.champion}: ${reign.date}, ${reign.days ? `${reign.days} days` : "current"}, ${reign.defenses} defenses`;
    const fighter = index.byId.get(reign.id);
    const label = element("div", "ufc-reign-label");
    label.append(element("span", "ufc-reign-no", reign.interim ? "Interim" : `#${reign.number}`), fighter ? ufcFighterLink(fighter, reign.champion) : element("span", "", reign.champion),
      element("small", "", `${reign.date} · ${reign.days ? `${reign.days} days` : "current"} · ${reign.defenses} defense${reign.defenses === 1 ? "" : "s"}${reign.opponent ? ` · won vs ${reign.opponent}` : ""}`));
    const lane = element("div", "ufc-reign-lane");
    lane.append(bar);
    row.append(label, lane);
    if (reign.notes?.length) row.title = reign.notes.join(" ");
    track.append(row);
    if (reign.defenseList?.length) {
      const defs = element("details", "ufc-reign-defs");
      defs.append(element("summary", "", `${reign.defenseList.length} title defense${reign.defenseList.length === 1 ? "" : "s"}`));
      reign.defenseList.forEach((d) => defs.append(element("p", "", d)));
      track.append(defs);
    }
  }
  const axis = element("div", "ufc-lineage-axis");
  axis.append(element("small", "", new Date(t0).getFullYear().toString()), element("small", "", "Today"));
  timeline.append(track, axis, ufcNote("Interim reigns are lighter. Hover a bar for dates; vacancies and strippings are in each reign’s notes."));
  parts.push(pills, timeline);
  body.replaceChildren(...parts);
}

// ---------- history ----------

async function ufcHistoryView(body) {
  const [index, history, events] = await Promise.all([ufcIndex(), ufcHistory(), ufcEvents()]);
  const parts = [element("h3", "ufc-page-title", "UFC history")];
  // On this day.
  const today = new Date();
  const md = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const onDay = (events.events || []).filter((e) => String(e.date).slice(5) === md);
  const otd = ufcSection("On this day in UFC history", { kicker: today.toLocaleDateString(undefined, { month: "long", day: "numeric" }) });
  if (!onDay.length) otd.append(ufcNote("No UFC events took place on this date."));
  onDay.forEach((e) => {
    const a = index.byId.get(e.main?.a);
    const b = index.byId.get(e.main?.b);
    const winner = e.main?.ra === "W" ? a : e.main?.ra === "L" ? b : null;
    const row = element("a", "ufc-event-row");
    row.href = ufcHref(`event/${e.id}`);
    const faces = element("span", "ufc-mini-faces");
    faces.append(ufcPortrait(a, { size: "sm" }), ufcPortrait(b, { size: "sm" }));
    const text = element("span", "ufc-event-text");
    text.append(element("strong", "", `${e.date.slice(0, 4)} · ${e.name}`), element("small", "", winner ? `${winner.n} beat ${(winner === a ? b : a)?.n || ""} by ${e.main.l}` : e.main?.l || ""));
    row.append(faces, text);
    otd.append(row);
  });
  parts.push(otd);
  // Year by year.
  const years = history.years || [];
  const yearBox = ufcSection("Year by year", { kicker: "UFC fights by method" });
  yearBox.append(ufcLineChart([{ name: "KO/TKO", values: years.map((y) => y.KO), cls: "is-ko" }, { name: "Submission", values: years.map((y) => y.SUB), cls: "is-sub" }, { name: "Decision", values: years.map((y) => y.DEC), cls: "is-dec" }],
    years.map((y) => String(y.year)), { label: "Fights per year by method" }));
  const yearSelect = document.createElement("select");
  yearSelect.setAttribute("aria-label", "Year");
  [...years].reverse().forEach((y) => { const option = element("option", "", String(y.year)); option.value = String(y.year); yearSelect.append(option); });
  const yearDetail = element("div", "ufc-year-detail");
  const drawYear = () => {
    const y = years.find((row) => String(row.year) === yearSelect.value);
    if (!y) return;
    const list = (events.events || []).filter((e) => String(e.date).startsWith(yearSelect.value));
    yearDetail.replaceChildren(element("p", "", `${y.events} events · ${y.fights} fights · finish rate ${Math.round((y.finishRate || 0) * 100)}% · ${y.titleFights} title fights`));
    const grid = element("div", "ufc-event-grid");
    list.slice(0, 60).forEach((e) => grid.append(ufcEventCard(e)));
    yearDetail.append(grid);
  };
  yearSelect.addEventListener("change", drawYear);
  yearBox.append(element("h5", "", "Explore a year"), yearSelect, yearDetail);
  parts.push(yearBox);
  drawYear();
  // Records.
  const records = element("div", "ufc-bento is-records");
  const list = (title, rows, fmt) => {
    const box = ufcSection(title);
    rows.slice(0, 10).forEach((row, i) => {
      const fighter = index.byId.get(row.fighter || row.winner);
      const line = element("div", "ufc-person-row");
      line.append(element("b", "ufc-rank-num", String(i + 1)), ufcPortrait(fighter, { size: "xs" }), ufcFighterLink(fighter), element("small", "", fmt(row)));
      box.append(line);
    });
    records.append(box);
  };
  const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  list("Fastest knockouts", history.fastestKO || [], (r) => `${time(r.seconds)} · ${r.detail || "KO/TKO"} · ${r.date.slice(0, 4)}`);
  list("Fastest submissions", history.fastestSub || [], (r) => `${time(r.seconds)} · ${r.detail || "Submission"} · ${r.date.slice(0, 4)}`);
  list("Most UFC wins", history.mostWins || [], (r) => `${r.value} wins`);
  list("Longest win streaks", history.longestStreak || [], (r) => `${r.value} straight`);
  list("Most finishes", history.mostFinishes || [], (r) => `${r.value} finishes`);
  list("Most title-fight wins", history.mostTitleWins || [], (r) => `${r.value} wins in title fights`);
  if (history.bonusLeaders?.length) list("Most bonuses (where recorded)", history.bonusLeaders, (r) => `${r.fotn} FOTN · ${r.potn} performance`);
  parts.push(records);
  // Attendance, rivalries, Hall of Fame.
  const two = element("div", "ufc-two");
  const crowd = ufcSection("Biggest crowds", { kicker: "Attendance (Wikipedia)" });
  (history.attendance || []).slice(0, 10).forEach((row) => { const line = element("p", "ufc-record-row"); line.append(element("b", "", row.attendance.toLocaleString()), " ", ufcA(`event/${row.event}`, row.name), element("small", "", ` · ${row.date.slice(0, 4)}`)); crowd.append(line); });
  const rivals = ufcSection("Rivalries", { kicker: "Fighters who met two or more times" });
  (history.rivalries || []).slice(0, 12).forEach((row) => {
    const [a, b] = row.fighters.map((id) => index.byId.get(id));
    const line = element("div", "ufc-person-row");
    line.append(ufcPortrait(a, { size: "xs" }), ufcFighterLink(a), element("span", "", " vs "), ufcFighterLink(b), element("small", "", `${row.fights.length} fights`), a && b ? ufcA(`analyzer/${a.id}-vs-${b.id}`, "Compare", "ufc-link-small") : "");
    rivals.append(line);
  });
  two.append(crowd, rivals);
  parts.push(two);
  const hof = ufcSection("UFC Hall of Fame", { kicker: "Wikipedia" });
  const wings = new Map();
  for (const row of history.hallOfFame || []) wings.set(row.wing, [...(wings.get(row.wing) || []), row]);
  for (const [wing, rows] of wings) {
    hof.append(element("h5", "ufc-seg", wing));
    const grid = element("div", "ufc-hof");
    rows.forEach((row) => {
      const fighter = index.byId.get(row.id);
      const card = element("div", "ufc-hof-item");
      card.append(ufcPortrait(fighter || { n: row.name }, { size: "sm" }), fighter ? ufcFighterLink(fighter, row.name) : element("strong", "", row.name), element("small", "", [row.year, row.note].filter(Boolean).join(" · ")));
      grid.append(card);
    });
    hof.append(grid);
  }
  parts.push(hof);
  body.replaceChildren(...parts);
}

// ---------- prospects ----------

async function ufcProspectsView(body) {
  const [index, wiki] = await Promise.all([ufcIndex(), ufcLoad("data/ufc/wiki.json").catch(() => ({}))]);
  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const lists = [
    ["Undefeated in the UFC", (f) => f.act && f.nf >= 2 && f.rec[1] === 0 && f.rec[0] >= 2, "Active, two or more UFC fights, no UFC losses"],
    ["Recent UFC debuts", (f) => String(f.first) >= yearAgo, "First UFC fight in the last 12 months"],
    ["Young prospects", (f) => f.act && (ufcAge(f.dob) ?? 99) <= 26 && f.nf >= 1, "Active fighters aged 26 or under"],
    ["Win streaks", (f) => f.act && f.streak >= 3 && !f.rank, "Unranked fighters on three-plus UFC win streaks"],
    ["Emerging contenders", (f) => f.act && !f.rank && !f.champ && f.nf >= 3 && f.elo >= 1580, "Unranked fighters with a Seven Channels Elo of 1580+"],
  ];
  let sort = "elo";
  const sortBar = element("div", "ufc-seg");
  const area = element("div", "ufc-bento is-prospects");
  const sorters = { elo: (a, b) => b.elo - a.elo, age: (a, b) => String(b.dob || "0").localeCompare(String(a.dob || "0")), record: (a, b) => (b.rec[0] - b.rec[1]) - (a.rec[0] - a.rec[1]),
    finish: (a, b) => (((b.wm.KO || 0) + (b.wm.SUB || 0)) / (b.rec[0] || 1)) - (((a.wm.KO || 0) + (a.wm.SUB || 0)) / (a.rec[0] || 1)), schedule: (a, b) => (b.sos || 0) - (a.sos || 0) };
  for (const [id, label] of [["elo", "Recent performance (Elo)"], ["age", "Youngest"], ["record", "Record"], ["finish", "Finish rate"], ["schedule", "Level of competition"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.sort = id;
    button.addEventListener("click", () => { sort = id; draw(); });
    sortBar.append(button);
  }
  const draw = () => {
    sortBar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === sort)));
    area.replaceChildren();
    for (const [title, test, note] of lists) {
      const rows = index.list.filter(test).sort(sorters[sort]).slice(0, 10);
      const box = ufcSection(title, { kicker: note });
      if (!rows.length) box.append(ufcNote("Nobody fits right now."));
      rows.forEach((f) => {
        const row = element("div", "ufc-person-row");
        const finish = f.rec[0] ? Math.round((((f.wm.KO || 0) + (f.wm.SUB || 0)) / f.rec[0]) * 100) : 0;
        row.append(ufcPortrait(f, { size: "sm" }), ufcFighterLink(f), element("small", "", `${ufcRecordText(f.rec)} UFC · ${f.div} · age ${ufcAge(f.dob) ?? "?"} · ${finish}% finishes · Elo ${f.elo} · opp. ${f.sos ?? "–"}`),
          ufcA(`fighter/${f.id}`, "Timeline", "ufc-link-small"));
        box.append(row);
      });
      area.append(box);
    }
    const dwcs = (wiki.dwcs || []).length;
    if (!dwcs) area.append(ufcNote("Dana White’s Contender Series alumni aren’t listed: no reliable free list is wired up yet."));
  };
  body.replaceChildren(element("h3", "ufc-page-title", "Prospect watch"), sortBar, area, ufcNote("Each fighter’s profile has their development timeline (Elo and record over time). Level of competition = average opponent Elo."));
  draw();
}
