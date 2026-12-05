// UFC fighters (lazy): the searchable directory (#sports/ufc/fighters) and fighter profiles (#sports/ufc/fighter/<id>)
// with career statistics, charts, the full UFC fight log, film-study breakdowns and Seven Channels style scores.
// Also the small SVG chart set the other UFC views use (line, donut, radar, histogram, scatter).

// ---------- charts ----------

const ufcSvgNs = "http://www.w3.org/2000/svg";
function ufcSvg(tag, attrs = {}, text) {
  const node = document.createElementNS(ufcSvgNs, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Line chart: series [{ name, values, cls }] over shared labels. */
function ufcLineChart(series, labels, { height = 180, label = "Chart", format = (v) => String(Math.round(v)), reference = null } = {}) {
  const width = 640;
  const pad = { t: 12, r: 12, b: 24, l: 40 };
  const values = series.flatMap((s) => s.values).filter(Number.isFinite);
  const wrap = element("div", "ufc-chart");
  if (labels.length < 2 || !values.length) { wrap.append(ufcNote("Not enough fights to draw this chart.")); return wrap; }
  let min = Math.min(...values, reference ?? Infinity);
  let max = Math.max(...values, reference ?? -Infinity);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  min -= span * 0.08;
  max += span * 0.08;
  const x = (i) => pad.l + (i * (width - pad.l - pad.r)) / (labels.length - 1);
  const y = (v) => pad.t + ((max - v) * (height - pad.t - pad.b)) / (max - min);
  const svg = ufcSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "ufc-svg", role: "img", "aria-label": label, preserveAspectRatio: "none" });
  for (const v of [min + (max - min) * 0.15, (min + max) / 2, max - (max - min) * 0.15]) {
    svg.append(ufcSvg("line", { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), class: "ufc-grid" }), ufcSvg("text", { x: pad.l - 6, y: y(v) + 3, "text-anchor": "end", class: "ufc-axis" }, format(v)));
  }
  if (reference !== null) svg.append(ufcSvg("line", { x1: pad.l, x2: width - pad.r, y1: y(reference), y2: y(reference), class: "ufc-ref" }));
  const step = Math.max(1, Math.ceil(labels.length / 6));
  labels.forEach((text, i) => { if (i % step === 0 || i === labels.length - 1) svg.append(ufcSvg("text", { x: x(i), y: height - 6, "text-anchor": "middle", class: "ufc-axis" }, text)); });
  for (const s of series) {
    const points = s.values.map((v, i) => (Number.isFinite(v) ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : null)).filter(Boolean);
    if (s.area && points.length > 1) svg.append(ufcSvg("polygon", { points: `${pad.l},${height - pad.b} ${points.join(" ")} ${x(s.values.length - 1)},${height - pad.b}`, class: `ufc-area ${s.cls || ""}` }));
    svg.append(ufcSvg("polyline", { points: points.join(" "), class: `ufc-line ${s.cls || ""}` }));
    s.values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const dot = ufcSvg("circle", { cx: x(i), cy: y(v), r: s.dots === false ? 0 : 3, class: `ufc-dot ${s.cls || ""}` });
      dot.append(ufcSvg("title", {}, `${labels[i]} · ${s.name}: ${format(v)}`));
      svg.append(dot);
    });
  }
  wrap.append(svg);
  if (series.length > 1) {
    const legend = element("div", "ufc-legend");
    series.forEach((s) => legend.append(element("span", `ufc-legend-item ${s.cls || ""}`, s.name)));
    wrap.append(legend);
  }
  return wrap;
}

function ufcDonut(segments, { center = "", sub = "", label = "Share" } = {}) {
  const wrap = element("div", "ufc-donut");
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const r = 44;
  const c = 2 * Math.PI * r;
  const svg = ufcSvg("svg", { viewBox: "0 0 120 120", class: "ufc-donut-svg", role: "img", "aria-label": `${label}: ${segments.map((s) => `${s.label} ${s.value}`).join(", ")}` });
  svg.append(ufcSvg("circle", { cx: 60, cy: 60, r, class: "ufc-donut-track" }));
  let offset = 0;
  for (const s of segments) {
    if (!total || s.value <= 0) continue;
    const length = (s.value / total) * c;
    svg.append(ufcSvg("circle", { cx: 60, cy: 60, r, class: `ufc-donut-seg ${s.cls || ""}`, "stroke-dasharray": `${length} ${c - length}`, "stroke-dashoffset": -offset, transform: "rotate(-90 60 60)" }));
    offset += length;
  }
  svg.append(ufcSvg("text", { x: 60, y: 60, "text-anchor": "middle", class: "ufc-donut-center" }, center), ufcSvg("text", { x: 60, y: 76, "text-anchor": "middle", class: "ufc-axis" }, sub));
  const legend = element("ul", "ufc-donut-legend");
  segments.forEach((s) => { const li = element("li", s.cls || ""); li.append(element("i"), element("span", "", s.label), element("b", "", total ? `${s.value} · ${Math.round((s.value / total) * 100)}%` : "–")); legend.append(li); });
  wrap.append(svg, legend);
  return wrap;
}

/** Radar of percentiles (0-100) for one or two fighters: axes [{ label, a, b }]. */
function ufcRadar(axes, names = []) {
  const size = 300;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 108;
  const svg = ufcSvg("svg", { viewBox: `-70 -10 ${size + 140} ${size + 20}`, class: "ufc-radar", role: "img", "aria-label": `Percentile radar: ${axes.map((a) => `${a.label} ${a.a ?? "–"}${a.b != null ? ` vs ${a.b}` : ""}`).join(", ")}` });
  const point = (i, value) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [cx + Math.cos(angle) * radius * (value / 100), cy + Math.sin(angle) * radius * (value / 100)];
  };
  for (const ring of [25, 50, 75, 100]) {
    svg.append(ufcSvg("polygon", { points: axes.map((_, i) => point(i, ring).join(",")).join(" "), class: "ufc-radar-ring" }));
  }
  axes.forEach((axis, i) => {
    const [x, y] = point(i, 100);
    svg.append(ufcSvg("line", { x1: cx, y1: cy, x2: x, y2: y, class: "ufc-radar-spoke" }));
    const [lx, ly] = point(i, 122);
    svg.append(ufcSvg("text", { x: lx, y: ly + 3, "text-anchor": lx < cx - 5 ? "end" : lx > cx + 5 ? "start" : "middle", class: "ufc-axis" }, axis.label));
  });
  for (const [key, cls] of [["a", "is-red"], ["b", "is-blue"]]) {
    if (!axes.some((axis) => axis[key] != null)) continue;
    svg.append(ufcSvg("polygon", { points: axes.map((axis, i) => point(i, axis[key] ?? 0).join(",")).join(" "), class: `ufc-radar-shape ${cls}` }));
  }
  const wrap = element("div", "ufc-radar-wrap");
  wrap.append(svg);
  if (names.length) {
    const legend = element("div", "ufc-legend");
    names.forEach((name, i) => legend.append(element("span", `ufc-legend-item ${i ? "is-blue" : "is-red"}`, name)));
    wrap.append(legend);
  }
  return wrap;
}

function ufcHistogram(values, { marker = null, bins = 20, label = "Distribution", format = (v) => v.toFixed(2) } = {}) {
  const list = values.filter(Number.isFinite);
  const wrap = element("div", "ufc-chart");
  if (list.length < 5) { wrap.append(ufcNote("Not enough fighters for a distribution.")); return wrap; }
  const min = Math.min(...list);
  const max = Math.max(...list);
  const width = 640;
  const height = 150;
  const step = (max - min) / bins || 1;
  const counts = Array(bins).fill(0);
  list.forEach((v) => { counts[Math.min(bins - 1, Math.floor((v - min) / step))] += 1; });
  const top = Math.max(...counts);
  const svg = ufcSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "ufc-svg", role: "img", "aria-label": label, preserveAspectRatio: "none" });
  const bw = (width - 20) / bins;
  counts.forEach((count, i) => {
    const h = (count / top) * (height - 30);
    const bar = ufcSvg("rect", { x: 10 + i * bw + 1, y: height - 20 - h, width: bw - 2, height: h, class: "ufc-hist-bar" });
    bar.append(ufcSvg("title", {}, `${format(min + i * step)}–${format(min + (i + 1) * step)}: ${count}`));
    svg.append(bar);
  });
  svg.append(ufcSvg("text", { x: 10, y: height - 6, class: "ufc-axis" }, format(min)), ufcSvg("text", { x: width - 10, y: height - 6, "text-anchor": "end", class: "ufc-axis" }, format(max)));
  if (Number.isFinite(marker)) {
    const mx = 10 + ((marker - min) / (max - min || 1)) * (width - 20);
    svg.append(ufcSvg("line", { x1: mx, x2: mx, y1: 4, y2: height - 20, class: "ufc-marker" }));
  }
  wrap.append(svg);
  return wrap;
}

/** Scatter: points [{ x, y, label, href, cls }]. */
function ufcScatter(points, { xLabel = "", yLabel = "", format = (v) => v.toFixed(2), formatX = null } = {}) {
  const wrap = element("div", "ufc-chart");
  const list = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (list.length < 3) { wrap.append(ufcNote("Not enough fighters for a scatterplot.")); return wrap; }
  const width = 640;
  const height = 360;
  const pad = { t: 12, r: 14, b: 34, l: 48 };
  const xs = list.map((p) => p.x);
  const ys = list.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (v) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (width - pad.l - pad.r);
  const sy = (v) => pad.t + ((y1 - v) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
  const fx = formatX || format;
  const svg = ufcSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "ufc-svg ufc-scatter", role: "img", "aria-label": `${yLabel} against ${xLabel} for ${list.length} fighters` });
  for (const t of [0, 0.5, 1]) {
    const vx = x0 + (x1 - x0) * t;
    const vy = y0 + (y1 - y0) * t;
    svg.append(ufcSvg("line", { x1: pad.l, x2: width - pad.r, y1: sy(vy), y2: sy(vy), class: "ufc-grid" }), ufcSvg("text", { x: pad.l - 6, y: sy(vy) + 3, "text-anchor": "end", class: "ufc-axis" }, format(vy)),
      ufcSvg("text", { x: sx(vx), y: height - 16, "text-anchor": "middle", class: "ufc-axis" }, fx(vx)));
  }
  svg.append(ufcSvg("text", { x: width / 2, y: height - 2, "text-anchor": "middle", class: "ufc-axis is-title" }, xLabel),
    ufcSvg("text", { x: 12, y: height / 2, "text-anchor": "middle", class: "ufc-axis is-title", transform: `rotate(-90 12 ${height / 2})` }, yLabel));
  for (const p of list) {
    const dot = ufcSvg("circle", { cx: sx(p.x), cy: sy(p.y), r: p.highlight ? 6 : 3.5, class: `ufc-scatter-dot ${p.cls || ""}${p.highlight ? " is-highlight" : ""}`, tabindex: p.href ? 0 : null });
    dot.append(ufcSvg("title", {}, `${p.label}: ${fx(p.x)}, ${format(p.y)}`));
    if (p.href) {
      dot.addEventListener("click", () => { location.hash = p.href.slice(1); });
      dot.addEventListener("keydown", (event) => { if (event.key === "Enter") location.hash = p.href.slice(1); });
    }
    svg.append(dot);
  }
  wrap.append(svg);
  return wrap;
}

function ufcStatTile(label, value, sub = "", percentile = null) {
  const tile = element("div", "ufc-stat-tile");
  tile.append(element("small", "", label), element("b", "", value), element("small", "ufc-stat-sub", sub));
  if (percentile !== null) {
    const bar = element("i", "ufc-pct");
    bar.style.setProperty("--p", `${percentile}%`);
    bar.title = `${percentile}th percentile in the division`;
    tile.append(bar);
  }
  return tile;
}

// ---------- directory ----------

const ufcDirectoryState = { query: "", division: "", country: "", stance: "", status: "active", rank: "", ageMin: "", ageMax: "", heightMin: "", reachMin: "", debutFrom: "", debutTo: "", minWins: "", sort: "elo", view: "grid", shown: 60 };

async function ufcFightersView(body) {
  const index = await ufcIndex();
  const state = ufcDirectoryState;
  const controls = element("div", "ufc-controls is-wrap");
  const field = (label, node) => { const wrap = element("label", "ufc-field"); wrap.append(element("span", "", label), node); return wrap; };
  const input = (key, type = "text", placeholder = "") => {
    const node = document.createElement("input");
    node.type = type;
    node.placeholder = placeholder;
    node.value = state[key];
    node.addEventListener("input", () => { state[key] = node.value; state.shown = 60; draw(); });
    return node;
  };
  const select = (key, options) => {
    const node = document.createElement("select");
    options.forEach(([value, text]) => { const option = element("option", "", text); option.value = value; node.append(option); });
    node.value = state[key];
    node.addEventListener("change", () => { state[key] = node.value; state.shown = 60; draw(); });
    return node;
  };
  const countries = [...new Set(index.list.map((f) => f.cc).filter(Boolean))].sort();
  controls.append(field("Search", input("query", "search", "Name or nickname")),
    field("Weight class", select("division", [["", "All divisions"], ...index.data.divisions.map((d) => [d, d]), ["Catch Weight", "Catch weight"], ["Open Weight", "Open weight"]])),
    field("Status", select("status", [["active", "Active (fought in 2 years)"], ["", "Everyone"], ["inactive", "Inactive / retired"]])),
    field("Ranking", select("rank", [["", "Any"], ["champ", "Champions"], ["ranked", "Ranked"], ["former", "Former title-fight winners"]])),
    field("Country", select("country", [["", "Any country"], ...countries.map((c) => [c, c])])),
    field("Stance", select("stance", [["", "Any"], ["Orthodox", "Orthodox"], ["Southpaw", "Southpaw"], ["Switch", "Switch"]])),
    field("Age from", input("ageMin", "number")), field("to", input("ageMax", "number")), field("Height ≥ (in)", input("heightMin", "number")),
    field("Reach ≥ (in)", input("reachMin", "number")), field("UFC debut from", input("debutFrom", "number", "year")), field("to", input("debutTo", "number", "year")),
    field("UFC wins ≥", input("minWins", "number")),
    field("Sort", select("sort", [["elo", "Seven Channels Elo"], ["name", "Name"], ["wins", "UFC wins"], ["fights", "UFC fights"], ["last", "Most recent fight"], ["age", "Youngest"], ["streak", "Win streak"]])));
  const views = element("div", "ufc-seg");
  for (const [id, label] of [["grid", "Grid"], ["table", "Table"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.view = id;
    button.addEventListener("click", () => { state.view = id; draw(); });
    views.append(button);
  }
  const count = element("p", "ufc-note");
  const area = element("div");
  const more = element("button", "ufc-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { state.shown += 60; draw(); });
  body.replaceChildren(element("h3", "ufc-page-title", "Fighter database"), controls, views, count, area, more,
    ufcNote(`${index.list.length.toLocaleString()} fighters with at least one UFC fight. Countries, gyms and photos come from ESPN where a fighter is matched to ESPN; records are UFC-only (UFC Stats).`));
  const draw = () => {
    views.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
    const q = ufcFold(state.query);
    const num = (v) => (v === "" ? null : Number(v));
    const rows = index.list.filter((f) => {
      const age = ufcAge(f.dob);
      const debut = Number(String(f.first || "").slice(0, 4));
      return (!q || ufcFold(f.n).includes(q) || ufcFold(f.nk || "").includes(q)) && (!state.division || f.div === state.division) && (!state.country || f.cc === state.country)
        && (!state.stance || f.st === state.stance) && (!state.status || (state.status === "active" ? f.act : !f.act))
        && (!state.rank || (state.rank === "champ" ? f.champ : state.rank === "ranked" ? f.rank : f.tw > 0))
        && (num(state.ageMin) === null || (age ?? -1) >= num(state.ageMin)) && (num(state.ageMax) === null || (age ?? 999) <= num(state.ageMax))
        && (num(state.heightMin) === null || (f.h ?? 0) >= num(state.heightMin)) && (num(state.reachMin) === null || (f.r ?? 0) >= num(state.reachMin))
        && (num(state.debutFrom) === null || debut >= num(state.debutFrom)) && (num(state.debutTo) === null || debut <= num(state.debutTo))
        && (num(state.minWins) === null || f.rec[0] >= num(state.minWins));
    });
    const sorters = { elo: (a, b) => b.elo - a.elo, name: (a, b) => a.n.localeCompare(b.n), wins: (a, b) => b.rec[0] - a.rec[0] || b.elo - a.elo, fights: (a, b) => b.nf - a.nf,
      last: (a, b) => String(b.last).localeCompare(String(a.last)), age: (a, b) => String(b.dob || "0").localeCompare(String(a.dob || "0")), streak: (a, b) => b.streak - a.streak || b.elo - a.elo };
    rows.sort(sorters[state.sort] || sorters.elo);
    count.textContent = `${rows.length.toLocaleString()} fighter${rows.length === 1 ? "" : "s"}`;
    const shown = rows.slice(0, state.shown);
    if (state.view === "table") {
      const wrap = element("div", "ufc-table-wrap");
      const table = element("table", "ufc-table");
      const head = element("tr");
      ["Fighter", "Division", "UFC record", "Form", "Age", "Height", "Reach", "Stance", "Elo", "Last fight"].forEach((h) => head.append(element("th", "", h)));
      table.append(head);
      for (const f of shown) {
        const tr = element("tr");
        const name = element("td", "ufc-td-name");
        name.append(ufcPortrait(f, { size: "xs" }), ufcFighterLink(f));
        tr.append(name, element("td", "", f.div), element("td", "", ufcRecordText(f.rec)));
        const form = element("td");
        form.append(ufcFormStrip(f.form || ""));
        tr.append(form, element("td", "", String(ufcAge(f.dob) ?? "–")), element("td", "", ufcHeight(f.h)), element("td", "", f.r ? `${f.r}″` : "–"), element("td", "", f.st || "–"),
          element("td", "", String(f.elo)), element("td", "", ufcDate(f.last)));
        table.append(tr);
      }
      wrap.append(table);
      area.replaceChildren(wrap);
    } else {
      const grid = element("div", "ufc-fighter-grid");
      for (const f of shown) {
        const card = element("a", `ufc-fighter-card${f.champ ? " is-champ" : ""}`);
        card.href = ufcHref(`fighter/${f.id}`);
        card.append(ufcPortrait(f, { size: "lg" }));
        const info = element("div", "ufc-fighter-card-info");
        const top = element("div", "ufc-fighter-card-top");
        top.append(ufcFlag(f), element("small", "", f.div));
        info.append(top, element("strong", "", f.n));
        if (f.nk) info.append(element("small", "ufc-nick", `“${f.nk}”`));
        const line = element("div", "ufc-fighter-card-line");
        line.append(element("b", "", ufcRecordText(f.rec)), ufcFormStrip((f.form || "").slice(-5)));
        info.append(line);
        const badge = ufcRankBadge(f);
        if (badge) info.append(badge);
        card.append(info);
        grid.append(card);
      }
      area.replaceChildren(grid);
    }
    more.hidden = rows.length <= state.shown;
  };
  draw();
}

// ---------- profile ----------

async function ufcFighterPage(body, id) {
  const [index, stats, record, model] = await Promise.all([ufcIndex(), ufcStats(), ufcFighterRecord(id), ufcModel().catch(() => null)]);
  const fighter = index.byId.get(id);
  if (!fighter) return body.replaceChildren(ufcEmpty("Fighter not found."), ufcA("fighters", "Fighter database →", "ufc-more"));
  const mine = stats.fighters?.[id] || null;
  const fights = record.fights || [];
  const hero = element("header", `ufc-profile-hero${fighter.champ ? " is-champ" : ""}`);
  hero.append(ufcPortrait(fighter, { size: "xxl", stance: true }));
  const info = element("div", "ufc-profile-info");
  const top = element("div", "ufc-profile-top");
  top.append(fighter.flag ? ufcFlag(fighter) : "", element("span", "", [fighter.cc, fighter.div].filter(Boolean).join(" · ")));
  info.append(top, element("h3", "ufc-profile-name", fighter.n));
  if (fighter.nk) info.append(element("p", "ufc-nick", `“${fighter.nk}”`));
  const badge = ufcRankBadge(fighter);
  if (badge) info.append(badge);
  const record3 = element("div", "ufc-profile-record");
  record3.append(element("b", "ufc-big-num", ufcRecordText(fighter.rec)), element("small", "", "UFC record (UFC Stats)"));
  info.append(record3);
  const facts = element("dl", "ufc-facts");
  const age = ufcAge(fighter.dob);
  for (const [label, value] of [["Age", age !== null ? `${age} (${ufcDate(fighter.dob)})` : ""], ["Height", fighter.h ? ufcHeight(fighter.h) : ""], ["Reach", fighter.r ? `${fighter.r}″` : ""],
    ["Stance", fighter.st], ["Weight", fighter.w ? `${fighter.w} lb` : ""], ["Gym", fighter.gym], ["Style (ESPN)", fighter.fs], ["UFC debut", ufcDate(fighter.first)], ["Last fight", ufcDate(fighter.last)],
    ["Status", fighter.act ? "Active" : "Inactive (no UFC fight in 2 years)"]]) {
    if (value) facts.append(element("dt", "", label), element("dd", "", value));
  }
  info.append(facts);
  const actions = element("div", "ufc-profile-actions");
  const fav = element("button", "ufc-button is-primary", "");
  fav.type = "button";
  const syncFav = () => { const on = ufcHas("favorites", fighter.id); fav.textContent = on ? "★ Favorite" : "☆ Add to favorites"; fav.setAttribute("aria-pressed", String(on)); };
  fav.addEventListener("click", () => { ufcHas("favorites", fighter.id) ? ufcRemove("favorites", fighter.id) : ufcPut("favorites", { id: fighter.id, name: fighter.n }); syncFav(); });
  syncFav();
  actions.append(fav, ufcA(`analyzer/${fighter.id}-vs-`, "Compare in Fight Analyzer", "ufc-button"));
  info.append(actions);
  hero.append(info);
  // ESPN's pro record (all promotions) when matched; loaded live and labelled.
  if (fighter.espn) {
    ufcEspn(`${ufcEspnWeb}/athletes/${fighter.espn}`, 6 * 60 * 60 * 1000).then((data) => {
      const summary = data.athlete?.statsSummary?.statistics || [];
      const pro = summary.find((stat) => /record|wins/i.test(stat.name || stat.displayName || ""))?.displayValue;
      if (pro) record3.append(element("small", "ufc-pro", `Pro record (ESPN, all promotions): ${pro}`));
    }).catch(() => {});
  }
  const tabs = element("div", "ufc-seg ufc-profile-tabs");
  const panel = element("div", "ufc-profile-panel");
  body.replaceChildren(hero, tabs, panel);
  const views = {
    overview: () => ufcProfileOverview(fighter, mine, fights, record, stats, index, model),
    fights: () => ufcFightLog(fighter, fights, index),
    film: () => ufcFilmStudy(fighter, fights, index),
    ratings: () => ufcRatingsPanel(fighter, record, fights, index),
  };
  let current = "overview";
  for (const [key, label] of [["overview", "Overview"], ["fights", "Fight history"], ["film", "Film study"], ["ratings", "Elo & schedule"]]) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.tab = key;
    button.addEventListener("click", () => { current = key; draw(); });
    tabs.append(button);
  }
  const draw = () => {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === current)));
    panel.replaceChildren(...views[current]());
  };
  draw();
}

/** Percentile of a fighter's stat among division peers with 5+ UFC fights with statistics. */
function ufcDivisionPercentile(stats, index, fighter, key) {
  const peers = index.list.filter((f) => f.div === fighter.div && (stats.fighters?.[f.id]?.statFights || 0) >= 5).map((f) => stats.fighters[f.id][key]);
  const value = stats.fighters?.[fighter.id]?.[key];
  if (value == null) return null;
  const pct = ufcPercentile(value, peers);
  return UFC_STATS[key]?.better === "low" && pct !== null ? 100 - pct : pct;
}

function ufcProfileOverview(fighter, mine, fights, record, stats, index) {
  const out = [];
  const grid = element("div", "ufc-bento is-profile");
  const statsBox = ufcSection("Career statistics", { kicker: `UFC Stats · ${mine ? `${mine.statFights} fights with statistics, ${Math.round(mine.minutes)} minutes` : "no statistics"}` });
  if (mine) {
    const tiles = element("div", "ufc-stat-tiles");
    for (const key of ["slpm", "sapm", "strAcc", "strDef", "tdAvg", "tdAcc", "tdDef", "subAvg", "kdAvg", "ctrlShare"]) {
      if (mine[key] == null) continue;
      tiles.append(ufcStatTile(UFC_STATS[key].label, UFC_STATS[key].fmt(mine[key]), UFC_STATS[key].short, ufcDivisionPercentile(stats, index, fighter, key)));
    }
    const finishes = (fighter.wm.KO || 0) + (fighter.wm.SUB || 0);
    tiles.append(ufcStatTile("Finish rate", fighter.rec[0] ? `${Math.round((finishes / fighter.rec[0]) * 100)}%` : "–", `${finishes} of ${fighter.rec[0]} wins`),
      ufcStatTile("Average fight time", mine.avgTime ? `${Math.floor(mine.avgTime / 60)}:${String(mine.avgTime % 60).padStart(2, "0")}` : "–", "minutes"),
      ufcStatTile("Knockdowns", String(mine.kd), "career"), ufcStatTile("Control time", `${Math.floor(mine.ctrl / 60)} min`, "career"));
    statsBox.append(tiles, ufcNote("Bars show the fighter’s percentile among their division’s fighters with 5+ UFC fights (for strikes absorbed, lower is better)."));
  } else statsBox.append(ufcNote("UFC Stats has no fight statistics for this fighter (early UFC events weren’t tracked)."));
  grid.append(statsBox);
  const methods = ufcSection("How the fights ended");
  const wins = [["KO/TKO", fighter.wm.KO || 0, "is-ko"], ["Submission", fighter.wm.SUB || 0, "is-sub"], ["Decision", fighter.wm.DEC || 0, "is-dec"], ["DQ / other", (fighter.wm.DQ || 0) + (fighter.wm.OTHER || 0), "is-other"]];
  const losses = [["KO/TKO", fighter.lm.KO || 0, "is-ko"], ["Submission", fighter.lm.SUB || 0, "is-sub"], ["Decision", fighter.lm.DEC || 0, "is-dec"], ["DQ / other", (fighter.lm.DQ || 0) + (fighter.lm.OTHER || 0), "is-other"]];
  const donuts = element("div", "ufc-two");
  donuts.append(ufcDonut(wins.map(([label, value, cls]) => ({ label, value, cls })), { center: String(fighter.rec[0]), sub: "wins", label: "Wins by method" }),
    ufcDonut(losses.map(([label, value, cls]) => ({ label, value, cls })), { center: String(fighter.rec[1]), sub: "losses", label: "Losses by method" }));
  methods.append(donuts);
  grid.append(methods);
  // Record progression: wins minus losses after each fight, oldest first.
  const chrono = [...fights].reverse();
  let net = 0;
  const progression = chrono.map((f) => { net += f.r === "W" ? 1 : f.r === "L" ? -1 : 0; return net; });
  const progress = ufcSection("Record progression", { kicker: "UFC wins minus losses after each fight" });
  progress.append(ufcLineChart([{ name: "Wins minus losses", values: progression, cls: "is-red", area: false }], chrono.map((f) => String(f.d).slice(0, 4)), { label: "Record progression", reference: 0 }));
  grid.append(progress);
  // Striking trend: sig. strikes landed per minute and strike differential per fight.
  const withStats = chrono.filter((f) => f.my && f.op && f.s);
  if (withStats.length >= 3) {
    const trend = ufcSection("Striking trend", { kicker: "Per fight" });
    trend.append(ufcLineChart([
      { name: "Sig. strikes landed / min", values: withStats.map((f) => f.my[UFC_STAT_INDEX.sigL] / (f.s / 60)), cls: "is-red" },
      { name: "Absorbed / min", values: withStats.map((f) => f.op[UFC_STAT_INDEX.sigL] / (f.s / 60)), cls: "is-blue" },
    ], withStats.map((f) => String(f.d).slice(0, 7)), { label: "Striking per fight", format: (v) => v.toFixed(1) }));
    grid.append(trend);
  }
  // Recent form and styles.
  const recent = ufcSection("Recent form", { kicker: "Last 5 UFC fights" });
  for (const fight of fights.slice(0, 5)) {
    const opp = index.byId.get(fight.o);
    const row = element("div", "ufc-person-row");
    row.append(ufcResultTag(fight.r), ufcPortrait(opp, { size: "xs" }), ufcFighterLink(opp), element("small", "", `${fight.l} · R${fight.rd} ${fight.t} · ${ufcDate(fight.d)}`));
    recent.append(row);
  }
  grid.append(recent);
  const styleBox = ufcSection("Style profile", { kicker: "Seven Channels style scores (not official)" });
  if (mine?.styleScores) {
    const labels = { volume: "Volume striker", counter: "Counterstriker", power: "Power puncher", pressure: "Pressure fighter", offWrestler: "Offensive wrestler", defWrestler: "Defensive wrestler", submission: "Submission specialist", control: "Control grappler" };
    for (const [key, label] of Object.entries(labels)) {
      const value = mine.styleScores[key];
      const row = element("div", "ufc-style-row");
      const bar = element("i");
      bar.style.setProperty("--p", `${value ?? 0}%`);
      row.append(element("span", "", label), bar, element("b", "", value == null ? "–" : String(Math.round(value))));
      styleBox.append(row);
    }
    if (fighter.styles?.length) styleBox.append(element("p", "ufc-styles", `Classified as: ${fighter.styles.join(", ")}`));
    styleBox.append(ufcNote("Each score is the fighter’s percentile within their division on the inputs listed on the Statistics page (80+ earns the label). Needs 5+ UFC fights with statistics."));
  } else styleBox.append(ufcNote("Style scores need at least 5 UFC fights with statistics in a division with 10+ such fighters."));
  grid.append(styleBox);
  out.push(grid);
  return out;
}

function ufcFightLog(fighter, fights, index) {
  const box = ufcSection("UFC fight history", { kicker: `${fights.length} fights · newest first` });
  const wrap = element("div", "ufc-table-wrap");
  const table = element("table", "ufc-table ufc-log");
  const head = element("tr");
  ["Result", "Opponent", "Event", "Date", "Method", "Round", "Time", "Division", ""].forEach((h) => head.append(element("th", "", h)));
  table.append(head);
  for (const fight of fights) {
    const opp = index.byId.get(fight.o);
    const tr = element("tr", `is-${String(fight.r).toLowerCase()}`);
    const result = element("td");
    result.append(ufcResultTag(fight.r));
    const oppCell = element("td", "ufc-td-name");
    oppCell.append(ufcPortrait(opp, { size: "xs" }), ufcFighterLink(opp, opp?.n || "Unknown"));
    const event = element("td");
    event.append(ufcA(`event/${fight.e}`, "Event"));
    ufcEvents().then((events) => { const e = (events.events || []).find((x) => x.id === fight.e); if (e) event.firstChild.textContent = e.name; }).catch(() => {});
    const method = element("td");
    method.append(ufcMethodTag(fight.m, fight.l));
    if (fight.dt) method.append(element("small", "ufc-fight-detail", fight.dt));
    const division = element("td", "", fight.div);
    if (fight.ti) division.append(element("span", "ufc-badge is-champ", fight.ti === "interim" ? "Interim title" : "Title"));
    const compare = element("td");
    if (opp) compare.append(ufcA(`analyzer/${fighter.id}-vs-${opp.id}`, "Compare", "ufc-link-small"));
    tr.append(result, oppCell, event, element("td", "", ufcDate(fight.d)), method, element("td", "", String(fight.rd ?? "")), element("td", "", fight.t || ""), division, compare);
    table.append(tr);
  }
  wrap.append(table);
  box.append(wrap, ufcNote("UFC fights only. Fights in other promotions aren’t in the UFC Stats data, so they can’t be listed reliably here."));
  return [box];
}

/** Film study: where and how strikes land, output by round, takedowns by round, and results by opponent type. */
function ufcFilmStudy(fighter, fights, index) {
  const out = [];
  const sum = ufcSum(fights);
  const rates = ufcRates(sum);
  if (!sum.statFights) return [ufcEmpty("No fight statistics to study for this fighter.")];
  const grid = element("div", "ufc-bento is-profile");
  // Target silhouette.
  const target = ufcSection("Where significant strikes land", { kicker: `${sum.sigL} landed in ${sum.statFights} fights` });
  const fig = element("div", "ufc-target");
  const share = (key) => (sum.sigL ? sum[`${key}L`] / sum.sigL : 0);
  fig.innerHTML = `<svg viewBox="0 0 120 240" class="ufc-body-svg" role="img" aria-label="Head ${Math.round(share("head") * 100)}%, body ${Math.round(share("body") * 100)}%, legs ${Math.round(share("leg") * 100)}%">
    <circle cx="60" cy="30" r="22" class="ufc-zone" style="--a:${(0.15 + share("head") * 0.85).toFixed(2)}"/>
    <path d="M30 60h60l8 70H22z" class="ufc-zone" style="--a:${(0.15 + share("body") * 0.85).toFixed(2)}"/>
    <path d="M26 134h30l-4 100H34zM64 134h30l-8 100H68z" class="ufc-zone" style="--a:${(0.15 + share("leg") * 0.85).toFixed(2)}"/></svg>`;
  const legend = element("div", "ufc-target-legend");
  for (const [label, key] of [["Head", "head"], ["Body", "body"], ["Legs", "leg"]]) {
    const row = element("div");
    row.append(element("b", "", `${Math.round(share(key) * 100)}%`), element("span", "", `${label} · ${sum[`${key}L`]}/${sum[`${key}A`]} landed (${sum[`${key}A`] ? Math.round((sum[`${key}L`] / sum[`${key}A`]) * 100) : 0}%)`));
    legend.append(row);
  }
  fig.append(legend);
  target.append(fig);
  grid.append(target);
  // Position octagon.
  const position = ufcSection("Where the striking happens", { kicker: "Distance, clinch and ground" });
  const oct = element("div", "ufc-octagon-wrap");
  const d = share("dis");
  const c = share("cli");
  const g = share("gnd");
  oct.innerHTML = `<svg viewBox="0 0 200 200" class="ufc-octagon" role="img" aria-label="Distance ${Math.round(d * 100)}%, clinch ${Math.round(c * 100)}%, ground ${Math.round(g * 100)}%">
    <polygon points="60,4 140,4 196,60 196,140 140,196 60,196 4,140 4,60" class="ufc-oct-mat"/>
    <circle cx="100" cy="100" r="${(20 + d * 70).toFixed(1)}" class="ufc-oct-ring is-distance"/>
    <circle cx="100" cy="100" r="${(12 + c * 50).toFixed(1)}" class="ufc-oct-ring is-clinch"/>
    <circle cx="100" cy="100" r="${(6 + g * 40).toFixed(1)}" class="ufc-oct-ring is-ground"/></svg>`;
  const octLegend = element("div", "ufc-target-legend");
  for (const [label, key, value] of [["At distance", "dis", d], ["In the clinch", "cli", c], ["On the ground", "gnd", g]]) {
    const row = element("div", `is-${key}`);
    row.append(element("b", "", `${Math.round(value * 100)}%`), element("span", "", `${label} · ${sum[`${key}L`]} landed`));
    octLegend.append(row);
  }
  oct.append(octLegend);
  position.append(oct);
  grid.append(position);
  // Output by round.
  const profile = ufcRoundProfile(fights);
  if (profile.length) {
    const byRound = ufcSection("Output by round", { kicker: "Average per round fought (fights with round statistics)" });
    const max = Math.max(1, ...profile.flatMap((r) => [r.sigL, r.oSigL]));
    for (const row of profile) {
      const line = element("div", "ufc-round");
      line.append(element("small", "", `R${row.round} (${row.n})`));
      for (const [value, cls, name] of [[row.sigL, "is-red", "Landed"], [row.oSigL, "is-blue", "Absorbed"]]) {
        const bar = element("i", cls);
        bar.style.setProperty("--w", `${(value / max) * 100}%`);
        bar.title = `${name}: ${value.toFixed(1)} sig. strikes`;
        bar.append(element("span", "", value.toFixed(1)));
        line.append(bar);
      }
      byRound.append(line);
    }
    const first = profile[0];
    const late = profile.filter((r) => r.round >= 3);
    if (late.length && first.n >= 5) {
      const lateAvg = late.reduce((s, r) => s + r.sigL * r.n, 0) / late.reduce((s, r) => s + r.n, 0);
      byRound.append(ufcNote(`Round 1 output ${first.sigL.toFixed(1)} vs ${lateAvg.toFixed(1)} in rounds 3+ (${late.reduce((s, r) => s + r.n, 0)} late rounds).`));
    }
    const tdRow = element("div", "ufc-td-rounds");
    profile.forEach((r) => tdRow.append(element("span", "", `R${r.round}: ${r.tdL.toFixed(2)}/${r.tdA.toFixed(2)} TD · ${Math.round(r.ctrl)}s control`)));
    byRound.append(element("h5", "", "Takedowns (landed/attempted) and control per round"), tdRow);
    grid.append(byRound);
  }
  // Splits.
  const splits = ufcSplits(fights, index.byId, fighter);
  const splitBox = ufcSection("Results by opponent type", { kicker: "UFC fights · sample sizes shown" });
  const labels = { southpaw: "vs southpaws", orthodox: "vs orthodox", switch: "vs switch stance", taller: "vs taller opponents", shorter: "vs shorter opponents", longerReach: "vs longer reach", shorterReach: "vs shorter reach" };
  for (const [key, label] of Object.entries(labels)) {
    const s = splits[key];
    const row = element("div", "ufc-split-row");
    row.append(element("span", "", label), element("b", "", s.n ? `${s.w}-${s.l}${s.d ? `-${s.d}` : ""}` : "–"), element("small", "", s.n ? `${Math.round((s.w / s.n) * 100)}% wins · ${s.n} fight${s.n === 1 ? "" : "s"}${s.n < 3 ? " · small sample" : ""}` : "no fights"));
    splitBox.append(row);
  }
  grid.append(splitBox);
  const accuracy = ufcSection("Accuracy and defense");
  for (const key of ["strAcc", "strDef", "tdAcc", "tdDef"]) {
    if (rates[key] == null) continue;
    const row = element("div", "ufc-style-row");
    const bar = element("i");
    bar.style.setProperty("--p", `${Math.round(rates[key] * 100)}%`);
    row.append(element("span", "", UFC_STATS[key].label), bar, element("b", "", UFC_STATS[key].fmt(rates[key])));
    accuracy.append(row);
  }
  grid.append(accuracy);
  out.push(grid, ufcNote("Film-study numbers are totals from UFC Stats’ per-round statistics; small samples are flagged and nothing is inferred beyond them."));
  return out;
}

function ufcRatingsPanel(fighter, record, fights, index) {
  const out = [];
  const elo = record.elo || [];
  const box = ufcSection("Elo rating over the career", { kicker: "Seven Channels Elo (not an official ranking)" });
  box.append(ufcLineChart([{ name: "Elo after the fight", values: elo.map(([, v]) => v), cls: "is-red", area: true }], elo.map(([d]) => String(d).slice(0, 7)), { label: "Elo progression", reference: 1500 }));
  box.append(ufcNote(`Current ${fighter.elo}, peak ${fighter.peak}. Everyone starts at 1500; ratings move after each UFC fight by how surprising the result was (details on the Predictions page).`));
  out.push(box);
  const sos = ufcSection("Strength of schedule", { kicker: "Opponents’ Elo before each fight" });
  const opp = [...fights].reverse().map((f) => f.eb?.[1]).filter(Number.isFinite);
  if (opp.length) {
    sos.append(element("span", "ufc-big-num", String(fighter.sos ?? "–")), ufcNote("Average opponent Elo at the time of the fight (1500 = a typical UFC newcomer)."));
    sos.append(ufcLineChart([{ name: "Opponent Elo", values: opp, cls: "is-blue" }], [...fights].reverse().filter((f) => Number.isFinite(f.eb?.[1])).map((f) => String(f.d).slice(0, 7)), { label: "Opponent strength", reference: 1500 }));
  }
  out.push(sos);
  // Activity: days between fights.
  const chrono = [...fights].reverse();
  const gaps = chrono.slice(1).map((f, i) => (Date.parse(f.d) - Date.parse(chrono[i].d)) / 86400000);
  if (gaps.length >= 2) {
    const act = ufcSection("Activity", { kicker: "Days between UFC fights" });
    act.append(ufcLineChart([{ name: "Days since previous fight", values: gaps, cls: "is-gold" }], chrono.slice(1).map((f) => String(f.d).slice(0, 7)), { label: "Layoffs" }));
    act.append(ufcNote(`Average layoff ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} days; longest ${Math.round(Math.max(...gaps))} days. ${ufcDaysSince(fighter.last)} days since the last fight.`));
    out.push(act);
  }
  return out;
}
