// Search everything: one box (the Search button, or press / or Ctrl+K) over saved items in every channel,
// bowling sessions and balls, concerts, Live Events plans and follows, Music Lab, Creator Studio and the headlines.
// Local data is read when the box opens; headlines and the Music Lab catalog are fetched once on first use.

function searchFold(value) {
  return String(value || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function searchSafe(read) {
  try { return read() || []; } catch (error) { console.warn("Search: a source was unavailable.", error); return []; }
}

// NBA routes ship with the page, so even the first Enter press works before other catalogs load.
function searchTeamRecord(league, id, title, abbr, aliases = []) {
  const detail = [league.label, abbr].filter(Boolean).join(" · ");
  return { group: "Teams", title, detail, href: `#sports/${league.id}/teams/${id}`, external: false,
    teamAliases: [abbr, ...aliases].filter(Boolean).map(searchFold),
    text: searchFold([title, league.label, league.id, abbr, ...aliases].join(" ")) };
}

function searchNbaTeams() {
  if (typeof nbaTeamRoutes === "undefined") return [];
  const extra = {
    "san-antonio-spurs": ["SA"], "golden-state-warriors": ["GS", "Dubs"],
    "la-clippers": ["Los Angeles Clippers"], "los-angeles-lakers": ["LA Lakers"],
    "philadelphia-76ers": ["Sixers"], "portland-trail-blazers": ["Blazers", "Trailblazers"],
    "cleveland-cavaliers": ["Cavs"], "dallas-mavericks": ["Mavs"], "minnesota-timberwolves": ["Wolves"],
    "new-york-knicks": ["NY Knicks"], "new-orleans-pelicans": ["Pels"]
  };
  return nbaTeamRoutes.map(([, slug, abbr]) => {
    const title = slug.split("-").map((word) => word === "la" ? "LA" : word[0].toUpperCase() + word.slice(1)).join(" ");
    return searchTeamRecord({ id: "nba", label: "NBA" }, slug, title, abbr, extra[slug]);
  });
}

function searchLeagueTeams(index) {
  const records = [];
  for (const league of sportsLeagues) {
    if (league.id === "nba") continue;
    for (const [id, row] of Object.entries(index?.[league.id] || {})) {
      if (!/^\d+$/.test(id) || !Array.isArray(row) || !row[0]) continue;
      records.push(searchTeamRecord(league, id, row[0], row[1]));
    }
  }
  return records;
}

// Records: { group, title, detail, href, external, text }. `text` holds every searchable field.
function searchLocalRecords(entries, channelList) {
  const records = searchNbaTeams();
  const add = (group, title, detail, href, extra = [], external = false) => {
    if (!title) return;
    records.push({ group, title, detail, href, external, text: searchFold([title, detail, ...extra].join(" ")) });
  };
  for (const channel of channelList) add("Channels", `CH ${channel.number} ${channel.name}`, channel.description, `#${channel.id}`);
  const labels = { now: 0, next: 1, done: 2 };
  for (const entry of entries) {
    const channel = channelList.find((item) => item.id === entry.channel);
    if (!channel) continue;
    const column = entry.channel === "betting" ? ({ open: "Open", won: "Won", lost: "Lost", push: "Push" })[entry.status] || "" : channel.labels[labels[entry.status]] || "";
    add("Your lists", entry.title, [channel.name, column].filter(Boolean).join(" · "), `#${entry.channel}`, [entry.note, entry.notes, entry.meta?.title, entry.meta?.director, ...(entry.meta?.genres || [])]);
  }
  const bowling = searchSafe(() => [bowlingGetState()])[0] || {};
  for (const session of bowling.sessions || []) {
    const scores = session.games.map((game) => game.score).filter(Number.isFinite);
    add("Bowling", `${session.league?.name || session.center || "Session"} · ${session.date}`, [session.center, scores.length ? `Games ${scores.join(", ")}` : ""].filter(Boolean).join(" · "), "#bowling/log", [session.notes, session.type]);
  }
  for (const ball of bowling.balls || []) add("Bowling", ball.name, ["Your arsenal", ball.layout, ball.surface].filter(Boolean).join(" · "), "#bowling/arsenal", [ball.notes]);
  for (const league of bowling.leagues || []) add("Bowling", league.name, ["League", league.center].filter(Boolean).join(" · "), "#bowling/leagues", [league.team]);
  const live = searchSafe(() => [liveGetState()])[0] || {};
  for (const show of live.journal || []) add("Concerts", show.artist.name, ["Journal", show.date, show.venue, show.city].filter(Boolean).join(" · "), "#live/journal", [show.tour, show.notes, show.favorite, ...(show.lineup || [])]);
  for (const plan of live.plans || []) add("Concerts", plan.event.attractions?.[0]?.name || plan.event.name, [plan.status, plan.event.date, plan.event.venue?.name].filter(Boolean).join(" · "), `#live/event/${plan.event.id}`, [plan.event.name, plan.notes, plan.friends]);
  for (const follow of (live.follows || []).filter((item) => item.following)) add("Concerts", follow.name, "Followed artist", "#live/artists");
  const music = searchSafe(() => [musicLabGetState()])[0] || {};
  for (const item of music.items || []) {
    const [kind, id] = item.key.split(":");
    const href = kind === "person" ? `#music/network/${id}` : kind === "album" ? `#music/album/${id}` : item.release ? `#music/album/${item.release}` : "#music";
    add("Music Lab", item.title, [item.subtitle, item.following ? "Following" : item.favorite ? "Saved" : item.rating ? `Rated ${item.rating}/10` : ""].filter(Boolean).join(" · "), href, [item.note]);
  }
  for (const list of music.lists || []) add("Music Lab", list.name, `List · ${list.items.length} items`, "#music", [list.description, ...list.items.map((item) => item.title)]);
  const creator = searchSafe(() => [creatorGetState()])[0] || {};
  for (const video of creator.videos || []) add("Creator Studio", video.title, "Video library", "#creator/library", [video.description]);
  for (const idea of creator.ideas || []) add("Creator Studio", idea.title, ["Idea", idea.category].filter(Boolean).join(" · "), "#creator/ideas", [idea.description]);
  for (const event of creator.schedule || []) add("Creator Studio", event.title, ["Calendar", event.date, event.status].join(" · "), "#creator/calendar", [event.notes]);
  for (const project of creator.projects || []) add("Creator Studio", project.title || project.source?.title, "Clip project", "#creator/clips");
  return records;
}

let searchRemotePromise = null;
function searchRemoteRecords() {
  searchRemotePromise ||= Promise.allSettled([
    fetch(new URL("data/channel-news.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/politics-news.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/music-lab.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/idols/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/nba/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/ufc/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/music/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/music/releases.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/anime/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/anime/people.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/games-catalog/index.json", location.href)).then((response) => response.ok ? response.json() : null),
    fetch(new URL("data/games-catalog/companies.json", location.href)).then((response) => response.ok ? response.json() : null)
  ]).then(([news, politics, musicLab, idols, nbaPlayers, ufc, musicCore, musicReleases, anime, animePeople, games, gameCompanies]) => {
    const records = [];
    const seen = new Set();
    const headline = (item, channelName) => {
      let url = "";
      try { url = new URL(item.url).protocol === "https:" ? item.url : ""; } catch (error) { url = ""; }
      if (!url || !item.title || seen.has(url)) return;
      seen.add(url);
      const when = Number.isFinite(Date.parse(item.published || "")) ? new Date(item.published).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
      records.push({ group: "Headlines", title: item.title, detail: [item.source, channelName, when].filter(Boolean).join(" · "), href: url, external: true, text: searchFold([item.title, item.source, channelName].join(" ")) });
    };
    const channelNames = typeof channels !== "undefined" ? new Map(channels.map((channel) => [channel.id, channel.name])) : new Map();
    if (news.status === "fulfilled" && news.value) {
      for (const [id, block] of Object.entries(news.value.channels || {})) for (const item of block.items || []) headline(item, channelNames.get(id) || "");
      for (const item of news.value.guide?.items || []) headline(item, "");
    }
    if (politics.status === "fulfilled" && politics.value) for (const item of politics.value.items || []) headline(item, "Politics");
    if (musicLab.status === "fulfilled" && musicLab.value) {
      for (const person of musicLab.value.people || []) {
        // Every tracked producer has a profile; the stable id is preferred, older snapshots only have a MusicBrainz ID.
        const id = /^[a-z0-9][a-z0-9-]{0,79}$/.test(person.id || "") ? person.id : /^[0-9a-f-]{36}$/.test(person.mbid || "") ? person.mbid : "";
        if (!person.name || !id) continue;
        const kind = person.kind === "team" ? "Production team" : person.kind === "group" ? "Group" : "Producer and songwriter";
        records.push({ group: "Music Lab", title: person.name, detail: [kind, person.area].filter(Boolean).join(" · "), href: `#music/person/${id}`, external: false,
          text: searchFold([person.name, person.sortName, ...(person.aliases || [])].join(" ")) });
      }
    }
    if (idols.status === "fulfilled" && idols.value) {
      const groupNames = new Map((idols.value.groups || []).map((group) => [group.id, group.n]));
      for (const group of idols.value.groups || []) {
        records.push({ group: "K-pop idols", title: group.n, detail: ["Group", group.k, group.d ? `debut ${group.d.slice(0, 4)}` : "", group.x ? "disbanded" : ""].filter(Boolean).join(" · "),
          href: `#kpop/artist/${group.id}`, external: false, text: searchFold([group.n, group.k, ...(group.a || []), ...(group.ag || [])].join(" ")) });
      }
      for (const person of idols.value.people || []) {
        const groups = (person.g || []).map((id) => groupNames.get(id)).filter(Boolean);
        records.push({ group: "K-pop idols", title: person.n, detail: [person.k, groups.slice(0, 2).join(", ") || "Soloist"].filter(Boolean).join(" · "),
          href: `#kpop/artist/${person.id}`, external: false, text: searchFold([person.n, person.k, ...(person.a || []), ...groups].join(" ")) });
      }
    }
    if (musicCore?.status === "fulfilled" && musicCore.value) {
      // The shared music database: producers and writers credited on K-pop releases who aren't tracked by Music Lab
      // (tracked ones are listed above under Music Lab, so nobody appears twice), linked to their Music Lab profile.
      const names = new Map((musicCore.value.entities || []).map((entity) => [entity.id, entity.n]));
      for (const entity of musicCore.value.entities || []) {
        if (entity.t !== "contributor" || entity.lab || !(entity.cr >= 3) || !/^[0-9a-f-]{36}$/.test(entity.mb || "")) continue;
        const roles = Object.keys(entity.roles || {}).slice(0, 2).join(", ");
        records.push({ group: "Producers & writers", title: entity.n, detail: [roles, `${entity.cr} K-pop credits`].filter(Boolean).join(" · "), href: `#music/person/${entity.mb}`, external: false,
          text: searchFold([entity.n, entity.ko || "", ...(entity.aka || [])].join(" ")) });
      }
      if (musicReleases?.status === "fulfilled" && musicReleases.value) {
        for (const [id, title, type, secondary, date, artists] of musicReleases.value.releases || []) {
          if (!["Album", "EP"].includes(type) || (secondary || []).length || !/^[0-9a-f-]{36}$/.test(id)) continue;
          const by = (artists || []).map((a) => names.get(a)).filter(Boolean).join(", ");
          records.push({ group: "K-pop releases", title, detail: [by, type, String(date || "").slice(0, 4)].filter(Boolean).join(" · "), href: `#kpop/release/${id}`, external: false,
            text: searchFold([title, by].join(" ")) });
        }
      }
    }
    if (anime?.status === "fulfilled" && anime.value) {
      // The anime hub's AniList snapshot: titles (English, romaji, native and synonyms all searchable), studios and people.
      const field = Object.fromEntries((anime.value.fields || []).map((name, i) => [name, i]));
      const formats = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Film", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music", MANGA: "Manga", NOVEL: "Light novel", ONE_SHOT: "One-shot" };
      for (const row of anime.value.media || []) {
        const id = row[field.id];
        if (!Number.isInteger(id)) continue;
        const title = row[field.english] || row[field.romaji];
        if (!title) continue;
        const isManga = row[field.type] === "MANGA";
        records.push({ group: isManga ? "Manga" : "Anime", title, detail: [row[field.english] && row[field.romaji] !== title ? row[field.romaji] : "", formats[row[field.format]] || "", row[field.year] || ""].filter(Boolean).join(" · "),
          href: `#anime/title/${id}`, external: false, text: searchFold([row[field.english], row[field.romaji], row[field.native], ...(row[field.synonyms] || [])].filter(Boolean).join(" ")) });
      }
      for (const [id, name, animation, count] of anime.value.studios || []) {
        if (!Number.isInteger(id) || !name || !animation || count < 2) continue;
        records.push({ group: "Anime studios", title: name, detail: `${count} titles`, href: `#anime/studio/${id}`, external: false, text: searchFold(name) });
      }
    }
    if (animePeople?.status === "fulfilled" && animePeople.value) {
      for (const [id, name, native, alt, , occupations, , credits, voices] of animePeople.value.people || []) {
        if (!Number.isInteger(id) || !name || credits + voices < 3) continue;
        records.push({ group: "Anime people", title: name, detail: [native, (occupations || []).slice(0, 2).join(", ") || (voices ? "Voice actor" : "Staff")].filter(Boolean).join(" · "),
          href: `#anime/person/${id}`, external: false, text: searchFold([name, native, ...(alt || [])].filter(Boolean).join(" ")) });
      }
    }
    if (games?.status === "fulfilled" && games.value) {
      // The Video Games catalog (IGDB): main games, remakes and remasters among the 6,000 most visited, plus companies.
      for (const [id, name, year, , type, pop] of games.value.games || []) {
        if (!Number.isInteger(id) || !name || [1, 2].includes(type) || !(pop && pop <= 6000)) continue;
        records.push({ group: "Video games", title: name, detail: year ? String(year) : "", href: `#games/game/${id}`, external: false, text: searchFold(name) });
      }
    }
    if (gameCompanies?.status === "fulfilled" && gameCompanies.value) {
      for (const [id, c] of Object.entries(gameCompanies.value.companies || {})) {
        const count = (c.developed || []).length + (c.published || []).length;
        if (!c.name || count < 5) continue;
        records.push({ group: "Game companies", title: c.name, detail: `${(c.developed || []).length} developed · ${(c.published || []).length} published`, href: `#games/company/${id}`, external: false, text: searchFold(c.name) });
      }
    }
    if (ufc?.status === "fulfilled" && ufc.value) {
      // UFC fighters with at least one UFC fight, linked to their hub profile.
      for (const fighter of ufc.value.fighters || []) {
        if (!fighter.nf || !/^[a-z0-9-]{1,40}$/.test(fighter.id || "") || !fighter.n) continue;
        const record = Array.isArray(fighter.rec) ? `${fighter.rec[0]}-${fighter.rec[1]}${fighter.rec[2] ? `-${fighter.rec[2]}` : ""} UFC` : "";
        records.push({ group: "UFC fighters", title: fighter.n, detail: [fighter.champ ? `${fighter.champ} champion` : fighter.div, record, fighter.act ? "" : "inactive"].filter(Boolean).join(" · "),
          href: `#sports/ufc/fighter/${fighter.id}`, external: false, text: searchFold([fighter.n, fighter.nk || ""].join(" ")) });
      }
    }
    if (nbaPlayers.status === "fulfilled" && nbaPlayers.value) {
      for (const player of nbaPlayers.value.players || []) {
        const years = player.a ? `${player.from - 1}–now` : `${player.from - 1}–${player.to}`;
        records.push({ group: "NBA players", title: player.n, detail: [player.pos, years, (player.t || []).slice(0, 3).join(", "), player.ppg != null ? `${player.ppg} PPG` : ""].filter(Boolean).join(" · "),
          href: `#sports/players/${player.id}`, external: false, text: searchFold([player.n, player.c, ...(player.t || [])].join(" ")) });
      }
    }
    return records;
  });
  return searchRemotePromise;
}

// Exact team names, nicknames and codes win over headlines and player mentions.
function searchRank(records, query, limitPerGroup = 6) {
  const words = searchFold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const folded = words.join(" ");
  const scored = [];
  const seen = new Set();
  for (const record of records) {
    if (!words.every((word) => record.text.includes(word))) continue;
    const key = `${record.group}|${record.title}|${record.href}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const title = searchFold(record.title);
    const teamMatch = record.teamAliases && (title === folded || title.endsWith(" " + folded) || record.teamAliases.includes(folded));
    const score = teamMatch ? -1 : title === folded ? 0 : title.startsWith(folded) ? 1 : words.every((word) => title.includes(word)) ? 2 : 3;
    scored.push({ record, score });
  }
  scored.sort((a, b) => a.score - b.score || a.record.title.length - b.record.title.length);
  const counts = new Map();
  const groups = new Map();
  for (const { record } of scored) {
    const count = counts.get(record.group) || 0;
    counts.set(record.group, count + 1);
    if (count >= limitPerGroup) continue;
    if (!groups.has(record.group)) groups.set(record.group, []);
    groups.get(record.group).push(record);
  }
  return [...groups.entries()].map(([group, items]) => ({ group, items, total: counts.get(group) }));
}

function createSiteSearch({ getEntries, channelList }) {
  const dialog = element("dialog", "site-search");
  dialog.setAttribute("aria-label", "Search everything");
  const form = element("form", "site-search-form");
  form.method = "dialog";
  const input = element("input");
  input.type = "search";
  input.placeholder = "Search teams, players, lists, concerts, headlines…";
  input.setAttribute("aria-label", "Search everything");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-controls", "site-search-results");
  input.setAttribute("aria-expanded", "true");
  input.autocomplete = "off";
  const close = element("button", "secondary", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  form.append(input, close);
  const status = element("p", "site-search-status");
  status.setAttribute("role", "status");
  const results = element("div", "site-search-results");
  results.id = "site-search-results";
  results.setAttribute("role", "listbox");
  dialog.append(form, status, results);
  document.body.append(dialog);

  let local = [];
  let teams = [];
  let loadingTeams = false;
  let remote = [];
  let remoteLoaded = false;
  let active = -1;
  const options = () => [...results.querySelectorAll("[role=option]")];
  function setActive(index) {
    const list = options();
    active = list.length ? (index + list.length) % list.length : -1;
    list.forEach((option, position) => option.setAttribute("aria-selected", String(position === active)));
    if (active >= 0) {
      input.setAttribute("aria-activedescendant", list[active].id);
      list[active].scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }
  function render(keepSelection = false) {
    const selected = keepSelection && active >= 0 ? options()[active] : null;
    const query = input.value.trim();
    results.replaceChildren();
    active = -1;
    input.removeAttribute("aria-activedescendant");
    if (!query) {
      status.textContent = "Search by team name, city or abbreviation, or find players, saved items and headlines.";
      return;
    }
    const groups = searchRank([...local, ...teams, ...remote], query);
    let index = 0;
    for (const { group, items, total } of groups) {
      const section = element("div", "site-search-group");
      section.setAttribute("role", "group");
      section.setAttribute("aria-label", group);
      section.append(element("h3", "", total > items.length ? `${group} · ${items.length} of ${total}` : group));
      for (const item of items) {
        const link = element("a", "site-search-result");
        link.href = item.href;
        link.id = `site-search-option-${index++}`;
        link.setAttribute("role", "option");
        link.setAttribute("aria-selected", "false");
        if (item.external) {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        link.append(element("strong", "", item.title));
        if (item.detail) link.append(element("small", "", item.detail));
        link.addEventListener("click", () => { if (!item.external) dialog.close(); });
        section.append(link);
      }
      results.append(section);
    }
    if (selected) {
      const position = options().findIndex((option) => option.href === selected.href && option.textContent === selected.textContent);
      if (position >= 0) setActive(position);
    }
    const count = groups.reduce((sum, group) => sum + group.total, 0);
    const loaded = remoteLoaded && !loadingTeams;
    status.textContent = count ? `${count} result${count === 1 ? "" : "s"}${loaded ? "" : " (more results loading)"}` : loaded ? "No matches." : "No matches yet. Still loading…";
  }
  input.addEventListener("input", () => render());
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = options()[active >= 0 ? active : 0];
      target?.click();
    }
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

  function open() {
    local = searchLocalRecords(getEntries(), channelList);
    if (!dialog.open) dialog.showModal();
    input.select();
    // Load team links independently of the larger news and entertainment catalogs.
    if (!teams.length && !loadingTeams && typeof leagueHubFetch === "function") {
      loadingTeams = true;
      leagueHubFetch(new URL("data/players/teams.json", location.href).href).then((index) => {
        teams = searchLeagueTeams(index);
      }).catch((error) => console.warn("Search: team directory unavailable.", error)).finally(() => {
        loadingTeams = false;
        if (dialog.open) render(true);
      });
    }
    render();
    if (remoteLoaded) return;
    searchRemoteRecords().then((records) => {
      remote = records;
      remoteLoaded = true;
      if (dialog.open) render(true);
    });
  }
  document.addEventListener("keydown", (event) => {
    const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
    if ((event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      open();
    }
  });
  return { open, dialog };
}
