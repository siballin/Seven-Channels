// ESPN's stable team IDs are used independently of display names and route slugs.
const nbaTeamRoutes = [
  ["1", "atlanta-hawks", "ATL"], ["2", "boston-celtics", "BOS"], ["17", "brooklyn-nets", "BKN"],
  ["30", "charlotte-hornets", "CHA"], ["4", "chicago-bulls", "CHI"], ["5", "cleveland-cavaliers", "CLE"],
  ["6", "dallas-mavericks", "DAL"], ["7", "denver-nuggets", "DEN"], ["8", "detroit-pistons", "DET"],
  ["9", "golden-state-warriors", "GSW"], ["10", "houston-rockets", "HOU"], ["11", "indiana-pacers", "IND"],
  ["12", "la-clippers", "LAC"], ["13", "los-angeles-lakers", "LAL"], ["29", "memphis-grizzlies", "MEM"],
  ["14", "miami-heat", "MIA"], ["15", "milwaukee-bucks", "MIL"], ["16", "minnesota-timberwolves", "MIN"],
  ["3", "new-orleans-pelicans", "NOP"], ["18", "new-york-knicks", "NYK"], ["25", "oklahoma-city-thunder", "OKC"],
  ["19", "orlando-magic", "ORL"], ["20", "philadelphia-76ers", "PHI"], ["21", "phoenix-suns", "PHX"],
  ["22", "portland-trail-blazers", "POR"], ["23", "sacramento-kings", "SAC"], ["24", "san-antonio-spurs", "SAS"],
  ["28", "toronto-raptors", "TOR"], ["26", "utah-jazz", "UTA"], ["27", "washington-wizards", "WAS"]
];
const nbaTeamSlugs = new Map(nbaTeamRoutes);
const nbaTeamIds = new Map(nbaTeamRoutes.map(([id, slug]) => [slug, id]));
const nbaHubCache = new Map();
const nbaHubPending = new WeakMap();
let nbaHubController;

function nbaTeamLink(team, text, className = "") {
  const slug = nbaTeamSlugs.get(String(team?.id || ""));
  if (!slug) return element("span", className, text || team?.displayName || "Team");
  const link = element("a", className, text || team?.displayName || "Team");
  link.href = `#sports/nba/teams/${slug}`;
  return link;
}

async function nbaHubFetch(url, signal) {
  const cached = nbaHubCache.get(url);
  if (cached && Date.now() - cached.time < 300000) return cached.data;
  let pending = nbaHubPending.get(signal);
  if (!pending) {
    pending = new Map();
    nbaHubPending.set(signal, pending);
  }
  if (!pending.has(url)) {
    const request = (async () => {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`NBA data request failed (${response.status}).`);
      const data = await response.json();
      if (nbaHubCache.size >= 300) nbaHubCache.delete(nbaHubCache.keys().next().value);
      nbaHubCache.set(url, { data, time: Date.now() });
      return data;
    })().finally(() => pending.delete(url));
    pending.set(url, request);
  }
  return pending.get(url);
}

// Logo and uniform history (data/nba-team-history.json, built from Wikipedia by scripts/build_nba_team_history.py).
let nbaTeamHistoryRequest = null;
function nbaTeamHistory() {
  nbaTeamHistoryRequest ||= fetch(new URL("data/nba-team-history.json", location.href))
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => { nbaTeamHistoryRequest = null; return null; });
  return nbaTeamHistoryRequest;
}

// The team's current logo set from ESPN (primary, dark-background and alternate versions).
function nbaTeamCurrentLogos(team) {
  const logos = (team?.logos || []).filter((logo) => /^https:\/\//.test(logo.href || ""));
  const seen = new Set();
  const unique = logos.filter((logo) => !seen.has(logo.href) && seen.add(logo.href)).slice(0, 6);
  if (!unique.length) return null;
  const box = element("section", "nba-team-hub-card nba-history");
  box.append(element("h3", "", "Current logos"));
  const gallery = element("div", "nba-history-gallery");
  for (const logo of unique) {
    const rel = logo.rel || [];
    const dark = rel.includes("dark");
    const figure = element("figure", "nba-history-figure");
    const wrap = element("span", `nba-history-image${dark ? " is-dark" : ""}`);
    const image = element("img", "");
    image.src = logo.href;
    image.alt = logo.alt || `${team.displayName || "Team"} logo`;
    image.loading = "lazy";
    image.addEventListener("error", () => figure.remove(), { once: true });
    wrap.append(image);
    const label = rel.includes("primary_logo_on_black_color") || rel.includes("primary_logo_on_primary_color") ? "On team color"
      : rel.includes("scoreboard") ? "Scoreboard" : dark ? "On dark backgrounds" : rel.includes("primary_logo_on_white_color") ? "On white" : "Primary";
    figure.append(wrap, element("figcaption", "", label));
    gallery.append(figure);
  }
  box.append(gallery, element("p", "nba-team-hub-note", "Current logos from ESPN."));
  return box;
}

// Logo and uniform history from Chris Creamer's SportsLogos.Net (data/sportslogos.json, built by
// scripts/build_sportslogos.py). Their terms: fair use / personal non-commercial reference, no commercial rights,
// and a visible credit with a link back, which this view shows and every image links to its SportsLogos.Net page.
// The thumbnails are copies served from this site; branch previews borrow the live site's copies.
const nbaSportsLogosLive = "https://siballin.github.io/Seven-Channels/";
let nbaSportsLogosRequest = null;
let nbaSportsLogosFilter = "all";
function nbaSportsLogos() {
  const live = location.hostname === new URL(nbaSportsLogosLive).hostname;
  const load = (base) => fetch(new URL("data/sportslogos.json", base)).then((response) => (response.ok ? response.json() : null));
  nbaSportsLogosRequest ||= load(location.href).then((data) => data || (live ? null : load(nbaSportsLogosLive))).catch(() => null)
    .then((data) => { if (!data) nbaSportsLogosRequest = null; return data; });
  return nbaSportsLogosRequest;
}

function nbaSportsLogosView(data, slug) {
  const team = data?.teams?.[slug];
  if (!team) return null;
  const box = element("section", "nba-team-hub-card nba-history nba-slnet");
  box.append(element("h3", "", "Logo & uniform history"));
  const filters = element("div", "nba-team-hub-filters nba-slnet-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Show logos or uniforms");
  const body = element("div", "nba-slnet-body");
  const pages = [{ name: team.name, years: "", url: team.url, sections: team.sections || [] },
    ...(team.former || []).map((page) => ({ ...page, sections: page.sections || [] }))];
  const range = (item) => [item.from, item.to && item.to !== item.from ? item.to : ""].filter(Boolean).join("–");
  const draw = () => {
    body.replaceChildren();
    for (const page of pages) {
      const sections = page.sections.filter((section) => nbaSportsLogosFilter === "all" || (nbaSportsLogosFilter === "uniforms" ? /uniform/i.test(section.name) : !/uniform/i.test(section.name)));
      if (!sections.length) continue;
      if (page !== pages[0]) body.append(element("h4", "nba-slnet-franchise", `${page.name}${page.years ? ` (${page.years.replace(/-/g, "–")})` : ""}`));
      for (const section of sections) {
        body.append(element("h5", "nba-history-heading", section.name));
        const gallery = element("div", "nba-history-gallery nba-slnet-gallery");
        for (const item of section.items) {
          const figure = element("figure", "nba-history-figure");
          const link = element("a", "nba-history-image");
          link.href = item.view;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.title = `${item.title} — view on SportsLogos.Net`;
          const image = element("img", "");
          image.src = item.img || item.thumb;
          image.alt = item.title;
          image.loading = "lazy";
          image.addEventListener("error", () => {
            // Previews of a branch: use the live site's copy; otherwise drop the card.
            const fallback = new URL(item.img || "", nbaSportsLogosLive).href;
            if (item.img && image.src !== fallback) image.src = fallback;
            else figure.remove();
          });
          link.append(image);
          const caption = element("figcaption", "");
          if (range(item)) caption.append(element("strong", "", range(item)), document.createElement("br"));
          caption.append(item.title.replace(/\s*\([^)]*\)\s*$/, ""));
          figure.append(link, caption);
          gallery.append(figure);
        }
        body.append(gallery);
      }
    }
  };
  for (const [value, label] of [["all", "All"], ["logos", "Logos"], ["uniforms", "Uniforms"]]) {
    const button = element("button", "secondary", label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(nbaSportsLogosFilter === value));
    button.addEventListener("click", () => {
      nbaSportsLogosFilter = value;
      filters.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      draw();
    });
    filters.append(button);
  }
  draw();
  const credit = element("p", "nba-slnet-credit");
  const courtesy = element("a", "", "Image courtesy of SportsLogos.Net");
  courtesy.href = "https://www.sportslogos.net";
  courtesy.target = "_blank";
  courtesy.rel = "noopener";
  const teamLink = element("a", "", `${team.name} on SportsLogos.Net`);
  teamLink.href = team.url;
  teamLink.target = "_blank";
  teamLink.rel = "noopener";
  credit.append(courtesy, ` · Credit: Chris Creamer's SportsLogos.Net — `, Object.assign(element("a", "", "https://www.sportslogos.net"), { href: "https://www.sportslogos.net", target: "_blank", rel: "noopener" }),
    " · ", teamLink, ". Logos and uniforms are trademarks of their teams and the NBA, shown for personal, non-commercial reference.");
  box.append(filters, body, credit);
  return box;
}

// Uniform drawings: Wikipedia's kit template layers a colored jersey pattern and shorts pattern (from Wikimedia
// Commons) under shared jersey and shorts outlines. Current uniforms first, then past seasons, newest first.
const nbaKitOutlines = {
  body: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/73/Kit_body_basketball.svg/120px-Kit_body_basketball.svg.png",
  shorts: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/Kit_shorts.svg/250px-Kit_shorts.svg.png"
};

function nbaKitDrawing(kit) {
  const drawing = element("span", "nba-kit");
  drawing.setAttribute("role", "img");
  drawing.setAttribute("aria-label", `${kit.kind}${kit.season ? ` ${kit.season}` : ""} uniform`);
  const layer = (src, part) => {
    const image = element("img", `nba-kit-${part}`);
    image.src = src;
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    return image;
  };
  drawing.append(layer(kit.body, "body"), layer(nbaKitOutlines.body, "body"));
  if (kit.shorts) drawing.append(layer(kit.shorts, "shorts"));
  drawing.append(layer(nbaKitOutlines.shorts, "shorts"));
  return drawing;
}

function nbaTeamUniformGallery(history) {
  const kits = (history?.uniforms || []).filter((kit) => /^https:\/\/upload\.wikimedia\.org\//.test(kit.body || ""));
  if (!kits.length) return null;
  const box = element("section", "nba-team-hub-card nba-history");
  box.append(element("h3", "", "Uniform gallery"));
  const group = (title, list) => {
    if (!list.length) return;
    box.append(element("h4", "nba-history-heading", title));
    const gallery = element("div", "nba-kit-gallery");
    for (const kit of list) {
      const figure = element("figure", "nba-kit-figure");
      const link = element("a", "nba-kit-link");
      link.href = kit.file;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = "Drawing details and license on Wikimedia Commons";
      link.append(nbaKitDrawing(kit));
      const caption = element("figcaption", "");
      caption.append(element("strong", "", kit.kind));
      if (kit.season) caption.append(document.createElement("br"), kit.season);
      figure.append(link, caption);
      gallery.append(figure);
    }
    box.append(gallery);
  };
  group("Current uniforms", kits.filter((kit) => kit.current));
  const past = kits.filter((kit) => !kit.current);
  const dated = past.filter((kit) => kit.season);
  for (const season of [...new Set(dated.map((kit) => kit.season))]) group(season, dated.filter((kit) => kit.season === season));
  group(dated.length ? "Other uniforms" : "Uniforms", past.filter((kit) => !kit.season));
  box.append(element("p", "nba-team-hub-note", "Uniform drawings from Wikipedia’s kit templates on Wikimedia Commons (mostly 2016 onward). Tap one for its file page; shorts are left plain when there’s no drawing for them."));
  return box;
}

// More logos found on Wikimedia Commons, oldest first.
function nbaTeamCommonsLogos(history) {
  const logos = (history?.commons || []).filter((logo) => /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(logo.img || ""));
  if (!logos.length) return null;
  const box = element("section", "nba-team-hub-card nba-history");
  box.append(element("h3", "", "Logo gallery"));
  const gallery = element("div", "nba-history-gallery");
  for (const logo of logos) {
    const figure = element("figure", "nba-history-figure");
    const link = element("a", "nba-history-image");
    link.href = logo.file;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = "Image details and license on Wikimedia Commons";
    const image = element("img", "");
    image.src = logo.img;
    image.alt = logo.caption;
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => figure.remove(), { once: true });
    link.append(image);
    const years = logo.from ? `${logo.from}${logo.to ? `–${logo.to === "present" ? "present" : logo.to}` : ""}` : "";
    const caption = element("figcaption", "");
    if (years) caption.append(element("strong", "", years), document.createElement("br"));
    const name = logo.caption.replace(/,?\s*\b(1[89]\d\d|20\d\d)\b(\s*[-–]\s*(\d{4}|present|current|now))?/i, "").replace(/\(\s*\)/g, "").replace(/[\s,]+$/, "").trim();
    caption.append(name || logo.caption);
    if (logo.license) caption.append(element("small", "nba-history-license", ` · ${logo.license}`));
    figure.append(link, caption);
    gallery.append(figure);
  }
  box.append(gallery, element("p", "nba-team-hub-note", "More logos from Wikimedia Commons, oldest first. Tap one for its file page and license."));
  return box;
}

function nbaTeamHistoryView(history) {
  const box = element("section", "nba-team-hub-card nba-history");
  box.append(element("h3", "", "Logos & uniforms"));
  if (!history?.blocks?.some((block) => block.p || block.img)) {
    box.append(element("p", "nba-team-hub-note", "Logo and uniform history isn’t available for this team yet."));
    return box;
  }
  let gallery = null;
  let target = box;
  let paragraphs = 0;
  let more = null;
  for (const block of history.blocks) {
    // Show the first few paragraphs; the rest of the history opens with "Read the full history".
    if (block.p) paragraphs++;
    if (!more && ((block.h && paragraphs >= 4) || (block.p && paragraphs === 7))) {
      more = element("details", "nba-history-more");
      more.append(element("summary", "", "Read the full history"));
      box.append(more);
      target = more;
      gallery = null;
    }
    if (block.img) {
      if (!gallery) {
        gallery = element("div", "nba-history-gallery");
        target.append(gallery);
      }
      const figure = element("figure", "nba-history-figure");
      const image = element("img", "");
      image.src = block.img;
      image.alt = block.caption || "Logo or uniform";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      if (block.width && block.height) image.style.aspectRatio = `${block.width} / ${block.height}`;
      image.addEventListener("error", () => figure.remove(), { once: true });
      const wrap = block.file ? element("a", "nba-history-image") : element("span", "nba-history-image");
      if (block.file) {
        wrap.href = block.file;
        wrap.target = "_blank";
        wrap.rel = "noopener noreferrer";
        wrap.title = "Image details and license on Wikipedia";
      }
      wrap.append(image);
      figure.append(wrap);
      if (block.caption) figure.append(element("figcaption", "", block.caption));
      gallery.append(figure);
      continue;
    }
    gallery = null;
    if (block.h) target.append(element(block.level <= 3 ? "h4" : "h5", "nba-history-heading", block.h));
    else if (block.p) target.append(element("p", "nba-history-text", block.p));
  }
  const source = element("p", "nba-team-hub-note");
  const link = element("a", "", `${history.article}${history.section ? ` › ${history.section}` : ""}`);
  link.href = history.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  source.append("From Wikipedia: ", link, ". Text is CC BY-SA; logos are trademarks of their teams, and each image’s license is on its Wikipedia file page.");
  box.append(source);
  return box;
}

function createNbaTeamPage(slug) {
  nbaHubController?.abort();
  nbaHubController = new AbortController();
  const { signal } = nbaHubController;
  const root = element("section", "nba-team-hub");
  const back = element("a", "nba-data-back", "← Back to NBA Scores");
  back.href = "#sports";
  root.append(back);
  const id = nbaTeamIds.get(slug);
  if (!id) {
    root.append(element("p", "nba-data-state error", "NBA team not found. Return to Sports and choose a team."));
    return root;
  }
  const content = element("div", "nba-team-hub-content");
  content.append(element("p", "nba-data-state", "Loading team information…"));
  root.append(content);
  const base = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
  const api = (path) => nbaHubFetch(`${base}${path}`, signal);
  const standingsUrl = "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings";
  const tabs = [
    ["overview", "Overview"], ["roster", "Roster"], ["stats", "Stats"],
    ["schedule", "Schedule"], ["news", "News"], ["depth", "Depth Chart"], ["history", "Logos & Uniforms"]
  ];
  let activeTab = "overview";
  let tabRequest = 0;
  let teamEntry;
  let conference;
  let season;

  function section(title) {
    const node = element("section", "nba-team-hub-card");
    node.append(element("h3", "", title));
    return node;
  }

  function empty(node, text) {
    node.append(element("p", "nba-team-hub-note", text));
  }

  function gameLink(event, text = "View game") {
    const link = element("a", "", text);
    const date = new Date(event.date);
    if (!event.id || Number.isNaN(date.getTime())) return element("span", "", "Game details unavailable");
    link.href = `#sports/nba/games/${localDateValue(date)}/${encodeURIComponent(String(event.id))}`;
    return link;
  }

  function teamLogoImage(team, className = "nba-game-logo") {
    const url = team?.logo || team?.logos?.[0]?.href;
    if (!url) return element("span", `${className} nba-game-logo-empty`, team?.abbreviation || "");
    const image = document.createElement("img");
    image.className = className;
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.replaceWith(element("span", `${className} nba-game-logo-empty`, team?.abbreviation || "")), { once: true });
    return image;
  }

  // Each game: date tile, opponent with logo, then the result (W/L and score), live score, or tip-off time and TV.
  function gameOutcome(event) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const own = competitors.find((item) => String(item.team?.id) === id);
    const opponent = competitors.find((item) => String(item.team?.id) !== id);
    const score = (team) => {
      const value = Number(team?.score?.value ?? team?.score?.displayValue ?? team?.score);
      return team?.score != null && team?.score !== "" && Number.isFinite(value) ? value : null;
    };
    const state = competition?.status?.type?.state;
    const ownScore = score(own), oppScore = score(opponent);
    const won = state === "post" && ownScore != null && oppScore != null ? (typeof own?.winner === "boolean" ? own.winner : ownScore > oppScore) : null;
    return { competition, own, opponent, state, ownScore, oppScore, won, home: own?.homeAway === "home" };
  }

  function gameRow(event) {
    const { competition, opponent, state, ownScore, oppScore, won, home } = gameOutcome(event);
    const row = element("li", `nba-game${won === true ? " is-win" : won === false ? " is-loss" : state === "in" ? " is-live" : ""}`);
    const date = new Date(event.date);
    const valid = !Number.isNaN(date.getTime());
    const when = element("div", "nba-game-when");
    when.append(element("span", "", valid ? date.toLocaleDateString(undefined, { month: "short" }).toUpperCase() : "—"),
      element("strong", "", valid ? String(date.getDate()) : "?"), element("small", "", valid ? date.toLocaleDateString(undefined, { weekday: "short" }) : ""));
    const opp = element("div", "nba-game-opp");
    const name = element("div", "nba-game-name");
    name.append(element("span", "nba-game-ha", home ? "vs" : "@"), nbaTeamLink(opponent?.team, opponent?.team?.displayName || "Opponent unavailable"));
    const tv = competition?.broadcasts?.[0]?.media?.shortName || competition?.broadcasts?.[0]?.names?.[0] || "";
    const detail = state === "pre" ? (tv ? `TV: ${tv}` : "") : competition?.status?.type?.shortDetail || competition?.status?.type?.description || "";
    opp.append(teamLogoImage(opponent?.team), name);
    if (detail) name.append(element("small", "", detail));
    const result = element("div", "nba-game-result");
    if (state === "post" && ownScore != null && oppScore != null) {
      result.append(element("span", `nba-game-badge ${won ? "is-win" : "is-loss"}`, won ? "W" : "L"), element("strong", "", `${ownScore}–${oppScore}`));
    } else if (state === "in") {
      result.append(element("span", "nba-game-badge is-live", "LIVE"), element("strong", "", ownScore != null && oppScore != null ? `${ownScore}–${oppScore}` : ""));
    } else {
      result.append(element("strong", "nba-game-time", valid ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "TBD"));
    }
    const link = gameLink(event, state === "post" ? "Box score" : state === "in" ? "Live" : "Preview");
    link.classList.add("nba-game-link");
    row.append(when, opp, result, link);
    return row;
  }

  // Both teams' box-score totals for one game (ESPN summary), cached for the visit.
  const boxCache = new Map();
  function gameBox(event) {
    if (!boxCache.has(event.id)) {
      boxCache.set(event.id, boxLimiter(() => nbaHubFetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(event.id)}`, signal)).then((data) => {
        const { ownScore, oppScore } = gameOutcome(event);
        const teams = data.boxscore?.teams || [];
        const line = (team) => {
          const stats = new Map((team?.statistics || []).map((stat) => [stat.name, String(stat.displayValue ?? "")]));
          const pair = (name) => (stats.get(name) || "").split("-").map(Number);
          const one = (name) => Number(stats.get(name));
          const [fgm, fga] = pair("fieldGoalsMade-fieldGoalsAttempted");
          const [tpm, tpa] = pair("threePointFieldGoalsMade-threePointFieldGoalsAttempted");
          const [ftm, fta] = pair("freeThrowsMade-freeThrowsAttempted");
          const values = { fgm, fga, tpm, tpa, ftm, fta, reb: one("totalRebounds"), oreb: one("offensiveRebounds"), dreb: one("defensiveRebounds"),
            ast: one("assists"), stl: one("steals"), blk: one("blocks"), tov: Number.isFinite(one("totalTurnovers")) ? one("totalTurnovers") : one("turnovers") };
          if (Object.values(values).some((value) => !Number.isFinite(value))) throw new TypeError("Box score is incomplete.");
          return values;
        };
        const own = teams.find((team) => String(team.team?.id) === id);
        const opponent = teams.find((team) => String(team.team?.id) !== id);
        if (!own || !opponent || ownScore == null || oppScore == null) throw new TypeError("Box score is incomplete.");
        return { date: event.date, own: { ...line(own), pts: ownScore }, opponent: { ...line(opponent), pts: oppScore } };
      }).catch((error) => {
        boxCache.delete(event.id);
        throw error;
      }));
    }
    return boxCache.get(event.id);
  }
  // At most four box-score requests at a time.
  let boxActive = 0;
  const boxQueue = [];
  function boxLimiter(task) {
    return new Promise((resolve, reject) => {
      const run = () => {
        boxActive++;
        task().then(resolve, reject).finally(() => {
          boxActive--;
          boxQueue.shift()?.();
        });
      };
      if (boxActive < 4) run();
      else boxQueue.push(run);
    });
  }

  // W–L for a set of games.
  function recordOf(events) {
    let wins = 0, losses = 0;
    for (const event of events) {
      const { won } = gameOutcome(event);
      if (won === true) wins++;
      else if (won === false) losses++;
    }
    return wins + losses ? `${wins}–${losses}` : "—";
  }

  function gameList(events) {
    const list = element("ul", "nba-team-hub-list nba-game-list");
    for (const event of events) list.append(gameRow(event));
    return list;
  }

  function performanceChart(events) {
    const box = section("Recent scoring");
    const games = events.flatMap((event) => {
      const competitors = event.competitions?.[0]?.competitors || [];
      const own = competitors.find((item) => String(item.team?.id) === id);
      const opponent = competitors.find((item) => String(item.team?.id) !== id);
      const score = (team) => {
        const value = team?.score?.value ?? team?.score?.displayValue ?? team?.score;
        if (value == null || value === "") return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
      };
      const scored = score(own), allowed = score(opponent);
      return scored == null || allowed == null || !event.date ? [] : [{ event, scored, allowed }];
    });
    if (!games.length) {
      empty(box, "Game scoring history is unavailable.");
      return box;
    }
    empty(box, "Points scored and allowed in the last five completed games, oldest to newest. Open the data table for exact values.");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 400 180");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Points scored and points allowed by game");
    svg.classList.add("nba-team-hub-chart");
    const values = games.flatMap((game) => [game.scored, game.allowed]);
    const min = Math.max(0, Math.floor(Math.min(...values) / 10) * 10 - 10);
    const max = Math.ceil(Math.max(...values) / 10) * 10 + 10;
    const x = (index) => games.length === 1 ? 210 : 45 + index * 330 / (games.length - 1);
    const y = (value) => 145 - (value - min) / (max - min) * 115;
    for (const tick of [min, (min + max) / 2, max]) {
      const text = document.createElementNS(svg.namespaceURI, "text");
      text.setAttribute("x", "4");
      text.setAttribute("y", String(y(tick) + 4));
      text.textContent = String(Math.round(tick));
      svg.append(text);
    }
    for (const [key, className] of [["scored", "nba-chart-scored"], ["allowed", "nba-chart-allowed"]]) {
      const line = document.createElementNS(svg.namespaceURI, "polyline");
      line.setAttribute("points", games.map((game, index) => `${x(index)},${y(game[key])}`).join(" "));
      line.setAttribute("class", className);
      svg.append(line);
      games.forEach((game, index) => {
        const point = document.createElementNS(svg.namespaceURI, "circle");
        point.setAttribute("cx", String(x(index)));
        point.setAttribute("cy", String(y(game[key])));
        point.setAttribute("r", "4");
        point.setAttribute("class", className);
        const title = document.createElementNS(svg.namespaceURI, "title");
        title.textContent = `${new Date(game.event.date).toLocaleDateString()}: ${key === "scored" ? "Scored" : "Allowed"} ${game[key]}`;
        point.append(title);
        svg.append(point);
      });
    }
    games.forEach((game, index) => {
      const text = document.createElementNS(svg.namespaceURI, "text");
      text.setAttribute("x", String(x(index)));
      text.setAttribute("y", "167");
      text.setAttribute("text-anchor", "middle");
      text.textContent = new Date(game.event.date).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
      svg.append(text);
    });
    const details = document.createElement("details");
    details.append(element("summary", "", "View scoring data"));
    const list = element("ul", "nba-team-hub-list");
    for (const game of games) {
      const row = element("li");
      row.append(gameLink(game.event, `${new Date(game.event.date).toLocaleDateString()} · Scored ${game.scored}, allowed ${game.allowed} · Differential ${game.scored - game.allowed > 0 ? "+" : ""}${game.scored - game.allowed}`));
      list.append(row);
    }
    details.append(list);
    box.append(svg, element("p", "nba-team-hub-note", "Solid: points scored · Dashed: points allowed"), details);
    return box;
  }

  function statsMap(data) {
    return new Map((data.results?.stats?.categories || []).flatMap((category) => category.stats || [])
      .map((stat) => [stat.name, stat]));
  }

  // Ratings from ESPN season totals with the usual possession estimate:
  // possessions ≈ FGA − offensive rebounds + turnovers + 0.44 × FTA. Offensive rating = points per 100 possessions,
  // defensive rating = points allowed per 100 possessions (the opponent's possessions are taken as equal to the
  // team's), net = the difference, pace = possessions per game.
  function teamRatings(stats, entry) {
    const number = (key) => {
      const value = stats.get(key)?.value;
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    };
    const games = number("gamesPlayed");
    const fga = number("fieldGoalsAttempted"), oreb = number("offensiveRebounds"), tov = number("turnovers"), fta = number("freeThrowsAttempted");
    const points = number("points");
    if (!(games > 0) || [fga, oreb, tov, fta, points].some((value) => value == null)) return null;
    const pace = (fga - oreb + tov + 0.44 * fta) / games;
    if (!(pace > 0)) return null;
    const allowed = Number.parseFloat(standingsStats(entry).get("avgPointsAgainst"));
    const offensive = (100 * points / games) / pace;
    const defensive = Number.isFinite(allowed) ? (100 * allowed) / pace : null;
    return { offensive, defensive, net: defensive == null ? null : offensive - defensive, pace };
  }

  function ratingText(value, signed = false) {
    return value == null ? "—" : `${signed && value > 0 ? "+" : ""}${value.toFixed(1)}`;
  }

  function standingsStats(entry) {
    return new Map((entry?.stats || []).map((stat) => [stat.name, stat.displayValue]));
  }

  async function loadRosterAverages(athletes, isActive, onUpdate) {
    let next = 0;
    let failed = 0;
    const values = new Map();
    const workers = Array.from({ length: Math.min(4, athletes.length) }, async () => {
      while (next < athletes.length && !signal.aborted && isActive()) {
        const athlete = athletes[next++];
        if (!athlete.id) continue;
        try {
          const url = `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${encodeURIComponent(athlete.id)}/stats?region=us&lang=en&contentorigin=espn`;
          const data = await nbaHubFetch(url, signal);
          const averages = data.categories?.find((category) => category.name === "averages");
          if (!Array.isArray(averages?.labels) || !Array.isArray(averages?.statistics)) throw new TypeError("Player averages are incomplete.");
          const rows = averages.statistics.filter((row) => row.season?.year === season && Array.isArray(row.stats));
          const row = rows.find((item) => String(item.teamId) === "0") ||
            rows.find((item) => String(item.teamId) === id) || (rows.length === 1 ? rows[0] : null);
          if (row) {
            const result = new Map(averages.labels.map((label, index) => [String(label).toUpperCase(), row.stats[index]]));
            values.set(String(athlete.id), result);
          }
        } catch (error) {
          if (signal.aborted) return;
          console.error(`Could not load season averages for ${athlete.displayName}.`, error);
          failed++;
        }
      }
    });
    await Promise.all(workers);
    if (!signal.aborted) onUpdate(values, failed);
  }

  function addHero(teamData) {
    const team = teamData.team || teamEntry.team;
    const hero = element("header", "nba-team-hub-hero");
    if (/^[0-9a-f]{6}$/i.test(team.color || "")) hero.style.setProperty("--team-color", `#${team.color}`);
    const logoUrl = team.logo || teamEntry.team?.logos?.[0]?.href;
    if (logoUrl) {
      const logo = document.createElement("img");
      logo.src = logoUrl;
      logo.alt = "";
      logo.addEventListener("error", () => logo.remove(), { once: true });
      hero.append(logo);
    }
    if (/^[0-9a-f]{6}$/i.test(team.alternateColor || "")) hero.style.setProperty("--team-alt", `#${team.alternateColor}`);
    const copy = element("div");
    copy.append(element("h2", "", team.displayName || teamEntry.team?.displayName || "NBA Team"));
    const stats = standingsStats(teamEntry);
    const record = stats.get("overall") || team.recordSummary || "Record unavailable";
    // Conference place from ESPN's playoff seed, e.g. "3rd in the Western Conference".
    const seed = Number(stats.get("playoffSeed"));
    const ordinal = (value) => `${value}${["th", "st", "nd", "rd"][(value % 100 - 20) % 10] || ["th", "st", "nd", "rd"][value % 100] || "th"}`;
    copy.append(element("p", "nba-team-hub-record", record));
    copy.append(element("p", "", [Number.isFinite(seed) && seed > 0 ? `${ordinal(seed)} in the ${conference.name}` : conference.name, team.standingSummary].filter(Boolean).join(" · ")));
    copy.append(element("p", "", `Win % ${stats.get("winPercent") || "—"} · Last 10 ${stats.get("Last Ten Games") || "—"} · Streak ${stats.get("streak") || "—"} · Home ${stats.get("Home") || "—"} · Away ${stats.get("Road") || "—"}`));
    // Form strip and next game (sports-standings.js, Sports channel).
    if (typeof stTeamHeroExtras === "function") copy.append(stTeamHeroExtras("nba", id));
    hero.append(copy);
    return hero;
  }

  async function loadHeroStats(container) {
    try {
      const data = await api(`/teams/${id}/statistics?season=${encodeURIComponent(season)}&seasontype=2`);
      if (data.season?.year !== season || data.season?.type !== 2 || !Array.isArray(data.results?.stats?.categories)) throw new TypeError("Team season statistics are unavailable.");
      if (signal.aborted || !container.isConnected) return;
      const stats = statsMap(data);
      const number = (key) => {
        const value = stats.get(key)?.value;
        return typeof value === "number" && Number.isFinite(value) ? value : null;
      };
      const fgm = number("fieldGoalsMade"), fga = number("fieldGoalsAttempted");
      const threes = number("threePointFieldGoalsMade"), fta = number("freeThrowsAttempted"), points = number("points");
      const efg = fgm != null && threes != null && fga > 0 ? `${((fgm + 0.5 * threes) / fga * 100).toFixed(1)}%` : "—";
      const ts = points != null && fga != null && fta != null && fga + 0.44 * fta > 0
        ? `${(points / (2 * (fga + 0.44 * fta)) * 100).toFixed(1)}%` : "—";
      const ratings = teamRatings(stats, teamEntry);
      const values = [
        ["Points/game", stats.get("avgPoints")?.displayValue ?? "—"], ["Offensive rating", ratingText(ratings?.offensive)],
        ["Defensive rating", ratingText(ratings?.defensive)], ["Net rating", ratingText(ratings?.net, true)], ["Pace", ratingText(ratings?.pace)],
        ["eFG%", efg], ["TS%", ts]
      ];
      container.dataset.state = "ready";
      container.replaceChildren(...values.map(([label, value]) => {
        const card = element("div", "nba-team-hub-metric");
        card.append(element("strong", "", value), element("small", "", label));
        return card;
      }));
    } catch (error) {
      if (signal.aborted) return;
      console.error("Could not load team headline statistics.", error);
      container.dataset.state = "error";
      const message = element("div");
      message.append(element("p", "nba-team-hub-note", "Team season statistics are unavailable."));
      const retry = element("button", "secondary", "Retry headline statistics");
      retry.type = "button";
      retry.addEventListener("click", () => loadHeroStats(container));
      message.append(retry);
      container.replaceChildren(message);
    }
  }

  async function renderTab(panel, name) {
    const current = ++tabRequest;
    panel.replaceChildren(element("p", "nba-data-state", `Loading ${name}…`));
    try {
      if (name === "overview" || name === "schedule") {
        const data = await api(`/teams/${id}/schedule`);
        if (!Array.isArray(data.events)) throw new TypeError("Team schedule is incomplete.");
        if (current !== tabRequest || signal.aborted) return;
        const events = [...data.events].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
        if (name === "schedule") {
          const box = section("Schedule and results");
          const filters = element("div", "nba-team-hub-filters");
          const month = document.createElement("select");
          month.setAttribute("aria-label", "Schedule month");
          const all = element("option", "", "All months");
          all.value = "";
          month.append(all);
          const months = [...new Set(events.map((event) => event.date?.slice(0, 7)).filter(Boolean))];
          for (const value of months) {
            const option = element("option", "", new Date(`${value}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }));
            option.value = value;
            month.append(option);
          }
          const filter = document.createElement("select");
          filter.setAttribute("aria-label", "Schedule status");
          for (const [value, text] of [["all", "All games"], ["upcoming", "Upcoming and live"], ["completed", "Completed"]]) {
            const option = element("option", "", text);
            option.value = value;
            filter.append(option);
          }
          const results = element("div", "nba-schedule");
          const played = events.filter((event) => event.competitions?.[0]?.status?.type?.state === "post");
          const summary = element("div", "nba-schedule-summary");
          for (const [label, games] of [["Record", played], ["Home", played.filter((event) => gameOutcome(event).home)],
            ["Away", played.filter((event) => !gameOutcome(event).home)], ["Last 10", played.slice(-10)]]) {
            const chip = element("div", "nba-schedule-chip");
            chip.append(element("strong", "", recordOf(games)), element("small", "", label));
            summary.append(chip);
          }
          function draw() {
            const matching = events.filter((event) => {
              const state = event.competitions?.[0]?.status?.type?.state;
              return (!month.value || event.date?.startsWith(month.value)) &&
                (filter.value === "all" || (filter.value === "completed" ? state === "post" : state === "pre" || state === "in"));
            });
            results.replaceChildren();
            if (!matching.length) {
              empty(results, "No games match these filters.");
              return;
            }
            const byMonth = new Map();
            for (const event of matching) {
              const key = event.date?.slice(0, 7) || "";
              if (!byMonth.has(key)) byMonth.set(key, []);
              byMonth.get(key).push(event);
            }
            for (const [key, games] of byMonth) {
              const group = element("section", "nba-schedule-month");
              const head = element("header");
              head.append(element("h4", "", key ? new Date(`${key}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "Date unavailable"));
              const record = recordOf(games);
              if (record !== "—") head.append(element("span", "", record));
              group.append(head, gameList(games));
              results.append(group);
            }
          }
          month.addEventListener("change", draw);
          filter.addEventListener("change", draw);
          filters.append(month, filter);
          box.append(summary, filters, results);
          draw();
          panel.replaceChildren(box);
          return;
        }
        const columns = element("div", "nba-team-hub-overview");
        const next = section("Upcoming games");
        const upcoming = events.filter((event) => {
          const state = event.competitions?.[0]?.status?.type?.state;
          return state === "in" || (state === "pre" && Date.parse(event.date) >= Date.now());
        }).slice(0, 5);
        if (upcoming.length) next.append(gameList(upcoming));
        else empty(next, "No upcoming games are available.");
        const recent = section("Recent results");
        const completed = events.filter((event) => event.competitions?.[0]?.status?.type?.state === "post").slice(-5).reverse();
        if (completed.length) recent.append(gameList(completed));
        else empty(recent, "No recent results are available.");
        const position = section("Conference standings");
        const seedFor = (entry) => {
          const value = entry.stats?.find((stat) => stat.name === "playoffSeed")?.value;
          return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
        };
        const ordered = [...conference.standings.entries].sort((a, b) => {
          const seedA = seedFor(a), seedB = seedFor(b);
          if (seedA != null && seedB != null) return seedA - seedB;
          if (seedA != null || seedB != null) return seedA != null ? -1 : 1;
          const pct = (entry) => {
            const value = entry.stats?.find((stat) => stat.name === "winPercent")?.value;
            return typeof value === "number" && Number.isFinite(value) ? value : -1;
          };
          return pct(b) - pct(a) || (a.team?.displayName || "").localeCompare(b.team?.displayName || "");
        });
        empty(position, `${conference.name} · ESPN standings${ordered.some((entry) => seedFor(entry) == null) ? "; unranked teams follow by win percentage." : "."}`);
        const table = element("table", "nba-team-conference-table");
        const head = document.createElement("thead");
        const header = document.createElement("tr");
        for (const [label, description] of [["#", "Conference position"], ["Team", "Team"], ["W", "Wins"], ["L", "Losses"]]) {
          const cell = element("th", "", label);
          cell.scope = "col";
          cell.title = description;
          header.append(cell);
        }
        head.append(header);
        const body = document.createElement("tbody");
        for (const entry of ordered) {
          const stats = standingsStats(entry);
          const selected = String(entry.team?.id) === id;
          const row = element("tr", selected ? "nba-team-conference-current" : "");
          const teamCell = document.createElement("th");
          teamCell.scope = "row";
          const link = nbaTeamLink(entry.team, entry.team?.displayName || entry.team?.abbreviation || "Team", "nba-team-conference-link");
          link.setAttribute("aria-label", `${entry.team?.displayName || "Team"}${selected ? " (current team)" : ""}`);
          if (selected && link.tagName === "A") link.setAttribute("aria-current", "page");
          const logoUrl = entry.team?.logos?.[0]?.href || entry.team?.logo;
          if (logoUrl) {
            const logo = document.createElement("img");
            logo.src = logoUrl;
            logo.alt = "";
            logo.loading = "lazy";
            logo.addEventListener("error", () => logo.remove(), { once: true });
            link.prepend(logo);
          }
          teamCell.append(link);
          row.append(element("td", "", seedFor(entry) ?? "—"), teamCell,
            element("td", "", stats.get("wins") ?? "—"), element("td", "", stats.get("losses") ?? "—"));
          body.append(row);
        }
        table.append(head, body);
        position.append(table);
        const full = element("a", "", "View conference standings");
        full.href = "#sports-standings";
        position.append(full);
        const injuries = section("Injury report");
        empty(injuries, "Loading roster injury information…");
        const matchup = section("Next opponent");
        empty(matchup, "Loading matchup information…");
        const headlines = section("Team news");
        empty(headlines, "Loading team news…");
        columns.append(next, recent, position, performanceChart([...completed].reverse()), injuries, matchup, headlines);
        panel.replaceChildren(columns);
        api(`/teams/${id}/roster`).then((roster) => {
          if (current !== tabRequest || signal.aborted) return;
          if (!Array.isArray(roster.athletes)) throw new TypeError("Roster injury data is incomplete.");
          const players = roster.athletes.flatMap((item) => Array.isArray(item.items) ? item.items : [item]);
          const reports = players.flatMap((athlete) => (athlete.injuries || []).filter((injury) => injury.status).map((injury) => ({ athlete, injury })));
          injuries.replaceChildren(element("h3", "", "Injury report"));
          if (!reports.length) empty(injuries, "No injury reports are available in the team roster feed.");
          else {
            const list = element("ul", "nba-team-hub-roster");
            reports.forEach(({ athlete }) => list.append(playerCard(athlete)));
            injuries.append(list);
          }
        }).catch((error) => {
          if (signal.aborted || current !== tabRequest) return;
          console.error("Could not load team injuries.", error);
          injuries.replaceChildren(element("h3", "", "Injury report"), element("p", "nba-team-hub-note", "Injury information is unavailable."));
        });
        const opponent = upcoming[0]?.competitions?.[0]?.competitors?.find((item) => String(item.team?.id) !== id);
        if (!opponent?.team?.id) {
          matchup.replaceChildren(element("h3", "", "Next opponent"), element("p", "nba-team-hub-note", "No upcoming opponent is available."));
        } else {
          matchup.replaceChildren(element("h3", "", "Next opponent"));
          const teamLink = nbaTeamLink(opponent.team, opponent.team.displayName, "nba-team-matchup-team");
          const logoUrl = opponent.team.logos?.[0]?.href || opponent.team.logo;
          if (logoUrl) {
            const logo = document.createElement("img");
            logo.src = logoUrl;
            logo.alt = "";
            logo.addEventListener("error", () => logo.remove(), { once: true });
            teamLink.prepend(logo);
          }
          const featured = element("div");
          empty(featured, "Loading opponent's scoring leader…");
          const comparison = element("div");
          empty(comparison, "Loading matchup statistics…");
          matchup.append(teamLink, featured, comparison);
          api(`/summary?event=${encodeURIComponent(upcoming[0].id)}`).then((summary) => {
            if (current !== tabRequest || signal.aborted) return;
            if (!Array.isArray(summary.leaders)) throw new TypeError("Game leaders are unavailable.");
            const leaders = summary.leaders.find((item) => String(item.team?.id) === String(opponent.team.id))?.leaders;
            const category = leaders?.find((item) => item.name === "pointsPerGame" && item.leaders?.[0]?.athlete) ||
              leaders?.find((item) => item.name === "points" && item.leaders?.[0]?.athlete);
            const leader = category?.leaders?.[0];
            const athlete = leader?.athlete;
            featured.replaceChildren();
            if (!athlete?.id || !(athlete.displayName || athlete.fullName)) {
              empty(featured, "Opponent scoring leader is unavailable.");
              return;
            }
            const player = element("div", "nba-team-matchup-player");
            const copy = element("div");
            const name = element("button", "nba-team-hub-player-link", athlete.displayName || athlete.fullName);
            name.type = "button";
            name.addEventListener("click", () => openPlayerProfile(String(athlete.id)));
            copy.append(element("small", "", category.name === "pointsPerGame" ? "Scoring leader · season" : "Scoring leader · game"), name);
            if (leader.displayValue) copy.append(element("small", "", `${leader.displayValue} ${category.name === "pointsPerGame" ? "PPG" : "points"}`));
            player.append(createPlayerPortrait(athlete, athlete.position?.abbreviation || "NBA"), copy);
            featured.append(player);
          }).catch((error) => {
            if (signal.aborted || current !== tabRequest) return;
            console.error("Could not load opponent scoring leader.", error);
            featured.replaceChildren(element("p", "nba-team-hub-note", "Opponent scoring leader is unavailable."));
          });
          Promise.all([
            api(`/teams/${id}/statistics?season=${encodeURIComponent(season)}&seasontype=2`),
            api(`/teams/${encodeURIComponent(opponent.team.id)}/statistics?season=${encodeURIComponent(season)}&seasontype=2`)
          ]).then(([own, other]) => {
            if (current !== tabRequest || signal.aborted) return;
            if ([own, other].some((item) => item.season?.year !== season || item.season?.type !== 2 || !Array.isArray(item.results?.stats?.categories))) throw new TypeError("Matchup statistics are incomplete.");
            const ownStats = statsMap(own), otherStats = statsMap(other);
            comparison.replaceChildren(element("p", "nba-team-hub-note", "Regular-season comparison"));
            const list = element("dl", "nba-team-hub-stats");
            for (const [title, key] of [["Points/game", "avgPoints"], ["Rebounds/game", "avgRebounds"], ["3-point %", "threePointFieldGoalPct"]]) {
              list.append(element("dt", "", title), element("dd", "", `${ownStats.get(key)?.displayValue ?? "—"} / ${otherStats.get(key)?.displayValue ?? "—"}`));
            }
            comparison.append(list);
            empty(comparison, "Team / opponent. Comparisons are not predictions; ratings and pace are unavailable.");
          }).catch((error) => {
            if (signal.aborted || current !== tabRequest) return;
            console.error("Could not load next opponent comparison.", error);
            comparison.replaceChildren(element("p", "nba-team-hub-note", "Matchup statistics are unavailable."));
          });
        }
        api(`/news?team=${id}`).then((news) => {
          if (current !== tabRequest || signal.aborted) return;
          if (!Array.isArray(news.articles)) throw new TypeError("Team news is incomplete.");
          headlines.replaceChildren(element("h3", "", "Team news"));
          const list = renderNews(news.articles.slice(0, 3));
          if (list.children.length) headlines.append(list);
          else empty(headlines, "No team news is currently available.");
        }).catch((error) => {
          if (signal.aborted || current !== tabRequest) return;
          console.error("Could not load team news.", error);
          headlines.replaceChildren(element("h3", "", "Team news"), element("p", "nba-team-hub-note", "Team news is unavailable."));
        });
      } else if (name === "history") {
        const [data, team, sportsLogos] = await Promise.all([nbaTeamHistory(), api(`/teams/${id}`).catch(() => null), nbaSportsLogos()]);
        if (current !== tabRequest || signal.aborted) return;
        panel.replaceChildren(...[nbaTeamCurrentLogos(team?.team), nbaSportsLogosView(sportsLogos, slug), nbaTeamUniformGallery(data?.teams?.[slug]),
          nbaTeamCommonsLogos(data?.teams?.[slug]), nbaTeamHistoryView(data?.teams?.[slug])].filter(Boolean));
        return;
      } else if (name === "roster" || name === "depth") {
        const data = await api(`/teams/${id}/roster`);
        if (!Array.isArray(data.athletes)) throw new TypeError("Roster data is incomplete.");
        if (current !== tabRequest || signal.aborted) return;
        const box = section(name === "roster" ? "Current roster" : "Depth chart");
        const athletes = data.athletes.flatMap((item) => Array.isArray(item.items) ? item.items : [item]).filter((item) => item?.displayName);
        if (!athletes.length) empty(box, "Roster information is unavailable.");
        else if (name === "depth") {
          depthChart(box, athletes, () => current === tabRequest);
        } else {
          const sort = document.createElement("select");
          sort.setAttribute("aria-label", "Sort roster");
          for (const [value, text] of [["name", "Name"], ["position", "Position"], ["MIN", "Minutes per game"], ["PTS", "Points per game"], ["REB", "Rebounds per game"], ["AST", "Assists per game"]]) {
            const option = element("option", "", text);
            option.value = value;
            sort.append(option);
          }
          const status = element("p", "nba-team-hub-note", "Loading player season averages…");
          status.setAttribute("role", "status");
          const list = element("ul", "nba-roster-grid");
          let averages = new Map();
          let loaded = false;
          function draw() {
            const key = sort.value;
            const sorted = [...athletes].sort((a, b) => {
              if (key === "name" || key === "position") {
                const left = key === "name" ? a.displayName : a.position?.displayName || "";
                const right = key === "name" ? b.displayName : b.position?.displayName || "";
                return left.localeCompare(right) || a.displayName.localeCompare(b.displayName);
              }
              const left = Number.parseFloat(averages.get(String(a.id))?.get(key));
              const right = Number.parseFloat(averages.get(String(b.id))?.get(key));
              if (!Number.isFinite(left) || !Number.isFinite(right)) return !Number.isFinite(left) && !Number.isFinite(right) ? a.displayName.localeCompare(b.displayName) : !Number.isFinite(left) ? 1 : -1;
              return right - left || a.displayName.localeCompare(b.displayName);
            });
            list.replaceChildren(...sorted.map((athlete) => rosterCard(athlete, averages.get(String(athlete.id)) || (loaded ? new Map() : null))));
          }
          sort.addEventListener("change", draw);
          box.append(sort, status, list);
          draw();
          loadRosterAverages(athletes, () => current === tabRequest, (values, failed) => {
            if (current !== tabRequest || !box.isConnected) return;
            averages = values;
            loaded = true;
            status.textContent = failed ? `Season averages unavailable for ${failed} player${failed === 1 ? "" : "s"}.` : `Regular-season averages for ${season}; dashes indicate unavailable data.`;
            draw();
          });
        }
        panel.replaceChildren(box);
      } else if (name === "stats") {
        const data = await api(`/teams/${id}/statistics?season=${encodeURIComponent(season)}&seasontype=2`);
        if (data.season?.year !== season || data.season?.type !== 2 || !Array.isArray(data.results?.stats?.categories)) throw new TypeError("Team season statistics are unavailable.");
        if (current !== tabRequest || signal.aborted) return;
        const headline = root.querySelector(".nba-team-hub-metrics");
        if (headline?.dataset.state === "error") loadHeroStats(headline);
        const stats = statsMap(data);
        const box = section(`${data.season.displayName || season} regular-season team statistics`);
        const view = document.createElement("select");
        view.setAttribute("aria-label", "Team statistics view");
        for (const [value, text] of [["standard", "Traditional"], ["advanced", "Advanced"]]) {
          const option = element("option", "", text);
          option.value = value;
          view.append(option);
        }
        const period = document.createElement("select");
        period.setAttribute("aria-label", "Statistics period");
        for (const [value, text] of [["season", "Full regular season"], ["last5", "Last 5 games"], ["last10", "Last 10 games"], ["last15", "Last 15 games"],
          ["last20", "Last 20 games"], ["home", "Home"], ["away", "Away"]]) {
          const option = element("option", "", text);
          option.value = value;
          period.append(option);
        }
        // Splits are totalled from each game's box score (fetched once, then cached for the visit).
        const scheduleEvents = api(`/teams/${id}/schedule`).then((schedule) => (schedule.events || [])
          .filter((event) => event.competitions?.[0]?.status?.type?.state === "post" && (event.seasonType?.type ?? 2) === 2)
          .sort((a, b) => Date.parse(a.date) - Date.parse(b.date)));
        let split = null;
        const controls = element("div", "nba-team-hub-filters");
        controls.append(view, period);
        const list = element("dl", "nba-team-hub-stats");
        const note = element("p", "nba-team-hub-note");
        function drawSplit() {
          list.replaceChildren();
          const t = split.totals, o = split.opponent, g = split.games;
          const per = (value) => (value / g).toFixed(1);
          const pct = (made, attempted) => attempted > 0 ? `${(100 * made / attempted).toFixed(1)}%` : "—";
          const possessions = (side) => side.fga - side.oreb + side.tov + 0.44 * side.fta;
          const poss = (possessions(t) + possessions(o)) / 2;
          const rating = (points) => poss > 0 ? (100 * points / poss).toFixed(1) : "—";
          const net = poss > 0 ? 100 * (t.pts - o.pts) / poss : null;
          const rows = view.value === "advanced" ? [
            ["Offensive rating", rating(t.pts)], ["Defensive rating", rating(o.pts)], ["Net rating", net == null ? "—" : `${net > 0 ? "+" : ""}${net.toFixed(1)}`],
            ["Pace", (poss / g).toFixed(1)], ["Effective FG%", pct(t.fgm + 0.5 * t.tpm, t.fga)], ["True shooting %", pct(t.pts, 2 * (t.fga + 0.44 * t.fta))],
            ["Turnover %", pct(t.tov, t.fga + 0.44 * t.fta + t.tov)], ["Offensive rebound %", pct(t.oreb, t.oreb + o.dreb)],
            ["Free throw rate", t.fga > 0 ? (t.fta / t.fga).toFixed(3) : "—"]
          ] : [
            ["Points per game", per(t.pts)], ["Opponent points per game", per(o.pts)], ["Rebounds per game", per(t.reb)], ["Assists per game", per(t.ast)],
            ["Steals per game", per(t.stl)], ["Blocks per game", per(t.blk)], ["Field goal %", pct(t.fgm, t.fga)], ["3-point %", pct(t.tpm, t.tpa)],
            ["Free throw %", pct(t.ftm, t.fta)]
          ];
          for (const [label, value] of rows) list.append(element("dt", "", label), element("dd", "", value));
          const first = new Date(split.first), last = new Date(split.last);
          const range = [first, last].map((date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" })).join(" – ");
          note.textContent = `${split.label}: totalled from ESPN box scores of ${g} game${g === 1 ? "" : "s"} (${range}), record ${split.record}.${split.missing ? ` ${split.missing} box score${split.missing === 1 ? " was" : "s were"} unavailable.` : ""}` +
            (view.value === "advanced" ? " Possessions ≈ FGA − OREB + TOV + 0.44 × FTA, averaged for both teams." : "");
        }

        async function loadSplit() {
          const choice = period.value;
          if (choice === "season") {
            split = null;
            draw();
            return;
          }
          const label = period.selectedOptions[0].textContent;
          note.textContent = `Loading box scores for ${label.toLowerCase()}…`;
          list.replaceChildren();
          try {
            const played = await scheduleEvents;
            const games = choice.startsWith("last") ? played.slice(-Number(choice.slice(4)))
              : played.filter((event) => gameOutcome(event).home === (choice === "home"));
            if (!games.length) throw new TypeError("No completed games for this split yet.");
            const boxes = await Promise.all(games.map((event) => gameBox(event).catch((error) => { console.warn("Box score unavailable.", event.id, error); return null; })));
            if (period.value !== choice || current !== tabRequest || signal.aborted) return;
            const usable = boxes.filter(Boolean);
            if (!usable.length) throw new TypeError("Box scores are unavailable.");
            const sum = (side) => usable.reduce((total, box) => {
              for (const [key, value] of Object.entries(box[side])) total[key] = (total[key] || 0) + value;
              return total;
            }, {});
            split = { label, games: usable.length, totals: sum("own"), opponent: sum("opponent"), missing: boxes.length - usable.length,
              first: usable[0].date, last: usable.at(-1).date, record: recordOf(games.filter((_, index) => boxes[index])) };
            drawSplit();
          } catch (error) {
            if (signal.aborted) return;
            console.error("Could not load the team split.", error);
            note.textContent = `${label} statistics are unavailable right now (${error.message || "request failed"}).`;
          }
        }

        function draw() {
          if (split) {
            drawSplit();
            return;
          }
          list.replaceChildren();
          const number = (key) => {
            const value = stats.get(key)?.value;
            return typeof value === "number" && Number.isFinite(value) ? value : null;
          };
          const fgm = number("fieldGoalsMade"), fga = number("fieldGoalsAttempted");
          const threes = number("threePointFieldGoalsMade"), fta = number("freeThrowsAttempted");
          const points = number("points"), turnovers = number("turnovers");
          const percentage = (numerator, denominator) => numerator != null && denominator > 0 ? `${(100 * numerator / denominator).toFixed(1)}%` : "—";
          const advanced = [
            ["Offensive rating", ratingText(teamRatings(stats, teamEntry)?.offensive)], ["Defensive rating", ratingText(teamRatings(stats, teamEntry)?.defensive)],
            ["Net rating", ratingText(teamRatings(stats, teamEntry)?.net, true)], ["Pace", ratingText(teamRatings(stats, teamEntry)?.pace)],
            ["Effective FG%", fgm != null && threes != null ? percentage(fgm + 0.5 * threes, fga) : "—"],
            ["True shooting %", points != null && fga != null && fta != null ? percentage(points, 2 * (fga + 0.44 * fta)) : "—"],
            ["Turnover %", turnovers != null && fga != null && fta != null ? percentage(turnovers, fga + 0.44 * fta + turnovers) : "—"],
            ["Offensive rebound %", "—"], ["Free throw rate", fta != null && fga > 0 ? (fta / fga).toFixed(3) : "—"]
          ];
          const standard = [
            ["Points per game", stats.get("avgPoints")?.displayValue], ["Opponent points per game", standingsStats(teamEntry).get("avgPointsAgainst")],
            ["Rebounds per game", stats.get("avgRebounds")?.displayValue], ["Assists per game", stats.get("avgAssists")?.displayValue],
            ["Steals per game", stats.get("avgSteals")?.displayValue], ["Blocks per game", stats.get("avgBlocks")?.displayValue],
            ["Field goal %", stats.get("fieldGoalPct")?.displayValue], ["3-point %", stats.get("threePointFieldGoalPct")?.displayValue],
            ["Free throw %", stats.get("freeThrowPct")?.displayValue]
          ];
          for (const [label, value] of view.value === "advanced" ? advanced : standard) {
            list.append(element("dt", "", label), element("dd", "", value ?? "—"));
          }
          note.textContent = view.value === "advanced"
            ? "Calculated from ESPN season totals: eFG% = (FGM + 0.5 × 3PM) / FGA; TS% = points / (2 × (FGA + 0.44 × FTA)); turnover % = turnovers / (FGA + 0.44 × FTA + turnovers); free throw rate = FTA / FGA. Possessions ≈ FGA − OREB + TOV + 0.44 × FTA; offensive and defensive ratings are points scored and allowed per 100 possessions (treating the opponent's possessions as equal), net rating is the difference and pace is possessions per game, so they can differ slightly from NBA.com. Offensive rebound % needs opponent rebounds, so it shows for the game splits in the period menu."
            : "Regular-season averages from ESPN. Pick a period above for last-N-games, home or away splits.";
        }
        view.addEventListener("change", draw);
        period.addEventListener("change", loadSplit);
        box.append(controls, list, note);
        draw();
        panel.replaceChildren(box);
      } else if (name === "news") {
        const data = await api(`/news?team=${id}`).catch(() => ({ articles: [] }));
        if (current !== tabRequest || signal.aborted) return;
        const box = section("Team news");
        if (typeof teamNewsView === "function") box.append(await teamNewsView("nba", id, data.articles || []));
        else {
          const list = renderNews(data.articles || []);
          if (list.children.length) box.append(list);
          else empty(box, "No team news is currently available.");
        }
        if (current !== tabRequest || signal.aborted) return;
        panel.replaceChildren(box);
      }
    } catch (error) {
      if (signal.aborted || current !== tabRequest) return;
      console.error(`Could not load NBA team ${name}.`, error);
      const box = section("Data unavailable");
      empty(box, `Could not load ${name}. Check your connection and try again.`);
      const retry = element("button", "secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => renderTab(panel, name));
      box.append(retry);
      panel.replaceChildren(box);
    }
  }

  function renderNews(articles) {
    const list = element("ul", "nba-team-hub-list");
    for (const article of articles) {
      let url;
      try { url = new URL(article.links?.web?.href); } catch { continue; }
      if (url.protocol !== "https:" || !(url.hostname === "espn.com" || url.hostname.endsWith(".espn.com")) || !article.headline) continue;
      const item = element("li");
      const link = element("a", "sports-news-link", article.headline);
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const image = article.images?.[0]?.url;
      if (image && /^https:\/\/[^/]+/i.test(image)) {
        const img = document.createElement("img");
        img.src = image;
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener("error", () => img.remove(), { once: true });
        link.prepend(img);
      }
      item.append(link);
      if (article.published) {
        const date = new Date(article.published);
        if (!Number.isNaN(date.getTime())) item.append(element("small", "", `ESPN · ${date.toLocaleDateString()}`));
      }
      list.append(item);
    }
    return list;
  }

  // Depth chart: guards, forwards and centers side by side, each ranked by minutes per game this season
  // (an estimate of the rotation; ESPN doesn't publish an official NBA depth chart). Injured players sit at the bottom.
  function depthChart(box, athletes, isActive) {
    const columns = [["Guards", "G"], ["Forwards", "F"], ["Centers", "C"]];
    const columnOf = (athlete) => {
      const code = String(athlete.position?.abbreviation || athlete.position?.displayName || "").toUpperCase();
      if (code.startsWith("C") || code === "CENTER") return "C";
      if (code.includes("F")) return "F";
      if (code.includes("G")) return "G";
      return "F";
    };
    const out = (athlete) => (athlete.injuries || []).some((injury) => /out/i.test(injury.status || ""));
    const note = element("p", "nba-team-hub-note", "Ranked by minutes per game this season. Positions are ESPN roster designations, not an official depth chart.");
    note.setAttribute("role", "status");
    const board = element("div", "nba-depth");
    box.append(note, board);
    let averages = new Map();
    const minutes = (athlete) => Number.parseFloat(averages.get(String(athlete.id))?.get("MIN"));
    function draw() {
      board.replaceChildren(...columns.map(([label, code]) => {
        const players = athletes.filter((athlete) => columnOf(athlete) === code).sort((a, b) => {
          if (out(a) !== out(b)) return out(a) ? 1 : -1;
          const left = minutes(a);
          const right = minutes(b);
          if (Number.isFinite(left) || Number.isFinite(right)) return (Number.isFinite(right) ? right : -1) - (Number.isFinite(left) ? left : -1);
          return a.displayName.localeCompare(b.displayName);
        });
        const column = element("section", "nba-depth-column");
        const head = element("header", "nba-depth-head");
        head.append(element("h4", "", label), element("span", "", String(players.length)));
        const list = element("ol", "nba-depth-list");
        players.forEach((athlete, index) => list.append(depthRow(athlete, index + 1, averages.get(String(athlete.id)), out(athlete))));
        if (!players.length) list.append(element("li", "nba-team-hub-note", "No players listed."));
        column.append(head, list);
        return column;
      }));
    }
    draw();
    loadRosterAverages(athletes, isActive, (values, failed) => {
      if (!isActive() || !box.isConnected) return;
      averages = values;
      if (failed) note.textContent = `Ranked by minutes per game this season (unavailable for ${failed} player${failed === 1 ? "" : "s"}). Positions are ESPN roster designations, not an official depth chart.`;
      draw();
    });
  }

  function depthRow(athlete, rank, averages, isOut) {
    const row = element("li", `nba-depth-player${isOut ? " is-out" : ""}${rank === 1 && !isOut ? " is-first" : ""}`);
    row.append(element("span", "nba-depth-rank", isOut ? "–" : String(rank)));
    row.append(createPlayerPortrait(athlete, athlete.position?.abbreviation || "NBA"));
    const info = element("div", "nba-depth-info");
    const name = athlete.id ? element("button", "nba-depth-name", athlete.displayName) : element("strong", "nba-depth-name", athlete.displayName);
    if (athlete.id) {
      name.type = "button";
      name.addEventListener("click", () => openPlayerProfile(String(athlete.id)));
    }
    info.append(name, element("small", "", [athlete.jersey ? `#${athlete.jersey}` : "", athlete.position?.abbreviation, athlete.displayHeight, athlete.age ? `Age ${athlete.age}` : ""].filter(Boolean).join(" · ")));
    const stats = averages ? [["MIN", "min"], ["PTS", "pts"], ["REB", "reb"], ["AST", "ast"]].map(([key, unit]) => averages.get(key) != null ? `${averages.get(key)} ${unit}` : "").filter(Boolean) : [];
    if (stats.length) info.append(element("small", "nba-depth-stats", stats.join(" · ")));
    row.append(info);
    const injury = (athlete.injuries || []).find((item) => item.status);
    if (injury) {
      const chip = element("span", `nba-depth-injury${/out/i.test(injury.status) ? " is-out" : ""}`, injury.status);
      const updated = injury.date ? new Date(injury.date) : null;
      if (updated && !Number.isNaN(updated.getTime())) chip.title = `Updated ${updated.toLocaleDateString()}`;
      row.append(chip);
    }
    return row;
  }

  // Roster card: headshot, name and bio line, injury tag, and season averages as three stat boxes.
  function rosterCard(athlete, averages) {
    const injury = (athlete.injuries || []).find((item) => item.status);
    const isOut = injury && /out/i.test(injury.status);
    const card = element("li", `nba-roster-card${isOut ? " is-out" : ""}`);
    const top = element("div", "nba-roster-top");
    top.append(createPlayerPortrait(athlete, athlete.position?.abbreviation || "NBA"));
    const info = element("div", "nba-roster-info");
    const name = athlete.id ? element("button", "nba-depth-name", athlete.displayName) : element("strong", "nba-depth-name", athlete.displayName);
    if (athlete.id) {
      name.type = "button";
      name.addEventListener("click", () => openPlayerProfile(String(athlete.id)));
    }
    info.append(name, element("small", "", [athlete.jersey ? `#${athlete.jersey}` : "", athlete.position?.abbreviation || athlete.position?.displayName,
      athlete.displayHeight, athlete.age ? `Age ${athlete.age}` : ""].filter(Boolean).join(" · ")));
    top.append(info);
    if (injury) {
      const chip = element("span", `nba-depth-injury${isOut ? " is-out" : ""}`, injury.status);
      const updated = injury.date ? new Date(injury.date) : null;
      if (updated && !Number.isNaN(updated.getTime())) chip.title = `Updated ${updated.toLocaleDateString()}`;
      top.append(chip);
    }
    card.append(top);
    const stats = element("div", "nba-roster-stats");
    for (const [key, label] of [["PTS", "PPG"], ["REB", "RPG"], ["AST", "APG"]]) {
      const box = element("div");
      box.append(element("strong", "", averages ? averages.get(key) ?? "—" : "…"), element("small", "", label));
      stats.append(box);
    }
    card.append(stats);
    return card;
  }

  function playerCard(athlete, averages) {
    const card = element("li", "nba-team-hub-player");
    const portrait = createPlayerPortrait(athlete, athlete.position?.abbreviation || "NBA");
    const info = element("span");
    const title = athlete.id ? element("button", "nba-team-hub-player-link", athlete.displayName) : element("strong", "", athlete.displayName);
    if (athlete.id) {
      title.type = "button";
      title.addEventListener("click", () => openPlayerProfile(String(athlete.id)));
    }
    info.append(title, element("small", "", [
      athlete.jersey ? `#${athlete.jersey}` : "", athlete.position?.displayName,
      athlete.displayHeight, athlete.age ? `${athlete.age} years` : ""
    ].filter(Boolean).join(" · ")));
    if (averages) info.append(element("small", "", `PPG ${averages.get("PTS") ?? "—"} · RPG ${averages.get("REB") ?? "—"} · APG ${averages.get("AST") ?? "—"}`));
    for (const injury of athlete.injuries || []) {
      if (injury.status) {
        const updated = injury.date ? new Date(injury.date) : null;
        const when = updated && !Number.isNaN(updated.getTime()) ? ` · Updated ${updated.toLocaleDateString()}` : "";
        info.append(element("small", "", `Injury: ${injury.status}${when}`));
      }
    }
    card.append(portrait, info);
    return card;
  }

  async function load() {
    try {
      const [standings, teamData] = await Promise.all([
        nbaHubFetch(standingsUrl, signal),
        api(`/teams/${id}/roster`).catch((error) => {
          if (signal.aborted) throw error;
          console.error("Could not load team identity details.", error);
          return null;
        })
      ]);
      if (!Array.isArray(standings.children)) throw new TypeError("NBA standings are incomplete.");
      conference = standings.children.find((group) => group.standings?.entries?.some((entry) => String(entry.team?.id) === id));
      teamEntry = conference?.standings?.entries?.find((entry) => String(entry.team?.id) === id);
      season = standings.season?.year;
      if (!teamEntry || !Number.isInteger(season)) throw new TypeError("Team standings or season are unavailable.");
      if (signal.aborted) return;
      const tablist = element("div", "nba-team-hub-tabs");
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Team page sections");
      const panel = element("div", "nba-team-hub-panel");
      panel.setAttribute("role", "tabpanel");
      panel.id = "nba-team-hub-panel";
      const metrics = element("div", "nba-team-hub-metrics");
      metrics.append(element("p", "nba-team-hub-note", "Loading team season statistics…"));
      function selectTab(name) {
        activeTab = name;
        for (const button of tablist.querySelectorAll("button")) {
          const selected = button.dataset.tab === name;
          button.setAttribute("aria-selected", String(selected));
          button.tabIndex = selected ? 0 : -1;
        }
        panel.setAttribute("aria-labelledby", `nba-team-tab-${name}`);
        renderTab(panel, name);
      }
      tabs.forEach(([name, text], index) => {
        const button = element("button", "secondary", text);
        button.type = "button";
        button.id = `nba-team-tab-${name}`;
        button.dataset.tab = name;
        button.setAttribute("role", "tab");
        button.setAttribute("aria-controls", panel.id);
        button.addEventListener("click", () => selectTab(name));
        button.addEventListener("keydown", (event) => {
          if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
            (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
          selectTab(tabs[next][0]);
          tablist.querySelectorAll("button")[next].focus();
        });
        tablist.append(button);
      });
      content.replaceChildren(addHero(teamData || {}), metrics, tablist, panel);
      if (!teamData) content.insertBefore(element("p", "nba-team-hub-note", "Team colors and division details are unavailable; roster data can be retried in its tab."), metrics);
      loadHeroStats(metrics);
      selectTab(activeTab);
    } catch (error) {
      if (signal.aborted) return;
      console.error("Could not load NBA team page.", error);
      const message = element("div", "nba-data-state error");
      message.append(element("p", "", "Could not load team information. Check your connection and try again."));
      const retry = element("button", "secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", load);
      message.append(retry);
      content.replaceChildren(message);
    }
  }
  load();
  return root;
}
