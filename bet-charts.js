// Reusable SVG charts for the Betting channel (no chart library). Each function takes data and options and returns an
// element with an accessible label; colors come from CSS (betting.css) so they follow the light/dark theme and accent.

const betSvgNs = "http://www.w3.org/2000/svg";

function betSvg(tag, attributes = {}, text) {
  const node = document.createElementNS(betSvgNs, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Small trend line. values: numbers (nulls are skipped). Shows nothing (and says why to screen readers) with < 3 points.
 * options: { label, tone: "auto" | "up" | "down" | "flat", zero: draw a zero baseline when the range crosses 0 }
 */
function betSparkline(values, { label = "Trend", tone = "auto", zero = true, width = 120, height = 32 } = {}) {
  const points = values.map((value, index) => [index, value]).filter(([, value]) => typeof value === "number" && Number.isFinite(value));
  if (points.length < 3) {
    const empty = element("span", "bt-spark is-empty");
    empty.setAttribute("aria-hidden", "true");
    return empty;
  }
  const ys = points.map(([, value]) => value);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const pad = 3;
  const x = (index) => pad + (index - points[0][0]) * (width - pad * 2) / Math.max(1, points.at(-1)[0] - points[0][0]);
  const y = (value) => pad + (max - value) * (height - pad * 2) / (max - min);
  const direction = tone !== "auto" ? tone : ys.at(-1) > ys[0] ? "up" : ys.at(-1) < ys[0] ? "down" : "flat";
  const svg = betSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: `bt-spark is-${direction}`, role: "img", "aria-label": label, preserveAspectRatio: "none" });
  if (zero && min < 0 && max > 0) svg.append(betSvg("line", { x1: 0, x2: width, y1: y(0), y2: y(0), class: "bt-spark-zero" }));
  const path = points.map(([index, value]) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  svg.append(betSvg("polygon", { points: `${x(points[0][0])},${height} ${path} ${x(points.at(-1)[0])},${height}`, class: "bt-spark-area" }),
    betSvg("polyline", { points: path, class: "bt-spark-line" }),
    betSvg("circle", { cx: x(points.at(-1)[0]), cy: y(ys.at(-1)), r: 2.4, class: "bt-spark-dot" }));
  return svg;
}

/** Placeholder blocks shown while data loads (instead of a spinner). kind: "card" | "row" | "line". */
function betSkeleton(count = 3, kind = "card") {
  const wrap = element("div", `bt-skeletons is-${kind}`);
  wrap.setAttribute("aria-busy", "true");
  wrap.setAttribute("role", "status");
  wrap.append(element("span", "bt-sr", "Loading…"));
  for (let index = 0; index < count; index++) wrap.append(element("span", `bt-skeleton is-${kind}`));
  return wrap;
}

// Draws `build(width)` at the wrapper's real pixel width and redraws when that width changes, so axis text and bars
// keep their size at any card width (no stretched SVG text). build returns the SVG element to show.
function betResponsive(wrap, build, fallback = 600) {
  let drawn = 0;
  const draw = (width) => {
    const rounded = Math.max(240, Math.round(width));
    if (Math.abs(rounded - drawn) < 4) return;
    drawn = rounded;
    const svg = build(rounded);
    const old = wrap.querySelector(":scope > svg");
    if (old) old.replaceWith(svg); else wrap.prepend(svg);
  };
  draw(fallback);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver((items) => { const width = items[0]?.contentRect.width; if (width) draw(width); }).observe(wrap);
  }
}

// Shared HTML tooltip for a chart wrapper; position is a fraction (0–1) across the plot.
function betTooltip(wrap) {
  const tip = element("div", "bt-tip");
  tip.setAttribute("role", "status");
  tip.hidden = true;
  wrap.append(tip);
  return {
    show(lines, fraction, top = 0) {
      tip.replaceChildren(...lines.map((line, index) => element(index ? "span" : "strong", "", line)));
      tip.hidden = false;
      tip.style.left = `${Math.min(92, Math.max(8, fraction * 100))}%`;
      tip.style.top = `${top}px`;
    },
    hide() { tip.hidden = true; },
  };
}

/**
 * Game-by-game bars against a threshold (a prop line).
 * games: [{ value, label, tip: [lines] }] oldest → newest; value null = no stat (drawn as a gap, not a zero).
 * options: { line, side: "over" | "under", label }
 * Bars that clear the line in the chosen direction are "hit", exactly on the line "push", otherwise "miss".
 * Arrow keys move through the games when the chart has focus; the tooltip shows each game.
 */
function betBarChart(games, { line = null, side = "over", label = "Game-by-game results" } = {}) {
  const wrap = element("div", "bt-chart bt-bars");
  if (!games.length) {
    wrap.append(element("p", "bt-note", "No games in this window."));
    return wrap;
  }
  const tip = betTooltip(wrap);
  let active = -1;
  let bars = [];
  const outcome = (value) => {
    if (typeof value !== "number" || line === null) return "neutral";
    if (value === line) return "push";
    return (side === "under" ? value < line : value > line) ? "hit" : "miss";
  };
  const focus = (index) => {
    bars.forEach((bar, position) => bar.classList.toggle("is-active", position === index));
    active = index;
    if (index < 0) return tip.hide();
    const game = games[index];
    const result = outcome(game.value);
    tip.show([...(game.tip || [game.label]), typeof game.value === "number" ? (line === null ? "" : result === "push" ? "Push (exactly the line)" : result === "hit" ? "Cleared the line" : "Missed the line") : "No stat recorded"].filter(Boolean),
      (index + 0.5) / games.length);
  };
  betResponsive(wrap, (width) => {
  const height = 170;
  const pad = { top: 16, right: 8, bottom: 22, left: 30 };
  const values = games.map((game) => game.value).filter((value) => typeof value === "number");
  const max = Math.max(1, ...(values.length ? values : [0]), line ?? 0) * 1.12;
  const y = (value) => pad.top + (1 - value / max) * (height - pad.top - pad.bottom);
  const slot = (width - pad.left - pad.right) / games.length;
  const labelEvery = Math.max(1, Math.ceil(games.length / Math.max(4, Math.floor((width - pad.left) / 42))));
  const svg = betSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "bt-bars-svg", role: "img", tabindex: "0", "aria-label": label });
  const ticks = [0, max / 2 / 1.12, max / 1.12].map((value) => Math.round(value));
  for (const tick of [...new Set(ticks)]) {
    svg.append(betSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(tick), y2: y(tick), class: "bt-grid-line" }),
      betSvg("text", { x: pad.left - 6, y: y(tick) + 3, "text-anchor": "end", class: "bt-axis" }, String(tick)));
  }
  bars = games.map((game, index) => {
    const barWidth = Math.min(slot * 0.68, 34);
    const x = pad.left + index * slot + (slot - barWidth) / 2;
    const group = betSvg("g", { class: `bt-bar is-${outcome(game.value)}` });
    if (typeof game.value === "number") {
      const top = y(Math.max(game.value, 0));
      group.append(betSvg("rect", { x, y: top, width: barWidth, height: Math.max(1.5, y(0) - top), rx: 2 }));
      if (slot >= 16) group.append(betSvg("text", { x: x + barWidth / 2, y: top - 4, "text-anchor": "middle", class: "bt-bar-value" }, String(game.value)));
    } else {
      group.append(betSvg("text", { x: x + barWidth / 2, y: y(0) - 4, "text-anchor": "middle", class: "bt-bar-value is-missing" }, "–"));
    }
    if ((games.length - 1 - index) % labelEvery === 0) {
      group.append(betSvg("text", { x: x + barWidth / 2, y: height - 6, "text-anchor": "middle", class: "bt-axis" }, game.label));
    }
    // A full-height hit area makes small bars easy to hover.
    group.append(betSvg("rect", { x: pad.left + index * slot, y: pad.top, width: slot, height: height - pad.top - pad.bottom, class: "bt-hit-area" }));
    svg.append(group);
    return group;
  });
  if (line !== null) {
    svg.append(betSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(line), y2: y(line), class: "bt-threshold" }),
      betSvg("text", { x: width - pad.right, y: y(line) - 4, "text-anchor": "end", class: "bt-threshold-label" }, String(line)));
  }
  bars.forEach((bar, index) => {
    bar.addEventListener("pointerenter", () => focus(index));
    bar.addEventListener("click", () => focus(index));
  });
  svg.addEventListener("pointerleave", () => { if (document.activeElement !== svg) focus(-1); });
  svg.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? games.length - 1
      : Math.min(games.length - 1, Math.max(0, (active < 0 ? games.length : active) + (event.key === "ArrowRight" ? 1 : -1)));
    focus(next);
  });
  svg.addEventListener("focus", () => { if (active < 0) focus(games.length - 1); });
  svg.addEventListener("blur", () => focus(-1));
  active = -1;
  return svg;
  });
  return wrap;
}

/**
 * Line chart with one or more series over the same x positions and a crosshair tooltip.
 * series: [{ name, values: [number|null], className }]; labels: x labels; options: { label, format, reference: { value, label } }.
 */
let betClipCount = 0;
function betLineChart(series, labels, { label = "Trend", format = (value) => String(value), reference = null, height = 150 } = {}) {
  const wrap = element("div", "bt-chart bt-lines");
  const all = series.flatMap((item) => item.values).filter((value) => typeof value === "number");
  if (labels.length < 2 || !all.length) {
    wrap.append(element("p", "bt-note", "Not enough games to draw a trend."));
    return wrap;
  }
  const tip = betTooltip(wrap);
  betResponsive(wrap, (width) => {
  const pad = { top: 12, right: 10, bottom: 20, left: 34 };
  let min = Math.min(...all, reference?.value ?? Infinity);
  let max = Math.max(...all, reference?.value ?? -Infinity);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  // Keep a zero floor only for series that never go negative (counts, minutes); profit curves need room below 0.
  min = min >= 0 ? Math.max(0, min - span * 0.1) : min - span * 0.1;
  max += span * 0.1;
  const x = (index) => pad.left + index * (width - pad.left - pad.right) / (labels.length - 1);
  const y = (value) => pad.top + (max - value) * (height - pad.top - pad.bottom) / (max - min);
  const svg = betSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "bt-lines-svg", role: "img", tabindex: "0", "aria-label": label });
  for (const value of [min + (max - min) * 0.1, (min + max) / 2, max - (max - min) * 0.1]) {
    svg.append(betSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value), class: "bt-grid-line" }),
      betSvg("text", { x: pad.left - 6, y: y(value) + 3, "text-anchor": "end", class: "bt-axis" }, format(value)));
  }
  if (reference) {
    svg.append(betSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(reference.value), y2: y(reference.value), class: "bt-threshold" }));
  }
  for (const item of series) {
    // Gaps (null) split the line instead of dropping to zero.
    let segment = [];
    const flush = () => {
      if (segment.length > 1) {
        // area: fill between the line and the reference (or the bottom), under the line.
        if (item.area) {
          // Above the reference the fill is the gain colour, below it the loss colour (two clipped copies).
          const base = y(reference ? reference.value : min);
          const first = segment[0].split(",")[0];
          const last = segment[segment.length - 1].split(",")[0];
          const points = `${first},${base.toFixed(1)} ${segment.join(" ")} ${last},${base.toFixed(1)}`;
          const id = `bt-clip-${++betClipCount}`;
          const defs = betSvg("defs");
          const above = betSvg("clipPath", { id: `${id}-a` });
          above.append(betSvg("rect", { x: 0, y: 0, width, height: Math.max(0, base) }));
          const below = betSvg("clipPath", { id: `${id}-b` });
          below.append(betSvg("rect", { x: 0, y: base, width, height: Math.max(0, height - base) }));
          defs.append(above, below);
          svg.append(defs,
            betSvg("polygon", { points, class: "bt-area is-gain", "clip-path": `url(#${id}-a)` }),
            betSvg("polygon", { points, class: "bt-area is-loss", "clip-path": `url(#${id}-b)` }));
        }
        svg.append(betSvg("polyline", { points: segment.join(" "), class: `bt-series ${item.className || ""}` }));
      }
      segment = [];
    };
    item.values.forEach((value, index) => {
      if (typeof value === "number") segment.push(`${x(index).toFixed(1)},${y(value).toFixed(1)}`);
      else flush();
    });
    flush();
  }
  svg.append(betSvg("text", { x: pad.left, y: height - 4, class: "bt-axis" }, labels[0]),
    betSvg("text", { x: width - pad.right, y: height - 4, "text-anchor": "end", class: "bt-axis" }, labels.at(-1)));
  const cross = betSvg("line", { x1: 0, x2: 0, y1: pad.top, y2: height - pad.bottom, class: "bt-crosshair" });
  cross.style.display = "none";
  svg.append(cross);
  let active = -1;
  const focus = (index) => {
    active = index;
    if (index < 0) { cross.style.display = "none"; tip.hide(); return; }
    cross.setAttribute("x1", x(index));
    cross.setAttribute("x2", x(index));
    cross.style.display = "";
    tip.show([labels[index], ...series.map((item) => `${item.name}: ${typeof item.values[index] === "number" ? format(item.values[index]) : "—"}`)], index / (labels.length - 1));
  };
  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const fraction = (event.clientX - box.left) / box.width;
    const position = (fraction * width - pad.left) / (width - pad.left - pad.right);
    focus(Math.max(0, Math.min(labels.length - 1, Math.round(position * (labels.length - 1)))));
  });
  svg.addEventListener("pointerleave", () => { if (document.activeElement !== svg) focus(-1); });
  svg.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    focus(Math.max(0, Math.min(labels.length - 1, (active < 0 ? labels.length - 1 : active) + (event.key === "ArrowRight" ? 1 : -1))));
  });
  svg.addEventListener("focus", () => focus(labels.length - 1));
  svg.addEventListener("blur", () => focus(-1));
  return svg;
  });
  if (series.length > 1) {
    const legend = element("div", "bt-legend");
    for (const item of series) legend.append(element("span", `bt-legend-item ${item.className || ""}`, item.name));
    wrap.append(legend);
  }
  return wrap;
}

/** Two values side by side on one scale (matchup comparisons). better: "higher" | "lower" marks which side leads. */
function betCompareBars(rows, { leftLabel, rightLabel } = {}) {
  const table = element("div", "bt-compare");
  table.setAttribute("role", "table");
  const head = element("div", "bt-compare-row is-head");
  head.setAttribute("role", "row");
  for (const text of [leftLabel || "", "", rightLabel || ""]) {
    const cell = element("span", "", text);
    cell.setAttribute("role", "columnheader");
    head.append(cell);
  }
  table.append(head);
  for (const row of rows) {
    const line = element("div", "bt-compare-row");
    line.setAttribute("role", "row");
    const max = Math.max(Math.abs(row.left ?? 0), Math.abs(row.right ?? 0), 1e-9);
    const leads = (a, b) => typeof a === "number" && typeof b === "number" && a !== b && (row.better === "lower" ? a < b : a > b);
    const side = (value, other, className) => {
      const cell = element("span", `bt-compare-side ${className}${leads(value, other) ? " is-better" : ""}`);
      cell.setAttribute("role", "cell");
      const bar = element("i", "");
      bar.style.setProperty("--size", typeof value === "number" ? `${Math.abs(value) / max * 100}%` : "0%");
      cell.append(bar, element("b", "", typeof value === "number" ? (row.format ? row.format(value) : String(value)) : "—"));
      return cell;
    };
    const name = element("span", "bt-compare-label", row.label);
    name.setAttribute("role", "rowheader");
    line.append(side(row.left, row.right, "is-left"), name, side(row.right, row.left, "is-right"));
    table.append(line);
  }
  return table;
}

/**
 * Bars above and below zero (profit / loss per period). points: [{ value, label, tip: [lines] }] oldest → newest.
 */
function betSignedBars(points, { label = "Profit and loss", format = (value) => String(value) } = {}) {
  const wrap = element("div", "bt-chart bt-signed");
  if (!points.length) {
    wrap.append(element("p", "bt-note", "Nothing settled in this range yet."));
    return wrap;
  }
  const tip = betTooltip(wrap);
  let bars = [];
  let active = -1;
  const focus = (index) => {
    bars.forEach((bar, position) => bar.classList.toggle("is-active", position === index));
    active = index;
    if (index < 0) return tip.hide();
    tip.show(points[index].tip || [points[index].label, format(points[index].value)], (index + 0.5) / points.length);
  };
  betResponsive(wrap, (width) => {
    const height = 180;
    const pad = { top: 12, right: 8, bottom: 22, left: 46 };
    const values = points.map((point) => point.value);
    let max = Math.max(0, ...values);
    let min = Math.min(0, ...values);
    if (max === min) { max += 1; min -= 1; }
    const span = max - min;
    max += span * 0.08;
    min -= span * 0.08;
    const y = (value) => pad.top + (max - value) * (height - pad.top - pad.bottom) / (max - min);
    const slot = (width - pad.left - pad.right) / points.length;
    const svg = betSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "bt-signed-svg", role: "img", tabindex: "0", "aria-label": label });
    for (const value of [max - span * 0.08, 0, min + span * 0.08]) {
      svg.append(betSvg("line", { x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value), class: value === 0 ? "bt-zero-line" : "bt-grid-line" }));
      // A label too close to the zero line's would overlap it.
      if (value === 0 || Math.abs(y(value) - y(0)) >= 14) svg.append(betSvg("text", { x: pad.left - 6, y: y(value) + 3, "text-anchor": "end", class: "bt-axis" }, format(value)));
    }
    const every = Math.max(1, Math.ceil(points.length / Math.max(3, Math.floor((width - pad.left) / 56))));
    bars = points.map((point, index) => {
      const barWidth = Math.max(2, Math.min(slot * 0.7, 40));
      const x = pad.left + index * slot + (slot - barWidth) / 2;
      const group = betSvg("g", { class: `bt-bar ${point.value > 0 ? "is-hit" : point.value < 0 ? "is-miss" : "is-push"}` });
      const top = y(Math.max(point.value, 0));
      group.append(betSvg("rect", { x, y: top, width: barWidth, height: Math.max(1.5, Math.abs(y(point.value) - y(0))), rx: 2 }));
      if ((points.length - 1 - index) % every === 0) group.append(betSvg("text", { x: x + barWidth / 2, y: height - 6, "text-anchor": "middle", class: "bt-axis" }, point.label));
      group.append(betSvg("rect", { x: pad.left + index * slot, y: pad.top, width: slot, height: height - pad.top - pad.bottom, class: "bt-hit-area" }));
      group.addEventListener("pointerenter", () => focus(index));
      svg.append(group);
      return group;
    });
    svg.addEventListener("pointerleave", () => { if (document.activeElement !== svg) focus(-1); });
    svg.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      focus(Math.max(0, Math.min(points.length - 1, (active < 0 ? points.length : active) + (event.key === "ArrowRight" ? 1 : -1))));
    });
    svg.addEventListener("focus", () => focus(points.length - 1));
    svg.addEventListener("blur", () => focus(-1));
    active = -1;
    return svg;
  });
  return wrap;
}

/**
 * Calendar of daily results (GitHub-style): weeks as columns, Monday–Sunday rows, green for profit, red for loss.
 * days: Map "YYYY-MM-DD" -> { net, bets }; end: last day shown; weeks: how many weeks back.
 */
function betCalendarHeatmap(days, { end, weeks = 53, format = (value) => String(value), label = "Daily profit and loss" } = {}) {
  const wrap = element("div", "bt-chart bt-calendar");
  const last = new Date(`${end}T12:00:00Z`);
  const lastMonday = new Date(last);
  lastMonday.setUTCDate(last.getUTCDate() - ((last.getUTCDay() + 6) % 7));
  const first = new Date(lastMonday);
  first.setUTCDate(first.getUTCDate() - (weeks - 1) * 7);
  const peak = Math.max(0.01, ...[...days.values()].map((day) => Math.abs(day.net)));
  const cell = 12;
  const gap = 3;
  const left = 26;
  const top = 16;
  const width = left + weeks * (cell + gap);
  const height = top + 7 * (cell + gap);
  const svg = betSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "bt-calendar-svg", role: "img", "aria-label": label });
  ["Mon", "", "Wed", "", "Fri", "", ""].forEach((name, row) => {
    if (name) svg.append(betSvg("text", { x: 0, y: top + row * (cell + gap) + cell - 2, class: "bt-axis" }, name));
  });
  let lastMonth = "";
  const tip = betTooltip(wrap);
  for (let week = 0; week < weeks; week++) {
    for (let row = 0; row < 7; row++) {
      const date = new Date(first);
      date.setUTCDate(first.getUTCDate() + week * 7 + row);
      if (date > last) continue;
      const key = date.toISOString().slice(0, 10);
      if (row === 0 && key.slice(0, 7) !== lastMonth) {
        lastMonth = key.slice(0, 7);
        svg.append(betSvg("text", { x: left + week * (cell + gap), y: 10, class: "bt-axis" }, date.toLocaleDateString(undefined, { month: "short", timeZone: "UTC" })));
      }
      const day = days.get(key);
      const strength = day ? Math.min(1, 0.25 + 0.75 * Math.abs(day.net) / peak) : 0;
      const rect = betSvg("rect", { x: left + week * (cell + gap), y: top + row * (cell + gap), width: cell, height: cell, rx: 2.5,
        class: `bt-day ${!day ? "is-empty" : day.net > 0.004 ? "is-up" : day.net < -0.004 ? "is-down" : "is-flat"}` });
      if (day) rect.style.setProperty("--strength", strength.toFixed(2));
      const text = day ? [date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }), `${format(day.net)} · ${day.bets} bet${day.bets === 1 ? "" : "s"} settled`] : null;
      if (text) {
        rect.append(betSvg("title", {}, text.join(" — ")));
        rect.addEventListener("pointerenter", () => tip.show(text, (week + 0.5) / weeks));
      }
      svg.append(rect);
    }
  }
  svg.addEventListener("pointerleave", () => tip.hide());
  const scroller = element("div", "bt-calendar-scroll");
  scroller.append(svg);
  wrap.prepend(scroller);
  requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
  return wrap;
}

/** Donut of shares. segments: [{ label, value, className }]; the center shows `center`. */
function betDonut(segments, { label = "Share", center = "", sub = "" } = {}) {
  const wrap = element("div", "bt-donut");
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  const size = 120;
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const svg = betSvg("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img",
    "aria-label": `${label}: ${segments.map((segment) => `${segment.label} ${total ? Math.round(segment.value / total * 100) : 0}%`).join(", ")}` });
  svg.append(betSvg("circle", { cx: size / 2, cy: size / 2, r: radius, class: "bt-donut-track" }));
  let offset = 0;
  for (const segment of segments) {
    if (!total || segment.value <= 0) continue;
    const length = segment.value / total * circumference;
    svg.append(betSvg("circle", { cx: size / 2, cy: size / 2, r: radius, class: `bt-donut-seg ${segment.className || ""}`,
      "stroke-dasharray": `${Math.max(0, length - 1.5)} ${circumference}`, "stroke-dashoffset": -offset, transform: `rotate(-90 ${size / 2} ${size / 2})` }));
    offset += length;
  }
  svg.append(betSvg("text", { x: size / 2, y: size / 2 + 2, "text-anchor": "middle", class: "bt-donut-center" }, center),
    betSvg("text", { x: size / 2, y: size / 2 + 17, "text-anchor": "middle", class: "bt-axis" }, sub));
  const legend = element("ul", "bt-donut-legend");
  for (const segment of segments) {
    const item = element("li", segment.className || "");
    item.append(element("i", ""), element("span", "", segment.label), element("b", "", total ? `${Math.round(segment.value / total * 100)}%` : "—"));
    legend.append(item);
  }
  wrap.append(svg, legend);
  return wrap;
}
