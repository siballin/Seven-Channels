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
