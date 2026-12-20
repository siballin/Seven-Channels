// K-pop hub: My Library. Your dashboard, ratings and reviews, listening journal, ranked lists and tier lists, album
// collection, photocards, concerts, Wrapped, trivia and a reaction queue for Creator Studio.
// Ratings, favorites and notes for songs, releases and people live in Music Lab's library (shared with Music Lab);
// everything else is in the K-pop library (kpop-state.js). All of it syncs with your account.
// Wrapped counts listens only from journal entries you marked as listens; page views are never counted as listening.

function kpLibraryView(body, sub = "") {
  const views = { "": kpLibraryDashboard, ratings: kpRatingsView, journal: kpJournalView, lists: kpListsView, collection: kpCollectionView, photocards: kpPhotocardsView,
    concerts: (b) => b.replaceChildren(kpHeader("Concerts", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Concerts"]]), kpConcertLog()),
    wrapped: kpWrappedView, trivia: kpTriviaView, studio: kpStudioView };
  return (views[sub] || kpLibraryDashboard)(body);
}

function kpLabItems() {
  return typeof musicLabGetState === "function" ? musicLabGetState().items : [];
}

const kpDashboardCards = [["favorites", "Favorite artists"], ["upcoming", "Upcoming comebacks"], ["birthdays", "Birthday reminders"], ["ratings", "Recent ratings"], ["producers", "Producers you follow"],
  ["collection", "Album collection"], ["photocards", "Photocards"], ["wishlist", "Wishlist"], ["saved", "Saved articles & videos"], ["concerts", "Concerts"], ["journal", "Listening journal"]];

async function kpLibraryDashboard(body) {
  body.replaceChildren(kpHeader("My Library", [["K-pop", "#kpop"], ["My Library"]]), kpSkeleton(300));
  const state = kpopGetState();
  const layout = state.layout.find((l) => l.id === "dashboard")?.order || kpDashboardCards.map(([id]) => id);
  const hidden = new Set(state.layout.find((l) => l.id === "dashboard")?.hidden || []);
  const [directory, comebacks] = await Promise.all([kpDirectory(), kpComebacks().catch(() => [])]);
  const favIds = state.favorites.filter((f) => f.id.startsWith("artist:")).map((f) => f.id.slice(7));
  const builders = {
    favorites: () => {
      const card = kpSection("Favorite artists", { kicker: `${favIds.length}`, more: "#kpop/artists" });
      if (!favIds.length) { card.append(kpEmpty("Star artists on their profiles.")); return card; }
      const row = element("div", "kp-member-grid");
      for (const id of favIds.slice(0, 12)) {
        const a = directory.groups.get(id) || directory.people.get(id);
        const link = kpLink(`#kpop/artist/${id}`, "", "kp-member");
        link.append(kpPortrait(a?.p, a?.n || id, "member"), element("strong", "", a?.n || id));
        row.append(link);
      }
      card.append(row);
      return card;
    },
    upcoming: () => {
      const card = kpSection("Upcoming comebacks", { kicker: "Favorites and followed", more: "#kpop/music/comebacks" });
      const follows = new Set(state.follows.map((f) => f.id));
      const list = comebacks.filter((c) => c.date >= idolsToday() && (favIds.includes(c.artist?.id) || follows.has(kpComebackId(c)))).slice(0, 6);
      if (!list.length) card.append(kpEmpty("Nothing listed for your artists."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const c of list) ul.append(kpMiniRow(kpWhen(c.date), c.artist?.n || c.artistName, c.releaseTitle)); card.append(ul); }
      return card;
    },
    birthdays: () => {
      const card = kpSection("Birthday reminders", { kicker: "Members of your favorite groups" });
      const members = favIds.flatMap((id) => (directory.groupRecords[id]?.members || []).filter((m) => !m.end).map((m) => m.id)).concat(favIds.filter((id) => directory.people.has(id)));
      const list = [...new Set(members)].map((id) => directory.people.get(id)).filter(Boolean).map((p) => ({ p, days: idolsBirthdayIn(p.b) })).filter((x) => x.days !== null).sort((a, b) => a.days - b.days).slice(0, 6);
      if (!list.length) card.append(kpEmpty("Favorite groups to see their members' birthdays."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const { p, days } of list) ul.append(kpMiniRow(days === 0 ? "Today" : `${days}d`, p.n, kpDate(`2000-${p.b.slice(5)}`, { month: "long", day: "numeric" }))); card.append(ul); }
      return card;
    },
    ratings: () => {
      const card = kpSection("Recent ratings", { more: "#kpop/library/ratings" });
      const rated = kpLabItems().filter((i) => i.rating != null && /^(song|album):/.test(i.key)).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6);
      if (!rated.length) card.append(kpEmpty("Rate releases and songs from their pages."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const i of rated) ul.append(kpMiniRow(`${i.rating}/10`, i.title, i.subtitle)); card.append(ul); }
      return card;
    },
    producers: () => {
      const card = kpSection("Producers you follow", { kicker: "Shared with Music Lab", more: "#kpop/credits" });
      const people = kpLabItems().filter((i) => i.key.startsWith("person:") && (i.following || i.favorite));
      if (!people.length) card.append(kpEmpty("Star producers on their pages to follow them here and in Music Lab."));
      else { const ul = element("ul", "kp-chip-list"); for (const p of people.slice(0, 16)) ul.append(kpLink(`#kpop/credits/person/${encodeURIComponent(p.key.slice(7))}`, p.title, "kp-chip")); card.append(ul); }
      return card;
    },
    collection: () => {
      const card = kpSection("Album collection", { more: "#kpop/library/collection" });
      const stats = mcCollectionStats(state.collection);
      card.append(kpStat("Owned", String(stats.owned)), kpStat("Ordered", String(stats.ordered)), kpStat("Signed", String(stats.signed)));
      return card;
    },
    photocards: () => {
      const card = kpSection("Photocards", { more: "#kpop/library/photocards" });
      const owned = state.photocards.filter((p) => p.status === "owned").length;
      card.append(kpStat("Owned", String(owned)), kpStat("Wishlist", String(state.photocards.filter((p) => p.status === "wishlist").length)), kpStat("For trade", String(state.photocards.filter((p) => p.trade).length)));
      return card;
    },
    wishlist: () => {
      const card = kpSection("Wishlist", { more: "#kpop/library/collection" });
      const wish = state.collection.filter((c) => c.status === "wishlist").slice(0, 8);
      if (!wish.length) card.append(kpEmpty("Wishlist releases from their pages or the Comeback Center."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const w of wish) ul.append(kpMiniRow("♡", w.title, w.artistName || w.note || "")); card.append(ul); }
      return card;
    },
    saved: () => {
      const card = kpSection("Saved articles & videos");
      const saved = [...state.bookmarks.filter((b) => b.type === "news"), ...state.media.filter((m) => m.kind === "later")].slice(0, 8);
      if (!saved.length) card.append(kpEmpty("Save headlines from News and videos with “Watch later”."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const s of saved) { const li = element("li"); li.append(s.href ? kpExternal(s.href, s.title, "kp-strong-link") : kpExternal(`https://www.youtube.com/watch?v=${s.video}`, s.title, "kp-strong-link")); ul.append(li); } card.append(ul); }
      return card;
    },
    concerts: () => {
      const card = kpSection("Concerts", { more: "#kpop/library/concerts" });
      const next = state.concerts.filter((c) => c.date >= idolsToday()).sort((a, b) => a.date.localeCompare(b.date))[0];
      card.append(kpStat("Attended", String(state.concerts.filter((c) => c.status === "attended" || c.date < idolsToday()).length)));
      if (next) card.append(element("p", "", `Next: ${next.artist} · ${kpDate(next.date)}`), kpCountdown(next.time ? `${next.date}T${next.time}` : next.date));
      return card;
    },
    journal: () => {
      const card = kpSection("Listening journal", { more: "#kpop/library/journal" });
      const recent = state.journal.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 5);
      if (!recent.length) card.append(kpEmpty("Log listens from release and song pages, or add them in the journal."));
      else { const ul = element("ul", "kp-mini-list is-plain"); for (const j of recent) ul.append(kpMiniRow(j.listened ? "♪" : `${j.rating || ""}`, j.title, kpDate(j.at))); card.append(ul); }
      return card;
    }
  };
  const bento = element("div", "kp-bento is-library");
  for (const id of layout) if (!hidden.has(id) && builders[id]) bento.append(Object.assign(builders[id](), { className: `kp-card kp-cell is-lib-${id}` }));
  // Customise: order and visibility.
  const custom = element("details", "kp-customise");
  custom.append(element("summary", "", "Customise this dashboard"));
  const list = element("ol", "kp-order-list");
  const order = [...layout, ...kpDashboardCards.map(([id]) => id).filter((id) => !layout.includes(id))];
  const saveLayout = (nextOrder, nextHidden) => kpopPut("layout", { id: "dashboard", order: nextOrder, hidden: [...nextHidden] });
  order.forEach((id, i) => {
    const li = element("li");
    const label = kpDashboardCards.find(([x]) => x === id)?.[1] || id;
    const show = element("input");
    show.type = "checkbox";
    show.checked = !hidden.has(id);
    show.setAttribute("aria-label", `Show ${label}`);
    show.addEventListener("change", () => { show.checked ? hidden.delete(id) : hidden.add(id); saveLayout(order, hidden); kpLibraryDashboard(body); });
    const up = element("button", "kp-button is-small is-ghost", "↑");
    const down = element("button", "kp-button is-small is-ghost", "↓");
    up.type = down.type = "button";
    up.setAttribute("aria-label", `Move ${label} up`);
    down.setAttribute("aria-label", `Move ${label} down`);
    up.addEventListener("click", () => { saveLayout(mcMove(order, i, -1), hidden); kpLibraryDashboard(body); });
    down.addEventListener("click", () => { saveLayout(mcMove(order, i, 1), hidden); kpLibraryDashboard(body); });
    li.append(show, element("span", "", label), up, down);
    list.append(li);
  });
  custom.append(list);
  const tools = element("div", "kp-actions");
  const exportAll = element("button", "kp-button", "Export my K-pop library (JSON)");
  exportAll.type = "button";
  exportAll.addEventListener("click", () => kpDownload("kpop-library.json", JSON.stringify({ exportedAt: new Date().toISOString(), kpop: kpopGetState(), musicLabItems: kpLabItems().filter((i) => /^(song|album|person):/.test(i.key)) }, null, 1), "application/json"));
  tools.append(exportAll);
  body.replaceChildren(kpHeader("My Library", [["K-pop", "#kpop"], ["My Library"]], { sub: "Everything you've saved, rated, collected and planned. Synced with your account; song, release and producer ratings are shared with Music Lab." }), bento, custom, tools);
}

// ---------- ratings & reviews ----------

function kpRatingsView(body) {
  const items = kpLabItems().filter((i) => /^(song|album):/.test(i.key) && (i.rating != null || i.note));
  const extras = new Map(kpopGetState().ratings.map((r) => [r.id, r]));
  const state = { kind: "all", sort: "recent", scale: kpLocal().scale || "10" };
  const area = element("div");
  const draw = () => {
    let list = items.filter((i) => state.kind === "all" || i.key.startsWith(state.kind));
    list = list.sort((a, b) => state.sort === "high" ? (b.rating || 0) - (a.rating || 0) : state.sort === "low" ? (a.rating || 99) - (b.rating || 99) : String(b.updatedAt).localeCompare(String(a.updatedAt)));
    area.replaceChildren();
    if (!list.length) { area.append(kpEmpty("Rate releases and songs from their pages; they show here and in Music Lab.")); return; }
    // Distribution.
    const dist = new Map();
    for (const i of list) if (i.rating != null) dist.set(i.rating, (dist.get(i.rating) || 0) + 1);
    const distCard = kpSection("Rating distribution");
    distCard.append(kpBars([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((r) => ({ label: kpScale(r, state.scale), value: dist.get(r) || 0 })), { format: (v) => String(v) }));
    area.append(distCard);
    const grid = element("div", "kp-review-grid");
    for (const i of list) {
      const card = element("article", "kp-review-card");
      const release = i.key.startsWith("album:") ? "" : "";
      void release;
      if (i.image) { const img = element("img"); img.src = i.image; img.alt = ""; img.loading = "lazy"; card.append(img); }
      const text = element("div");
      text.append(element("strong", "", i.title), element("small", "", i.subtitle), element("b", "kp-review-score", i.rating != null ? kpScale(i.rating, state.scale) : "Unrated"));
      const cats = extras.get(i.key)?.categories;
      if (cats && Object.keys(cats).length) text.append(element("small", "kp-review-cats", Object.entries(cats).map(([c, v]) => `${c} ${v}`).join(" · ")));
      if (i.note) text.append(element("p", "kp-review-text", i.note.slice(0, 400)));
      const share = element("button", "kp-button is-small is-ghost", "Share card");
      share.type = "button";
      share.addEventListener("click", () => kpShareCard(i, state.scale));
      text.append(share);
      card.append(text);
      grid.append(card);
    }
    area.append(grid);
  };
  const scale = element("select");
  scale.setAttribute("aria-label", "Rating scale");
  for (const [v, t] of [["10", "Out of 10"], ["5", "Stars (5)"], ["100", "Out of 100"], ["letter", "Letter grade"]]) { const o = element("option", "", t); o.value = v; scale.append(o); }
  scale.value = state.scale;
  scale.addEventListener("change", () => { state.scale = scale.value; kpSaveLocal({ scale: scale.value }); draw(); });
  body.replaceChildren(kpHeader("Ratings & reviews", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Ratings"]], { sub: "Your ratings are stored out of 10 and can be shown on another scale. Category scores are optional." }),
    kpSeg([["all", "All"], ["album", "Releases"], ["song", "Songs"]], state.kind, (v) => { state.kind = v; draw(); }, "Kind"), kpSeg([["recent", "Recent"], ["high", "Highest"], ["low", "Lowest"]], state.sort, (v) => { state.sort = v; draw(); }, "Sort"), scale, area);
  draw();
}

function kpScale(rating, scale) {
  if (rating == null) return "–";
  if (scale === "5") return `${"★".repeat(Math.round(rating / 2))}${"☆".repeat(5 - Math.round(rating / 2))}`;
  if (scale === "100") return `${rating * 10}`;
  if (scale === "letter") return ["F", "F", "D", "D+", "C", "C+", "B", "B+", "A-", "A", "A+"][rating];
  return `${rating}/10`;
}

/** A shareable review card (PNG) drawn on a canvas with the artwork. */
function kpShareCard(item, scale) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  const hue = mcHue(item.key);
  const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, `hsl(${hue} 60% 22%)`);
  grad.addColorStop(1, `hsl(${(hue + 60) % 360} 55% 10%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);
  const finish = () => {
    ctx.fillStyle = "#fff";
    ctx.font = "800 64px Unbounded, sans-serif";
    const wrap = (text, x, y, max, line) => {
      const words = String(text).split(" ");
      let row = "";
      for (const word of words) {
        if (ctx.measureText(`${row}${word} `).width > max) { ctx.fillText(row, x, y); row = ""; y += line; }
        row += `${word} `;
      }
      ctx.fillText(row, x, y);
      return y;
    };
    let y = wrap(item.title, 80, 900, 920, 72);
    ctx.font = "500 38px Manrope, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.75)";
    y = wrap(item.subtitle || "", 80, y + 60, 920, 46);
    ctx.font = "800 120px Unbounded, sans-serif";
    ctx.fillStyle = "#fff";
    ctx.fillText(kpScale(item.rating, scale), 80, Math.min(1230, y + 150));
    ctx.font = "500 28px Manrope, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.6)";
    ctx.fillText("Seven Channels · K-pop", 80, 1300);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = element("a");
      link.href = url;
      link.download = `${mcFold(item.title).replace(/ /g, "-").slice(0, 40) || "review"}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };
  if (item.image) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { try { ctx.drawImage(img, 140, 80, 800, 760); } catch { /* artwork without CORS */ } finish(); };
    img.onerror = finish;
    img.src = item.image.replace(/front-250$/, "front-500");
  } else finish();
}

// ---------- journal ----------

function kpJournalView(body) {
  const form = element("form", "kp-figure-form");
  const title = element("input");
  title.placeholder = "What did you listen to?";
  title.required = true;
  title.setAttribute("aria-label", "What you listened to");
  const date = element("input");
  date.type = "date";
  date.value = idolsToday();
  date.setAttribute("aria-label", "Date");
  const note = element("input");
  note.placeholder = "Note (optional)";
  note.setAttribute("aria-label", "Note");
  const save = element("button", "kp-button", "Log listen");
  save.type = "submit";
  form.append(title, date, note, save);
  const list = element("ol", "kp-journal");
  const draw = () => {
    const entries = kpopGetState().journal.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    list.replaceChildren();
    if (!entries.length) { list.append(element("li", "", "Nothing logged yet.")); return; }
    let month = "";
    for (const j of entries.slice(0, 300)) {
      const m = String(j.at).slice(0, 7);
      if (m !== month) { list.append(element("li", "kp-journal-month", kpDate(`${m}-01`, { month: "long", year: "numeric" }))); month = m; }
      const li = element("li", j.listened ? "is-listen" : "is-rating");
      li.append(element("time", "", kpDate(j.at, { month: "short", day: "numeric" })), element("strong", "", j.title), element("small", "", [j.listened ? "Listened" : j.rating ? `Rated ${j.rating}/10` : "", j.subtitle, j.note].filter(Boolean).join(" · ")));
      const remove = element("button", "kp-button is-small is-ghost", "Delete");
      remove.type = "button";
      remove.addEventListener("click", () => { kpopRemove("journal", j.id); draw(); });
      li.append(remove);
      list.append(li);
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    kpopPut("journal", { id: `listen-${Date.now()}`, title: title.value.trim().slice(0, 200), note: note.value.trim().slice(0, 500), at: `${date.value}T12:00:00.000Z`, listened: true, kind: "listen" });
    form.reset();
    date.value = idolsToday();
    draw();
  });
  body.replaceChildren(kpHeader("Listening journal", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Journal"]], { sub: "Listens you log (here or with “Log a listen” on a release or song) and the ratings you give. Only logged listens count as listening in Wrapped." }), form, list);
  draw();
}

// ---------- lists & tier lists ----------

function kpListsView(body) {
  const lists = kpopGetState().lists;
  const active = lists.find((l) => l.id === kpLocal().list) || lists[0] || null;
  const side = element("aside", "kp-list-side");
  for (const l of lists) {
    const b = element("button", `kp-chip${l === active ? " is-active" : ""}`, `${l.name} (${l.items.length})`);
    b.type = "button";
    b.addEventListener("click", () => { kpSaveLocal({ list: l.id }); kpListsView(body); });
    side.append(b);
  }
  const create = element("form", "kp-figure-form");
  const name = element("input");
  name.placeholder = "New list (e.g. Songs of 2026, aespa discography ranked)";
  name.required = true;
  name.setAttribute("aria-label", "List name");
  const kind = element("select");
  kind.setAttribute("aria-label", "List type");
  for (const [v, t] of [["ranked", "Ranked list"], ["tier", "Tier list"]]) { const o = element("option", "", t); o.value = v; kind.append(o); }
  const add = element("button", "kp-button", "Create");
  add.type = "submit";
  create.append(name, kind, add);
  create.addEventListener("submit", (event) => {
    event.preventDefault();
    const id = `list-${Date.now()}`;
    kpopPut("lists", { id, name: name.value.trim().slice(0, 80), kind: kind.value, items: [], tiers: kind.value === "tier" ? { S: [], A: [], B: [], C: [], D: [] } : undefined });
    kpSaveLocal({ list: id });
    kpListsView(body);
  });
  const main = element("div", "kp-list-main");
  if (active) main.append(active.kind === "tier" ? kpTierEditor(active, () => kpListsView(body)) : kpRankedEditor(active, () => kpListsView(body)));
  else main.append(kpEmpty("Create a list, then add artists, idols, releases, songs or producers with the search box."));
  const layout = element("div", "kp-lists");
  layout.append(side, main);
  body.replaceChildren(kpHeader("Lists & tier lists", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Lists"]], { sub: "Rank anything: artists, idols, albums, songs, producers, music videos, title tracks or B-sides. Drag to reorder, or use the ↑ ↓ buttons (keyboard friendly). Export as text." }), create, layout);
}

function kpListPicker(onPick) {
  const wrap = element("div", "kp-picker");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Add an artist, idol, producer, release or song";
  input.setAttribute("aria-label", "Add to list");
  const list = element("ul", "kp-search-results");
  list.hidden = true;
  let timer;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = await mcSearch(input.value, { limit: 10 }).catch(() => []);
      list.replaceChildren(...hits.map(({ record }) => {
        const li = element("li", "kp-search-item");
        const t = element("span", "kp-search-text");
        t.append(element("strong", "", record.n), element("small", "", kpTypeLabel(record.t)));
        li.append(record.t === "release" ? kpCover(record.id, record.n, 250, "kp-search-cover") : record.t === "song" ? kpCover(record.song?.release, record.n, 250, "kp-search-cover") : kpPortrait(record.img, record.n, "xs"), t);
        li.addEventListener("mousedown", (event) => {
          event.preventDefault();
          const key = record.t === "release" ? `release:${record.id}` : record.t === "song" ? `song:${record.id}` : record.t === "contributor" ? `person:${record.lab || record.mb || record.id}` : `artist:${record.id}`;
          onPick({ key, title: record.n, subtitle: kpTypeLabel(record.t), href: mcHref(record), image: record.t === "release" ? mcCoverUrl(record.id, 250) : record.t === "song" ? mcCoverUrl(record.song?.release, 250) : record.img || "" });
          input.value = "";
          list.hidden = true;
        });
        return li;
      }));
      list.hidden = !hits.length;
    }, 150);
  });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 150));
  wrap.append(input, list);
  return wrap;
}

function kpListItem(item, i, { onMove, onRemove, draggable = true }) {
  const li = element("li", "kp-rank-item");
  li.draggable = draggable;
  li.dataset.index = String(i);
  li.append(element("span", "kp-rank-no", String(i + 1)));
  if (item.image) { const img = element("img"); img.src = item.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; li.append(img); }
  const t = element("span", "kp-rank-text");
  t.append(item.href ? kpLink(item.href, item.title, "kp-strong-link") : element("strong", "", item.title), element("small", "", item.subtitle || ""));
  li.append(t);
  const up = element("button", "kp-button is-small is-ghost", "↑");
  const down = element("button", "kp-button is-small is-ghost", "↓");
  const remove = element("button", "kp-button is-small is-ghost", "✕");
  for (const b of [up, down, remove]) b.type = "button";
  up.setAttribute("aria-label", `Move ${item.title} up`);
  down.setAttribute("aria-label", `Move ${item.title} down`);
  remove.setAttribute("aria-label", `Remove ${item.title}`);
  up.addEventListener("click", () => onMove(i, -1));
  down.addEventListener("click", () => onMove(i, 1));
  remove.addEventListener("click", () => onRemove(i));
  li.append(up, down, remove);
  return li;
}

function kpRankedEditor(list, refresh) {
  const wrap = element("div");
  const save = (items) => { kpopPut("lists", { ...list, items }); refresh(); };
  wrap.append(element("h3", "kp-section-title", list.name), kpListPicker((ref) => save([...list.items.filter((i) => i.key !== ref.key), ref])));
  const ol = element("ol", "kp-rank-list");
  list.items.forEach((item, i) => ol.append(kpListItem(item, i, { onMove: (index, delta) => save(mcMove(list.items, index, delta)), onRemove: (index) => save(list.items.filter((_, x) => x !== index)) })));
  let dragFrom = null;
  ol.addEventListener("dragstart", (event) => { dragFrom = Number(event.target.closest("li")?.dataset.index); event.dataTransfer.effectAllowed = "move"; });
  ol.addEventListener("dragover", (event) => event.preventDefault());
  ol.addEventListener("drop", (event) => {
    event.preventDefault();
    const to = Number(event.target.closest("li")?.dataset.index);
    if (Number.isInteger(dragFrom) && Number.isInteger(to) && dragFrom !== to) save(mcMove(list.items, dragFrom, to - dragFrom));
  });
  wrap.append(list.items.length ? ol : kpEmpty("Empty list."), kpListTools(list));
  return wrap;
}

function kpTierEditor(list, refresh) {
  const tiers = list.tiers || { S: [], A: [], B: [], C: [], D: [] };
  const pool = list.items.filter((i) => !Object.values(tiers).flat().includes(i.key));
  const save = (next) => { kpopPut("lists", { ...list, ...next }); refresh(); };
  const wrap = element("div", "kp-tier");
  wrap.append(element("h3", "kp-section-title", list.name), kpListPicker((ref) => save({ items: [...list.items.filter((i) => i.key !== ref.key), ref] })));
  const byKey = new Map(list.items.map((i) => [i.key, i]));
  const tierNames = Object.keys(tiers);
  const moveTo = (key, tier) => {
    const next = Object.fromEntries(tierNames.map((t) => [t, tiers[t].filter((k) => k !== key)]));
    if (tier) next[tier].push(key);
    save({ tiers: next });
  };
  const chip = (key) => {
    const item = byKey.get(key);
    const b = element("div", "kp-tier-chip");
    b.draggable = true;
    b.dataset.key = key;
    b.tabIndex = 0;
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", `${item?.title || key}. Press 1 to 5 to move to a tier, 0 to unrank.`);
    if (item?.image) { const img = element("img"); img.src = item.image; img.alt = ""; img.referrerPolicy = "no-referrer"; b.append(img); }
    b.append(element("span", "", item?.title || key));
    b.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/plain", key));
    b.addEventListener("keydown", (event) => { const n = Number(event.key); if (n >= 1 && n <= tierNames.length) moveTo(key, tierNames[n - 1]); if (event.key === "0") moveTo(key, ""); });
    return b;
  };
  for (const [index, tier] of tierNames.entries()) {
    const row = element("div", "kp-tier-row");
    row.dataset.tier = tier;
    row.append(element("span", `kp-tier-label is-t${index}`, tier));
    const drop = element("div", "kp-tier-drop");
    for (const key of tiers[tier]) drop.append(chip(key));
    row.append(drop);
    row.addEventListener("dragover", (event) => event.preventDefault());
    row.addEventListener("drop", (event) => { event.preventDefault(); moveTo(event.dataTransfer.getData("text/plain"), tier); });
    wrap.append(row);
  }
  const unranked = element("div", "kp-tier-pool");
  unranked.append(element("small", "", "Unranked (drag into a tier, or focus and press 1–5)"));
  for (const item of pool) unranked.append(chip(item.key));
  unranked.addEventListener("dragover", (event) => event.preventDefault());
  unranked.addEventListener("drop", (event) => { event.preventDefault(); moveTo(event.dataTransfer.getData("text/plain"), ""); });
  wrap.append(unranked, kpListTools(list));
  return wrap;
}

function kpListTools(list) {
  const tools = element("div", "kp-actions");
  const exportText = element("button", "kp-button is-small", "Export as text");
  exportText.type = "button";
  exportText.addEventListener("click", () => {
    const text = list.kind === "tier" ? Object.entries(list.tiers || {}).map(([t, keys]) => `${t}: ${keys.map((k) => list.items.find((i) => i.key === k)?.title || k).join(", ")}`).join("\n")
      : list.items.map((i, n) => `${n + 1}. ${i.title}${i.subtitle ? ` (${i.subtitle})` : ""}`).join("\n");
    kpDownload(`${mcFold(list.name).replace(/ /g, "-") || "list"}.txt`, `${list.name}\n\n${text}\n`);
  });
  const del = element("button", "kp-button is-small is-ghost", "Delete list");
  del.type = "button";
  del.addEventListener("click", () => { if (confirm(`Delete “${list.name}”?`)) { kpopRemove("lists", list.id); location.hash = "#kpop/library/lists"; kpSaveLocal({ list: "" }); } });
  tools.append(exportText, del);
  return tools;
}

// ---------- album collection ----------

function kpCollectionView(body) {
  const state = { view: kpLocal().shelf || "shelf", status: "owned" };
  const items = () => kpopGetState().collection;
  const stats = mcCollectionStats(items());
  const statRow = element("div", "kp-stat-row");
  statRow.append(kpStat("Owned", String(stats.owned)), kpStat("Ordered", String(stats.ordered)), kpStat("Wishlist", String(stats.wishlist)), kpStat("Signed", String(stats.signed)),
    kpStat("Spent", stats.spend.length ? stats.spend.map(([cur, n]) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(n)).join(" + ") : "–", "Per currency; never converted"));
  const charts = element("div", "kp-two");
  const byArtist = kpSection("By artist");
  byArtist.append(stats.byArtist.length ? kpBars(stats.byArtist.slice(0, 10).map(([label, value]) => ({ label, value }))) : kpEmpty("Nothing yet."));
  const byFormat = kpSection("By format / acquired");
  byFormat.append(stats.byFormat.length ? kpBars(stats.byFormat.slice(0, 6).map(([label, value]) => ({ label, value }))) : kpEmpty("Nothing yet."), stats.byYear.length ? kpBars(stats.byYear.slice(0, 6).map(([label, value]) => ({ label: `Acquired ${label}`, value }))) : "");
  charts.append(byArtist, byFormat);
  const area = element("div");
  const draw = () => {
    const list = items().filter((c) => state.status === "all" || c.status === state.status).sort((a, b) => String(b.acquired || b.updatedAt).localeCompare(String(a.acquired || a.updatedAt)));
    area.replaceChildren();
    if (!list.length) { area.append(kpEmpty("Add albums from a release page (“Add to collection” or a specific version), or with the form below.")); return; }
    if (state.view === "shelf") {
      const shelf = element("div", "kp-shelf");
      for (const c of list) {
        const item = kpLink(c.release ? `#kpop/release/${c.release}` : "#kpop/library/collection", "", "kp-shelf-album");
        item.append(kpCover(c.release, c.title, 250), element("small", "", c.versionName && c.versionName !== c.title ? c.versionName : c.title));
        if (c.signed) item.append(element("span", "kp-owned", "Signed"));
        shelf.append(item);
      }
      area.append(shelf);
    } else {
      const wrap = element("div", "kp-table-wrap");
      const table = element("table", "kp-table");
      const head = element("tr");
      for (const l of ["Album", "Version", "Artist", "Format", "Status", "Condition", "Price", "Acquired", "Store", ""]) head.append(element("th", "", l));
      table.append(head);
      for (const c of list) {
        const tr = element("tr");
        const t = element("td");
        t.append(c.release ? kpLink(`#kpop/release/${c.release}`, c.title) : document.createTextNode(c.title || ""));
        const edit = element("button", "kp-button is-small is-ghost", "Edit");
        edit.type = "button";
        edit.addEventListener("click", () => kpCollectionForm(formBox, c, () => kpCollectionView(body)));
        const actions = element("td");
        actions.append(edit);
        tr.append(t, element("td", "", c.versionName || ""), element("td", "", c.artistName || ""), element("td", "", c.format || ""), element("td", "", c.status || ""), element("td", "", c.condition || ""),
          element("td", "", c.price ? `${c.price} ${c.currency || ""}` : ""), element("td", "", c.acquired || ""), element("td", "", c.store || ""), actions);
        table.append(tr);
      }
      wrap.append(table);
      area.append(wrap);
    }
  };
  const formBox = element("div");
  kpCollectionForm(formBox, null, () => kpCollectionView(body));
  const tools = element("div", "kp-actions");
  const exportCsv = element("button", "kp-button is-small", "Export CSV");
  exportCsv.type = "button";
  exportCsv.addEventListener("click", () => {
    const cols = ["title", "versionName", "artistName", "format", "status", "condition", "price", "currency", "acquired", "store", "signed", "limited", "orderStatus", "release", "version", "note"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    kpDownload("kpop-collection.csv", [cols.join(","), ...items().map((c) => cols.map((k) => esc(c[k])).join(","))].join("\n"), "text/csv");
  });
  const importLabel = element("label", "kp-button is-small is-ghost", "Import CSV/JSON");
  const file = element("input");
  file.type = "file";
  file.accept = ".csv,.json,text/csv,application/json";
  file.hidden = true;
  file.addEventListener("change", async () => {
    const text = await file.files[0]?.text();
    if (!text) return;
    let rows = [];
    try {
      if (text.trim().startsWith("[") || text.trim().startsWith("{")) { const data = JSON.parse(text); rows = Array.isArray(data) ? data : data.kpop?.collection || data.collection || []; }
      else {
        const [header, ...lines] = text.split(/\r?\n/).filter(Boolean);
        const cols = header.split(",").map((c) => c.replace(/"/g, "").trim());
        rows = lines.map((line) => { const vals = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((v) => v.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')); return Object.fromEntries(cols.map((c, i) => [c, vals[i] || ""])); });
      }
    } catch { alert("That file couldn't be read. Use a CSV exported from here or a JSON export."); return; }
    let added = 0;
    for (const row of rows) if (row.title) { kpopPut("collection", { id: row.id || `col-import-${Date.now()}-${added}`, ...row, signed: row.signed === true || row.signed === "true", price: row.price ? Number(row.price) : "" }); added += 1; }
    alert(`Imported ${added} item${added === 1 ? "" : "s"}.`);
    kpCollectionView(body);
  });
  importLabel.append(file);
  tools.append(exportCsv, importLabel);
  body.replaceChildren(kpHeader("Album collection", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Albums"]], { sub: "Albums and versions you own, have ordered or want. Versions come from MusicBrainz release lists, so each POCA, photobook or member version is tracked separately without counting as a new album." }),
    statRow, charts, kpSeg([["owned", "Owned"], ["ordered", "Ordered"], ["wishlist", "Wishlist"], ["all", "Everything"]], state.status, (v) => { state.status = v; draw(); }, "Status"),
    kpSeg([["shelf", "Shelf"], ["table", "Table"]], state.view, (v) => { state.view = v; kpSaveLocal({ shelf: v }); draw(); }, "View"), area, formBox, tools);
  draw();
}

function kpCollectionForm(box, item, onSaved) {
  const form = element("form", "kp-collection-form");
  const fields = [["title", "Album", "text", true], ["versionName", "Version", "text"], ["artistName", "Artist", "text"], ["format", "Format (CD, vinyl, POCA…)", "text"], ["condition", "Condition", "text"],
    ["price", "Price", "number"], ["currency", "Currency (e.g. KRW, USD)", "text"], ["acquired", "Acquired", "date"], ["store", "Store / where", "text"], ["orderStatus", "Order status", "text"], ["note", "Note", "text"]];
  const inputs = {};
  for (const [key, label, type, required] of fields) {
    const wrap = element("label", "kp-field", label);
    const input = element("input");
    input.type = type;
    if (required) input.required = true;
    input.value = item?.[key] ?? (key === "currency" ? "USD" : "");
    inputs[key] = input;
    wrap.append(input);
    form.append(wrap);
  }
  const status = element("select");
  for (const [v, t] of [["owned", "Owned"], ["ordered", "Ordered"], ["wishlist", "Wishlist"]]) { const o = element("option", "", t); o.value = v; status.append(o); }
  status.value = item?.status || "owned";
  const signed = element("label", "kp-check");
  const signedBox = element("input");
  signedBox.type = "checkbox";
  signedBox.checked = Boolean(item?.signed);
  signed.append(signedBox, " Signed");
  const limited = element("label", "kp-check");
  const limitedBox = element("input");
  limitedBox.type = "checkbox";
  limitedBox.checked = Boolean(item?.limited);
  limited.append(limitedBox, " Limited / special edition");
  const save = element("button", "kp-button is-primary", item ? "Save changes" : "Add album");
  save.type = "submit";
  form.append(kpWrapField("Status", status), signed, limited, save);
  if (item) {
    const del = element("button", "kp-button is-ghost", "Remove");
    del.type = "button";
    del.addEventListener("click", () => { kpopRemove("collection", item.id); onSaved(); });
    form.append(del);
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const record = Object.fromEntries(Object.entries(inputs).map(([k, input]) => [k, k === "price" ? (input.value ? Number(input.value) : "") : input.value.trim().slice(0, 200)]));
    kpopPut("collection", { ...(item || { id: `col-manual-${Date.now()}` }), ...record, currency: (record.currency || "USD").toUpperCase().slice(0, 3), status: status.value, signed: signedBox.checked, limited: limitedBox.checked });
    onSaved();
  });
  const details = element("details", "kp-collection-add");
  details.open = Boolean(item);
  details.append(element("summary", "", item ? `Edit ${item.title}` : "Add an album by hand"), form);
  box.replaceChildren(details);
}

// ---------- photocards ----------

function kpPhotocardsView(body) {
  const cards = () => kpopGetState().photocards;
  const state = { filter: "all", artist: "" };
  const grid = element("div", "kp-pc-grid");
  const summary = element("div", "kp-stat-row");
  const draw = () => {
    const list = cards().filter((c) => (state.filter === "all" || (state.filter === "trade" ? c.trade : c.status === state.filter)) && (!state.artist || c.artist === state.artist));
    const owned = cards().filter((c) => c.status === "owned");
    summary.replaceChildren(kpStat("Owned", String(owned.length)), kpStat("Duplicates", String(owned.reduce((n, c) => n + Math.max(0, (Number(c.copies) || 1) - 1), 0))), kpStat("Wishlist", String(cards().filter((c) => c.status === "wishlist").length)), kpStat("For trade", String(cards().filter((c) => c.trade).length)));
    // Completion per album/version set you've entered.
    grid.replaceChildren();
    const sets = new Map();
    for (const c of cards()) { const key = `${c.artist}|${c.album}|${c.version || ""}`; const s = sets.get(key) || { label: [c.artist, c.album, c.version].filter(Boolean).join(" · "), total: 0, owned: 0 }; s.total += 1; if (c.status === "owned") s.owned += 1; sets.set(key, s); }
    if (sets.size) {
      const progress = kpSection("Set completion", { kicker: "Out of the cards you've entered for each set" });
      for (const s of sets.values()) {
        const row = element("div", "kp-progress");
        const bar = element("span", "kp-progress-bar");
        bar.style.setProperty("--p", `${(s.owned / s.total) * 100}%`);
        row.append(element("span", "", s.label), bar, element("b", "", `${s.owned}/${s.total}`));
        progress.append(row);
      }
      grid.append(progress);
    }
    const wall = element("div", "kp-pc-wall");
    for (const c of list) {
      const card = element("article", `kp-pc is-${c.status}${c.trade ? " is-trade" : ""}`);
      const img = c.image ? Object.assign(element("img"), { src: c.image, alt: "" }) : element("span", "kp-pc-blank", (c.member || c.artist || "?").slice(0, 2).toUpperCase());
      card.append(img, element("strong", "", c.member || c.artist), element("small", "", [c.album, c.version, c.type].filter(Boolean).join(" · ")));
      if ((Number(c.copies) || 1) > 1) card.append(element("span", "kp-owned", `×${c.copies}`));
      const toggle = element("button", "kp-button is-small is-ghost", c.status === "owned" ? "Owned ✓" : "Mark owned");
      toggle.type = "button";
      toggle.addEventListener("click", () => { kpopPut("photocards", { ...c, status: c.status === "owned" ? "wishlist" : "owned" }); draw(); });
      const del = element("button", "kp-button is-small is-ghost", "✕");
      del.type = "button";
      del.setAttribute("aria-label", "Delete card");
      del.addEventListener("click", () => { kpopRemove("photocards", c.id); draw(); });
      card.append(toggle, del);
      wall.append(card);
    }
    grid.append(list.length ? wall : kpEmpty("No photocards yet. There's no complete official photocard database, so cards are added by you (with an optional photo)."));
  };
  const form = element("form", "kp-collection-form");
  const inputs = {};
  for (const [key, label, type] of [["artist", "Artist", "text"], ["member", "Member", "text"], ["album", "Album / era", "text"], ["version", "Version", "text"], ["type", "Type (album, POB, lucky draw, concert…)", "text"], ["copies", "Copies", "number"], ["price", "Price", "number"], ["store", "Store / benefit", "text"]]) {
    const wrap = element("label", "kp-field", label);
    const input = element("input");
    input.type = type;
    if (key === "copies") input.value = "1";
    inputs[key] = input;
    wrap.append(input);
    form.append(wrap);
  }
  const status = element("select");
  for (const [v, t] of [["owned", "Owned"], ["wishlist", "Wishlist"]]) { const o = element("option", "", t); o.value = v; status.append(o); }
  const trade = element("label", "kp-check");
  const tradeBox = element("input");
  tradeBox.type = "checkbox";
  trade.append(tradeBox, " Up for trade");
  const photo = element("input");
  photo.type = "file";
  photo.accept = "image/*";
  photo.setAttribute("aria-label", "Card photo");
  const save = element("button", "kp-button is-primary", "Add card");
  save.type = "submit";
  form.append(kpWrapField("Status", status), trade, kpWrapField("Photo (stored small, in your library)", photo), save);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const image = photo.files[0] ? await kpDownscale(photo.files[0], 240) : "";
    kpopPut("photocards", { id: `pc-${Date.now()}`, ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim().slice(0, 120)])), copies: Number(inputs.copies.value) || 1, status: status.value, trade: tradeBox.checked, image });
    form.reset();
    inputs.copies.value = "1";
    draw();
  });
  const add = element("details", "kp-collection-add");
  add.append(element("summary", "", "Add a photocard"), form);
  body.replaceChildren(kpHeader("Photocards", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Photocards"]], { sub: "Track cards you own, want or trade, with duplicates and set completion. Photos you add are shrunk and stored in your library." }),
    summary, kpSeg([["all", "All"], ["owned", "Owned"], ["wishlist", "Wishlist"], ["trade", "For trade"]], state.filter, (v) => { state.filter = v; draw(); }, "Filter"), add, grid);
  draw();
}

/** Shrinks an image file to a small JPEG data URL (so photocard photos fit in synced storage). */
function kpDownscale(file, max) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.72);
        resolve(url.length < 60000 ? url : "");
      };
      img.onerror = () => resolve("");
      img.src = reader.result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

// ---------- Wrapped ----------

async function kpWrappedView(body) {
  const state = kpopGetState();
  const period = kpLocal().wrapped || String(new Date().getFullYear());
  const periods = [...new Set([...state.journal.map((j) => String(j.at).slice(0, 4)), ...state.journal.map((j) => String(j.at).slice(0, 7)), String(new Date().getFullYear())])].filter(Boolean).sort().reverse();
  const select = element("select");
  select.setAttribute("aria-label", "Period");
  for (const p of periods) { const o = element("option", "", p.length === 4 ? `${p} (year)` : kpDate(`${p}-01`, { month: "long", year: "numeric" })); o.value = p; select.append(o); }
  select.value = period;
  select.addEventListener("change", () => { kpSaveLocal({ wrapped: select.value }); kpWrappedView(body); });
  const inPeriod = (date) => String(date || "").startsWith(period);
  const listens = state.journal.filter((j) => j.listened && inPeriod(j.at));
  const rated = kpLabItems().filter((i) => /^(song|album):/.test(i.key) && i.rating != null && inPeriod(i.updatedAt));
  const owned = state.collection.filter((c) => c.status !== "wishlist" && inPeriod(c.acquired || c.updatedAt));
  const concerts = state.concerts.filter((c) => inPeriod(c.date) && c.date <= idolsToday());
  const index = await mcIndex().catch(() => null);
  const page = element("div", "kp-wrapped");
  const hero = element("section", "kp-wrapped-hero");
  hero.append(element("span", "kp-kicker", "K-pop Wrapped"), element("h2", "kp-page-title", period.length === 4 ? period : kpDate(`${period}-01`, { month: "long", year: "numeric" })));
  const stats = element("div", "kp-stat-row");
  stats.append(kpStat("Listens logged", String(listens.length), "From your journal only"), kpStat("Ratings", String(rated.length)), kpStat("Albums added", String(owned.length)), kpStat("Concerts", String(concerts.length)));
  hero.append(stats);
  page.append(hero);
  const cols = element("div", "kp-two");
  const listened = new Map();
  for (const j of listens) listened.set(j.subtitle || j.title, (listened.get(j.subtitle || j.title) || 0) + 1);
  const l = kpSection("Most-logged", { kicker: "Artists and titles from logged listens" });
  l.append(listened.size ? kpBars([...listened].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, value]) => ({ label, value })), { format: (v) => `${v} listen${v === 1 ? "" : "s"}` }) : kpEmpty("No listens logged in this period. Page visits are never counted as listening."));
  const top = kpSection("Highest rated");
  top.append(rated.length ? kpBars(rated.sort((a, b) => b.rating - a.rating).slice(0, 10).map((i) => ({ label: `${i.title}${i.subtitle ? ` — ${i.subtitle}` : ""}`, value: i.rating })), { format: (v) => `${v}/10`, max: 10 }) : kpEmpty("No ratings in this period."));
  cols.append(l, top);
  page.append(cols);
  // Favorite producers: contributors credited most on the releases and songs you rated 8+.
  const prodCard = kpSection("Your favorite creative collaborators", { kicker: "Credited most on what you rated 8 or higher" });
  page.append(prodCard);
  const loved = rated.filter((i) => i.rating >= 8);
  const counts = new Map();
  for (const item of loved.slice(0, 40)) {
    if (item.key.startsWith("song:")) {
      const song = await mcSong(item.key.slice(5)).catch(() => null);
      for (const [cid, role] of song?.credits || []) if (["production", "composition", "lyrics"].includes(role)) counts.set(cid, (counts.get(cid) || 0) + 1);
    }
  }
  prodCard.append(counts.size ? kpBars([...counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([cid, n]) => ({ label: index?.byId.get(cid)?.n || cid, value: n, href: index?.byId.get(cid) ? mcPersonHref(index.byId.get(cid)) : "" }))) : kpEmpty("Rate songs 8 or higher to see who made the music you love most."));
  const discovered = (kpLocal().recent || []).filter((r) => inPeriod(r.at));
  const disc = kpSection("Explored", { kicker: "Pages you opened (browsing, not listening)" });
  disc.append(element("p", "", `${discovered.length} artists, releases and producers explored on this device in this period.`));
  page.append(disc);
  body.replaceChildren(kpHeader("Wrapped", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Wrapped"]], { sub: "Your monthly or yearly recap from what you logged: listens, ratings, collection and concerts. Each figure says where it comes from." }), select, page);
}

// ---------- trivia ----------

async function kpTriviaView(body) {
  const [directory, releasesData, index] = await Promise.all([kpDirectory(), mcReleases().catch(() => ({ list: [] })), mcIndex().catch(() => null)]);
  const groups = [...directory.groups.values()].filter((g) => /^\d{4}/.test(String(g.d)) && g.p);
  const albums = releasesData.list.filter((r) => ["Album", "EP"].includes(r.type) && r.date && r.credited);
  const games = {
    debut: () => {
      const g = groups[Math.floor(Math.random() * groups.length)];
      const year = Number(String(g.d).slice(0, 4));
      const options = kpShuffle([year, year - 2, year + 1, year + 3].filter((y, i, a) => a.indexOf(y) === i));
      return { q: `When did ${g.n} debut?`, image: g.p, options: options.map(String), answer: String(year), source: "Wikidata debut date", href: `#kpop/artist/${g.id}` };
    },
    cover: () => {
      const r = albums[Math.floor(Math.random() * albums.length)];
      const others = kpShuffle(albums.filter((x) => x.id !== r.id)).slice(0, 3);
      return { q: "Which release is this cover from?", cover: r.id, options: kpShuffle([r, ...others]).map((x) => x.title), answer: r.title, source: "Cover Art Archive / MusicBrainz", href: `#kpop/release/${r.id}` };
    },
    chronology: () => {
      const picks = kpShuffle(albums).slice(0, 4).sort((a, b) => a.date.localeCompare(b.date));
      const names = new Map(index?.list.map((e) => [e.id, e.n]) || []);
      const label = (r) => `${r.title} (${names.get((r.artists || [])[0]) || ""})`;
      return { q: "Which of these came out first?", options: kpShuffle(picks).map(label), answer: label(picks[0]), source: "MusicBrainz release dates", href: `#kpop/release/${picks[0].id}` };
    },
    producer: async () => {
      for (let tries = 0; tries < 8; tries += 1) {
        const r = albums[Math.floor(Math.random() * albums.length)];
        const detail = await mcRelease(r.id).catch(() => null);
        const producers = [...new Set(Object.values(detail?.cr || {}).flat().filter((row) => row[1] === "production").map((row) => row[0]))];
        if (!producers.length) continue;
        const right = producers[0];
        const pool = (index?.list || []).filter((e) => e.t === "contributor" && e.roles?.production && !producers.includes(e.id));
        const wrong = kpShuffle(pool).slice(0, 3);
        const name = (id) => index?.byId.get(id)?.n || id;
        return { q: `Who is credited with production on ${r.title}?`, cover: r.id, options: kpShuffle([name(right), ...wrong.map((e) => e.n)]), answer: name(right), source: "MusicBrainz credits", href: `#kpop/release/${r.id}` };
      }
      return null;
    },
    members: () => {
      const withMembers = Object.values(directory.groupRecords).filter((g) => (g.members || []).filter((m) => !m.end).length >= 3);
      const g = withMembers[Math.floor(Math.random() * withMembers.length)];
      const member = kpShuffle(g.members.filter((m) => !m.end))[0];
      const others = kpShuffle(Object.values(directory.groupRecords).filter((x) => x.id !== g.id && (x.members || []).length)).slice(0, 3).map((x) => kpShuffle(x.members)[0]?.name).filter(Boolean);
      return { q: `Which of these is a member of ${g.name}?`, image: g.photo?.url, options: kpShuffle([member.name, ...others]), answer: member.name, source: "Wikidata membership", href: `#kpop/artist/${g.id}` };
    }
  };
  const scores = kpopGetState().trivia;
  const best = (game) => scores.filter((s) => s.game === game).reduce((m, s) => Math.max(m, s.score), 0);
  const area = element("div", "kp-trivia");
  const play = async (game) => {
    let score = 0;
    let round = 0;
    const next = async () => {
      if (round === 10) {
        kpopPut("trivia", { id: `trivia-${Date.now()}`, game, score, at: new Date().toISOString() });
        area.replaceChildren(element("h3", "kp-section-title", `You scored ${score}/10`), element("p", "", `Best: ${Math.max(best(game), score)}/10`), Object.assign(element("button", "kp-button is-primary", "Play again"), { type: "button", onclick: () => play(game) }));
        return;
      }
      round += 1;
      const q = await games[game]();
      if (!q) { area.replaceChildren(kpEmpty("Not enough data for this game yet.")); return; }
      const box = element("div", "kp-question");
      box.append(element("span", "kp-kicker", `Question ${round} of 10 · score ${score}`), element("h3", "kp-question-text", q.q));
      if (q.cover) box.append(kpCover(q.cover, "?", 500, "kp-cover is-quiz"));
      if (q.image) box.append(kpPortrait(q.image, "?", "xl"));
      const options = element("div", "kp-options");
      for (const option of q.options) {
        const b = element("button", "kp-option", option);
        b.type = "button";
        b.addEventListener("click", () => {
          const right = option === q.answer;
          if (right) score += 1;
          options.querySelectorAll("button").forEach((x) => { x.disabled = true; if (x.textContent === q.answer) x.classList.add("is-right"); });
          if (!right) b.classList.add("is-wrong");
          const after = element("p", "kp-note");
          after.append(right ? "Correct. " : `It's ${q.answer}. `, `Source: ${q.source}. `, kpLink(q.href, "Open the page"));
          const cont = element("button", "kp-button is-primary", round === 10 ? "See score" : "Next");
          cont.type = "button";
          cont.addEventListener("click", next);
          box.append(after, cont);
          cont.focus();
        });
        options.append(b);
      }
      box.append(options);
      area.replaceChildren(box);
    };
    next();
  };
  const menu = element("div", "kp-trivia-menu");
  for (const [game, title, sub] of [["debut", "Guess the debut year", "Groups and their debut years"], ["cover", "Guess the album cover", "Name the release from its artwork"], ["producer", "Guess the producer", "Who produced it, from MusicBrainz credits"],
    ["chronology", "Which came first?", "Release chronology"], ["members", "Group members", "Spot the real member"]]) {
    const b = element("button", "kp-trivia-card");
    b.type = "button";
    b.append(element("strong", "", title), element("small", "", sub), element("span", "kp-chip is-small", `Best ${best(game)}/10`));
    b.addEventListener("click", () => play(game));
    menu.append(b);
  }
  body.replaceChildren(kpHeader("Trivia", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Trivia"]], { sub: "Questions generated from the database (Wikidata, MusicBrainz, Cover Art Archive), with the source after each answer. No audio." }), menu, area);
}

function kpShuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}

// ---------- reaction queue (Creator Studio) ----------

function kpStudioView(body) {
  const queue = () => kpopGetState().media.filter((m) => m.kind === "queue");
  const list = element("ol", "kp-queue");
  const draw = () => {
    list.replaceChildren();
    const items = queue().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
    if (!items.length) { list.append(element("li", "", "Queue upcoming releases from the Comeback Center, or add any video or release below.")); return; }
    for (const item of items) {
      const li = element("li", `is-${item.status}`);
      li.append(element("time", "", item.date ? kpDate(item.date) : ""), item.href ? kpLink(item.href, item.title, "kp-strong-link") : element("strong", "", item.title));
      const status = element("select");
      status.setAttribute("aria-label", `Status for ${item.title}`);
      for (const [v, t] of [["planned", "Planned"], ["researching", "Researching"], ["recorded", "Recorded"], ["published", "Published"]]) { const o = element("option", "", t); o.value = v; status.append(o); }
      status.value = item.status || "planned";
      status.addEventListener("change", () => { kpopPut("media", { ...item, status: status.value }); draw(); });
      const notes = element("details");
      notes.append(element("summary", "", item.notes ? "Notes ✎" : "Reaction notes"));
      const area = element("textarea");
      area.rows = 3;
      area.value = item.notes || "";
      area.setAttribute("aria-label", "Reaction notes");
      area.addEventListener("change", () => kpopPut("media", { ...item, notes: area.value.slice(0, 3000) }));
      notes.append(area);
      const send = element("button", "kp-button is-small", "Send to Creator Studio");
      send.type = "button";
      send.disabled = typeof creatorStudioAddIdea !== "function";
      send.addEventListener("click", () => { const idea = creatorStudioAddIdea({ title: `Reaction: ${item.title}`, category: "Reaction", release: { label: item.title, href: item.href || "#kpop", source: "K-pop" } }); if (idea) { send.textContent = "Sent ✓"; kpopPut("media", { ...item, sent: true }); } });
      const del = element("button", "kp-button is-small is-ghost", "Remove");
      del.type = "button";
      del.addEventListener("click", () => { kpopRemove("media", item.id); draw(); });
      li.append(status, notes, send, del);
      list.append(li);
    }
  };
  const form = element("form", "kp-figure-form");
  const title = element("input");
  title.placeholder = "Release or video to react to";
  title.required = true;
  title.setAttribute("aria-label", "Title");
  const date = element("input");
  date.type = "date";
  date.setAttribute("aria-label", "Premiere date");
  const add = element("button", "kp-button", "Queue");
  add.type = "submit";
  form.append(title, date, add);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    kpopPut("media", { id: `queue-${Date.now()}`, kind: "queue", title: title.value.trim().slice(0, 200), date: date.value, status: "planned" });
    form.reset();
    draw();
  });
  const exportButton = element("button", "kp-button is-small is-ghost", "Export research summary");
  exportButton.type = "button";
  exportButton.addEventListener("click", () => kpDownload("reaction-queue.md", `# Reaction queue\n\n${queue().map((q) => `## ${q.title}\n- Date: ${q.date || "—"}\n- Status: ${q.status}\n${q.href ? `- Link: ${location.origin}${location.pathname}${q.href}\n` : ""}${q.notes ? `\n${q.notes}\n` : ""}`).join("\n")}`, "text/markdown"));
  body.replaceChildren(kpHeader("Reaction queue", [["K-pop", "#kpop"], ["My Library", "#kpop/library"], ["Reaction queue"]], { sub: "Plan reaction videos around comebacks and premieres, keep notes, and send them to Creator Studio's ideas (no separate Creator Studio here)." }),
    form, list, exportButton, kpLink("#creator/ideas", "Open Creator Studio ideas →", "kp-button"));
  draw();
}
