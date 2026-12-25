// One Guide visit owns its requests and timers. The schedule, widgets and cards
// share results. Missing feeds never prevent the other channels from rendering.
let guideVisit;
let guidePrevious = 0;
let guideOpened = false;
const guideBoardCache = new Map();
function guideBoard(sport, day) {
  const league = sportsLeague(sport);
  const key = sport + day;
  const old = guideBoardCache.get(key);
  if (old && Date.now() - old.at < 55000) return old.promise;
  const query = new URLSearchParams({ dates: day.replaceAll("-", "") });
  if (league.groups) query.set("groups", league.groups);
  const promise = thisWeekJson(`https://site.api.espn.com/apis/site/v2/sports/${league.path}/scoreboard?${query}`, AbortSignal.timeout(8500))
    .then(data => (data.events || []).map(event => ({ sport, league, event, competitors: event.competitions?.[0]?.competitors || [] })));
  guideBoardCache.set(key, { at: Date.now(), promise });
  return promise;
}

function guideGameHref(sport, day, id) {
  return `#sports/${sport}/games/${day}/${id}`;
}
function guideWhen(day, time) {
  return [thisWeekDayLabel(day, homeDay(new Date())), thisWeekTime(time)].filter(Boolean).join(" · ");
}
function guideClock(date) {
  return new Date(date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function guideVoteKey(vote) {
  return encodeURIComponent(String(vote.url || [vote.chamber, vote.date, vote.question].join("-")));
}
function guideItem(label, title, note, href, extra = {}) {
  return { label, title, note, href, ...extra };
}

function guideGames(boards, follows, day, hidden = false) {
  const list = [];
  for (const { sport, league, event, competitors } of boards) {
    const game = event.competitions?.[0];
    const type = game?.status?.type || event.status?.type;
    if (!type || !["pre", "in", "post"].includes(type.state) || !/^\d+$/.test(event.id) ||
        /postpon|cancel|suspend|delay/i.test([type.name, type.description, type.shortDetail].join(" "))) continue;
    const teams = ["away", "home"].map(side => competitors.find(c => c.homeAway === side));
    if (teams.some(c => !c?.team) || !Number.isFinite(Date.parse(event.date))) continue;
    const mine = teams.some(c => follows.some(t => (t.sport || "nba") === sport && String(t.id) === String(c.team.id)));
    const records = teams.map(c => c.records?.find(r => r.type === "total")?.summary || c.records?.[0]?.summary || "");
    const rates = records.map(s => {
      const [w, l, d = 0] = s.split("-").map(Number);
      return w + l + d > 0 ? (w + d / 2) / (w + l + d) : .5;
    });
    const post = type.state === "post", live = type.state === "in";
    const playoff = event.season?.type === 3 || /playoff|finals|championship/i.test(event.season?.slug || "");
    const margin = Math.abs(Number(teams[0].score) - Number(teams[1].score));
    const competitive = live && !hidden && Number.isFinite(margin) ? 1 / (1 + margin / (league.soccer || sport === "nhl" ? 1 : 5)) : 1 - Math.abs(rates[0] - rates[1]);
    const national = game.broadcasts?.some(b => b.market === "national");
    const rank = (live ? 120 : post ? -120 : 0) + 30 * mine + 12.5 * (rates[0] + rates[1]) + 20 * playoff + 15 * competitive + (national ? 10 : 0);
    const start = Date.parse(event.date);
    const title = teams.map(c => [c.team.shortDisplayName || c.team.abbreviation || c.team.displayName, !hidden && (live || post) ? c.score : ""].filter(x => x !== "" && x != null).join(" ")).join(" @ ");
    const detail = live || post ? (hidden ? (live ? "Live" : "Final") : type.shortDetail || type.description) : guideClock(start);
    const note = [league.label, detail, mine ? "Following" : playoff ? "Postseason" : "", game.broadcasts?.[0]?.names?.[0]].filter(Boolean).join(" · ");
    const leaders = teams.flatMap(t => t.leaders || []).flatMap(l => l.leaders || []);
    const leader = !hidden && (live || post) && leaders.find(l => l.athlete?.displayName && l.displayValue);
    list.push(guideItem(live ? "Live now" : post ? "Final" : "Game of the day", title, note, guideGameHref(sport, day, event.id),
      { rank, start, live, post, mine, teams, sport, id: String(event.id), records, leader, image: teams[0].team.logo, second: teams[1].team.logo }));
  }
  return list.sort((a, b) => b.rank - a.rank || a.start - b.start || a.href.localeCompare(b.href));
}

async function guidePolitics(signal) {
  const data = await thisWeekJson("data/politics.json", signal);
  const votes = [...(data.house?.items || []), ...(data.senate?.items || [])].sort((a,b) => b.date.localeCompare(a.date));
  const items = votes.map(v => {
    const info = explainVote(v);
    const tally = Object.entries(v.tally || {}).filter(([k]) => /^(yea|nay|aye|yes|no)s?$/i.test(k)).map(([k,n]) => `${n} ${k}`).join(" · ");
    return guideItem(`${v.chamber} · ${v.date.slice(0,10)}`, info.topic, [v.result, tally].filter(Boolean).join(" · "),
      `#politics/vote/${guideVoteKey(v)}`, { context: info.context || info.decision });
  });
  const events = (data.hearings?.items || []).filter(h => h.title && thisWeekRange().includes(h.date))
    .sort((a,b) => a.date.localeCompare(b.date)).map(h => ({ kind: "hearing", label: "Senate hearing", title: h.title, date: h.date,
      href: channelNewsSafeUrl(h.url) ? h.url : "#politics", external: !!channelNewsSafeUrl(h.url) }));
  return { items, events };
}

async function guideAnime(watching, signal) {
  const linked = watching.filter(e => e.meta?.source === "anilist" && /^\d+$/.test(e.meta.id)).slice(0, 50);
  if (!linked.length) return [];
  const schedule = await mediaHubAnimeLinks(linked.map(e => Number(e.meta.id)), signal);
  return linked.flatMap(e => {
    const next = schedule.get(String(e.meta.id))?.nextAiringEpisode;
    if (!(next?.airingAt * 1000 > Date.now())) return [];
    const d = new Date(next.airingAt * 1000);
    return [{ kind: "episode", label: `Ep ${next.episode}`, date: homeDay(d), time: d.toTimeString().slice(0,5), title: e.title,
      href: `#anime/title/${e.meta.id}`, image: e.meta.image }];
  }).sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time));
}

function guideBowling(next) {
  const state = bowlingGetState();
  const result = [];
  if (next) {
    const league = state.leagues.find(l => l.id === next.leagueId);
    const summary = bowlingOverall(state.sessions.filter(s => s.league?.id === league?.id));
    const h = league && bowlingLabHandicap(league.handicapBase, league.handicapPercent, league.handicapAverage ?? summary.average);
    result.push(guideItem("League night", next.title, [guideWhen(next.date, next.time), summary.games ? `${summary.average.toFixed(1)} avg` : "", h != null ? `+${h} handicap` : ""].filter(Boolean).join(" · "), next.href));
  }
  const sessions = state.sessions;
  const scores = sessions.flatMap(s => bowlingSeriesSummary(s).scores.slice().reverse());
  const avg = a => a.reduce((total,n) => total + n, 0) / a.length;
  if (scores.length) {
    const recent = scores.slice(0,9);
    const change = avg(recent) - avg(scores);
    result.push(guideItem(`Last ${recent.length} · ${avg(recent).toFixed(1)} avg`, `${scores[0]} last game · ${Math.max(...scores)} high`,
      scores.length > 9 ? `${change > 0 ? "+" : ""}${change.toFixed(1)} vs overall average` : `${scores.length} games logged`, "#bowling/stats"));
  }
  const frames = bowlingFrameStats(sessions.slice(0, 6));
  const leave = [...frames.leaves.values()].filter(x => x.times >= 3 && x.times > x.made).sort((a,b) => (b.times - b.made) - (a.times - a.made))[0];
  if (leave) result.push(guideItem("Practice focus", `${bowlingLeaveName(leave.mask)} · ${leave.made}/${leave.times} converted`, "Most misses in recent scorecards", "#bowling/coach"));
  else if (frames.chances) result.push(guideItem("Spare conversion", `${frames.spares}/${frames.chances} made`, `Across ${frames.games} tracked games`, "#bowling/stats"));
  if (state.balls.length) result.push(guideItem("Arsenal", state.balls[0].name, [state.balls[0].surface, state.balls[0].layout].filter(Boolean).join(" · "), "#bowling/arsenal"));
  return result;
}

function guideEntry(e, label) {
  if (!e) return null;
  const m = e.meta || {};
  let href = "#" + e.channel, note = e.note;
  if (e.channel === "movies") {
    const id = movieEntryTmdbId(e);
    if (id) href = `#movies/movie/${id}`;
    else if (m.source === "tmdb-tv") href = `#movies/show/${m.id}`;
    note = [m.year, m.runtime ? `${m.runtime} min` : "", e.note].filter(Boolean).join(" · ");
  } else if (e.channel === "anime") {
    if (m.source === "anilist" && m.id) href = `#anime/title/${m.id}`;
    if (e.status === "now") note = `${e.progress || 0}${m.episodes ? "/" + m.episodes : ""} episodes watched`;
  } else if (e.channel === "games") {
    if (e.game?.id) href = `#games/game/${e.game.id}`;
    const left = e.game?.timeToBeat?.main - e.hours;
    note = [e.platform, Number.isFinite(e.hours) ? `${e.hours}h played` : "", left > 0 && Number.isFinite(e.hours) ? `~${Math.ceil(left)}h left` : ""].filter(Boolean).join(" · ");
  }
  return guideItem(label, e.title, note, href, { image: m.image || m.poster || e.game?.cover });
}

const guideActions = {
  sports: [["Your teams", "Follow a team for game alerts", "my-teams"], ["Fight week", "Check the next UFC card", "ufc/calendar"], ["League leaders", "Compare NBA leaders", "/sports-leaders/nba"]],
  motorsports: [["Formula 1", "Race weekends and qualifying", "f1"], ["MotoGP", "Check the calendar", "motogp"], ["Endurance", "WEC standings", "wec"]],
  betting: [["Prop watchlist", "Review saved lines", "props?view=watchlist"], ["Matchups", "Compare opponent defenses", "matchups"], ["Your form", "Review settled bets", "performance"]],
  kpop: [["Comebacks", "Open release calendar", "calendar"], ["Artists", "Find a group to follow", "artists"], ["Credits", "Explore writers and producers", "credits"]],
  movies: [["On television", "Discover TV series", "tv"], ["Cinema", "Browse the movie database", ""], ["People", "Explore actors and directors", "people/actors"]],
  anime: [["Seasonal", "See what’s airing", "seasonal"], ["For you", "Explore recommendations", "discover"], ["Your list", "Track episode progress", "library/tracker"]],
  games: [["Price watch", "Check wishlist deals", "deals/wishlist"], ["Your library", "Choose a game to finish", "library"], ["Discover", "Browse new games", "discover"]],
  politics: [["Congress", "Find your representatives", "members"], ["Elections", "Explore election maps", "elections"], ["Legislation", "Open Congress scoreboard", ""]],
  bowling: [["League night", "Set up a league", "leagues"], ["Practice", "Start scoring a game", "scorer"], ["Equipment", "Build your arsenal", "arsenal"]],
  music: [["Credits", "Find a producer or writer", "people"], ["Collection", "Open your listening lists", "library"], ["Connections", "Explore K-pop credits", "/kpop/credits"]],
  creator: [["Content plan", "Schedule an upload", "calendar"], ["Production", "Open video library", "library"], ["Ideas", "Plan your next video", "ideas"]],
  live: [["Near you", "Find concerts by city", "discover"], ["On tour", "Follow an artist", "artists"], ["Memories", "Log a past concert", "journal"]]
};

function guideRows(channel, data) {
  const id = channel.id;
  const item = guideItem;
  const local = state => data.entries.filter(e => e.channel === id && e.status === state);
  const daily = list => list[Number(data.day.replaceAll("-", "")) % list.length];
  const week = kind => data.week.filter(e => e.kind === kind);
  const eventRow = (event, label, href) => event && item(label || event.label, event.title,
    [guideWhen(event.date, event.time), event.note].filter(Boolean).join(" · "), href || event.href, { image: event.image, date: event.date });
  const rows = [];
  const summaries = (cells, links) => cells.map((c,i) => c.title && item(channel.labels[i], c.title, c.note, links[i]));
  if (id === "sports") {
    const [top, ...others] = data.games;
    rows.push(top);
    const mine = others.find(g => g.mine);
    if (mine) rows.push({ ...mine, label: "Your team" });
    if (top?.leader) rows.push(item("Player spotlight", top.leader.athlete.displayName, top.leader.displayValue, top.href));
    if (data.ufc) rows.push(data.ufc);
    for (const g of others) rows.push({ ...g, label: g.live ? "Also live" : g.post ? "Final" : "Also today" });
    rows.push(guideEntry(local("next")[0], "Your schedule"));
  }
  if (id === "betting") {
    rows.push(data.pick);
    const bets = data.entries.filter(e => e.channel === id && betLedgerValid(e));
    const open = bets.filter(e => betLedgerStatus(e) === "open");
    const recent = bets.filter(e => betLedgerStatus(e) !== "open" && betLedgerDate(e) >= shiftDate(data.day, -6) && betLedgerDate(e) <= data.day);
    const watched = propActiveItems().filter(p => ["watching", "bet", undefined, ""].includes(p.status));
    if (open.length) rows.push(item("Open bets", open[0].title, `${open.length} open`, "#betting/bets"));
    if (recent.length) {
      const net = recent.reduce((sum,b) => sum + betLedgerProfit(b), 0);
      rows.push(item("Last 7 days", `${net > 0 ? "+" : ""}${net.toFixed(2)} units`, `${recent.length} settled ${recent.length === 1 ? "bet" : "bets"} by placement date`, "#betting/performance"));
    }
    if (watched.length) rows.push(item("Watchlist", watched[0].playerName || "Review saved props", `${watched.length} tracked`, propResearchHref(watched[0])));
  }
  if (id === "motorsports") {
    const sorted = data.series;
    const next = sorted.filter(s => Date.parse(s.next?.start) > Date.now()).sort((a,b) => a.next.start.localeCompare(b.next.start))[0];
    const last = sorted.filter(s => s.last?.start).sort((a,b) => b.last.start.localeCompare(a.last.start))[0];
    const names = Object.fromEntries(motorsportsSeries);
    const link = (s,r) => `#motorsports/${s.id}${r?.round ? "/" + r.round : ""}`;
    if (next) rows.push(item(`Next · ${names[next.id]}`, next.next.name, [motorsportsShortDate(next.next.start), next.next.start.includes("T") ? guideClock(next.next.start) : ""].filter(Boolean).join(" · "), link(next, next.next)));
    const focus = next || last;
    if (focus?.leader?.name && !data.hide) rows.push(item(`${names[focus.id]} · Standings`, focus.leader.name, `${focus.leader.points} pts`, link(focus)));
    if (last) rows.push(item(`Latest · ${names[last.id]}`, data.hide ? last.last.name : last.last.winner || last.last.name, data.hide ? "Open results" : last.last.name, link(last,last.last)));
  }
  if (id === "bowling") rows.push(...guideBowling(week("bowling")[0]));
  if (id === "live") {
    const plans = liveGetState().plans.filter(p => p.event?.date >= data.day && ["Planning","Ticket Purchased","Attending"].includes(p.status)).sort((a,b) => a.event.date.localeCompare(b.event.date));
    const plan = plans[0];
    if (plan) rows.push(item(plan.status, plan.event.attractions?.[0]?.name || plan.event.name, [guideWhen(plan.event.date, plan.event.time),plan.event.venue?.name].filter(Boolean).join(" · "), `#live/event/${encodeURIComponent(plan.event.id)}`));
    rows.push(...summaries(liveGuideCells(), ["#live/planner","#live/artists","#live/journal"]).slice(1));

  }
  if (id === "creator") {
    const video = creatorGetState().videos.find(v => ["Editing","Recorded","Ready"].includes(v.status));
    const cells = summaries(creatorGuideCells(), ["#creator/calendar","#creator/library","#creator/ideas"]);
    rows.push(cells[0], video ? item(video.status,video.title,cells[1]?.title,"#creator/library") : cells[1]);
    const concert = week("concert")[0], game = data.games[0];
    const idea = concert ? `Concert vlog · ${concert.title}` : data.release ? `Reaction · ${data.release.title}` :
      game ? `${game.post ? "Recap" : "Game breakdown"} · ${game.teams.map(t => t.team.shortDisplayName || t.team.abbreviation).join(" vs ")}` :
      week("bowling")[0] ? `League night recap · ${week("bowling")[0].title}` : "";
    if (idea) rows.push(item("Video idea", idea, "", "#creator/ideas", {idea}));
    rows.push(cells[2]);
  }
  if (id === "kpop") {
    rows.push(eventRow(data.release, data.release?.date === data.day ? "Out today" : "Next release", "#kpop/calendar"));
    rows.push(eventRow(week("birthday")[0]), guideEntry(local("now")[0], "On repeat"));
    const artist = kpopArtistFollows.find(a => a.followed);
    if (artist) rows.push(item("Production credits", artist.name, "Find songs in Music Lab", "#music/search/" + encodeURIComponent(artist.name)));
    rows.push(guideEntry(local("next")[0], "Coming soon"));
  }
  if (id === "movies") {
    const queue = local("next");
    rows.push(guideEntry(local("now")[0], "Continue watching"), guideEntry(daily(queue), "Tonight’s watchlist pick"));
    for (const film of week("movie").slice(0,2)) rows.push(eventRow(film));
  }
  if (id === "anime") {
    rows.push(eventRow(data.air[0], data.air[0] && `Airing next · ${data.air[0].label}`), guideEntry(local("now")[0], "Continue watching"), guideEntry(daily(local("next")), "From your queue"));
  }
  if (id === "games") {
    rows.push(guideEntry(local("now")[0], "Continue playing"));
    const checks = gamesReadAlertChecks();
    const deals = [...local("next"), ...local("now")].filter(e => Number.isFinite(e.priceAlert?.target) && Number.isFinite(checks[e.id]?.price) && checks[e.id].price <= e.priceAlert.target)
      .sort((a,b) => (a.priceAlert.target - checks[a.id].price) - (b.priceAlert.target - checks[b.id].price));
    const deal = deals.at(-1);
    if (deal) rows.push(item("Below target",deal.title,`Last seen $${checks[deal.id].price.toFixed(2)} · target $${deal.priceAlert.target}`,"#games/deals/wishlist"));
    rows.push(eventRow(week("game").find(e => e.starred) || week("game")[0]), guideEntry(daily(local("next")), "Backlog pick"), eventRow(week("showcase")[0]));
  }
  if (id === "politics") {
    const votes = data.politics.items;
    rows.push(votes[0], eventRow(week("hearing")[0]), votes.find(v => v.label.split(" · ")[0] !== votes[0]?.label.split(" · ")[0]));
  }
  if (id === "music") {
    const people = musicLabGetState().items.filter(i => i.following && i.key?.startsWith("person:"));
    const person = daily(people);
    if (person) rows.push(item("In your network",person.title, "See collaborators", "#music/network/" + person.key.slice(7)));
    if (data.music) rows.push(data.music);
    const saved = summaries(musicLabGuideCells(), ["#music/people","#music/library","#music/library"]);
    rows.push(saved[1], saved[2]);
    if (data.release?.href?.startsWith("#music/")) rows.push(eventRow(data.release,"New credits"));
  }
  const story = !(data.hide && ["sports","motorsports"].includes(id)) && data.news[id]?.items?.find(s => s.title && channelNewsSafeUrl(s.url));
  if (story) rows.push(item((guidePrevious && Date.parse(story.published) > guidePrevious ? "New · " : "Latest · ") + story.source,story.title, channelNewsWhen(story.published),story.url));
  const facts = rows.filter(r => r?.title && r.href);
  const links = new Set(facts.map(r => r.href));
  for (const [label,title,path] of guideActions[id]) {
    const href = path.startsWith("/") ? "#" + path.slice(1) : "#" + id + (path ? "/" + path : "");
    if (!links.has(href)) facts.push(item(label,title,"",href,{action:true}));
  }
  return facts.slice(0,3);
}

function guideLink(row, className) {
  const link = element("a", className);
  if (row.href?.startsWith("#")) link.href = row.href;
  else if (channelNewsSafeUrl(row.href)) {
    link.href = row.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  } else link.href = "#guide";
  link.append(element("small","",row.label), element("span","",row.title));
  if (row.note) link.append(element("em","",row.note));
  link.title = [row.title,row.note,row.context].filter(Boolean).join(" · ");
  return link;
}

function guideLine(row) {
  const link = guideLink(row, "home-channel-line");
  if (row.context) link.append(element("em","guide-context",row.context));
  if (!row.idea) return link;
  const box = element("div","guide-idea");
  const save = element("button","secondary","Save idea");
  save.type = "button";
  const saved = () => creatorGetState().ideas.some(i => i.title === row.idea);
  function update() {
    save.disabled = saved();
    save.textContent = save.disabled ? "Saved" : "Save idea";
  }
  save.onclick = () => {
    if (!saved()) creatorStudioAddIdea({ title: row.idea });
    update();
  };
  update();
  box.append(link,save);
  return box;
}

function guideFeature(id, row, action) {
  const link = guideLink(row, "guide-feature");
  link.dataset.channel = id;
  const icons = element("div","guide-feature-icons");
  for (const src of [row.image, row.second]) {
    if (!channelNewsSafeUrl(src)) continue;
    const img = element("img");
    img.src = src;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.remove();
    icons.append(img);
  }
  if (!icons.childElementCount) icons.append(channelIcon(id));
  link.firstChild.append(icons);
  if (row.teams && row.records.every(Boolean) && !row.live && !row.post) {
    link.append(element("em", "", row.records.join("  vs  ")));
  }
  const bottom = element("b", "", action);
  bottom.append(element("i","","→"));
  link.append(bottom);
  return link;
}

async function guideScreen(data, signal) {
  let now = Date.now();
  const href = "#betting/props?view=screener";
  const no = (title,note) => guideItem("Pick of the day",title,note,href);
  await loadLazy("betting");
  const [slate, odds] = await Promise.all([prSlate(), prLiveOdds()]);
  now = Date.now();
  if (!slate || !guideFresh(slate.generatedAt, now, 86400000)) return no("Waiting for the NBA slate","Today’s player data isn’t available yet.");
  const games = slate.games.filter(g => homeDay(new Date(g.date)) === data.day && Date.parse(g.date) > now);
  const record = guideReadRecord();
  const locked = record.find(p => p.day === data.day);
  if (locked && (Date.parse(locked.starts) <= now || locked.result)) {
    return guideItem("Today’s paper pick", guidePickText(locked), data.hide ? "Result hidden" : locked.result || "Awaiting final stats",guideGameHref("nba",prGameDay(locked.starts),locked.gameId));
  }
  if (!games.length) return no("No upcoming NBA games","See saved props and past results.");
  const manual = propGetState().quotes.filter(q => !q.deleted && guideFresh(q.createdAt, now));
  if (!guideFresh(odds?.generatedAt, now) && !manual.length) {
    return no("Waiting for fresh odds", `${games.length} upcoming · ${odds?.generatedAt ? "Prices over 4 hours old or invalid" : "No book prices available"}`);
  }
  const [injuries,defense,board] = await Promise.all([prInjuries().catch(() => null),prDefense().catch(() => null),guideBoard("nba",data.day).catch(() => [])]);
  if (!injuries?.teams?.size || !board.length) return no("Waiting for a status check","Game or injury updates are unavailable.");
  const eligible = new Set(board.filter(g => {
    const type = g.event.competitions?.[0]?.status?.type || g.event.status?.type;
    return type?.state === "pre" && !/delay|postpon|cancel|suspend/i.test(type.name + type.description);
  }).map(g => String(g.event.id)));
  const blocked = new Set(games.filter(g => !eligible.has(String(g.id))).map(g => String(g.id)));
  if (signal.aborted) return null;
  const picks = guideRankProps({ slate, odds, injuries, defense, manual, now, blocked, preferred:propPreferredBook() });
  const pick = locked ? picks.find(p => ["gameId","playerId","market","line","side","odds","book"].every(k => p[k] === locked[k])) : picks[0];
  if (!pick || Date.parse(pick.starts) <= Date.now()) return no(locked ? "Earlier pick withdrawn" : "No qualifying pick today",
    locked ? "Price, line or availability changed. Check the screener." : "No current quote cleared the model and availability checks.");
  if (!locked && !signal.aborted) guideWriteRecord([{ ...pick, day:data.day }, ...record]);
  return guideItem("Pick of the day", guidePickText(pick),
    `${pick.book} ${propFormatOdds(pick.odds)} · ${guideClock(pick.stamp)}\nProjected ${pick.projection.toFixed(1)} · ${pick.hits}/10 recent hits · Est. edge +${(pick.edge*100).toFixed(1)} pp`,
    propResearchHref(pick));
}

function guideSettings() {
  try { return JSON.parse(localStorage.getItem("seven-channels.brief.v1")) || {}; } catch { return {}; }
}
function createGuideBriefing(signal) {
  if (!guideOpened) {
    guideOpened = true;
    try {
      guidePrevious = Number(localStorage.getItem("seven-channels.guide-seen")) || 0;
      localStorage.setItem("seven-channels.guide-seen",String(Date.now()));
    } catch { /* disabled storage */ }
  }
  const day = homeDay(new Date());
  const settings = guideSettings();
  const pins = new Set(Array.isArray(settings.pins) ? settings.pins : []);
  const upcoming = thisWeekLocalItems(thisWeekRange());
  const data = { day, entries: entries.filter(e => e.created !== "Sample" && !String(e.id).startsWith("demo-")),
    games: [], news: {}, series: [], politics: { items: [] }, week: upcoming, air: [], hide: !!settings.hide,
    pick: guideItem("Pick of the day","Checking the slate…","NBA player props","#betting/props?view=screener") };
  const save = () => {
    try { localStorage.setItem("seven-channels.brief.v1",JSON.stringify({ pins:[...pins], hide:data.hide })); } catch { /* session only */ }
  };
  const top = element("section","guide-daily");
  const header = element("div","home-section-head");
  const hide = element("input");
  hide.type = "checkbox";
  hide.checked = data.hide;
  const toggle = element("label","guide-toggle");
  toggle.append(hide,"Hide scores");
  header.append(element("h2","home-section-title","Today’s highlights"),toggle);
  const features = element("div","guide-highlights");
  const record = element("details","guide-history");
  const summary = element("summary"), history = element("div");
  record.append(summary, history);
  top.append(header, features, record);
  const section = element("section","home-channels");
  const heading = element("div","home-section-head");
  const note = element("p","home-section-note","Pin channels to bring them to the front.");
  heading.append(element("h2","home-section-title","Every channel"),note);
  const grid = element("div","home-channel-grid");
  section.append(heading,grid);
  const cards = new Map();
  const order = () => [...channels].sort((a,b) => Number(pins.has(b.id)) - Number(pins.has(a.id)));
  for (const channel of order()) {
    const id = channel.id;
    const box = element("article","home-channel");
    box.dataset.channel = id;
    const band = element("div","home-channel-band");
    const name = element("a","home-channel-name");
    name.href = "#" + id;
    name.append(channelIcon(id),element("strong","",channel.name));
    const pin = element("button","guide-pin");
    pin.type = "button";
    const showPin = () => {
      pin.textContent = pins.has(id) ? "★" : "☆";
      pin.title = (pins.has(id) ? "Unpin " : "Pin ") + channel.name;
      pin.setAttribute("aria-label",pin.title);
      pin.setAttribute("aria-pressed",String(pins.has(id)));
    };
    showPin();
    pin.onclick = () => {
      if (pins.has(id)) pins.delete(id); else pins.add(id);
      showPin(); save();
      for (const c of order()) grid.append(cards.get(c.id).box);
      pin.focus({ preventScroll:true });
      box.scrollIntoView({block:"nearest"});
    };
    band.append(element("span","home-channel-num",channel.number),name,pin);
    const body = element("div","home-channel-lines");
    box.append(band,body);
    cards.set(id,{box,body,rows:[]});
    grid.append(box);
  }
  function draw() {
    if (signal.aborted) return;
    const archived = guideReadRecord();
    const graded = archived.filter(p => ["won","lost"].includes(p.result));
    const wins = graded.filter(p => p.result === "won").length;
    summary.textContent = `How picks work${data.hide || !graded.length ? "" : " · " + wins + "–" + (graded.length-wins) + " on this device"}`;
    history.replaceChildren(element("p","",`First qualifying NBA prop seen here each day. Requires a current book price (within four hours), a pregame status check, 10+ games, stable minutes and at least 6 hits in the last 10. The model compares its estimate with break-even odds. The estimated edge must be at least ${guideMinEdgePoints} percentage point. Predictions can be wrong. A withdrawn line stays in the paper record at its original price. No wager is placed.`));
    for (const p of archived.slice(0,10)) history.append(element("p","",`${p.day} · ${guidePickText(p)} · ${p.book} ${propFormatOdds(p.odds)}${data.hide ? "" : " · " + (p.result || "pending")}`));
    for (const c of channels) {
      const card = cards.get(c.id);
      try {
        const rows = guideRows(c,data);
        const key = JSON.stringify(rows.map(r => [r.label,r.title,r.note,r.href,r.idea]));
        if (key === card.key) continue;
        card.rows = rows; card.key = key;
        card.body.replaceChildren(...rows.map(guideLine));
      } catch (e) { console.warn("Guide channel",c.id,e); }
    }
    const game = data.games[0];
    const schedule = [...data.week].filter(e => ["concert","bowling","creator","episode","race","kpop","ufc","hearing","movie","game"].includes(e.kind) &&
      (e.date > day || (e.date === day && (!e.time || e.time >= new Date().toTimeString().slice(0,5)))))
      .sort((a,b) => Number(["movie","game","hearing"].includes(a.kind)) - Number(["movie","game","hearing"].includes(b.kind)) || (a.date+a.time).localeCompare(b.date+b.time));
    const event = schedule[0];
    const vote = data.politics.items[0];
    const discovery = ["movies","anime","kpop","music","games"].flatMap(id => cards.get(id).rows.filter(r => !r.action && r.title !== event?.title && !/^(Latest|New ·)/.test(r.label) && !["In theaters","Your schedule"].includes(r.label)).map(row => ({id,row})));
    const choice = discovery[Number(day.slice(-2)) % discovery.length];
    const fallback = id => cards.get(id).rows[0] || guideItem("Explore",id,"","#"+id);
    const spotlight = game || data.ufc || fallback("sports");
    const next = event ? guideItem("Don’t miss · " + event.label,event.title,guideWhen(event.date,event.time),event.href || "#"+thisWeekChannelOf[event.kind], {image:event.image}) : vote || fallback("live");
    const find = choice?.row || (event && vote) || fallback("music");
    const specs = [
      ["sports",spotlight,game ? "Game center" : "Explore sports"],
      ["betting",data.pick,data.pick.href.includes("?id=") ? "Analyze prop" : data.pick.href.startsWith("#sports") ? "Game center" : "Prop screener"],
      [choice?.id || (event && vote ? "politics" : "music"),{...find,label:"Discovery · " + find.label},"Explore"],
      [event ? thisWeekChannelOf[event.kind] : vote ? "politics" : "live", next,event ? "View details" : vote ? "Read explainer" : "Find a show"]
    ];
    specs.forEach(([id,row,action],i) => {
      const key = JSON.stringify([row.title,row.note,row.label,row.href,action]);
      const old = features.children[i];
      if (old?.dataset.key === key) return;
      const link = guideFeature(id,row,action);
      link.dataset.key = key;
      if (old) old.replaceWith(link); else features.append(link);
    });
  }

  const update = (task, use) => Promise.resolve().then(task).then(value => {
    if (!signal.aborted) { use(value); draw(); }
  }).catch(e => { if (!signal.aborted) console.warn("Guide source",e); });
  let latest = [];
  function rank() {
    data.games = guideGames(latest,followedNbaTeams,day,data.hide);
  }
  hide.onchange = () => {
    data.hide = hide.checked;
    save(); rank();
    const page = top.closest(".home-page");
    if (page) page.classList.toggle("guide-hide-scores",data.hide);
    if (data.hide) data.pick = { ...data.pick, note:data.pick.href.startsWith("#sports") ? "Result hidden" : data.pick.note };
    refreshPick();
    draw();
  };
  let busy = false, checking = false;
  async function scoreboard() {
    if (busy) return;
    busy = true;
    const sports = [...new Set(["nba","nfl",...followedNbaTeams.map(t => t.sport || "nba"),"mlb","nhl", "epl", "laliga"])]
      .filter(s => sportsLeagues.some(l => l.id === s));
    const batches = [];
    const initial = !latest.length;
    await Promise.allSettled(sports.map(async sport => {
      const events = await guideBoard(sport,day);
      if (signal.aborted) return;
      batches.push(...events);
      if (initial) { latest = batches; rank(); draw(); }
    }));
    if (!signal.aborted) { latest = batches; rank(); draw(); }
    busy = false;
  }
  async function refreshPick() {
    if (checking) return;
    checking = true;
    try {
      data.pick = await Promise.race([guideScreen(data,signal), new Promise((_,reject) => setTimeout(() => reject(Error("Timeout")),15000))]);
    } catch {
      data.pick = guideItem("Pick of the day","No verified pick","Unable to check all sources.","#betting/props?view=screener");
    } finally { checking = false; draw(); }
  }
  const politics = guidePolitics(signal);
  const air = guideAnime(data.entries.filter(e => e.channel === "anime" && e.status === "now"),signal);
  const mma = thisWeekJson("https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard",AbortSignal.timeout(7000)).then(board => {
    const event = board.events?.find(e => e.name && e.id && Date.parse(e.date) >= Date.now());
    if (!event) return [];
    const date = new Date(event.date);
    return [{ kind:"ufc", date:homeDay(date), time:date.toTimeString().slice(0,5), label:"UFC", title:event.name, href:"#sports/ufc/event/espn-" + event.id }];
  });
  const leagues = new Set(["nba","nfl", ...followedNbaTeams.map(t => t.sport || "nba")]);
  const extra = [
    ...[...leagues].filter(s => sportsLeagues.some(l => l.id === s)).map(s =>
      [sportsLeague(s).label,guideBoard(s,day).then(board => guideGames(board,followedNbaTeams,day,true)
        .filter(g => !g.post && (g.mine || s === "nba" || s === "nfl")).slice(0,6).map(g => ({
          kind:"match",label:g.sport.toUpperCase(),title:g.title,date:day,time:new Date(g.start).toTimeString().slice(0,5),href:g.href,starred:g.mine
        })))]),
    ["UFC",mma],["Anime",air],["Senate",politics.then(p => p.events)]
  ].map(([name,p]) => [name,p.then(items => ({items:items.filter(i => thisWeekRange().includes(i.date)), hidden:0}))]);
  const week = createThisWeek({signal,extra,onItems:items => {
    data.week = [...items].sort((a,b) => a.date.localeCompare(b.date));
    data.release = data.week.find(e => e.kind === "kpop") || data.publicRelease;
    draw();
  }});
  update(() => politics,p => data.politics = p);
  update(() => air,events => data.air = events);
  update(() => mma,events => {
    const e = events[0];
    if (e) data.ufc = guideItem("UFC · Next card",e.title,guideWhen(e.date,e.time),e.href);
  });
  update(channelNewsLoad,d => {
    data.news = d.channels || {};
    if (guidePrevious) {
      const count = channels.filter(c => data.news[c.id]?.items?.some(story => Date.parse(story.published) > guidePrevious)).length;
      if (count) note.textContent = `New headlines in ${count} ${count === 1 ? "channel" : "channels"} since your last visit`;
    }
  });
  update(loadMotorsportsSummary,series => data.series = series);
  update(async () => { await loadLazy("idols"); return idolsCalendar(); }, calendar => {
    const release = calendar.releases.filter(r => r.date >= day).sort((a,b) => a.date.localeCompare(b.date))[0];
    if (release) data.publicRelease = { ...release, kind:"kpop", href:"#kpop/calendar" };
    data.release ||= data.publicRelease;
  });
  update(musicLabLoadSnapshot,snapshot => {
    const people = snapshot.people.filter(person => person.status !== "missing" && person.songs.length);
    const person = people[Math.floor(Date.now()/86400000) % people.length];
    if (person) data.music = guideItem("Featured in Music Lab",person.name, `${person.songs.length} credited ${person.songs.length === 1 ? "song" : "songs"}`, `#music/person/${person.id}`,{image:person.photo?.url});
  });
  update(() => guideSettle(signal), () => {});
  scoreboard(); refreshPick(); draw();
  let ticks = 0;
  function refresh() {
    if (signal.aborted || document.hidden) return;
    if (homeDay(new Date()) !== day) return renderGuide();
    scoreboard(); refreshPick();
    if (++ticks % 10 === 0) update(() => guideSettle(signal), () => {});
  }
  const timer = setInterval(refresh,60000);
  signal.addEventListener("abort", () => clearInterval(timer), {once:true});
  document.addEventListener("visibilitychange",refresh,{signal});
  return {top,section,week};
}
