// Replay uses the feed's scoring order. A free throw changes the score without creating a field-goal marker.
function scoringReplay(plays, points, away, home, colors) {
  const root = element("section", "sc-run");
  const score = element("strong", "sc-run-score"),
    list = element("ol", "sc-run-list"),
    layout = element("div", "sc-run-layout");
  const court = sgcSvg("svg", { viewBox: "0 0 500 470", class: "sgc-court-svg", "aria-hidden": "true" });
  court.append(sgcCourt());
  const graph = sgcSvg("svg", {
    viewBox: "0 0 500 116",
    role: "img",
    "aria-label": "Home lead above the center line, away lead below",
  });
  const line = sgcSvg("path", { stroke: "currentColor", "stroke-width": 4, fill: "none" }),
    end = sgcSvg("circle", { r: 6 });
  graph.append(
    sgcSvg("path", { d: "M10 58H490", stroke: "currentColor", opacity: 0.35, "stroke-dasharray": "6 5" }),
    line,
    end,
  );
  const first = points[0],
    start = { away: first.away - first.awayDelta, home: first.home - first.homeDelta };
  const margin = (p) => p.home - p.away;
  const max = Math.max(1, ...[start, ...points].map((p) => Math.abs(margin(p))));
  const x = (i) => 10 + (480 * i) / points.length,
    y = (p) => 58 - (margin(p) * 46) / max;
  const marks = points.map((p, i) => {
    const play = plays[p.index],
      row = element("li", "", sgcQuarter(p.period) + " " + p.clock + " · " + (play.text || "Score"));
    list.append(row);
    const shot = sgcShots({ plays: [play] })[0];
    let marker;
    if (shot && shot.y <= 41.75) {
      marker = sgcSvg("g", { transform: "translate(" + shot.x * 10 + " " + (41.75 - shot.y) * 10 + ")" });
      marker.append(
        sgcSvg("circle", {
          r: 16,
          fill: p.homeDelta > 0 ? colors.home : colors.away,
          stroke: "white",
          "stroke-width": 2,
        }),
        sgcSvg(
          "text",
          {
            "text-anchor": "middle",
            y: 6,
            "font-size": 18,
            fill: "white",
            stroke: "#111",
            "stroke-width": 2,
            "paint-order": "stroke",
          },
          String(i + 1),
        ),
      );
      court.append(marker);
    }
    return { marker, row };
  });
  const paint = (n) => {
    const p = n ? points[n - 1] : start;
    score.textContent =
      (away.abbreviation || "Away") + " " + p.away + "   –   " + p.home + " " + (home.abbreviation || "Home");
    marks.forEach(({ marker, row }, i) => {
      if (marker) marker.style.display = i < n ? "" : "none";
      row.hidden = i >= n;
      row.classList.toggle("is-latest", i === n - 1);
    });
    line.setAttribute(
      "d",
      "M10 " +
        y(start) +
        points
          .slice(0, n)
          .map((r, i) => " H" + x(i + 1) + " V" + y(r))
          .join(""),
    );
    end.setAttribute("cx", x(n));
    end.setAttribute("cy", y(p));
    end.setAttribute("fill", margin(p) >= 0 ? colors.home : colors.away);
    return [
      n + " / " + points.length + " scores",
      margin(p) === 0
        ? "Tied"
        : ((margin(p) > 0 ? home : away).abbreviation || "Team") + " leads by " + Math.abs(margin(p)),
    ].join(" · ");
  };
  const transport = channelMotion.player("Play run", points.length, 1050, paint);
  const info = element("div", "sc-run-info");
  info.append(
    list,
    graph,
    element(
      "small",
      "sgc-note",
      "Lead after each score · " +
        (home.abbreviation || "Home") +
        " above, " +
        (away.abbreviation || "Away") +
        " below",
    ),
  );
  layout.append(court, info);
  root.append(score, transport, layout);
  paint(points.length);
  return root;
}
function playerRadar(players) {
  const box = element("section", "sc-radar"),
    labels = ["PTS", "REB", "AST", "STL", "BLK"],
    colors = ["#099989", "#da5940", "#8560e1"];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 340 300");
  svg.setAttribute("aria-hidden", "true");
  const axes = labels.map((k) => players.map((p) => p.career?.[k.toLowerCase()]));
  if (axes.some((v) => !v.every(Number.isFinite))) return null;
  const coord = (i, v) => [
    170 + 109 * v * Math.sin((i * 2 * Math.PI) / 5),
    151 - 109 * v * Math.cos((i * 2 * Math.PI) / 5),
  ];
  const shape = (scale, stroke, opacity) => {
    const poly = document.createElementNS(svg.namespaceURI, "polygon");
    poly.setAttribute("points", labels.map((_, i) => coord(i, scale(i)).join(",")).join(" "));
    poly.setAttribute("fill", stroke);
    poly.setAttribute("fill-opacity", opacity);
    poly.setAttribute("stroke", stroke);
    poly.setAttribute("stroke-width", opacity ? 2.6 : 0.5);
    if (opacity) poly.classList.add("sc-polygon");
    svg.append(poly);
  };
  for (const size of [0.25, 0.5, 0.75, 1]) shape(() => size, "currentColor", 0);
  labels.forEach((label, i) => {
    const t = document.createElementNS(svg.namespaceURI, "text"),
      [x, y] = coord(i, 1.23);
    t.setAttribute("x", x);
    t.setAttribute("y", y + 5);
    t.setAttribute("fill", "currentColor");
    t.setAttribute("text-anchor", "middle");
    t.textContent = label;
    svg.append(t);
  });
  const key = element("div", "");
  key.append(
    element("h3", "", "Career per game"),
    element("p", "", "Each spoke is relative to the highest average among these players."),
  );
  players.forEach((p, j) => {
    shape((i) => axes[i][j] / (Math.max(...axes[i]) || 1), colors[j], 0.16);
    const name = element("strong", "", p.name);
    name.style.borderLeft = "6px solid " + colors[j];
    key.append(name);
  });
  box.append(svg, key);
  return box;
}
