// "This week" on the Guide: the next seven days across channels, in one list grouped by day.
// Concerts (Live Events plans), league nights (bowling leagues), K-pop releases from followed artists,
// game releases (favorites first), US movie releases (Wikidata) and planned uploads (Creator Studio).

function thisWeekDay(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function thisWeekRange(start = new Date()) {
  const days = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    days.push(thisWeekDay(date));
  }
  return days;
}

function thisWeekSafe(read) {
  try { return read() || []; } catch (error) { console.warn("This week: a source was unavailable.", error); return []; }
}

// Local sources: read synchronously from each channel's saved state.
function thisWeekLocalItems(days) {
  const first = days[0];
  const last = days[days.length - 1];
  const inWeek = (date) => typeof date === "string" && date >= first && date <= last;
  const items = [];
  thisWeekSafe(() => liveGetState().plans).forEach((plan) => {
    if (!["Planning", "Ticket Purchased", "Attending"].includes(plan.status) || !inWeek(plan.event?.date)) return;
    items.push({ kind: "concert", label: "Concert", date: plan.event.date, time: plan.event.time || "",
      title: plan.event.attractions?.[0]?.name || plan.event.name, note: [plan.event.venue?.name, plan.status === "Planning" ? "Planning" : ""].filter(Boolean).join(" · "),
      href: `#live/event/${plan.event.id}` });
  });
  thisWeekSafe(() => bowlingGetState().leagues).forEach((league) => {
    if (league.archived || !Number.isInteger(league.night)) return;
    for (const date of days) {
      if (new Date(`${date}T12:00:00`).getDay() !== league.night) continue;
      if ((league.seasonStart && date < league.seasonStart) || (league.seasonEnd && date > league.seasonEnd)) continue;
      items.push({ kind: "bowling", leagueId: league.id, label: "League night", date, time: league.time || "", title: league.name,
        note: [league.center, league.team ? `Team ${league.team}` : ""].filter(Boolean).join(" · "), href: "#bowling/leagues" });
    }
  });
  thisWeekSafe(() => creatorGetState().schedule).forEach((event) => {
    if (event.status === "published" || !inWeek(event.date)) return;
    const platform = (typeof creatorPlatforms !== "undefined" ? creatorPlatforms.find(([id]) => id === event.type)?.[1] : "") || "Upload";
    items.push({ kind: "creator", label: "Planned upload", date: event.date, time: event.time || "", title: event.title,
      note: `${platform}${event.status === "draft" ? " · Draft" : ""}`, href: "#creator/calendar" });
  });
  return items;
}

async function thisWeekJson(path, signal) {
  const response = await fetch(new URL(path, location.href), { signal });
  if (!response.ok) throw new Error(`${path} request failed (${response.status}).`);
  return response.json();
}

// K-pop releases on the KPOP OFFICIAL calendar for followed artists, plus MusicBrainz extras.
async function thisWeekKpop(days, signal) {
  const first = days[0];
  const last = days[days.length - 1];
  const follows = typeof kpopArtistFollows !== "undefined" ? kpopArtistFollows.filter((artist) => artist.followed) : [];
  const items = [];
  if (follows.length) {
    const calendar = (await thisWeekJson("data/kpop-sidebar.json", signal)).calendar;
    const dates = new Map((calendar?.dateTerms || []).map((term) => [term.id, Number(term.name)]));
    const decoder = document.createElement("textarea");
    for (const period of calendar?.periods || []) {
      for (const release of period.releases || []) {
        const day = dates.get(release["calendar-date"]?.[0]);
        if (!Number.isInteger(day) || !Number.isInteger(period.year) || !Number.isInteger(period.month)) continue;
        const date = `${period.year}-${String(period.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (date < first || date > last) continue;
        const artist = follows.find((follow) => Array.isArray(release[follow.taxonomy]) && release[follow.taxonomy].includes(follow.id));
        if (!artist) continue;
        decoder.innerHTML = release.title?.rendered || "";
        let href = "";
        try { href = new URL(release.link).hostname === "kpopofficial.com" ? release.link : ""; } catch (error) { href = ""; }
        items.push({ kind: "kpop", label: "K-pop release", date, title: decoder.value.trim() || artist.name, note: artist.name, href, external: true });
      }
    }
  }
  if (typeof loadKpopExtra === "function") {
    const extra = await loadKpopExtra();
    for (const release of extra.releases || []) {
      if (release.date < first || release.date > last) continue;
      if (items.some((item) => item.date === release.date && item.title.toLowerCase().includes(release.artist.toLowerCase()))) continue;
      items.push({ kind: "kpop", label: "K-pop release", date: release.date, title: `${release.artist} – ${release.title}`, note: release.type || "MusicBrainz", href: `#music/group/${release.id}` });
    }
  }
  return items;
}

// Birthdays of idols in groups you follow on the K-Pop channel (and followed soloists), from the idol directory.
async function thisWeekIdolBirthdays(days, signal) {
  const follows = typeof kpopArtistFollows !== "undefined" ? kpopArtistFollows.filter((artist) => artist.followed) : [];
  if (!follows.length) return [];
  const fold = (value) => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s*\(.*\)$/, "").trim();
  const wanted = new Set(follows.map((artist) => fold(artist.name)));
  const index = await thisWeekJson("data/idols/index.json", signal);
  const groups = new Map((index.groups || []).filter((group) => !group.x && wanted.has(fold(group.n))).map((group) => [group.id, group.n]));
  const byDay = new Map(days.map((day) => [day.slice(5), day]));
  const items = [];
  for (const person of index.people || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(person.b || "") || !byDay.has(person.b.slice(5))) continue;
    const group = (person.g || []).map((id) => groups.get(id)).find(Boolean);
    if (!group && !wanted.has(fold(person.n))) continue;
    const date = byDay.get(person.b.slice(5));
    const age = Number(date.slice(0, 4)) - Number(person.b.slice(0, 4));
    items.push({ kind: "birthday", label: "Birthday", date, title: `${person.n} turns ${age}`, note: group || "Soloist", href: `#kpop/idol/${person.id}`, image: person.p || "" });
  }
  return items;
}

async function thisWeekGames(days, signal) {
  const data = await thisWeekJson("data/game-releases.json", signal);
  const releases = (data.releases || []).filter((release) => release.date >= days[0] && release.date <= days[days.length - 1] && release.title);
  const favorites = new Set(typeof gamesReadFavorites === "function" ? gamesReadFavorites(data.releases || []).map((item) => item.url) : []);
  const ranked = [...releases].sort((a, b) => Number(favorites.has(b.url)) - Number(favorites.has(a.url)));
  const shown = [...ranked.filter((release) => favorites.has(release.url)), ...ranked.filter((release) => !favorites.has(release.url)).slice(0, 5)];
  return {
    items: shown.map((release) => ({ kind: "game", label: favorites.has(release.url) ? "Game release · Favorite" : "Game release", date: release.date,
      title: release.title, note: (release.platforms || []).slice(0, 3).join(", "), href: release.url, external: true, image: release.cover || "", starred: favorites.has(release.url) })),
    hidden: releases.length - shown.length
  };
}

async function thisWeekMovies(days, signal) {
  if (typeof mediaHubMovieReleases !== "function") return { items: [], hidden: 0 };
  const films = (await mediaHubMovieReleases(signal)).filter((film) => film.date >= days[0] && film.date <= days[days.length - 1]);
  const shown = films.slice(0, 6);
  return {
    items: shown.map((film) => ({ kind: "movie", label: "In theaters", date: film.date, title: film.title, note: film.genre || "", href: film.article, external: true, image: film.poster || "" })),
    hidden: films.length - shown.length
  };
}

function thisWeekDayLabel(date, today) {
  const value = new Date(`${date}T12:00:00`);
  const diff = Math.round((value - new Date(`${today}T12:00:00`)) / 86400000);
  const weekday = value.toLocaleDateString(undefined, { weekday: "long" });
  const short = value.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return diff === 0 ? `Today · ${short}` : diff === 1 ? `Tomorrow · ${short}` : `${weekday} · ${short}`;
}

function thisWeekTime(value) {
  const match = /^(\d{2}):(\d{2})/.exec(value || "");
  if (!match) return "";
  return new Date(2000, 0, 1, Number(match[1]), Number(match[2])).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

const thisWeekOrder = ["match", "ufc", "episode", "hearing", "concert", "race", "bowling", "creator", "birthday", "kpop", "game", "movie"];

// Which channel each kind of item belongs to: its row in the programme guide and its colour.
const thisWeekChannelOf = { match: "sports", ufc: "sports", episode: "anime", hearing: "politics", concert: "live", race: "motorsports", bowling: "bowling", creator: "creator", birthday: "kpop", kpop: "kpop", game: "games", movie: "movies" };
const thisWeekChannelNames = { sports: "Sports", anime: "Anime", politics: "Politics", live: "Live Events", motorsports: "Motorsports", bowling: "Bowling", creator: "Creator Studio", kpop: "K-Pop", games: "Video Games", movies: "Movies & TV" };
const thisWeekRowOrder = ["sports", "anime", "politics", "live", "motorsports", "bowling", "creator", "kpop", "games", "movies"];
const thisWeekCellLimit = 3;

function createThisWeek({ signal, extra = [], onItems } = {}) {
  const section = element("section", "this-week");
  section.setAttribute("aria-labelledby", "this-week-title");
  const head = element("div", "this-week-head");
  const titles = element("div", "this-week-titles");
  const title = element("h2", "", "This week");
  title.id = "this-week-title";
  const sum = element("p", "this-week-sum", "");
  titles.append(title, sum);
  const days = thisWeekRange();
  const range = `${new Date(`${days[0]}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${new Date(`${days[6]}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  const side = element("div", "this-week-side");
  side.append(element("span", "this-week-range", range));
  if (typeof createNotifySettings === "function") side.append(createNotifySettings());
  head.append(titles, side);
  const status = element("p", "this-week-status", "Loading releases…");
  status.setAttribute("role", "status");
  const body = element("div", "this-week-days");
  section.append(head, status, body);

  const items = thisWeekLocalItems(days);
  const notes = [];
  let renders = 0;
  let pending = true;
  function render() {
    renders++;
    body.replaceChildren();
    // Group by channel, then by day.
    const rows = new Map();
    for (const item of items) {
      if (!days.includes(item.date)) continue;
      const channel = thisWeekChannelOf[item.kind] || "games";
      if (!rows.has(channel)) rows.set(channel, new Map(days.map((day) => [day, []])));
      rows.get(channel).get(item.date).push(item);
    }
    const order = [...rows.keys()].sort((a, b) => thisWeekRowOrder.indexOf(a) - thisWeekRowOrder.indexOf(b));
    const counts = order.map((channel) => [channel, [...rows.get(channel).values()].reduce((total, list) => total + list.length, 0)]);
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    sum.replaceChildren();
    if (total) {
      sum.append(element("strong", "", String(total)), ` thing${total === 1 ? "" : "s"} on across `,
        element("strong", "", String(order.length)), ` channel${order.length === 1 ? "" : "s"}`);
    } else sum.textContent = "Your next seven days, channel by channel";
    if (!total) {
      if (pending) return;
      body.append(element("p", "this-week-empty", "Nothing on the calendar this week. Plan a concert, set up a bowling league, follow K-pop artists or favorite a game release to fill this in."));
      return;
    }
    // Where the week goes: a segment per channel, sized by its count.
    const spectrum = element("div", `tw-spectrum${renders === 1 || renders === 2 ? " is-fresh" : ""}`);
    spectrum.setAttribute("role", "img");
    spectrum.setAttribute("aria-label", `This week by channel: ${counts.map(([channel, count]) => `${thisWeekChannelNames[channel]} ${count}`).join(", ")}`);
    for (const [channel, count] of counts) {
      const segment = element("span");
      segment.dataset.channel = channel;
      segment.style.setProperty("--n", String(count));
      segment.title = `${thisWeekChannelNames[channel]}: ${count}`;
      spectrum.append(segment);
    }

    const scroll = element("div", "tw-scroll");
    const table = element("table", `tw-grid${renders <= 2 ? " is-fresh" : ""}`);
    table.setAttribute("aria-label", `This week, ${range}`);
    const colgroup = element("colgroup");
    colgroup.append(element("col", "tw-col-chan"));
    days.forEach(() => colgroup.append(element("col")));
    const thead = element("thead");
    const headRow = element("tr");
    const corner = element("th", "", "");
    corner.scope = "col";
    corner.append(element("span", "visually-hidden", "Channel"));
    headRow.append(corner);
    for (const day of days) {
      const date = new Date(`${day}T12:00:00`);
      const th = element("th", day === days[0] ? "is-today" : "");
      th.scope = "col";
      th.append(day === days[0] ? "Today" : date.toLocaleDateString(undefined, { weekday: "short" }), element("b", "", String(date.getDate())));
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = element("tbody");
    let delay = 0;
    for (const [channel, count] of counts) {
      const tr = element("tr");
      tr.dataset.channel = channel;
      const th = element("th", "tw-chan");
      th.scope = "row";
      const label = element("div", "tw-chan-inner");
      if (typeof channelIcon === "function") label.append(channelIcon(channel));
      label.append(element("span", "", thisWeekChannelNames[channel]), element("small", "", String(count)));
      label.title = thisWeekChannelNames[channel];
      th.append(label);
      tr.append(th);
      for (const day of days) {
        const td = element("td", `tw-cell${day === days[0] ? " is-today" : ""}`);
        const list = rows.get(channel).get(day);
        if (list.length) {
          list.sort((a, b) => thisWeekOrder.indexOf(a.kind) - thisWeekOrder.indexOf(b.kind) || (a.time || "99").localeCompare(b.time || "99") || Number(Boolean(b.starred)) - Number(Boolean(a.starred)));
          const ul = element("ul");
          for (const item of list.slice(0, thisWeekCellLimit)) {
            const li = element("li");
            const block = element(item.href ? "a" : "div", `tw-block${item.starred ? " is-starred" : ""}`);
            block.style.setProperty("--d", String(delay++));
            if (item.href) {
              block.href = item.href;
              if (item.external) {
                block.target = "_blank";
                block.rel = "noopener noreferrer";
              }
            }
            if (item.note) block.title = `${item.title} · ${item.note}`;
            block.append(element("small", "", [thisWeekTime(item.time), item.label].filter(Boolean).join(" · ")), element("strong", "", item.title));
            li.append(block);
            ul.append(li);
          }
          if (list.length > thisWeekCellLimit) ul.append(element("li", "tw-more", `+${list.length - thisWeekCellLimit} more`));
          td.append(ul);
        }
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(colgroup, thead, tbody);
    scroll.append(table);
    // Phones: the same items as an agenda, a day at a time (design.css shows one or the other).
    const agenda = element("div", "tw-agenda");
    for (const day of days) {
      const list = items.filter((item) => item.date === day)
        .sort((a, b) => thisWeekRowOrder.indexOf(thisWeekChannelOf[a.kind] || "games") - thisWeekRowOrder.indexOf(thisWeekChannelOf[b.kind] || "games") || (a.time || "99").localeCompare(b.time || "99"));
      if (!list.length) continue;
      const date = new Date(`${day}T12:00:00`);
      const group = element("div", `tw-agenda-day${day === days[0] ? " is-today" : ""}`);
      const label = element("span", "tw-agenda-date", day === days[0] ? "Today" : date.toLocaleDateString(undefined, { weekday: "short" }));
      label.append(element("b", "", String(date.getDate())));
      const ul = element("ul");
      for (const item of list) {
        const li = element("li");
        const block = element(item.href ? "a" : "div", `tw-block${item.starred ? " is-starred" : ""}`);
        block.dataset.channel = thisWeekChannelOf[item.kind] || "games";
        if (item.href) {
          block.href = item.href;
          if (item.external) {
            block.target = "_blank";
            block.rel = "noopener noreferrer";
          }
        }
        block.append(element("small", "", [thisWeekTime(item.time), item.label, item.note].filter(Boolean).join(" · ")), element("strong", "", item.title));
        li.append(block);
        ul.append(li);
      }
      group.append(label, ul);
      agenda.append(group);
    }
    body.append(spectrum, scroll, agenda);
  }
  render();
  const sources = [
    ...extra,
    ["K-pop releases", thisWeekKpop(days, signal).then((list) => ({ items: list, hidden: 0 }))],
    ["idol birthdays", thisWeekIdolBirthdays(days, signal).then((list) => ({ items: list, hidden: 0 }))],
    ["races", (typeof motorsportsThisWeek === "function" ? motorsportsThisWeek(days) : Promise.resolve([])).then((list) => ({ items: list, hidden: 0 }))],
    ["game releases", thisWeekGames(days, signal)],
    ["esports matches", (typeof gamesEsportsThisWeek === "function" ? gamesEsportsThisWeek(days) : Promise.resolve([])).then((list) => ({ items: list, hidden: 0 }))],
    ["gaming showcases", (typeof gamesShowcasesThisWeek === "function" ? gamesShowcasesThisWeek(days) : Promise.resolve([])).then((list) => ({ items: list, hidden: 0 }))],
    ["movie releases", thisWeekMovies(days, signal)]
  ];
  // A slow movie lookup must not hold back games, local plans or other feeds.
  // Coalesce arrivals and preserve the focused link and horizontal scroll.
  const waiting = new Set(sources.map(([name]) => name));
  const failed = [];
  let frame = 0;
  function redraw() {
    frame = 0;
    if (signal?.aborted || !section.isConnected && signal) return;
    const focused = body.contains(document.activeElement) ? document.activeElement.href : "";
    const left = body.querySelector(".tw-scroll")?.scrollLeft || 0;
    pending = waiting.size > 0;
    render();
    const scroller = body.querySelector(".tw-scroll");
    if (scroller) scroller.scrollLeft = left;
    if (focused) [...body.querySelectorAll("a")].find(a => a.href === focused && a.getClientRects().length)?.focus({preventScroll:true});
    onItems?.(items);
    status.textContent = [pending ? `Loading ${[...waiting].join(", ")}…` : "",
      notes.length ? `Plus ${notes.join(" and ")} this week.` : "",
      failed.length ? `Couldn’t load ${failed.join(", ")}.` : ""].filter(Boolean).join(" ");
    status.hidden = !status.textContent;
  }
  for (const [name,promise] of sources) {
    promise.then(result => {
      if (signal?.aborted) return;
      items.push(...result.items);
      if (result.hidden > 0) notes.push(`${result.hidden} more ${name}`);
    }).catch(error => {
      if (error?.name !== "AbortError") failed.push(name);
    }).finally(() => {
      waiting.delete(name);
      if (!signal?.aborted && !frame) frame = requestAnimationFrame(redraw);
    });
  }
  return section;
}
