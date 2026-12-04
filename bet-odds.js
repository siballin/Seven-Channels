// Odds & Line Movement for the Betting terminal (#betting/odds): a board of player-prop lines, a sportsbook comparison
// for one prop, and a line / price chart from the stored odds history (scripts/update_nba_odds.py writes
// data/odds/history/). The preferred sportsbook (Fanatics unless changed) is highlighted everywhere. Nothing is
// interpolated: the chart shows the quotes seen at each run of the odds job, and gaps where a book wasn't offering one.

const btoPalette = 10;

function btoBookMatches(row, preferred) {
  const want = String(preferred || "").toLowerCase();
  const plain = want.replace(/[^a-z0-9]/g, "");
  return String(row.bookTitle || "").toLowerCase() === want || String(row.book || "").toLowerCase() === want || String(row.book || "").toLowerCase() === plain;
}

function btoMode(values) {
  const counts = new Map();
  for (const value of values) if (typeof value === "number") counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

/** One row per player (and game) for a market and side: consensus line, opening line, best and preferred prices. */
function btoBoard(rows, { market, side = "over", preferred = "Fanatics" } = {}) {
  const groups = new Map();
  for (const row of rows || []) {
    if (row.market !== market || row.side !== side) continue;
    const key = `${row.eventId}|${row.player}`;
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  return [...groups.values()].map((quotes) => {
    const line = btoMode(quotes.map((quote) => quote.line));
    const atLine = quotes.filter((quote) => quote.line === line);
    const best = atLine.reduce((top, quote) => (!top || quote.price > top.price ? quote : top), null);
    const mine = quotes.find((quote) => btoBookMatches(quote, preferred)) || null;
    const openLine = btoMode(quotes.map((quote) => quote.open?.line));
    const updated = quotes.map((quote) => quote.lastUpdate || "").sort().at(-1) || "";
    return { player: quotes[0].player, eventId: quotes[0].eventId, home: quotes[0].home, away: quotes[0].away, commence: quotes[0].commence,
      line, best: best ? { price: best.price, book: best.bookTitle || best.book } : null, preferred: mine ? { line: mine.line, price: mine.price } : null,
      books: new Set(quotes.map((quote) => quote.book)).size, openLine, lineMove: line !== null && openLine !== null ? line - openLine : null, lastUpdate: updated };
  });
}

/** Every book's quote for one player and market: over and under at that book's line, opening quote and no-vig odds. */
function btoBookRows(rows, player, market) {
  const books = new Map();
  for (const row of rows || []) {
    if (row.player !== player || row.market !== market) continue;
    const entry = books.get(row.book) || { book: row.book, title: row.bookTitle || row.book, over: null, under: null, lastUpdate: "" };
    entry[row.side] = { line: row.line, price: row.price, open: row.open || null, previous: row.previous || null };
    if ((row.lastUpdate || "") > entry.lastUpdate) entry.lastUpdate = row.lastUpdate || "";
    books.set(row.book, entry);
  }
  return [...books.values()].map((entry) => ({
    ...entry,
    noVig: entry.over && entry.under && entry.over.line === entry.under.line && typeof propNoVig === "function" ? propNoVig(entry.over.price, entry.under.price) : null,
  })).sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * History file -> chart series for one player, market and side. field: "line" | "price".
 * A stored point holds until the next one (the history only records changes); a null point means the book stopped
 * offering the prop, so the series has a gap from there.
 */
function btoSeries(history, player, market, side, field = "line") {
  const snapshots = history?.snapshots || [];
  const prefix = `${player}|${market}|`;
  const series = [];
  for (const [key, points] of Object.entries(history?.series || {})) {
    if (!key.startsWith(prefix) || !key.endsWith(`|${side}`)) continue;
    const book = key.slice(prefix.length, key.length - side.length - 1);
    const values = new Array(snapshots.length).fill(null);
    let current = null;
    let next = 0;
    for (let index = 0; index < snapshots.length; index++) {
      while (next < points.length && points[next][0] <= index) {
        current = points[next][1] === null ? null : field === "price" ? points[next][2] : points[next][1];
        next++;
      }
      values[index] = current;
    }
    series.push({ book, values });
  }
  return { snapshots, series: series.sort((a, b) => a.book.localeCompare(b.book)) };
}

if (typeof module !== "undefined" && module.exports) module.exports = { btoBoard, btoBookRows, btoSeries, btoBookMatches, btoMode };

// ---------- page ----------

const btoState = { market: "", side: "over", player: "", event: "", field: "line", hidden: new Set(), query: "" };

function btoHistoryIndex() {
  return prFetch("data/odds/history/index.json", { fresh: 5 * 60 * 1000 }).catch(() => null);
}

function btoHistory(eventId) {
  return prFetch(`data/odds/history/events/${encodeURIComponent(eventId)}.json`, { fresh: 5 * 60 * 1000 }).catch(() => null);
}

function btoWhen(iso) {
  const time = Date.parse(iso || "");
  return Number.isFinite(time) ? new Date(time).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
}

function btoSave() {
  const params = new URLSearchParams();
  if (btoState.market) params.set("market", btoState.market);
  if (btoState.side !== "over") params.set("side", btoState.side);
  if (btoState.player) params.set("p", btoState.player);
  if (btoState.event) params.set("e", btoState.event);
  const hash = `#betting/odds${params.toString() ? `?${params}` : ""}`;
  if (location.hash !== hash) history.replaceState(null, "", hash);
}

function createOddsView(params) {
  const root = element("div", "bt-stack bto");
  root.append(betSkeleton(4, "row"));
  if (bettingView.sport !== "all" && bettingView.sport !== "NBA") {
    root.replaceChildren(btEmpty(`The odds feed covers NBA player props. ${bettingView.sport} isn’t included.`));
    return root;
  }
  Promise.all([prLiveOdds(), btoHistoryIndex()]).then(([odds, index]) => {
    if (!odds?.props?.length) {
      root.replaceChildren(btEmpty("No sportsbook odds yet. The feed is built by the site’s daily data job when an Odds API key is configured (the key stays in GitHub secrets). Until then you can add your own quotes in the analyzer."));
      return;
    }
    const markets = [...new Set(odds.props.map((row) => row.market))];
    btoState.market = markets.includes(params.get("market")) ? params.get("market") : markets.includes(btoState.market) ? btoState.market : markets[0];
    btoState.side = params.get("side") === "under" ? "under" : btoState.side;
    if (params.get("p")) btoState.player = params.get("p").slice(0, 80);
    if (params.get("e")) btoState.event = params.get("e").slice(0, 60);
    renderOdds(root, odds, index);
  }).catch((error) => root.replaceChildren(btEmpty(`Couldn’t load odds: ${error.message}`)));
  return root;
}

function renderOdds(root, odds, index) {
  const books = [...new Map(odds.props.map((row) => [row.book, row.bookTitle || row.book])).values()].sort();
  const preferred = propPreferredBook();
  const hasPreferred = odds.props.some((row) => btoBookMatches(row, preferred));

  // Controls.
  const controls = element("div", "bto-controls");
  const select = (label, choices, value, onChange) => {
    const wrap = element("label", "btp-field");
    const node = element("select", "bt-select");
    node.append(...choices.map(([id, text]) => new Option(text, id)));
    node.value = value;
    node.addEventListener("change", () => onChange(node.value));
    wrap.append(element("span", "", label), node);
    return wrap;
  };
  const markets = [...new Set(odds.props.map((row) => row.market))];
  controls.append(
    select("Market", markets.map((id) => [id, btMarketLabel(id)]), btoState.market, (value) => { btoState.market = value; btoState.player = ""; draw(); }),
    select("Side", [["over", "Over"], ["under", "Under"]], btoState.side, (value) => { btoState.side = value; draw(); }),
    select("Preferred book", [...new Set([preferred, "Fanatics", ...books])].map((name) => [name, name]), preferred, (value) => { propSetPreferredBook(value); renderOdds(root, odds, index); }),
  );
  const search = element("input", "bt-select");
  search.type = "search";
  search.placeholder = "Filter players";
  search.value = btoState.query;
  search.setAttribute("aria-label", "Filter players");
  search.addEventListener("input", () => { btoState.query = search.value.trim(); drawBoard(); });
  const searchWrap = element("label", "btp-field");
  searchWrap.append(element("span", "", "Player"), search);
  controls.append(searchWrap);

  // Feed status.
  const status = element("div", "bto-status");
  const fact = (label, value) => { const box = element("div", ""); box.append(element("span", "", label), element("strong", "", value)); status.append(box); };
  fact("Odds updated", `${btoWhen(odds.generatedAt)}${prAgo(odds.generatedAt) ? ` · ${prAgo(odds.generatedAt)}` : ""}`);
  fact("Books in feed", String(books.length));
  fact("Quotes", odds.props.length.toLocaleString());
  fact("History since", index?.since ? btoWhen(index.since) : "Starts with the next odds run");
  const notes = element("div", "bt-stack");
  if (!hasPreferred) {
    notes.append(element("p", "bto-banner", `${preferred} isn’t in this odds feed (the Odds API plan may not include it). Best prices across the books in the feed are shown instead; you can still log ${preferred} prices yourself in the analyzer.`));
  }

  const board = btPanel("Board", { span: "12", className: "bto-board" });
  const boardBody = element("div", "");
  board.append(boardBody);
  const detail = element("div", "bto-detail");
  root.replaceChildren(controls, status, notes, board, detail,
    element("p", "bt-note", "How to read it: the consensus line is the number most books are offering. “Open” is the first line this feed saw for the prop (the feed starts tracking a game when it first appears in a run, so true openers posted earlier aren’t known). Implied probability includes the book’s margin; no-vig removes it using that book’s over and under prices at the same line. Odds from The Odds API; history is one snapshot per run of the odds job."));

  const draw = () => {
    drawBoard(); // may pick the first player when none is selected
    btoSave();
    drawDetail();
  };
  const drawBoard = () => {
    const rows = btoBoard(odds.props, { market: btoState.market, side: btoState.side, preferred })
      .filter((row) => !btoState.query || prFold(row.player).includes(prFold(btoState.query)))
      .sort((a, b) => Math.abs(b.lineMove ?? 0) - Math.abs(a.lineMove ?? 0) || a.player.localeCompare(b.player));
    board.querySelector("h3").textContent = `${btMarketLabel(btoState.market)} · ${btoState.side === "under" ? "Under" : "Over"} · ${rows.length} players`;
    if (!rows.length) { boardBody.replaceChildren(btEmpty("No players match.")); return; }
    const wrap = element("div", "btp-table-wrap");
    const table = element("table", "btp-table bto-table");
    const head = element("thead");
    const headRow = element("tr");
    for (const text of ["Player", "Game", "Line", "Open → now", `${preferred}`, "Best price", "Implied", "Books", "Updated"]) headRow.append(element("th", "", text));
    head.append(headRow);
    const body = element("tbody");
    for (const row of rows.slice(0, 150)) {
      const tr = element("tr", row.player === btoState.player && row.eventId === (btoState.event || row.eventId) ? "is-selected" : "");
      const name = element("td", "");
      const button = element("button", "btp-name", row.player);
      button.type = "button";
      button.setAttribute("aria-pressed", String(row.player === btoState.player));
      button.addEventListener("click", () => { btoState.player = row.player; btoState.event = row.eventId; btoState.hidden.clear(); draw(); detail.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
      name.append(button);
      const move = row.lineMove === null ? "—" : row.lineMove === 0 ? `${row.openLine} → ${row.line}` : `${row.openLine} → ${row.line} (${row.lineMove > 0 ? "+" : ""}${row.lineMove})`;
      const implied = row.best ? propImplied(row.best.price) : null;
      tr.append(name, element("td", "", `${row.away} @ ${row.home}`), element("td", "btp-num", String(row.line ?? "—")),
        element("td", `btp-num ${row.lineMove ? btTone(btoState.side === "over" ? row.lineMove : -row.lineMove) : ""}`, move),
        element("td", "btp-num bto-mine", row.preferred ? `${row.preferred.line} ${propFormatOdds(row.preferred.price)}` : "—"),
        element("td", "btp-num", row.best ? `${propFormatOdds(row.best.price)} ${row.best.book}` : "—"),
        element("td", "btp-num", implied === null ? "—" : `${(implied * 100).toFixed(1)}%`), element("td", "btp-num", String(row.books)), element("td", "", btoWhen(row.lastUpdate)));
      body.append(tr);
    }
    table.append(head, body);
    wrap.append(table);
    boardBody.replaceChildren(wrap);
    if (rows.length > 150) boardBody.append(element("p", "bt-note", `Showing 150 of ${rows.length}. Filter by player to find the rest.`));
    if (!btoState.player && rows[0]) { btoState.player = rows[0].player; btoState.event = rows[0].eventId; }
  };
  const drawDetail = () => {
    detail.replaceChildren();
    if (!btoState.player) return;
    const quotes = odds.props.filter((row) => row.player === btoState.player && (!btoState.event || row.eventId === btoState.event));
    if (!quotes.length) return;
    const first = quotes[0];
    const panel = btPanel(`${btoState.player} · ${btMarketLabel(btoState.market)}`, { className: "bto-prop" });
    panel.querySelector(".bt-panel-head").append(element("span", "bto-game", `${first.away} @ ${first.home} · ${btoWhen(first.commence)}`));
    const bookRows = btoBookRows(odds.props.filter((row) => row.eventId === first.eventId), btoState.player, btoState.market);
    const sideQuotes = bookRows.map((row) => ({ ...row, quote: row[btoState.side] })).filter((row) => row.quote);
    const consensus = btoMode(sideQuotes.map((row) => row.quote.line));
    const openLine = btoMode(sideQuotes.map((row) => row.quote.open?.line));
    const bestAtLine = sideQuotes.filter((row) => row.quote.line === consensus).reduce((top, row) => (!top || row.quote.price > top.quote.price ? row : top), null);
    const mine = sideQuotes.find((row) => btoBookMatches(row, preferred));
    const openedAt = sideQuotes.map((row) => row.quote.open?.seen).filter(Boolean).sort()[0];
    const tiles = element("div", "btf-stats");
    const tile = (label, value, sub = "", tone = "") => { const box = element("div", `btf-stat ${tone}`.trim()); box.append(element("span", "", label), element("strong", "", value), element("small", "", sub)); tiles.append(box); };
    tile("Opening line", openLine === null ? "—" : String(openLine), openedAt ? `First seen ${btoWhen(openedAt)}` : "");
    tile("Current line", consensus === null ? "—" : String(consensus), `${sideQuotes.length} book${sideQuotes.length === 1 ? "" : "s"} · ${btoState.side}`);
    tile("Move", consensus !== null && openLine !== null ? `${consensus - openLine > 0 ? "+" : ""}${consensus - openLine}` : "—", "Consensus vs opening", consensus !== null && openLine !== null && consensus !== openLine ? btTone(consensus - openLine) : "");
    tile(preferred, mine ? `${mine.quote.line} ${propFormatOdds(mine.quote.price)}` : "—", mine ? `Implied ${(propImplied(mine.quote.price) * 100).toFixed(1)}%` : "Not offered in this feed");
    tile("Best price", bestAtLine ? propFormatOdds(bestAtLine.quote.price) : "—", bestAtLine ? `${bestAtLine.title} at ${consensus}` : "", "");
    panel.append(tiles);

    // Comparison table.
    const wrap = element("div", "btp-table-wrap");
    const table = element("table", "btp-table bto-books");
    const head = element("thead");
    const headRow = element("tr");
    for (const text of ["Book", "Line", "Over", "Under", "Implied", "No-vig", "Open", "Change", "Updated"]) headRow.append(element("th", "", text));
    head.append(headRow);
    const body = element("tbody");
    for (const row of bookRows) {
      const quote = row[btoState.side];
      const tr = element("tr", `${btoBookMatches(row, preferred) ? "is-preferred" : ""}`);
      const name = element("th", "", row.title);
      name.scope = "row";
      if (btoBookMatches(row, preferred)) name.append(element("small", "bto-pref-tag", "Preferred"));
      const priceCell = (side) => {
        const item = row[side];
        const best = side === btoState.side && bestAtLine && item && item.line === consensus && item.price === bestAtLine.quote.price;
        return element("td", `btp-num${best ? " bto-best" : ""}`, item ? `${item.line !== (row.over || row.under).line ? `${item.line} ` : ""}${propFormatOdds(item.price)}` : "—");
      };
      const change = quote?.previous ? (quote.previous.line !== quote.line ? `line ${quote.previous.line} → ${quote.line}` : `${propFormatOdds(quote.previous.price)} → ${propFormatOdds(quote.price)}`) : "—";
      tr.append(name, element("td", "btp-num", quote ? String(quote.line) : "—"), priceCell("over"), priceCell("under"),
        element("td", "btp-num", quote ? `${(propImplied(quote.price) * 100).toFixed(1)}%` : "—"),
        element("td", "btp-num", row.noVig ? `${(row.noVig[btoState.side] * 100).toFixed(1)}%` : "—"),
        element("td", "btp-num", quote?.open ? `${quote.open.line} ${propFormatOdds(quote.open.price)}` : "—"),
        element("td", "", change), element("td", "", btoWhen(row.lastUpdate)));
      body.append(tr);
    }
    table.append(head, body);
    wrap.append(table);
    panel.append(element("h4", "btp-subhead", "Sportsbook comparison"), wrap,
      element("p", "bt-note", "Highlighted price = best payout at the consensus line (a different line is a different bet). No-vig needs both sides at the same line from the same book."));

    // History chart.
    const chartBox = element("div", "bto-chart");
    chartBox.append(betSkeleton(1, "card"));
    panel.append(element("h4", "btp-subhead", "Line movement"), chartBox);
    detail.append(panel);
    btoHistory(first.eventId).then((history) => {
      const drawChart = () => {
        chartBox.replaceChildren();
        const data = btoSeries(history, btoState.player, btoState.market, btoState.side, btoState.field);
        const toolbar = element("div", "bto-chart-tools");
        const fieldToggle = element("div", "bt-segmented");
        fieldToggle.setAttribute("role", "group");
        fieldToggle.setAttribute("aria-label", "Show");
        for (const [id, label] of [["line", "Line"], ["price", "Price"]]) {
          const button = element("button", "", label);
          button.type = "button";
          button.setAttribute("aria-pressed", String(btoState.field === id));
          button.addEventListener("click", () => { btoState.field = id; drawChart(); });
          fieldToggle.append(button);
        }
        const chips = element("div", "bto-books-toggle");
        chips.setAttribute("role", "group");
        chips.setAttribute("aria-label", "Sportsbooks shown");
        const titles = new Map(odds.props.map((row) => [row.book, row.bookTitle || row.book]));
        data.series.forEach((item, position) => {
          const chip = element("button", `bto-chip is-c${position % btoPalette}`, titles.get(item.book) || item.book);
          chip.type = "button";
          chip.setAttribute("aria-pressed", String(!btoState.hidden.has(item.book)));
          chip.addEventListener("click", () => { if (btoState.hidden.has(item.book)) btoState.hidden.delete(item.book); else btoState.hidden.add(item.book); drawChart(); });
          chips.append(chip);
        });
        toolbar.append(fieldToggle, chips);
        chartBox.append(toolbar);
        if (!history || data.snapshots.length < 2) {
          chartBox.append(btEmpty(`Not enough history yet: ${data.snapshots.length ? `1 snapshot (${btoWhen(data.snapshots[0])})` : "no snapshots for this game"}. A new point is added each time the odds job runs (once a day), so movement appears from the next run on.`));
          return;
        }
        const visible = data.series.map((item, position) => ({ ...item, position })).filter((item) => !btoState.hidden.has(item.book));
        if (!visible.length) { chartBox.append(btEmpty("Turn on at least one sportsbook.")); return; }
        chartBox.append(betLineChart(visible.map((item) => ({ name: titles.get(item.book) || item.book, values: item.values, className: `is-c${item.position % btoPalette}${btoBookMatches({ book: item.book, bookTitle: titles.get(item.book) }, preferred) ? " is-preferred" : ""}` })),
          data.snapshots.map((stamp) => btoWhen(stamp)),
          { label: `${btoState.player} ${btMarketLabel(btoState.market)} ${btoState.side} ${btoState.field} by sportsbook across ${data.snapshots.length} snapshots`,
            format: (value) => (btoState.field === "price" ? propFormatOdds(Math.round(value)) : String(Math.round(value * 2) / 2)), height: 220 }),
        element("p", "bt-note", `${data.snapshots.length} snapshots from ${btoWhen(data.snapshots[0])} to ${btoWhen(data.snapshots.at(-1))}. Each point is a quote seen at that run; a gap means the book wasn’t offering it.`));
      };
      drawChart();
    });
  };
  draw();
}
