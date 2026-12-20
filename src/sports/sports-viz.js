// Sports charts for the Signal design: small visuals drawn only from what ESPN's feeds already carry.
// - svPeriodChart: points per period for both teams, as mirrored columns (away above the line, home below), from
//   each competitor's linescores. Used on the score cards (small, no labels) and the featured game (large, labelled).
// - svDecorateGameCard: team colours and the small period chart on a score card.
// - svMeter: a horizontal bar for a value out of a maximum (standings win percentage, game leaders).
// Pure helpers (svPeriods, svPeriodLabels, svTeamColors) are tested in tests/sports-viz.test.js.

// Regulation periods per league, so extra periods are labelled OT (or extra innings) instead of 5, 6…
const svRegulation = { nba: 4, wnba: 4, nfl: 4, cfb: 4, cbb: 2, wcbb: 4, nhl: 3, mlb: 9, epl: 2, laliga: 2, mls: 2 };

/** Competitors in away, home order. */
function svOrdered(competitors) {
  return [...(competitors || [])].sort((a, b) => (a?.homeAway === "away" ? -1 : b?.homeAway === "away" ? 1 : 0));
}

/** Points per period from a competitor's linescores (missing values count as 0 so both teams line up). */
function svPeriods(competitor) {
  const lines = Array.isArray(competitor?.linescores) ? competitor.linescores : [];
  return lines.map((line) => {
    const value = Number(line?.value ?? line?.displayValue);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  });
}

/** Labels for n periods: Q1…Q4 then OT, OT2 for four-quarter leagues; 1st…3rd then OT for hockey; innings as numbers. */
function svPeriodLabels(count, sport = "") {
  const regulation = svRegulation[sport] || 0;
  const labels = [];
  for (let index = 0; index < count; index++) {
    if (regulation && index >= regulation && sport !== "mlb") {
      const extra = index - regulation + 1;
      labels.push(extra === 1 ? "OT" : `OT${extra}`);
    } else if (regulation === 4) labels.push(`Q${index + 1}`);
    else if (regulation === 2) labels.push(`H${index + 1}`);
    else labels.push(String(index + 1));
  }
  return labels;
}

function svHex(value) {
  const hex = String(value || "").replace(/^#/, "");
  return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

function svDistance(a, b) {
  const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Team colours for away and home; the home side switches to its alternate colour when the two would look alike. */
function svTeamColors(away, home) {
  const a = svHex(away?.team?.color) || "#6b7385";
  let h = svHex(home?.team?.color) || "#a3abbd";
  const alternate = svHex(home?.team?.alternateColor);
  if (svDistance(a, h) < 90 && alternate && svDistance(a, alternate) > svDistance(a, h)) h = alternate;
  return [a, h];
}

/** The period chart, or null when the game has no linescores yet. */
function svPeriodChart(competitors, { large = false, sport = "" } = {}) {
  const [away, home] = svOrdered(competitors);
  if (!away || !home) return null;
  const a = svPeriods(away);
  const h = svPeriods(home);
  const count = Math.max(a.length, h.length);
  if (!count) return null;
  const max = Math.max(1, ...a, ...h);
  const labels = svPeriodLabels(count, sport);
  const awayName = away.team?.abbreviation || "Away";
  const homeName = home.team?.abbreviation || "Home";
  const chart = element("figure", `sv-periods${large ? " is-large" : ""}`);
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", `Points by period. ${awayName}: ${labels.map((label, index) => `${label} ${a[index] ?? 0}`).join(", ")}. ${homeName}: ${labels.map((label, index) => `${label} ${h[index] ?? 0}`).join(", ")}.`);
  chart.style.setProperty("--n", String(count));
  if (large) {
    const keys = element("figcaption", "sv-periods-key");
    keys.append(element("span", "is-away", `${awayName} above`), element("span", "", "Points by period"), element("span", "is-home", `${homeName} below`));
    chart.append(keys);
  }
  const columns = element("div", "sv-periods-cols");
  for (let index = 0; index < count; index++) {
    const awayValue = a[index] ?? 0;
    const homeValue = h[index] ?? 0;
    const column = element("div", "sv-period");
    column.title = `${labels[index]}: ${awayName} ${awayValue}, ${homeName} ${homeValue}`;
    const up = element("span", `sv-bar is-away${awayValue > homeValue ? " is-won" : ""}`);
    up.style.setProperty("--h", `${(awayValue / max) * 100}%`);
    const down = element("span", `sv-bar is-home${homeValue > awayValue ? " is-won" : ""}`);
    down.style.setProperty("--h", `${(homeValue / max) * 100}%`);
    if (large) {
      up.append(element("b", "", String(awayValue)));
      down.append(element("b", "", String(homeValue)));
    }
    const top = element("span", "sv-half is-top");
    top.append(up);
    const bottom = element("span", "sv-half is-bottom");
    bottom.append(down);
    column.append(top);
    if (large) column.append(element("small", "sv-period-label", labels[index]));
    column.append(bottom);
    columns.append(column);
  }
  chart.append(columns);
  return chart;
}

/** Team colours on a score card's rows and the small period chart under them. */
function svDecorateGameCard(card, competitors, sport = "") {
  if (!card || !Array.isArray(competitors)) return;
  const [away, home] = svOrdered(competitors);
  const [awayColor, homeColor] = svTeamColors(away, home);
  card.style.setProperty("--team-a", awayColor);
  card.style.setProperty("--team-b", homeColor);
  card.classList.add("sv-card");
  // Rows are in away, home order in every builder; each gets its team's colour.
  card.querySelectorAll(".game-team, .league-team").forEach((row, index) => row.style.setProperty("--team", index === 0 ? awayColor : homeColor));
  card.querySelector(".sv-periods")?.remove();
  const chart = svPeriodChart(competitors, { sport });
  if (chart) {
    const anchor = card.querySelector(".game-follow-controls, .league-follow");
    if (anchor) anchor.before(chart);
    else card.append(chart);
  }
}

/** A horizontal bar for value out of max (0 to 1 when max is 1). */
function svMeter(value, max = 1, label = "") {
  const meter = element("span", "sv-meter");
  const share = Number.isFinite(value) && max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  meter.style.setProperty("--v", `${share * 100}%`);
  meter.setAttribute("aria-hidden", "true");
  if (label) meter.title = label;
  return meter;
}

if (typeof module !== "undefined") module.exports = { svOrdered, svPeriods, svPeriodLabels, svTeamColors, svRegulation };
