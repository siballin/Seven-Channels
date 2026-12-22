function msCircuitTrace(circuit) {
  const figure = element("figure", "ms-track");
  const svg = msSvg("svg", {
    viewBox: "0 0 360 234",
    role: "img",
    "aria-label": circuit + " circuit outline",
    width: "100%",
  });
  const path = msSvg("path", {
    d: scCircuits[circuit],
    stroke: "#be3329",
    "stroke-width": 5,
    fill: "none",
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
  });
  svg.append(
    msSvg("path", {
      d: scCircuits[circuit],
      stroke: "#dae0e9",
      "stroke-width": 10,
      fill: "none",
      "stroke-linejoin": "round",
    }),
    path,
  );
  const credit = element("a", "", "Circuit outline · Tomislav Bacinger");
  credit.href = "https://github.com/bacinger/f1-circuits";
  const caption = element("figcaption", "");
  caption.append(credit);
  figure.append(svg, caption);
  channelMotion.trace(path, "track:" + circuit);
  return figure;
}
const scLapCache = new Map();
async function msGetLaps(season, round, slot) {
  const key = season + "/" + round.round;
  if (scLapCache.has(key)) return scLapCache.get(key);
  const laps = new Map();
  let offset = 0,
    total = 1;
  while (offset < total && offset < 4000) {
    if (!slot.isConnected) return [];
    if (offset) await new Promise((resolve) => setTimeout(resolve, 360));
    const result = await fetch("https://api.jolpi.ca/ergast/f1/" + key + "/laps.json?limit=100&offset=" + offset, {
      signal: AbortSignal.timeout(12000),
    });
    if (!result.ok) throw new Error("Lap feed unavailable");
    const { MRData: data } = await result.json(),
      race = data.RaceTable.Races[0];
    if (
      !race ||
      !Number.isFinite(Date.parse(race.date)) ||
      !Number.isFinite(Date.parse(round.start)) ||
      String(race.season) !== String(season) ||
      String(race.round) !== String(round.round) ||
      Math.abs(Date.parse(race.date) - Date.parse(round.start)) > 172800000
    )
      throw new Error("No matching race");
    if (
      Number(data.offset) !== offset ||
      !Number.isInteger(+data.total) ||
      +data.total < 1 ||
      (offset > 0 && +data.total !== total)
    )
      throw new Error("Inconsistent timing feed");
    total = Number(data.total);
    let count = 0;
    for (const lap of race.Laps || []) {
      const timing = laps.get(+lap.number) || new Map();
      for (const t of lap.Timings) {
        timing.set(t.driverId, t);
        count++;
      }
      laps.set(+lap.number, timing);
    }
    if (!count) throw new Error("Missing timings");
    offset += count;
  }
  const frames = Array.from(laps, ([number, rows]) => ({
    number,
    rows: [...rows.values()].sort((a, b) => +a.position - +b.position),
  })).sort((a, b) => a.number - b.number);
  if (
    offset !== total ||
    !frames.length ||
    frames.some((frame, i) => frame.number !== i + 1) ||
    frames.reduce((count, frame) => count + frame.rows.length, 0) !== total
  )
    throw new Error("Incomplete timing feed");
  scLapCache.set(key, frames);
  return frames;
}
function msLapPanel(season, round) {
  const root = element("section", "ms-section sc-laps");
  const load = element("button", "sc-action", "Load lap replay"),
    status = element("p", "ms-muted", "Recorded lap positions · Jolpica F1");
  load.type = "button";
  root.append(load, status);
  load.onclick = async () => {
    load.disabled = true;
    status.textContent = "Loading lap times…";
    try {
      const frames = await msGetLaps(season, round, root);
      if (!root.isConnected || !frames.length) return;
      const list = element("div", "sc-lap-list"),
        rows = new Map();
      for (const frame of frames)
        for (const t of frame.rows)
          if (!rows.has(t.driverId)) {
            const row = element("div", "sc-lap-row");
            row.append(
              element("b", ""),
              element("span", "", t.driverId.replaceAll("_", " ")),
              element("small", ""),
            );
            rows.set(t.driverId, row);
            list.append(row);
          }
      const render = (n) => {
        const current = frames[Math.max(0, n - 1)];
        const recorded = new Set(current.rows.map((t) => t.driverId));
        for (const [id, row] of rows) row.hidden = !recorded.has(id);
        list.style.height = current.rows.length * 32 + "px";
        current.rows.forEach((t, i) => {
          const row = rows.get(t.driverId);
          row.style.transform = "translateY(" + i * 32 + "px)";
          row.firstChild.textContent = "P" + t.position;
          row.lastChild.textContent = t.time;
        });
        return "Lap " + current.number + " of " + frames.at(-1).number + " · Recorded times only";
      };
      const player = channelMotion.player("Replay laps", frames.length, 480, render);
      root.replaceChildren(element("h4", "", "Lap positions · Jolpica F1"), player, list);
      player.querySelector("button").click();
    } catch {
      load.disabled = false;
      status.textContent = "Lap times unavailable. Grid and finish positions are still shown above.";
    }
  };
  return root;
}
function msChampionshipTransport(svg, race, x, y, pad, plotH) {
  const lines = [...svg.querySelectorAll(".msv-line")];
  return channelMotion.player("Replay season", race.rounds.length, 660, (n) => {
    const i = Math.max(0, n - 1);
    const ends = race.lines.map((l) => y(n ? l.points[i] : 0)),
      labels = msSpreadLabels(ends, 20, pad.top + 6, pad.top + plotH);
    lines.forEach((group, j) => {
      const line = race.lines[j],
        end = n ? line.points[i] : 0;
      const [path, dot, leader, label, title] = group.children;
      path.setAttribute(
        "d",
        n
          ? line.points
              .slice(0, n)
              .map((v, k) => (k ? "L" : "M") + x(k) + "," + y(v))
              .join(" ")
          : "",
      );
      dot.setAttribute("cx", x(i));
      dot.setAttribute("cy", y(end));
      leader.setAttribute("x1", x(i) + 6);
      leader.setAttribute("y1", y(end));
      leader.setAttribute("x2", x(i) + 14);
      leader.setAttribute("y2", labels[j]);
      label.setAttribute("x", x(i) + 18);
      label.setAttribute("y", labels[j] + 4);
      label.firstChild.textContent = end + " ";
      title.textContent = line.name + " · " + end + " points";
    });
    const leading = race.lines.slice().sort((a, b) => b.points[i] - a.points[i]);
    return n
      ? "Round " +
          race.rounds[i] +
          " · " +
          leading.map((l) => l.name.split(" ").at(-1) + " " + l.points[i]).join(" · ")
      : "Before round one";
  });
}
