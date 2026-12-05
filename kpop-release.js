// K-pop hub: Comeback Center and the K-pop calendar.
// Comebacks come from the KPOP OFFICIAL release calendar (labelled as such: dates are listings, not agency
// confirmations, and can change). The calendar adds birthdays and debut anniversaries (Wikidata), releases
// (MusicBrainz), music show and award dates you saved, and your concerts. Times: sources give dates, not hours, so
// events are all-day unless you added a time.

async function kpComebackCenter(body) {
  body.replaceChildren(kpHeader("Comeback Center", [["K-pop", "#kpop"], ["Music", "#kpop/music"], ["Comebacks"]]), kpSkeleton(400));
  const [comebacks, sidebar] = await Promise.all([kpComebacks(), kpSidebar().catch(() => null)]);
  const today = idolsToday();
  const favs = new Set(kpopGetState().favorites.map((f) => f.id.replace(/^artist:/, "")));
  const follows = new Set(kpopGetState().follows.map((f) => f.id));
  const state = { filter: "upcoming" };
  const controls = element("div", "kp-controls");
  const area = element("div");
  const exportButton = element("button", "kp-button", "Export followed comebacks (.ics)");
  exportButton.type = "button";
  exportButton.addEventListener("click", () => {
    const events = comebacks.filter((c) => follows.has(kpComebackId(c)) || favs.has(c.artist?.id)).map((c) => ({ id: kpComebackId(c), title: `${c.artist?.n || c.artistName} — ${c.releaseTitle}`, start: c.date, allDay: true, url: c.url, description: "Release date as listed by KPOP OFFICIAL" }));
    if (!events.length) { exportButton.textContent = "Follow some comebacks first"; return; }
    kpDownload("kpop-comebacks.ics", mcIcs(events, new Date(), "Seven Channels K-pop"), "text/calendar");
  });
  controls.append(kpSeg([["upcoming", "Upcoming"], ["following", "Following"], ["favorites", "Favorite artists"], ["recent", "Recently released"]], state.filter, (v) => { state.filter = v; draw(); }, "Filter"), exportButton);
  const draw = () => {
    const list = comebacks.filter((c) => {
      if (state.filter === "recent") return c.date < today && kpDaysUntil(c.date) >= -21;
      if (c.date < today) return false;
      if (state.filter === "following") return follows.has(kpComebackId(c));
      if (state.filter === "favorites") return favs.has(c.artist?.id);
      return true;
    });
    if (state.filter === "recent") list.reverse();
    area.replaceChildren();
    if (!list.length) { area.append(kpEmpty(state.filter === "following" ? "Follow comebacks to track them here." : state.filter === "favorites" ? "None of your favorite artists have a listed comeback." : "Nothing listed.")); return; }
    const byWeek = new Map();
    for (const c of list) {
      const d = new Date(`${c.date}T12:00:00`);
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = monday.toISOString().slice(0, 10);
      if (!byWeek.has(key)) byWeek.set(key, []);
      byWeek.get(key).push(c);
    }
    for (const [week, items] of byWeek) {
      const section = element("section", "kp-comeback-week");
      section.append(element("h4", "kp-subhead", `Week of ${kpDate(week, { month: "long", day: "numeric" })}`));
      const grid = element("div", "kp-comeback-grid");
      for (const c of items) grid.append(kpComebackCard(c, sidebar, () => draw()));
      section.append(grid);
      area.append(section);
    }
  };
  const confirmed = element("div", "kp-legend-note");
  confirmed.append(element("span", "kp-chip is-small", "Listed"), " Release date from KPOP OFFICIAL's calendar (not an agency announcement; can change). ", element("span", "kp-chip is-small is-solid", "Out"), " Released.");
  body.replaceChildren(kpHeader("Comeback Center", [["K-pop", "#kpop"], ["Music", "#kpop/music"], ["Comebacks"]], { sub: "Upcoming K-pop releases with countdowns in your time zone, related news and links to tracklists and credits once they're out." }),
    confirmed, controls, area);
  draw();
}

function kpComebackId(c) {
  return `cb-${c.date}-${mcFold(c.title).slice(0, 60).replace(/ /g, "-")}`;
}

function kpComebackCard(c, sidebar, onChange) {
  const card = element("article", `kp-comeback-card${kpDaysUntil(c.date) <= 0 ? " is-out" : ""}`);
  card.style.setProperty("--kp-hue", String(mcHue(c.artist?.id || c.artistName)));
  const media = element("div", "kp-comeback-media");
  media.append(c.artist ? kpPortrait(c.artist.p, c.artist.n, "card") : element("span", "kp-portrait is-card"));
  const text = element("div", "kp-comeback-body");
  text.append(element("span", `kp-chip is-small${kpDaysUntil(c.date) <= 0 ? " is-solid" : ""}`, kpDaysUntil(c.date) <= 0 ? "Out" : "Listed"));
  text.append(c.artist ? kpLink(`#kpop/artist/${c.artist.id}`, c.artist.n, "kp-comeback-artist") : element("strong", "kp-comeback-artist", c.artistName));
  text.append(element("p", "kp-comeback-title", c.releaseTitle), element("small", "", [c.type, kpDate(c.date, { weekday: "short", month: "short", day: "numeric" })].filter(Boolean).join(" · ")));
  if (kpDaysUntil(c.date) > 0) text.append(kpCountdown(c.date));
  // Related news: headlines naming the artist.
  const names = [c.artist?.n, c.artistName, ...(c.artist?.a || [])].filter((n) => n && n.length > 1);
  const news = (sidebar?.news?.items || []).filter((item) => names.some((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(item.title))).slice(0, 2);
  for (const item of news) text.append(kpExternal(item.url, `📰 ${item.title}`, "kp-comeback-news"));
  const actions = element("div", "kp-actions");
  const id = kpComebackId(c);
  const follow = element("button", "kp-button is-small", kpopHas("follows", id) ? "Following ✓" : "Follow");
  follow.type = "button";
  follow.setAttribute("aria-pressed", String(kpopHas("follows", id)));
  follow.addEventListener("click", () => {
    if (kpopHas("follows", id)) kpopRemove("follows", id);
    else kpopPut("follows", { id, title: `${c.artist?.n || c.artistName} — ${c.releaseTitle}`, date: c.date, artistId: c.artist?.id || "", url: c.url || "" });
    onChange();
  });
  const ics = element("button", "kp-button is-small is-ghost", "Add to calendar");
  ics.type = "button";
  ics.addEventListener("click", () => kpDownload(`${id}.ics`, mcIcs([{ id, title: `${c.artist?.n || c.artistName} — ${c.releaseTitle}`, start: c.date, allDay: true, url: c.url, description: "Release date as listed by KPOP OFFICIAL" }], new Date(), "Seven Channels K-pop"), "text/calendar"));
  const wish = element("button", "kp-button is-small is-ghost", kpopHas("collection", `wish-cb-${id}`) ? "On wishlist ✓" : "Wishlist");
  wish.type = "button";
  wish.addEventListener("click", () => {
    if (kpopHas("collection", `wish-cb-${id}`)) kpopRemove("collection", `wish-cb-${id}`);
    else kpopPut("collection", { id: `wish-cb-${id}`, title: c.releaseTitle, artistName: c.artist?.n || c.artistName, status: "wishlist", note: `Comeback ${c.date}` });
    wish.textContent = kpopHas("collection", `wish-cb-${id}`) ? "On wishlist ✓" : "Wishlist";
  });
  actions.append(follow, ics, wish);
  if (typeof creatorStudioAddIdea === "function") {
    const studio = element("button", "kp-button is-small is-ghost", "Reaction queue");
    studio.type = "button";
    studio.addEventListener("click", () => {
      kpopPut("media", { id: `queue-${id}`, kind: "queue", title: `${c.artist?.n || c.artistName} — ${c.releaseTitle}`, date: c.date, href: c.artist ? `#kpop/artist/${c.artist.id}` : "", status: "planned" });
      studio.textContent = "Queued ✓";
    });
    actions.append(studio);
  }
  if (c.url) actions.append(kpExternal(c.url, "Listing ↗", "kp-button is-small is-ghost"));
  text.append(actions);
  card.append(media, text);
  return card;
}

// ---------- calendar ----------

const kpCalendarState = { view: "month", month: null, types: new Set(["comeback", "release", "birthday", "debut", "concert", "show", "mine"]), favOnly: false };

async function kpCalendarEvents() {
  const [comebacks, directory, releasesData] = await Promise.all([kpComebacks().catch(() => []), kpDirectory(), mcReleases().catch(() => ({ list: [] }))]);
  const state = kpopGetState();
  const favs = new Set(state.favorites.map((f) => f.id.replace(/^artist:/, "")));
  const events = [];
  for (const c of comebacks) events.push({ id: kpComebackId(c), type: "comeback", date: c.date, title: `${c.artist?.n || c.artistName} — ${c.releaseTitle}`, href: c.artist ? `#kpop/artist/${c.artist.id}` : c.url, artistId: c.artist?.id || "", note: "Listed by KPOP OFFICIAL" });
  for (const r of releasesData.list.filter((r) => r.date?.length === 10 && ["Album", "EP"].includes(r.type)).slice(0, 2500)) events.push({ id: `rel-${r.id}`, type: "release", date: r.date, title: r.title, href: `#kpop/release/${r.id}`, artistId: (r.artists || [])[0] || "", note: "Released (MusicBrainz)" });
  const year = new Date().getFullYear();
  for (const p of directory.people.values()) if (p.b?.length === 10) for (const y of [year - 1, year, year + 1]) events.push({ id: `bday-${p.id}-${y}`, type: "birthday", date: `${y}-${p.b.slice(5)}`, title: `${p.n}'s birthday`, href: `#kpop/artist/${p.id}`, artistId: p.id, groups: p.g || [], note: `Born ${p.b.slice(0, 4)}` });
  for (const g of directory.groups.values()) if (g.d?.length === 10 && !g.x) for (const y of [year - 1, year, year + 1]) if (y > Number(g.d.slice(0, 4))) events.push({ id: `debut-${g.id}-${y}`, type: "debut", date: `${y}-${g.d.slice(5)}`, title: `${g.n} debut anniversary (${y - Number(g.d.slice(0, 4))})`, href: `#kpop/artist/${g.id}`, artistId: g.id, note: `Debuted ${kpDate(g.d)}` });
  for (const c of state.concerts) events.push({ id: c.id, type: "concert", date: c.date, time: c.time || "", title: `${c.artist || "Concert"}${c.venue ? ` · ${c.venue}` : ""}`, href: "#kpop/library/concerts", note: c.status === "attended" ? "Attended" : "Saved concert" });
  for (const b of state.bookmarks) events.push({ id: b.id, type: b.type || "mine", date: b.date, time: b.time || "", title: b.title, href: b.href || "", note: b.note || "Your event" });
  return { events, favs, directory };
}

async function kpCalendarView(body) {
  body.replaceChildren(kpHeader("K-pop calendar", [["K-pop", "#kpop"], ["Calendar"]]), kpSkeleton(500));
  const { events, favs, directory } = await kpCalendarEvents();
  kpCalendarState.month ||= idolsToday().slice(0, 7);
  const typeLabels = { comeback: "Comebacks", release: "Releases", birthday: "Birthdays", debut: "Debut anniversaries", concert: "Concerts", show: "Music shows & awards", mine: "Your events" };
  const controls = element("div", "kp-controls");
  const typeBox = element("div", "kp-chip-list");
  for (const [type, label] of Object.entries(typeLabels)) {
    const chip = element("button", `kp-chip is-type-${type}`, label);
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(kpCalendarState.types.has(type)));
    chip.addEventListener("click", () => { kpCalendarState.types.has(type) ? kpCalendarState.types.delete(type) : kpCalendarState.types.add(type); chip.setAttribute("aria-pressed", String(kpCalendarState.types.has(type))); draw(); });
    typeBox.append(chip);
  }
  const favToggle = element("label", "kp-check");
  const fav = element("input");
  fav.type = "checkbox";
  fav.checked = kpCalendarState.favOnly;
  fav.addEventListener("change", () => { kpCalendarState.favOnly = fav.checked; draw(); });
  favToggle.append(fav, " Favorite artists only");
  const exportButton = element("button", "kp-button", "Export visible events (.ics)");
  exportButton.type = "button";
  controls.append(kpSeg([["month", "Month"], ["week", "Week"], ["agenda", "Agenda"], ["timeline", "Timeline"]], kpCalendarState.view, (v) => { kpCalendarState.view = v; draw(); }, "Calendar view"), favToggle, exportButton);
  const nav = element("div", "kp-cal-nav");
  const prev = element("button", "kp-button is-small", "‹");
  const next = element("button", "kp-button is-small", "›");
  const todayButton = element("button", "kp-button is-small is-ghost", "Today");
  prev.type = next.type = todayButton.type = "button";
  prev.setAttribute("aria-label", "Previous");
  next.setAttribute("aria-label", "Next");
  const label = element("strong", "kp-cal-label");
  nav.append(prev, label, next, todayButton);
  const area = element("div", "kp-cal-area");
  const addForm = kpCalendarAddForm(() => kpCalendarView(body));
  let anchor = new Date(`${kpCalendarState.month}-01T12:00:00`);
  let weekStart = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setHours(12); return d; })();
  const visible = () => events.filter((e) => kpCalendarState.types.has(e.type) && (!kpCalendarState.favOnly || favs.has(e.artistId) || (e.groups || []).some((g) => favs.has(g)) || e.type === "concert" || e.type === "mine"));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let shown = [];
  const chip = (e) => {
    const link = e.href ? (e.href.startsWith("#") ? kpLink(e.href, e.title, `kp-cal-event is-type-${e.type}`) : kpExternal(e.href, e.title, `kp-cal-event is-type-${e.type}`)) : element("span", `kp-cal-event is-type-${e.type}`, e.title);
    link.title = [e.title, e.time, e.note].filter(Boolean).join(" · ");
    return link;
  };
  const draw = () => {
    const list = visible();
    area.replaceChildren();
    if (kpCalendarState.view === "month") {
      const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
      label.textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      kpCalendarState.month = iso(first).slice(0, 7);
      const grid = element("div", "kp-month");
      for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) grid.append(element("span", "kp-dow", d));
      const offset = (first.getDay() + 6) % 7;
      for (let i = 0; i < offset; i += 1) grid.append(element("span", "kp-day is-blank"));
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      shown = [];
      for (let day = 1; day <= days; day += 1) {
        const date = iso(new Date(first.getFullYear(), first.getMonth(), day, 12));
        const cell = element("div", `kp-day${date === idolsToday() ? " is-today" : ""}`);
        cell.append(element("span", "kp-day-no", String(day)));
        const dayEvents = list.filter((e) => e.date === date);
        shown.push(...dayEvents);
        for (const e of dayEvents.slice(0, 4)) cell.append(chip(e));
        if (dayEvents.length > 4) cell.append(element("small", "kp-day-more", `+${dayEvents.length - 4} more`));
        grid.append(cell);
      }
      area.append(grid);
    } else if (kpCalendarState.view === "week") {
      const end = new Date(weekStart);
      end.setDate(end.getDate() + 6);
      label.textContent = `${kpDate(iso(weekStart), { month: "short", day: "numeric" })} – ${kpDate(iso(end), { month: "short", day: "numeric", year: "numeric" })}`;
      const week = element("div", "kp-week");
      shown = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        const date = iso(d);
        const col = element("div", `kp-week-day${date === idolsToday() ? " is-today" : ""}`);
        col.append(element("strong", "", d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })));
        const dayEvents = list.filter((e) => e.date === date);
        shown.push(...dayEvents);
        for (const e of dayEvents) col.append(chip(e));
        if (!dayEvents.length) col.append(element("small", "kp-note", "—"));
        week.append(col);
      }
      area.append(week);
    } else if (kpCalendarState.view === "agenda") {
      label.textContent = "Next 60 days";
      const today = idolsToday();
      const until = iso(new Date(Date.now() + 60 * 86400000));
      shown = list.filter((e) => e.date >= today && e.date <= until).sort((a, b) => a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)));
      const ol = element("ol", "kp-agenda");
      let last = "";
      for (const e of shown) {
        if (e.date !== last) { ol.append(element("li", "kp-agenda-day", kpDate(e.date, { weekday: "long", month: "long", day: "numeric" }))); last = e.date; }
        const li = element("li", "kp-agenda-item");
        li.append(chip(e), element("small", "", [e.time, e.note].filter(Boolean).join(" · ")));
        ol.append(li);
      }
      area.append(shown.length ? ol : kpEmpty("Nothing in the next 60 days."));
    } else {
      label.textContent = "Release timeline";
      const today = idolsToday();
      shown = list.filter((e) => ["comeback", "release"].includes(e.type) && kpDaysUntil(e.date) >= -45 && kpDaysUntil(e.date) <= 90).sort((a, b) => a.date.localeCompare(b.date));
      const track = element("div", "kp-timeline-track");
      const start = Date.now() - 45 * 86400000;
      const span = 135 * 86400000;
      const nowMark = element("span", "kp-timeline-now", "Today");
      nowMark.style.left = `${((Date.now() - start) / span) * 100}%`;
      track.append(nowMark);
      shown.forEach((e, i) => {
        const item = chip(e);
        item.classList.add("kp-timeline-item");
        item.style.left = `${((Date.parse(e.date) - start) / span) * 100}%`;
        item.style.top = `${(i % 8) * 34 + 24}px`;
        track.append(item);
      });
      area.append(track, kpNote(`Comebacks and releases from 45 days ago to 90 days ahead (${today}).`));
    }
  };
  prev.addEventListener("click", () => { if (kpCalendarState.view === "week") weekStart.setDate(weekStart.getDate() - 7); else anchor = new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1, 12); draw(); });
  next.addEventListener("click", () => { if (kpCalendarState.view === "week") weekStart.setDate(weekStart.getDate() + 7); else anchor = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1, 12); draw(); });
  todayButton.addEventListener("click", () => { anchor = new Date(); weekStart = new Date(); weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7)); draw(); });
  exportButton.addEventListener("click", () => {
    const items = shown.length ? shown : visible().filter((e) => e.date >= idolsToday()).slice(0, 300);
    kpDownload("kpop-calendar.ics", mcIcs(items.map((e) => ({ id: e.id, title: e.title, start: e.time ? `${e.date}T${e.time}` : e.date, allDay: !e.time, description: e.note })), new Date(), "Seven Channels K-pop"), "text/calendar");
  });
  void directory;
  body.replaceChildren(kpHeader("K-pop calendar", [["K-pop", "#kpop"], ["Calendar"]], { sub: "Comebacks, releases, birthdays, debut anniversaries and your own events. Dates show in your time zone; sources list days rather than hours, so events are all-day unless you add a time." }),
    controls, typeBox, nav, area, addForm, ...(typeof createKpopReleaseCalendar === "function" ? [createKpopReleaseCalendar()] : []));
  draw();
}

/** Add your own event (a fan meeting, ticket sale, award show or music show you plan to watch). */
function kpCalendarAddForm(onSaved) {
  const box = element("details", "kp-cal-add");
  box.append(element("summary", "", "Add your own event"));
  const form = element("form", "kp-figure-form");
  const title = element("input");
  title.placeholder = "Event (e.g. ticket sale, fan meeting, MAMA)";
  title.required = true;
  title.setAttribute("aria-label", "Event title");
  const type = element("select");
  type.setAttribute("aria-label", "Type");
  for (const [v, t] of [["mine", "Other"], ["show", "Music show / awards"], ["concert", "Concert / ticket sale"]]) { const o = element("option", "", t); o.value = v; type.append(o); }
  const date = element("input");
  date.type = "date";
  date.required = true;
  date.setAttribute("aria-label", "Date");
  const time = element("input");
  time.type = "time";
  time.setAttribute("aria-label", "Time (your time zone)");
  const link = element("input");
  link.type = "url";
  link.placeholder = "Official link (optional)";
  link.setAttribute("aria-label", "Official link");
  const save = element("button", "kp-button", "Save");
  save.type = "submit";
  form.append(title, type, date, time, link, save);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    kpopPut("bookmarks", { id: `ev-${Date.now()}`, title: title.value.trim().slice(0, 160), type: type.value, date: date.value, time: time.value, href: link.value.trim(), note: "Your event" });
    onSaved();
  });
  box.append(form, kpNote("Times are saved in your time zone. Use the official announcement for the time; nothing here guesses one."));
  return box;
}
