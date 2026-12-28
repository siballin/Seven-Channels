// K-pop hub: release browser, release (album) pages and song pages, all from the shared music database.
// Credits link to canonical profiles: people open their Music Lab profile; artists open their K-pop profile.
// Ratings, favorites and credit corrections are stored in Music Lab's library (shared with Music Lab), keyed by the
// MusicBrainz release and recording ids. No lyrics are shown.

const kpReleaseState = { q: "", type: "", genre: "", year: "", credited: "", shown: 60 };

async function kpReleasesView(body) {
  body.replaceChildren(kpHeader("Releases", [["K-pop", "#kpop"], ["Music"]]), kpSkeleton(400));
  const [releasesData, names, index] = await Promise.all([mcReleases(), kpNames(), mcIndex()]);
  const genres = new Map();
  for (const release of releasesData.list) for (const genre of release.genres || []) genres.set(genre, (genres.get(genre) || 0) + 1);
  const years = [...new Set(releasesData.list.map((r) => String(r.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const controls = element("div", "kp-controls");
  const q = element("input");
  q.type = "search";
  q.placeholder = "Title or artist";
  q.value = kpReleaseState.q;
  const sel = (options, value, label) => {
    const s = element("select");
    s.setAttribute("aria-label", label);
    for (const [v, t] of options) { const o = element("option", "", t); o.value = v; s.append(o); }
    s.value = value;
    return s;
  };
  const type = sel([["", "Any type"], ["Album", "Albums"], ["EP", "EPs"], ["Single", "Singles"], ["other", "Other (soundtracks, remixes, live…)"]], kpReleaseState.type, "Type");
  const genre = sel([["", "Any genre tag"], ...[...genres].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([g, n]) => [g, `${g} (${n})`])], kpReleaseState.genre, "Genre");
  const year = sel([["", "Any year"], ...years.map((y) => [y, y])], kpReleaseState.year, "Year");
  const credited = sel([["", "With or without credits"], ["1", "With credits"]], kpReleaseState.credited, "Credits");
  controls.append(q, type, genre, year, credited);
  const count = element("p", "kp-count");
  const grid = element("div", "kp-release-grid");
  const more = element("button", "kp-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { kpReleaseState.shown += 60; draw(); });
  const draw = () => {
    Object.assign(kpReleaseState, { q: q.value, type: type.value, genre: genre.value, year: year.value, credited: credited.value });
    let list = releasesData.list.filter((r) => {
      if (type.value === "other" ? ["Album", "EP", "Single"].includes(r.type) && !(r.secondary || []).length : type.value && (r.type !== type.value || (r.secondary || []).length)) return false;
      if (genre.value && !(r.genres || []).includes(genre.value)) return false;
      if (year.value && !String(r.date || "").startsWith(year.value)) return false;
      if (credited.value && !r.credited) return false;
      return true;
    });
    if (q.value.trim()) {
      const query = q.value.trim();
      list = list.map((r) => ({ r, s: Math.max(mcMatchScore(query, r.title), ...(r.artists || []).map((id) => mcMatchScore(query, names.get(id) || "") * 0.9)) })).filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s).map((x) => x.r);
    }
    count.textContent = `${list.length.toLocaleString()} releases`;
    grid.replaceChildren(...list.slice(0, kpReleaseState.shown).map((r) => kpReleaseCard(r, names)));
    // Start the first visible covers immediately; leave the rest lazy to keep the browser's request queue clear.
    for (const image of [...grid.querySelectorAll(".kp-cover img")].slice(0, 8)) {
      image.loading = "eager";
      image.fetchPriority = "high";
    }
    if (!list.length) grid.append(kpEmpty("No releases match."));
    more.hidden = list.length <= kpReleaseState.shown;
  };
  for (const s of [type, genre, year, credited]) s.addEventListener("change", () => { kpReleaseState.shown = 60; draw(); });
  let timer;
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { kpReleaseState.shown = 60; draw(); }, 150); });
  body.replaceChildren(kpHeader("Releases", [["K-pop", "#kpop"], ["Music"]], { sub: "Albums, EPs and singles by directory artists, from MusicBrainz, newest first. Genre tags are MusicBrainz's community tags." }),
    controls, count, grid, more, kpCoverageNote(index), ...(typeof createKpopLookup === "function" ? [createKpopLookup()] : []));
  draw();
}

// ---------- release page ----------

async function kpReleasePage(body, id) {
  body.replaceChildren(kpSkeleton(480));
  const [detail, releasesData, index, names] = await Promise.all([mcRelease(id), mcReleases().catch(() => ({ byId: new Map(), byArtist: new Map() })), mcIndex(), kpNames()]);
  const summary = releasesData.byId.get(id);
  if (!detail && !summary) {
    body.replaceChildren(kpHeader("Release not found", [["K-pop", "#kpop"], ["Music", "#kpop/music"]]),
      kpEmpty("This release isn't in the shared database yet.", kpLink(`#music/group/${id}`, "Look it up in Music Lab (live MusicBrainz)", "kp-button")));
    return;
  }
  const d = detail || { id, t: summary.title, ty: summary.type, sec: summary.secondary, d: summary.date, a: (summary.artists || []).map((a) => [a, names.get(a) || "", ""]), g: summary.genres, tr: [], cr: {}, v: [], l: {}, lab: [] };
  const artistLine = d.a.map((a) => a[1] + (a[2] || "")).join("");
  kpRemember({ href: `#kpop/release/${id}`, title: d.t, kind: "release" });
  const page = element("article", "kp-release-page");
  // Era mode: the page takes its colour from the artwork (falls back to a stable hue).
  page.style.setProperty("--kp-era-hue", String(mcHue(id)));
  mcArtworkColor(mcCoverUrl(id, 250)).then((rgb) => { if (rgb) page.style.setProperty("--kp-era", `rgb(${rgb.join(" ")})`); page.classList.add("has-era"); });
  const hero = element("header", "kp-release-hero");
  hero.append(kpCover(id, d.t, 500, "kp-cover is-hero"));
  const text = element("div", "kp-release-hero-text");
  const crumbs = element("nav", "kp-crumbs");
  crumbs.setAttribute("aria-label", "Breadcrumb");
  crumbs.append(kpLink("#kpop", "K-pop"), " / ", kpLink("#kpop/music", "Music"), " / ", element("span", "", d.t));
  text.append(crumbs, element("span", "kp-kicker", [d.ty, ...(d.sec || [])].filter(Boolean).join(" · ")), element("h2", "kp-release-title", d.t));
  const artists = element("p", "kp-release-artists");
  for (const [aid, name, join] of d.a) artists.append(aid && index.byId.get(aid) ? kpLink(mcHref(index.byId.get(aid)), name, "kp-strong-link") : document.createTextNode(name), join || "");
  text.append(artists);
  const totalLength = d.tr.reduce((sum, t) => sum + (t[4] || 0), 0);
  text.append(element("p", "kp-release-facts", [kpDate(d.d, { year: "numeric", month: "long", day: "numeric" }), d.tr.length ? `${d.tr.length} tracks` : "", totalLength ? kpDuration(totalLength) : "",
    (d.lab || []).join(", "), (d.g || []).slice(0, 3).join(", ")].filter(Boolean).join(" · ")));
  const actions = element("div", "kp-actions");
  const ref = { key: d.rel ? `album:${d.rel}` : "", title: d.t, subtitle: artistLine, image: mcCoverUrl(id, 250), release: d.rel || "" };
  if (ref.key) actions.append(kpFavButton(ref, { label: "Favorite release" }), kpRatingControl(ref));
  actions.append(kpCollectionButton({ release: id, title: d.t, artistName: artistLine, versions: d.v }), kpWishlistButton({ id, title: d.t, artistName: artistLine }));
  for (const [key, label] of [["spotify", "Spotify"], ["appleMusic", "Apple Music"], ["youtubeMusic", "YouTube Music"]]) if (d.l?.[key]) actions.append(kpExternal(d.l[key], `${label} ↗`, "kp-button is-ghost"));
  if (typeof creatorStudioAddIdea === "function") actions.append(kpStudioButton(`Album reaction: ${artistLine} – ${d.t}`, `${artistLine} – ${d.t}`, `#kpop/release/${id}`, "Album reaction"));
  text.append(actions);
  hero.append(text);
  page.append(hero);

  const grid = element("div", "kp-release-grid-layout");
  const main = element("div");
  const side = element("aside");
  // Tracklist with credits.
  const tracks = kpSection("Tracklist", { kicker: d.tr.length ? "Credits from MusicBrainz" : "" });
  if (d.tr.length) {
    const lead = new Set(d.lead || []);
    const ol = element("ol", "kp-tracklist");
    tracks.append(mcLastFm.panel("kp-button is-ghost"));
    for (const [disc, pos, rec, title, length, trackArtists, links] of d.tr) {
      const li = element("li", lead.has(rec) ? "is-lead" : "");
      li.style.setProperty("--n",Math.min(ol.childElementCount,10));
      const row = element("div", "kp-track-row");
      row.append(element("span", "kp-track-no", `${d.tr.some((t) => t[0] > 1) ? `${disc}-` : ""}${pos}`), kpLink(`#kpop/song/${rec}`, title, "kp-track-title"));
      if (lead.has(rec)) row.append(element("span", "kp-chip is-small", "Also a single"));
      const featuring = (trackArtists || []).filter((a) => !d.a.some((x) => x[0] === a[0])).map((a) => a[1]);
      if (featuring.length) row.append(element("small", "kp-track-feat", `with ${featuring.join(", ")}`));
      row.append(element("span", "kp-track-len", length ? kpDuration(length) : ""));
      li.append(row);
      if (rec) {
        const subtitle = (trackArtists || []).map(([_, name, join]) => name + (join || "")).join("") || artistLine;
        const songRef = { key: `song:${rec}`, title, subtitle, image: ref.image, release: ref.release };
        li.append(mcLastFm.track(subtitle, title));
        row.append(kpFavButton(songRef, { label: "Favorite song" }), kpRatingControl(songRef, { compact: true }));
        const more = element("details", "kp-track-more");
        const summary = element("summary", "", "More");
        summary.setAttribute("aria-label", `More actions and review for ${title}`);
        more.append(summary);
        more.addEventListener("toggle", () => {
          if (!more.open || more.childElementCount > 1) return;
          const shortcuts = element("div", "kp-actions");
          kpAppendSongActions(shortcuts, songRef, links);
          more.append(shortcuts, kpReviewBox(songRef, "song"));
        });
        li.append(more);
      }
      const credits = mcGroupCredits(d.cr?.[rec] || []).filter((group) => mcCreativeRoles.has(group.role));
      if (credits.length) {
        const dl = element("dl", "kp-track-credits");
        for (const group of credits) {
          const dd = element("dd");
          group.people.forEach((p, i) => { const e = index.byId.get(p.id); dd.append(...(i ? [", "] : []), kpLink(e ? mcHref(e) : `#music/person/${p.id}`, e?.n || p.id)); });
          dl.append(element("dt", "", group.label), dd);
        }
        li.append(dl);
      }
      ol.append(li);
    }
    tracks.append(ol);
    if ((d.lead || []).length) tracks.append(kpNote("“Also a single” marks tracks released as their own single within 45 days of this release (inferred from MusicBrainz dates; agencies' title-track announcements aren't in the data)."));
  } else tracks.append(kpEmpty("The tracklist and credits haven't been collected yet; they're fetched from MusicBrainz a little each day.", kpLink(`#music/group/${id}`, "See it live in Music Lab", "kp-button")));
  main.append(tracks);

  // Credits summary by role.
  const allRows = Object.values(d.cr || {}).flat();
  if (allRows.length) {
    const credits = kpSection("Album credits", { kicker: "Everyone credited, by role" });
    const groups = mcGroupCredits(allRows);
    const dl = element("dl", "kp-credit-summary");
    for (const group of groups) {
      const counts = new Map();
      for (const p of group.people) counts.set(p.id, (counts.get(p.id) || 0) + 1);
      const dd = element("dd");
      [...new Set(group.people.map((p) => p.id))].forEach((pid, i) => { const e = index.byId.get(pid); dd.append(...(i ? [", "] : []), kpLink(e ? mcHref(e) : `#music/person/${pid}`, e?.n || pid)); });
      dl.append(element("dt", "", group.label), dd);
    }
    credits.append(dl, kpNote("Production, arrangement and engineering come from recordings; songwriting, composition and lyrics from works. They're never merged, so a composer isn't listed as a producer."));
    main.append(credits);
  }

  // Versions (physical and regional editions).
  const versions = kpSection("Versions & editions", { kicker: `${d.v.length} on MusicBrainz` });
  if (d.v.length) {
    const wrap = element("div", "kp-table-wrap");
    const table = element("table", "kp-table");
    const head = element("tr");
    for (const label of ["Version", "Date", "Country", "Format", "Packaging", "Label", ""]) head.append(element("th", "", label));
    table.append(head);
    const owned = new Set(kpopGetState().collection.filter((c) => c.release === id).map((c) => c.version));
    for (const [rid, version, date, country, format, packaging, label] of d.v) {
      const tr = element("tr", owned.has(rid) ? "is-owned" : "");
      const add = element("button", "kp-button is-small", owned.has(rid) ? "Owned ✓" : "Add");
      add.type = "button";
      add.addEventListener("click", () => { kpAddToCollection({ release: id, version: rid, versionName: version || d.t, title: d.t, artistName: artistLine, format, status: "owned" }); add.textContent = "Owned ✓"; tr.classList.add("is-owned"); });
      const td = element("td");
      td.append(add);
      tr.append(element("td", "", version || "Standard"), element("td", "", kpDate(date)), element("td", "", country), element("td", "", format), element("td", "", packaging === "None" ? "" : packaging), element("td", "", label), td);
      table.append(tr);
    }
    wrap.append(table);
    versions.append(wrap, kpNote("Versions are separate MusicBrainz releases of the same album (members' versions, POCA, photobook, Japanese pressings…). They aren't counted as separate albums."));
  } else versions.append(kpEmpty("No version list yet."));
  main.append(versions);

  // Side: your review, chart and show records, related releases.
  if (ref.key) side.append(kpReviewBox(ref, "release"));
  const records = await kpRecords().catch(() => null);
  const artistIds = new Set(d.a.map((a) => a[0]).filter(Boolean));
  const titles = new Set(d.tr.map((t) => mcFold(t[3])).concat(mcFold(d.t)));
  const wins = (records?.shows || []).flatMap((show) => show.wins.filter((w) => artistIds.has(w.artistId) && titles.has(mcFold(w.song))).map((w) => ({ ...w, show: show.name })));
  const chartRows = [...(records?.charts?.album || []), ...(records?.charts?.digital || [])].filter((r) => artistIds.has(r.artistId) && titles.has(mcFold(r.title)));
  const sales = (records?.bestSelling || []).filter((r) => artistIds.has(r.artistId) && mcFold(r.album) === mcFold(d.t));
  const recordCard = kpSection("Charts & music shows", { kicker: "From Wikipedia" });
  if (wins.length || chartRows.length || sales.length) {
    const ul = element("ul", "kp-mini-list is-plain");
    if (wins.length) {
      const bySong = mcShowStats(wins).songs;
      for (const song of bySong) ul.append(kpMiniRow(`${song.wins} win${song.wins === 1 ? "" : "s"}`, `“${song.song}”`, [...new Set(wins.filter((w) => mcFold(w.song) === mcFold(song.song)).map((w) => w.show))].join(", ")));
    }
    for (const row of chartRows.slice(0, 6)) ul.append(kpMiniRow("No. 1", row.title, `${row.chart} · week of ${kpDate(row.week)}`));
    for (const row of sales) ul.append(kpMiniRow("Sales", kpCompact(row.sales), `${row.salesText} (Circle Chart, via Wikipedia)`));
    recordCard.append(ul);
  } else recordCard.append(kpEmpty("No music show wins, Circle Chart number ones or sales entries matched this release on the pages covered."));
  side.append(recordCard);
  const related = new Set();
  const relatedList = [];
  for (const aid of artistIds) for (const r of releasesData.byArtist.get(aid) || []) if (r.id !== id && !related.has(r.id) && ["Album", "EP"].includes(r.type)) { related.add(r.id); relatedList.push(r); }
  if (relatedList.length) {
    const card = kpSection("More from the artist");
    const row = element("div", "kp-mini-grid");
    for (const r of relatedList.sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(d.d)) - Math.abs(Date.parse(b.date) - Date.parse(d.d))).slice(0, 6)) row.append(kpReleaseCard(r, names, { showArtist: false }));
    card.append(row);
    side.append(card);
  }
  const links = element("p", "kp-note");
  links.append("Sources: ", kpExternal(`https://musicbrainz.org/release-group/${id}`, "MusicBrainz"), d.l?.wikidata ? " · " : "", d.l?.wikidata ? kpExternal(d.l.wikidata, "Wikidata") : "",
    d.l?.genius ? " · " : "", d.l?.genius ? kpExternal(d.l.genius, "Genius (lyrics & annotations)") : "", " · ", kpLink(`#music/group/${id}`, "Music Lab view"));
  side.append(links);
  grid.append(main, side);
  page.append(grid);
  body.replaceChildren(page);
}

function kpMiniRow(label, title, sub) {
  const li = element("li");
  li.append(element("span", "kp-mini-label", label));
  const text = element("span");
  text.append(element("strong", "", title), element("small", "", sub));
  li.append(text);
  return li;
}

function kpDuration(seconds) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

function kpAppendSongActions(actions, ref, links) {
  const bSide = element("button", "kp-button is-ghost", kpopHas("lists", "b-sides") && kpopGetState().lists.find((l) => l.id === "b-sides")?.items?.some((i) => i.key === ref.key) ? "In favorite B-sides ✓" : "Add to favorite B-sides");
  bSide.type = "button";
  bSide.addEventListener("click", () => { kpListAdd("b-sides", "Favorite B-sides", ref); bSide.textContent = "In favorite B-sides ✓"; });
  actions.append(bSide);
  for (const [key, label] of [["spotify", "Spotify"], ["appleMusic", "Apple Music"], ["youtube", "YouTube"], ["youtubeMusic", "YouTube Music"]]) if (links?.[key]) actions.append(kpExternal(links[key], `${label} ↗`, "kp-button is-ghost"));
}

/** 1–10 rating stored in Music Lab's library (so Music Lab shows the same rating). */
function kpRatingControl(ref, { compact = false } = {}) {
  const wrap = element("label", "kp-rating");
  const select = element("select");
  if (compact) select.setAttribute("aria-label", `Rate ${ref.title} out of 10`);
  else wrap.append(element("span", "", "Your rating"));
  for (const value of ["", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) { const o = element("option", "", value ? `${value}/10` : compact ? "Rate" : "–"); o.value = value; select.append(o); }
  select.value = String(mcLibraryItem(ref.key)?.rating ?? "");
  select.addEventListener("change", () => {
    mcLibraryUpdate(ref, { rating: select.value ? Number(select.value) : null });
    if (select.value) kpopPut("journal", { id: `rate-${ref.key}-${Date.now()}`, key: ref.key, title: ref.title, subtitle: ref.subtitle, kind: "rating", rating: Number(select.value), at: new Date().toISOString(), listened: false });
  });
  wrap.append(select);
  return wrap;
}

/** Review with optional category scores and a custom scale; the note itself syncs to Music Lab's library. */
function kpReviewBox(ref, kind) {
  const card = kpSection("Your review", { kicker: "Saved to your library · shared with Music Lab" });
  const existing = kpopGetState().ratings.find((r) => r.id === ref.key) || {};
  const form = element("form", "kp-review-form");
  const text = element("textarea");
  text.rows = 4;
  text.placeholder = "What stood out? Production, vocals, the B-sides…";
  text.value = mcLibraryItem(ref.key)?.note || "";
  text.setAttribute("aria-label", "Review");
  const categories = element("fieldset", "kp-review-cats");
  categories.append(element("legend", "", "Optional category scores (1–10)"));
  const cats = kind === "song" ? ["Production", "Vocals", "Songwriting", "Arrangement", "Originality", "Replay value"] : ["Production", "Vocals", "Songwriting", "Arrangement", "Cohesiveness", "Originality", "Replay value"];
  const inputs = {};
  for (const cat of cats) {
    const label = element("label", "", cat);
    const input = element("input");
    input.type = "number";
    input.min = "1";
    input.max = "10";
    input.value = existing.categories?.[cat] ?? "";
    inputs[cat] = input;
    label.append(input);
    categories.append(label);
  }
  const listened = element("label", "kp-check");
  const check = element("input");
  check.type = "checkbox";
  listened.append(check, " Log a listen today (counts in Wrapped)");
  const status = element("p", "kp-note");
  status.setAttribute("role", "status");
  const save = element("button", "kp-button is-primary", "Save review");
  save.type = "submit";
  form.append(text, categories, listened, save, status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const scores = Object.fromEntries(Object.entries(inputs).filter(([, input]) => input.value).map(([cat, input]) => [cat, Math.max(1, Math.min(10, Number(input.value)))]));
    mcLibraryUpdate(ref, { note: text.value.trim().slice(0, 4000) });
    kpopPut("ratings", { id: ref.key, kind, title: ref.title, subtitle: ref.subtitle, image: ref.image || "", categories: scores, reviewedAt: new Date().toISOString() });
    if (check.checked) kpopPut("journal", { id: `listen-${ref.key}-${Date.now()}`, key: ref.key, title: ref.title, subtitle: ref.subtitle, kind: "listen", listened: true, at: new Date().toISOString() });
    status.textContent = "Saved.";
    check.checked = false;
  });
  card.append(form);
  return card;
}

function kpCollectionButton({ release, title, artistName, versions }) {
  const owned = kpopGetState().collection.some((c) => c.release === release && c.status !== "wishlist");
  const button = element("button", "kp-button", owned ? "In collection ✓" : "Add to collection");
  button.type = "button";
  button.addEventListener("click", () => {
    if (versions?.length > 1) {
      document.querySelector(".kp-release-page .kp-table")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    kpAddToCollection({ release, version: versions?.[0]?.[0] || "", versionName: versions?.[0]?.[1] || title, title, artistName, format: versions?.[0]?.[4] || "", status: "owned" });
    button.textContent = "In collection ✓";
  });
  button.title = versions?.length > 1 ? "Pick the version you own below" : "";
  return button;
}

function kpWishlistButton({ id, title, artistName }) {
  const key = `wish-${id}`;
  const on = () => kpopHas("collection", key);
  const button = element("button", "kp-button is-ghost", on() ? "On wishlist ✓" : "Wishlist");
  button.type = "button";
  button.addEventListener("click", () => {
    if (on()) kpopRemove("collection", key);
    else kpopPut("collection", { id: key, release: id, title, artistName, status: "wishlist" });
    button.textContent = on() ? "On wishlist ✓" : "Wishlist";
  });
  return button;
}

function kpAddToCollection(item) {
  const id = `col-${item.release}-${item.version || "std"}`;
  kpopRemove("collection", `wish-${item.release}`);
  return kpopPut("collection", { id, acquired: new Date().toISOString().slice(0, 10), condition: "Mint", ...item });
}

function kpStudioButton(title, label, href, category) {
  const button = element("button", "kp-button is-ghost", "Reaction idea → Creator Studio");
  button.type = "button";
  button.addEventListener("click", () => {
    const idea = creatorStudioAddIdea({ title, category, release: { label, href, source: "K-pop" } });
    if (idea) button.replaceWith(kpLink("#creator/ideas", "Added to Creator Studio ideas →", "kp-button"));
  });
  return button;
}

// ---------- song page ----------

async function kpSongPage(body, id) {
  body.replaceChildren(kpSkeleton(420));
  const [song, index, names] = await Promise.all([mcSong(id), mcIndex(), kpNames()]);
  if (!song) {
    body.replaceChildren(kpHeader("Song not found", [["K-pop", "#kpop"], ["Music", "#kpop/music"]]), kpEmpty("This song isn't in the shared database yet.", kpLink(`#music/song/${id}`, "Look it up in Music Lab", "kp-button")));
    return;
  }
  const release = song.releaseDetail;
  const track = song.track;
  const artistIds = (track?.[5] || []).map((a) => a[0]).filter(Boolean);
  const artistLine = (track?.[5] || []).map((a) => a[1] + (a[2] || "")).join("") || (release?.a || []).map((a) => a[1]).join(", ");
  kpRemember({ href: `#kpop/song/${id}`, title: song.title, kind: "song" });
  const page = element("article", "kp-song-page");
  page.style.setProperty("--kp-era-hue", String(mcHue(song.release)));
  mcArtworkColor(mcCoverUrl(song.release, 250)).then((rgb) => { if (rgb) page.style.setProperty("--kp-era", `rgb(${rgb.join(" ")})`); page.classList.add("has-era"); });
  const hero = element("header", "kp-release-hero is-song");
  hero.append(kpCover(song.release, release?.t || song.title, 500, "kp-cover is-hero"));
  const text = element("div", "kp-release-hero-text");
  const crumbs = element("nav", "kp-crumbs");
  crumbs.setAttribute("aria-label", "Breadcrumb");
  crumbs.append(kpLink("#kpop", "K-pop"), " / ", kpLink(`#kpop/release/${song.release}`, release?.t || "Release"), " / ", element("span", "", song.title));
  text.append(crumbs, element("span", "kp-kicker", "Song"), element("h2", "kp-release-title", song.title));
  const artists = element("p", "kp-release-artists");
  for (const [aid, name, join] of track?.[5] || []) artists.append(aid && index.byId.get(aid) ? kpLink(mcHref(index.byId.get(aid)), name, "kp-strong-link") : document.createTextNode(name), join || "");
  text.append(artists, element("p", "kp-release-facts", [release ? `From ${release.t}` : "", kpDate(release?.d), song.length ? kpDuration(song.length) : "", (release?.g || []).slice(0, 3).join(", ")].filter(Boolean).join(" · ")));
  const ref = { key: `song:${id}`, title: song.title, subtitle: artistLine, image: mcCoverUrl(song.release, 250), release: release?.rel || "" };
  const actions = element("div", "kp-actions");
  actions.append(kpFavButton(ref, { label: "Favorite song" }), kpRatingControl(ref));
  kpAppendSongActions(actions, ref, track?.[6]);
  if (typeof creatorStudioAddIdea === "function") actions.append(kpStudioButton(`Reacting to ${artistLine} – ${song.title}`, `${artistLine} – ${song.title}`, `#kpop/song/${id}`, "Song reaction"));
  text.append(actions);
  hero.append(text);
  page.append(hero);

  const grid = element("div", "kp-release-grid-layout");
  const main = element("div");
  const side = element("aside");
  // Credits by role, plus your additions (shared with Music Lab).
  const creditCard = kpSection("Credits", { kicker: "MusicBrainz · each name opens their profile" });
  const groups = mcGroupCredits(song.credits);
  if (groups.length) {
    const dl = element("dl", "kp-credit-summary is-song");
    for (const group of groups) {
      const dd = element("dd");
      group.people.forEach((p, i) => {
        const e = index.byId.get(p.id);
        dd.append(...(i ? [", "] : []), kpLink(e ? mcHref(e) : `#music/person/${p.id}`, e?.n || p.id));
        const labels = p.labels.filter((l) => l && !["producer", "composer", "lyricist", "arranger", "writer", "mix", "mastering"].includes(l));
        if (labels.length) dd.append(element("small", "", ` (${labels.join(", ")})`));
      });
      dl.append(element("dt", "", group.label), dd);
    }
    creditCard.append(dl);
  } else creditCard.append(kpEmpty("MusicBrainz has no credits for this song yet."));
  const corrections = mcCorrectionsFor(id);
  if (corrections.length) {
    const list = element("ul", "kp-corrections");
    for (const c of corrections) {
      const li = element("li");
      li.append(element("span", "kp-chip is-small", "Your addition · unverified"), ` ${mcRoleLabels[c.role] || c.role}: `, element("strong", "", c.name), " ", kpExternal(c.source, "source"));
      list.append(li);
    }
    creditCard.append(list);
  }
  creditCard.append(kpCorrectionForm(id, song.title));
  main.append(creditCard);
  // Samples and remixes, only when MusicBrainz documents them.
  const relations = [["samples material", "Samples / sampled by"], ["remix", "Remix relationships"]].filter(([key]) => links[key]?.length);
  if (relations.length) {
    const card = kpSection("Samples & remixes", { kicker: "Documented on MusicBrainz" });
    for (const [key, label] of relations) {
      card.append(element("h4", "kp-subhead", label));
      const ul = element("ul", "kp-mini-list is-plain");
      for (const rel of links[key]) { const li = element("li"); li.append(kpLink(`#kpop/song/${rel.id}`, rel.title), element("small", "", rel.direction === "backward" ? " (sampled/remixed this)" : "")); ul.append(li); }
      card.append(ul);
    }
    main.append(card);
  }
  // Shared-producer recommendations.
  const recCard = kpSection("Songs with the same creative team", { kicker: "Shared producers and writers" });
  main.append(recCard);
  kpSharedCreditSongs(song, index).then((rows) => {
    if (!rows.length) { recCard.append(kpEmpty("No other songs in the database share a producer or writer with this one yet.")); return; }
    const ul = element("ul", "kp-rec-list");
    for (const row of rows.slice(0, 12)) {
      const li = element("li");
      li.append(kpCover(row.release, row.title, 250, "kp-search-cover"));
      const t = element("span");
      t.append(kpLink(`#kpop/song/${row.id}`, row.title, "kp-strong-link"), element("small", "", `${(row.artists || []).map((a) => names.get(a)).filter(Boolean).join(", ")} · ${row.reason}`));
      li.append(t);
      ul.append(li);
    }
    recCard.append(ul);
  });
  // Performances: music show wins for this song.
  const records = await kpRecords().catch(() => null);
  const wins = (records?.shows || []).flatMap((show) => show.wins.filter((w) => artistIds.includes(w.artistId) && mcFold(w.song) === mcFold(song.title)).map((w) => ({ ...w, show: show.name })));
  const perfCard = kpSection("Music show wins", { kicker: "Wikipedia winner lists" });
  if (wins.length) {
    const ul = element("ul", "kp-mini-list is-plain");
    for (const w of wins) ul.append(kpMiniRow(kpDate(w.date, { month: "short", day: "numeric", year: "numeric" }), w.show, [w.points ? `${w.points.toLocaleString()} points` : "", w.tripleCrown ? "Triple Crown" : ""].filter(Boolean).join(" · ")));
    perfCard.append(ul);
  } else perfCard.append(kpEmpty("No wins recorded for this song on the shows covered."));
  side.append(kpReviewBox(ref, "song"), perfCard);
  const youtube = await kpYoutube().catch(() => null);
  const videos = kpVideoList(youtube, null).filter((v) => v.song === id || (artistIds.includes(v.artistId) && mcFold(v.title).includes(mcFold(song.title))));
  if (videos.length) {
    const vc = kpSection("Videos", { kicker: "Official channel" });
    const embed = element("div", "kp-embed");
    const iframe = element("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${videos[0].id}`;
    iframe.title = videos[0].title;
    iframe.loading = "lazy";
    iframe.allow = "encrypted-media; picture-in-picture; fullscreen";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    embed.append(iframe);
    vc.append(embed, ...videos.slice(1, 4).map((v) => kpVideoCard(v, names)));
    side.append(vc);
  }
  side.append(kpNote("Lyrics aren't reproduced here. Genius and the streaming services linked above carry licensed lyrics."));
  grid.append(main, side);
  page.append(grid);
  body.replaceChildren(page);
}

/** Songs that share a producer, composer or lyricist with this song (from contributor credit lists). */
async function kpSharedCreditSongs(song, index) {
  const people = [...new Set(song.credits.filter(([, role]) => ["production", "composition", "lyrics", "songwriting"].includes(role)).map(([pid]) => pid))].slice(0, 6);
  const songs = await mcSongs();
  const out = new Map();
  for (const pid of people) {
    const detail = await mcContributor(pid).catch(() => null);
    const name = index.byId.get(pid)?.n || pid;
    for (const [rec, , role] of detail?.credits || []) {
      if (rec === song.id || out.has(rec) || !["production", "composition", "lyrics", "songwriting"].includes(role)) continue;
      const other = songs.byId.get(rec);
      if (other && mcFold(other.title) !== mcFold(song.title)) out.set(rec, { ...other, reason: `${mcRoleLabels[role]} by ${name}` });
    }
  }
  return [...out.values()].sort((a, b) => String(b.release).localeCompare(String(a.release))).slice(0, 30);
}

/** Add a credit MusicBrainz is missing; stored with Music Lab's corrections so both channels show it. */
function kpCorrectionForm(recordingId, title) {
  const box = element("details", "kp-correction");
  box.append(element("summary", "", "Add a missing credit"));
  const form = element("form", "kp-correction-form");
  const role = element("select");
  for (const [value, label] of mcRoles) { const o = element("option", "", label); o.value = value; role.append(o); }
  const name = element("input");
  name.placeholder = "Credited name";
  name.setAttribute("aria-label", "Credited name");
  const source = element("input");
  source.type = "url";
  source.placeholder = "Source link (booklet scan, label page, official post)";
  source.setAttribute("aria-label", "Source link");
  const status = element("p", "kp-note");
  status.setAttribute("role", "status");
  const save = element("button", "kp-button", "Save to my corrections");
  save.type = "submit";
  form.append(role, name, source, save, status, kpNote("Your addition is labelled “unverified”, never replaces MusicBrainz data, and shows on this song in both K-pop and Music Lab. Submit it to MusicBrainz to fix it for everyone."));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const error = mcAddCorrection({ recordingId, title, role: role.value, name: name.value, source: source.value });
    status.textContent = error || "Saved. It now shows on this song here and in Music Lab.";
    if (!error) { name.value = ""; source.value = ""; }
  });
  box.append(form);
  return box;
}

/** Add an item to one of your lists (creating the list if needed). */
function kpListAdd(listId, name, ref) {
  const list = kpopGetState().lists.find((l) => l.id === listId) || { id: listId, name, kind: "ranked", items: [] };
  if (list.items.some((i) => i.key === ref.key)) return list;
  return kpopPut("lists", { ...list, items: [...list.items, { key: ref.key, title: ref.title, subtitle: ref.subtitle || "", image: ref.image || "" }] });
}
