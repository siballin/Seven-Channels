// Motorsports channel (#motorsports, #motorsports/<f1|nascar|imsa|wec>, #motorsports/<series>/<round>): overview,
// calendars with sessions in your time zone, results, standings, and a live running order for F1 and NASCAR from ESPN.
// Data: data/motorsports/*.json from scripts/update_motorsports.py. Loaded on first visit; element() comes from the app.

const motorsportsCache = new Map();
function motorsportsLoad(id) {
  if (!motorsportsCache.has(id)) {
    motorsportsCache.set(id, fetch(new URL(`data/motorsports/${id}.json`, location.href)).then((response) => {
      if (!response.ok) throw new Error(`${id} data unavailable (${response.status}).`);
      return response.json();
    }).catch((error) => { motorsportsCache.delete(id); throw error; }));
  }
  return motorsportsCache.get(id);
}

const motorsportsLabels = { f1: "F1", motogp: "MotoGP", nascar: "NASCAR", imsa: "IMSA", wec: "WEC" };
const motorsportsEspn = { f1: "f1", nascar: "nascar-premier" };
const motorsportsNascarSeries = new Map(); // remembered series per championship (NASCAR 1 Cup / 2 O'Reilly / 3 Truck; MotoGP / Moto2 / Moto3)

function motorsportsDate(start, withTime = true) {
  if (!start) return "";
  if (!/T/.test(start)) return new Date(`${start}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return new Date(start).toLocaleString(undefined, withTime ? { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { weekday: "short", month: "short", day: "numeric" });
}

function motorsportsCountdown(start) {
  if (!start) return "";
  const target = /T/.test(start) ? new Date(start) : new Date(`${start}T12:00:00`);
  const diff = target - Date.now();
  if (diff <= 0) return diff > -4 * 3600000 ? "Under way" : "";
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (days > 13) return `in ${Math.round(days / 7)} weeks`;
  if (days > 0) return `in ${days} day${days === 1 ? "" : "s"}${hours ? ` ${hours} h` : ""}`;
  const minutes = Math.floor((diff % 3600000) / 60000);
  return `in ${hours ? `${hours} h ` : ""}${minutes} min`;
}

function motorsportsDone(round) {
  return Array.isArray(round.results) ? round.results.length > 0 : Boolean(round.results);
}

function motorsportsTime(start) {
  if (!start) return null;
  return /T/.test(start) ? new Date(start) : new Date(`${start}T23:59:59Z`);
}

// The first round without results that hasn't started more than a few hours ago.
function motorsportsNext(rounds) {
  return rounds.find((round) => !motorsportsDone(round) && (!round.start || motorsportsTime(round.start) > Date.now() - 6 * 3600000)) || null;
}

function motorsportsGroup(data) {
  // NASCAR and MotoGP hold several series; the others are one series.
  if (!data.series) return data;
  const wanted = motorsportsNascarSeries.get(data.id) || data.series[0]?.id;
  return data.series.find((item) => String(item.id) === String(wanted)) || data.series[0];
}

// A small flag before a driver's name (country code from the data; images from flagcdn.com).
const motorsportsRegionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(undefined, { type: "region" }) : null;
function motorsportsFlag(cc) {
  if (!/^[a-z]{2}$/.test(cc || "")) return null;
  const image = element("img", "ms-flag");
  image.src = `https://flagcdn.com/w40/${cc}.png`;
  image.width = 20;
  image.height = 15;
  image.loading = "lazy";
  let country = cc.toUpperCase();
  try { country = motorsportsRegionNames?.of(country) || country; } catch { /* keep the code */ }
  image.alt = country;
  image.title = country;
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

// Team logos from Wikipedia (data/motorsports/logos.json), loaded once before a series page draws.
let motorsportsLogos = {};
let motorsportsLogosRequest = null;
function motorsportsLoadLogos() {
  motorsportsLogosRequest ||= fetch(new URL("data/motorsports/logos.json", location.href))
    .then((response) => (response.ok ? response.json() : { teams: {} }))
    .then((data) => { motorsportsLogos = data.teams || {}; })
    .catch(() => { motorsportsLogosRequest = null; });
  return motorsportsLogosRequest;
}

// Track maps from each circuit's Wikipedia infobox (data/motorsports/tracks.json).
let motorsportsTracks = {};
let motorsportsTracksRequest = null;
function motorsportsLoadTracks() {
  motorsportsTracksRequest ||= fetch(new URL("data/motorsports/tracks.json", location.href))
    .then((response) => (response.ok ? response.json() : { circuits: {} }))
    .then((data) => { motorsportsTracks = data.circuits || {}; })
    .catch(() => { motorsportsTracksRequest = null; });
  return motorsportsTracksRequest;
}

// The layout used by this series: sports cars race road courses (Daytona's road course, not the tri-oval).
function motorsportsTrackMap(seriesId, circuit, { small = false } = {}) {
  if (seriesId==="f1" && !small && scCircuits[circuit]) return msCircuitTrace(circuit);
  const entry = motorsportsTracks[circuit];
  const maps = (entry?.maps || []).filter((item) => /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(item.url));
  if (!maps.length) return null;
  const roadCourse = maps.find((item) => /sports ?car|road|grand prix|circuit/i.test(item.caption) && !/oval|motorcycle|kart/i.test(item.caption));
  const chosen = (["imsa", "wec", "f1"].includes(seriesId) && roadCourse) || maps[0];
  const figure = element("figure", small ? "ms-track is-small" : "ms-track");
  const image = element("img");
  image.src = chosen.url;
  image.alt = `Track map of ${circuit}${chosen.caption ? `, ${chosen.caption}` : ""}`;
  image.loading = "lazy";
  image.addEventListener("error", () => figure.remove(), { once: true });
  figure.append(image);
  if (!small) {
    const caption = element("figcaption");
    if (chosen.caption) caption.append(`${chosen.caption} · `);
    const link = element("a", "", "Wikimedia");
    link.href = `https://en.wikipedia.org/wiki/${encodeURIComponent((entry.article || circuit).replaceAll(" ", "_"))}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    caption.append("Map: ", link);
    figure.append(caption);
  }
  return figure;
}

// Driver and team pages: #motorsports/<series>/driver/<slug> and #motorsports/<series>/team/<slug>.
function motorsportsSlug(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// A team name with its logo (or its flag when there's no logo); a link to its team page when seriesId is given.
function motorsportsTeam(name, cc = "", seriesId = "") {
  const span = element(seriesId && name ? "a" : "span", "ms-person ms-team");
  if (seriesId && name) span.href = `#motorsports/${seriesId}/team/${motorsportsSlug(name)}`;
  const url = motorsportsLogos[name]?.url || "";
  if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) {
    const logo = element("img", "ms-logo");
    logo.src = url;
    logo.alt = "";
    logo.loading = "lazy";
    logo.addEventListener("error", () => logo.remove(), { once: true });
    span.append(logo);
  } else {
    const flag = motorsportsFlag(cc);
    if (flag) span.append(flag);
  }
  span.append(name || "");
  return span;
}

// Driver headshots from Wikipedia (data/motorsports/headshots.json).
let motorsportsHeads = {};
let motorsportsHeadsRequest = null;
function motorsportsLoadHeads() {
  motorsportsHeadsRequest ||= fetch(new URL("data/motorsports/headshots.json", location.href))
    .then((response) => (response.ok ? response.json() : { drivers: {} }))
    .then((data) => { motorsportsHeads = data.drivers || {}; })
    .catch(() => { motorsportsHeadsRequest = null; });
  return motorsportsHeadsRequest;
}

// "Name" with headshot and flag; accepts {name, cc}, a row with driver/name + cc, or a plain string.
// With seriesId, the name links to the driver's page.
function motorsportsPerson(person, nameKey = "name", seriesId = "") {
  const name = typeof person === "string" ? person : person?.[nameKey] || person?.name || "";
  const span = element(seriesId && name ? "a" : "span", "ms-person");
  if (seriesId && name) span.href = `#motorsports/${seriesId}/driver/${motorsportsSlug(name)}`;
  const head = motorsportsHeads[name]?.url || "";
  if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(head)) {
    const image = element("img", "ms-face");
    image.src = head;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove(), { once: true });
    span.append(image);
  }
  const flag = typeof person === "string" ? null : motorsportsFlag(person?.cc);
  if (flag) span.append(flag);
  span.append(name);
  return span;
}

function motorsportsPeople(list, { stacked = false } = {}) {
  const span = element("span", stacked ? "ms-people is-stacked" : "ms-people");
  (list || []).forEach((person, index) => {
    if (index && !stacked) span.append(", ");
    span.append(motorsportsPerson(person));
  });
  return span;
}

// Winner line for a calendar row: driver (with flag) · team, or each class's team.
function motorsportsWinnerNode(round) {
  if (Array.isArray(round.results) && round.results.length) {
    const first = round.results.find((row) => row.pos === 1) || round.results[0];
    const span = element("span");
    span.append(motorsportsPerson(first, "driver"));
    if (first.team) span.append(" · ", motorsportsTeam(first.team));
    return span;
  }
  if (round.winners && Object.keys(round.winners).length) {
    const span = element("span");
    Object.entries(round.winners).forEach(([name, item], index) => {
      if (index) span.append(" · ");
      span.append(`${name}: `, motorsportsTeam(item.team, item.cc));
    });
    return span;
  }
  return null;
}

function motorsportsWinnerText(round) {
  if (Array.isArray(round.results) && round.results.length) {
    const first = round.results.find((row) => row.pos === 1) || round.results[0];
    return `${first.driver}${first.team ? ` · ${first.team}` : ""}`;
  }
  if (round.winner) return round.winner;
  if (round.winners && Object.keys(round.winners).length) return Object.entries(round.winners).map(([name, item]) => `${name}: ${item.team}`).join(" · ");
  return "";
}

function motorsportsNav(active) {
  const nav = element("nav", "ms-nav");
  nav.setAttribute("aria-label", "Series");
  for (const [id, label] of [["", "Overview"], ...Object.entries(motorsportsLabels)]) {
    const link = element("a", id === active ? "is-active" : "", label);
    link.href = id ? `#motorsports/${id}` : "#motorsports";
    if (id === active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  return nav;
}

function motorsportsTable(columns, rows) {
  const scroll = element("div", "ms-scroll");
  const table = element("table", "ms-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const [label] of columns) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  for (const row of rows) {
    const tr = element("tr", row.pos === 1 ? "is-first" : "");
    for (const [, read] of columns) {
      const value = read(row);
      const td = element("td");
      if (value instanceof Node) td.append(value);
      else td.textContent = value == null || value === "" ? "—" : String(value);
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(head, body);
  scroll.append(table);
  return scroll;
}

function motorsportsCredit(data) {
  const credit = element("p", "ms-muted ms-credit");
  const link = element("a", "", data.source?.name || "Source");
  link.href = data.source?.url || "#";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  credit.append("Data: ", link, data.source?.license ? ` (${data.source.license})` : "", data.timesNote ? `. ${data.timesNote.replace("are US Eastern", "are shown in your time zone")}` : "",
    data.generatedAt ? `. Updated ${new Date(data.generatedAt).toLocaleDateString()}.` : ".");
  return credit;
}

// ---------- live (ESPN) ----------

async function motorsportsLive(id, box) {
  const slug = motorsportsEspn[id];
  if (!slug) return;
  try {
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/racing/${slug}/scoreboard`);
    if (!response.ok) return;
    const data = await response.json();
    for (const event of data.events || []) {
      const session = (event.competitions || []).find((competition) => competition.status?.type?.state === "in");
      if (!session) continue;
      const order = [...(session.competitors || [])].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).slice(0, 20);
      const card = element("section", "ms-live");
      const title = element("h3");
      title.append(element("span", "ms-live-dot"), `Live: ${event.shortName || event.name} · ${session.type?.text || session.type?.abbreviation || "Session"}`);
      card.append(title, element("p", "ms-muted", session.status?.type?.detail || session.status?.type?.shortDetail || ""));
      const list = element("ol", "ms-live-order");
      for (const competitor of order) {
        const item = element("li");
        const name = element("strong", "ms-person");
        const flagHref = competitor.athlete?.flag?.href || "";
        if (/^https:\/\/a\.espncdn\.com\//.test(flagHref)) {
          const flag = element("img", "ms-flag");
          flag.src = flagHref;
          flag.alt = competitor.athlete.flag.alt || "";
          flag.title = competitor.athlete.flag.alt || "";
          flag.width = 20;
          flag.height = 15;
          name.append(flag);
        }
        name.append(competitor.athlete?.displayName || competitor.athlete?.shortName || "");
        item.append(name,
          element("small", "", [competitor.vehicle?.number ? `#${competitor.vehicle.number}` : "", competitor.vehicle?.manufacturer || competitor.team?.displayName || ""].filter(Boolean).join(" · ")));
        list.append(item);
      }
      card.append(list, element("p", "ms-muted", "Running order from ESPN; refreshes every 30 seconds."));
      box.replaceChildren(card);
      setTimeout(() => { if (box.isConnected) motorsportsLive(id, box); }, 30000);
      return;
    }
    box.replaceChildren();
  } catch {
    // Live order is optional.
  }
}

// ---------- overview ----------

async function motorsportsOverview(container) {
  const page = element("section", "ms-page");
  page.append(motorsportsNav(""));
  const live = element("div", "ms-live-area");
  page.append(live);
  const grid = element("div", "ms-cards");
  page.append(grid);
  container.replaceChildren(page);
  for (const id of Object.keys(motorsportsEspn)) {
    const slot = element("div");
    live.append(slot);
    motorsportsLive(id, slot);
  }
  const [summary] = await Promise.all([typeof loadMotorsportsSummary === "function" ? loadMotorsportsSummary() : [], motorsportsLoadHeads()]);
  if (!summary.length) throw new Error("No motorsports summary yet.");
  for (const id of Object.keys(motorsportsLabels)) {
    const item = summary.find((entry) => entry.id === id);
    const card = element("a", `ms-card series-${id}`);
    card.href = `#motorsports/${id}`;
    if (!item) {
      card.append(element("h3", "", motorsportsLabels[id]), element("p", "ms-muted", "Data isn’t available yet."));
      grid.append(card);
      continue;
    }
    // Signal card: what's next (or who won), the season strip and the top of the table (motorsports-viz.js).
    const head = element("div", "ms-card-head");
    head.append(element("h3", "", item.name), element("span", "ms-card-season", String(item.season || "")));
    card.append(head);
    const hero = element("div", "ms-card-hero");
    if (item.next) {
      const countdown = motorsportsCountdown(item.next.start);
      hero.append(element("small", "", `Next · round ${item.next.round ?? ""}`.replace(/ round $/, "")), element("strong", "ms-card-title", item.next.name),
        element("b", "ms-card-big", countdown || motorsportsDate(item.next.start, false)),
        element("small", "", [motorsportsDate(item.next.start), item.next.track].filter(Boolean).join(" · ")));
    } else if (item.leader?.name) {
      const scope = item.leader.title && !/^(drivers|riders)$/i.test(item.leader.title) ? ` · ${item.leader.title.replace(/ drivers$/, "")}` : "";
      const name = element("strong", "ms-card-title");
      name.append(motorsportsPerson({ name: item.leader.name, cc: item.leader.cc }));
      hero.append(element("small", "", `${item.complete ? `${item.season} champion` : "Points leader"}${scope}`), name,
        element("b", "ms-card-big", `${Number(item.leader.points).toLocaleString()} pts`));
    }
    card.append(hero);
    if (typeof msSeasonStrip === "function" && item.rounds?.length) {
      const strip = msSeasonStrip(id, item.rounds, { nextRound: item.next?.round ?? null });
      strip.setAttribute("aria-hidden", "true");
      card.append(strip);
    }
    const top = typeof msTopBars === "function" ? msTopBars(id, item.top) : null;
    if (top) card.append(top);
    if (item.last) {
      const block = element("div", "ms-card-last");
      const winner = element("span", "");
      winner.append(item.last.winner ? motorsportsPerson({ name: item.last.winner, cc: item.last.cc }) : "Result pending");
      block.append(element("small", "", `Last: ${item.last.name}`), winner);
      card.append(block);
    }
    grid.append(card);
  }
}

// ---------- series ----------

function motorsportsRoundRow(id, round, nextRound) {
  const item = element("li", `ms-round${round === nextRound ? " is-next" : ""}${motorsportsDone(round) ? " is-done" : ""}`);
  const link = element("a", "ms-round-link");
  link.href = `#motorsports/${id}/${round.round}`;
  const when = element("span", "ms-round-date");
  when.append(element("strong", "", motorsportsDate(round.start, false)), element("small", "", `Round ${round.round}`));
  const what = element("span", "ms-round-body");
  what.append(element("strong", "", round.name), element("small", "", [round.circuit || round.track, round.location].filter(Boolean).join(" · ")));
  const winner = motorsportsWinnerNode(round) || (round.winner ? document.createTextNode(round.winner) : null);
  if (winner) {
    const line = element("span", "ms-round-winner", "🏁 ");
    line.append(winner);
    what.append(line);
  }
  else if (round === nextRound) what.append(element("span", "ms-round-next", `Next up · ${motorsportsCountdown(round.start) || motorsportsDate(round.start)}`));
  link.append(when, what);
  item.append(link);
  const thumb = round === nextRound ? motorsportsTrackMap(id, round.circuit || round.track, { small: true }) : null;
  if (thumb) item.append(thumb);
  if (round === nextRound && round.sessions?.length) {
    const sessions = element("ul", "ms-sessions");
    for (const session of round.sessions) {
      const li = element("li", new Date(session.start) < Date.now() ? "is-past" : "");
      li.append(element("span", "", session.name), element("strong", "", motorsportsDate(session.start)));
      sessions.append(li);
    }
    item.append(sessions);
  }
  return item;
}

function motorsportsStandings(group, seriesId = "") {
  const wrap = element("div", "ms-standings");
  for (const table of group.standings || []) {
    const section = element("section", "ms-section");
    section.append(element("h4", "", table.title));
    const rows = table.rows || [];
    const teamsTable = !/driver/i.test(table.title);
    const linked = seriesId && seriesId !== "imsa" && seriesId !== "wec" ? seriesId : "";
    const columns = [["Pos", (row) => row.pos], ["", (row) => (row.drivers ? motorsportsPeople(row.drivers) : teamsTable ? motorsportsTeam(row.name, row.cc, linked) : motorsportsPerson(row, "name", linked))]];
    if (rows.some((row) => row.team)) columns.push(["Team", (row) => (row.team ? motorsportsTeam(row.team.split(", ")[0], "", linked) : "")]);
    columns.push(["Pts", (row) => row.points]);
    if (rows.some((row) => row.wins != null)) columns.push(["Wins", (row) => row.wins]);
    if (rows.some((row) => row.podiums != null)) columns.push(["Podiums", (row) => row.podiums]);
    if (rows.some((row) => row.top5 != null)) columns.push(["Top 5", (row) => row.top5], ["Top 10", (row) => row.top10]);
    columns[1][0] = /drivers/i.test(table.title) ? "Driver" : /riders/i.test(table.title) ? "Rider" : "Team";
    section.append(motorsportsTable(columns, rows));
    wrap.append(section);
  }
  if (!wrap.childElementCount) wrap.append(element("p", "ms-muted", "Standings aren’t available yet."));
  return wrap;
}

function motorsportsRoundDetail(id, data, group, round) {
  const page = element("section", "ms-round-detail");
  const back = element("a", "ms-back", `← ${data.name} calendar`);
  back.href = `#motorsports/${id}`;
  // F1: a race-weekend hero with the podium and track map (motorsports-f1.js) instead of the plain heading.
  const f1Hero = id === "f1" && typeof msF1Hero === "function";
  if (f1Hero) page.append(back, msF1Hero(round, group, motorsportsTrackMap(id, round.circuit || round.track)));
  else page.append(back, element("h3", "", round.name), element("p", "ms-muted", [round.circuit || round.track, round.location, motorsportsDate(round.start)].filter(Boolean).join(" · ")));
  const top = element("div", "ms-round-top");
  if (round.sessions?.length) {
    const sessions = element("ul", "ms-sessions");
    for (const session of round.sessions) {
      const li = element("li", new Date(session.start) < Date.now() ? "is-past" : "");
      li.append(element("span", "", session.name), element("strong", "", motorsportsDate(session.start)));
      sessions.append(li);
    }
    top.append(sessions);
  }
  const map = f1Hero ? null : motorsportsTrackMap(id, round.circuit || round.track);
  if (map) top.append(map);
  if (top.childElementCount) page.append(top);
  const hasQuali = id === "f1" ? round.qualifying?.length : round.qualifying?.some((part) => part.rows?.length);
  if ((id === "f1" || id === "motogp") && (round.results?.length || hasQuali)) {
    const who = id === "motogp" ? "Rider" : "Driver";
    // F1: starting grid and grid-to-finish chart before the tables.
    if (id === "f1" && typeof msF1GridView === "function" && round.results?.length) {
      const visuals = element("div", "f1-visuals");
      for (const part of [msF1GridView(round.results), msF1PositionChart(round.results)]) if (part) visuals.append(part);
      if (visuals.childElementCount) page.append(visuals);
      page.append(msLapPanel(data.season,round));
    }
    for (const [title, rows] of [["Race", round.results || []], ["Sprint", round.sprint || []]]) {
      if (!rows.length) continue;
      const columns = [["Pos", (row) => row.pos ?? "—"], ["No", (row) => row.number], [who, (row) => motorsportsPerson(row, "driver", id)], ["Team", (row) => motorsportsTeam(row.team, "", id)]];
      if (id === "f1") columns.push(["Grid", (row) => row.grid || "Pit"]);
      columns.push(["Laps", (row) => row.laps], ["Time / status", (row) => `${row.time ?? ""}${row.fastest ? " ⏱" : ""}`], ["Pts", (row) => row.points || ""]);
      page.append(element("h4", "", title), motorsportsTable(columns, rows));
    }
    if ((round.results || []).some((row) => row.fastest)) page.append(element("p", "ms-muted", "⏱ fastest lap"));
    if (id === "f1" && round.qualifying?.length) {
      page.append(element("h4", "", "Qualifying"), motorsportsTable([["Pos", (row) => row.pos ?? "—"], ["No", (row) => row.number], ["Driver", (row) => motorsportsPerson(row, "driver", id)],
        ["Team", (row) => motorsportsTeam(row.team, "", id)], ["Q1", (row) => row.q1], ["Q2", (row) => row.q2], ["Q3", (row) => row.q3]], round.qualifying));
    }
    if (id === "motogp") {
      for (const part of round.qualifying || []) {
        if (!part.rows?.length) continue;
        page.append(element("h4", "", `Qualifying ${part.name.replace(/^Q/, "")}`.replace(/ $/, "")), motorsportsTable([["Pos", (row) => row.pos ?? "—"], ["No", (row) => row.number],
          ["Rider", (row) => motorsportsPerson(row, "driver", id)], ["Team", (row) => motorsportsTeam(row.team, "", id)], ["Best lap", (row) => row.best], ["Gap", (row) => row.gap], ["Laps", (row) => row.laps]], part.rows));
      }
    }
  } else if (id === "nascar" && round.results?.length) {
    const facts = [round.stageWinners?.length ? `Stage winners: ${round.stageWinners.map((item) => `${item.stage}: ${item.driver}`).join(", ")}` : "",
      round.cautions != null ? `${round.cautions} cautions` : "", round.leadChanges != null ? `${round.leadChanges} lead changes among ${round.leaders} drivers` : "",
      round.margin ? `Margin ${round.margin} s` : "", round.averageSpeed ? `Average ${round.averageSpeed} mph` : ""].filter(Boolean);
    if (facts.length) page.append(element("p", "ms-facts", facts.join(" · ")));
    page.append(motorsportsTable([["Pos", (row) => row.pos], ["Start", (row) => row.start], ["#", (row) => row.car], ["Driver", (row) => motorsportsPerson(row, "driver", id)], ["Team", (row) => motorsportsTeam(row.team, "", id)],
      ["Make", (row) => row.make], ["Laps", (row) => row.laps], ["Led", (row) => row.led || ""], ["Status", (row) => row.status], ["Pts", (row) => row.points]], round.results));
  } else if (round.winners && Object.keys(round.winners).length) {
    const grid = element("div", "ms-class-winners");
    for (const [name, item] of Object.entries(round.winners)) {
      const card = element("div", "ms-class-winner");
      const team = element("strong");
      team.append(motorsportsTeam(item.team, item.cc));
      card.append(element("small", "", `${name} winner`), team, motorsportsPeople(item.drivers, { stacked: true }));
      grid.append(card);
    }
    page.append(grid, element("p", "ms-muted", "Class winners from Wikipedia; the full classification is on the race report."));
  } else {
    page.append(element("p", "ms-muted", "Results appear here after the race."));
  }
  return page;
}

async function motorsportsSeriesPage(container, id, roundNumber) {
  const [data] = await Promise.all([motorsportsLoad(id), motorsportsLoadLogos(), motorsportsLoadTracks(), motorsportsLoadHeads()]);
  const page = element("section", "ms-page");
  page.append(motorsportsNav(id));
  const head = element("div", "ms-head");
  head.append(element("h2", "", `${data.name} ${data.season}`));
  if (data.series?.length > 1) {
    const label = element("label", "field", "Series");
    const select = element("select");
    const current = String(motorsportsGroup(data).id);
    for (const series of data.series) {
      const option = element("option", "", series.name);
      option.value = String(series.id);
      option.selected = String(series.id) === current;
      select.append(option);
    }
    select.addEventListener("change", () => { motorsportsNascarSeries.set(id, select.value); motorsportsSeriesPage(container, id, roundNumber); });
    label.append(select);
    head.append(label);
  }
  page.append(head);
  const group = motorsportsGroup(data);
  const rounds = group.rounds || [];
  const live = element("div", "ms-live-area");
  page.append(live);
  motorsportsLive(id, live);
  const round = roundNumber ? rounds.find((item) => String(item.round) === String(roundNumber)) : null;
  if (round) {
    page.append(motorsportsRoundDetail(id, data, group, round));
  } else {
    const next = motorsportsNext(rounds);
    // Season strip, wins by team and the championship race (motorsports-viz.js).
    const season = typeof msSeasonPanel === "function" ? msSeasonPanel(id, data, group, next) : null;
    const race = (id === "f1" || id === "motogp") && typeof msPointsRaceChart === "function" ? msPointsRaceChart(id, group) : null;
    if (season || race) {
      const visuals = element("div", "msv-panels");
      for (const part of [season, race]) if (part) visuals.append(part);
      page.append(visuals);
    }
    const layout = element("div", "ms-layout");
    const calendar = element("section", "ms-section");
    calendar.append(element("h3", "", "Calendar"));
    if (!next) calendar.append(element("p", "ms-card-done", `${data.season} season complete. Next season’s calendar will appear when it’s published.`));
    // The last three finished rounds stay in view; earlier ones fold into "Earlier rounds".
    const finished = rounds.filter((item) => motorsportsDone(item));
    const cutoff = finished.length > 5 ? rounds.indexOf(finished[finished.length - 3]) : 0;
    const folded = new Set(rounds.slice(0, Math.max(0, cutoff)));
    if (folded.size) {
      const earlier = element("details", "ms-earlier");
      earlier.append(element("summary", "", `Earlier rounds (${folded.size})`));
      const old = element("ol", "ms-rounds");
      rounds.filter((item) => folded.has(item)).forEach((item) => old.append(motorsportsRoundRow(id, item, next)));
      earlier.append(old);
      calendar.append(earlier);
    }
    const list = element("ol", "ms-rounds");
    rounds.filter((item) => !folded.has(item)).forEach((item) => list.append(motorsportsRoundRow(id, item, next)));
    calendar.append(list);
    const standings = element("section", "ms-section");
    standings.append(element("h3", "", "Standings"));
    // F1: team-colored championship bars above the tables (motorsports-f1.js).
    const bars = id === "f1" && typeof msF1StandingsBars === "function" ? msF1StandingsBars(group) : null;
    if (bars) standings.append(bars);
    standings.append(motorsportsStandings(group, id));
    layout.append(calendar, standings);
    page.append(layout);
  }
  page.append(motorsportsCredit(data));
  container.replaceChildren(page);
}

function createMotorsports(route = "") {
  const container = element("div", "ms-view");
  container.append(element("p", "ms-muted", "Loading…"));
  const person = /^(f1|motogp|nascar)\/(driver|team)\/([\w-]+)$/.exec(route);
  const match = person ? null : /^(f1|motogp|nascar|imsa|wec)(?:\/(\d+))?$/.exec(route);
  (person ? motorsportsProfilePage(container, person[1], person[2], person[3]) : match ? motorsportsSeriesPage(container, match[1], match[2]) : motorsportsOverview(container)).catch((error) => {
    console.error("Could not load motorsports data.", error);
    container.replaceChildren(motorsportsNav(person?.[1] || match?.[1] || ""), element("p", "", "Motorsports data isn’t available yet. It’s built when the site is published."));
  });
  return container;
}

// ---------- driver and team pages ----------

const motorsportsWikiCache = new Map();
function motorsportsWikiSummary(title) {
  if (!title) return Promise.resolve(null);
  if (!motorsportsWikiCache.has(title)) {
    motorsportsWikiCache.set(title, fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`)
      .then((response) => (response.ok ? response.json() : null)).catch(() => null));
  }
  return motorsportsWikiCache.get(title);
}

// Qualifying position for a round (F1: the qualifying table; MotoGP: Q2 gives 1–12, Q1 places 3+ give 13+).
function motorsportsQualiPos(round, name) {
  if (Array.isArray(round.qualifying) && round.qualifying.length && !round.qualifying[0]?.rows) {
    return round.qualifying.find((row) => row.driver === name)?.pos ?? null;
  }
  const q2 = (round.qualifying || []).find((part) => part.name === "Q2")?.rows || [];
  const q1 = (round.qualifying || []).find((part) => part.name === "Q1")?.rows || [];
  const inQ2 = q2.find((row) => row.driver === name);
  if (inQ2?.pos) return inQ2.pos;
  const inQ1 = q1.find((row) => row.driver === name);
  return inQ1?.pos ? inQ1.pos + 10 : null;
}

function motorsportsDnf(id, row) {
  if (!row) return false;
  if (row.pos == null) return true;
  if (id === "f1") return Boolean(row.status) && !/finished|lap/i.test(row.status);
  if (id === "nascar") return Boolean(row.status) && !/running/i.test(row.status);
  return false;
}

function motorsportsStat(label, value) {
  const tile = element("div", "ms-profile-stat");
  tile.append(element("strong", "", value == null || value === "" ? "—" : String(value)), element("small", "", label));
  return tile;
}

async function motorsportsProfilePage(container, id, kind, slug) {
  const [data] = await Promise.all([motorsportsLoad(id), motorsportsLoadLogos(), motorsportsLoadHeads()]);
  const groups = data.series || [data];
  const nameIn = (group) => {
    const names = new Set();
    for (const round of group.rounds || []) for (const row of [...(round.results || []), ...(round.sprint || [])]) names.add(kind === "team" ? row.team : row.driver);
    for (const table of group.standings || []) for (const row of table.rows || []) {
      if (kind === "driver" && /driver|rider/i.test(table.title)) names.add(row.name);
      if (kind === "team") { names.add(row.team?.split(", ")[0]); if (!/driver|rider/i.test(table.title)) names.add(row.name); }
    }
    return [...names].find((name) => name && motorsportsSlug(name) === slug) || "";
  };
  const preferred = motorsportsGroup(data);
  const group = nameIn(preferred) ? preferred : groups.find((item) => nameIn(item)) || preferred;
  const name = nameIn(group);
  const page = element("section", "ms-page ms-profile");
  page.append(motorsportsNav(id));
  const back = element("a", "ms-back", `← ${group.name || data.name} ${data.season}`);
  back.href = `#motorsports/${id}`;
  page.append(back);
  if (!name) {
    page.append(element("p", "ms-muted", `No ${kind} by that name in the ${data.season} ${data.name} data.`));
    container.replaceChildren(page);
    return;
  }
  const rounds = group.rounds || [];
  const driverTable = (group.standings || []).find((table) => /driver|rider/i.test(table.title)) || { rows: [] };
  const teamTable = (group.standings || []).find((table) => !/driver|rider/i.test(table.title)) || { rows: [] };
  const hero = element("div", "ms-profile-hero");
  const facts = element("div", "ms-profile-facts");
  const stats = element("div", "ms-profile-stats");

  if (kind === "driver") {
    const standing = driverTable.rows.find((row) => row.name === name);
    const races = rounds.map((round) => ({ round, row: (round.results || []).find((item) => item.driver === name), sprint: (round.sprint || []).find((item) => item.driver === name) }))
      .filter((item) => item.row || item.sprint || motorsportsQualiPos(item.round, name));
    const finishes = races.map((item) => item.row?.pos).filter((pos) => Number.isFinite(pos));
    const cc = standing?.cc || races.find((item) => item.row?.cc)?.row?.cc || "";
    const teams = [...new Set([...races.map((item) => item.row?.team), ...(standing?.team ? standing.team.split(", ") : [])].filter(Boolean))];
    const head = motorsportsHeads[name]?.url || "";
    if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(head)) {
      const image = element("img", "ms-profile-photo");
      image.src = head.replace(/\/\d+px-/, "/330px-");
      image.alt = "";
      image.addEventListener("error", () => { image.src = head; }, { once: true });
      hero.append(image);
    } else {
      hero.append(element("span", "ms-profile-photo ms-profile-initials", name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")));
    }
    const title = element("h2", "");
    const flag = motorsportsFlag(cc);
    if (flag) title.append(flag, " ");
    title.append(name);
    facts.append(title);
    const teamLine = element("p", "ms-profile-teams");
    teams.forEach((team, index) => { if (index) teamLine.append(" · "); teamLine.append(motorsportsTeam(team, "", id)); });
    if (teams.length) facts.append(teamLine);
    stats.append(motorsportsStat("Championship", standing?.pos ? `P${standing.pos}` : ""), motorsportsStat("Points", standing?.points ?? races.reduce((sum, item) => sum + (item.row?.points || 0) + (item.sprint?.points || 0), 0)),
      motorsportsStat("Wins", finishes.filter((pos) => pos === 1).length), motorsportsStat("Podiums", finishes.filter((pos) => pos <= 3).length),
      motorsportsStat("Poles", races.filter((item) => motorsportsQualiPos(item.round, name) === 1).length), motorsportsStat("Best finish", finishes.length ? `P${Math.min(...finishes)}` : ""),
      motorsportsStat("Average finish", finishes.length ? (finishes.reduce((a, b) => a + b, 0) / finishes.length).toFixed(1) : ""), motorsportsStat("DNFs", races.filter((item) => item.row && motorsportsDnf(id, item.row)).length));
    hero.append(facts);
    page.append(hero, stats);
    const bio = element("div", "ms-profile-bio");
    page.append(bio);
    motorsportsWikiSummary((data.driverArticles || {})[name] || name).then((summary) => {
      if (!summary?.extract || !/driver|rider|racer|racing|motorcycle|nascar/i.test(`${summary.description || ""} ${summary.extract.slice(0, 200)}`)) return;
      const link = element("a", "", "Wikipedia");
      link.href = summary.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(name)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const credit = element("small", "ms-muted");
      credit.append("From ", link, " (CC BY-SA 4.0)");
      bio.append(element("p", "", summary.extract), credit);
    });
    const hasSprint = races.some((item) => item.sprint);
    const columns = [["Rd", (item) => item.round.round], ["Race", (item) => { const a = element("a", "", item.round.name); a.href = `#motorsports/${id}/${item.round.round}`; return a; }],
      ["Quali", (item) => motorsportsQualiPos(item.round, name) ?? ""], ["Grid", (item) => item.row?.grid ?? item.row?.start ?? ""],
      ["Finish", (item) => (item.row ? (item.row.pos ?? (item.row.time || item.row.status || "DNF")) : "")], ["Pts", (item) => item.row?.points || ""]];
    if (hasSprint) columns.push(["Sprint", (item) => item.sprint?.pos ?? ""], ["Sprint pts", (item) => item.sprint?.points || ""]);
    if (id !== "f1" && id !== "nascar") columns.splice(3, 1);
    page.append(element("h3", "", `${data.season} results`), races.length ? motorsportsTable(columns, races) : element("p", "ms-muted", "No results yet this season."));
  } else {
    const standing = teamTable.rows.find((row) => row.name === name);
    const races = rounds.map((round) => ({ round, rows: (round.results || []).filter((item) => item.team === name), sprint: (round.sprint || []).filter((item) => item.team === name) }))
      .filter((item) => item.rows.length || item.sprint.length);
    const drivers = [...new Set(races.flatMap((item) => item.rows.map((row) => row.driver)))];
    const finishes = races.flatMap((item) => item.rows.map((row) => row.pos)).filter((pos) => Number.isFinite(pos));
    const logo = motorsportsLogos[name]?.url || "";
    if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(logo)) {
      const image = element("img", "ms-profile-logo");
      image.src = logo;
      image.alt = "";
      hero.append(image);
    } else {
      hero.append(element("span", "ms-profile-photo ms-profile-initials", name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")));
    }
    facts.append(element("h2", "", name));
    const line = element("p", "ms-profile-teams");
    drivers.forEach((driver, index) => {
      if (index) line.append(" · ");
      const points = driverTable.rows.find((row) => row.name === driver)?.points;
      line.append(motorsportsPerson({ name: driver, cc: races.flatMap((item) => item.rows).find((row) => row.driver === driver)?.cc }, "name", id), points != null ? ` (${points} pts)` : "");
    });
    if (drivers.length) facts.append(line);
    hero.append(facts);
    const teamPoints = races.reduce((sum, item) => sum + [...item.rows, ...item.sprint].reduce((total, row) => total + (row.points || 0), 0), 0);
    stats.append(motorsportsStat("Championship", standing?.pos ? `P${standing.pos}` : ""), motorsportsStat("Points", standing?.points ?? teamPoints),
      motorsportsStat("Wins", finishes.filter((pos) => pos === 1).length), motorsportsStat("Podiums", finishes.filter((pos) => pos <= 3).length),
      motorsportsStat("Best finish", finishes.length ? `P${Math.min(...finishes)}` : ""), motorsportsStat("Drivers", drivers.length));
    page.append(hero, stats);
    const columns = [["Rd", (item) => item.round.round], ["Race", (item) => { const a = element("a", "", item.round.name); a.href = `#motorsports/${id}/${item.round.round}`; return a; }]];
    for (const driver of drivers) columns.push([driver.split(" ").slice(-1)[0], (item) => { const row = item.rows.find((entry) => entry.driver === driver); return row ? (row.pos ?? (row.time || "DNF")) : ""; }]);
    columns.push(["Pts", (item) => [...item.rows, ...item.sprint].reduce((total, row) => total + (row.points || 0), 0) || ""]);
    page.append(element("h3", "", `${data.season} results`), races.length ? motorsportsTable(columns, races) : element("p", "ms-muted", "No results yet this season."));
  }
  page.append(motorsportsCredit(data));
  container.replaceChildren(page);
}
