// College views for the Sports channel's college leagues (sports-leagues.js marks them college: true):
//   College football:            Scores · CFP bracket · Bowl games · Rankings · Standings
//   Men's / women's basketball:  Scores · Rankings · Standings · Conferences · Players
// Shown as a view switcher inside the league's scoreboard section, and as pages at #sports/<league>/<view>.
// Everything comes from ESPN's public site API, the same source as the scoreboards:
//   postseason   site/v2/sports/<path>/scoreboard?seasontype=3&groups=80&dates=<season year>
//   rankings     site/v2/sports/<path>/rankings (AP, coaches, CFP rankings and the CFP's 12 seeds)
//   standings    v2/sports/<path>/standings (one child per conference; some split into divisions)
// The CFP bracket follows the 12-team format: seeds 1–4 get byes; 5 v 12, 6 v 11, 7 v 10 and 8 v 9 play first-round
// games on campus; quarterfinals are 1 v 8/9, 4 v 5/12, 2 v 7/10 and 3 v 6/11. Seeds are ESPN's "CFP Seedings".
// Pure helpers (college*) are tested in tests/sports-college.test.js on saved ESPN responses.

// ---------- pure helpers ----------

/** CFP round of a game from its ESPN note, or "" for an ordinary bowl. */
function collegeCfpRound(headline = "") {
  const text = String(headline);
  if (!/college football playoff/i.test(text)) return "";
  if (/national championship/i.test(text)) return "final";
  if (/semifinal/i.test(text)) return "semi";
  if (/quarterfinal/i.test(text)) return "quarter";
  if (/first round/i.test(text)) return "first";
  return "";
}

/** The bowl's name from an ESPN note ("CFP Quarterfinal at the Vrbo Fiesta Bowl" → "Vrbo Fiesta Bowl"). */
function collegeBowlName(headline = "") {
  const text = String(headline).trim();
  const at = /\bat the (.+)$/i.exec(text);
  if (at) return at[1].replace(/\s+presented by .+$/i, "").trim();
  if (/national championship/i.test(text)) return "National Championship";
  if (/first round/i.test(text)) return "First round";
  return text.replace(/\s+presented by .+$/i, "").trim();
}

/** "Vrbo Fiesta Bowl" → "Fiesta Bowl" for the six New Year's Six bowls; other names unchanged. */
function collegeShortBowl(name = "") {
  const match = /\b(Rose|Sugar|Orange|Cotton|Fiesta|Peach) Bowl/i.exec(name);
  return match ? `${match[1]} Bowl` : name;
}

function collegeHeadline(event) {
  return (event?.competitions?.[0]?.notes || []).map((note) => note?.headline || "").find(Boolean) || "";
}

/** One side of a game: { id, name, abbr, logo, rank, record, score, winner, tbd }. */
function collegeSide(competitor) {
  const team = competitor?.team || {};
  const id = String(team.id ?? competitor?.id ?? "");
  const rank = Number(competitor?.curatedRank?.current);
  const tbd = !id || id === "-1" || team.abbreviation === "TBD";
  return {
    id: tbd ? "" : id, tbd, name: tbd ? "TBD" : team.shortDisplayName || team.location || team.displayName || "", full: team.displayName || "",
    abbr: team.abbreviation || "", logo: team.logo || team.logos?.[0]?.href || "", color: team.color || "",
    rank: Number.isFinite(rank) && rank > 0 && rank < 99 ? rank : null,
    record: (competitor?.records || []).find((item) => item.type === "total" || item.name === "overall")?.summary || "",
    score: competitor?.score ?? "", winner: competitor?.winner === true,
  };
}

/** A postseason game as the views use it. */
function collegeGame(event) {
  const competition = event?.competitions?.[0] || {};
  const headline = collegeHeadline(event);
  const status = competition.status?.type || event?.status?.type || {};
  const sides = [...(competition.competitors || [])].sort((a, b) => (a.homeAway === "away" ? -1 : b.homeAway === "away" ? 1 : 0)).map(collegeSide);
  const address = competition.venue?.address || {};
  return {
    id: String(event?.id ?? ""), date: event?.date || competition.date || "", headline, round: collegeCfpRound(headline), name: collegeBowlName(headline) || event?.name || "",
    state: status.state || "pre", detail: status.shortDetail || status.detail || "", completed: Boolean(status.completed),
    venue: competition.venue?.fullName || "", place: [address.city, address.state].filter(Boolean).join(", "),
    tv: (competition.broadcasts || []).flatMap((item) => item.names || []).slice(0, 2).join(", "), sides, event,
  };
}

/** Every postseason game, oldest first, grouped by local day: [{ day: "YYYY-MM-DD", games }]. */
function collegeBowls(events, { timeZoneDay = (iso) => String(iso).slice(0, 10) } = {}) {
  const games = (events || []).map(collegeGame).filter((game) => game.sides.length >= 2).sort((a, b) => a.date.localeCompare(b.date));
  const days = new Map();
  for (const game of games) {
    const day = timeZoneDay(game.date);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(game);
  }
  return [...days].map(([day, list]) => ({ day, games: list }));
}

/** The CFP's 12 seeds from ESPN's rankings feed: Map team id → seed (empty if not published). */
function collegeSeeds(rankingsData) {
  const seedings = (rankingsData?.rankings || []).find((item) => item.type === "tournament" || /seeding/i.test(item.name || ""));
  return new Map((seedings?.ranks || []).filter((row) => row.team?.id && row.current > 0).map((row) => [String(row.team.id), Number(row.current)]));
}

/**
 * The CFP bracket. With all 12 seeds, games are placed by seed (structured: true): first round 8v9, 5v12, 7v10, 6v11;
 * quarterfinals 1, 4, 2, 3 against those winners; semifinals (1/8/9 and 4/5/12) and (2/7/10 and 3/6/11); then the final.
 * Unplayed sides read "Winner of …". Without seeds, the rounds are listed in date order (structured: false).
 */
function collegeCfpBracket(events, seeds = new Map()) {
  const games = (events || []).map(collegeGame).filter((game) => game.round);
  const byRound = (round) => games.filter((game) => game.round === round).sort((a, b) => a.date.localeCompare(b.date));
  const rounds = { first: byRound("first"), quarter: byRound("quarter"), semi: byRound("semi"), final: byRound("final") };
  if (!games.length) return { structured: false, rounds: [], champion: null };
  const seedOf = (id) => seeds.get(String(id)) || null;
  const label = { first: "First round", quarter: "Quarterfinals", semi: "Semifinals", final: "National Championship" };
  if (seeds.size < 12) {
    const list = Object.entries(rounds).filter(([, round]) => round.length).map(([id, round]) => ({ id, label: label[id], slots: round.map((game) => ({ game, sides: game.sides.map((side) => ({ ...side, seed: seedOf(side.id) })) })) }));
    return { structured: false, rounds: list, champion: collegeWinner(rounds.final[0]) };
  }
  const teamBySeed = new Map([...seeds].map(([id, seed]) => [seed, id]));
  const withSeed = (side) => ({ ...side, seed: seedOf(side.id) });
  const gameWith = (list, ids) => list.find((game) => game.sides.some((side) => ids.includes(side.id))) || null;
  const placeholder = (text) => ({ id: "", tbd: true, name: text, placeholder: true, seed: null, score: "", winner: false });
  const sideFor = (game, id) => (game ? game.sides.find((side) => side.id === id) : null);
  // A side known by team id (seeded team), else the winner of the feeder game, else "Winner of …".
  const known = (game, id, fallback) => {
    if (id) {
      const side = sideFor(game, id);
      if (side) return withSeed(side);
    }
    return fallback;
  };
  const winnerOf = (slot) => {
    const won = slot?.game?.completed ? slot.sides.find((side) => side.winner && !side.placeholder) : null;
    return won ? won.id : "";
  };
  const describe = (slot) => {
    if (slot?.round === "first") return `Winner of ${slot.sides.map((side) => (side.seed ? `#${side.seed} ${side.abbr || side.name}` : side.name)).join(" / ")}`;
    return `Winner of ${collegeShortBowl(slot?.game?.name || "") || "quarterfinal"}`;
  };
  // First round, top to bottom.
  const firstPairs = [[8, 9], [5, 12], [7, 10], [6, 11]];
  const first = firstPairs.map(([high, low]) => {
    const ids = [teamBySeed.get(high), teamBySeed.get(low)];
    const game = gameWith(rounds.first, ids);
    // Lower seed listed first, the host (higher seed) second, as ESPN lists away then home.
    const sides = [known(game, ids[1], { ...placeholder("TBD"), seed: low }), known(game, ids[0], { ...placeholder("TBD"), seed: high })];
    return { round: "first", game, sides, seeds: [high, low] };
  });
  // Quarterfinals: the bye team against the first-round winner.
  const quarterSeeds = [1, 4, 2, 3];
  const quarter = quarterSeeds.map((seed, index) => {
    const byeId = teamBySeed.get(seed);
    const feeder = first[index];
    const feederWinner = winnerOf(feeder);
    const game = gameWith(rounds.quarter, [byeId, feederWinner].filter(Boolean));
    const opponent = feederWinner ? known(game, feederWinner, withSeed({ ...placeholder(""), id: feederWinner, ...(feeder.sides.find((side) => side.id === feederWinner) || {}) }))
      : placeholder(describe(feeder));
    return { round: "quarter", game, sides: [opponent, known(game, byeId, { ...placeholder("TBD"), seed })], seeds: [seed] };
  });
  // Semifinals: (1 / 8-9 and 4 / 5-12), (2 / 7-10 and 3 / 6-11). A semifinal is matched to its game once a team is known.
  const semiPairs = [[quarter[0], quarter[1]], [quarter[2], quarter[3]]];
  const usedSemis = new Set();
  const semi = semiPairs.map((pair) => {
    const ids = pair.map(winnerOf).filter(Boolean);
    const game = ids.length ? gameWith(rounds.semi, ids) : null;
    if (game) usedSemis.add(game.id);
    const sides = pair.map((slot) => {
      const id = winnerOf(slot);
      return id ? known(game, id, withSeed({ ...placeholder(""), ...(slot.sides.find((side) => side.id === id) || {}) })) : placeholder(describe(slot));
    });
    return { round: "semi", game, sides };
  });
  const finalGameEvent = rounds.final[0] || null;
  const finalSides = semi.map((slot) => {
    const id = winnerOf(slot);
    return id ? known(finalGameEvent, id, withSeed({ ...placeholder(""), ...(slot.sides.find((side) => side.id === id) || {}) })) : placeholder("Winner of semifinal");
  });
  const final = [{ round: "final", game: finalGameEvent, sides: finalSides }];
  return {
    structured: true,
    rounds: [
      { id: "first", label: label.first, slots: first },
      { id: "quarter", label: label.quarter, slots: quarter },
      // Which semifinal bowl a half plays in is set by the CFP once the quarterfinals are known; until then the
      // column lists both semifinal bowls and dates.
      { id: "semi", label: label.semi, slots: semi, venues: rounds.semi.map((game) => ({ name: collegeShortBowl(game.name), date: game.date, matched: usedSemis.has(game.id) })) },
      { id: "final", label: label.final, slots: final },
    ],
    champion: collegeWinner(finalGameEvent),
  };
}

function collegeWinner(game) {
  if (!game?.completed) return null;
  return game.sides.find((side) => side.winner) || null;
}

/** Polls from ESPN's rankings feed: [{ id, type, name, short, ranks: [{ rank, previous, move, points, firstPlace, record, team }], others }]. */
function collegeRankings(data) {
  return (data?.rankings || []).filter((poll) => poll.type !== "tournament" && (poll.ranks || []).length).map((poll) => ({
    id: String(poll.type || poll.shortName || poll.name), type: poll.type || "", name: poll.name || "", short: poll.shortName || poll.name || "", headline: poll.headline || "",
    ranks: poll.ranks.map((row) => {
      const previous = Number(row.previous) || 0;
      return {
        rank: Number(row.current) || null, previous: previous || null, move: previous ? previous - Number(row.current) : null, isNew: !previous,
        points: Number(row.points) || 0, firstPlace: Number(row.firstPlaceVotes) || 0, record: row.recordSummary || "",
        team: { id: String(row.team?.id ?? ""), name: row.team?.nickname || row.team?.location || row.team?.name || "", abbr: row.team?.abbreviation || "",
          logo: row.team?.logos?.[0]?.href || row.team?.logo || "", color: row.team?.color || "" },
      };
    }),
    others: (poll.others || []).map((row) => ({ name: row.team?.nickname || row.team?.location || "", points: Number(row.points) || 0 })).filter((row) => row.name && row.points),
  }));
}

function collegeStat(entry, type) {
  return (entry?.stats || []).find((stat) => stat.type === type) || null;
}

/** Conferences from ESPN's standings feed, divisions merged: [{ id, name, short, teams: [{ team, conf, overall, confPct, pct, streak, order }] }]. */
function collegeStandings(data) {
  const conferences = [];
  for (const conference of data?.children || []) {
    const groups = conference.standings?.entries ? [conference] : (conference.children || []).filter((child) => child.standings?.entries);
    const teams = groups.flatMap((group) => group.standings.entries.map((entry) => {
      const value = (type) => Number(collegeStat(entry, type)?.value ?? collegeStat(entry, type)?.displayValue);
      return {
        team: { id: String(entry.team?.id ?? ""), name: entry.team?.shortDisplayName || entry.team?.location || entry.team?.displayName || "", full: entry.team?.displayName || "",
          abbr: entry.team?.abbreviation || "", logo: entry.team?.logos?.[0]?.href || "" },
        conf: collegeStat(entry, "vsconf")?.summary || collegeStat(entry, "vsconf")?.displayValue || "",
        overall: collegeStat(entry, "total")?.summary || collegeStat(entry, "total")?.displayValue || "",
        confPct: Number.isFinite(value("leaguewinpercent")) ? value("leaguewinpercent") : null,
        pct: Number.isFinite(value("winpercent")) ? value("winpercent") : null,
        streak: collegeStat(entry, "streak")?.displayValue || "",
        order: Number.isFinite(value("playoffseed")) ? value("playoffseed") : 99,
        division: groups.length > 1 ? group.shortName || group.name || "" : "",
      };
    }));
    // One table per conference: ESPN's order within a single table; merged divisions by conference then overall record.
    const parse = (record) => { const [w, l] = String(record).split("-").map(Number); return Number.isFinite(w) && Number.isFinite(l) && w + l ? w / (w + l) : -1; };
    teams.sort(groups.length > 1
      ? (a, b) => parse(b.conf) - parse(a.conf) || parse(b.overall) - parse(a.overall) || a.team.name.localeCompare(b.team.name)
      : (a, b) => a.order - b.order || parse(b.overall) - parse(a.overall));
    if (teams.length) conferences.push({ id: String(conference.id ?? ""), name: conference.name || "", short: conference.shortName || conference.abbreviation || conference.name || "", teams });
  }
  return conferences;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { collegeCfpRound, collegeBowlName, collegeShortBowl, collegeGame, collegeBowls, collegeSeeds, collegeCfpBracket, collegeRankings, collegeStandings };
}

// ---------- data (browser) ----------

const collegeCache = new Map();
function collegeFetch(url, maxAge = 120000) {
  const cached = collegeCache.get(url);
  if (cached && Date.now() - cached.time < maxAge) return cached.promise;
  const promise = fetch(url, { headers: { Accept: "application/json" } }).then((response) => {
    if (!response.ok) throw new Error(`ESPN request failed (${response.status}).`);
    return response.json();
  });
  collegeCache.set(url, { time: Date.now(), promise });
  promise.catch(() => collegeCache.delete(url));
  return promise;
}

/** The college season year ESPN files games under: football and basketball seasons are named for the year they start (Aug–Dec) or end (basketball, Jan–Apr). */
function collegeSeasonYear(league, date = new Date()) {
  const year = date.getFullYear();
  if (league.id === "cfb") return date.getMonth() < 7 ? year - 1 : year;
  return date.getMonth() >= 7 ? year + 1 : year;
}

const collegeApi = (league, path) => `https://site.api.espn.com/apis/site/v2/sports/${league.path}/${path}`;
const collegePostseason = (league) => collegeFetch(collegeApi(league, `scoreboard?seasontype=3&groups=${league.groups || "80"}&dates=${collegeSeasonYear(league)}&limit=200`));
const collegeRankingsData = (league) => collegeFetch(collegeApi(league, "rankings"), 900000);
const collegeStandingsData = (league) => collegeFetch(`https://site.api.espn.com/apis/v2/sports/${league.path}/standings`, 900000);

// ---------- views (browser) ----------

const collegeViews = {
  cfb: [["scores", "Scores"], ["bracket", "CFP bracket"], ["bowls", "Bowl games"], ["rankings", "Rankings"], ["standings", "Standings"]],
  basketball: [["scores", "Scores"], ["rankings", "Rankings"], ["standings", "Standings"], ["conferences", "Conferences"], ["players", "Players"]],
};
const collegeViewOf = new Map(); // league id → the view shown in its tab
const collegeConferenceOf = new Map(); // league id → conference id picked in standings

function collegeViewList(league) {
  return league.id === "cfb" ? collegeViews.cfb : collegeViews.basketball;
}

function collegeDay(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso).slice(0, 10)
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function collegeWhen(game) {
  const date = new Date(game.date);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function collegeFollowing(league, id) {
  return Boolean(id) && typeof isFollowingTeamId === "function" && isFollowingTeamId(league.id, id);
}

function collegeTeamLink(league, side, text) {
  if (side.id && typeof leagueTeamLink === "function") return leagueTeamLink(league.id, { id: side.id, displayName: side.full || side.name, abbreviation: side.abbr }, text);
  return element("span", "", text);
}

function collegeLoading(text) {
  const box = element("p", "cv-state", text);
  box.setAttribute("role", "status");
  return box;
}

function collegeError(text, retry) {
  const box = element("div", "cv-state is-error");
  box.append(element("p", "", text));
  if (retry) {
    const again = element("button", "secondary", "Try again");
    again.type = "button";
    again.addEventListener("click", retry);
    box.append(again);
  }
  return box;
}

/** Fills container with a view, showing a loading line and a retry on failure. */
function collegeAsync(container, loading, build) {
  const run = () => {
    container.replaceChildren(collegeLoading(loading));
    Promise.resolve().then(build).then((node) => { if (container.isConnected || !container.parentNode) container.replaceChildren(...[].concat(node).filter(Boolean)); })
      .catch((error) => { console.error("College view failed.", error); container.replaceChildren(collegeError(`Couldn’t load this from ESPN${error?.message ? ` (${error.message})` : ""}.`, run)); });
  };
  run();
}

// One team row inside a bracket slot or bowl card.
function collegeSideRow(league, side, { game = null, showSeed = false } = {}) {
  const row = element("div", `cv-side${side.winner ? " is-winner" : ""}${side.placeholder || side.tbd ? " is-tbd" : ""}${collegeFollowing(league, side.id) ? " is-followed" : ""}`);
  if (side.color) row.style.setProperty("--team", `#${String(side.color).replace(/^#/, "")}`);
  if (showSeed) row.append(element("span", "cv-seed", side.seed ? String(side.seed) : ""));
  if (!side.placeholder && !side.tbd && typeof sportsLeagueLogo === "function") row.append(sportsLeagueLogo({ logo: side.logo, abbreviation: side.abbr }));
  const name = element("span", "cv-name");
  if (side.rank && !showSeed) name.append(element("small", "cv-rank", `#${side.rank} `));
  name.append(side.placeholder || side.tbd ? element("span", "", side.name) : collegeTeamLink(league, side, side.name));
  if (side.record && !side.placeholder) name.append(element("small", "cv-record", ` ${side.record}`));
  row.append(name);
  const played = game && game.state !== "pre";
  row.append(element("b", "cv-score", played && !side.placeholder ? String(side.score ?? "") : ""));
  return row;
}

function collegeGameMeta(game, { name = true } = {}) {
  const meta = element("p", "cv-meta");
  const live = game.state === "in";
  const parts = [name ? collegeShortBowl(game.name) : "", live ? game.detail : game.state === "post" ? game.detail || "Final" : collegeWhen(game), game.state === "pre" ? game.tv : "", game.place].filter(Boolean);
  if (live) meta.append(element("span", "cv-live", "Live"));
  meta.append(parts.join(" · "));
  return meta;
}

function collegeOpenGame(league, game, section) {
  // Opens the game in the scoreboard's detail area when the tab is on screen; otherwise ESPN's game page.
  if (section && typeof sportsLeagueDetail === "function") {
    const area = section.querySelector(".league-detail-area");
    if (area) {
      collegeSetView(section, league, "scores");
      area.replaceChildren(sportsLeagueDetail(game.event, league));
      area.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
  }
  const link = typeof sportsLeagueGameLink === "function" ? sportsLeagueGameLink(game.event) : "";
  if (link) window.open(link, "_blank", "noopener");
}

// ---------- CFP bracket ----------

function collegeBracketView(league, section) {
  const wrap = element("div", "cv-bracket-wrap");
  collegeAsync(wrap, "Loading the College Football Playoff…", async () => {
    const [post, rankings] = await Promise.all([collegePostseason(league), collegeRankingsData(league).catch(() => null)]);
    const bracket = collegeCfpBracket(post.events || [], collegeSeeds(rankings));
    if (!bracket.rounds.length) return element("p", "cv-state", "The College Football Playoff bracket appears once ESPN lists the playoff games (early December).");
    const nodes = [];
    const head = element("div", "cv-head");
    head.append(element("h3", "", `${collegeSeasonYear(league)}–${String(collegeSeasonYear(league) + 1).slice(2)} College Football Playoff`));
    if (bracket.champion) head.append(element("p", "cv-champion", `Champion: ${bracket.champion.full || bracket.champion.name}`));
    else head.append(element("p", "cv-note", bracket.structured ? "Seeds are the CFP committee’s. Top four seeds have first-round byes; select a game for its box score." : "Seeds aren’t published yet, so the games are listed by date."));
    nodes.push(head);
    const grid = element("div", `cv-bracket${bracket.structured ? " is-structured" : ""}`);
    grid.setAttribute("role", "list");
    for (const round of bracket.rounds) {
      const column = element("section", `cv-round is-${round.id}`);
      column.setAttribute("role", "listitem");
      column.setAttribute("aria-label", round.label);
      const title = element("header", "cv-round-head");
      title.append(element("h4", "", round.label));
      const first = round.slots.find((slot) => slot.game)?.game;
      if (round.id === "semi" && round.venues?.length && round.slots.some((slot) => !slot.game)) {
        title.append(element("small", "", round.venues.map((venue) => `${venue.name} · ${new Date(venue.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`).join("  /  ")));
      } else if (round.id === "first") title.append(element("small", "", "On campus"));
      else if (first) title.append(element("small", "", new Date(first.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + (round.slots.length > 1 ? "–" + new Date(round.slots.map((slot) => slot.game?.date).filter(Boolean).sort().at(-1)).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "")));
      column.append(title);
      const list = element("div", "cv-slots");
      for (const slot of round.slots) {
        const card = element(slot.game ? "button" : "div", `cv-slot${slot.game?.state === "in" ? " is-live" : ""}${slot.game?.completed ? " is-final" : ""}`);
        if (slot.game) {
          card.type = "button";
          card.setAttribute("aria-label", `${slot.sides.map((side) => `${side.seed ? `seed ${side.seed} ` : ""}${side.name}${slot.game.state !== "pre" && !side.placeholder ? ` ${side.score}` : ""}`).join(" versus ")}. ${collegeShortBowl(slot.game.name)}`);
          card.addEventListener("click", () => collegeOpenGame(league, slot.game, section));
        }
        if (slot.game && round.id !== "first") card.append(element("span", "cv-slot-bowl", collegeShortBowl(slot.game.name)));
        for (const side of slot.sides) card.append(collegeSideRow(league, side, { game: slot.game, showSeed: true }));
        if (slot.game) card.append(collegeGameMeta(slot.game, { name: false }));
        list.append(card);
      }
      column.append(list);
      grid.append(column);
    }
    nodes.push(grid);
    if (bracket.champion) {
      const trophy = element("div", "cv-trophy");
      trophy.append(element("small", "", "National champion"), collegeSideRow(league, bracket.champion));
      nodes.push(trophy);
    }
    nodes.push(element("p", "cv-note", "Games, scores and seeds from ESPN. Times are in your time zone."));
    return nodes;
  });
  return wrap;
}

// ---------- Bowl games ----------

const collegeBowlFilter = { show: "all", conference: "" };

function collegeBowlsView(league, section) {
  const wrap = element("div", "cv-bowls-wrap");
  collegeAsync(wrap, "Loading bowl games…", async () => {
    const [post, standings] = await Promise.all([collegePostseason(league), collegeStandingsData(league).catch(() => null)]);
    const conferenceOf = new Map();
    for (const conference of collegeStandings(standings)) for (const row of conference.teams) conferenceOf.set(row.team.id, conference.short);
    const all = collegeBowls(post.events || [], { timeZoneDay: collegeDay });
    const games = all.flatMap((day) => day.games);
    if (!games.length) return element("p", "cv-state", "Bowl games appear once ESPN lists the postseason schedule (early December).");
    const counts = { all: games.length, upcoming: games.filter((game) => game.state === "pre").length, final: games.filter((game) => game.completed).length, cfp: games.filter((game) => game.round).length };
    const head = element("div", "cv-head");
    head.append(element("h3", "", `${collegeSeasonYear(league)}–${String(collegeSeasonYear(league) + 1).slice(2)} bowl season`),
      element("p", "cv-note", `${counts.all} games · ${counts.final} played · ${counts.cfp} in the College Football Playoff`));
    const bar = element("div", "cv-filters");
    const filters = element("div", "cv-segmented");
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Show bowl games");
    const conferences = [...new Set(games.flatMap((game) => game.sides.map((side) => conferenceOf.get(side.id)).filter(Boolean)))].sort();
    const confSelect = element("select");
    confSelect.setAttribute("aria-label", "Conference");
    confSelect.append(Object.assign(element("option", "", "All conferences"), { value: "" }), ...conferences.map((name) => Object.assign(element("option", "", name), { value: name })));
    confSelect.value = collegeBowlFilter.conference;
    const list = element("div", "cv-bowl-days");
    const draw = () => {
      list.replaceChildren();
      const match = (game) => (collegeBowlFilter.show === "all" || (collegeBowlFilter.show === "upcoming" && game.state !== "post") || (collegeBowlFilter.show === "final" && game.completed) || (collegeBowlFilter.show === "cfp" && game.round))
        && (!collegeBowlFilter.conference || game.sides.some((side) => conferenceOf.get(side.id) === collegeBowlFilter.conference));
      // Your teams' bowls first, then the day-by-day list.
      const mine = games.filter((game) => game.sides.some((side) => collegeFollowing(league, side.id)) && match(game));
      if (mine.length) list.append(collegeBowlDay(league, section, "Your teams", mine, true));
      for (const day of all) {
        const shown = day.games.filter(match);
        if (shown.length) list.append(collegeBowlDay(league, section, new Date(`${day.day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), shown));
      }
      if (!list.childElementCount) list.append(element("p", "cv-state", "No bowl games match these filters."));
    };
    for (const [value, text] of [["all", "All"], ["upcoming", "Upcoming"], ["final", "Final"], ["cfp", "CFP"]]) {
      const button = element("button", "", `${text} ${counts[value]}`);
      button.type = "button";
      button.setAttribute("aria-pressed", String(collegeBowlFilter.show === value));
      button.addEventListener("click", () => {
        collegeBowlFilter.show = value;
        filters.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
        draw();
      });
      filters.append(button);
    }
    confSelect.addEventListener("change", () => { collegeBowlFilter.conference = confSelect.value; draw(); });
    bar.append(filters, confSelect);
    draw();
    return [head, bar, list, element("p", "cv-note", "From ESPN. Kickoffs are in your time zone; select a game for its box score.")];
  });
  return wrap;
}

function collegeBowlDay(league, section, title, games, mine = false) {
  const day = element("section", `cv-bowl-day${mine ? " is-mine" : ""}`);
  day.append(element("h4", "", title));
  const grid = element("div", "cv-bowl-grid");
  for (const game of games) {
    const card = element("button", `cv-bowl${game.round ? " is-cfp" : ""}${game.state === "in" ? " is-live" : ""}${game.completed ? " is-final" : ""}`);
    card.type = "button";
    card.setAttribute("aria-label", `${game.name}: ${game.sides.map((side) => `${side.name}${game.state !== "pre" ? ` ${side.score}` : ""}`).join(" versus ")}`);
    card.addEventListener("click", () => collegeOpenGame(league, game, section));
    const top = element("div", "cv-bowl-top");
    top.append(element("strong", "cv-bowl-name", game.name));
    if (game.round) top.append(element("span", "cv-badge", game.round === "first" ? "CFP · First round" : game.round === "quarter" ? "CFP · Quarterfinal" : game.round === "semi" ? "CFP · Semifinal" : "CFP · Final"));
    card.append(top);
    for (const side of game.sides) card.append(collegeSideRow(league, side, { game }));
    card.append(collegeGameMeta(game, { name: false }));
    grid.append(card);
  }
  day.append(grid);
  return day;
}

// ---------- Rankings ----------

const collegePollOf = new Map(); // league id → poll id shown

function collegeRankingsView(league) {
  const wrap = element("div", "cv-rankings-wrap");
  collegeAsync(wrap, "Loading the polls…", async () => {
    const polls = collegeRankings(await collegeRankingsData(league));
    if (!polls.length) return element("p", "cv-state", "No polls are published yet this season.");
    const preferred = collegePollOf.get(league.id) || (league.id === "cfb" ? (polls.find((poll) => poll.type === "cfp") || polls[0]).id : polls[0].id);
    const head = element("div", "cv-head");
    const picker = element("div", "cv-segmented");
    picker.setAttribute("role", "group");
    picker.setAttribute("aria-label", "Poll");
    const body = element("div");
    const draw = (id) => {
      collegePollOf.set(league.id, id);
      const poll = polls.find((item) => item.id === id) || polls[0];
      picker.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.poll === poll.id)));
      body.replaceChildren(collegePollTable(league, poll));
    };
    for (const poll of polls) {
      const button = element("button", "", poll.short);
      button.type = "button";
      button.dataset.poll = poll.id;
      button.addEventListener("click", () => draw(poll.id));
      picker.append(button);
    }
    head.append(element("h3", "", "Rankings"), picker);
    draw(polls.some((poll) => poll.id === preferred) ? preferred : polls[0].id);
    return [head, body];
  });
  return wrap;
}

function collegePollTable(league, poll) {
  const wrap = element("div", "cv-poll");
  if (poll.headline) wrap.append(element("p", "cv-note", poll.headline));
  const max = Math.max(1, ...poll.ranks.map((row) => row.points));
  const list = element("ol", "cv-poll-list");
  for (const row of poll.ranks) {
    const item = element("li", `cv-poll-row${collegeFollowing(league, row.team.id) ? " is-followed" : ""}`);
    if (row.team.color) item.style.setProperty("--team", `#${row.team.color}`);
    item.append(element("b", "cv-poll-rank", String(row.rank ?? "")));
    const move = element("span", `cv-move${row.isNew ? " is-new" : row.move > 0 ? " is-up" : row.move < 0 ? " is-down" : ""}`,
      row.isNew ? "New" : row.move > 0 ? `▲${row.move}` : row.move < 0 ? `▼${Math.abs(row.move)}` : "–");
    move.setAttribute("aria-label", row.isNew ? "New this week" : row.move ? `${row.move > 0 ? "Up" : "Down"} ${Math.abs(row.move)} from ${row.previous}` : "No change");
    item.append(move);
    if (typeof sportsLeagueLogo === "function") item.append(sportsLeagueLogo({ logo: row.team.logo, abbreviation: row.team.abbr }));
    const name = element("span", "cv-name");
    name.append(collegeTeamLink(league, { id: row.team.id, name: row.team.name, abbr: row.team.abbr }, row.team.name), element("small", "cv-record", ` ${row.record}`));
    if (row.firstPlace) name.append(element("small", "cv-fpv", ` (${row.firstPlace})`));
    item.append(name);
    if (row.points) {
      const bar = element("span", "cv-points");
      bar.style.setProperty("--v", `${(row.points / max) * 100}%`);
      bar.title = `${row.points.toLocaleString()} points`;
      bar.append(element("small", "", row.points.toLocaleString()));
      item.append(bar);
    }
    list.append(item);
  }
  wrap.append(list);
  if (poll.others.length) wrap.append(element("p", "cv-note", `Others receiving votes: ${poll.others.slice(0, 12).map((row) => `${row.name} ${row.points}`).join(", ")}`));
  return wrap;
}

// ---------- Standings and conferences ----------

function collegeDefaultConference(league, conferences) {
  const saved = collegeConferenceOf.get(league.id);
  if (saved && conferences.some((conference) => conference.id === saved)) return saved;
  const followed = conferences.find((conference) => conference.teams.some((row) => collegeFollowing(league, row.team.id)));
  return (followed || conferences.find((conference) => /southeastern|big ten|atlantic coast/i.test(conference.name)) || conferences[0]).id;
}

function collegeStandingsView(league) {
  const wrap = element("div", "cv-standings-wrap");
  collegeAsync(wrap, "Loading conference standings…", async () => {
    const [standings, rankings] = await Promise.all([collegeStandingsData(league), collegeRankingsData(league).catch(() => null)]);
    const conferences = collegeStandings(standings);
    if (!conferences.length) return element("p", "cv-state", "Standings aren’t available yet.");
    const ranks = new Map((collegeRankings(rankings)[0]?.ranks || []).map((row) => [row.team.id, row.rank]));
    const head = element("div", "cv-head");
    const select = element("select");
    select.setAttribute("aria-label", "Conference");
    for (const conference of conferences) select.append(Object.assign(element("option", "", conference.name), { value: conference.id }));
    select.value = collegeDefaultConference(league, conferences);
    head.append(element("h3", "", "Conference standings"), select);
    const body = element("div");
    const draw = () => {
      collegeConferenceOf.set(league.id, select.value);
      body.replaceChildren(collegeStandingsTable(league, conferences.find((conference) => conference.id === select.value) || conferences[0], ranks));
    };
    select.addEventListener("change", draw);
    draw();
    return [head, body, element("p", "cv-note", "Conference record first; ESPN orders each conference. Ranks are the latest AP poll.")];
  });
  return wrap;
}

function collegeStandingsTable(league, conference, ranks = new Map()) {
  const table = element("table", "cv-table");
  table.innerHTML = "<thead><tr><th scope=\"col\">#</th><th scope=\"col\">Team</th><th scope=\"col\">Conf</th><th scope=\"col\">Overall</th><th scope=\"col\" class=\"cv-pct-head\">Win %</th><th scope=\"col\">Streak</th></tr></thead>";
  const body = element("tbody");
  // Conferences split into divisions (football's Sun Belt) are one table; each team keeps its division as a small tag.
  conference.teams.forEach((row, index) => {
    const tr = element("tr", collegeFollowing(league, row.team.id) ? "is-followed" : "");
    tr.append(element("td", "cv-pos", String(index + 1)));
    const team = element("th", "cv-team");
    team.scope = "row";
    if (typeof sportsLeagueLogo === "function") team.append(sportsLeagueLogo({ logo: row.team.logo, abbreviation: row.team.abbr }));
    if (ranks.get(row.team.id)) team.append(element("small", "cv-rank", `#${ranks.get(row.team.id)} `));
    team.append(collegeTeamLink(league, { id: row.team.id, name: row.team.name, full: row.team.full, abbr: row.team.abbr }, row.team.name));
    if (row.division) team.append(element("small", "cv-division", ` ${row.division}`));
    tr.append(team, element("td", "cv-num", row.conf || "—"), element("td", "cv-num", row.overall || "—"));
    const pct = element("td", "cv-pct");
    if (row.pct !== null && typeof svMeter === "function") pct.append(svMeter(row.pct, 1, `Win percentage ${row.pct.toFixed(3)}`));
    pct.append(element("small", "", row.pct === null ? "—" : row.pct.toFixed(3).replace(/^0/, "")));
    tr.append(pct, element("td", `cv-streak${/^W/.test(row.streak) ? " is-up" : /^L/.test(row.streak) ? " is-down" : ""}`, row.streak || "—"));
    body.append(tr);
  });
  table.append(body);
  const scroll = element("div", "cv-table-scroll");
  scroll.append(table);
  return scroll;
}

function collegeConferencesView(league, section) {
  const wrap = element("div", "cv-conferences-wrap");
  collegeAsync(wrap, "Loading conferences…", async () => {
    const [standings, rankings] = await Promise.all([collegeStandingsData(league), collegeRankingsData(league).catch(() => null)]);
    const conferences = collegeStandings(standings);
    if (!conferences.length) return element("p", "cv-state", "Conferences aren’t available yet.");
    const ranks = new Map((collegeRankings(rankings)[0]?.ranks || []).map((row) => [row.team.id, row.rank]));
    // Conferences with the most ranked teams first, then alphabetical.
    const ranked = (conference) => conference.teams.filter((row) => ranks.has(row.team.id)).length;
    conferences.sort((a, b) => ranked(b) - ranked(a) || a.name.localeCompare(b.name));
    const grid = element("div", "cv-conf-grid");
    for (const conference of conferences) {
      const card = element("article", "cv-conf");
      const head = element("header");
      head.append(element("h4", "", conference.name), element("small", "", `${conference.teams.length} teams${ranked(conference) ? ` · ${ranked(conference)} ranked` : ""}`));
      card.append(head);
      const leader = conference.teams[0];
      const lead = element("p", "cv-conf-lead");
      lead.append(element("small", "", "Leads"), collegeTeamLink(league, { id: leader.team.id, name: leader.team.name, abbr: leader.team.abbr }, leader.team.name),
        element("small", "", ` ${leader.conf ? `${leader.conf} conf · ` : ""}${leader.overall}`));
      card.append(lead);
      const rankedTeams = conference.teams.filter((row) => ranks.has(row.team.id)).sort((a, b) => ranks.get(a.team.id) - ranks.get(b.team.id));
      if (rankedTeams.length) {
        const chips = element("p", "cv-conf-ranked");
        for (const row of rankedTeams.slice(0, 8)) chips.append(element("span", "", `#${ranks.get(row.team.id)} ${row.team.abbr || row.team.name}`));
        card.append(chips);
      }
      const actions = element("div", "cv-conf-actions");
      const table = element("button", "secondary", "Standings");
      table.type = "button";
      table.addEventListener("click", () => { collegeConferenceOf.set(league.id, conference.id); collegeSetView(section, league, "standings"); });
      const games = element("button", "secondary", "Today’s games");
      games.type = "button";
      games.addEventListener("click", () => {
        if (section) {
          section.dataset.conference = conference.id;
          section.dataset.conferenceName = conference.short;
          collegeSetView(section, league, "scores");
          section.reloadGames?.();
        }
      });
      actions.append(table, games);
      card.append(actions);
      grid.append(card);
    }
    const head = element("div", "cv-head");
    head.append(element("h3", "", "Conferences"), element("p", "cv-note", "Most ranked teams first. Leaders are ESPN’s conference order."));
    return [head, grid];
  });
  return wrap;
}

// ---------- the switcher in a league's scoreboard section ----------

function collegeViewNode(league, view, section) {
  if (view === "bracket") return collegeBracketView(league, section);
  if (view === "bowls") return collegeBowlsView(league, section);
  if (view === "rankings") return collegeRankingsView(league);
  if (view === "standings") return collegeStandingsView(league);
  if (view === "conferences") return collegeConferencesView(league, section);
  if (view === "players") {
    const box = element("div", "cv-players");
    if (typeof leaguePlayerDirectory === "function") leaguePlayerDirectory(box, league).catch((error) => box.replaceChildren(collegeError(`Couldn’t load players (${error.message}).`)));
    return box;
  }
  return null;
}

/** Adds the view switcher to a college league's scoreboard section (called by createLeagueScoreboard). */
function collegeEnhance(section, league) {
  const views = collegeViewList(league);
  const nav = element("div", "cv-nav cv-segmented");
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", `${league.label} sections`);
  for (const [id, label] of views) {
    const button = element("button", "", label);
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.view = id;
    button.addEventListener("click", () => collegeSetView(section, league, id));
    nav.append(button);
  }
  const panel = element("div", "cv-panel");
  panel.setAttribute("role", "tabpanel");
  const heading = section.querySelector(".scoreboard-heading, header, h3")?.closest("div, header") || section.firstElementChild;
  heading.after(nav);
  nav.after(panel);
  section.collegeNav = nav;
  section.collegePanel = panel;
  // In bowl season the football tab opens on the bracket until you pick another section.
  const month = new Date().getMonth();
  const start = collegeViewOf.get(league.id) || (league.id === "cfb" && (month === 11 || month === 0) ? "bracket" : "scores");
  collegeSetView(section, league, start);
}

function collegeSetView(section, league, view) {
  if (!section?.collegeNav) return;
  collegeViewOf.set(league.id, view);
  section.collegeNav.querySelectorAll("button").forEach((button) => {
    const active = button.dataset.view === view;
    button.setAttribute("aria-selected", String(active));
    button.setAttribute("aria-pressed", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  const scores = view === "scores";
  // The scoreboard's own parts (date controls, status lines, games) show only on Scores; the heading and switcher always.
  for (const node of section.children) {
    if (node === section.collegeNav || node === section.collegePanel || node.matches(".scoreboard-heading")) continue;
    node.classList.toggle("cv-off", !scores);
  }
  section.collegePanel.hidden = scores;
  if (!scores) section.collegePanel.replaceChildren(collegeViewNode(league, view, section) || "");
  collegeConferenceChip(section, league);
}

/** While the scoreboard is filtered to a conference, a chip says so and clears it. */
function collegeConferenceChip(section, league) {
  section.querySelector(":scope > .cv-conf-filter")?.remove();
  if (!section.dataset.conference || collegeViewOf.get(league.id) !== "scores") return;
  const chip = element("p", "cv-conf-filter");
  const clear = element("button", "secondary", "Show every conference");
  clear.type = "button";
  clear.addEventListener("click", () => {
    delete section.dataset.conference;
    delete section.dataset.conferenceName;
    chip.remove();
    section.reloadGames?.();
  });
  chip.append(`Showing ${section.dataset.conferenceName || "one conference"} games. `, clear);
  section.collegePanel.after(chip);
}

/** A college view as its own page: #sports/<league>/<view>. */
function createCollegePage(container, league, view) {
  const back = element("a", "nba-data-back", `← ${league.label}`);
  back.href = "#sports";
  const title = collegeViewList(league).find(([id]) => id === view)?.[1] || view;
  const page = element("section", "cv-page");
  page.append(back, element("h2", "", `${league.label}: ${title}`), collegeViewNode(league, view, null) || element("p", "cv-state", "This section isn’t available for this league."));
  container.replaceChildren(page);
}
