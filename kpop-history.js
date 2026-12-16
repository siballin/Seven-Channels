// K-pop hub: History explorer and On This Day. Events are derived from documented dates only: debuts, disbandments,
// member changes and agency moves (Wikidata), album releases (MusicBrainz), first music show wins, grand prizes,
// Circle Chart number ones and survival-show debuts (Wikipedia). Generations are informal labels by debut year.

async function kpHistoryEvents() {
  const [directory, records, releasesData] = await Promise.all([kpDirectory(), kpRecords().catch(() => null), mcReleases().catch(() => ({ list: [] }))]);
  const events = [];
  const push = (date, type, title, detail, href, artistId, agency = "", country = "") => {
    if (!date || !/^\d{4}/.test(String(date))) return;
    events.push({ date: String(date), year: Number(String(date).slice(0, 4)), type, title, detail, href, artistId, agency, country });
  };
  for (const group of Object.values(directory.groupRecords)) {
    const agency = (group.agencies || []).find((a) => a.korean !== false)?.name || "";
    const country = (group.country || [])[0] || "";
    push(group.debut, "debut", `${group.name} debuted`, [agency, `${(group.members || []).filter((m) => !m.end || m.start === group.debut).length || ""} members`].filter(Boolean).join(" · "), `#kpop/artist/${group.id}`, group.id, agency, country);
    push(group.disbanded, "disband", `${group.name} disbanded`, "", `#kpop/artist/${group.id}`, group.id, agency, country);
    for (const m of group.members || []) {
      if (m.end) push(m.end, "member", `${m.name} left ${group.name}`, "", `#kpop/artist/${m.id}`, group.id, agency, country);
      if (m.start && group.debut && m.start.slice(0, 4) > group.debut.slice(0, 4)) push(m.start, "member", `${m.name} joined ${group.name}`, "", `#kpop/artist/${m.id}`, group.id, agency, country);
    }
    for (const a of group.agencies || []) {
      if (a.start && group.debut && a.start.slice(0, 4) > group.debut.slice(0, 4)) push(a.start, "agency", `${group.name} moved to ${a.name}`, "", `#kpop/artist/${group.id}`, group.id, a.name, country);
    }
  }
  for (const show of records?.shows || []) {
    const seen = new Set();
    for (const w of show.wins) {
      const key = w.artistId || w.artist;
      if (seen.has(key)) continue;
      seen.add(key);
      push(w.date, "win", `${w.artist}'s first ${show.name} win`, `“${w.song}”`, w.artistId ? `#kpop/artist/${w.artistId}` : "", w.artistId);
    }
  }
  for (const award of records?.awards || []) for (const w of award.wins.filter((x) => x.won && x.daesang)) push(String(w.year), "award", `${w.winner}: ${award.name} ${w.category}`, w.work, w.winnerId ? `#kpop/artist/${w.winnerId}` : "", w.winnerId);
  const firsts = new Set();
  for (const row of records?.charts?.digital || []) {
    if (firsts.has(row.artist)) continue;
    firsts.add(row.artist);
    push(row.week, "chart", `${row.artist}'s first Circle Digital Chart No. 1`, `“${row.title}”`, row.artistId ? `#kpop/artist/${row.artistId}` : "", row.artistId);
  }
  for (const show of records?.survival || []) if (show.debutGroupId) {
    const group = directory.groupRecords[show.debutGroupId];
    if (group?.debut) push(group.debut, "survival", `${group.name} formed through ${show.name}`, "", `#kpop/artist/${group.id}`, group.id);
  }
  for (const r of releasesData.list) if (r.type === "Album" && !(r.secondary || []).length && r.date) push(r.date, "release", r.title, "Full-length album", `#kpop/release/${r.id}`, (r.artists || [])[0] || "");
  return { events: events.sort((a, b) => a.date.localeCompare(b.date)), directory };
}

const kpHistoryState = { from: "", to: "", types: new Set(["debut", "disband", "member", "agency", "win", "award", "chart", "survival"]), gen: "", agency: "", artist: "" };

async function kpHistoryView(body) {
  body.replaceChildren(kpHeader("K-pop history", [["K-pop", "#kpop"], ["History"]]), kpSkeleton(500));
  const { events, directory } = await kpHistoryEvents();
  const years = [...new Set(events.map((e) => e.year))].sort();
  const types = { debut: "Debuts", disband: "Disbandments", member: "Member changes", agency: "Agency moves", win: "First music show wins", award: "Grand prizes", chart: "First No. 1s", survival: "Survival-show debuts", release: "Full albums" };
  const controls = element("div", "kp-controls");
  const typeBox = element("div", "kp-chip-list");
  for (const [type, label] of Object.entries(types)) {
    const chip = element("button", `kp-chip is-hist-${type}`, label);
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(kpHistoryState.types.has(type)));
    chip.addEventListener("click", () => { kpHistoryState.types.has(type) ? kpHistoryState.types.delete(type) : kpHistoryState.types.add(type); chip.setAttribute("aria-pressed", String(kpHistoryState.types.has(type))); draw(); });
    typeBox.append(chip);
  }
  const sel = (options, value, label) => { const s = element("select"); s.setAttribute("aria-label", label); for (const [v, t] of options) { const o = element("option", "", t); o.value = v; s.append(o); } s.value = value; return s; };
  const from = sel([["", "From the start"], ...years.map((y) => [String(y), String(y)])], kpHistoryState.from, "From year");
  const to = sel([["", "To now"], ...years.map((y) => [String(y), String(y)])], kpHistoryState.to, "To year");
  const gen = sel([["", "Any generation"], ...kpGenerations.map(([id, label]) => [id, `${label} (informal)`])], kpHistoryState.gen, "Generation");
  const agencies = [...new Set(events.map((e) => e.agency).filter(Boolean))].sort();
  const agency = sel([["", "Any agency"], ...agencies.map((a) => [a, a])], kpHistoryState.agency, "Agency");
  const artist = kpEntityPicker(await mcIndex().catch(() => ({ list: [] })), "Filter to an artist", (e) => { kpHistoryState.artist = e.id; draw(); }, ["group", "idol", "soloist"]);
  const clear = element("button", "kp-button is-small is-ghost", "Clear artist");
  clear.type = "button";
  clear.addEventListener("click", () => { kpHistoryState.artist = ""; draw(); });
  controls.append(from, to, gen, agency, artist, clear);
  const summary = element("div", "kp-history-summary");
  const area = element("div", "kp-history");
  const draw = () => {
    Object.assign(kpHistoryState, { from: from.value, to: to.value, gen: gen.value, agency: agency.value });
    const list = events.filter((e) => {
      if (!kpHistoryState.types.has(e.type)) return false;
      if (from.value && e.year < Number(from.value)) return false;
      if (to.value && e.year > Number(to.value)) return false;
      if (agency.value && e.agency !== agency.value) return false;
      if (kpHistoryState.artist && e.artistId !== kpHistoryState.artist) return false;
      if (gen.value) {
        const row = directory.groups.get(e.artistId);
        if (kpGeneration(row?.d)?.[0] !== gen.value) return false;
      }
      return true;
    });
    // Year-by-year bar of debuts vs disbandments.
    const byYear = new Map();
    for (const e of list) { const y = byYear.get(e.year) || { debut: 0, disband: 0, other: 0 }; if (e.type === "debut") y.debut += 1; else if (e.type === "disband") y.disband += 1; else y.other += 1; byYear.set(e.year, y); }
    const max = Math.max(1, ...[...byYear.values()].map((y) => y.debut + y.disband + y.other));
    const chart = element("div", "kp-year-bars");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", "Events per year");
    for (const [year, counts] of [...byYear].sort((a, b) => a[0] - b[0])) {
      const col = element("button", "kp-year-col");
      col.type = "button";
      col.title = `${year}: ${counts.debut} debuts, ${counts.disband} disbandments, ${counts.other} other events`;
      col.setAttribute("aria-label", col.title);
      for (const [key, value] of [["other", counts.other], ["disband", counts.disband], ["debut", counts.debut]]) {
        const seg = element("span", `kp-year-seg is-${key}`);
        seg.style.height = `${(value / max) * 100}%`;
        col.append(seg);
      }
      col.append(element("small", "", String(year).slice(2)));
      col.addEventListener("click", () => { from.value = String(year); to.value = String(year); draw(); });
      chart.append(col);
    }
    summary.replaceChildren(chart, element("p", "kp-note", `${list.length.toLocaleString()} events. Click a year to zoom in. Debuts (bright), disbandments (dark), other events (light).`));
    area.replaceChildren();
    // Newest first, a page at a time: the first page covers the latest events, "Show more" adds the next.
    const ordered = [...list].sort((a, b) => b.date.localeCompare(a.date));
    let shown = 0;
    let section = null;
    let ol = null;
    let lastYear = null;
    const more = element("button", "kp-button is-small kp-history-more", "");
    more.type = "button";
    const page = (count) => {
      const slice = ordered.slice(shown, shown + count);
      for (const e of slice) {
        if (e.year !== lastYear) {
          section = element("section", "kp-history-year");
          const counted = ordered.filter((item) => item.year === e.year).length;
          const head = element("header", "kp-history-year-head");
          head.append(element("h3", "kp-history-year-title", String(e.year)), element("span", "kp-note", `${counted.toLocaleString()} event${counted === 1 ? "" : "s"}`));
          ol = element("ol", "kp-career");
          section.append(head, ol);
          area.insertBefore(section, more.isConnected ? more : null);
          lastYear = e.year;
        }
        const li = element("li", `is-${e.type}`);
        li.append(element("time", "", kpDate(e.date, { month: "short", day: "numeric" })));
        const text = element("div");
        text.append(e.href ? kpLink(e.href, e.title, "kp-strong-link") : element("strong", "", e.title));
        if (e.detail) text.append(element("small", "", e.detail));
        li.append(text);
        ol.append(li);
      }
      shown += slice.length;
      const left = ordered.length - shown;
      more.textContent = `Show ${Math.min(left, 200).toLocaleString()} more (${left.toLocaleString()} left)`;
      if (left > 0 && !more.isConnected) area.append(more);
      if (left <= 0) more.remove();
    };
    more.addEventListener("click", () => {
      const before = area.querySelectorAll(".kp-career > li").length;
      page(200);
      area.querySelectorAll(".kp-career > li")[before]?.querySelector("a")?.focus();
    });
    if (!ordered.length) area.append(kpEmpty("No events match."));
    else page(120);
  };
  for (const s of [from, to, gen, agency]) s.addEventListener("change", draw);
  body.replaceChildren(kpHeader("K-pop history", [["K-pop", "#kpop"], ["History"]], { sub: "Debuts, disbandments, member changes, agency moves, first wins, grand prizes and first number ones, from documented dates. Some Wikidata dates are only known to the year or month." }),
    controls, typeBox, summary, area);
  draw();
}

async function kpOnThisDayView(body) {
  body.replaceChildren(kpHeader("On This Day", [["K-pop", "#kpop"], ["History", "#kpop/history"], ["On This Day"]]), kpSkeleton(300));
  const [directory, releasesData, records] = await Promise.all([kpDirectory(), mcReleases().catch(() => ({ list: [] })), kpRecords().catch(() => null)]);
  const input = element("input");
  input.type = "date";
  input.value = idolsToday();
  input.setAttribute("aria-label", "Date");
  const area = element("div");
  const draw = () => {
    const events = kpOnThisDay(input.value, directory, releasesData, records);
    area.replaceChildren();
    if (!events.length) { area.append(kpEmpty("Nothing on record for this date.")); return; }
    const groups = { debut: "Debuts", release: "Releases", win: "Music show wins", birthday: "Birthdays" };
    for (const [kind, title] of Object.entries(groups)) {
      const items = events.filter((e) => e.kind === kind);
      if (!items.length) continue;
      const card = kpSection(title, { kicker: `${items.length}` });
      const ul = element("ul", "kp-mini-list is-plain");
      for (const e of items.slice(0, 60)) {
        const li = element("li");
        li.append(element("span", "kp-mini-label", e.year));
        const t = element("span");
        t.append(e.href ? kpLink(e.href, e.title, "kp-strong-link") : element("strong", "", e.title), element("small", "", e.detail));
        li.append(t);
        ul.append(li);
      }
      card.append(ul);
      area.append(card);
    }
  };
  input.addEventListener("change", draw);
  body.replaceChildren(kpHeader("On This Day", [["K-pop", "#kpop"], ["History", "#kpop/history"], ["On This Day"]], { sub: "Releases (MusicBrainz), debuts and birthdays (Wikidata) and music show wins (Wikipedia) on this date in past years. Only events with a full date appear." }), input, area);
  draw();
}
