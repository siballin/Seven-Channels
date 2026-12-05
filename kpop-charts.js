// K-pop hub: Chart Lab, Music Show Center, Awards Center and album sales. Every figure names its source and date and
// keeps its own method: YouTube view counts (official channels, daily snapshots), Circle Chart number ones and sales as
// documented on Wikipedia, music show winners and award results from Wikipedia, and figures you enter yourself
// (labelled as yours). Unrelated metrics are never added together.

async function kpChartLab(body) {
  body.replaceChildren(kpHeader("Chart Lab", [["K-pop", "#kpop"], ["Charts"]]), kpSkeleton(400));
  const [youtube, records, names, directory] = await Promise.all([kpYoutube().catch(() => null), kpRecords().catch(() => null), kpNames(), kpDirectory()]);
  const videos = kpVideoList(youtube, null).filter((v) => v.views != null);
  const page = element("div", "kp-chartlab");
  // YouTube: compare videos by days since publication.
  const ytCard = kpSection("Music video views", { kicker: youtube ? `YouTube Data API · updated ${kpDate(youtube.generatedAt)}` : "YouTube" });
  if (videos.length) {
    const mvs = videos.filter((v) => v.kind === "mv");
    const state = { mode: "since", picks: mvs.slice().sort((a, b) => String(b.published).localeCompare(String(a.published))).slice(0, 4).map((v) => v.id), group: "" };
    const picker = element("select");
    picker.setAttribute("aria-label", "Add a music video");
    const opt0 = element("option", "", "Add a music video to compare…");
    opt0.value = "";
    picker.append(opt0);
    for (const v of mvs.slice().sort((a, b) => b.views - a.views).slice(0, 400)) { const o = element("option", "", `${names.get(v.artistId) || v.channel} — ${v.title.slice(0, 70)}`); o.value = v.id; picker.append(o); }
    const chips = element("div", "kp-chip-list");
    const chart = element("div");
    const draw = () => {
      chips.replaceChildren(...state.picks.map((id) => {
        const v = videos.find((x) => x.id === id);
        const chip = element("button", "kp-chip is-active", `${(v?.title || id).slice(0, 40)} ✕`);
        chip.type = "button";
        chip.addEventListener("click", () => { state.picks = state.picks.filter((x) => x !== id); draw(); });
        return chip;
      }));
      const series = state.picks.map((id, i) => {
        const v = videos.find((x) => x.id === id);
        const published = Date.parse(v?.published || "");
        const points = (v?.history || []).map((p) => [state.mode === "since" && Number.isFinite(published) ? (Date.parse(p[0]) - published) / 86400000 : Date.parse(p[0]), p[1]]);
        return { label: `${names.get(v?.artistId) || ""} ${v?.title || id}`.trim().slice(0, 60), points, className: `is-c${i}` };
      }).filter((s) => s.points.length);
      chart.replaceChildren();
      if (!series.length) { chart.append(kpEmpty("Pick videos to compare.")); return; }
      chart.append(kpLineChart(series, { xFormat: state.mode === "since" ? (x) => `day ${Math.round(x)}` : (x) => kpDate(new Date(x).toISOString().slice(0, 10), { month: "short", day: "numeric" }), label: "YouTube views over time" }), kpLegend(series),
        kpNote(series.some((s) => s.points.length < 3) ? "Snapshots start the day a video is first tracked, so older videos show only their recent growth." : "One snapshot per day."));
    };
    picker.addEventListener("change", () => { if (picker.value && !state.picks.includes(picker.value)) state.picks = [...state.picks, picker.value].slice(0, 6); picker.value = ""; draw(); });
    ytCard.append(kpSeg([["since", "Days since release"], ["date", "Calendar date"]], state.mode, (v) => { state.mode = v; draw(); }, "X axis"), picker, chips, chart);
    draw();
    // Leaderboards.
    const growth = mvs.filter((v) => v.growth != null).sort((a, b) => b.growth - a.growth).slice(0, 10);
    const total = mvs.slice().sort((a, b) => b.views - a.views).slice(0, 10);
    const boards = element("div", "kp-two");
    const g = kpSection("Most views gained this week", { kicker: "Music videos · official channels" });
    g.append(growth.length ? kpBars(growth.map((v) => ({ label: v.title, value: v.growth, sub: names.get(v.artistId) || v.channel })), { format: (n) => `+${kpCompact(n)}` }) : kpEmpty("Growth appears after a week of snapshots."));
    const t = kpSection("Most-viewed tracked music videos", { kicker: "Total views" });
    t.append(kpBars(total.map((v) => ({ label: v.title, value: v.views, sub: `${names.get(v.artistId) || v.channel} · ${kpDate(v.published)}` })), { format: kpCompact }));
    boards.append(g, t);
    ytCard.append(boards);
  } else {
    ytCard.append(kpEmpty("YouTube view counts come from the YouTube Data API on the daily build. Add a YOUTUBE_API_KEY secret to the repository to turn this on; until then nothing here is estimated."));
  }
  page.append(ytCard);
  // Circle Chart number ones (latest).
  const circle = kpSection("Circle Chart number ones", { kicker: "Weekly, as listed on Wikipedia", more: "#kpop/charts/sales", moreText: "Album sales" });
  if (records?.charts?.digital?.length || records?.charts?.album?.length) {
    const cols = element("div", "kp-two");
    for (const [key, label] of [["digital", "Digital Chart (songs)"], ["album", "Album Chart"]]) {
      const rows = (records.charts[key] || []).slice(-12).reverse();
      const card = element("div");
      card.append(element("h4", "kp-subhead", label));
      const ol = element("ol", "kp-mini-list is-plain");
      for (const row of rows) {
        const li = element("li");
        li.append(element("span", "kp-mini-label", kpDate(row.week, { month: "short", day: "numeric" })));
        const text = element("span");
        text.append(element("strong", "", row.title), row.artistId ? kpLink(`#kpop/artist/${row.artistId}`, row.artist, "kp-inline-link") : element("small", "", row.artist));
        li.append(text);
        ol.append(li);
      }
      card.append(ol);
      cols.append(card);
    }
    circle.append(cols);
    // Weeks at number one by artist this year.
    const year = String(new Date().getFullYear());
    const weeks = new Map();
    for (const row of records.charts.digital.filter((r) => String(r.week).startsWith(year))) weeks.set(row.artist, (weeks.get(row.artist) || 0) + 1);
    if (weeks.size) circle.append(element("h4", "kp-subhead", `Weeks at No. 1 on the Digital Chart in ${year}`), kpBars([...weeks].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, value]) => ({ label, value })), { format: (v) => `${v} wk` }));
  } else circle.append(kpEmpty("Circle Chart lists are built from Wikipedia daily."));
  page.append(circle);
  // Compare by generation / agency: music show wins per artist (same metric throughout).
  if (records?.shows?.length) {
    const groupBy = element("div");
    const card = kpSection("Music show wins by", { kicker: "One metric: wins on the six weekly shows covered" });
    const draw = (by) => {
      const counts = new Map();
      for (const show of records.shows) for (const win of show.wins) {
        const row = directory.groups.get(win.artistId) || directory.people.get(win.artistId);
        const key = by === "generation" ? (kpGeneration(row?.d)?.[1] || "Unknown") : by === "agency" ? ((row?.ag || [])[0] || "Unknown") : (row?.n || win.artist);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      groupBy.replaceChildren(kpBars([...counts].filter(([k]) => k !== "Unknown").sort((a, b) => b[1] - a[1]).slice(0, 15).map(([label, value]) => ({ label, value }))));
    };
    card.append(kpSeg([["artist", "Artist"], ["generation", "Generation (informal)"], ["agency", "Agency"]], "artist", draw, "Group by"), groupBy);
    draw("artist");
    page.append(card);
  }
  page.append(kpManualFigures(names));
  const note = element("p", "kp-note");
  note.append("Melon, Genie, Bugs, FLO, Hanteo, Spotify and Circle's own site don't offer free public data feeds, so their live charts aren't shown. You can record figures you see on them below; they stay labelled as yours.");
  page.append(note);
  body.replaceChildren(kpHeader("Chart Lab", [["K-pop", "#kpop"], ["Charts"]], { sub: "YouTube growth from official channels, Circle Chart number ones from Wikipedia, music show wins, and your own tracked figures. Each panel names its source; nothing is combined into made-up totals." }), page);
}

/** Your own chart figures (e.g. first-week sales you saw on Hanteo), stored as yours and charted per metric. */
function kpManualFigures(names) {
  const card = kpSection("Your tracked figures", { kicker: "Entered by you · not verified" });
  const figures = kpopGetState().figures;
  const form = element("form", "kp-figure-form");
  const label = element("input");
  label.placeholder = "What (e.g. aespa — Rich Man)";
  label.setAttribute("aria-label", "What the figure is for");
  label.required = true;
  const metric = element("select");
  metric.setAttribute("aria-label", "Metric");
  for (const m of ["First-week sales (Hanteo)", "First-day sales (Hanteo)", "Circle Album Chart sales", "Melon daily rank", "Melon peak", "Spotify streams", "Followers", "Other"]) { const o = element("option", "", m); o.value = m; metric.append(o); }
  const value = element("input");
  value.type = "number";
  value.placeholder = "Value";
  value.required = true;
  value.setAttribute("aria-label", "Value");
  const date = element("input");
  date.type = "date";
  date.value = new Date().toISOString().slice(0, 10);
  date.setAttribute("aria-label", "Date");
  const source = element("input");
  source.type = "url";
  source.placeholder = "Source link (optional)";
  source.setAttribute("aria-label", "Source link");
  const add = element("button", "kp-button", "Add");
  add.type = "submit";
  form.append(label, metric, value, date, source, add);
  const list = element("div");
  const draw = () => {
    const rows = kpopGetState().figures;
    list.replaceChildren();
    if (!rows.length) { list.append(kpEmpty("No figures yet.")); return; }
    const byMetric = new Map();
    for (const row of rows) { if (!byMetric.has(row.metric)) byMetric.set(row.metric, []); byMetric.get(row.metric).push(row); }
    for (const [m, items] of byMetric) {
      list.append(element("h4", "kp-subhead", m));
      const byLabel = new Map();
      for (const r of items) { if (!byLabel.has(r.label)) byLabel.set(r.label, []); byLabel.get(r.label).push(r); }
      const series = [...byLabel].map(([l, rs], i) => ({ label: l, points: rs.map((r) => [Date.parse(r.date), r.value]), className: `is-c${i % 6}` }));
      if (series.some((s) => s.points.length > 1)) list.append(kpLineChart(series, { xFormat: (x) => kpDate(new Date(x).toISOString().slice(0, 10)), label: m }), kpLegend(series));
      list.append(kpBars(items.slice().sort((a, b) => b.value - a.value).slice(0, 10).map((r) => ({ label: `${r.label} · ${kpDate(r.date)}`, value: r.value })), { format: kpCompact }));
      const remove = element("details");
      remove.append(element("summary", "", "Edit entries"));
      for (const r of items) {
        const b = element("button", "kp-button is-small is-ghost", `Delete ${r.label} ${kpDate(r.date)} (${r.value})`);
        b.type = "button";
        b.addEventListener("click", () => { kpopRemove("figures", r.id); draw(); });
        remove.append(b);
      }
      list.append(remove);
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    kpopPut("figures", { id: `fig-${Date.now()}`, label: label.value.trim().slice(0, 120), metric: metric.value, value: Number(value.value), date: date.value, source: source.value.trim().slice(0, 500) });
    value.value = "";
    draw();
  });
  card.append(form, list);
  void figures;
  void names;
  draw();
  return card;
}

// ---------- music shows ----------

async function kpShowsView(body, which) {
  body.replaceChildren(kpHeader("Music Show Center", [["K-pop", "#kpop"], ["Charts", "#kpop/charts"], ["Music shows"]]), kpSkeleton(400));
  const records = await kpRecords().catch(() => null);
  const head = kpHeader("Music Show Center", [["K-pop", "#kpop"], ["Charts", "#kpop/charts"], ["Music shows"]], { sub: "Weekly winners of Music Bank, Inkigayo, M Countdown, Show! Music Core, Show Champion and The Show, from Wikipedia's yearly winner lists. Each program scores differently; points are only comparable within one show and period." });
  if (!records?.shows?.length) { body.replaceChildren(head, kpEmpty("Music show records are built from Wikipedia daily; none are available yet.")); return; }
  const tabs = element("div", "kp-chip-list");
  const show = records.shows.find((s) => s.id === which) || null;
  tabs.append(kpLink("#kpop/charts/shows", "All shows", `kp-chip${!show ? " is-active" : ""}`));
  for (const s of records.shows) tabs.append(kpLink(`#kpop/charts/shows/${s.id}`, s.name, `kp-chip${show === s ? " is-active" : ""}`));
  const page = element("div", "kp-shows");
  const wins = show ? show.wins.map((w) => ({ ...w, show: show.name })) : records.shows.flatMap((s) => s.wins.map((w) => ({ ...w, show: s.name })));
  const years = [...new Set(wins.map((w) => w.date.slice(0, 4)))].sort().reverse();
  const yearSelect = element("select");
  yearSelect.setAttribute("aria-label", "Year");
  for (const [v, t] of [["", "All years"], ...years.map((y) => [y, y])]) { const o = element("option", "", t); o.value = v; yearSelect.append(o); }
  yearSelect.value = years[0] || "";
  const area = element("div");
  const draw = () => {
    const list = wins.filter((w) => !yearSelect.value || w.date.startsWith(yearSelect.value));
    const stats = mcShowStats(list);
    area.replaceChildren();
    const top = element("div", "kp-stat-row");
    top.append(kpStat("Episodes with a winner", String(list.length)), kpStat("Winning artists", String(stats.artists.length)), kpStat("Winning songs", String(stats.songs.length)),
      kpStat("Triple Crowns marked", String(new Set(list.filter((w) => w.tripleCrown).map((w) => `${w.show}|${w.song}`)).size)));
    area.append(top);
    const cols = element("div", "kp-two");
    const artists = kpSection("Most wins (artists)");
    artists.append(kpBars(stats.artists.slice(0, 15).map((a) => ({ label: a.name, value: a.wins, href: a.id ? `#kpop/artist/${a.id}` : "", sub: `${a.songs} song${a.songs === 1 ? "" : "s"} · first ${kpDate(a.first.date)}` }))));
    const songs = kpSection("Most wins (songs)");
    songs.append(kpBars(stats.songs.slice(0, 15).map((s) => ({ label: `${s.song} — ${s.artist}`, value: s.wins, href: s.artistId ? `#kpop/artist/${s.artistId}` : "", sub: `${kpDate(s.first)} – ${kpDate(s.last)}` }))));
    cols.append(artists, songs);
    area.append(cols);
    // Trophy timeline: one dot per win across the year.
    const timeline = kpSection("Trophy timeline", { kicker: "Each mark is one win" });
    const lanes = element("div", "kp-trophy-lanes");
    for (const s of (show ? [show] : records.shows)) {
      const lane = element("div", "kp-trophy-lane");
      lane.append(element("span", "kp-trophy-name", s.name));
      const track = element("span", "kp-trophy-track");
      const yearWins = s.wins.filter((w) => !yearSelect.value || w.date.startsWith(yearSelect.value));
      const minT = yearSelect.value ? Date.parse(`${yearSelect.value}-01-01`) : Math.min(...wins.map((w) => Date.parse(w.date)));
      const maxT = yearSelect.value ? Date.parse(`${yearSelect.value}-12-31`) : Math.max(...wins.map((w) => Date.parse(w.date)));
      for (const w of yearWins) {
        const dot = element(w.artistId ? "a" : "span", `kp-trophy${w.tripleCrown ? " is-crown" : ""}`);
        if (w.artistId) dot.href = `#kpop/artist/${w.artistId}`;
        dot.style.left = `${((Date.parse(w.date) - minT) / Math.max(1, maxT - minT)) * 100}%`;
        dot.style.setProperty("--kp-hue", String(mcHue(w.artistId || w.artist)));
        dot.title = `${kpDate(w.date)} · ${w.artist} “${w.song}”${w.points ? ` · ${w.points.toLocaleString()} pts` : ""}`;
        dot.setAttribute("aria-label", dot.title);
        track.append(dot);
      }
      lane.append(track);
      lanes.append(lane);
    }
    timeline.append(lanes);
    area.append(timeline);
    // Latest winners table.
    const table = element("div", "kp-table-wrap");
    const t = element("table", "kp-table");
    const h = element("tr");
    for (const label of ["Date", "Show", "Artist", "Song", "Points", ""]) h.append(element("th", "", label));
    t.append(h);
    for (const w of list.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80)) {
      const tr = element("tr");
      const artist = element("td");
      artist.append(w.artistId ? kpLink(`#kpop/artist/${w.artistId}`, w.artist) : document.createTextNode(w.artist));
      tr.append(element("td", "", kpDate(w.date)), element("td", "", w.show), artist, element("td", "", w.song), element("td", "", w.points ? w.points.toLocaleString() : ""), element("td", "", w.tripleCrown ? "Triple Crown" : ""));
      t.append(tr);
    }
    table.append(t);
    area.append(table);
  };
  yearSelect.addEventListener("change", draw);
  page.append(yearSelect, area);
  if (show) { const link = element("p", "kp-note"); link.append("Program page: ", kpExternal(show.wiki, `${show.name} on Wikipedia`), ". On-air status and scoring rules are described there."); page.append(link); }
  body.replaceChildren(head, tabs, page, kpRecordSources(records, show ? show.name : "Chart winners"));
  draw();
}

function kpRecordSources(records, match) {
  const box = element("details", "kp-sources-list");
  box.append(element("summary", "", "Sources"));
  const ul = element("ul");
  for (const s of (records?.sources || []).filter((src) => src.page.includes(match)).slice(0, 40)) {
    const li = element("li");
    li.append(kpExternal(s.url, s.page), element("small", "", ` · fetched ${kpDate(s.fetchedAt)}`));
    ul.append(li);
  }
  box.append(ul, element("p", "kp-note", records?.license || ""));
  return box;
}

// ---------- awards ----------

async function kpAwardsView(body, which) {
  body.replaceChildren(kpHeader("Awards Center", [["K-pop", "#kpop"], ["Charts", "#kpop/charts"], ["Awards"]]), kpSkeleton(400));
  const records = await kpRecords().catch(() => null);
  const head = kpHeader("Awards Center", [["K-pop", "#kpop"], ["Charts", "#kpop/charts"], ["Awards"]], { sub: "Grand prizes (Daesang) and category winners from Wikipedia. MAMA and Melon category pages list nominees too; elsewhere only winners are documented, so nominations aren't shown for those." });
  if (!records?.awards?.length) { body.replaceChildren(head, kpEmpty("Award records are built from Wikipedia daily; none are available yet.")); return; }
  const award = records.awards.find((a) => a.id === which) || null;
  const tabs = element("div", "kp-chip-list");
  tabs.append(kpLink("#kpop/charts/awards", "Grand prizes", `kp-chip${!award ? " is-active" : ""}`));
  for (const a of records.awards) tabs.append(kpLink(`#kpop/charts/awards/${a.id}`, a.name, `kp-chip${award === a ? " is-active" : ""}`));
  const page = element("div", "kp-awards");
  if (!award) {
    const daesangs = records.awards.flatMap((a) => a.wins.filter((w) => w.won && w.daesang).map((w) => ({ ...w, awardName: a.name })));
    const byYear = new Map();
    for (const w of daesangs) { if (!byYear.has(w.year)) byYear.set(w.year, []); byYear.get(w.year).push(w); }
    const counts = new Map();
    for (const w of daesangs) { const key = w.winnerId || w.winner; const e = counts.get(key) || { name: w.winner, id: w.winnerId, n: 0 }; e.n += 1; counts.set(key, e); }
    const leaders = kpSection("Most grand prizes", { kicker: "Daesang and equivalent top awards" });
    leaders.append(kpBars([...counts.values()].sort((a, b) => b.n - a.n).slice(0, 15).map((e) => ({ label: e.name, value: e.n, href: e.id ? `#kpop/artist/${e.id}` : "" }))));
    const timeline = kpSection("Grand prizes by year");
    const ol = element("ol", "kp-award-years");
    for (const [year, items] of [...byYear].sort((a, b) => b[0] - a[0]).slice(0, 25)) {
      const li = element("li");
      li.append(element("span", "kp-award-year", String(year)));
      const ul = element("ul");
      for (const w of items) {
        const item = element("li");
        item.append(w.winnerId ? kpLink(`#kpop/artist/${w.winnerId}`, w.winner, "kp-strong-link") : element("strong", "", w.winner), element("small", "", ` ${w.awardName} · ${w.category}${w.work ? ` (${w.work})` : ""}`));
        ul.append(item);
      }
      li.append(ul);
      ol.append(li);
    }
    timeline.append(ol);
    page.append(leaders, timeline);
  } else {
    const categories = [...new Set(award.wins.map((w) => w.category))];
    const select = element("select");
    select.setAttribute("aria-label", "Category");
    for (const [v, t] of [["", "All categories"], ...categories.map((c) => [c, c])]) { const o = element("option", "", t); o.value = v; select.append(o); }
    const area = element("div");
    const draw = () => {
      const rows = award.wins.filter((w) => !select.value || w.category === select.value);
      const table = element("div", "kp-table-wrap");
      const t = element("table", "kp-table");
      const h = element("tr");
      for (const label of ["Year", "Category", "Artist", "Work", "Result"]) h.append(element("th", "", label));
      t.append(h);
      for (const w of rows.slice(0, 400)) {
        const tr = element("tr", w.won ? "is-won" : "is-nominated");
        const who = element("td");
        who.append(w.winnerId ? kpLink(`#kpop/artist/${w.winnerId}`, w.winner) : document.createTextNode(w.winner));
        tr.append(element("td", "", String(w.year)), element("td", "", w.category), who, element("td", "", w.work), element("td", "", w.won ? (w.daesang ? "Won · grand prize" : "Won") : "Nominated"));
        t.append(tr);
      }
      table.append(t);
      area.replaceChildren(table);
    };
    select.addEventListener("change", draw);
    page.append(select, area);
    draw();
  }
  body.replaceChildren(head, tabs, page, kpRecordSources(records, award ? award.name.split(" ")[0] : "Award"));
}

// ---------- album sales ----------

async function kpSalesView(body) {
  const records = await kpRecords().catch(() => null);
  const head = kpHeader("Album sales", [["K-pop", "#kpop"], ["Charts", "#kpop/charts"], ["Album sales"]], { sub: "Best-selling albums in South Korea as listed on Wikipedia (Circle Chart figures with the date each was reported). Figures from different years and reporting dates aren't directly comparable." });
  const rows = records?.bestSelling || [];
  if (!rows.length) { body.replaceChildren(head, kpEmpty("Sales records are built from Wikipedia daily; none are available yet.")); return; }
  const directory = await kpDirectory();
  const byGen = element("div");
  const card = kpSection("Best-selling albums");
  const draw = (by) => {
    const list = rows.slice().sort((a, b) => b.sales - a.sales);
    if (by === "list") byGen.replaceChildren(kpBars(list.slice(0, 40).map((r) => ({ label: `${r.album} — ${r.artist}`, value: r.sales, href: r.artistId ? `#kpop/artist/${r.artistId}` : "", sub: `${r.salesText}${r.year ? ` · released ${r.year}` : ""}` })), { format: kpCompact }));
    else {
      const counts = new Map();
      for (const r of list) {
        const row = directory.groups.get(r.artistId) || directory.people.get(r.artistId);
        const key = by === "artist" ? r.artist : by === "agency" ? ((row?.ag || [])[0] || "Unknown") : (kpGeneration(row?.d)?.[1] || "Unknown");
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      byGen.replaceChildren(element("p", "kp-note", "Number of albums on the list (not summed sales, which come from different dates)."), kpBars([...counts].filter(([k]) => k !== "Unknown").sort((a, b) => b[1] - a[1]).slice(0, 20).map(([label, value]) => ({ label, value }))));
    }
  };
  card.append(kpSeg([["list", "Albums"], ["artist", "Albums per artist"], ["agency", "Per agency"], ["generation", "Per generation"]], "list", draw, "View"), byGen);
  draw("list");
  body.replaceChildren(head, card, kpRecordSources(records, "best-selling"));
}
