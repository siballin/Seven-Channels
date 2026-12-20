// K-pop hub: video library, photo gallery, concerts & tours, world map and news.
// Videos are official-channel uploads (YouTube Data API, embedded with youtube-nocookie). Photos are the credited ones
// already in the idol directory (Commons, Deezer, Kpop Wiki, your own links); nothing is scraped. Tours use Live
// Events' Ticketmaster integration (your key) and setlist.fm history; concerts you log are yours. News items are
// headlines with links; duplicate coverage of one story is grouped.

const kpVideoState = { kind: "mv", artist: "", year: "", sort: "new", shown: 36 };

async function kpVideosView(body) {
  body.replaceChildren(kpHeader("Videos", [["K-pop", "#kpop"], ["Media"]]), kpSkeleton(400));
  const [youtube, sidebar, names, index] = await Promise.all([kpYoutube().catch(() => null), kpSidebar().catch(() => null), kpNames(), mcIndex().catch(() => null)]);
  const videos = kpVideoList(youtube, sidebar);
  const controls = element("div", "kp-controls");
  const kinds = [["all", "All"], ["mv", "Music videos"], ["performance", "Performances"], ["practice", "Dance practices"], ["teaser", "Teasers & trailers"], ["other", "Other"]];
  const artistPicker = index ? kpEntityPicker(index, "Filter by artist", (e) => { kpVideoState.artist = e.id; draw(); }, ["group", "idol", "soloist"]) : element("span");
  const clear = element("button", "kp-button is-small is-ghost", "All artists");
  clear.type = "button";
  clear.addEventListener("click", () => { kpVideoState.artist = ""; draw(); });
  const years = [...new Set(videos.map((v) => String(v.published).slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse();
  const year = element("select");
  year.setAttribute("aria-label", "Year");
  for (const [v, t] of [["", "Any year"], ...years.map((y) => [y, y])]) { const o = element("option", "", t); o.value = v; year.append(o); }
  year.addEventListener("change", () => { kpVideoState.year = year.value; draw(); });
  controls.append(kpSeg(kinds, kpVideoState.kind, (v) => { kpVideoState.kind = v; kpVideoState.shown = 36; draw(); }, "Video type"), artistPicker, clear, year,
    kpSeg([["new", "Newest"], ["views", "Most viewed"], ["growth", "Fastest growing"]], kpVideoState.sort, (v) => { kpVideoState.sort = v; draw(); }, "Sort"));
  const player = element("div", "kp-player");
  player.hidden = true;
  const grid = element("div", "kp-video-grid");
  const more = element("button", "kp-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { kpVideoState.shown += 36; draw(); });
  const watched = new Set(kpopGetState().media.filter((m) => m.kind === "watched").map((m) => m.video));
  const draw = () => {
    let list = videos.filter((v) => (kpVideoState.kind === "all" || v.kind === kpVideoState.kind) && (!kpVideoState.artist || v.artistId === kpVideoState.artist) && (!kpVideoState.year || String(v.published).startsWith(kpVideoState.year)));
    if (kpVideoState.sort === "views") list = list.filter((v) => v.views != null).sort((a, b) => b.views - a.views);
    if (kpVideoState.sort === "growth") list = list.filter((v) => v.growth != null).sort((a, b) => b.growth - a.growth);
    grid.replaceChildren();
    for (const v of list.slice(0, kpVideoState.shown)) {
      const card = element("article", `kp-video-tile${watched.has(v.id) ? " is-watched" : ""}`);
      const play = element("button", "kp-video-thumb");
      play.type = "button";
      play.setAttribute("aria-label", `Play ${v.title}`);
      const img = element("img");
      img.src = `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;
      img.alt = "";
      img.loading = "lazy";
      play.append(img, element("span", "kp-play", "▶"));
      play.addEventListener("click", () => kpPlay(player, v, () => { watched.add(v.id); card.classList.add("is-watched"); }));
      const text = element("div", "kp-video-text");
      text.append(element("strong", "", v.title), element("small", "", [names.get(v.artistId) || v.channel, v.views != null ? `${kpCompact(v.views)} views` : "", v.growth != null ? `+${kpCompact(v.growth)}/wk` : "", kpDate(v.published)].filter(Boolean).join(" · ")));
      const save = element("button", "kp-button is-small is-ghost", kpopHas("media", `watch-${v.id}`) ? "Saved ✓" : "Watch later");
      save.type = "button";
      save.addEventListener("click", () => {
        if (kpopHas("media", `watch-${v.id}`)) kpopRemove("media", `watch-${v.id}`);
        else kpopPut("media", { id: `watch-${v.id}`, kind: "later", video: v.id, title: v.title, artistId: v.artistId || "" });
        save.textContent = kpopHas("media", `watch-${v.id}`) ? "Saved ✓" : "Watch later";
      });
      text.append(save);
      card.append(play, text);
      grid.append(card);
    }
    if (!list.length) grid.append(kpEmpty(youtube ? "No videos match." : "The video library fills from official YouTube channels once the YOUTUBE_API_KEY secret is added. Recent MVs from the news feed show under “All”."));
    more.hidden = list.length <= kpVideoState.shown;
  };
  const later = kpopGetState().media.filter((m) => m.kind === "later");
  const laterCard = later.length ? kpSection("Watch later", { kicker: `${later.length} saved` }) : null;
  if (laterCard) {
    const row = element("div", "kp-chip-list");
    for (const m of later.slice(0, 20)) { const b = element("button", "kp-chip", m.title.slice(0, 50)); b.type = "button"; b.addEventListener("click", () => kpPlay(player, { id: m.video, title: m.title }, () => {})); row.append(b); }
    laterCard.append(row);
  }
  body.replaceChildren(kpHeader("Videos", [["K-pop", "#kpop"], ["Media"]], { sub: "Music videos, performances, dance practices and teasers from official channels, embedded from YouTube. View counts are YouTube's, updated daily." }),
    controls, player, ...(laterCard ? [laterCard] : []), grid, more);
  draw();
}

function kpPlay(player, video, onWatched) {
  player.hidden = false;
  const iframe = element("iframe");
  iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`;
  iframe.title = video.title;
  iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  const close = element("button", "kp-button is-small", "Close player");
  close.type = "button";
  close.addEventListener("click", () => { player.hidden = true; player.replaceChildren(); });
  const embed = element("div", "kp-embed");
  embed.append(iframe);
  player.replaceChildren(embed, element("strong", "", video.title), close);
  player.scrollIntoView({ behavior: "smooth", block: "nearest" });
  kpopPut("media", { id: `seen-${video.id}`, kind: "watched", video: video.id, title: video.title, at: new Date().toISOString() });
  onWatched();
}

async function kpGalleryView(body) {
  body.replaceChildren(kpHeader("Gallery", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["Gallery"]]), kpSkeleton(400));
  const [directory, releasesData, names] = await Promise.all([kpDirectory(), mcReleases().catch(() => ({ list: [] })), kpNames()]);
  const state = { mode: "artists", q: "" };
  const search = element("input");
  search.type = "search";
  search.placeholder = "Filter by name";
  search.setAttribute("aria-label", "Filter gallery");
  const area = element("div");
  const draw = () => {
    const q = mcFold(search.value);
    if (state.mode === "artists") {
      const photos = [...directory.groups.values()].filter((g) => g.p && (!q || mcFold(g.n).includes(q))).slice(0, 120)
        .map((g) => ({ url: g.p, title: g.n, href: `#kpop/artist/${g.id}`, credit: g.record?.photo }));
      area.replaceChildren(photos.length ? kpGallery(photos) : kpEmpty("No photos match."));
    } else if (state.mode === "idols") {
      const photos = [...directory.people.values()].filter((p) => p.p && (!q || mcFold(p.n).includes(q))).slice(0, 160).map((p) => ({ url: p.p, title: p.n, href: `#kpop/artist/${p.id}` }));
      area.replaceChildren(photos.length ? kpGallery(photos) : kpEmpty("No photos match."));
    } else {
      const covers = releasesData.list.filter((r) => ["Album", "EP"].includes(r.type) && (!q || mcFold(r.title).includes(q) || (r.artists || []).some((a) => mcFold(names.get(a) || "").includes(q)))).slice(0, 120);
      const grid = element("div", "kp-cover-wall");
      for (const r of covers) grid.append(kpReleaseCard(r, names));
      area.replaceChildren(covers.length ? grid : kpEmpty("No covers match."));
    }
  };
  search.addEventListener("input", draw);
  body.replaceChildren(kpHeader("Gallery", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["Gallery"]], { sub: "Group and idol photos with their credits (Wikimedia Commons, Deezer, Kpop Wiki, or links you added), and album artwork from the Cover Art Archive. Click a photo for a full-screen view; arrow keys move between photos." }),
    kpSeg([["artists", "Groups"], ["idols", "Idols"], ["covers", "Album artwork"]], state.mode, (v) => { state.mode = v; draw(); }, "Gallery"), search, area,
    kpNote("Concept photo sets aren't openly licensed, so they aren't copied here. Add an official photo link to any profile with “Add info or fix something”; it shows with your credit."));
  draw();
}

async function kpConcertsView(body) {
  body.replaceChildren(kpHeader("Concerts & tours", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["Concerts"]]), kpSkeleton(300));
  const directory = await kpDirectory();
  const favs = kpopGetState().favorites.filter((f) => f.id.startsWith("artist:")).map((f) => f.id.slice(7));
  const favArtists = favs.map((id) => directory.groupRecords[id] || null).filter(Boolean);
  const page = element("div", "kp-concerts");
  const tours = kpSection("Upcoming shows for your favorite artists", { kicker: "Ticketmaster (your key, set in Live Events)" });
  if (!favArtists.length) tours.append(kpEmpty("Favorite artists on their profiles to see their tour dates here.", kpLink("#kpop/artists", "Browse artists", "kp-button")));
  else { const grid = element("div", "kp-two"); for (const a of favArtists.slice(0, 6)) { const s = idolsToursSection(a.name); s.prepend(element("h4", "kp-subhead", a.name)); grid.append(s); } tours.append(grid); }
  page.append(tours);
  const history = kpSection("Recent setlists", { kicker: "setlist.fm (daily snapshot)" });
  const setlists = typeof liveLoadSetlists === "function" ? await liveLoadSetlists() : null;
  const mbids = new Map(favArtists.map((a) => [(String(a.links?.musicbrainz || "").match(/[0-9a-f-]{36}/) || [])[0], a.name]).filter(([m]) => m));
  const found = (setlists?.artists || []).filter((a) => mbids.has(a.mbid));
  if (found.length) {
    for (const artist of found) {
      history.append(element("h4", "kp-subhead", mbids.get(artist.mbid)));
      const ul = element("ul", "kp-mini-list is-plain");
      for (const s of (artist.setlists || []).slice(0, 6)) ul.append(kpMiniRow(kpDate(s.date), [s.venue?.name || s.venue, s.city].filter(Boolean).join(", "), `${(s.sets || []).reduce((n, set) => n + (set.songs || []).length, 0)} songs${s.tour ? ` · ${s.tour}` : ""}`));
      history.append(ul);
    }
  } else history.append(kpEmpty(setlists?.configured === false ? "setlist.fm history needs the SETLISTFM_API_KEY secret (used by Live Events)." : "No setlists for your favorite artists in the snapshot."));
  page.append(history);
  page.append(kpConcertLog());
  body.replaceChildren(kpHeader("Concerts & tours", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["Concerts"]], { sub: "Tour dates from Ticketmaster through Live Events (only officially ticketed shows), setlists from setlist.fm, and your own concert log with ratings and memories." }), page);
}

/** Your concerts: upcoming saved shows and attended ones with ratings and notes; export to calendar. */
function kpConcertLog() {
  const card = kpSection("Your concerts", { kicker: "Saved and attended" });
  const form = element("form", "kp-figure-form");
  const artist = element("input");
  artist.placeholder = "Artist";
  artist.required = true;
  artist.setAttribute("aria-label", "Artist");
  const date = element("input");
  date.type = "date";
  date.required = true;
  date.setAttribute("aria-label", "Date");
  const time = element("input");
  time.type = "time";
  time.setAttribute("aria-label", "Start time (your time zone)");
  const venue = element("input");
  venue.placeholder = "Venue, city";
  venue.setAttribute("aria-label", "Venue");
  const country = element("input");
  country.placeholder = "Country";
  country.setAttribute("aria-label", "Country");
  const status = element("select");
  status.setAttribute("aria-label", "Status");
  for (const [v, t] of [["planned", "Going / saved"], ["attended", "Attended"]]) { const o = element("option", "", t); o.value = v; status.append(o); }
  const save = element("button", "kp-button", "Add concert");
  save.type = "submit";
  form.append(artist, date, time, venue, country, status, save);
  const list = element("div");
  const draw = () => {
    const concerts = kpopGetState().concerts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    list.replaceChildren();
    if (!concerts.length) { list.append(kpEmpty("No concerts logged yet.")); return; }
    const today = idolsToday();
    for (const [title, items] of [["Upcoming", concerts.filter((c) => c.date >= today).reverse()], ["Attended & past", concerts.filter((c) => c.date < today || c.status === "attended")]]) {
      if (!items.length) continue;
      list.append(element("h4", "kp-subhead", title));
      for (const c of items) {
        const row = element("div", "kp-concert-row");
        row.append(element("time", "", kpDate(c.date)), element("strong", "", c.artist), element("small", "", [c.venue, c.country, c.time].filter(Boolean).join(" · ")));
        if (c.date >= today) row.append(kpCountdown(c.time ? `${c.date}T${c.time}` : c.date));
        const rating = element("select");
        rating.setAttribute("aria-label", `Rating for ${c.artist}`);
        for (const v of ["", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) { const o = element("option", "", v ? `${v}/10` : "Rate"); o.value = v; rating.append(o); }
        rating.value = String(c.rating || "");
        rating.addEventListener("change", () => kpopPut("concerts", { ...c, rating: rating.value ? Number(rating.value) : null, status: "attended" }));
        const notes = element("details");
        notes.append(element("summary", "", c.notes ? "Memories ✎" : "Add memories"));
        const area = element("textarea");
        area.value = c.notes || "";
        area.rows = 3;
        area.setAttribute("aria-label", "Concert memories");
        area.addEventListener("change", () => kpopPut("concerts", { ...c, notes: area.value.slice(0, 2000) }));
        notes.append(area);
        const ics = element("button", "kp-button is-small is-ghost", ".ics");
        ics.type = "button";
        ics.addEventListener("click", () => kpDownload(`${c.id}.ics`, mcIcs([{ id: c.id, title: `${c.artist} concert`, start: c.time ? `${c.date}T${c.time}` : c.date, allDay: !c.time, location: c.venue }], new Date(), "Seven Channels K-pop"), "text/calendar"));
        const remove = element("button", "kp-button is-small is-ghost", "Remove");
        remove.type = "button";
        remove.addEventListener("click", () => { kpopRemove("concerts", c.id); draw(); });
        row.append(rating, notes, ics, remove);
        list.append(row);
      }
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    kpopPut("concerts", { id: `concert-${Date.now()}`, artist: artist.value.trim().slice(0, 120), date: date.value, time: time.value, venue: venue.value.trim().slice(0, 160), country: country.value.trim().slice(0, 60), status: status.value });
    form.reset();
    draw();
  });
  card.append(form, list);
  draw();
  return card;
}

// Approximate country centres (longitude, latitude) for the world map. Country level only — never addresses.
const kpCountryCentres = {
  "South Korea": [127.8, 36.5], Japan: [138.3, 36.2], China: [104.2, 35.9], Taiwan: [121, 23.7], "Hong Kong": [114.2, 22.3], Thailand: [101, 15.9], Philippines: [122, 12.9],
  Indonesia: [113.9, -0.8], Vietnam: [108.3, 14.1], Malaysia: [102, 4.2], Singapore: [103.8, 1.35], India: [79, 21], Mongolia: [103.8, 46.9], Kazakhstan: [66.9, 48],
  Australia: [134, -25.3], "New Zealand": [174.9, -40.9], "United States": [-98.6, 39.8], "United States of America": [-98.6, 39.8], Canada: [-106.3, 56.1], Mexico: [-102.5, 23.6],
  Brazil: [-51.9, -14.2], Argentina: [-63.6, -38.4], Chile: [-71.5, -35.7], Peru: [-75, -9.2], "United Kingdom": [-3.4, 55.4], Ireland: [-8.2, 53.4], France: [2.2, 46.2],
  Germany: [10.5, 51.2], Netherlands: [5.3, 52.1], Spain: [-3.7, 40.5], Italy: [12.6, 41.9], Poland: [19.1, 51.9], Sweden: [18.6, 60.1], Norway: [8.5, 60.5], Denmark: [9.5, 56.3],
  Finland: [25.7, 61.9], Russia: [105.3, 61.5], Turkey: [35.2, 39], "Saudi Arabia": [45.1, 23.9], "United Arab Emirates": [53.8, 23.4], Israel: [34.9, 31], Egypt: [30.8, 26.8],
  "South Africa": [22.9, -30.6], Nigeria: [8.7, 9.1], Cambodia: [104.9, 12.6], Myanmar: [95.9, 21.9], Laos: [102.5, 19.9], "North Korea": [127.5, 40.3], Macau: [113.5, 22.2],
  Belgium: [4.5, 50.5], Switzerland: [8.2, 46.8], Austria: [14.6, 47.5], Portugal: [-8.2, 39.4], Ukraine: [31.2, 48.4], Uzbekistan: [64.6, 41.4], "Czech Republic": [15.5, 49.8]
};

async function kpWorldMap(body) {
  body.replaceChildren(kpHeader("World map", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["World map"]]), kpSkeleton(400));
  const directory = await kpDirectory();
  const shards = await Promise.all(Array.from({ length: directory.index.shards || 64 }, (_, i) => idolsFetch(`data/idols/people/${String(i).padStart(2, "0")}.json`).catch(() => ({ people: {} }))));
  const people = shards.flatMap((s) => Object.values(s.people || {}));
  const state = { layer: "nationality" };
  const area = element("div", "kp-map-wrap");
  const listBox = element("div", "kp-map-list");
  const draw = () => {
    const counts = new Map();
    const members = new Map();
    const add = (country, row) => { if (!country) return; counts.set(country, (counts.get(country) || 0) + 1); if (!members.has(country)) members.set(country, []); members.get(country).push(row); };
    if (state.layer === "nationality") for (const p of people) for (const n of p.nationality || []) add(n, { id: p.id, n: p.name });
    else if (state.layer === "groups") for (const g of Object.values(directory.groupRecords)) for (const c of g.country || []) add(c, { id: g.id, n: g.name });
    else for (const c of kpopGetState().concerts) add(c.country, { id: "", n: `${c.artist} · ${kpDate(c.date)}` });
    const width = 960, height = 480;
    const svg = kpSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "kp-map", role: "img", "aria-label": `World map: ${[...counts].map(([c, n]) => `${c} ${n}`).join(", ")}` });
    for (let lon = -180; lon <= 180; lon += 30) svg.append(kpSvg("line", { x1: ((lon + 180) / 360) * width, x2: ((lon + 180) / 360) * width, y1: 0, y2: height, class: "kp-grid" }));
    for (let lat = -60; lat <= 90; lat += 30) svg.append(kpSvg("line", { x1: 0, x2: width, y1: ((90 - lat) / 180) * height, y2: ((90 - lat) / 180) * height, class: "kp-grid" }));
    const max = Math.max(1, ...counts.values());
    const unplaced = [];
    for (const [country, n] of [...counts].sort((a, b) => b[1] - a[1])) {
      const c = kpCountryCentres[country];
      if (!c) { unplaced.push([country, n]); continue; }
      const circle = kpSvg("circle", { cx: ((c[0] + 180) / 360) * width, cy: ((90 - c[1]) / 180) * height, r: 4 + Math.sqrt(n / max) * 30, class: "kp-map-dot", tabindex: "0" });
      circle.append(kpSvg("title", {}, `${country}: ${n}`));
      const show = () => {
        listBox.replaceChildren(element("h4", "kp-subhead", `${country} · ${n}`));
        const ul = element("ul", "kp-chip-list");
        for (const row of members.get(country).slice(0, 80)) ul.append(row.id ? kpLink(`#kpop/artist/${row.id}`, row.n, "kp-chip") : element("span", "kp-chip", row.n));
        listBox.append(ul);
      };
      circle.addEventListener("click", show);
      circle.addEventListener("keydown", (event) => { if (event.key === "Enter") show(); });
      svg.append(circle);
      if (n / max > 0.08) svg.append(kpSvg("text", { x: ((c[0] + 180) / 360) * width, y: ((90 - c[1]) / 180) * height + 4, "text-anchor": "middle", class: "kp-map-label" }, String(n)));
    }
    area.replaceChildren(svg);
    const table = kpBars([...counts].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([label, value]) => ({ label, value })));
    listBox.replaceChildren(element("h4", "kp-subhead", "By country"), table);
    if (unplaced.length) listBox.append(kpNote(`Not on the map (no centre point listed): ${unplaced.map(([c, n]) => `${c} (${n})`).join(", ")}.`));
  };
  body.replaceChildren(kpHeader("World map", [["K-pop", "#kpop"], ["Media", "#kpop/media"], ["World map"]], { sub: "Idols by nationality and groups by country (Wikidata), and the countries of concerts you've logged. Circles sit at approximate country centres on a simple longitude/latitude grid; no personal locations are shown." }),
    kpSeg([["nationality", "Idol nationalities"], ["groups", "Group countries"], ["concerts", "Your concerts"]], state.layer, (v) => { state.layer = v; draw(); }, "Layer"), area, listBox);
  draw();
}

// ---------- news ----------

async function kpNewsView(body) {
  body.replaceChildren(kpHeader("News", [["K-pop", "#kpop"], ["News"]]), kpSkeleton(400));
  const [sidebar, directory] = await Promise.all([kpSidebar().catch(() => null), kpDirectory()]);
  const items = (sidebar?.news?.items || []).filter((i) => i.url && i.title);
  // Group duplicate coverage: headlines sharing most of their significant words are one story.
  const words = (t) => new Set(mcFold(t).split(" ").filter((w) => w.length > 3 && !["with", "from", "their", "after", "will", "into", "about", "this", "that", "announce", "announces"].includes(w)));
  const stories = [];
  for (const item of items.sort((a, b) => String(b.published).localeCompare(String(a.published)))) {
    const w = words(item.title);
    const match = stories.find((s) => { const shared = [...w].filter((x) => s.words.has(x)).length; return shared >= 3 && shared / Math.min(w.size, s.words.size) >= 0.6; });
    if (match) match.items.push(item);
    else stories.push({ words: w, items: [item] });
  }
  const topics = [["all", "All"], ["comeback", "Comebacks & releases"], ["concert", "Concerts & tours"], ["chart", "Charts & records"], ["award", "Awards"], ["agency", "Agency & industry"], ["variety", "TV & variety"]];
  const topicOf = (t) => /comeback|release|album|single|mv|teaser|tracklist|debut/i.test(t) ? "comeback" : /tour|concert|world tour|stadium|festival|coachella|fan ?meeting/i.test(t) ? "concert"
    : /chart|billboard|record|million|sales|no\. ?1|streams|certif/i.test(t) ? "chart" : /award|mama|daesang|wins? /i.test(t) ? "award"
      : /agency|contract|entertainment|label|lawsuit|ceo|company|sign/i.test(t) ? "agency" : /drama|variety|show|film|actor|acting|cast/i.test(t) ? "variety" : "other";
  const names = [...directory.groups.values()].filter((g) => g.n.length > 2).map((g) => ({ id: g.id, n: g.n, re: new RegExp(`(^|[^\\p{L}])${g.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu") }));
  let topic = "all";
  const area = element("div", "kp-news");
  const draw = () => {
    const list = stories.filter((s) => topic === "all" || topicOf(s.items[0].title) === topic);
    area.replaceChildren();
    if (!list.length) { area.append(kpEmpty(items.length ? "No stories in this topic." : "News refreshes daily.")); return; }
    const [lead, ...rest] = list;
    const leadCard = element("article", "kp-news-lead");
    if (lead.items[0].image) { const img = element("img"); img.src = lead.items[0].image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; leadCard.append(img); }
    const leadText = element("div");
    leadText.append(element("span", "kp-kicker", topics.find(([t]) => t === topicOf(lead.items[0].title))?.[1] || "News"), kpExternal(lead.items[0].url, lead.items[0].title, "kp-news-lead-title"),
      element("small", "", [kpHost(lead.items[0].url), kpWhen(lead.items[0].published)].join(" · ")));
    leadText.append(kpTagged(lead.items[0].title, names));
    if (lead.items.length > 1) leadText.append(element("small", "kp-note", `Also covered by ${lead.items.slice(1).map((i) => kpHost(i.url)).join(", ")}`));
    leadCard.append(leadText);
    area.append(leadCard);
    const grid = element("div", "kp-news-grid");
    for (const story of rest.slice(0, 40)) {
      const item = story.items[0];
      const card = element("article", "kp-news-card");
      if (item.image) { const img = element("img"); img.src = item.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; img.addEventListener("error", () => img.remove(), { once: true }); card.append(img); }
      card.append(kpExternal(item.url, item.title, "kp-news-title"), element("small", "", [kpHost(item.url), kpWhen(item.published)].join(" · ")), kpTagged(item.title, names));
      if (story.items.length > 1) card.append(element("small", "kp-note", `+${story.items.length - 1} more source${story.items.length > 2 ? "s" : ""}`));
      const save = element("button", "kp-button is-small is-ghost", kpopHas("bookmarks", `news-${item.url}`.slice(0, 190)) ? "Saved ✓" : "Save");
      save.type = "button";
      save.addEventListener("click", () => { kpopPut("bookmarks", { id: `news-${item.url}`.slice(0, 190), type: "news", title: item.title, href: item.url, date: String(item.published).slice(0, 10), note: kpHost(item.url) }); save.textContent = "Saved ✓"; });
      card.append(save);
      grid.append(card);
    }
    area.append(grid);
  };
  body.replaceChildren(kpHeader("News", [["K-pop", "#kpop"], ["News"]], { sub: "Headlines and links from K-pop news sources (Soompi and others in the daily feed). Stories covered by several outlets are grouped. Read the full articles on the publishers' sites." }),
    kpSeg(topics, topic, (v) => { topic = v; draw(); }, "Topic"), area, kpNote("Topics are matched from headline words and can be wrong. Headlines may report allegations or unconfirmed news; check the article for what's confirmed."),
    ...(typeof createRedditWidget === "function" ? [createRedditWidget("kpop")] : []));
  draw();
}

function kpTagged(title, names) {
  const row = element("span", "kp-tags");
  for (const n of names.filter((x) => x.re.test(title)).slice(0, 4)) row.append(kpLink(`#kpop/artist/${n.id}`, n.n, "kp-tag"));
  return row;
}
