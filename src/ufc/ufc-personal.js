// My UFC (#sports/ufc/my), personal scorecards (#sports/ufc/scorecards[/<bout id>]) and pick'em (#sports/ufc/picks).
// Everything personal lives in ufc-state.js (localStorage, synced with the account). Picks lock when the bout's ESPN
// start time passes; they're kept apart from the model's estimates and never involve money.

const ufcMethodNames = { KO: "KO/TKO", SUB: "Submission", DEC: "Decision" };

function ufcResultMethod(text) {
  const t = String(text || "").toLowerCase();
  if (/ko|tko|doctor/.test(t)) return "KO";
  if (/sub/.test(t)) return "SUB";
  if (/dec/.test(t)) return "DEC";
  return t ? "OTHER" : null;
}

async function ufcMyView(body) {
  const [index, rankings] = await Promise.all([ufcIndex(), ufcRankings().catch(() => ({ divisions: {} }))]);
  const state = ufcGetState();
  const parts = [element("h3", "ufc-page-title", "My UFC")];
  const links = element("div", "ufc-chip-list");
  links.append(ufcA("scorecards", "Score a fight", "ufc-button"), ufcA("picks", "Pick’em", "ufc-button"), ufcA("calendar", "Calendar", "ufc-button"));
  parts.push(links);
  const grid = element("div", "ufc-bento is-my");
  parts.push(grid);
  body.replaceChildren(...parts);
  const { card } = await ufcCurrentCard().catch(() => ({ card: null }));
  const bouts = card?.segments.flatMap((s) => s.bouts) || [];
  // Favorites.
  const favBox = ufcSection("Favorite fighters", { kicker: `${state.favorites.length} saved` });
  if (!state.favorites.length) favBox.append(ufcEmpty("Tap ☆ on any fighter’s profile to follow them here."));
  for (const fav of state.favorites) {
    const fighter = index.byId.get(fav.id);
    if (!fighter) continue;
    const booked = bouts.find((bout) => bout.fighters.some((p) => ufcMatch(p, index)?.id === fighter.id));
    const row = element("div", "ufc-person-row");
    const remove = element("button", "ufc-icon-button", "★");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${fighter.n} from favorites`);
    remove.addEventListener("click", () => { ufcRemove("favorites", fighter.id); ufcMyView(body); });
    row.append(ufcPortrait(fighter, { size: "sm" }), ufcFighterLink(fighter), element("small", "", booked ? `Next: vs ${booked.fighters.find((p) => ufcMatch(p, index)?.id !== fighter.id)?.name} · ${ufcDateTime(booked.date)}` : `Last: ${ufcDate(fighter.last)} (${(fighter.form || "").slice(-1) || "–"}) · ${ufcRankText(fighter)}`), remove);
    favBox.append(row);
  }
  grid.append(favBox);
  // Followed divisions with ranking changes.
  const divBox = ufcSection("Weight classes you follow");
  const chips = element("div", "ufc-chip-list");
  for (const division of index.data.divisions) {
    const on = ufcHas("divisions", division);
    const chip = element("button", "ufc-chip-button", division);
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(on));
    chip.addEventListener("click", () => { on ? ufcRemove("divisions", division) : ufcPut("divisions", { id: division, name: division }); ufcMyView(body); });
    chips.append(chip);
  }
  divBox.append(chips);
  for (const followed of state.divisions) {
    const rows = rankings.divisions?.[followed.id] || [];
    const previous = rankings.previous?.[followed.id] || null;
    divBox.append(element("h5", "ufc-seg", followed.id));
    rows.slice(0, 6).forEach((row) => {
      const before = previous ? previous.indexOf(row.name) : -1;
      const now = rows.indexOf(row);
      const change = !previous ? "" : before < 0 ? " · new" : before > now ? ` · ▲${before - now}` : before < now ? ` · ▼${now - before}` : "";
      divBox.append(element("p", "ufc-record-row", `${row.rank === 0 ? "C" : row.rank}. ${row.name}${change}`));
    });
  }
  grid.append(divBox);
  // Bookmarked events, comparisons, filters.
  const saved = ufcSection("Saved");
  saved.append(element("h5", "", "Bookmarked events"));
  if (!state.events.length) saved.append(ufcNote("Bookmark events from their pages."));
  state.events.forEach((e) => saved.append(element("p", "", "")) && saved.lastChild.append(ufcA(`event/${e.id}`, `${e.name} · ${ufcDate(e.date)}`)));
  saved.append(element("h5", "", "Comparisons"));
  if (!state.comparisons.length) saved.append(ufcNote("Save comparisons from the Fight Analyzer."));
  state.comparisons.forEach((c) => { const p = element("p"); p.append(ufcA(`analyzer/${c.a}-vs-${c.b}`, (c.names || []).join(" vs ") || c.id)); saved.append(p); });
  saved.append(element("h5", "", "Statistics Lab filters"));
  if (!state.filters.length) saved.append(ufcNote("Save filters from the Statistics Lab."));
  state.filters.forEach((f) => { const p = element("p"); const open = element("a", "", f.name); open.href = ufcHref("stats"); open.addEventListener("click", () => Object.assign(ufcLabState, f.filter)); p.append(open); saved.append(p); });
  grid.append(saved);
  // Watchlists.
  const watch = ufcSection("Watchlists");
  const nameInput = document.createElement("input");
  nameInput.placeholder = "New watchlist name";
  nameInput.setAttribute("aria-label", "New watchlist name");
  const create = element("button", "ufc-button is-small", "Create");
  create.type = "button";
  create.addEventListener("click", () => { const name = nameInput.value.trim(); if (!name) return; ufcPut("watchlists", { id: `wl-${Date.now()}`, name, fighters: [] }); ufcMyView(body); });
  const form = element("div", "ufc-controls");
  form.append(nameInput, create);
  watch.append(form);
  for (const list of state.watchlists) {
    const box = element("div", "ufc-watchlist");
    const del = element("button", "ufc-icon-button", "✕");
    del.type = "button";
    del.setAttribute("aria-label", `Delete ${list.name}`);
    del.addEventListener("click", () => { ufcRemove("watchlists", list.id); ufcMyView(body); });
    const title = element("h5", "");
    title.append(list.name, del);
    box.append(title);
    for (const id of list.fighters || []) {
      const fighter = index.byId.get(id);
      const row = element("div", "ufc-person-row");
      const remove = element("button", "ufc-icon-button", "−");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${fighter?.n || id}`);
      remove.addEventListener("click", () => { ufcPut("watchlists", { ...list, fighters: list.fighters.filter((x) => x !== id) }); ufcMyView(body); });
      row.append(ufcPortrait(fighter, { size: "xs" }), ufcFighterLink(fighter), element("small", "", fighter ? `${ufcRecordText(fighter.rec)} · last ${ufcDate(fighter.last)}` : ""), remove);
      box.append(row);
    }
    box.append(ufcFighterPicker(index, null, (f) => { ufcPut("watchlists", { ...list, fighters: [...new Set([...(list.fighters || []), f.id])] }); ufcMyView(body); }, "Add a fighter to this list"));
    watch.append(box);
  }
  grid.append(watch);
  // News about favorites.
  const favEspn = new Set(state.favorites.map((f) => index.byId.get(f.id)?.espn).filter(Boolean));
  if (favEspn.size) {
    const news = ufcSection("News about your fighters");
    grid.append(news);
    ufcEspn(`${ufcEspnSite}/news?limit=50`, 10 * 60 * 1000).then((data) => {
      const ids = new Set((data.articles || []).filter((a) => (a.categories || []).some((c) => c.type === "athlete" && favEspn.has(String(c.athleteId || c.athlete?.id)))).map((a) => String(a.id)));
      const stories = snArticles(data, "ufc").filter((s) => ids.has(s.id));
      if (!stories.length) return news.append(ufcNote("No current ESPN stories tag your favorite fighters."));
      stories.slice(0, 6).forEach((s) => news.append(snStory(s, "line")));
    }).catch(() => news.append(ufcNote("News is unavailable right now.")));
  }
}

// ---------- scorecards ----------

const ufcJudgingCriteria = [
  "Effective striking and grappling come first: legal blows that have immediate or cumulative impact, and grappling that leads to positional advantage or damage.",
  "Effective aggressiveness is weighed only when striking and grappling are even: making attempts to finish the fight.",
  "Fighting area control is the last tiebreaker: who dictates where and how the fight takes place.",
  "10-9: one fighter won the round. 10-8: the winner dominated, had big impact or sustained control. 10-7: overwhelming dominance (rare). Point deductions for fouls come off a fighter’s round score.",
];

async function ufcScorecardView(body, param) {
  const index = await ufcIndex();
  const state = ufcGetState();
  const parts = [element("h3", "ufc-page-title", "Personal scorecards")];
  const criteria = ufcSection("How MMA rounds are scored", { kicker: "Unified Rules judging criteria (ABC)" });
  ufcJudgingCriteria.forEach((text) => criteria.append(element("p", "", text)));
  const source = element("a", "", "Unified Rules of Mixed Martial Arts (overview with sources) ↗");
  source.href = "https://en.wikipedia.org/wiki/Unified_Rules_of_Mixed_Martial_Arts";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  criteria.append(source);
  // Pick a bout: the current ESPN card, or any past UFC fight from a fighter's record.
  const pick = ufcSection("Choose a fight");
  const { card } = await ufcCurrentCard().catch(() => ({ card: null }));
  if (card) {
    pick.append(element("h5", "", card.name));
    card.segments.flatMap((s) => s.bouts).forEach((bout) => pick.append(ufcA(`scorecards/${bout.id}`, `${bout.fighters.map((p) => p.name).join(" vs ")}`, "ufc-button is-small")));
  }
  pick.append(element("h5", "", "A past UFC fight"));
  const pastArea = element("div");
  pick.append(ufcFighterPicker(index, null, async (f) => {
    const record = await ufcFighterRecord(f.id);
    pastArea.replaceChildren(...record.fights.slice(0, 15).map((fight) => ufcA(`scorecards/f-${fight.f}-${f.id}`, `${f.n} vs ${index.byId.get(fight.o)?.n || "?"} · ${ufcDate(fight.d)}`, "ufc-button is-small")));
  }, "Search a fighter, then pick one of their fights"), pastArea);
  parts.push(pick);
  const savedBox = ufcSection("Saved scorecards", { kicker: `${state.scorecards.length}` });
  if (!state.scorecards.length) savedBox.append(ufcNote("Your saved scorecards appear here."));
  [...state.scorecards].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).forEach((sc) => {
    const totals = ufcScoreTotals(sc.rounds);
    const p = element("p", "ufc-record-row");
    p.append(ufcA(`scorecards/${sc.bout}`, `${sc.fighters.join(" vs ")}`), element("small", "", ` · ${totals[0]}–${totals[1]} · ${ufcDate(sc.updatedAt)}`));
    savedBox.append(p);
  });
  if (param) parts.splice(1, 0, await ufcScorecardEditor(param, index, card));
  parts.push(savedBox, criteria);
  body.replaceChildren(...parts);
}

async function ufcScorecardEditor(param, index, card) {
  let fighters = [];
  let rounds = 3;
  let official = null;
  let title = "";
  if (param.startsWith("f-")) {
    const [, fightId, fighterId] = param.split("-");
    const record = await ufcFighterRecord(fighterId);
    const fight = record.fights.find((f) => f.f === fightId);
    const me = index.byId.get(fighterId);
    const opp = fight ? index.byId.get(fight.o) : null;
    fighters = [me?.n || "Red corner", opp?.n || "Blue corner"];
    rounds = fight?.sch || 3;
    title = fight ? `${fighters.join(" vs ")} · ${ufcDate(fight.d)} · ${fight.l}` : fighters.join(" vs ");
    if (fight?.j?.length) official = `Official judges (UFC Stats): ${fight.j.map((j) => `${j.judge} ${j.scores.join("–")}`).join(" · ")} · winner: ${fight.r === "W" ? fighters[0] : fight.r === "L" ? fighters[1] : "—"}`;
    else if (fight) official = `Result: ${fight.r === "W" ? fighters[0] : fight.r === "L" ? fighters[1] : "no winner"} by ${fight.l} (round ${fight.rd}, ${fight.t}). No judges’ scores: the fight didn’t go to a decision.`;
  } else {
    const bout = card?.segments.flatMap((s) => s.bouts).find((b) => b.id === param);
    fighters = bout ? bout.fighters.map((p) => p.name) : ["Red corner", "Blue corner"];
    rounds = bout && (bout.title || card.segments[0]?.bouts[0]?.id === bout.id) ? 5 : 3;
    title = bout ? `${fighters.join(" vs ")} · ${bout.weight}` : "Fight";
    if (bout?.state === "post") official = `Result: ${bout.result}${bout.judges ? ` · Judges (ESPN): ${bout.judges}` : ""}`;
  }
  const saved = ufcGetState().scorecards.find((sc) => sc.id === `sc-${param}`);
  const data = saved ? JSON.parse(JSON.stringify(saved.rounds)) : Array.from({ length: rounds }, () => ({ a: "", b: "", dedA: 0, dedB: 0, note: "" }));
  const box = ufcSection("Your scorecard", { kicker: title });
  const table = element("div", "ufc-scorecard");
  const total = element("div", "ufc-score-total");
  const status = element("p", "ufc-note");
  const draw = () => {
    table.replaceChildren();
    const head = element("div", "ufc-score-row is-head");
    head.append(element("span", "", "Round"), element("b", "is-red", fighters[0]), element("b", "is-blue", fighters[1]), element("span", "", "Notes"));
    table.append(head);
    data.forEach((round, i) => {
      const row = element("div", "ufc-score-row");
      const options = element("div", "ufc-score-options");
      for (const [label, a, b] of [["10-9", 10, 9], ["10-8", 10, 8], ["10-7", 10, 7], ["10-10", 10, 10], ["9-10", 9, 10], ["8-10", 8, 10], ["7-10", 7, 10]]) {
        const button = element("button", "", label);
        button.type = "button";
        button.setAttribute("aria-pressed", String(Number(round.a) === a && Number(round.b) === b));
        button.setAttribute("aria-label", `Round ${i + 1}: ${fighters[0]} ${a}, ${fighters[1]} ${b}`);
        button.addEventListener("click", () => { round.a = a; round.b = b; draw(); });
        options.append(button);
      }
      const ded = (key) => {
        const node = document.createElement("input");
        node.type = "number";
        node.min = "0";
        node.max = "3";
        node.value = round[key] || 0;
        node.setAttribute("aria-label", `Round ${i + 1} point deductions for ${key === "dedA" ? fighters[0] : fighters[1]}`);
        node.addEventListener("change", () => { round[key] = Math.max(0, Math.min(3, Number(node.value) || 0)); draw(); });
        return node;
      };
      const note = document.createElement("input");
      note.value = round.note || "";
      note.placeholder = "Notes";
      note.setAttribute("aria-label", `Round ${i + 1} notes`);
      note.addEventListener("input", () => { round.note = note.value; });
      const scores = element("span", "ufc-score-cells");
      scores.append(element("b", "is-red", round.a ? String(round.a - (round.dedA || 0)) : "–"), element("b", "is-blue", round.b ? String(round.b - (round.dedB || 0)) : "–"));
      const deds = element("span", "ufc-score-ded");
      deds.append(element("small", "", "Deduct"), ded("dedA"), ded("dedB"));
      row.append(element("span", "ufc-score-round", `R${i + 1}`), options, scores, deds, note);
      table.append(row);
    });
    const totals = ufcScoreTotals(data);
    total.replaceChildren(element("b", "is-red", String(totals[0])), element("span", "", "Total"), element("b", "is-blue", String(totals[1])));
  };
  draw();
  const save = element("button", "ufc-button is-primary", "Save scorecard");
  save.type = "button";
  save.addEventListener("click", () => {
    if (data.some((round) => (round.a || round.b) && !ufcValidRound(round.a, round.b))) { status.textContent = "Each scored round needs a valid 10-point-must score."; return; }
    ufcPut("scorecards", { id: `sc-${param}`, bout: param, fighters, rounds: data });
    status.textContent = `Saved ${new Date().toLocaleTimeString()}.`;
  });
  const addRound = element("button", "ufc-button is-small", "Add a round");
  addRound.type = "button";
  addRound.addEventListener("click", () => { if (data.length < 5) { data.push({ a: "", b: "", dedA: 0, dedB: 0, note: "" }); draw(); } });
  box.append(table, total, save, addRound, status);
  if (official) box.append(element("p", "ufc-official", official), ufcNote("Compare your totals with the official ones. UFC Stats lists each judge’s two numbers without naming the fighter for each, so read them as that judge’s card for the bout."));
  return box;
}

// ---------- pick'em ----------

async function ufcPicksView(body) {
  const index = await ufcIndex();
  const parts = [element("h3", "ufc-page-title", "Pick’em"), ufcNote("Just for fun: no money, no odds. Each pick locks when its bout starts (ESPN’s start time). Model estimates live on the Predictions page and are kept apart from your picks.")];
  const { card } = await ufcCurrentCard(60 * 1000).catch(() => ({ card: null }));
  const state = ufcGetState();
  const board = ufcSection(card ? card.name : "No card listed", { kicker: card ? ufcDateTime(card.date) : "" });
  if (card) {
    for (const segment of card.segments) {
      board.append(element("h5", "ufc-seg", segment.name));
      for (const bout of segment.bouts) board.append(ufcPickRow(bout, card, index));
    }
  } else board.append(ufcNote("ESPN’s next card isn’t reachable right now."));
  parts.push(board);
  // Grade picks whose bouts have finished (results come from ESPN's card and are stored on the pick).
  if (card) {
    for (const bout of card.segments.flatMap((s) => s.bouts)) {
      const pick = state.picks.find((p) => p.id === `pick-${bout.id}`);
      if (!pick || pick.result || bout.state !== "post") continue;
      const winner = bout.fighters.find((p) => p.winner)?.name || null;
      ufcPut("picks", { ...pick, result: { winner, method: ufcResultMethod(bout.resultShort || bout.result), round: bout.round, fotn: null } });
    }
  }
  const graded = ufcGetState().picks.filter((p) => p.result).map((pick) => ({ pick, grade: ufcGradePick(pick, pick.result) }));
  const stats = ufcPickStats(graded);
  const summary = ufcSection("Your record", { kicker: `${ufcGetState().picks.length} picks made` });
  const tiles = element("div", "ufc-stat-tiles");
  const pct = (r) => (r.n ? `${Math.round((r.correct / r.n) * 100)}%` : "–");
  tiles.append(ufcStatTile("Winners", pct(stats.overall), `${stats.overall.correct} of ${stats.overall.n}`), ufcStatTile("Methods", pct(stats.method), `${stats.method.correct} of ${stats.method.n}`),
    ufcStatTile("Rounds", pct(stats.round), `${stats.round.correct} of ${stats.round.n}`), ufcStatTile("Distance calls", pct(stats.distance), `${stats.distance.correct} of ${stats.distance.n}`),
    ufcStatTile("Current streak", String(stats.streak), "correct winners in a row"));
  summary.append(tiles);
  for (const [title, rows] of [["By event", stats.byEvent], ["By weight class", stats.byDivision], ["By month", stats.byMonth]]) {
    if (!rows.length) continue;
    summary.append(element("h5", "", title));
    rows.forEach((r) => summary.append(element("p", "ufc-record-row", `${r.key}: ${r.correct}/${r.n} (${pct(r)})`)));
  }
  const history = ufcSection("Pick history");
  const all = [...ufcGetState().picks].sort((a, b) => String(b.lockAt).localeCompare(String(a.lockAt)));
  if (!all.length) history.append(ufcNote("No picks yet."));
  all.forEach((pick) => {
    const grade = pick.result ? ufcGradePick(pick, pick.result) : null;
    const row = element("p", `ufc-record-row${grade ? (grade.winner ? " is-right" : " is-wrong") : ""}`);
    row.append(element("b", "", grade ? (grade.winner ? "✓" : "✗") : "…"), ` ${pick.fighters.join(" vs ")}: ${pick.winner || "—"}${pick.method ? ` by ${ufcMethodNames[pick.method]}` : ""}${pick.round ? ` in R${pick.round}` : ""}`,
      element("small", "", ` · ${pick.event}${pick.result ? ` · result: ${pick.result.winner || "no winner"}${pick.result.method ? ` (${ufcMethodNames[pick.result.method] || pick.result.method})` : ""}` : ""}`));
    history.append(row);
  });
  parts.push(summary, history);
  body.replaceChildren(...parts);
}

function ufcPickRow(bout, card, index) {
  const id = `pick-${bout.id}`;
  const existing = ufcGetState().picks.find((p) => p.id === id);
  const pick = existing ? { ...existing } : { id, bout: bout.id, event: card.name, division: bout.weight, fighters: bout.fighters.map((p) => p.name), lockAt: bout.date, winner: null, method: "", round: "", distance: null, fotn: false };
  const locked = ufcPickLocked(pick);
  const row = element("div", `ufc-pick${locked ? " is-locked" : ""}`);
  const choose = element("div", "ufc-pick-fighters");
  bout.fighters.forEach((person, side) => {
    const fighter = ufcMatch(person, index);
    const button = element("button", `ufc-pick-fighter is-${side ? "blue" : "red"}`);
    button.type = "button";
    button.disabled = locked;
    button.setAttribute("aria-pressed", String(pick.winner === person.name));
    button.append(ufcPortrait({ ...(fighter || {}), n: person.name, headshot: person.headshot, espn: person.espn }, { size: "sm" }), element("span", "", person.name), element("small", "", person.record || ""));
    button.addEventListener("click", () => { pick.winner = person.name; save(); });
    choose.append(button);
    if (!side) choose.append(element("span", "ufc-vs", "vs"));
  });
  const options = element("div", "ufc-pick-options");
  const method = document.createElement("select");
  method.disabled = locked;
  method.setAttribute("aria-label", "Method");
  [["", "Method…"], ["KO", "KO/TKO"], ["SUB", "Submission"], ["DEC", "Decision"]].forEach(([v, t]) => { const o = element("option", "", t); o.value = v; method.append(o); });
  method.value = pick.method || "";
  method.addEventListener("change", () => { pick.method = method.value; if (method.value === "DEC") pick.distance = true; save(); });
  const roundSelect = document.createElement("select");
  roundSelect.disabled = locked;
  roundSelect.setAttribute("aria-label", "Round");
  [["", "Round…"], ...[1, 2, 3, 4, 5].map((r) => [String(r), `Round ${r}`])].forEach(([v, t]) => { const o = element("option", "", t); o.value = v; roundSelect.append(o); });
  roundSelect.value = String(pick.round || "");
  roundSelect.addEventListener("change", () => { pick.round = roundSelect.value; save(); });
  const distance = element("label", "ufc-check");
  const distanceBox = document.createElement("input");
  distanceBox.type = "checkbox";
  distanceBox.disabled = locked;
  distanceBox.checked = Boolean(pick.distance);
  distanceBox.addEventListener("change", () => { pick.distance = distanceBox.checked; save(); });
  distance.append(distanceBox, " Goes the distance");
  const fotn = element("label", "ufc-check");
  const fotnBox = document.createElement("input");
  fotnBox.type = "checkbox";
  fotnBox.disabled = locked;
  fotnBox.checked = Boolean(pick.fotn);
  fotnBox.addEventListener("change", () => { pick.fotn = fotnBox.checked; save(); });
  fotn.append(fotnBox, " Fight of the Night");
  options.append(method, roundSelect, distance, fotn, element("small", "ufc-pick-lock", locked ? "Locked" : `Locks ${ufcDateTime(pick.lockAt)}`));
  const save = () => {
    if (ufcPickLocked(pick)) return;
    ufcPut("picks", pick);
    row.querySelectorAll(".ufc-pick-fighter").forEach((b, i) => b.setAttribute("aria-pressed", String(pick.winner === bout.fighters[i].name)));
  };
  row.append(element("small", "ufc-pick-weight", `${bout.weight}${bout.title ? " · Title" : ""}${bout.state === "post" ? ` · ${bout.result}` : ""}`), choose, options);
  return row;
}
