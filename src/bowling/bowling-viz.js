// Bowling visuals for the Signal design (classic script, after bowling.js and bowling-scorer.js).
// - Season heatmap: a column per session and a row per game, each cell shaded by how far the score sits above or
//   below your average, with each row's average at the end (do you start slow or fade late?).
// - Frame strip: a tracked game's ten frames as marks (strike, spare, open, split) on its history card.
// Pure helpers (bowlingFrameMarks, bowlingHeatData) are tested in tests/bowling-viz.test.js.

/** Ten frames as { kind, text }: kind is strike, spare, open or split (an open frame that started with a split). */
function bowlingFrameMarks(frames) {
  if (typeof bowlingReplayFrames !== "function") return [];
  const replay = bowlingReplayFrames(frames);
  return replay.frames.map((frame) => {
    const [first, second] = frame.throws;
    const kind = first?.mask === 0 ? "strike" : second?.mask === 0 ? "spare" : first?.split ? "split" : "open";
    const text = frame.throws.map((item) => (typeof bowlingThrowMark === "function" ? bowlingThrowMark(item) : String(item.knocked))).join("");
    return { kind, text };
  });
}

/** Sessions with at least one score, oldest first, limited to the latest `limit`: { columns, rows, average }. */
function bowlingHeatData(sessions, { limit = 20, games = 3 } = {}) {
  const scored = (sessions || [])
    .map((session) => ({ session, scores: (session.games || []).map((game) => (Number.isFinite(game?.score) ? game.score : null)) }))
    .filter((item) => item.scores.some((score) => score !== null))
    .sort((a, b) => a.session.date.localeCompare(b.session.date) || String(a.session.createdAt || "").localeCompare(String(b.session.createdAt || "")))
    .slice(-limit);
  const rowCount = Math.min(games, Math.max(0, ...scored.map((item) => item.scores.length)));
  const all = scored.flatMap((item) => item.scores.slice(0, rowCount)).filter((score) => score !== null);
  const average = all.length ? all.reduce((sum, score) => sum + score, 0) / all.length : null;
  const rows = [];
  for (let game = 0; game < rowCount; game++) {
    const values = scored.map((item) => item.scores[game] ?? null);
    const counted = values.filter((score) => score !== null);
    rows.push({ game: game + 1, values, average: counted.length ? counted.reduce((sum, score) => sum + score, 0) / counted.length : null });
  }
  return { columns: scored.map((item) => item.session), rows, average };
}

/** -1 … 1: how far a score sits below or above the average, scaled so 40 pins either way is the full colour. */
function bowlingHeatLevel(score, average, spread = 40) {
  if (score === null || average === null) return null;
  return Math.max(-1, Math.min(1, (score - average) / spread));
}

if (typeof module !== "undefined" && module.exports) module.exports = { bowlingHeatData, bowlingHeatLevel };

// ---------- page (browser) ----------

function createBowlingFrameStrip(frames, label = "Frames") {
  const marks = bowlingFrameMarks(frames);
  if (!marks.length) return null;
  const strip = element("ol", "bowling-frame-strip");
  const counts = { strike: 0, spare: 0, open: 0, split: 0 };
  marks.forEach((mark) => { counts[mark.kind]++; });
  strip.setAttribute("aria-label", `${label}: ${counts.strike} strikes, ${counts.spare} spares, ${counts.open + counts.split} open frames${counts.split ? ` (${counts.split} after a split)` : ""}`);
  marks.forEach((mark, index) => {
    const item = element("li", `is-${mark.kind}`, mark.text);
    item.title = `Frame ${index + 1}: ${mark.text}`;
    item.setAttribute("aria-hidden", "true");
    strip.append(item);
  });
  return strip;
}

function createBowlingHeatmap(state) {
  const data = bowlingHeatData(state.sessions);
  if (data.columns.length < 2 || !data.rows.length) return null;
  const figure = element("figure", "bowling-heat");
  const caption = element("figcaption", "bowling-heat-head");
  caption.append(element("strong", "", "Every game this season"),
    element("span", "", `Shaded by how far each game was from your ${bowlingFormatAverage(data.average)} average`));
  figure.append(caption);
  const scroll = element("div", "bowling-heat-scroll");
  const table = element("table", "bowling-heat-grid");
  table.style.setProperty("--cols", String(data.columns.length));
  const thead = element("thead");
  const headRow = element("tr");
  headRow.append(element("th", "", ""));
  for (const session of data.columns) {
    const th = element("th", "", bowlingFormatDate(session.date, { month: "short", day: "numeric" }));
    th.scope = "col";
    headRow.append(th);
  }
  const avgHead = element("th", "bowling-heat-avg", "Avg");
  avgHead.scope = "col";
  headRow.append(avgHead);
  thead.append(headRow);
  const tbody = element("tbody");
  for (const row of data.rows) {
    const tr = element("tr");
    const label = element("th", "", `Game ${row.game}`);
    label.scope = "row";
    tr.append(label);
    row.values.forEach((score) => {
      const level = bowlingHeatLevel(score, data.average);
      const strong = level !== null && Math.abs(level) >= .6 ? " is-strong" : "";
      const td = element("td", `${score === null ? "is-empty" : level >= 0 ? "is-above" : "is-below"}${strong}`, score === null ? "" : String(score));
      if (level !== null) td.style.setProperty("--a", `${Math.round(Math.abs(level) * 100)}%`);
      tr.append(td);
    });
    const avg = element("td", "bowling-heat-avg", row.average === null ? "—" : bowlingFormatAverage(row.average));
    tr.append(avg);
    tbody.append(tr);
  }
  table.append(thead, tbody);
  scroll.append(table);
  const key = element("p", "bowling-heat-key");
  key.append(element("span", "is-below", "Below average"), element("i", "bowling-heat-ramp"), element("span", "is-above", "Above average"));
  figure.append(scroll, key);
  return figure;
}
