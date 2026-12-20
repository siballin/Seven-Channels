// F1 visuals for the Motorsports channel (lazy, loaded after motorsports.js): a race-weekend hero, the starting
// grid, a grid-to-finish position chart and team-colored championship bars. Data: data/motorsports/f1.json
// (results with grid and finishing positions, standings). Also loads sports.css for the shared broadcast styling.

// ---------- pure helpers (also used by tests/motorsports-f1.test.js) ----------

// Team colors (each team's usual livery color; for decoration only).
const f1TeamColors = {
  Mercedes: "#27f4d2", Ferrari: "#e8002d", "Red Bull": "#3671c6", McLaren: "#ff8000", "Aston Martin": "#229971", "Alpine F1 Team": "#0093cc",
  Williams: "#64c4ff", "RB F1 Team": "#6692ff", Audi: "#f50537", "Haas F1 Team": "#b6babd", "Cadillac F1 Team": "#c9a54c", "Sauber": "#52e252",
};

function f1Color(team) {
  if (f1TeamColors[team]) return f1TeamColors[team];
  const key = Object.keys(f1TeamColors).find((name) => String(team || "").toLowerCase().includes(name.toLowerCase().replace(/ f1 team$/, "")));
  return key ? f1TeamColors[key] : "#8a93a6";
}

/** Did the car finish (classified) or retire? ESPN-style statuses: Finished, Lapped, +1 Lap, Retired, DNF, DSQ… */
function f1Classified(row) {
  return !/retired|dnf|did not|accident|collision|disqualified|dsq|dns|withdrew|engine|gearbox|hydraulics|brakes|power unit|spun/i.test(row.status || "") && row.pos != null;
}

/** Grid -> finish for each driver: { code, driver, team, grid (0 = pit lane), pos, delta (+ = places gained), classified }. */
function f1Changes(results) {
  return (results || []).map((row) => {
    const grid = Number(row.grid) || 0;
    const pos = Number(row.pos) || null;
    const classified = f1Classified(row);
    return { code: row.code || String(row.driver || "").split(" ").pop().slice(0, 3).toUpperCase(), driver: row.driver || "", team: row.team || "", number: row.number || "",
      grid, pos, classified, status: row.status || "", delta: classified && pos && grid ? grid - pos : null };
  });
}

/** Starting grid order: by grid slot, pit-lane starters (grid 0) last. */
function f1Grid(results) {
  return f1Changes(results).sort((a, b) => (a.grid || 99) - (b.grid || 99));
}

/** Biggest gainer and loser among classified finishers. */
function f1Movers(results) {
  const moved = f1Changes(results).filter((row) => row.delta !== null);
  if (!moved.length) return { gainer: null, loser: null };
  const gainer = [...moved].sort((a, b) => b.delta - a.delta || a.pos - b.pos)[0];
  const loser = [...moved].sort((a, b) => a.delta - b.delta || a.pos - b.pos)[0];
  return { gainer: gainer.delta > 0 ? gainer : null, loser: loser.delta < 0 ? loser : null };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { f1TeamColors, f1Color, f1Classified, f1Changes, f1Grid, f1Movers };
}

// ---------- page (browser) ----------

(function f1Styles() {
  if (typeof document === "undefined" || document.getElementById("sports-css")) return;
  const link = document.createElement("link");
  link.id = "sports-css";
  link.rel = "stylesheet";
  link.href = "src/sports/sports.css";
  document.head.append(link);
})();

const f1Svg = (tag, attributes = {}, text) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Race weekend hero: round, name, circuit, date, podium and the track map. */
function msF1Hero(round, data, trackMap = null) {
  const hero = element("header", "f1-hero");
  const podium = (round.results || []).filter((row) => row.pos && row.pos <= 3).sort((a, b) => a.pos - b.pos);
  if (podium[0]) hero.style.setProperty("--team", f1Color(podium[0].team));
  const copy = element("div", "f1-hero-copy");
  copy.append(element("span", "f1-hero-kicker", `Round ${round.round}${data.rounds?.length ? ` of ${data.rounds.length}` : ""} · ${data.season}`),
    element("h3", "f1-hero-title", round.name), element("p", "f1-hero-meta", [round.circuit, round.location, typeof motorsportsDate === "function" ? motorsportsDate(round.start) : ""].filter(Boolean).join(" · ")));
  if (podium.length) {
    const list = element("ol", "f1-podium");
    for (const row of podium) {
      const item = element("li", `is-p${row.pos}`);
      item.style.setProperty("--team", f1Color(row.team));
      item.append(element("b", "", `P${row.pos}`), element("strong", "", row.driver), element("small", "", `${row.team}${row.pos === 1 && row.time ? ` · ${row.time}` : ""}`));
      list.append(item);
    }
    copy.append(list);
  } else if (typeof motorsportsCountdown === "function" && motorsportsCountdown(round.start)) {
    copy.append(element("p", "f1-hero-countdown", `Lights out ${motorsportsCountdown(round.start)}`));
  }
  hero.append(copy);
  if (trackMap) {
    trackMap.classList.add("f1-hero-track");
    hero.append(trackMap);
  }
  return hero;
}

/** Starting grid: two staggered columns, as the cars line up; pit-lane starters below. */
function msF1GridView(results) {
  const order = f1Grid(results);
  if (!order.some((row) => row.grid)) return null;
  const section = element("section", "ms-section f1-grid-section");
  section.append(element("h4", "", "Starting grid"));
  const grid = element("ol", "f1-grid");
  grid.setAttribute("aria-label", "Starting grid, pole position first");
  for (const row of order.filter((item) => item.grid)) {
    const slot = element("li", `f1-slot ${row.grid % 2 ? "is-left" : "is-right"}`);
    slot.style.setProperty("--team", f1Color(row.team));
    slot.title = `${row.driver} · ${row.team}${row.pos ? ` · finished P${row.pos}` : ""}`;
    slot.append(element("b", "", String(row.grid)), element("strong", "", row.code), element("small", "", row.team.replace(/ F1 Team$/, "")));
    grid.append(slot);
  }
  section.append(grid);
  const pit = order.filter((item) => !item.grid);
  if (pit.length) section.append(element("p", "ms-muted", `Pit lane: ${pit.map((row) => row.driver).join(", ")}`));
  return section;
}

/** Grid -> finish slope chart; retirements end in the DNF lane. */
function msF1PositionChart(results) {
  const rows = f1Changes(results).filter((row) => row.grid || row.pos);
  if (rows.length < 4) return null;
  const section = element("section", "ms-section f1-positions");
  section.append(element("h4", "", "Grid to finish"));
  const { gainer, loser } = f1Movers(results);
  if (gainer || loser) {
    const tiles = element("div", "f1-movers");
    if (gainer) tiles.append(element("span", "is-up", `▲ ${gainer.driver} gained ${gainer.delta} (P${gainer.grid} → P${gainer.pos})`));
    if (loser) tiles.append(element("span", "is-down", `▼ ${loser.driver} lost ${-loser.delta} (P${loser.grid} → P${loser.pos})`));
    section.append(tiles);
  }
  const count = Math.max(rows.length, ...rows.map((row) => row.grid || 0));
  const rowHeight = 18;
  const height = (count + 1) * rowHeight + 16;
  const width = 420;
  const left = 70;
  const right = width - 70;
  const y = (slot) => 14 + (slot - 1) * rowHeight;
  const svg = f1Svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "f1-slope", role: "img", "aria-label": "Starting position to finishing position for each driver" });
  svg.append(f1Svg("text", { x: left, y: 8, "text-anchor": "middle", class: "f1-axis" }, "Grid"), f1Svg("text", { x: right, y: 8, "text-anchor": "middle", class: "f1-axis" }, "Finish"));
  const dnfY = y(count + 1);
  for (const row of rows) {
    const color = f1Color(row.team);
    const startY = row.grid ? y(row.grid) : dnfY;
    const endY = row.classified && row.pos ? y(row.pos) : dnfY;
    const group = f1Svg("g", { class: `f1-line${row.classified ? "" : " is-out"}`, style: `--c:${color}` });
    group.append(f1Svg("title", {}, `${row.driver}: ${row.grid ? `P${row.grid}` : "pit lane"} → ${row.classified ? `P${row.pos}` : row.status}`));
    group.append(f1Svg("line", { x1: left, y1: startY, x2: right, y2: endY }),
      f1Svg("circle", { cx: left, cy: startY, r: 3.5 }), f1Svg("circle", { cx: right, cy: endY, r: 3.5 }),
      f1Svg("text", { x: left - 8, y: startY + 4, "text-anchor": "end", class: "f1-code" }, `${row.grid || "PL"} ${row.code}`));
    if (row.classified) group.append(f1Svg("text", { x: right + 8, y: endY + 4, class: "f1-code" }, `${row.code} ${row.pos}`));
    svg.append(group);
  }
  if (rows.some((row) => !row.classified)) svg.append(f1Svg("text", { x: right + 8, y: dnfY + 4, class: "f1-code is-out" }, "DNF"));
  const wrap = element("div", "f1-slope-wrap");
  wrap.append(svg);
  section.append(wrap);
  return section;
}

/** Championship bars colored by team (top ten drivers, every constructor). */
function msF1StandingsBars(group) {
  const tables = group.standings || [];
  if (!tables.length) return null;
  const wrap = element("div", "f1-bars");
  for (const table of tables) {
    const drivers = /driver/i.test(table.title);
    const rows = (table.rows || []).slice(0, drivers ? 10 : 12);
    if (!rows.length) continue;
    const max = Math.max(1, ...rows.map((row) => Number(row.points) || 0));
    const section = element("section", "f1-bar-group");
    section.append(element("h4", "", drivers ? "Drivers' championship" : "Constructors' championship"));
    const list = element("ol", "f1-bar-list");
    for (const row of rows) {
      const team = drivers ? row.team : row.name;
      const item = element("li", "f1-bar");
      item.style.setProperty("--team", f1Color(team));
      item.style.setProperty("--w", `${(Number(row.points) || 0) / max * 100}%`);
      const gap = rows[0] && row !== rows[0] ? ` · −${Math.round((Number(rows[0].points) - Number(row.points)) * 10) / 10}` : "";
      item.append(element("b", "", String(row.pos)), element("span", "f1-bar-name", row.name), element("small", "", `${drivers ? `${team} · ` : ""}${row.wins ? `${row.wins} win${row.wins === 1 ? "" : "s"}` : ""}`.replace(/ · $/, "")),
        element("strong", "", `${Number(row.points)}${gap}`), element("i", "f1-bar-fill"));
      list.append(item);
    }
    section.append(list);
    wrap.append(section);
  }
  return wrap.childElementCount ? wrap : null;
}
