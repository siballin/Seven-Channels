// Performance Analytics for the Betting terminal (#betting/performance): a portfolio view of your tracked bets.
// Cumulative profit, ROI trend, results by day / week / month / year, a calendar of daily results, breakdowns by sport,
// market, sportsbook and bet type, and every result state. All maths come from bet-ledger.js (units; $ via unit size).

const btfPeriods = [["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]];
const btfStates = [["won", "Won"], ["lost", "Lost"], ["open", "Pending"], ["push", "Push"], ["void", "Void"], ["cashout", "Cashed out"]];
const btfTypeLabels = { straight: "Straight bets", prop: "Player props", parlay: "Parlays" };
let btfPeriod = "month";

function btfPeriodLabel(key, period) {
  if (period === "year") return key;
  if (period === "month") {
    const time = Date.parse(`${key}-01T12:00:00Z`);
    return Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" }) : key;
  }
  const time = Date.parse(`${key}T12:00:00Z`);
  const text = Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, { month: "numeric", day: "numeric", timeZone: "UTC" }) : key;
  return period === "week" ? `wk ${text}` : text;
}

function btfRecord(record) {
  return `${record.won}–${record.lost}${record.push + record.void ? `–${record.push + record.void}` : ""}${record.cashout ? ` · ${record.cashout} CO` : ""}`;
}

function btfMoney(units, unit) {
  return unit ? btMoney(units * unit) : "";
}

// Breakdown table with a signed bar per row (net units).
function btfBreakdown(title, groups, { labels = {}, unit = 0, note = "" } = {}) {
  const panel = btPanel(title, { span: "6", className: "btf-breakdown" });
  if (!groups.length) {
    panel.append(btEmpty("No bets yet."));
    return panel;
  }
  const peak = Math.max(0.01, ...groups.map((group) => Math.abs(group.net)));
  const wrap = element("div", "btp-table-wrap");
  const table = element("table", "btp-table btf-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const text of ["", "Bets", "Record", "Wagered", "Net", "ROI"]) headRow.append(element("th", "", text));
  head.append(headRow);
  const body = element("tbody");
  for (const group of groups) {
    const row = element("tr");
    const name = element("th", "", labels[group.name] || group.name);
    name.scope = "row";
    const net = element("td", `btf-net ${btTone(group.net)}`);
    const bar = element("i", "btf-bar");
    bar.style.setProperty("--size", `${Math.abs(group.net) / peak * 100}%`);
    net.append(bar, element("b", "", btUnits(group.net)));
    if (unit) net.title = btfMoney(group.net, unit);
    row.append(name, element("td", "", String(group.bets)), element("td", "", btfRecord(group.record)), element("td", "", btPlainUnits(group.wagered)), net,
      element("td", btTone(group.roi), btPercent(group.roi, { signed: true })));
    body.append(row);
  }
  table.append(head, body);
  wrap.append(table);
  panel.append(wrap);
  if (note) panel.append(element("p", "bt-note", note));
  return panel;
}

function createBettingPortfolio(ctx) {
  const unit = ctx.unitSize || 0;
  const rows = betLedgerRows(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const summary = betLedgerSummary(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const root = element("div", "bt-stack btf");
  root.append(createBettingKpis(ctx));

  if (!rows.length) {
    root.append(btEmpty("No bets match these filters yet. Add or import bets in the Bet Tracker.", btLink("Open the Bet Tracker", "#betting/bets", "bt-button")));
    if (ctx.performance) root.append(btfClassic(ctx));
    return root;
  }

  // Secondary figures.
  const streaks = bettingStats(ctx.entries, { sport: bettingView.sport, type: bettingView.type });
  const best = rows.filter((row) => row.status !== "open").sort((a, b) => b.profit - a.profit)[0];
  const strip = element("div", "btf-stats");
  const stat = (label, value, sub = "", tone = "") => {
    const box = element("div", `btf-stat ${tone}`.trim());
    box.append(element("span", "", label), element("strong", "", value), element("small", "", sub));
    strip.append(box);
  };
  stat("Average stake", summary.averageStake === null ? "—" : btPlainUnits(summary.averageStake), btfMoney(summary.averageStake || 0, unit));
  stat("Max drawdown", summary.maxDrawdown ? `−${summary.maxDrawdown.toFixed(2)}u` : "0.00u", "Largest drop from a running peak", summary.maxDrawdown ? "is-down" : "");
  stat("Current streak", streaks.streak.length ? `${streaks.streak.length}${streaks.streak.kind === "won" ? "W" : "L"}` : "—", `Longest ${streaks.longestWin}W · ${streaks.longestLoss}L`);
  stat("Best result", best && best.profit > 0 ? btUnits(best.profit) : "—", best && best.profit > 0 ? best.entry.title : "", best && best.profit > 0 ? "is-up" : "");
  root.append(strip);

  // States.
  const states = element("ul", "btf-states");
  states.setAttribute("aria-label", "Bets by result");
  for (const [status, label] of btfStates) {
    const item = element("li", `btf-state is-${status}`);
    item.append(element("i", ""), element("span", "", label), element("b", "", String(summary.record[status])));
    states.append(item);
  }
  root.append(states);

  const grid = element("div", "bt-grid");
  root.append(grid);

  // Cumulative P/L and ROI after each settled bet.
  const series = summary.series;
  const curve = btPanel("Cumulative profit / loss", { span: "8" });
  if (series.length >= 2) {
    curve.append(betLineChart([{ name: "Net (units)", values: series.map((point) => Math.round(point.net * 100) / 100), className: summary.net < 0 ? "is-loss" : "is-gain", area: true }],
      series.map((point) => point.date || "—"), { label: `Cumulative profit over ${series.length} settled bets, ending at ${btUnits(summary.net)}`,
        format: (value) => `${value > 0 ? "+" : ""}${value.toFixed(1)}u`, reference: { value: 0 }, height: 200 }));
    curve.append(element("p", "bt-note", `After each settled bet, in the order placed.${unit ? ` 1u = ${btMoney(unit)}.` : ""}`));
  } else {
    curve.append(btEmpty("Settle at least two bets to draw the curve."));
  }
  const roi = btPanel("ROI trend", { span: "4" });
  // The first few bets swing ROI wildly (one loss is −100%), so the line starts after the first ten.
  const roiFrom = series.length > 20 ? 10 : 0;
  if (series.length >= 2) {
    roi.append(betLineChart([{ name: "ROI %", values: series.map((point, index) => (point.roi === null || index < roiFrom ? null : Math.round(point.roi * 10) / 10)), className: "is-primary" }],
      series.map((point) => point.date || "—"), { label: `ROI after each settled bet, now ${btPercent(summary.roi, { signed: true })}`,
        format: (value) => `${Math.round(value)}%`, reference: { value: 0 }, height: 200 }),
    element("p", "bt-note", `Net ÷ settled stakes. Pushes and voids aren’t counted as risked.${roiFrom ? ` Starts after the first ${roiFrom} bets, when one result no longer swings it.` : ""}`));
  } else {
    roi.append(btEmpty("Not enough settled bets yet."));
  }
  grid.append(curve, roi);

  // Periods.
  const periods = btPanel("Results by period", { span: "12" });
  const toggle = element("div", "bt-segmented");
  toggle.setAttribute("role", "group");
  toggle.setAttribute("aria-label", "Period");
  const periodBody = element("div", "bt-stack");
  for (const [id, label] of btfPeriods) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.period = id;
    button.addEventListener("click", () => { btfPeriod = id; drawPeriods(); });
    toggle.append(button);
  }
  periods.querySelector(".bt-panel-head").append(toggle);
  periods.append(periodBody);
  const drawPeriods = () => {
    for (const button of toggle.children) button.setAttribute("aria-pressed", String(button.dataset.period === btfPeriod));
    const list = betLedgerPeriods(rows, btfPeriod);
    const recent = btfPeriod === "day" ? list.slice(-60) : btfPeriod === "week" ? list.slice(-52) : list;
    periodBody.replaceChildren(betSignedBars(recent.map((item) => ({ value: Math.round(item.net * 100) / 100, label: btfPeriodLabel(item.key, btfPeriod),
      tip: [btfPeriodLabel(item.key, btfPeriod), `${btUnits(item.net)}${unit ? ` (${btfMoney(item.net, unit)})` : ""}`, `${btfRecord(item.record)} · ROI ${btPercent(item.roi, { signed: true })}`, `Running total ${btUnits(item.cumulative)}`] })),
    { label: `${btfPeriods.find(([id]) => id === btfPeriod)[1]} profit and loss`, format: (value) => `${value > 0 ? "+" : ""}${value.toFixed(1)}u` }));
    const wrap = element("div", "btp-table-wrap btf-period-table");
    const table = element("table", "btp-table");
    const head = element("thead");
    const headRow = element("tr");
    for (const text of ["Period", "Settled", "Record", "Wagered", "Net", "ROI", "Running"]) headRow.append(element("th", "", text));
    head.append(headRow);
    const body = element("tbody");
    for (const item of [...list].reverse().slice(0, 24)) {
      const row = element("tr");
      row.append(element("th", "", btfPeriodLabel(item.key, btfPeriod)), element("td", "", String(item.bets)), element("td", "", btfRecord(item.record)),
        element("td", "", btPlainUnits(item.wagered)), element("td", btTone(item.net), btUnits(item.net)), element("td", btTone(item.roi), btPercent(item.roi, { signed: true })),
        element("td", btTone(item.cumulative), btUnits(item.cumulative)));
      body.append(row);
    }
    table.append(head, body);
    wrap.append(table);
    periodBody.append(wrap);
    if (list.length > 24) periodBody.append(element("p", "bt-note", `Showing the latest 24 of ${list.length}.`));
  };
  drawPeriods();
  grid.append(periods);

  // Calendar.
  const calendar = btPanel("Daily results · last 12 months", { span: "12" });
  const days = new Map();
  for (const row of rows) {
    if (row.status === "open") continue;
    const day = days.get(row.settled) || { net: 0, bets: 0 };
    day.net += row.profit;
    day.bets += 1;
    days.set(row.settled, day);
  }
  calendar.append(betCalendarHeatmap(days, { end: bettingToday(), format: (value) => btUnits(value), label: `Daily profit and loss for the last year: ${days.size} days with settled bets` }));
  const key = element("div", "btf-calendar-key");
  key.append(element("span", "", "Loss"), element("i", "is-down"), element("i", "is-flat"), element("i", "is-up"), element("span", "", "Profit"),
    element("small", "", "Darker = bigger result. Dated by the day each bet was settled."));
  calendar.append(key);
  grid.append(calendar);

  // Breakdowns.
  grid.append(
    btfBreakdown("By sport", betLedgerBreakdown(rows, "sport"), { unit }),
    btfBreakdown("By market", betLedgerBreakdown(rows, "market"), { unit, note: "Props are grouped by stat; game lines include spreads, moneylines and totals." }),
    btfBreakdown("By sportsbook", betLedgerBreakdown(rows, "book"), { unit, note: "Add the sportsbook when you log or import a bet to fill this in." }),
  );
  const types = betLedgerBreakdown(rows, "type");
  const typePanel = btfBreakdown("Straight vs parlays vs props", types, { labels: btfTypeLabels, unit });
  typePanel.append(betDonut(types.map((group) => ({ label: btfTypeLabels[group.name] || group.name, value: group.wagered, className: `is-${group.name}` })),
    { label: "Share of amount wagered", center: btPlainUnits(summary.wagered), sub: "wagered" }));
  grid.append(typePanel);

  root.append(element("p", "bt-note", "How results count: won pays at the American odds; lost loses the stake; push and void return the stake (0 profit, left out of win rate and ROI); a cash out counts the amount returned minus the stake (in ROI, not win rate); a partial cash out banks its part and the rest is graded with the bet. Open bets count only toward exposure."));
  if (ctx.performance) root.append(btfClassic(ctx));
  return root;
}

// The original performance panel (unit size, bankroll, results tables) in a fold-out below.
function btfClassic(ctx) {
  const details = element("details", "bt-disclosure");
  details.append(element("summary", "", "Unit size, starting bankroll and bankroll chart"));
  let filled = false;
  details.addEventListener("toggle", () => {
    if (details.open && !filled) { details.append(ctx.performance()); filled = true; }
  });
  return details;
}
