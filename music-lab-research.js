// Music Lab producer research: profile tabs (overview, start here, credits, career, interviews, notes), research tools
// (artist → producers, producer comparison, shared producers, unexplored work), collaboration pairs, the directory
// and dashboard sections. Loaded with music-lab.js; the catalog and queries live in music-lab-data.js.
//
// Every count here is of documented catalog entries (MusicBrainz, Discogs, Genius and the curated, sourced layer).
// A missing credit means it isn't documented in this catalog, not that it didn't happen.

(function musicLabResearchStyles() {
  if (document.getElementById("music-research-css")) return;
  const link = document.createElement("link");
  link.id = "music-research-css";
  link.rel = "stylesheet";
  link.href = "music-research.css";
  document.head.append(link);
})();

const musicLabProfileTabs = [["overview", "Overview"], ["start", "Start here"], ["credits", "Credits"], ["career", "Career"], ["interviews", "Interviews & breakdowns"], ["notes", "Notes"]];
const musicLabSourceOptions = [["all", "All sources"], ["musicbrainz", "MusicBrainz"], ["discogs", "Discogs"], ["genius", "Genius"], ["curated", "Curated"]];
const musicLabKindLabels = { person: "Individual", team: "Production team", group: "Group" };

// ---------- Small helpers ----------

function musicLabPersonHref(personKey, snapshot = musicLabSnapshot) {
  if (!personKey) return "#music/people";
  if (snapshot?.byKey?.has(personKey)) return `#music/person/${personKey}`;
  const tracked = musicLabResolvePerson(personKey, snapshot);
  if (tracked) return `#music/person/${tracked.id}`;
  if (musicLabIsMbid(personKey)) return `#music/person/${personKey}`;
  return `#music/search/${encodeURIComponent(personKey.startsWith("name:") ? personKey.slice(5) : personKey)}`;
}

function musicLabSongHref(song) {
  if (song.recording?.id) return `#music/song/${song.recording.id}`;
  return song.recording?.externalUrl || song.recording?.discogsTrack?.url || "";
}

function musicLabSongLink(song, className = "music-credit-title") {
  const href = musicLabSongHref(song);
  if (!href) return element("span", className, song.title);
  return href.startsWith("#") ? musicLabLink(song.title, href, className) : musicLabExternal(`${song.title} ↗`, href, className);
}

function musicLabQueryHref(base, params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value && value !== "all"));
  return `${base}${query.toString() ? `?${query}` : ""}`;
}

function musicLabSetQuery(base, params) {
  const href = musicLabQueryHref(base, params);
  if (location.hash !== href) history.replaceState(null, "", href);
}

function musicLabCopyLinkButton(id) {
  const box = element("span", "music-copy");
  const button = element("button", "secondary", "Copy link to these results");
  button.type = "button";
  button.id = id;
  const status = element("span", "music-status");
  status.setAttribute("role", "status");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = "Link copied.";
    } catch {
      status.textContent = location.href;
    }
  });
  box.append(button, status);
  return box;
}

function musicLabDateRangeFields(prefix, from, to) {
  const wrap = element("div", "field music-range");
  const label = element("span", "music-range-label", "Years");
  const make = (value, placeholder, name) => {
    const input = document.createElement("input");
    input.type = "number";
    input.inputMode = "numeric";
    input.min = "1950";
    input.max = "2100";
    input.placeholder = placeholder;
    input.value = value || "";
    input.id = `${prefix}-${name}`;
    input.setAttribute("aria-label", `${placeholder} year`);
    return input;
  };
  const fromInput = make(from, "From", "from");
  const toInput = make(to, "To", "to");
  wrap.append(label, fromInput, element("span", "", "–"), toInput);
  return { wrap, fromInput, toInput };
}

// One credit as a badge; when the source supplies evidence (link, retrieval date, original wording), it's attached.
function musicLabEvidenceBadge(role) {
  const evidence = role.evidence;
  const badge = musicLabRoleBadge(role);
  if (!evidence?.url) return badge;
  const link = musicLabExternal("", evidence.url, "music-evidence");
  const parts = [`${role.label} · ${musicLabSourceLabels[role.source] || role.source}`];
  if (role.as) parts.push(`credited as ${role.as}`);
  if (evidence.original && evidence.original.toLowerCase() !== role.label.toLowerCase()) parts.push(`source wording: “${evidence.original}”`);
  if (evidence.release) parts.push(`release: ${evidence.release}`);
  if (evidence.retrievedAt) parts.push(`retrieved ${String(evidence.retrievedAt).slice(0, 10)}`);
  link.title = parts.join(" · ");
  link.setAttribute("aria-label", `${parts.join(", ")} (opens the source)`);
  link.append(badge);
  return link;
}

function musicLabEvidenceList(roles) {
  const list = element("ul", "music-evidence-list");
  for (const role of roles) {
    const item = element("li");
    item.append(element("strong", "", role.label), ` · ${musicLabSourceLabels[role.source] || role.source}`);
    if (role.as) item.append(element("small", "", ` · credited as ${role.as}`));
    const evidence = role.evidence || {};
    if (evidence.original && evidence.original.toLowerCase() !== role.label.toLowerCase()) item.append(element("small", "", ` · source wording “${evidence.original}”`));
    if (evidence.retrievedAt) item.append(element("small", "", ` · retrieved ${String(evidence.retrievedAt).slice(0, 10)}`));
    if (evidence.url) item.append(" ", musicLabExternal("source", evidence.url, "music-text-link"));
    list.append(item);
  }
  return list;
}

function musicLabCoverage(person, snapshot = musicLabSnapshot) {
  const discogs = (person.discogsIds || []).length || (person.discogsUrls || []).length || person.external?.discogs?.length;
  const genius = person.external?.genius || person.songs.some((song) => song.roles.some((role) => role.source === "genius"));
  const curated = Object.keys(person.curated || {}).length > 0;
  return [
    ["MusicBrainz", Boolean(person.mbid), person.mbid ? `https://musicbrainz.org/artist/${person.mbid}` : `https://musicbrainz.org/search?type=artist&query=${encodeURIComponent(person.name)}`],
    ["Discogs", Boolean(discogs), (person.discogsUrls || [])[0] || `https://www.discogs.com/search/?type=artist&q=${encodeURIComponent(person.name)}`],
    ["Genius", Boolean(genius), person.external?.genius ? `https://genius.com/artists/${person.external.genius}` : `https://genius.com/search?q=${encodeURIComponent(person.name)}`],
    ["Curated", curated, ""],
  ];
}

function musicLabCoverageLine(person) {
  const line = element("ul", "music-coverage");
  line.setAttribute("aria-label", "Database coverage");
  for (const [name, linked, href] of musicLabCoverage(person)) {
    const item = element("li", linked ? "is-linked" : "is-missing");
    item.append(element("span", "music-sr", linked ? `${name}: linked` : `${name}: not linked`), element("span", "", `${linked ? "✓" : "—"} ${name}`));
    if (href) item.title = linked ? `Linked to ${name}` : `Not linked to ${name} yet. Search ${name}`;
    line.append(item);
  }
  return line;
}

function musicLabLatestDate(person, snapshot = musicLabSnapshot) {
  const stamps = [person.checkedAt, ...person.songs.map((song) => song.recording?.fetchedAt)].filter(Boolean).sort();
  return stamps.at(-1) || snapshot?.generatedAt || "";
}

function musicLabArtistCounts(songs) {
  const counts = new Map();
  for (const song of songs) {
    for (const artist of song.recording?.artists || song.song?.artists || []) {
      const key = artist.id ? `mb:${artist.id}` : `name:${musicLabNormalizeName(artist.name)}`;
      const record = counts.get(key) || { key, name: artist.name, count: 0 };
      record.count += 1;
      counts.set(key, record);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function musicLabArtistKeyFor(catalog, key) {
  if (catalog?.artists?.has(key)) return key;
  if (key?.startsWith("name:")) {
    const named = [...catalog.artists.values()].find((record) => musicLabNormalizeName(record.name) === key.slice(5));
    if (named) return named.key;
  }
  return key;
}

// ---------- Profile tabs ----------

function createMusicLabProfileTabs(person, active) {
  const nav = element("nav", "music-subtabs");
  nav.setAttribute("aria-label", `${person.name} profile sections`);
  for (const [tab, label] of musicLabProfileTabs) {
    if (person.live && ["start", "interviews"].includes(tab)) continue;
    const link = musicLabLink(label, `#music/person/${person.live ? person.mbid : person.id}/${tab}`);
    if (tab === active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  return nav;
}

function musicLabProfileOverview(person, snapshot) {
  const wrap = element("div", "music-tab-body");
  const identity = musicLabPanel("Identity & coverage", "music-identity-title");
  const facts = element("dl", "music-facts");
  const fact = (label, value) => {
    if (!value) return;
    facts.append(element("dt", "", label));
    const detail = element("dd");
    detail.append(value);
    facts.append(detail);
  };
  fact("Type", `${musicLabKindLabels[person.kind] || "Individual"}${person.kindSource === "musicbrainz" ? " (MusicBrainz type)" : person.kindSource === "config" ? " (documented in the Music Lab config)" : ""}`);
  const credited = new Set();
  for (const song of person.songs) for (const role of song.roles) if (role.as && role.as !== person.name) credited.add(role.as);
  if (person.aliases?.length) fact("Aliases & spellings", person.aliases.slice(0, 12).join(", "));
  if (credited.size) fact("Credited as", [...credited].slice(0, 12).join(", "));
  const teams = [...(person.curated?.teams || [])];
  if (teams.length) {
    const list = element("span");
    teams.forEach((team, index) => {
      if (index) list.append(", ");
      list.append(team.id ? musicLabLink(team.name, `#music/person/${team.id}`) : team.name, team.role ? ` (${team.role})` : "", " ", musicLabExternal("source", team.source.url, "music-text-link"));
    });
    fact("Team affiliations", list);
  }
  if (person.members?.length) {
    const list = element("span");
    person.members.forEach((member, index) => list.append(index ? ", " : "", snapshot?.byKey?.has(member) ? musicLabLink(snapshot.byKey.get(member).name, `#music/person/${member}`) : member));
    fact("Members", list);
  }
  const updated = musicLabLatestDate(person, snapshot);
  if (updated) fact("Last refreshed", musicLabFormatDate(String(updated).slice(0, 10)));
  identity.append(facts, musicLabCoverageLine(person));
  if (!person.mbid && !person.live) {
    identity.append(element("p", "music-banner", "No MusicBrainz record is linked to this profile yet, so it is built from Discogs, Genius, curated sourced credits and credits in this catalog that name them (matched by name or alias). Coverage is incomplete, not missing."));
  }
  if (person.note) identity.append(element("p", "music-source", person.note));
  wrap.append(identity);

  const roles = musicLabPanel("Main credited roles", "music-roles-title");
  const counts = musicLabRoleCounts(person.songs);
  if (counts.size) {
    const list = element("ul", "music-role-summary");
    for (const [category, count] of [...counts].sort((a, b) => b[1] - a[1])) {
      const item = element("li");
      item.append(musicLabLink(musicLabRoleLabels[category], `#music/person/${person.live ? person.mbid : person.id}/credits?role=${category}`, `music-role music-role-${category}`), element("strong", "", String(count)));
      list.append(item);
    }
    roles.append(list, element("p", "music-hint", "Songs with at least one credit in each role, across all sources."));
  } else {
    roles.append(musicLabEmpty("No credits are documented in this catalog yet."));
  }
  wrap.append(roles);

  const artists = musicLabPanel("Frequently credited artists", "music-freq-artists-title");
  const top = musicLabArtistCounts(person.songs).slice(0, 10);
  if (top.length) {
    const list = element("ul", "music-chip-list");
    for (const artist of top) {
      const item = element("li");
      const key = musicLabArtistKeyFor(snapshot?.catalog, artist.key);
      const link = musicLabLink(artist.name, musicLabQueryHref("#music/research/artist", { artist: key }), "music-chip");
      link.append(element("small", "", ` ${artist.count}`));
      link.setAttribute("aria-label", `${artist.name}: ${artist.count} documented song${artist.count === 1 ? "" : "s"}; open artist research`);
      item.append(link);
      list.append(item);
    }
    artists.append(list);
  } else {
    artists.append(musicLabEmpty("None documented yet."));
  }
  wrap.append(artists);

  if (!person.live && snapshot?.catalog) {
    const collaborators = musicLabPanel("Frequent collaborators", "music-freq-collab-title");
    collaborators.append(element("p", "music-hint", "People credited on the same songs (shared documented credits — not proof they were in the studio together)."));
    const pairs = musicLabPairs(snapshot.catalog, person.id).slice(0, 10);
    if (pairs.length) {
      const list = element("ul", "music-pair-list");
      for (const pair of pairs) {
        const item = element("li");
        item.append(musicLabLink(pair.name, musicLabPersonHref(pair.personKey, snapshot), "music-credit-title"),
          element("small", "", ` ${pair.songs.length} shared song${pair.songs.length === 1 ? "" : "s"} · ${[...pair.types].map((type) => musicLabRelationLabels[type]).join(", ")} `),
          musicLabLink("Details", `#music/pair/${encodeURIComponent(person.id)}/${encodeURIComponent(pair.personKey)}`, "music-text-link"));
        list.append(item);
      }
      collaborators.append(list);
    } else {
      collaborators.append(musicLabEmpty("No shared credits documented yet."));
    }
    wrap.append(collaborators);
  }
  return wrap;
}

// "Start here": curated picks when they exist, otherwise a clearly labeled pick from documented credits.
function musicLabAutoPicks(person) {
  // Creative credits (writing, production, arrangement, engineering) represent a producer's work better than
  // performance-only credits, so those are used when there are any.
  const usable = person.songs.filter((song) => song.recording && song.versionType !== "remix" && song.versionType !== "instrumental");
  const creative = usable.filter((song) => song.roles.some((role) => !["performance", "other"].includes(role.category)));
  const songs = creative.length ? creative : usable;
  if (!songs.length) return [];
  const date = (song) => musicLabSongDate(song.song || { date: song.recording?.release?.date || song.recording?.date });
  const dated = songs.filter((song) => date(song)).sort((a, b) => date(a).localeCompare(date(b)));
  const picks = [];
  const add = (song, why) => {
    if (song && !picks.some((pick) => pick.song.key === song.key)) picks.push({ song, why });
  };
  if (dated.length) add(dated[0], `Earliest credit in this catalog (${musicLabYear(date(dated[0]))}) — not necessarily where their career began.`);
  if (dated.length > 1) add(dated.at(-1), `Most recent credit in this catalog (${musicLabYear(date(dated.at(-1)))}).`);
  const bySources = [...songs].sort((a, b) => new Set(b.roles.map((role) => role.source)).size - new Set(a.roles.map((role) => role.source)).size);
  if (bySources[0]) add(bySources[0], `Credited in ${new Set(bySources[0].roles.map((role) => role.source)).size} sources (${[...new Set(bySources[0].roles.map((role) => musicLabSourceLabels[role.source]))].join(", ")}).`);
  const topArtist = musicLabArtistCounts(songs)[0];
  if (topArtist) {
    const song = songs.find((item) => (item.recording?.artists || []).some((artist) => artist.name === topArtist.name) && !picks.some((pick) => pick.song.key === item.key));
    add(song, `With ${topArtist.name}, their most frequently credited artist here (${topArtist.count} songs).`);
  }
  const production = songs.find((song) => song.roles.some((role) => role.category === "production") && !picks.some((pick) => pick.song.key === song.key));
  add(production, "A documented production credit.");
  for (const song of songs) {
    if (picks.length >= 5) break;
    add(song, "Another documented credit.");
  }
  return picks.slice(0, 5);
}

function musicLabStartHere(person, snapshot) {
  const panel = musicLabPanel("Start here", "music-start-title");
  const curated = person.curated?.startHere || [];
  const list = element("ol", "music-start-list");
  if (curated.length) {
    panel.append(element("p", "music-hint", "Hand-picked representative tracks, each with a note on why it’s here."));
    for (const pick of curated) {
      const item = element("li", "music-start");
      const recording = pick.recording ? snapshot?.recordings?.[pick.recording] : null;
      item.append(recording ? musicLabLink(pick.title, `#music/song/${recording.id}`, "music-credit-title") : element("strong", "music-credit-title", pick.title),
        element("span", "music-credit-meta", pick.artist), element("p", "", pick.why));
      const listen = element("div", "music-listen");
      if (pick.url) listen.append(musicLabExternal("Listen ↗", pick.url, "music-listen-link"));
      else if (recording) listen.append(musicLabListenLinks(recording));
      else listen.append(musicLabExternal("Search YouTube", `https://www.youtube.com/results?search_query=${encodeURIComponent(`${pick.artist} ${pick.title}`)}`, "music-listen-link"));
      item.append(listen);
      list.append(item);
    }
    panel.append(list);
    return panel;
  }
  const picks = musicLabAutoPicks(person);
  if (!picks.length) {
    panel.append(musicLabEmpty("No representative tracks have been curated, and no credits with song details are documented yet."));
    return panel;
  }
  panel.append(element("p", "music-banner", "Selected automatically from documented credits — not a curated “essentials” list. Each note says why the song was picked."));
  for (const { song, why } of picks) {
    const item = element("li", "music-start");
    item.append(musicLabSongLink(song), element("span", "music-credit-meta", `${musicLabArtistLine(song.recording.artists)} · ${musicLabFormatDate(song.recording.release?.date || song.recording.date)}`), element("p", "", why));
    const roles = element("div", "music-roles");
    song.roles.forEach((role) => roles.append(musicLabEvidenceBadge(role)));
    item.append(roles);
    if (song.recording.id) item.append(musicLabListenLinks(song.recording));
    list.append(item);
  }
  panel.append(list);
  return panel;
}

// Credits: searchable, filterable, as cards or a compact table, with a link that keeps the filters.
function createMusicLabCredits(person, id, params = new URLSearchParams()) {
  const panel = musicLabPanel("Credits", "music-credits-title");
  const filters = musicLabUi.profile.id === id && !params.toString()
    ? musicLabUi.profile
    : (musicLabUi.profile = { id, role: params.get("role") || "all", source: params.get("source") || "all", artist: params.get("artist") || "all",
      from: params.get("from") || "", to: params.get("to") || "", type: params.get("type") || "all", version: params.get("version") || "all",
      query: params.get("q") || "", sort: params.get("sort") || "newest", view: params.get("view") || "cards" });
  const songs = person.songs;
  const artists = new Map();
  for (const song of songs) for (const artist of song.recording?.artists || []) artists.set(artist.id || `name:${musicLabNormalizeName(artist.name)}`, artist.name);
  const controls = element("div", "music-filters");
  const role = bowlingLikeSelect("music-filter-role", "Role", [["all", "All roles"], ...musicLabRoles], filters.role);
  const artist = bowlingLikeSelect("music-filter-artist", "Performing artist", [["all", "All artists"], ...[...artists].sort((a, b) => a[1].localeCompare(b[1]))], filters.artist);
  const sourceSelect = bowlingLikeSelect("music-filter-source", "Source", musicLabSourceOptions, filters.source);
  const type = bowlingLikeSelect("music-filter-type", "Release type", [["all", "All release types"], ["Album", "Album"], ["EP", "EP"], ["Single", "Single"], ["other", "Other / unknown"]], filters.type);
  const version = bowlingLikeSelect("music-filter-version", "Versions", [["all", "All versions"], ["original", "Originals only"], ["other", "Remixes, live & alternates"]], filters.version);
  const sort = bowlingLikeSelect("music-filter-sort", "Order", [["newest", "Newest first"], ["oldest", "Oldest first"], ["title", "Title A–Z"], ["sources", "Most sources"]], filters.sort);
  const view = bowlingLikeSelect("music-filter-view", "View", [["cards", "Cards"], ["table", "Compact table"]], filters.view);
  const range = musicLabDateRangeFields("music-filter", filters.from, filters.to);
  const queryField = element("div", "field");
  const queryLabel = element("label", "", "Search");
  queryLabel.htmlFor = "music-filter-query";
  const query = document.createElement("input");
  query.type = "search";
  query.id = "music-filter-query";
  query.placeholder = "Song, album or artist";
  query.value = filters.query;
  queryField.append(queryLabel, query);
  controls.append(role.field, sourceSelect.field, artist.field, range.wrap, type.field, version.field, sort.field, view.field, queryField);
  const count = element("p", "music-count");
  count.setAttribute("aria-live", "polite");
  const results = element("div", "music-credit-results");
  const base = `#music/person/${person.live ? person.mbid : person.id}/credits`;
  const releaseType = (song) => {
    const group = song.recording?.release?.group || {};
    return ["Album", "EP", "Single"].includes(group.type) ? group.type : "other";
  };
  const date = (song) => song.recording?.release?.date || song.recording?.date || "";
  const render = () => {
    musicLabSetQuery(base, { role: filters.role, source: filters.source, artist: filters.artist, from: filters.from, to: filters.to, type: filters.type,
      version: filters.version, q: filters.query, sort: filters.sort === "newest" ? "" : filters.sort, view: filters.view === "cards" ? "" : filters.view });
    const text = musicLabNormalizeName(filters.query);
    let rows = songs.filter((song) => {
      const recording = song.recording;
      const roles = filters.source === "all" ? song.roles : song.roles.filter((item) => item.source === filters.source);
      if (!roles.length) return false;
      if (filters.role !== "all" && !roles.some((item) => item.category === filters.role)) return false;
      if (filters.artist !== "all" && !(recording?.artists || []).some((item) => (item.id || `name:${musicLabNormalizeName(item.name)}`) === filters.artist)) return false;
      const year = Number(musicLabYear(date(song)));
      if ((filters.from || filters.to) && (!year || (filters.from && year < Number(filters.from)) || (filters.to && year > Number(filters.to)))) return false;
      if (filters.type !== "all" && releaseType(song) !== filters.type) return false;
      if (filters.version === "original" && song.versionType && song.versionType !== "original") return false;
      if (filters.version === "other" && (!song.versionType || song.versionType === "original")) return false;
      if (text && !musicLabNormalizeName(`${song.title} ${recording?.release?.group?.title || ""} ${musicLabArtistLine(recording?.artists)}`).includes(text)) return false;
      return true;
    });
    const sourceCount = (song) => new Set(song.roles.map((item) => item.source)).size;
    rows = rows.sort(filters.sort === "title" ? (a, b) => a.title.localeCompare(b.title)
      : filters.sort === "oldest" ? (a, b) => (date(a) || "9999").localeCompare(date(b) || "9999") || a.title.localeCompare(b.title)
        : filters.sort === "sources" ? (a, b) => sourceCount(b) - sourceCount(a) || date(b).localeCompare(date(a))
          : (a, b) => date(b).localeCompare(date(a)) || a.title.localeCompare(b.title));
    count.textContent = filters.role === "vocalProduction" && !rows.length
      ? "No vocal-production credits found. MusicBrainz doesn’t track this role; Discogs, Genius and curated sources list it when documented."
      : `${rows.length} of ${songs.length} documented song${songs.length === 1 ? "" : "s"}`;
    results.replaceChildren(filters.view === "table" ? musicLabCreditTable(rows, filters) : musicLabCreditCards(rows, filters, person));
    if (!rows.length) results.append(musicLabEmpty(songs.length ? "No credits match these filters." : "No song credits are documented for this person yet."));
  };
  const bind = (select, field) => select.addEventListener("change", () => {
    filters[field] = select.value;
    render();
  });
  bind(role.select, "role");
  bind(sourceSelect.select, "source");
  bind(artist.select, "artist");
  bind(type.select, "type");
  bind(version.select, "version");
  bind(sort.select, "sort");
  bind(view.select, "view");
  for (const [input, field] of [[range.fromInput, "from"], [range.toInput, "to"]]) {
    input.addEventListener("change", () => {
      filters[field] = /^\d{4}$/.test(input.value) ? input.value : "";
      render();
    });
  }
  query.addEventListener("input", () => {
    filters.query = query.value;
    render();
  });
  render();
  panel.append(controls, element("div", "music-actions"), count, results);
  panel.querySelector(".music-actions").append(musicLabCopyLinkButton("music-credits-copy"));
  panel.append(element("p", "music-source", "Each badge links to its source; hover or focus it for the exact credited role, the original wording and when it was retrieved. Remasters and repeated pressings count once; remixes, live and alternate versions are listed separately."));
  return panel;
}

function musicLabVersionBadge(song) {
  if (!song.versionType || song.versionType === "original") return null;
  return element("span", "music-version", musicLabVersionLabels[song.versionType]);
}

function musicLabCreditCards(rows, filters, person) {
  const list = element("ol", "music-credit-list");
  for (const song of rows) {
    const recording = song.recording;
    const item = element("li", "music-credit");
    item.append(musicLabImage(recording ? musicLabCover(recording.release) : "", "", "music-credit-cover", "♪"));
    const body = element("div", "music-credit-body");
    const titleRow = element("span", "music-title-row");
    titleRow.append(recording ? musicLabSongLink(song) : element("span", "music-credit-title", song.title));
    const version = musicLabVersionBadge(song);
    if (version) titleRow.append(version);
    body.append(titleRow);
    if (recording) {
      const line = element("span", "music-credit-meta");
      line.append(musicLabArtistLine(recording.artists) || "Unknown artist");
      if (recording.release?.group?.title) {
        line.append(" · ");
        line.append(recording.release.id ? musicLabLink(recording.release.group.title, `#music/album/${recording.release.id}`) : recording.release.group.title);
      }
      if (song.discogsOnly) line.append(" · Discogs only");
      if (song.curatedOnly) line.append(" · Curated source");
      line.append(` · ${musicLabFormatDate(recording.release?.date || recording.date)}`);
      if (song.versions > 1) line.append(` · ${song.versions} database entries combined`);
      body.append(line);
    } else {
      body.append(element("span", "music-credit-meta", person.live ? "Song details not loaded yet" : "Details unavailable: MusicBrainz lists the credit but its song details haven’t been collected yet"));
    }
    const roles = element("div", "music-roles");
    (filters.source === "all" ? song.roles : song.roles.filter((role) => role.source === filters.source)).forEach((role) => roles.append(musicLabEvidenceBadge(role)));
    body.append(roles);
    if (song.song?.disputes?.length) body.append(musicLabDisputes(song.song.disputes));
    item.append(body);
    list.append(item);
  }
  return list;
}

function musicLabCreditTable(rows, filters) {
  const wrap = element("div", "music-table-wrap");
  const table = element("table", "music-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const label of ["Song", "Artist", "Release", "Date", "Credited role", "Source", ""]) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  const explored = musicLabExploredKeys();
  for (const song of rows) {
    const roles = filters.source === "all" ? song.roles : song.roles.filter((role) => role.source === filters.source);
    roles.forEach((role, index) => {
      const row = element("tr", index ? "is-continued" : "");
      const title = element("td");
      if (!index) {
        title.append(musicLabSongLink(song, ""));
        const version = musicLabVersionBadge(song);
        if (version) title.append(" ", version);
      }
      row.append(title, element("td", "", index ? "" : musicLabArtistLine(song.recording?.artists)), element("td", "", index ? "" : song.recording?.release?.group?.title || song.recording?.release?.title || ""),
        element("td", "", index ? "" : musicLabYear(song.recording?.release?.date || song.recording?.date) || "—"));
      const roleCell = element("td");
      roleCell.append(element("span", `music-role music-role-${role.category}`, role.label));
      if (role.as) roleCell.append(element("small", "", ` as ${role.as}`));
      if (role.evidence?.original && role.evidence.original.toLowerCase() !== role.label.toLowerCase()) roleCell.append(element("small", "", ` (“${role.evidence.original}”)`));
      const sourceCell = element("td");
      sourceCell.append(role.evidence?.url ? musicLabExternal(musicLabSourceLabels[role.source] || role.source, role.evidence.url) : musicLabSourceLabels[role.source] || role.source);
      if (role.evidence?.retrievedAt) sourceCell.append(element("small", "", ` ${String(role.evidence.retrievedAt).slice(0, 10)}`));
      const action = element("td");
      if (!index && song.libKey) action.append(musicLabExploreButton(song, explored));
      row.append(roleCell, sourceCell, action);
      body.append(row);
    });
  }
  table.append(head, body);
  wrap.append(table);
  return wrap;
}

function musicLabSongRef(song) {
  const recording = song.recording || {};
  return { key: song.libKey || (recording.id ? `song:${recording.id}` : ""), title: song.title, subtitle: musicLabArtistLine(recording.artists), image: recording.id ? musicLabCover(recording.release) : "" };
}

function musicLabExploreButton(song, explored = musicLabExploredKeys()) {
  const ref = musicLabSongRef(song);
  const done = explored.has(ref.key) || Boolean(song.recording?.id && explored.has(`song:${song.recording.id}`));
  const button = element("button", done ? "music-toggle is-on music-mini" : "secondary music-toggle music-mini", done ? "Explored" : "Mark explored");
  button.type = "button";
  button.id = `music-explore-${ref.key.replace(/[^a-z0-9]/gi, "-")}`;
  button.setAttribute("aria-pressed", String(done));
  button.setAttribute("aria-label", `${done ? "Explored" : "Mark explored"}: ${song.title}`);
  button.addEventListener("click", () => {
    musicLabUpdateItem(ref, { discoveredAt: done ? "" : new Date().toISOString() });
    musicLabRefresh(button.id);
  });
  return button;
}

function musicLabDisputes(disputes) {
  const box = element("div", "music-dispute");
  for (const dispute of disputes) {
    box.append(element("strong", "", `Conflicting claims about ${dispute.person}`));
    const list = element("ul");
    for (const claim of dispute.claims) {
      const item = element("li");
      item.append(`${claim.role} — `, musicLabExternal(claim.source.publisher || "source", claim.source.url));
      list.append(item);
    }
    box.append(list);
    if (dispute.note) box.append(element("small", "", dispute.note));
  }
  return box;
}

// Career: documented credits by year, sourced milestones, and how partnerships and roles change.
function musicLabCareer(person, params) {
  const wrap = element("div", "music-tab-body");
  const panel = musicLabPanel("Career timeline", "music-career-title");
  const dated = person.songs.filter((song) => musicLabYear(song.recording?.release?.date || song.recording?.date));
  if (!dated.length && !(person.curated?.milestones || []).length) {
    panel.append(musicLabEmpty("No dated credits or sourced milestones are documented yet."));
    wrap.append(panel);
    return wrap;
  }
  const artistFilter = params.get("artist") || "all";
  const topArtists = musicLabArtistCounts(dated).slice(0, 30);
  const artist = bowlingLikeSelect("music-career-artist", "Focus on an artist", [["all", "All artists"], ...topArtists.map((item) => [item.key, `${item.name} (${item.count})`])], artistFilter);
  artist.select.addEventListener("change", () => {
    location.hash = musicLabQueryHref(`#music/person/${person.live ? person.mbid : person.id}/career`, { artist: artist.select.value });
  });
  const filtered = dated.filter((song) => artistFilter === "all" || (song.recording?.artists || []).some((item) => (item.id ? `mb:${item.id}` : `name:${musicLabNormalizeName(item.name)}`) === artistFilter));
  const years = new Map();
  for (const song of filtered) {
    const year = musicLabYear(song.recording.release?.date || song.recording.date);
    const entry = years.get(year) || { year, songs: [], roles: new Map(), artists: new Map() };
    entry.songs.push(song);
    for (const category of new Set(song.roles.map((role) => role.category))) entry.roles.set(category, (entry.roles.get(category) || 0) + 1);
    for (const item of song.recording.artists || []) entry.artists.set(item.name, (entry.artists.get(item.name) || 0) + 1);
    years.set(year, entry);
  }
  const first = [...filtered].sort((a, b) => (a.recording.release?.date || a.recording.date).localeCompare(b.recording.release?.date || b.recording.date))[0];
  if (first) {
    panel.append(element("p", "music-hint", `Earliest credit in this catalog: ${first.title} (${musicLabFormatDate(first.recording.release?.date || first.recording.date)}). That’s the earliest documented here, not necessarily when their career began.`));
  }
  panel.append(artist.field);
  const milestones = (person.curated?.milestones || []).map((item) => ({ ...item, year: item.date.slice(0, 4) }));
  const allYears = [...new Set([...years.keys(), ...milestones.map((item) => item.year)])].sort().reverse();
  const max = Math.max(1, ...[...years.values()].map((entry) => entry.songs.length));
  const table = element("div", "music-table-wrap");
  const grid = element("table", "music-table music-career-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const label of ["Year", "Documented songs", "Roles", "Artists", "Milestones"]) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  for (const year of allYears) {
    const entry = years.get(year);
    const row = element("tr");
    row.append(element("th", "", year));
    const countCell = element("td");
    if (entry) {
      const bar = element("span", "music-bar");
      bar.style.setProperty("--value", String(entry.songs.length / max));
      countCell.append(bar, musicLabLink(String(entry.songs.length), musicLabQueryHref(`#music/person/${person.live ? person.mbid : person.id}/credits`, { from: year, to: year, artist: artistFilter.startsWith("mb:") ? artistFilter.slice(3) : artistFilter === "all" ? "" : artistFilter })));
    } else {
      countCell.append("—");
    }
    const rolesCell = element("td");
    if (entry) for (const [category, count] of [...entry.roles].sort((a, b) => b[1] - a[1])) rolesCell.append(element("span", `music-role music-role-${category}`, `${musicLabRoleLabels[category]} ${count}`), " ");
    const artistsCell = element("td", "", entry ? [...entry.artists].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, count]) => `${name}${count > 1 ? ` (${count})` : ""}`).join(", ") : "");
    const milestoneCell = element("td");
    for (const milestone of milestones.filter((item) => item.year === year)) {
      const line = element("p", "music-milestone");
      line.append(`${milestone.text} `, musicLabExternal("source", milestone.source.url, "music-text-link"));
      milestoneCell.append(line);
    }
    row.append(countCell, rolesCell, artistsCell, milestoneCell);
    body.append(row);
  }
  grid.append(head, body);
  table.append(grid);
  panel.append(table, element("p", "music-source", "Years come from release dates of documented credits; milestones come from the curated, sourced layer. Gaps can mean undocumented work rather than inactivity."));
  wrap.append(panel);
  return wrap;
}

function musicLabInterviews(person) {
  const panel = musicLabPanel("Interviews & breakdowns", "music-interviews-title");
  const items = person.curated?.interviews || [];
  if (items.length) {
    const list = element("ul", "music-link-list");
    for (const item of [...items].sort((a, b) => (b.date || "").localeCompare(a.date || ""))) {
      const entry = element("li");
      entry.append(musicLabExternal(item.title, item.url, "music-credit-title"),
        element("span", "music-credit-meta", [musicLabCapitalize(item.kind), item.publisher, item.date ? musicLabFormatDate(item.date) : "", item.timestamp ? `from ${item.timestamp}` : ""].filter(Boolean).join(" · ")));
      if (item.description) entry.append(element("p", "", item.description));
      list.append(entry);
    }
    panel.append(list);
  } else {
    panel.append(musicLabEmpty("No interviews, studio sessions or production breakdowns have been curated for this person yet."));
  }
  const searches = element("div", "music-actions");
  searches.append(element("span", "music-meta", "Search elsewhere (not curated):"),
    musicLabExternal("YouTube interviews", `https://www.youtube.com/results?search_query=${encodeURIComponent(`${person.name} producer interview`)}`, "music-text-link"),
    musicLabExternal("Studio sessions", `https://www.youtube.com/results?search_query=${encodeURIComponent(`${person.name} studio session making of`)}`, "music-text-link"));
  panel.append(searches, element("p", "music-source", "Curated links are added in scripts/music_lab_curated.json with a title, URL, outlet or channel, date and optional timestamp."));
  return panel;
}

// Notes: the profile note plus timestamped, tagged observations about specific songs (personal, never credits).
function musicLabNotesTab(person, ref) {
  const wrap = element("div", "music-tab-body");
  const notes = musicLabPanel("Your notes", "music-profile-notes-title");
  notes.append(element("p", "music-hint", "Personal listening notes — kept apart from the documented credits."), musicLabNoteEditor(ref, musicLabItem(ref.key), "Profile notes", "profile"));
  wrap.append(notes, createMusicLabObservations({ person, ref, songs: person.songs.filter((song) => song.libKey || song.recording?.id) }));
  return wrap;
}

function createMusicLabObservations({ person = null, ref = null, songs = [], song = null }) {
  const panel = musicLabPanel("Listening observations", "music-observations-title");
  panel.append(element("p", "music-hint", "Timestamped notes on specific songs — what you hear in the drums, bass, harmony or vocal production. These are your observations, not credits."));
  const state = musicLabGetState();
  const songKey = (item) => item.libKey || (item.recording?.id ? `song:${item.recording.id}` : "");
  const observations = state.observations.filter((item) => (ref ? item.person === ref.key : true) && (song ? item.song === songKey(song) : true))
    .sort((a, b) => a.song.localeCompare(b.song) || a.at.localeCompare(b.at, undefined, { numeric: true }) || b.updatedAt.localeCompare(a.updatedAt));
  const form = element("form", "music-observation-form");
  form.noValidate = true;
  let songSelect = null;
  if (!song) {
    const choices = songs.map((item) => [songKey(item), `${item.title} — ${musicLabArtistLine(item.recording?.artists)}`]).filter(([key]) => key);
    if (!choices.length) {
      if (!observations.length) panel.append(musicLabEmpty(person ? "Observations attach to a song; none of this person’s songs have details yet." : "Add observations from a producer’s Notes tab or a song page."));
    } else {
      songSelect = bowlingLikeSelect("music-observation-song", "Song", choices.sort((a, b) => a[1].localeCompare(b[1])), choices[0][0]);
      form.append(songSelect.field);
    }
  }
  const time = document.createElement("input");
  time.id = "music-observation-time";
  time.placeholder = "1:23";
  time.inputMode = "numeric";
  time.pattern = "\\d{1,2}(:\\d{2}){1,2}";
  const timeField = element("div", "field");
  const timeLabel = element("label", "", "Timestamp (optional)");
  timeLabel.htmlFor = time.id;
  timeField.append(timeLabel, time);
  const text = document.createElement("textarea");
  text.id = "music-observation-text";
  text.maxLength = 2000;
  text.placeholder = "e.g. The second verse drops the kick and leaves the 808 alone";
  const textField = element("div", "field music-span-all");
  const textLabel = element("label", "", "Observation");
  textLabel.htmlFor = text.id;
  textField.append(textLabel, text);
  const tags = element("fieldset", "music-tags music-span-all");
  tags.append(element("legend", "", "Tags (optional)"));
  for (const tag of musicLabObservationTags) {
    const label = element("label", "music-tag");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = tag;
    label.append(box, ` ${tag}`);
    tags.append(label);
  }
  const save = element("button", "", "Save observation");
  save.type = "submit";
  const status = element("p", "music-status");
  status.setAttribute("role", "status");
  form.append(timeField, textField, tags, save, status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!text.value.trim()) {
      status.textContent = "Write what you noticed.";
      text.focus();
      return;
    }
    if (time.value && !/^\d{1,2}(:\d{2}){1,2}$/.test(time.value.trim())) {
      status.textContent = "Use a timestamp like 1:23.";
      time.focus();
      return;
    }
    const target = song || songs.find((item) => songKey(item) === songSelect?.select.value);
    if (!target) return;
    musicLabCommit((next, now) => {
      next.observations.push({ id: musicLabId("obs"), song: songKey(target), songTitle: target.title, songSubtitle: musicLabArtistLine(target.recording?.artists),
        person: ref?.key || "", at: time.value.trim(), tags: [...tags.querySelectorAll("input:checked")].map((box) => box.value), text: text.value.trim(), createdAt: now, updatedAt: now });
    });
    musicLabRefresh("music-observations-title");
  });
  if (song || songSelect) panel.append(form);
  if (observations.length) {
    const list = element("ul", "music-observation-list");
    for (const observation of observations) {
      const item = element("li");
      const head = element("div", "music-observation-head");
      const href = observation.song.startsWith("song:") && musicLabIsMbid(observation.song.slice(5)) ? `#music/song/${observation.song.slice(5)}` : "";
      head.append(href ? musicLabLink(observation.songTitle || "Song", href, "music-credit-title") : element("strong", "", observation.songTitle || "Song"));
      if (observation.at) head.append(element("span", "music-timestamp", observation.at));
      for (const tag of observation.tags) head.append(element("span", "music-tag-chip", tag));
      const remove = element("button", "secondary music-mini", "Delete");
      remove.type = "button";
      remove.setAttribute("aria-label", `Delete observation on ${observation.songTitle}${observation.at ? ` at ${observation.at}` : ""}`);
      remove.addEventListener("click", () => {
        musicLabCommit((next) => {
          next.observations = next.observations.filter((other) => other.id !== observation.id);
          next.deletedObservationIds = [...new Set([...next.deletedObservationIds, observation.id])];
        });
        musicLabRefresh("music-observations-title");
      });
      head.append(remove);
      item.append(head, element("p", "", observation.text), element("small", "music-meta", `Your observation · ${new Date(observation.updatedAt || observation.createdAt).toLocaleDateString()}`));
      list.append(item);
    }
    panel.append(list);
  }
  return panel;
}

// ---------- Research tools ----------

const musicLabResearchTools = [
  ["artist", "Artist → producers", "Pick an artist and see who is credited on their songs, by role and year."],
  ["compare", "Compare producers", "Shared songs and artists for two producers, with each one’s role."],
  ["shared", "Shared producers", "Producers and songwriters credited with two artists, with the supporting tracks."],
  ["unexplored", "Unexplored work", "Documented tracks by a followed producer you haven’t marked explored, as a listening queue."],
];

function musicLabArtistOptions(catalog) {
  return [...catalog.artists.values()].filter((artist) => artist.songs.size).sort((a, b) => b.songs.size - a.songs.size || a.name.localeCompare(b.name));
}

function musicLabArtistPicker(id, label, catalog, value) {
  const options = musicLabArtistOptions(catalog);
  const field = element("div", "field");
  const labelNode = element("label", "", label);
  labelNode.htmlFor = id;
  const input = document.createElement("input");
  input.id = id;
  input.setAttribute("list", `${id}-list`);
  input.placeholder = "Type an artist";
  input.autocomplete = "off";
  input.value = catalog.artists.get(value)?.name || "";
  const list = document.createElement("datalist");
  list.id = `${id}-list`;
  for (const artist of options.slice(0, 600)) {
    const option = document.createElement("option");
    option.value = artist.name;
    option.label = `${artist.songs.size} documented song${artist.songs.size === 1 ? "" : "s"}`;
    list.append(option);
  }
  field.append(labelNode, input, list);
  const read = () => musicLabMatchArtist(catalog, input.value)?.key || "";
  return { field, input, read };
}

function musicLabProducerOptions(snapshot) {
  const followed = new Set(musicLabGetState().items.filter((item) => item.following).map((item) => item.key.slice(7)));
  return snapshot.people.map((person) => [person.id, `${person.name}${followed.has(person.id) ? " ★" : ""}`]).sort((a, b) => a[1].localeCompare(b[1]));
}

function musicLabSongListCell(catalog, songKeys, limit = 6) {
  const box = element("div", "music-song-cell");
  const songs = [...songKeys].map((key) => catalog.songs.get(key)).filter(Boolean).sort((a, b) => musicLabSongDate(b).localeCompare(musicLabSongDate(a)));
  const list = element("ul", "music-inline-songs");
  for (const song of songs.slice(0, limit)) {
    const item = element("li");
    item.append(musicLabSongLink(song, ""), element("small", "", ` ${musicLabArtistLine(song.artists)} · ${musicLabYear(musicLabSongDate(song)) || "—"}`));
    list.append(item);
  }
  if (songs.length > limit) {
    const more = document.createElement("details");
    more.append(element("summary", "", `${songs.length - limit} more`));
    const rest = element("ul", "music-inline-songs");
    for (const song of songs.slice(limit)) {
      const item = element("li");
      item.append(musicLabSongLink(song, ""), element("small", "", ` ${musicLabArtistLine(song.artists)} · ${musicLabYear(musicLabSongDate(song)) || "—"}`));
      rest.append(item);
    }
    more.append(rest);
    box.append(list, more);
  } else {
    box.append(list);
  }
  return box;
}

function createMusicLabResearch(route, snapshot) {
  const wrap = element("div", "music-research");
  const nav = element("nav", "music-subtabs");
  nav.setAttribute("aria-label", "Research tools");
  const home = musicLabLink("All tools", "#music/research");
  if (!route.tool) home.setAttribute("aria-current", "page");
  nav.append(home);
  for (const [tool, label] of musicLabResearchTools) {
    const link = musicLabLink(label, `#music/research/${tool}`);
    if (tool === route.tool) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  wrap.append(nav);
  const catalog = snapshot.catalog;
  const tools = { artist: musicLabArtistTool, compare: musicLabCompareTool, shared: musicLabSharedTool, unexplored: musicLabUnexploredTool };
  if (tools[route.tool]) {
    wrap.append(tools[route.tool](catalog, route.params, snapshot));
  } else {
    const panel = musicLabPanel("Research tools", "music-research-title");
    panel.append(element("p", "music-hint", `Structured searches over ${catalog.songs.size.toLocaleString()} documented songs from MusicBrainz, Discogs, Genius and curated sources. Counts are of documented catalog entries; coverage varies by artist and era.`));
    const grid = element("div", "music-tool-grid");
    for (const [tool, label, text] of musicLabResearchTools) {
      const card = musicLabLink("", `#music/research/${tool}`, "music-tool-card");
      card.append(element("strong", "", label), element("span", "", text));
      grid.append(card);
    }
    panel.append(grid);
    wrap.append(panel);
  }
  wrap.append(musicLabSourceNote(snapshot));
  return wrap;
}

function musicLabArtistTool(catalog, params, snapshot) {
  const panel = musicLabPanel("Artist → producers", "music-artist-tool-title");
  const state = { artist: params.get("artist") || "", role: params.get("role") || "all", from: params.get("from") || "", to: params.get("to") || "", open: params.get("open") || "" };
  const form = element("form", "music-filters");
  const artist = musicLabArtistPicker("music-research-artist", "Artist", catalog, state.artist);
  const role = bowlingLikeSelect("music-research-role", "Role", [["all", "All roles"], ...musicLabRoles], state.role);
  const range = musicLabDateRangeFields("music-research", state.from, state.to);
  const go = element("button", "", "Show contributors");
  go.type = "submit";
  form.append(artist.field, role.field, range.wrap, go);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const key = artist.read();
    if (!key) {
      artist.input.setAttribute("aria-invalid", "true");
      artist.input.focus();
      return;
    }
    location.hash = musicLabQueryHref("#music/research/artist", { artist: key, role: role.select.value, from: range.fromInput.value, to: range.toInput.value });
  });
  panel.append(element("p", "music-hint", "Everyone credited on an artist’s documented songs (performing artists themselves are left out). Open a count to see the songs behind it."), form);
  if (!state.artist) return panel;
  const record = catalog.artists.get(state.artist);
  if (!record) {
    panel.append(musicLabEmpty("That artist isn’t in the catalog. Pick one from the suggestions."));
    return panel;
  }
  const results = musicLabArtistContributors(catalog, state.artist, state);
  panel.append(element("p", "music-count", `${record.name}: ${results.length} contributor${results.length === 1 ? "" : "s"} across ${record.songs.size} documented song${record.songs.size === 1 ? "" : "s"}${state.role !== "all" ? ` · ${musicLabRoleLabels[state.role]} only` : ""}${state.from || state.to ? ` · ${state.from || "…"}–${state.to || "…"}` : ""}`));
  const actions = element("div", "music-actions");
  actions.append(musicLabCopyLinkButton("music-artist-copy"));
  panel.append(actions);
  if (!results.length) {
    panel.append(musicLabEmpty("No documented credits match these filters."));
    return panel;
  }
  const wrapTable = element("div", "music-table-wrap");
  const table = element("table", "music-table");
  const head = element("thead");
  head.innerHTML = "<tr><th>Contributor</th><th>Songs</th><th>Roles</th><th>Sources</th></tr>";
  const body = element("tbody");
  for (const item of results.slice(0, 200)) {
    const row = element("tr");
    const who = element("td");
    who.append(musicLabLink(item.name, musicLabPersonHref(item.personKey, snapshot)));
    if (snapshot.byKey.has(item.personKey)) who.append(element("small", "music-tracked", " tracked"));
    const count = element("td");
    const details = document.createElement("details");
    details.open = state.open === item.personKey;
    details.append(element("summary", "", `${item.songs.size}`), musicLabSongListCell(catalog, item.songs, 20));
    count.append(details);
    const roles = element("td");
    for (const category of item.roles) roles.append(element("span", `music-role music-role-${category}`, musicLabRoleLabels[category]), " ");
    row.append(who, count, roles, element("td", "", [...item.sources].map((source) => musicLabSourceLabels[source]).join(", ")));
    body.append(row);
  }
  table.append(head, body);
  wrapTable.append(table);
  panel.append(wrapTable);
  return panel;
}

function musicLabCompareTool(catalog, params, snapshot) {
  const panel = musicLabPanel("Compare producers", "music-compare-title");
  const options = musicLabProducerOptions(snapshot);
  const state = { a: params.get("a") || "", b: params.get("b") || "", artist: params.get("artist") || "", role: params.get("role") || "all" };
  const form = element("form", "music-filters");
  const a = bowlingLikeSelect("music-compare-a", "Producer A", [["", "Choose…"], ...options], state.a);
  const b = bowlingLikeSelect("music-compare-b", "Producer B", [["", "Choose…"], ...options], state.b);
  const role = bowlingLikeSelect("music-compare-role", "Role", [["all", "Any role"], ...musicLabRoles], state.role);
  const artist = musicLabArtistPicker("music-compare-artist", "Performing artist (optional)", catalog, state.artist);
  const go = element("button", "", "Compare");
  go.type = "submit";
  form.append(a.field, b.field, role.field, artist.field, go);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    location.hash = musicLabQueryHref("#music/research/compare", { a: a.select.value, b: b.select.value, role: role.select.value, artist: artist.input.value ? artist.read() : "" });
  });
  panel.append(element("p", "music-hint", "Songs where both are credited (any source), each one’s exact role, and the performing artists both have credits with."), form);
  if (!state.a || !state.b) return panel;
  if (state.a === state.b) {
    panel.append(musicLabEmpty("Choose two different producers."));
    return panel;
  }
  const left = musicLabResolvePerson(state.a, snapshot);
  const right = musicLabResolvePerson(state.b, snapshot);
  if (!left || !right) {
    panel.append(musicLabEmpty("One of those producers isn’t in the catalog."));
    return panel;
  }
  const result = musicLabCompareProducers(catalog, left.id, right.id, state);
  panel.append(element("p", "music-count", `${left.name}: ${result.aTotal} documented songs · ${right.name}: ${result.bTotal} · shared: ${result.shared.length}${state.role !== "all" ? ` (${musicLabRoleLabels[state.role]} for both)` : ""}${state.artist ? ` · ${catalog.artists.get(state.artist)?.name || "artist"} only` : ""}`));
  const actions = element("div", "music-actions");
  actions.append(musicLabCopyLinkButton("music-compare-copy"), musicLabLink(`Pair details`, `#music/pair/${encodeURIComponent(left.id)}/${encodeURIComponent(right.id)}`, "music-text-link"));
  panel.append(actions);
  const shared = musicLabPanel("Shared credited songs", "music-compare-shared-title");
  if (result.shared.length) {
    const wrapTable = element("div", "music-table-wrap");
    const table = element("table", "music-table");
    const head = element("thead");
    const headRow = element("tr");
    for (const label of ["Song", "Artist", "Date", left.name, right.name]) headRow.append(element("th", "", label));
    head.append(headRow);
    const body = element("tbody");
    for (const { song, aRoles, bRoles } of result.shared) {
      const row = element("tr");
      const title = element("td");
      title.append(musicLabSongLink(song, ""));
      const version = musicLabVersionBadge(song);
      if (version) title.append(" ", version);
      const cell = (roles) => {
        const td = element("td");
        roles.forEach((role) => td.append(musicLabEvidenceBadge(role), " "));
        return td;
      };
      row.append(title, element("td", "", musicLabArtistLine(song.artists)), element("td", "", musicLabYear(musicLabSongDate(song)) || "—"), cell(aRoles), cell(bRoles));
      body.append(row);
    }
    table.append(head, body);
    wrapTable.append(table);
    shared.append(wrapTable);
  } else {
    shared.append(musicLabEmpty("No songs credit both of them in this catalog with these filters."));
  }
  const artists = musicLabPanel("Shared artists", "music-compare-artists-title");
  if (result.sharedArtists.length) {
    const list = element("ul", "music-pair-list");
    for (const item of result.sharedArtists.slice(0, 40)) {
      const entry = element("li");
      entry.append(musicLabLink(item.name, musicLabQueryHref("#music/research/artist", { artist: item.key }), "music-credit-title"),
        element("small", "", ` ${left.name}: ${item.a} · ${right.name}: ${item.b} `),
        musicLabLink("Only this artist", musicLabQueryHref("#music/research/compare", { a: left.id, b: right.id, role: state.role, artist: item.key }), "music-text-link"));
      list.append(entry);
    }
    artists.append(list);
  } else {
    artists.append(musicLabEmpty("They have no documented credits with the same performing artist."));
  }
  panel.append(shared, artists);
  return panel;
}

function musicLabSharedTool(catalog, params, snapshot) {
  const panel = musicLabPanel("Shared producers & songwriters", "music-shared-title");
  const state = { a: params.get("a") || "", b: params.get("b") || "", role: params.get("role") || "all" };
  const form = element("form", "music-filters");
  const a = musicLabArtistPicker("music-shared-a", "Artist A", catalog, state.a);
  const b = musicLabArtistPicker("music-shared-b", "Artist B", catalog, state.b);
  const role = bowlingLikeSelect("music-shared-role", "Role", [["all", "Any role"], ...musicLabRoles], state.role);
  const go = element("button", "", "Find shared contributors");
  go.type = "submit";
  form.append(a.field, b.field, role.field, go);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    location.hash = musicLabQueryHref("#music/research/shared", { a: a.read(), b: b.read(), role: role.select.value });
  });
  panel.append(element("p", "music-hint", "People credited on songs by both artists. With a role selected, they must hold that role for both."), form);
  if (!state.a || !state.b) return panel;
  const nameA = catalog.artists.get(state.a)?.name;
  const nameB = catalog.artists.get(state.b)?.name;
  if (!nameA || !nameB) {
    panel.append(musicLabEmpty("Pick both artists from the suggestions."));
    return panel;
  }
  const results = musicLabSharedContributors(catalog, state.a, state.b, state);
  panel.append(element("p", "music-count", `${results.length} ${results.length === 1 ? "person is" : "people are"} credited with both ${nameA} and ${nameB}${state.role !== "all" ? ` as ${musicLabRoleLabels[state.role].toLowerCase()}` : ""}.`));
  const actions = element("div", "music-actions");
  actions.append(musicLabCopyLinkButton("music-shared-copy"));
  panel.append(actions);
  if (!results.length) {
    panel.append(musicLabEmpty("No shared contributors are documented. Coverage for one of the artists may be thin."));
    return panel;
  }
  const wrapTable = element("div", "music-table-wrap");
  const table = element("table", "music-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const label of ["Contributor", "Roles", `With ${nameA}`, `With ${nameB}`]) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  for (const item of results.slice(0, 120)) {
    const row = element("tr");
    const who = element("td");
    who.append(musicLabLink(item.name, musicLabPersonHref(item.personKey, snapshot)));
    const roles = element("td");
    for (const category of item.roles) roles.append(element("span", `music-role music-role-${category}`, musicLabRoleLabels[category]), " ");
    const cellA = element("td");
    cellA.append(musicLabSongListCell(catalog, item.songsA, 4));
    const cellB = element("td");
    cellB.append(musicLabSongListCell(catalog, item.songsB, 4));
    row.append(who, roles, cellA, cellB);
    body.append(row);
  }
  table.append(head, body);
  wrapTable.append(table);
  panel.append(wrapTable);
  return panel;
}

function musicLabQueueList(create = true) {
  const name = "Listening queue";
  let list = musicLabGetState().lists.find((item) => item.name === name);
  if (!list && create) {
    musicLabCommit((next, now) => {
      next.lists.push({ id: musicLabId("list"), name, description: "Unexplored tracks from Music Lab research", items: [], createdAt: now, updatedAt: now });
    });
    list = musicLabGetState().lists.find((item) => item.name === name);
  }
  return list;
}

function musicLabAddToQueue(songs) {
  const list = musicLabQueueList();
  let added = 0;
  musicLabCommit((next, now) => {
    const target = next.lists.find((item) => item.id === list.id);
    for (const song of songs) {
      const ref = musicLabSongRef(song);
      if (!ref.key || target.items.some((item) => item.key === ref.key)) continue;
      target.items.push({ ...ref, release: song.recording?.release?.id || "" });
      added += 1;
    }
    target.updatedAt = now;
  });
  return added;
}

function musicLabUnexploredTool(catalog, params, snapshot) {
  const panel = musicLabPanel("Unexplored work", "music-unexplored-title");
  const followed = musicLabGetState().items.filter((item) => item.following).map((item) => musicLabResolvePerson(item.key.slice(7), snapshot)).filter(Boolean);
  const chosen = params.get("p") || followed[0]?.id || "";
  const options = [...followed.map((person) => [person.id, `${person.name} (following)`]), ...musicLabProducerOptions(snapshot).filter(([id]) => !followed.some((person) => person.id === id))];
  const who = bowlingLikeSelect("music-unexplored-person", "Producer", [["", "Choose…"], ...options], chosen);
  who.select.addEventListener("change", () => { location.hash = musicLabQueryHref("#music/research/unexplored", { p: who.select.value }); });
  panel.append(element("p", "music-hint", "Documented tracks you haven’t rated, noted or marked explored. Add them to your listening queue (a list in My library)."), who.field);
  if (!followed.length) panel.append(element("p", "music-banner", "Follow producers from their profiles to see them first here."));
  const person = musicLabResolvePerson(chosen, snapshot);
  if (!person) return panel;
  const songs = musicLabUnexplored(catalog, person.id, musicLabExploredKeys());
  const total = catalog.byPerson.get(person.id)?.size || 0;
  panel.append(element("p", "music-count", `${songs.length} of ${total} documented song${total === 1 ? "" : "s"} not yet explored`));
  if (musicLabUi.status.queue) {
    const status = element("p", "music-status", musicLabUi.status.queue);
    status.setAttribute("role", "status");
    panel.append(status);
    musicLabUi.status.queue = "";
  }
  if (!songs.length) {
    panel.append(musicLabEmpty(total ? "You’ve explored every documented song for this producer." : "No documented songs yet."));
    return panel;
  }
  const actions = element("div", "music-actions");
  const all = element("button", "secondary", `Add ${Math.min(songs.length, 50)} to listening queue`);
  all.type = "button";
  all.id = "music-queue-all";
  all.addEventListener("click", () => {
    const added = musicLabAddToQueue(songs.slice(0, 50));
    musicLabUi.status.queue = `Added ${added} song${added === 1 ? "" : "s"} to your Listening queue.`;
    musicLabRefresh(all.id);
  });
  actions.append(all, musicLabLink("Open My library", "#music/library", "music-text-link"));
  panel.append(actions);
  const queue = new Set((musicLabQueueList(false)?.items || []).map((item) => item.key));
  const list = element("ol", "music-credit-list");
  for (const song of songs.slice(0, 150)) {
    const item = element("li", "music-credit");
    item.append(musicLabImage(song.recording?.id ? musicLabCover(song.recording.release) : "", "", "music-credit-cover", "♪"));
    const body = element("div", "music-credit-body");
    const titleRow = element("span", "music-title-row");
    titleRow.append(musicLabSongLink(song));
    const version = musicLabVersionBadge(song);
    if (version) titleRow.append(version);
    body.append(titleRow, element("span", "music-credit-meta", `${musicLabArtistLine(song.artists)} · ${musicLabFormatDate(musicLabSongDate(song))}`));
    const roles = element("div", "music-roles");
    musicLabRolesOn(song, person.id).forEach((entry) => roles.append(musicLabEvidenceBadge(entry)));
    const buttons = element("div", "music-actions");
    const ref = musicLabSongRef(song);
    const queued = queue.has(ref.key);
    const add = element("button", queued ? "music-toggle is-on music-mini" : "secondary music-mini", queued ? "In queue" : "Add to queue");
    add.type = "button";
    add.id = `music-queue-${ref.key.replace(/[^a-z0-9]/gi, "-")}`;
    add.disabled = queued;
    add.addEventListener("click", () => {
      musicLabAddToQueue([song]);
      musicLabRefresh(add.id);
    });
    buttons.append(add, musicLabExploreButton(song));
    body.append(roles, buttons);
    item.append(body);
    list.append(item);
  }
  panel.append(list);
  return panel;
}

// ---------- Collaboration pairs ----------

function createMusicLabPair(route, snapshot) {
  const catalog = snapshot.catalog;
  const left = musicLabResolvePerson(route.a, snapshot);
  const panel = musicLabPanel("Shared documented credits", "music-pair-title");
  if (!left) {
    panel.append(musicLabEmpty("That producer isn’t in Music Lab."));
    return panel;
  }
  const rightTracked = musicLabResolvePerson(route.b, snapshot);
  const rightKey = rightTracked?.id || route.b;
  const pair = musicLabPairs(catalog, left.id).find((item) => item.personKey === rightKey);
  const rightName = rightTracked?.name || pair?.name || catalog.names.get(rightKey) || rightKey.replace(/^name:/, "");
  const heading = panel.querySelector("h3");
  heading.textContent = `${left.name} × ${rightName}`;
  panel.append(element("p", "music-hint", "Songs where both names appear in documented credits. Shared credits don’t by themselves show that they worked together in the same room."));
  const links = element("div", "music-actions");
  links.append(musicLabLink(`${left.name}’s profile`, `#music/person/${left.id}`, "music-button"), musicLabLink(`${rightName}`, musicLabPersonHref(rightKey, snapshot), "music-button secondary-link"));
  if (rightTracked) links.append(musicLabLink("Compare", musicLabQueryHref("#music/research/compare", { a: left.id, b: rightTracked.id }), "music-text-link"));
  links.append(musicLabLink("Network", `#music/network/${left.id}/${encodeURIComponent(rightKey)}`, "music-text-link"), musicLabCopyLinkButton("music-pair-copy"));
  panel.append(links);
  if (!pair) {
    panel.append(musicLabEmpty("No shared documented credits."));
    return panel;
  }
  const relation = route.params.get("relation") || "all";
  const typeCounts = new Map();
  for (const item of pair.songs) for (const type of item.types) typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
  const filter = bowlingLikeSelect("music-pair-relation", "Relationship", [["all", `All (${pair.songs.length})`], ...[...typeCounts].map(([type, count]) => [type, `${musicLabRelationLabels[type]} (${count})`])], relation);
  filter.select.addEventListener("change", () => {
    location.hash = musicLabQueryHref(`#music/pair/${encodeURIComponent(left.id)}/${encodeURIComponent(rightKey)}`, { relation: filter.select.value });
  });
  panel.append(filter.field);
  const rows = pair.songs.filter((item) => relation === "all" || item.types.has(relation)).sort((a, b) => musicLabSongDate(b.song).localeCompare(musicLabSongDate(a.song)));
  const wrapTable = element("div", "music-table-wrap");
  const table = element("table", "music-table");
  const head = element("thead");
  const headRow = element("tr");
  for (const label of ["Song", "Artist", "Date", left.name, rightName, "Relationship"]) headRow.append(element("th", "", label));
  head.append(headRow);
  const body = element("tbody");
  for (const { song, mine, theirs, types } of rows) {
    const row = element("tr");
    const title = element("td");
    title.append(musicLabSongLink(song, ""));
    const cell = (roles) => {
      const td = element("td");
      roles.forEach((role) => td.append(musicLabEvidenceBadge(role), " "));
      return td;
    };
    row.append(title, element("td", "", musicLabArtistLine(song.artists)), element("td", "", musicLabFormatDate(musicLabSongDate(song))), cell(mine), cell(theirs),
      element("td", "", [...types].map((type) => musicLabRelationLabels[type]).join(", ")));
    body.append(row);
  }
  table.append(head, body);
  wrapTable.append(table);
  panel.append(element("p", "music-count", `${rows.length} shared song${rows.length === 1 ? "" : "s"} · sources: ${[...pair.sources].map((source) => musicLabSourceLabels[source]).join(", ")}`), wrapTable);
  return panel;
}

// Nodes for the collaboration network from the catalog (tracked producers), in the shape the graph draws.
function musicLabCatalogNetworkNodes(person, snapshot, state) {
  const pairs = musicLabPairs(snapshot.catalog, person.id, { relation: state.relation || "all", role: state.role || "all" });
  return pairs.filter((pair) => state.source === "all" || pair.sources.has(state.source))
    .filter((pair) => state.year === "all" || pair.songs.some((item) => musicLabYear(musicLabSongDate(item.song)) === state.year))
    .map((pair) => {
      const songs = new Map();
      for (const item of pair.songs) {
        if (state.year !== "all" && musicLabYear(musicLabSongDate(item.song)) !== state.year) continue;
        songs.set(item.song.key, { ...item.song.recording, title: item.song.title, date: musicLabSongDate(item.song) });
      }
      const kinds = new Set([pair.songs.every((item) => item.theirs.every((entry) => entry.category === "performance")) ? "performer" : "creative"]);
      return { id: pair.personKey, personKey: pair.personKey, mbid: musicLabIsMbid(pair.personKey) ? pair.personKey : snapshot.byKey.get(pair.personKey)?.mbid || "",
        tracked: snapshot.byKey.has(pair.personKey), name: pair.name, kinds, types: pair.types, roles: new Set(pair.songs.flatMap((item) => item.theirs.map((entry) => entry.label))),
        sources: pair.sources, songs };
    }).filter((node) => node.songs.size);
}

// ---------- Directory ----------

function createMusicLabDirectory(snapshot, params) {
  const panel = musicLabPanel("Producers & songwriters", "music-people-title");
  const state = musicLabUi.directory || (musicLabUi.directory = { q: params.get("q") || "", role: params.get("role") || "all", artist: params.get("artist") || "all", kind: params.get("kind") || "all", coverage: params.get("coverage") || "all" });
  if (params.get("q") !== null && params.get("q") !== state.q) state.q = params.get("q") || "";
  const controls = element("div", "music-filters");
  const search = element("div", "field music-span-2");
  const searchLabel = element("label", "", "Search names and aliases");
  searchLabel.htmlFor = "music-people-filter";
  const input = document.createElement("input");
  input.type = "search";
  input.id = "music-people-filter";
  input.placeholder = "e.g. Teddy, Score & Megatone";
  input.value = state.q;
  search.append(searchLabel, input);
  const counts = new Map(snapshot.people.map((person) => [person.id, musicLabRoleCounts(person.songs)]));
  const role = bowlingLikeSelect("music-people-role", "Documented role", [["all", "Any role"], ...musicLabRoles.filter(([key]) => snapshot.people.some((person) => counts.get(person.id).has(key)))], state.role);
  const artistCounts = musicLabArtistCounts(snapshot.people.flatMap((person) => person.songs)).slice(0, 80);
  const artist = bowlingLikeSelect("music-people-artist", "Credited artist", [["all", "Any artist"], ...artistCounts.map((item) => [item.key, item.name])], state.artist);
  const kind = bowlingLikeSelect("music-people-kind", "Type", [["all", "Everyone"], ["person", "Individuals"], ["team", "Production teams"], ["group", "Groups"]], state.kind);
  const coverage = bowlingLikeSelect("music-people-coverage", "Coverage", [["all", "Any coverage"], ["musicbrainz", "Linked to MusicBrainz"], ["unlinked", "Not linked to MusicBrainz"], ["empty", "No credits documented yet"]], state.coverage);
  controls.append(search, role.field, artist.field, kind.field, coverage.field);
  const count = element("p", "music-count");
  count.setAttribute("aria-live", "polite");
  const grid = element("div", "music-people-grid");
  const followedLive = musicLabGetState().items.filter((item) => item.following && !musicLabResolvePerson(item.key.slice(7), snapshot));
  const render = () => {
    musicLabSetQuery("#music/people", state);
    const query = musicLabNormalizeName(state.q);
    const matches = snapshot.people.filter((person) => {
      if (query && ![person.name, person.mbName, ...(person.aliases || [])].filter(Boolean).some((name) => musicLabNormalizeName(name).includes(query))) return false;
      if (state.role !== "all" && !counts.get(person.id).has(state.role)) return false;
      if (state.kind !== "all" && (person.kind || "person") !== state.kind) return false;
      if (state.coverage === "musicbrainz" && !person.mbid) return false;
      if (state.coverage === "unlinked" && person.mbid) return false;
      if (state.coverage === "empty" && person.songs.length) return false;
      if (state.artist !== "all" && !person.songs.some((song) => (song.recording?.artists || []).some((item) => (item.id ? `mb:${item.id}` : `name:${musicLabNormalizeName(item.name)}`) === state.artist))) return false;
      return true;
    });
    grid.replaceChildren();
    for (const person of matches) {
      const roles = [...counts.get(person.id)].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([category, value]) => `${musicLabRoleLabels[category]} ${value}`).join(" · ");
      const coverageText = !person.mbid ? "Not linked to MusicBrainz yet" : person.status === "stale" ? "Refresh pending" : "";
      grid.append(musicLabCard({ href: `#music/person/${person.id}`, image: person.photo?.url, title: person.name, round: true,
        subtitle: [person.kind && person.kind !== "person" ? musicLabKindLabels[person.kind] : "", person.disambiguation, person.area || person.country].filter(Boolean).join(" · ") || (person.aliases || []).slice(0, 2).join(", "),
        meta: [roles || "No credits documented yet", coverageText].filter(Boolean).join(" · ") }));
    }
    for (const item of followedLive.filter((entry) => !query || musicLabNormalizeName(entry.title).includes(query))) {
      if (state.role !== "all" || state.artist !== "all" || state.kind !== "all" || state.coverage !== "all") break;
      grid.append(musicLabCard({ href: musicLabHref(item), image: item.image, title: item.title, subtitle: item.subtitle || "Followed · loaded live from MusicBrainz", round: true }));
    }
    count.textContent = `${matches.length} of ${snapshot.people.length} tracked producers & songwriters`;
    if (!grid.children.length) grid.append(musicLabEmpty("No one matches these filters. Search MusicBrainz from the box above to find anyone else."));
  };
  input.addEventListener("input", () => {
    state.q = input.value;
    render();
  });
  for (const [select, field] of [[role.select, "role"], [artist.select, "artist"], [kind.select, "kind"], [coverage.select, "coverage"]]) {
    select.addEventListener("change", () => {
      state[field] = select.value;
      render();
    });
  }
  render();
  panel.append(element("p", "music-hint", "Every tracked person has a profile. Those not linked to MusicBrainz are built from Discogs, Genius, curated sources and credits naming them; their coverage is labeled."), controls, count, grid, musicLabSourceNote(snapshot));
  return panel;
}

// ---------- Dashboard sections ----------

function createMusicLabResearchHome(snapshot) {
  const wrap = element("div", "music-research-home");
  const hero = element("section", "music-panel music-research-hero");
  hero.setAttribute("aria-labelledby", "music-research-hero-title");
  const title = element("h3", "", "Research a producer");
  title.id = "music-research-hero-title";
  const form = element("form", "music-search music-producer-search");
  form.setAttribute("role", "search");
  const label = element("label", "music-sr", "Search producers, songwriters and teams");
  label.htmlFor = "music-producer-search";
  const input = document.createElement("input");
  input.type = "search";
  input.id = "music-producer-search";
  input.placeholder = "Producer, songwriter, team or alias";
  input.setAttribute("list", "music-producer-names");
  input.autocomplete = "off";
  const names = document.createElement("datalist");
  names.id = "music-producer-names";
  for (const person of snapshot.people) {
    const option = document.createElement("option");
    option.value = person.name;
    names.append(option);
  }
  const button = element("button", "", "Open");
  button.type = "submit";
  form.append(label, input, names, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = musicLabNormalizeName(input.value);
    if (!text) return;
    const exact = snapshot.people.find((person) => [person.name, ...(person.aliases || [])].some((name) => musicLabNormalizeName(name) === text));
    location.hash = exact ? `#music/person/${exact.id}` : `#music/people?q=${encodeURIComponent(input.value.trim())}`;
  });
  const tools = element("div", "music-actions");
  for (const [tool, labelText] of musicLabResearchTools) tools.append(musicLabLink(labelText, `#music/research/${tool}`, "music-text-link"));
  hero.append(title, element("p", "music-hint", `${snapshot.people.length} tracked producers, songwriters and teams · ${snapshot.catalog.songs.size.toLocaleString()} documented songs.`), form, tools);
  wrap.append(hero);

  const state = musicLabGetState();
  const grid = element("div", "music-home-grid");
  const researched = musicLabPanel("Recently researched", "music-researched-title");
  const people = state.history.filter((item) => item.key.startsWith("person:")).slice(0, 8);
  if (people.length) {
    const row = element("div", "music-card-row is-compact");
    for (const item of people) row.append(musicLabCard({ href: musicLabHref(item), image: item.image, title: item.title, subtitle: item.subtitle, round: true }));
    researched.append(row);
  } else {
    researched.append(musicLabEmpty("Producers you open show up here."));
  }
  const followedItems = state.items.filter((item) => item.following);
  const following = musicLabPanel("Followed producers", "music-following-title");
  if (followedItems.length) {
    const row = element("div", "music-card-row is-compact");
    for (const item of followedItems) row.append(musicLabCard({ href: musicLabHref(item), image: item.image, title: item.title, subtitle: item.subtitle, round: true }));
    following.append(row);
  } else {
    following.append(musicLabEmpty("Follow producers from their profiles to track their releases and unexplored work here."));
  }
  grid.append(researched, following);

  const followedPeople = followedItems.map((item) => musicLabResolvePerson(item.key.slice(7), snapshot)).filter(Boolean);
  const today = new Date().toISOString().slice(0, 10);
  const releases = musicLabPanel("Recently released by followed producers", "music-followed-releases-title", "music-span-2");
  const recent = [];
  for (const person of followedPeople) {
    for (const song of person.songs) {
      const date = song.recording?.release?.date || song.recording?.date || "";
      if (date && date <= today && date.length >= 7) recent.push({ person, song, date });
    }
  }
  recent.sort((a, b) => b.date.localeCompare(a.date));
  if (recent.length) {
    const row = element("div", "music-card-row");
    const seen = new Set();
    for (const { person, song, date } of recent) {
      if (seen.has(song.key) || seen.size >= 12) continue;
      seen.add(song.key);
      row.append(musicLabCard({ href: musicLabSongHref(song.song || song) || `#music/person/${person.id}/credits`, image: song.recording?.id ? musicLabCover(song.recording.release) : "",
        title: song.title, subtitle: musicLabArtistLine(song.recording?.artists), meta: `${musicLabFormatDate(date)} · ${person.name}: ${song.roles.slice(0, 2).map((role) => role.label).join(", ")}` }));
    }
    releases.append(row);
  } else {
    releases.append(musicLabEmpty(followedPeople.length ? "No dated releases are documented for the producers you follow." : "Follow producers to see their latest documented releases."));
  }
  grid.append(releases);

  const added = musicLabPanel("Recently added credits", "music-added-credits-title", "music-span-2");
  added.append(element("p", "music-hint", "Songs that most recently entered this catalog (when the daily refresh first stored them) — not necessarily new releases."));
  const newest = [...snapshot.catalog.songs.values()].filter((song) => song.firstSeen && song.entries.some((entry) => snapshot.byKey.has(entry.personKey)))
    .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || musicLabSongDate(b).localeCompare(musicLabSongDate(a))).slice(0, 10);
  if (newest.length) {
    const list = element("ul", "music-pair-list");
    for (const song of newest) {
      const tracked = [...new Set(song.entries.filter((entry) => snapshot.byKey.has(entry.personKey)).map((entry) => entry.personKey))];
      const item = element("li");
      item.append(musicLabSongLink(song), element("small", "", ` ${musicLabArtistLine(song.artists)} · released ${musicLabYear(musicLabSongDate(song)) || "—"} · added ${musicLabFormatDate(song.firstSeen.slice(0, 10))} · `));
      tracked.slice(0, 3).forEach((key, index) => item.append(index ? ", " : "", musicLabLink(snapshot.byKey.get(key).name, `#music/person/${key}`)));
      list.append(item);
    }
    added.append(list);
  } else {
    added.append(musicLabEmpty("Nothing new has been collected recently."));
  }
  grid.append(added);

  const unexplored = musicLabPanel("Unexplored tracks", "music-home-unexplored-title");
  const explored = musicLabExploredKeys(state);
  const pending = followedPeople.map((person) => ({ person, songs: musicLabUnexplored(snapshot.catalog, person.id, explored) })).filter((item) => item.songs.length);
  if (pending.length) {
    const list = element("ul", "music-pair-list");
    for (const { person, songs } of pending.slice(0, 8)) {
      const item = element("li");
      item.append(musicLabLink(person.name, `#music/person/${person.id}`, "music-credit-title"), element("small", "", ` ${songs.length} unexplored · `),
        musicLabLink("Open queue", musicLabQueryHref("#music/research/unexplored", { p: person.id }), "music-text-link"));
      list.append(item);
    }
    unexplored.append(list);
  } else {
    unexplored.append(musicLabEmpty(followedPeople.length ? "You’ve explored everything documented for the producers you follow." : "Follow producers to build a listening queue from their unexplored tracks."));
  }
  const lists = musicLabPanel("Saved research lists", "music-home-lists-title");
  if (state.lists.length) {
    const list = element("ul", "music-pair-list");
    for (const item of [...state.lists].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8)) {
      const entry = element("li");
      entry.append(musicLabLink(item.name, "#music/library", "music-credit-title"), element("small", "", ` ${item.items.length} item${item.items.length === 1 ? "" : "s"}`));
      list.append(entry);
    }
    lists.append(list);
  } else {
    lists.append(musicLabEmpty("Create lists in My library, or add unexplored tracks to your Listening queue."));
  }
  grid.append(unexplored, lists);
  wrap.append(grid);
  return wrap;
}
