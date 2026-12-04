// Sports news and My Teams (lazy, Sports channel): an editorial news bento from ESPN's league news, injury report
// cards for the teams you follow, and the #sports/my-teams dashboard. ESPN's public site API only; stories link
// out to ESPN.

// ---------- pure helpers (also used by tests/sports-news.test.js) ----------

const snKinds = { HeadlineNews: "Headline", Story: "Story", Recap: "Recap", Preview: "Preview", Media: "Video", Blog: "Blog", Rumor: "Rumor" };

/** ESPN news articles -> plain stories (ESPN links only, deduplicated by link and headline). */
function snArticles(data, league = "") {
  const stories = [];
  const seen = new Set();
  for (const article of data?.articles || []) {
    let url;
    try { url = new URL(article.links?.web?.href || ""); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || !(url.hostname === "espn.com" || url.hostname.endsWith(".espn.com")) || !article.headline) continue;
    url.protocol = "https:";
    const key = String(article.headline).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(url.href) || seen.has(key)) continue;
    seen.add(url.href);
    seen.add(key);
    const images = (article.images || []).filter((image) => /^https:\/\//.test(image.url || ""));
    const image = images.sort((a, b) => (b.width || 0) - (a.width || 0))[0] || null;
    const categories = article.categories || [];
    const teams = categories.filter((category) => category.type === "team" && (category.teamId || category.team?.id))
      .map((category) => ({ id: String(category.teamId || category.team.id), name: category.team?.description || category.description || "", abbreviation: category.team?.abbreviation || "" }));
    const athletes = categories.filter((category) => category.type === "athlete" && (category.athleteId || category.athlete?.id))
      .map((category) => ({ id: String(category.athleteId || category.athlete.id), name: category.athlete?.description || category.description || "" }));
    const tags = categories.filter((category) => category.type === "topic" && category.description && !/^(news|daily)$|frontpage|^nba$|^nfl$/i.test(category.description)).map((category) => category.description);
    stories.push({ id: String(article.id || url.href), headline: article.headline, description: article.description || "", url: url.href, published: article.published || article.lastModified || "",
      image: image?.url || "", imageCredit: image?.credit || "", byline: article.byline || "", type: article.type || "", kind: snKinds[article.type] || "Story",
      premium: Boolean(article.premium), teams, athletes, tags, league });
  }
  return stories;
}

/** Stories sharing a team or player with this one, best match first. */
function snRelated(story, stories, limit = 3) {
  const teams = new Set(story.teams.map((team) => team.id));
  const athletes = new Set(story.athletes.map((athlete) => athlete.id));
  return stories.filter((other) => other.id !== story.id)
    .map((other) => ({ other, score: other.athletes.filter((athlete) => athletes.has(athlete.id)).length * 2 + other.teams.filter((team) => teams.has(team.id)).length }))
    .filter((item) => item.score > 0).sort((a, b) => b.score - a.score || String(b.other.published).localeCompare(String(a.other.published)))
    .slice(0, limit).map((item) => item.other);
}

/**
 * Bento order: newest first, but stories about your teams lead, and the lead / image cards prefer stories with
 * a photo. Returns { lead, cards, list }.
 */
function snLayout(stories, followedIds = new Set(), cardCount = 4) {
  const mine = (story) => story.teams.some((team) => followedIds.has(team.id));
  const sorted = [...stories].sort((a, b) => Number(mine(b)) - Number(mine(a)) || String(b.published).localeCompare(String(a.published)));
  const withImage = sorted.filter((story) => story.image && story.kind !== "Video");
  const lead = withImage[0] || sorted[0] || null;
  const rest = sorted.filter((story) => story !== lead);
  const cards = rest.filter((story) => story.kind !== "Video").slice(0, cardCount);
  const list = rest.filter((story) => !cards.includes(story));
  return { lead, cards, list };
}

/** ESPN injury severity, most serious first. */
function snSeverity(status) {
  const text = String(status || "").toLowerCase();
  return /out for season|season/.test(text) ? 0 : /injured reserve|^ir\b|out/.test(text) ? 1 : /doubtful/.test(text) ? 2 : /questionable/.test(text) ? 3 : /day-to-day|probable/.test(text) ? 4 : 5;
}

/** ESPN's league injury report -> teams (only those in teamIds when given) with players, most serious first. */
function snInjuries(data, teamIds = null) {
  const wanted = teamIds ? new Set([...teamIds].map(String)) : null;
  return (data?.injuries || []).filter((team) => !wanted || wanted.has(String(team.id))).map((team) => ({
    team: { id: String(team.id), name: team.displayName || "" },
    // ESPN's NFL report also lists players back to "Active"; they aren't injured.
    players: (team.injuries || []).filter((injury) => injury.athlete?.displayName && injury.status && !/^active$/i.test(injury.status)).map((injury) => {
      const athlete = injury.athlete;
      const idFrom = (text) => /\/id\/(\d+)|\/full\/(\d+)\.png/.exec(text || "")?.slice(1).find(Boolean) || "";
      const id = String(athlete.id || (athlete.links || []).map((link) => idFrom(link.href)).find(Boolean) || idFrom(athlete.headshot?.href) || "");
      return { id, name: athlete.displayName, short: athlete.shortName || athlete.displayName, position: athlete.position?.abbreviation || "", headshot: athlete.headshot?.href || "",
        status: injury.status, severity: snSeverity(injury.status), injury: [injury.details?.side && injury.details.side !== "Not Specified" ? injury.details.side : "", injury.details?.type || ""].filter(Boolean).join(" "),
        returnDate: injury.details?.returnDate || "", updated: injury.date || "", comment: injury.shortComment || "" };
    }).sort((a, b) => a.severity - b.severity || String(b.updated).localeCompare(String(a.updated))),
  })).filter((team) => team.players.length);
}

/** "just now", "3h ago", "Yesterday", "Dec 2". */
function snAgo(iso, now = Date.now()) {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return "";
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 60) return minutes < 2 ? "just now" : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  if (hours < 48) return "Yesterday";
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Top performers from a game summary's leaders for one team: [{ category, name, id, value, headshot }]. */
function snLeaders(summary, teamId) {
  const block = (summary?.leaders || []).find((item) => String(item.team?.id) === String(teamId));
  return (block?.leaders || []).map((group) => {
    const leader = group.leaders?.[0];
    if (!leader?.athlete?.displayName) return null;
    return { category: group.displayName || group.name || "", name: leader.athlete.displayName, id: String(leader.athlete.id || ""), value: leader.displayValue || String(leader.value ?? ""),
      headshot: leader.athlete.headshot?.href || leader.athlete.headshot || "" };
  }).filter(Boolean);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { snArticles, snRelated, snLayout, snSeverity, snInjuries, snAgo, snLeaders };
}

// ---------- page (browser) ----------

const snBase = (sport) => `https://site.api.espn.com/apis/site/v2/sports/${typeof sportsLeague === "function" ? sportsLeague(sport).path : "basketball/nba"}`;
const snGet = (url, ttl) => (typeof shFetch === "function" ? shFetch(url, ttl) : fetch(url).then((response) => response.json()));
const snFollowed = () => (typeof followedNbaTeams !== "undefined" ? followedNbaTeams : []).map((team) => ({ ...team, sport: typeof followedTeamSport === "function" ? followedTeamSport(team) : team.sport || "nba" }));
const snLeagueLabel = (sport) => (typeof sportsLeague === "function" ? sportsLeague(sport).label : sport.toUpperCase());

function snImage(src, className, alt = "") {
  const image = document.createElement("img");
  image.className = className;
  image.src = src;
  image.alt = alt;
  image.loading = "lazy";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  return image;
}

/** One story: "lead" (big photo), "card" (photo or typographic) or "line" (text only). */
function snStory(story, variant, { mine = false, related = [], mineIds = null } = {}) {
  const item = element("article", `sn-story is-${variant}${story.image && variant !== "line" ? "" : " is-text"}${mine ? " is-mine" : ""}`);
  const link = element("a", "sn-link");
  link.href = story.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  if (story.image && variant !== "line") {
    const frame = element("span", "sn-photo");
    const image = snImage(story.image, "", "");
    image.addEventListener("error", () => { frame.remove(); item.classList.add("is-text"); }, { once: true });
    frame.append(image);
    link.append(frame);
  }
  const copy = element("span", "sn-copy");
  const kicker = element("span", "sn-kicker");
  kicker.append(element("b", `sn-kind is-${story.kind.toLowerCase()}`, story.kind));
  if (mine) kicker.append(element("span", "sn-mine", "★ Your team"));
  // Your team's code when the story is about it, else the first team ESPN tagged.
  const team = (mineIds && story.teams.find((item) => mineIds.has(item.id))) || story.teams[0];
  if (team && variant !== "line") kicker.append(element("span", "", team.abbreviation || team.name));
  copy.append(kicker, element("strong", "sn-headline", story.headline));
  if (story.description && variant !== "line") copy.append(element("span", "sn-dek", story.description));
  const meta = [story.byline, `ESPN${story.premium ? "+" : ""}`, snAgo(story.published)].filter(Boolean).join(" · ");
  copy.append(element("small", "sn-meta", meta));
  if (story.tags.length && variant === "lead") {
    const tags = element("span", "sn-tags");
    story.tags.slice(0, 3).forEach((tag) => tags.append(element("i", "", tag)));
    copy.append(tags);
  }
  link.append(copy);
  item.append(link);
  if (related.length) {
    const more = element("div", "sn-related");
    more.append(element("span", "sn-related-label", "Related"));
    for (const other of related) {
      const relatedLink = element("a", "", other.headline);
      relatedLink.href = other.url;
      relatedLink.target = "_blank";
      relatedLink.rel = "noopener noreferrer";
      more.append(relatedLink);
    }
    item.append(more);
  }
  return item;
}

/**
 * The news bento for a league: lead story, photo cards, then a text list. Stories about teams you follow come
 * first. Tabs switch to the other leagues you follow (ESPN news, cached 10 minutes). data: already-fetched news.
 */
function createNewsBento({ sport, data = null }) {
  const wrap = element("div", "sn-bento");
  const leagues = [...new Set([sport, ...snFollowed().map((team) => team.sport)])].slice(0, 6);
  const tabs = element("div", "sgc-seg sn-tabs");
  tabs.setAttribute("aria-label", "News league");
  const body = element("div", "sn-body");
  let current = sport;
  const draw = (league, newsData) => {
    const stories = snArticles(newsData, league);
    if (!stories.length) return body.replaceChildren(element("p", "sgc-note", "No news stories right now."));
    const mineIds = new Set(snFollowed().filter((team) => team.sport === league).map((team) => String(team.id)));
    const isMine = (story) => story.teams.some((team) => mineIds.has(team.id));
    const { lead, cards, list } = snLayout(stories, mineIds, 4);
    const grid = element("div", "sn-grid");
    grid.append(snStory(lead, "lead", { mine: isMine(lead), related: snRelated(lead, stories, 2), mineIds }));
    const cardBox = element("div", "sn-cards");
    cards.forEach((story) => cardBox.append(snStory(story, "card", { mine: isMine(story), mineIds })));
    grid.append(cardBox);
    const more = element("div", "sn-list");
    more.append(element("h4", "sgc-title", "More stories"));
    const ol = element("ol");
    list.slice(0, 10).forEach((story) => {
      const li = element("li");
      li.append(snStory(story, "line", { mine: isMine(story), mineIds }));
      ol.append(li);
    });
    more.append(ol);
    body.replaceChildren(grid, ...(list.length ? [more] : []));
  };
  const load = (league) => {
    current = league;
    tabs.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.league === league)));
    if (league === sport && data) return draw(league, data);
    body.replaceChildren(element("span", "sh-skeleton sn-skeleton"));
    snGet(`${snBase(league)}/news?limit=25`, 10 * 60 * 1000).then((newsData) => { if (current === league) draw(league, newsData); })
      .catch(() => { if (current === league) body.replaceChildren(element("p", "sgc-note", "News is unavailable right now.")); });
  };
  if (leagues.length > 1) {
    for (const league of leagues) {
      const button = element("button", "", snLeagueLabel(league));
      button.type = "button";
      button.dataset.league = league;
      button.addEventListener("click", () => load(league));
      tabs.append(button);
    }
    wrap.append(tabs);
  }
  wrap.append(body);
  load(sport);
  return wrap;
}

// ---------- injuries ----------

function snLeagueInjuries(sport) {
  return snGet(`${snBase(sport)}/injuries`, 30 * 60 * 1000);
}

function snStatusClass(player) {
  return player.severity <= 1 ? "is-out" : player.severity <= 3 ? "is-doubt" : "is-dtd";
}

/** report: one entry from snInjuries ({ team, players }); info: team colors and logo when known. */
function snInjuryTeamCard(sport, report, info = {}) {
  const { team, players } = report;
  const card = element("section", "sn-injury-team");
  card.style.setProperty("--team", (typeof shColor === "function" && shColor(info)) || "var(--signal)");
  const head = element("header", "sn-injury-head");
  if (info.logo || info.logos) head.append(shLogo(info, "sn-injury-logo"));
  head.append(typeof leagueTeamLink === "function" ? leagueTeamLink(sport, { id: team.id, displayName: team.name }, team.name) : element("strong", "", team.name),
    element("small", "", `${players.length} on the report`));
  card.append(head);
  const list = element("ul", "sn-injury-list");
  for (const player of players.slice(0, 6)) {
    const row = element("li", "sn-injury");
    row.append(typeof sgcPortrait === "function" ? sgcPortrait(player.name, player.headshot, (typeof shColor === "function" && shColor(info)) || "") : element("span"));
    const text = element("div", "sn-injury-text");
    const name = player.id && typeof openPlayerProfile === "function" && ["nba", "nfl"].includes(sport) ? element("button", "sn-injury-name", player.name) : element("strong", "sn-injury-name", player.name);
    if (name.tagName === "BUTTON") {
      name.type = "button";
      name.addEventListener("click", () => openPlayerProfile(player.id, sport));
    }
    const when = player.returnDate ? `Est. return ${new Date(`${player.returnDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
    text.append(name, element("small", "", [player.position, player.injury, when].filter(Boolean).join(" · ")));
    row.title = [player.comment, player.updated ? `Updated ${snAgo(player.updated)}` : ""].filter(Boolean).join(" — ");
    row.append(text, element("span", `sn-status ${snStatusClass(player)}`, player.status));
    list.append(row);
  }
  card.append(list);
  if (players.length > 6) card.append(element("small", "sh-muted", `And ${players.length - 6} more.`));
  return card;
}

/** Injury report cards for every team you follow (ESPN league injury reports, cached 30 minutes). */
function createInjuryCards() {
  const panel = element("section", "sports-widget sn-injuries");
  panel.append(element("h3", "", "Your teams' injuries"));
  const body = element("div", "sn-injury-grid");
  panel.append(body);
  const follows = snFollowed();
  if (!follows.length) {
    panel.hidden = true;
    return panel;
  }
  body.append(element("span", "sh-skeleton"));
  const leagues = [...new Set(follows.map((team) => team.sport))].filter((sport) => !(typeof sportsLeague === "function" && sportsLeague(sport).soccer)).slice(0, 4);
  Promise.allSettled(leagues.map((sport) => snLeagueInjuries(sport).then((data) => ({ sport, teams: snInjuries(data, follows.filter((team) => team.sport === sport).map((team) => team.id)) }))))
    .then((results) => {
      const cards = results.filter((result) => result.status === "fulfilled").flatMap((result) => result.value.teams.map((team) => {
        const followed = follows.find((item) => item.sport === result.value.sport && String(item.id) === team.team.id) || {};
        return snInjuryTeamCard(result.value.sport, team, { logo: followed.logo, abbreviation: followed.abbreviation });
      }));
      if (cards.length) body.replaceChildren(...cards);
      else body.replaceChildren(element("p", "sgc-note", "No one from your teams is on ESPN's injury report."));
    }).catch((error) => {
      console.error("Could not show injury reports.", error);
      body.replaceChildren(element("p", "sgc-note", "Injury reports are unavailable right now."));
    });
  return panel;
}

// ---------- My Teams dashboard (#sports/my-teams) ----------

function snGameLine(event, teamId) {
  const teams = event.competitions?.[0]?.competitors || [];
  const self = teams.find((team) => String(team.team?.id) === String(teamId));
  const other = teams.find((team) => String(team.team?.id) !== String(teamId));
  return { self, other, home: self?.homeAway === "home", state: event.competitions?.[0]?.status?.type?.state || "" };
}

function snTeamSection(team) {
  const sport = team.sport;
  const section = element("section", "sn-team");
  section.id = `my-team-${sport}-${team.id}`;
  const banner = element("header", "sn-team-banner");
  const title = element("div", "sn-team-title");
  title.append(element("span", "sh-hero-league", snLeagueLabel(sport)),
    typeof leagueTeamLink === "function" ? leagueTeamLink(sport, { id: team.id, displayName: team.name, abbreviation: team.abbreviation }, team.name) : element("strong", "", team.name));
  const standing = element("p", "sn-team-standing", "");
  title.append(standing);
  banner.append(title);
  const grid = element("div", "sn-team-grid");
  const box = (heading, className = "") => {
    const card = element("div", `sn-team-card ${className}`);
    card.append(element("h4", "sgc-title", heading));
    const content = element("div", "sn-team-card-body");
    content.append(element("span", "sh-skeleton"));
    card.append(content);
    grid.append(card);
    return content;
  };
  const upcoming = box("Coming up");
  const results = box("Recent results");
  const performers = box("Last game's leaders");
  const injuries = box("Injury report");
  const news = box("News", "is-wide");
  section.append(banner, grid);

  // Schedule: team colors and logo, next three games, last five results, then the last game's leaders.
  shSchedule(sport, team.id).then(async (schedule) => {
    const info = schedule.team || {};
    if (typeof shColor === "function" && shColor(info)) section.style.setProperty("--team-a", shColor(info));
    if (/^[0-9a-f]{6}$/i.test(info.alternateColor || "")) section.style.setProperty("--team-alt", `#${info.alternateColor}`);
    if (info.logo || info.logos) banner.prepend(shLogo(info, "sn-team-logo"));
    if (info.recordSummary || info.standingSummary) standing.textContent = [info.recordSummary, info.standingSummary].filter(Boolean).join(" · ");
    const events = [...(schedule.events || [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const next = events.filter((event) => !event.competitions?.[0]?.status?.type?.completed && Date.parse(event.date) >= Date.now() - 4 * 3600e3).slice(0, 3);
    upcoming.replaceChildren();
    if (!next.length) upcoming.append(element("p", "sgc-note", "No games scheduled."));
    for (const event of next) {
      const { other, home } = snGameLine(event, team.id);
      const row = element("div", "sn-game");
      row.append(shLogo(other?.team || {}, "st-logo"), element("span", "", `${home ? "vs" : "@"} ${other?.team?.displayName || other?.team?.abbreviation || "TBD"}`),
        element("small", "", shTime(event.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
      upcoming.append(row);
    }
    const form = shForm(schedule, team.id, 5);
    results.replaceChildren();
    if (!form.length) results.append(element("p", "sgc-note", "No results yet this season."));
    else {
      results.append(shFormStrip(form));
      for (const game of [...form].reverse()) {
        const row = element("div", `sn-game is-${game.result === "W" ? "win" : game.result === "L" ? "loss" : "draw"}`);
        row.append(element("b", "", game.result), element("span", "", `${game.home ? "vs" : "@"} ${game.opp}`), element("small", "", game.score));
        results.append(row);
      }
    }
    const last = events.filter((event) => event.competitions?.[0]?.status?.type?.completed).at(-1);
    if (!last || typeof sgcSummary !== "function") return performers.replaceChildren(element("p", "sgc-note", "No completed game yet."));
    const summary = await sgcSummary(sportsLeague(sport).path, { id: last.id, competitions: [{ status: { type: { state: "post" } } }] });
    const leaders = snLeaders(summary, team.id);
    const { other } = snGameLine(last, team.id);
    performers.replaceChildren(element("small", "sh-muted", `${shTime(last.date, { month: "short", day: "numeric" })} vs ${other?.team?.abbreviation || ""}`));
    if (!leaders.length) performers.append(element("p", "sgc-note", "ESPN hasn't listed leaders for that game."));
    for (const leader of leaders.slice(0, 4)) {
      const row = element("div", "sn-leader");
      row.append(sgcPortrait(leader.name, leader.headshot, section.style.getPropertyValue("--team-a")), element("span", "", leader.name), element("small", "", `${leader.category}: ${leader.value}`));
      performers.append(row);
    }
  }).catch(() => {
    for (const node of [upcoming, results, performers]) node.replaceChildren(element("p", "sgc-note", "Unavailable right now."));
  });

  // Standing from the league table (conference place by ESPN's seed or rank).
  if (typeof stFetchStandings === "function" && (stLeagues.includes(sport) || (typeof sportsLeague === "function" && sportsLeague(sport).soccer))) {
    const url = stLeagues.includes(sport) ? null : `https://site.api.espn.com/apis/v2/sports/${sportsLeague(sport).path}/standings`;
    (url ? snGet(url, 10 * 60 * 1000) : stFetchStandings(sport)).then((data) => {
      const groups = stGroups(data, sport);
      const conference = groups.find((group) => group.conference && group.entries.some((entry) => entry.id === String(team.id)));
      if (!conference) return;
      const order = stSorted(conference.entries);
      const entry = order.find((item) => item.id === String(team.id));
      const place = order.indexOf(entry) + 1;
      const ordinal = (value) => `${value}${["th", "st", "nd", "rd"][(value % 100 - 20) % 10] || ["th", "st", "nd", "rd"][value % 100] || "th"}`;
      standing.textContent = [entry.overall || `${entry.w}-${entry.l}`, `${ordinal(place)} in the ${conference.name}`, entry.streak ? `Streak ${entry.streak}` : "", entry.l10 ? `Last 10: ${entry.l10}` : ""].filter(Boolean).join(" · ");
    }).catch(() => {});
  }

  // Injuries (not for soccer: ESPN has no soccer injury report).
  if (typeof sportsLeague === "function" && sportsLeague(sport).soccer) injuries.closest(".sn-team-card").remove();
  else {
    snLeagueInjuries(sport).then((data) => {
      const report = snInjuries(data, [team.id])[0];
      if (!report) return injuries.replaceChildren(element("p", "sgc-note", "Nobody on ESPN's injury report."));
      const card = snInjuryTeamCard(sport, report, {});
      injuries.replaceChildren(card.querySelector(".sn-injury-list"));
    }).catch(() => injuries.replaceChildren(element("p", "sgc-note", "Injury report unavailable.")));
  }

  // News: ESPN's team stories.
  snGet(`${snBase(sport)}/news?team=${encodeURIComponent(team.id)}&limit=8`, 10 * 60 * 1000).then((data) => {
    const stories = snArticles(data, sport).slice(0, 6);
    if (!stories.length) return news.replaceChildren(element("p", "sgc-note", "No team stories right now."));
    const row = element("div", "sn-team-news");
    stories.forEach((story, index) => row.append(snStory(story, index < 3 ? "card" : "line")));
    news.replaceChildren(row);
  }).catch(() => news.replaceChildren(element("p", "sgc-note", "News unavailable right now.")));
  return section;
}

function createMyTeamsPage() {
  const page = element("section", "sn-page");
  const back = element("a", "nba-data-back", "← Sports");
  back.href = "#sports";
  page.append(back, element("h3", "st-title", "My Teams"));
  const teams = snFollowed();
  if (!teams.length) {
    const empty = element("div", "sh-empty");
    empty.append(element("strong", "", "You aren't following any teams yet"),
      element("p", "", "Tap ☆ on any game card or team page. Each team you follow gets its schedule, results, standing, injuries, last game's leaders and news here."));
    page.append(empty);
    return page;
  }
  const chips = element("nav", "sh-chips sn-chips");
  chips.setAttribute("aria-label", "Jump to a team");
  for (const team of teams) {
    const chip = element("a", "", `${team.abbreviation || team.name}`);
    chip.href = `#sports/my-teams`;
    chip.addEventListener("click", (clickEvent) => {
      clickEvent.preventDefault();
      document.getElementById(`my-team-${team.sport}-${team.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    chips.append(chip);
  }
  page.append(chips, element("p", "sgc-note", "Schedules, results, standings, injuries, leaders and news from ESPN."));
  for (const team of teams) page.append(snTeamSection(team));
  return page;
}
