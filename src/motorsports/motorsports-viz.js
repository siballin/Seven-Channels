// Motorsports charts for the Signal design (lazy, loaded after motorsports.js and motorsports-f1.js).
// - Season strip: a tile per round, coloured by the winner's team (F1) or make (MotoGP, NASCAR, and sports-car
//   winners by the make in their team name); the next round is outlined.
// - Wins by team: one bar split by how many rounds each team or make has won.
// - Championship race (F1, MotoGP): the top five's points after each round, from race and sprint results; the sums
//   match the published standings.
// Data: data/motorsports/*.json and the compact season in summary.json. Pure helpers are tested in
// tests/motorsports-viz.test.js. Colours are each team's or maker's usual livery colour, for telling them apart.

const msMakeColors = {
  // MotoGP manufacturers
  Ducati: "#d40000", Aprilia: "#6d3fa8", KTM: "#ff6a00", Yamaha: "#1f4fc4", Honda: "#00a19a",
  // NASCAR makes
  Chevrolet: "#d4a017", Ford: "#1d4f9c", Toyota: "#eb0a1e",
  // Sports-car makes, found in the winning team's name
  Porsche: "#9b1c1f", Cadillac: "#c9a54c", Ferrari: "#e8002d", BMW: "#1c69d4", Acura: "#7a3cc4", Alpine: "#0093cc",
  Peugeot: "#2f9e5b", "Aston Martin": "#229971", Lamborghini: "#d6a700", Mercedes: "#27b3a1", Lexus: "#5b6b7f", Corvette: "#e2b100", McLaren: "#ff8000",
};

/** The team or make a round's win is coloured by, for a series. */
function msWinKey(seriesId, round) {
  if (!round?.done) return "";
  if (seriesId === "f1") return round.team || "";
  if (round.make) return round.make;
  const name = `${round.team || ""}`;
  return Object.keys(msMakeColors).find((make) => name.toLowerCase().includes(make.toLowerCase())) || "";
}

function msWinColor(seriesId, key) {
  if (!key) return "#8a93a6";
  if (seriesId === "f1" && typeof f1Color === "function") return f1Color(key);
  return msMakeColors[key] || "#8a93a6";
}

/** Dark or light text for a tile of this colour (WCAG relative luminance). */
function msInkOn(hex) {
  const match = /^#?([\da-f]{6})$/i.exec(hex || "");
  if (!match) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((index) => {
    const value = parseInt(match[1].slice(index, index + 2), 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const luminance = .2126 * r + .7152 * g + .0722 * b;
  return (luminance + .05) / .05 > 1.05 / (luminance + .05) ? "#0b0f17" : "#ffffff";
}

/** Compact rounds from a full series file (same shape as summary.json's rounds). */
function msCompactRounds(rounds) {
  return (rounds || []).map((entry, index) => {
    const round = entry.round || index + 1;
    if (Array.isArray(entry.results) && entry.results.length) {
      const first = entry.results[0];
      return { round, name: entry.name || "", done: true, winner: first.driver || "", team: first.team || "", make: first.make || "" };
    }
    if (entry.winners && Object.keys(entry.winners).length) {
      const first = Object.values(entry.winners)[0];
      return { round, name: entry.name || "", done: true, winner: first.team || "", team: first.team || "", make: "" };
    }
    return { round, name: entry.name || "", done: false };
  });
}

/** Wins per team or make, most first: [{ key, wins }]. */
function msWinsBy(seriesId, rounds) {
  const counts = new Map();
  for (const round of rounds || []) {
    const key = msWinKey(seriesId, round);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([key, wins]) => ({ key, wins })).sort((a, b) => b.wins - a.wins || a.key.localeCompare(b.key));
}

/** Points after each finished round for the named drivers (race plus sprint): { rounds: [n…], lines: [{ name, team, points: […] }] }. */
function msPointsRace(rounds, names) {
  // A round counts when its race or its sprint has results (a race can be called off after the sprint).
  const finished = (rounds || []).filter((entry) => entry.results?.length || entry.sprint?.length);
  const totals = new Map(names.map((name) => [name, 0]));
  const teams = new Map();
  const lines = new Map(names.map((name) => [name, []]));
  for (const entry of finished) {
    for (const row of [...(entry.results || []), ...(entry.sprint || [])]) {
      if (!totals.has(row.driver)) continue;
      totals.set(row.driver, totals.get(row.driver) + (Number(row.points) || 0));
      if (row.team) teams.set(row.driver, row.team);
    }
    for (const name of names) lines.get(name).push(totals.get(name));
  }
  return { rounds: finished.map((entry, index) => entry.round || index + 1), lines: names.map((name) => ({ name, team: teams.get(name) || "", points: lines.get(name) })) };
}

/** Spreads label positions (sorted top to bottom) so no two are closer than gap, within [min, max]. */
function msSpreadLabels(values, gap, min, max) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  for (let i = 1; i < order.length; i++) order[i].value = Math.max(order[i].value, order[i - 1].value + gap);
  const overflow = order.length ? order[order.length - 1].value - max : 0;
  if (overflow > 0) for (const item of order) item.value -= overflow;
  for (let i = 0; i < order.length; i++) order[i].value = Math.max(order[i].value, min + i * gap);
  const out = [];
  for (const item of order) out[item.index] = item.value;
  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { msMakeColors, msInkOn, msWinKey, msCompactRounds, msWinsBy, msPointsRace, msSpreadLabels };
}

// ---------- page (browser) ----------

/** The season strip. linked: tiles link to their round page (not inside another link). */
function msSeasonStrip(seriesId, rounds, { linked = false, nextRound = null } = {}) {
  const strip = element("ol", `msv-strip${linked ? " is-linked" : ""}`);
  const done = rounds.filter((round) => round.done).length;
  strip.setAttribute("aria-label", `Season: ${done} of ${rounds.length} rounds run`);
  for (const round of rounds) {
    const item = element("li", `msv-tile${round.done ? " is-done" : ""}${nextRound != null && String(round.round) === String(nextRound) ? " is-next" : ""}`);
    const key = msWinKey(seriesId, round);
    if (round.done) {
      const color = msWinColor(seriesId, key);
      item.style.setProperty("--c", color);
      item.style.setProperty("--on", msInkOn(color));
    }
    const label = round.done ? `Round ${round.round}, ${round.name}: ${round.winner}${key && key !== round.winner ? ` (${key})` : ""}` : `Round ${round.round}, ${round.name}`;
    const tile = element(linked ? "a" : "span", "msv-tile-in", String(round.round));
    if (linked) tile.href = `#motorsports/${seriesId}/${round.round}`;
    tile.title = label;
    tile.setAttribute("aria-label", label);
    item.append(tile);
    strip.append(item);
  }
  return strip;
}

/** Wins by team or make: a split bar and its key. */
function msWinsBar(seriesId, rounds) {
  const wins = msWinsBy(seriesId, rounds);
  if (!wins.length) return null;
  const wrap = element("div", "msv-wins");
  const bar = element("div", "msv-wins-bar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `Wins: ${wins.map((item) => `${item.key} ${item.wins}`).join(", ")}`);
  const key = element("ul", "msv-wins-key");
  for (const item of wins) {
    const segment = element("span");
    segment.style.setProperty("--c", msWinColor(seriesId, item.key));
    segment.style.flexGrow = String(item.wins);
    segment.title = `${item.key}: ${item.wins}`;
    bar.append(segment);
    const li = element("li");
    li.style.setProperty("--c", msWinColor(seriesId, item.key));
    li.append(element("i"), element("span", "", item.key), element("b", "", String(item.wins)));
    key.append(li);
  }
  wrap.append(bar, key);
  return wrap;
}

/** The season strip and wins bar together, for a series page. */
function msSeasonPanel(seriesId, data, group, nextRound) {
  const rounds = msCompactRounds(group.rounds);
  if (!rounds.length) return null;
  const section = element("section", "msv-season");
  const head = element("div", "msv-head");
  const done = rounds.filter((round) => round.done).length;
  head.append(element("h3", "", "Season so far"), element("p", "ms-muted", `${done} of ${rounds.length} rounds run${seriesId === "f1" ? ", coloured by the winning team" : ", coloured by the winner’s make"}`));
  section.append(head, msSeasonStrip(seriesId, rounds, { linked: true, nextRound: nextRound?.round ?? null }));
  const wins = msWinsBar(seriesId, rounds);
  if (wins) section.append(wins);
  return section;
}

const msSvg = (tag, attributes = {}, text) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text != null) node.textContent = text;
  return node;
};

/** The championship race chart (F1, MotoGP), or null when there's nothing to draw. */
function msPointsRaceChart(seriesId, group) {
  const table = (group.standings || [])[0];
  const names = (table?.rows || []).slice(0, 5).map((row) => row.name).filter(Boolean);
  if (names.length < 2) return null;
  const race = msPointsRace(group.rounds, names);
  if (race.rounds.length < 2) return null;
  const width = 760;
  const height = 300;
  const pad = { top: 14, right: 170, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...race.lines.flatMap((line) => line.points));
  const step = max > 400 ? 100 : max > 150 ? 50 : 25;
  const top = Math.ceil(max / step) * step;
  const x = (index) => pad.left + (race.rounds.length === 1 ? 0 : (index / (race.rounds.length - 1)) * plotW);
  const y = (value) => pad.top + plotH - (value / top) * plotH;

  const section = element("section", "msv-race");
  const head = element("div", "msv-head");
  head.append(element("h3", "", "Championship race"), element("p", "ms-muted", `${table.title || "Points"} after each round, top five (race and sprint points)`));
  section.append(head);
  const svg = msSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "msv-race-svg", role: "img",
    "aria-label": `Points after each round: ${race.lines.map((line) => `${line.name} ${line.points[line.points.length - 1]}`).join(", ")}` });
  for (let value = 0; value <= top; value += step) {
    svg.append(msSvg("line", { x1: pad.left, x2: pad.left + plotW, y1: y(value), y2: y(value), class: value ? "msv-grid" : "msv-axis" }));
    svg.append(msSvg("text", { x: pad.left - 8, y: y(value) + 4, class: "msv-tick", "text-anchor": "end" }, String(value)));
  }
  const every = race.rounds.length > 16 ? 4 : race.rounds.length > 8 ? 2 : 1;
  race.rounds.forEach((round, index) => {
    if (index % every && index !== race.rounds.length - 1) return;
    svg.append(msSvg("text", { x: x(index), y: height - 8, class: "msv-tick", "text-anchor": "middle" }, `R${round}`));
  });
  const seen = new Map();
  const ends = race.lines.map((line) => y(line.points[line.points.length - 1]));
  const labelY = msSpreadLabels(ends, 20, pad.top + 6, pad.top + plotH);
  race.lines.forEach((line, index) => {
    const color = msWinColor(seriesId, seriesId === "f1" ? line.team : (typeof msMotoMake === "function" ? msMotoMake(line.team) : line.team));
    const repeat = seen.get(color) || 0;
    seen.set(color, repeat + 1);
    const path = line.points.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
    const g = msSvg("g", { class: `msv-line${index === 0 ? " is-leader" : ""}`, style: `--c:${color}` });
    g.append(msSvg("path", { d: path, class: "msv-path", ...(repeat ? { "stroke-dasharray": "6 4" } : {}) }));
    const last = line.points.length - 1;
    g.append(msSvg("circle", { cx: x(last), cy: y(line.points[last]), r: 4, class: "msv-dot" }));
    g.append(msSvg("line", { x1: x(last) + 6, x2: x(last) + 14, y1: y(line.points[last]), y2: labelY[index], class: "msv-leader-line" }));
    const label = msSvg("text", { x: x(last) + 18, y: labelY[index] + 4, class: "msv-label" });
    label.append(msSvg("tspan", { class: "msv-label-pts" }, `${line.points[last]} `), msSvg("tspan", {}, line.name.split(" ").slice(-1)[0]));
    g.append(label);
    g.append(msSvg("title", {}, `${line.name}: ${line.points[last]} points`));
    svg.append(g);
  });
  section.append(svg, msChampionshipTransport(svg, race, x, y, pad, plotH));
  return section;
}

/** MotoGP team names to their make (the colour key), e.g. "Ducati Lenovo Team" → Ducati. */
function msMotoMake(team) {
  return Object.keys(msMakeColors).find((make) => String(team || "").toLowerCase().includes(make.toLowerCase())) || team;
}

/** Top-five points bars for an overview card (summary.json's top). */
function msTopBars(seriesId, top) {
  const rows = (top || []).filter((row) => Number.isFinite(row.points));
  if (!rows.length) return null;
  const max = Math.max(...rows.map((row) => row.points)) || 1;
  const list = element("ol", "msv-top");
  for (const row of rows) {
    const li = element("li");
    const key = seriesId === "f1" ? row.team : seriesId === "motogp" ? msMotoMake(row.team) : "";
    if (key) li.style.setProperty("--c", msWinColor(seriesId, key));
    const name = element("span", "msv-top-name", row.name.split(", ")[0].split(" ").slice(-1)[0] + (row.name.includes(", ") ? " +" : ""));
    name.title = row.name;
    const bar = element("span", "msv-top-bar");
    bar.style.setProperty("--v", `${(row.points / max) * 100}%`);
    li.append(name, bar, element("b", "", Number(row.points).toLocaleString()));
    list.append(li);
  }
  return list;
}
