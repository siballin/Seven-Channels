// UFC Fight Analyzer (#sports/ufc/analyzer[/<id>-vs-<id>]), Predictions (#sports/ufc/predictions) and the betting
// research panel. Every comparison is computed from UFC Stats fight statistics; the model estimate appears only when
// the walk-forward backtest validated it (data/ufc/model.json), and sportsbook odds (data/odds/ufc.json, fight weeks
// only) are shown separately from any estimate.

const ufcAnalyzerModes = [["career", "Career"], ["last3", "Last 3"], ["last5", "Last 5"], ["last10", "Last 10"], ["wins", "Wins only"], ["five", "Five-round fights"], ["division", "Current division"]];
const ufcRadarKeys = [["slpm", "Output"], ["strAcc", "Accuracy"], ["strDef", "Str. defense"], ["sapm", "Absorption"], ["tdAvg", "Takedowns"], ["tdDef", "TD defense"], ["subAvg", "Submissions"], ["ctrlShare", "Control"]];

function ufcFighterPicker(index, selected, onPick, label) {
  const wrap = element("div", "ufc-picker");
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  input.value = selected?.n || "";
  const list = element("ul", "ufc-search-results");
  list.hidden = true;
  wrap.append(input, list);
  input.addEventListener("input", () => {
    const q = ufcFold(input.value);
    list.replaceChildren();
    if (q.length < 2) { list.hidden = true; return; }
    index.list.filter((f) => ufcFold(f.n).includes(q) || ufcFold(f.nk || "").includes(q)).slice(0, 8).forEach((f) => {
      const row = element("li", "ufc-search-item");
      row.append(element("strong", "", f.n), element("small", "", `${f.div} · ${ufcRecordText(f.rec)}${f.act ? "" : " · inactive"}`));
      row.addEventListener("mousedown", (event) => { event.preventDefault(); list.hidden = true; input.value = f.n; onPick(f); });
      list.append(row);
    });
    list.hidden = !list.children.length;
  });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 150));
  return wrap;
}

async function ufcAnalyzerView(body, param) {
  const [index, stats, model, odds] = await Promise.all([ufcIndex(), ufcStats(), ufcModel().catch(() => null), ufcOdds()]);
  const [aId, bId] = String(param || "").split("-vs-");
  let a = index.byId.get(aId) || null;
  let b = index.byId.get(bId) || null;
  const go = () => { location.hash = ufcHref(`analyzer/${a?.id || ""}-vs-${b?.id || ""}`).slice(1); };
  const pickers = element("div", "ufc-pickers");
  pickers.append(ufcFighterPicker(index, a, (f) => { a = f; go(); }, "Red corner: search a fighter"), element("span", "ufc-vs", "VS"),
    ufcFighterPicker(index, b, (f) => { b = f; go(); }, "Blue corner: search a fighter"));
  const head = [element("h3", "ufc-page-title", "Fight Analyzer"), pickers];
  if (!a || !b) {
    const suggest = ufcSection("Try a matchup");
    const top = index.list.filter((f) => f.champ).slice(0, 8);
    for (let i = 0; i + 1 < top.length; i += 2) suggest.append(ufcA(`analyzer/${top[i].id}-vs-${top[i + 1].id}`, `${top[i].n} vs ${top[i + 1].n}`, "ufc-button is-small"));
    return body.replaceChildren(...head, ufcNote("Pick two fighters to compare their tale of the tape, statistics, styles and a model estimate. Any two fighters can be compared; a matchup that isn’t booked is labelled hypothetical."), suggest);
  }
  body.replaceChildren(...head, ufcSkeleton(400));
  const [recA, recB, current] = await Promise.all([ufcFighterRecord(a.id), ufcFighterRecord(b.id), ufcCurrentCard().catch(() => ({ card: null }))]);
  const booked = current.card?.segments.flatMap((s) => s.bouts).find((bout) => {
    const ids = bout.fighters.map((p) => ufcMatch(p, index)?.id);
    return ids.includes(a.id) && ids.includes(b.id);
  });
  let mode = "career";
  const area = element("div", "ufc-analyzer");
  const modeBar = element("div", "ufc-seg is-wrap");
  const parts = [...head];
  const banner = element("div", `ufc-booked${booked ? " is-booked" : ""}`, booked ? `Booked: ${current.card.name} · ${ufcDateTime(booked.date)}${booked.title ? " · Title fight" : ""}` : "Hypothetical matchup: these fighters aren’t booked against each other on the next card.");
  const faceoff = ufcFaceoff({ name: a.n, espn: a.espn, flag: a.flag, country: a.cc, record: `${ufcRecordText(a.rec)} UFC` }, { name: b.n, espn: b.espn, flag: b.flag, country: b.cc, record: `${ufcRecordText(b.rec)} UFC` }, { big: true, index });
  const save = element("button", "ufc-button", "☆ Save comparison");
  save.type = "button";
  const key = `${a.id}-vs-${b.id}`;
  const syncSave = () => { save.textContent = ufcHas("comparisons", key) ? "★ Saved" : "☆ Save comparison"; };
  save.addEventListener("click", () => { ufcHas("comparisons", key) ? ufcRemove("comparisons", key) : ufcPut("comparisons", { id: key, a: a.id, b: b.id, names: [a.n, b.n] }); syncSave(); });
  syncSave();
  parts.push(banner, faceoff, save, modeBar, area);
  body.replaceChildren(...parts);
  const counts = (fights, m) => ufcFilterFights(fights, m, m === "division" ? (fights === recA.fights ? a.div : b.div) : "").filter((f) => f.my && f.s).length;
  for (const [id, label] of ufcAnalyzerModes) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.mode = id;
    const enough = counts(recA.fights, id) >= 1 && counts(recB.fights, id) >= 1;
    button.disabled = !enough;
    if (!enough) button.title = "Not enough fights with statistics for one of the fighters";
    button.addEventListener("click", () => { mode = id; draw(); });
    modeBar.append(button);
  }
  const draw = () => {
    modeBar.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
    const fa = ufcFilterFights(recA.fights, mode, a.div);
    const fb = ufcFilterFights(recB.fights, mode, b.div);
    const ra = ufcRates(ufcSum(fa));
    const rb = ufcRates(ufcSum(fb));
    const grid = element("div", "ufc-bento is-analyzer");
    grid.append(ufcTaleOfTape(a, b, recA, recB), ufcStatCompare(a, b, ra, rb, fa, fb, mode));
    const radarBox = ufcSection("Percentile profile", { kicker: "Against fighters in both divisions with 5+ UFC fights (career numbers)" });
    const peers = index.list.filter((f) => (f.div === a.div || f.div === b.div) && (stats.fighters?.[f.id]?.statFights || 0) >= 5).map((f) => stats.fighters[f.id]);
    const pct = (rates, k) => {
      if (rates[k] == null) return null;
      const p = ufcPercentile(rates[k], peers.map((s) => s[k]));
      return UFC_STATS[k].better === "low" && p !== null ? 100 - p : p;
    };
    radarBox.append(ufcRadar(ufcRadarKeys.map(([k, label]) => ({ label, a: pct(ra, k), b: pct(rb, k) })), [a.n, b.n]));
    grid.append(radarBox);
    const adv = ufcAdvantages(a, b, ra, rb);
    const advBox = ufcSection("Measurable advantages", { kicker: `${ufcAnalyzerModes.find(([id]) => id === mode)[1]} statistics` });
    const cols = element("div", "ufc-two");
    [a, b].forEach((fighter, side) => {
      const col = element("div", `ufc-adv-col is-${side ? "blue" : "red"}`);
      col.append(element("h5", "", fighter.n));
      const mine = adv.filter((item) => item.side === side);
      if (!mine.length) col.append(ufcNote("No clear statistical edges."));
      mine.forEach((item) => { const p = element("p", "ufc-adv"); p.append(element("b", "", item.area), ` ${item.text}`); col.append(p); });
      cols.append(col);
    });
    advBox.append(cols, ufcNote("An edge is listed only when the gap clears a set threshold (e.g. 0.75 strikes a minute, 10 points of takedown defense, 2″ of reach)."));
    grid.append(advBox);
    grid.append(ufcFormCompare(a, b, recA, recB, index), ufcDistribution(a, b, fa, fb), ufcCommonBox(a, b, recA, recB, index));
    grid.append(ufcEstimateBox(a, b, stats, model, booked));
    const market = ufcOddsBox(a, b, odds, model, stats);
    if (market) grid.append(market);
    area.replaceChildren(grid);
  };
  draw();
}

function ufcTaleOfTape(a, b, recA, recB) {
  const box = ufcSection("Tale of the tape");
  const lastDays = (f) => ufcDaysSince(f.last);
  const exp = (f) => `${f.nf} UFC fights`;
  const rows = [["Age", ufcAge(a.dob) ?? "–", ufcAge(b.dob) ?? "–"], ["Height", ufcHeight(a.h), ufcHeight(b.h)], ["Reach", a.r ? `${a.r}″` : "–", b.r ? `${b.r}″` : "–"],
    ["Stance", a.st || "–", b.st || "–"], ["UFC record", ufcRecordText(a.rec), ufcRecordText(b.rec)], ["Weight class", a.div || "–", b.div || "–"],
    ["Ranking", ufcRankText(a), ufcRankText(b)], ["Experience", exp(a), exp(b)], ["Title fights", String(a.tf || 0), String(b.tf || 0)],
    ["Days since last fight", String(lastDays(a) ?? "–"), String(lastDays(b) ?? "–")], ["Elo (Seven Channels)", String(a.elo), String(b.elo)]];
  const table = element("div", "ufc-tape");
  for (const [label, left, right] of rows) {
    const row = element("div", "ufc-tape-row");
    row.append(element("b", "", String(left)), element("span", "", label), element("b", "", String(right)));
    table.append(row);
  }
  const forms = element("div", "ufc-tape-row is-form");
  forms.append(ufcFormStrip((a.form || "").slice(-5)), element("span", "", "Recent form"), ufcFormStrip((b.form || "").slice(-5)));
  table.append(forms);
  box.append(table);
  return box;
}

function ufcRankText(f) {
  if (f.champ) return `${f.champ} champion`;
  const entry = Object.entries(f.rank || {}).find(([division]) => !/pound/i.test(division));
  return entry ? `#${entry[1]} ${entry[0]}` : "Unranked";
}

function ufcStatCompare(a, b, ra, rb, fa, fb, mode) {
  const box = ufcSection("Statistical comparison", { kicker: `${fa.filter((f) => f.my).length} vs ${fb.filter((f) => f.my).length} fights with statistics` });
  const compare = element("div", "ufc-compare");
  const header = element("div", "ufc-compare-head");
  header.append(element("strong", "", a.n), element("span", "", ufcAnalyzerModes.find(([id]) => id === mode)[1]), element("strong", "", b.n));
  compare.append(header);
  for (const key of ["slpm", "sapm", "diff", "strAcc", "strDef", "tdAvg", "tdAcc", "tdDef", "subAvg", "kdAvg", "ctrlShare"]) {
    const va = ra[key];
    const vb = rb[key];
    if (va == null && vb == null) continue;
    const fmt = UFC_STATS[key].fmt;
    const low = UFC_STATS[key].better === "low";
    const scale = (v) => (v == null ? 0 : key === "diff" ? Math.max(0, v + 5) : v);
    const row = ufcCompareRow(UFC_STATS[key].label, va == null ? "–" : fmt(va), low ? 1 / (scale(va) + 0.1) : scale(va), vb == null ? "–" : fmt(vb), low ? 1 / (scale(vb) + 0.1) : scale(vb));
    compare.append(row);
  }
  const finish = (f) => (f.rec[0] ? `${Math.round((((f.wm.KO || 0) + (f.wm.SUB || 0)) / f.rec[0]) * 100)}%` : "–");
  const ko = (f) => (f.rec[0] ? `${Math.round(((f.wm.KO || 0) / f.rec[0]) * 100)}%` : "–");
  const stopped = (f) => (f.rec[1] ? `${(f.lm.KO || 0) + (f.lm.SUB || 0)} of ${f.rec[1]} losses` : "never lost");
  for (const [label, fn] of [["Finish rate (UFC wins)", finish], ["KO rate (UFC wins)", ko], ["Durability: stoppage losses", stopped], ["Strength of schedule (avg. opp. Elo)", (f) => String(f.sos ?? "–")]]) {
    const row = element("div", "ufc-compare-row is-text");
    row.append(element("b", "", fn(a)), element("span", "", label), element("b", "", fn(b)));
    compare.append(row);
  }
  box.append(compare);
  return box;
}

function ufcFormCompare(a, b, recA, recB, index) {
  const box = ufcSection("Recent form timeline", { kicker: "Last 6 UFC fights, newest first" });
  const cols = element("div", "ufc-two");
  for (const [fighter, record, cls] of [[a, recA, "is-red"], [b, recB, "is-blue"]]) {
    const col = element("ol", `ufc-form-timeline ${cls}`);
    for (const fight of record.fights.slice(0, 6)) {
      const opp = index.byId.get(fight.o);
      const li = element("li", `is-${String(fight.r).toLowerCase()}`);
      li.append(ufcResultTag(fight.r), element("span", "", `${opp?.n || "?"} · ${fight.m === "DEC" ? "Dec" : fight.m} R${fight.rd}`), element("small", "", ufcDate(fight.d, { month: "short", year: "numeric" })));
      col.append(li);
    }
    cols.append(col);
  }
  box.append(cols);
  return box;
}

function ufcDistribution(a, b, fa, fb) {
  const box = ufcSection("Striking distribution", { kicker: "Share of significant strikes landed" });
  const sa = ufcSum(fa);
  const sb = ufcSum(fb);
  const rows = [["Head", "head"], ["Body", "body"], ["Legs", "leg"], ["Distance", "dis"], ["Clinch", "cli"], ["Ground", "gnd"]];
  for (const [label, key] of rows) {
    const pa = sa.sigL ? sa[`${key}L`] / sa.sigL : null;
    const pb = sb.sigL ? sb[`${key}L`] / sb.sigL : null;
    box.append(ufcCompareRow(label, pa == null ? "–" : `${Math.round(pa * 100)}%`, pa || 0, pb == null ? "–" : `${Math.round(pb * 100)}%`, pb || 0));
  }
  const methods = element("div", "ufc-two");
  for (const f of [a, b]) {
    methods.append(ufcDonut([{ label: "KO/TKO", value: f.wm.KO || 0, cls: "is-ko" }, { label: "Submission", value: f.wm.SUB || 0, cls: "is-sub" }, { label: "Decision", value: f.wm.DEC || 0, cls: "is-dec" }],
      { center: String(f.rec[0]), sub: `${f.n.split(" ").slice(-1)[0]} wins`, label: `${f.n} wins by method` }));
  }
  box.append(element("h5", "", "Wins by method"), methods);
  return box;
}

function ufcCommonBox(a, b, recA, recB, index) {
  const common = ufcCommonOpponents(recA.fights, recB.fights);
  const box = ufcSection("Common opponents", { kicker: common.length ? `${common.length} shared opponent${common.length === 1 ? "" : "s"}` : "" });
  const direct = recA.fights.filter((f) => f.o === b.id);
  if (direct.length) box.append(element("p", "ufc-direct", `They’ve met ${direct.length} time${direct.length === 1 ? "" : "s"}: ${direct.map((f) => `${a.n.split(" ").slice(-1)[0]} ${f.r === "W" ? "won" : f.r === "L" ? "lost" : f.r} (${f.l}, ${f.d.slice(0, 4)})`).join("; ")}.`));
  if (!common.length) { box.append(ufcNote("No shared UFC opponents.")); return box; }
  for (const row of common.slice(0, 8)) {
    const opp = index.byId.get(row.opponent);
    const line = element("div", "ufc-common-row");
    const res = (fights) => fights.map((f) => `${f.r} (${f.m === "DEC" ? "Dec" : f.m})`).join(", ");
    line.append(element("b", "is-red", res(row.a)), ufcFighterLink(opp, opp?.n || "?"), element("b", "is-blue", res(row.b)));
    box.append(line);
  }
  return box;
}

function ufcEstimateBox(a, b, stats, model, booked) {
  const box = ufcSection("Model estimate", { kicker: "Seven Channels estimate, not a guarantee" });
  const result = ufcPredict(model, a, b, stats.fighters?.[a.id], stats.fighters?.[b.id]);
  if (!result) {
    box.append(ufcNote("The prediction model didn’t beat the Elo baseline in its backtest, so no numbers are shown; use the matchup analysis above."));
    return box;
  }
  const bar = element("div", "ufc-prob");
  bar.style.setProperty("--p", `${result.p * 100}%`);
  bar.append(element("b", "is-red", `${a.n.split(" ").slice(-1)[0]} ${Math.round(result.p * 100)}%`), element("i"), element("b", "is-blue", `${Math.round((1 - result.p) * 100)}% ${b.n.split(" ").slice(-1)[0]}`));
  box.append(bar);
  const favorite = result.p >= 0.5 ? [a, b] : [b, a];
  if (model.methods?.validated) {
    const odds = ufcMethodOdds(favorite[0], favorite[1], model.methods.baseRates);
    box.append(element("p", "ufc-method-odds", `If ${favorite[0].n} wins: KO/TKO ${Math.round(odds.KO * 100)}% · Submission ${Math.round(odds.SUB * 100)}% · Decision ${Math.round(odds.DEC * 100)}%`));
  }
  const bt = model.backtest.model;
  box.append(ufcNote(`Data completeness ${Math.round(result.completeness * 100)}%${result.debut ? " · one fighter has no UFC fights, so this leans on defaults" : ""}. In a walk-forward backtest the model picked ${Math.round(bt.accuracy * 100)}% of winners (Brier ${bt.brier}); a ${Math.round(Math.max(result.p, 1 - result.p) * 100)}% favorite still loses about ${Math.round(Math.min(result.p, 1 - result.p) * 100)} times in 100.`));
  if (!booked) box.append(ufcNote("Hypothetical: the estimate treats the fighters as they are today, whatever their weight classes."));
  box.append(ufcA("predictions", "How the model works →", "ufc-more"));
  return box;
}

/** Sportsbook moneylines for this pairing when the fight-week feed has them (never an estimate). */
function ufcOddsBox(a, b, odds, model, stats) {
  const bout = (odds?.bouts || []).find((item) => {
    const names = item.fighters.map(ufcFold);
    return names.includes(ufcFold(a.n)) && names.includes(ufcFold(b.n));
  });
  if (!bout) return null;
  const order = ufcFold(bout.fighters[0]) === ufcFold(a.n) ? [0, 1] : [1, 0];
  const box = ufcSection("Sportsbook odds", { kicker: `${bout.source || "The Odds API"} · moneyline · updated ${ufcDateTime(Object.values(bout.books)[0]?.updated)}` });
  const table = element("table", "ufc-table");
  const head = element("tr");
  ["Book", a.n, b.n, "No-vig", "Opened"].forEach((h) => head.append(element("th", "", h)));
  table.append(head);
  const fmt = (price) => (price > 0 ? `+${price}` : String(price));
  for (const [key, book] of Object.entries(bout.books)) {
    const prices = order.map((i) => book.prices[i]);
    const fair = ufcNoVig(prices[0], prices[1]);
    const opened = bout.open?.[key]?.prices ? order.map((i) => fmt(bout.open[key].prices[i])).join(" / ") : "–";
    const tr = element("tr");
    tr.append(element("td", "", book.title), element("td", "", `${fmt(prices[0])} (${Math.round(ufcImplied(prices[0]) * 100)}%)`), element("td", "", `${fmt(prices[1])} (${Math.round(ufcImplied(prices[1]) * 100)}%)`),
      element("td", "", fair ? `${Math.round(fair[0] * 100)}% / ${Math.round(fair[1] * 100)}%` : "–"), element("td", "", opened));
    table.append(tr);
  }
  const wrap = element("div", "ufc-table-wrap");
  wrap.append(table);
  box.append(wrap);
  const result = ufcPredict(model, a, b, stats.fighters?.[a.id], stats.fighters?.[b.id]);
  if (result) box.append(ufcNote(`Model estimate (separate from the market): ${a.n} ${Math.round(result.p * 100)}%. Odds are the books’ prices; implied probabilities include their margin, the no-vig column removes it.`));
  const link = element("a", "ufc-button", "Track a bet in the Betting tab →");
  link.href = "#betting";
  box.append(link, ufcNote("For research only: no wagers are placed from Seven Channels."));
  return box;
}

// ---------- predictions ----------

async function ufcPredictionsView(body) {
  const [index, stats, model] = await Promise.all([ufcIndex(), ufcStats(), ufcModel()]);
  const parts = [element("h3", "ufc-page-title", "Predictions")];
  const card = ufcSection("Next card: model estimates", { kicker: model.validated ? "Seven Channels estimates, labelled as such" : "Matchup analysis only (model not validated)" });
  parts.push(card);
  body.replaceChildren(...parts, ufcSkeleton(200));
  try {
    const { card: next } = await ufcCurrentCard();
    if (!next) throw new Error("No card");
    for (const segment of next.segments) {
      card.append(element("h5", "ufc-seg", segment.name));
      for (const bout of segment.bouts) {
        const a = ufcMatch(bout.fighters[0], index);
        const b = ufcMatch(bout.fighters[1], index);
        const row = element("div", "ufc-pred-row");
        row.append(element("span", "", bout.fighters.map((p) => p.name).join(" vs ")));
        const result = a && b ? ufcPredict(model, a, b, stats.fighters?.[a.id], stats.fighters?.[b.id]) : null;
        if (result) {
          const bar = element("div", "ufc-prob is-small");
          bar.style.setProperty("--p", `${result.p * 100}%`);
          bar.append(element("b", "is-red", `${Math.round(result.p * 100)}%`), element("i"), element("b", "is-blue", `${Math.round((1 - result.p) * 100)}%`));
          row.append(bar, element("small", "", `completeness ${Math.round(result.completeness * 100)}%`));
        } else row.append(element("small", "", a && b ? "No estimate" : "A fighter has no UFC record yet"));
        if (a && b) row.append(ufcA(`analyzer/${a.id}-vs-${b.id}`, "Analyze", "ufc-link-small"));
        if (bout.state === "post") row.append(element("small", "ufc-result-note", `Result: ${bout.fighters.find((p) => p.winner)?.name || "–"} (${bout.resultShort || bout.result})`));
        card.append(row);
      }
    }
  } catch {
    card.append(ufcNote("ESPN’s next card isn’t reachable right now."));
  }
  // Model card.
  const bt = model.backtest;
  const about = ufcSection("How the model works", { kicker: `Walk-forward backtest since ${bt.from}` });
  const tiles = element("div", "ufc-stat-tiles");
  tiles.append(ufcStatTile("Winners picked", `${Math.round(bt.model.accuracy * 100)}%`, `${bt.model.n.toLocaleString()} fights`), ufcStatTile("Brier score", String(bt.model.brier), `Elo alone ${bt.elo.brier} · coin flip 0.25`),
    ufcStatTile("Log loss", String(bt.model.logLoss), `Elo alone ${bt.elo.logLoss}`), ufcStatTile("Validated", model.validated ? "Yes" : "No", "beats Elo out of sample"));
  about.append(tiles, ufcNote(`Logistic regression on the difference between the two fighters in: Elo, reach, age, recent form (last 3), sig. strikes landed and absorbed per minute, takedowns per 15 minutes, takedown defense and UFC experience. Each year’s fights were predicted by a model fitted only on earlier fights, so no future results leak in. Method odds (KO/TKO, submission, decision) blend the winner’s win methods with the loser’s loss methods and the base rates; log loss ${model.methods.logLossModel} vs ${model.methods.logLossBase} for base rates alone.`));
  const calibration = (bt.model.calibration || []).filter((c) => c.n >= 30);
  if (calibration.length) {
    about.append(element("h5", "", "Calibration: predicted vs actual win rate"));
    about.append(ufcLineChart([{ name: "Actual", values: calibration.map((c) => c.actual * 100), cls: "is-red" }, { name: "Predicted", values: calibration.map((c) => c.predicted * 100), cls: "is-blue" }],
      calibration.map((c) => `${Math.round(c.from * 100)}–${Math.round(c.to * 100)}%`), { label: "Calibration", format: (v) => `${Math.round(v)}%` }));
  }
  if (bt.yearly?.length) {
    about.append(element("h5", "", "Accuracy by year"));
    about.append(ufcLineChart([{ name: "Winners picked", values: bt.yearly.map((y) => y.accuracy * 100), cls: "is-red", area: true }], bt.yearly.map((y) => String(y.year)), { label: "Accuracy by year", format: (v) => `${Math.round(v)}%`, reference: 50 }));
  }
  const elo = model.elo;
  about.append(element("h5", "", "Seven Channels Elo"), ufcNote(`Everyone starts at ${elo.start}. After each UFC fight, rating += K × (result − expected), expected = 1 / (1 + 10^((opponent − rating)/400)). K is ${elo.kNew} for a fighter’s first ${elo.newFights} UFC fights, then ${elo.k}; finishes count ×${elo.finishMultiplier}. Draws score ${elo.draws}; no contests are skipped. After ${elo.layoffDays}+ days out, a rating is pulled ${Math.round(elo.layoffShrink * 100)}% back toward ${elo.start}. Weight changes carry the rating over. Elo is a custom rating, not the official UFC rankings.`));
  const picks = ufcSection("Your picks", { kicker: "Kept separate from the model" });
  picks.append(ufcA("picks", "Open pick’em →", "ufc-button"));
  body.replaceChildren(...parts, about, picks);
}
