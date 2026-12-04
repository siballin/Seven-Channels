// UFC (lazy, Sports channel): the next or latest event on the Sports homepage and #sports/ufc with every fight on
// the card, records and countries, and results (method, round, time, judges' scores). ESPN's free MMA scoreboard
// (site.api.espn.com …/mma/ufc/scoreboard); it has no height, reach or fight stats, so none are shown.

// ---------- pure helpers (also used by tests/sports-ufc.test.js) ----------

const ufcMethods = { decision: "Decision", kotko: "KO/TKO", submission: "Submission", dq: "Disqualification", "no contest": "No contest", draw: "Draw" };

function ufcRecord(summary) {
  const [w, l, d] = String(summary || "").split("-").map(Number);
  return Number.isFinite(w) && Number.isFinite(l) ? { w, l, d: Number.isFinite(d) ? d : 0, text: summary } : null;
}

/** Judges' cards: each judge's score for both fighters, and whether the decision was unanimous, split or majority. */
function ufcScorecards(fighters) {
  const cards = fighters.map((fighter) => (fighter.linescores?.[0]?.linescores || []).map((line) => Number(line.value)));
  if (cards.length !== 2 || !cards[0].length || cards[0].length !== cards[1].length) return null;
  const judges = cards[0].map((score, index) => [score, cards[1][index]]);
  const wins = [judges.filter(([a, b]) => a > b).length, judges.filter(([a, b]) => b > a).length];
  const even = judges.length - wins[0] - wins[1];
  // A winner needs most of the judges; otherwise the fight is a draw (unanimous, majority or split).
  const won = Math.max(...wins) > judges.length / 2;
  const verdict = won
    ? (Math.min(...wins) > 0 ? "Split" : even > 0 ? "Majority" : "Unanimous")
    : (even === judges.length ? "Unanimous draw" : Math.min(...wins) > 0 ? "Split draw" : "Majority draw");
  return { judges, verdict, draw: !won };
}

/** One competition -> a fight. Fighters keep ESPN's order (1 = red corner, listed first). */
function ufcFight(competition) {
  const status = competition.status?.type || {};
  const fighters = [...(competition.competitors || [])].sort((a, b) => (a.order || 9) - (b.order || 9)).map((competitor) => ({
    id: String(competitor.id || competitor.athlete?.id || ""), name: competitor.athlete?.displayName || competitor.athlete?.fullName || "",
    short: competitor.athlete?.shortName || "", country: competitor.athlete?.flag?.alt || "", flag: competitor.athlete?.flag?.href || "",
    record: ufcRecord(competitor.records?.find((record) => record.type === "total")?.summary), winner: competitor.winner === true, linescores: competitor.linescores || [],
  }));
  const detail = (competition.details || []).map((item) => item.type?.text || "").find((text) => /^Unofficial Winner /i.test(text)) || "";
  const methodKey = detail.replace(/^Unofficial Winner /i, "").trim().toLowerCase();
  const done = Boolean(status.completed);
  const hasWinner = fighters.some((fighter) => fighter.winner);
  const scorecards = done ? ufcScorecards(fighters) : null;
  let method = done ? (ufcMethods[methodKey] || (methodKey ? methodKey.replace(/\b\w/g, (letter) => letter.toUpperCase()) : "")) : "";
  if (done && !hasWinner) method = scorecards?.draw ? `Draw (${scorecards.verdict.replace(/ draw$/, "").toLowerCase()})` : /draw/i.test(methodKey) ? "Draw" : method || "No contest";
  if (method === "Decision" && scorecards && !scorecards.draw) method = `Decision (${scorecards.verdict.toLowerCase()})`;
  return { id: String(competition.id || ""), weight: competition.type?.abbreviation || "", rounds: competition.format?.regulation?.periods || null,
    date: competition.date || competition.startDate || "", state: status.state || "pre", done, fighters, method,
    endRound: done ? competition.status?.period || null : null, endTime: done ? competition.status?.displayClock || "" : "", scorecards,
    broadcast: competition.broadcast || (competition.broadcasts || []).flatMap((item) => item.names || [])[0] || "", detail: status.shortDetail || status.detail || "" };
}

/**
 * An event's fights, main event first. ESPN lists bouts in running order, so the last bout is the main event and
 * the one before it the co-main event.
 */
function ufcCard(event) {
  const fights = (event?.competitions || []).map(ufcFight).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const ordered = fights.reverse();
  ordered.forEach((fight, index) => { fight.billing = index === 0 ? "Main event" : index === 1 ? "Co-main event" : ""; });
  return { id: String(event?.id || ""), name: event?.name || "", date: event?.date || "", venue: event?.competitions?.[0]?.venue || event?.venues?.[0] || null,
    state: event?.status?.type?.state || "pre", fights: ordered };
}

/** Calendar entries (ESPN league calendar) split into past and upcoming around now. */
function ufcCalendar(data, now = Date.now()) {
  const entries = (data?.leagues?.[0]?.calendar || []).map((item) => ({ label: item.label || "", start: item.startDate || "", end: item.endDate || "" }))
    .filter((item) => item.label && Number.isFinite(Date.parse(item.start)));
  return { past: entries.filter((item) => Date.parse(item.end || item.start) < now).reverse(), upcoming: entries.filter((item) => Date.parse(item.end || item.start) >= now) };
}

/** ESPN's scoreboard date range around a calendar entry (its date in UTC and the day before, for US evening cards). */
function ufcDates(start) {
  const day = new Date(Date.parse(start));
  const before = new Date(day.getTime() - 86400000);
  const fmt = (date) => `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  return `${fmt(before)}-${fmt(day)}`;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ufcRecord, ufcScorecards, ufcFight, ufcCard, ufcCalendar, ufcDates };
}

// ---------- page (browser) ----------

const ufcBase = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard";
const ufcGet = (url, ttl) => (typeof shFetch === "function" ? shFetch(url, ttl) : fetch(url).then((response) => response.json()));

function ufcFlag(fighter) {
  if (!/^https:\/\//.test(fighter.flag || "")) return element("span", "ufc-flag is-empty", "");
  const image = document.createElement("img");
  image.className = "ufc-flag";
  image.src = fighter.flag;
  image.alt = fighter.country || "";
  image.title = fighter.country || "";
  image.loading = "lazy";
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
}

/** Record bars: wins share of each fighter's total fights. */
function ufcTape(fight) {
  const tape = element("div", "ufc-tape");
  const [a, b] = fight.fighters;
  if (!a?.record || !b?.record) return tape;
  const row = (label, left, right, leftShare, rightShare) => {
    const line = element("div", "ufc-tape-row");
    const bar = element("span", "ufc-tape-bar");
    const l = element("i", "is-red");
    l.style.width = `${leftShare * 50}%`;
    const r = element("i", "is-blue");
    r.style.width = `${rightShare * 50}%`;
    bar.append(l, r);
    line.append(element("b", "", left), element("span", "ufc-tape-label", label), element("b", "", right), bar);
    return line;
  };
  const total = (record) => record.w + record.l + record.d || 1;
  tape.append(row("Record", a.record.text, b.record.text, a.record.w / total(a.record), b.record.w / total(b.record)),
    row("Wins", String(a.record.w), String(b.record.w), a.record.w / Math.max(a.record.w, b.record.w, 1), b.record.w / Math.max(a.record.w, b.record.w, 1)),
    row("Losses", String(a.record.l), String(b.record.l), a.record.l / Math.max(a.record.l, b.record.l, 1), b.record.l / Math.max(a.record.l, b.record.l, 1)));
  return tape;
}

function ufcFightCard(fight, { big = false } = {}) {
  const card = element("article", `ufc-fight${big ? " is-main" : ""}${fight.done ? " is-done" : ""}`);
  const top = element("div", "ufc-fight-top");
  top.append(element("span", "ufc-weight", fight.weight), fight.billing ? element("span", "ufc-billing", fight.billing) : "", element("small", "", [fight.rounds ? `${fight.rounds} rounds` : "", fight.broadcast].filter(Boolean).join(" · ")));
  card.append(top);
  const versus = element("div", "ufc-versus");
  fight.fighters.forEach((fighter, index) => {
    const side = element("div", `ufc-fighter ${index ? "is-blue" : "is-red"}${fighter.winner ? " is-winner" : ""}${fight.done && !fighter.winner && fight.fighters.some((item) => item.winner) ? " is-loser" : ""}`);
    const name = element("strong", "", fighter.name);
    side.append(ufcFlag(fighter), name, element("small", "", [fighter.record?.text, fighter.country].filter(Boolean).join(" · ")));
    if (fighter.winner) side.append(element("span", "ufc-win", "Win"));
    versus.append(side);
    if (!index) versus.append(element("span", "ufc-vs", "vs"));
  });
  card.append(versus);
  if (fight.done) {
    const result = element("p", "ufc-result");
    result.append(element("b", "", fight.method || "Result"), fight.endRound ? ` · Round ${fight.endRound}${fight.endTime ? `, ${fight.endTime}` : ""}` : "");
    card.append(result);
    if (fight.scorecards) {
      const cards = element("p", "ufc-scores", `Judges: ${fight.scorecards.judges.map(([a, b]) => `${a}–${b}`).join(", ")}`);
      card.append(cards);
    }
  } else if (big) {
    card.append(ufcTape(fight));
  }
  return card;
}

/** Homepage card: the event under way, else the next one, else the latest results. */
function createUfcCard() {
  const card = element("a", "sh-panel ufc-card");
  card.href = "#sports/ufc";
  card.append(element("span", "ufc-kicker", "UFC"), element("span", "sh-skeleton"));
  ufcGet(ufcBase, 10 * 60 * 1000).then((data) => {
    const event = (data.events || [])[0];
    if (!event) throw new Error("No event.");
    const info = ufcCard(event);
    const main = info.fights[0];
    const countdown = typeof shCountdown === "function" ? shCountdown(info.date) : null;
    card.replaceChildren(element("span", "ufc-kicker", info.state === "in" ? "UFC · Live now" : info.state === "post" ? "UFC · Results" : "UFC · Next event"),
      element("strong", "ufc-card-name", info.name));
    if (main) {
      const line = element("span", "ufc-card-main");
      main.fighters.forEach((fighter, index) => {
        if (index) line.append(element("i", "", "vs"));
        line.append(ufcFlag(fighter), element(main.done && fighter.winner ? "b" : "span", "", fighter.name));
      });
      card.append(line);
    }
    const when = typeof shTime === "function" ? shTime(info.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    card.append(element("small", "", [when, info.venue?.fullName, countdown ? `in ${countdown}` : ""].filter(Boolean).join(" · ")),
      element("span", "sh-more", `${info.fights.length} fights · full card →`));
  }).catch(() => card.replaceChildren(element("span", "ufc-kicker", "UFC"), element("small", "sh-muted", "The UFC schedule is unavailable right now.")));
  return card;
}

/** #sports/ufc: pick an event from ESPN's calendar; the main event big, then the rest of the card. */
function createUfcPage() {
  const page = element("section", "ufc-page");
  const back = element("a", "nba-data-back", "← Sports");
  back.href = "#sports";
  const head = element("div", "st-head");
  head.append(element("h3", "st-title", "UFC"));
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Event");
  head.append(select);
  const body = element("div", "ufc-body");
  body.append(element("span", "sh-skeleton st-skeleton-big"));
  page.append(back, head, body, element("p", "sgc-note", "Fight cards and results from ESPN. Main event and co-main event follow the running order. ESPN's scoreboard has no height, reach or fight statistics."));

  const show = (event) => {
    const info = ufcCard(event);
    if (!info.fights.length) return body.replaceChildren(element("p", "sgc-note", "No fights listed for this event yet."));
    const header = element("header", "ufc-event-head");
    header.append(element("strong", "ufc-event-name", info.name),
      element("small", "", [typeof shTime === "function" ? shTime(info.date, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "",
        [info.venue?.fullName, info.venue?.address?.city, info.venue?.address?.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ")));
    const list = element("div", "ufc-list");
    info.fights.slice(1).forEach((fight) => list.append(ufcFightCard(fight)));
    body.replaceChildren(header, ufcFightCard(info.fights[0], { big: true }), list);
  };
  const load = (dates) => {
    body.replaceChildren(element("span", "sh-skeleton st-skeleton-big"));
    return ufcGet(dates ? `${ufcBase}?dates=${dates}` : ufcBase, dates ? 6 * 60 * 60 * 1000 : 10 * 60 * 1000);
  };
  load(null).then((data) => {
    const calendar = ufcCalendar(data);
    const current = (data.events || [])[0];
    const options = [...calendar.upcoming.slice(0, 6).reverse(), ...calendar.past.slice(0, 12)];
    for (const item of options) {
      const option = element("option", "", `${item.label} · ${new Date(Date.parse(item.start)).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`);
      option.value = item.start;
      select.append(option);
    }
    const match = options.find((item) => current && item.label.replace(/\s+/g, " ").toLowerCase() === String(current.name).toLowerCase());
    if (match) select.value = match.start;
    select.addEventListener("change", () => {
      const item = options.find((entry) => entry.start === select.value);
      load(ufcDates(select.value)).then((range) => {
        const events = range.events || [];
        show(events.find((event) => event.name === item?.label) || events.find((event) => Math.abs(Date.parse(event.date) - Date.parse(select.value)) < 2 * 86400000) || events[0] || { competitions: [] });
      }).catch(() => body.replaceChildren(element("p", "sgc-note", "This event is unavailable right now.")));
    });
    if (current) show(current);
    else body.replaceChildren(element("p", "sgc-note", "No UFC event is listed right now."));
  }).catch(() => body.replaceChildren(element("p", "nba-team-hub-note", "The UFC schedule is unavailable right now.")));
  return page;
}
