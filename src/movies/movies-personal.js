// Movies: your diary, lists, statistics, and connecting older saved movies to TMDB (#movies/diary, #movies/lists,
// #movies/list/<id>, #movies/shared?d=…, #movies/stats; the matcher appears on the Watchlist tab).
// Everything here reads and writes your saved data through movies-data.js (synced with your account).

const mdbDiaryUi = { year: "", month: "", genre: "", rating: "" };
const mdbStatsUi = { year: new Date().getFullYear() };

function mdbDiaryMovie(item) {
  return { id: String(item.tmdbId), title: item.title || "Untitled", year: item.year || null, poster: item.poster || movieMetaGet(item.tmdbId)?.p || "" };
}

function mdbDownload(name, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- diary ----------

function createMovieDiary() {
  const root = mdbNode("div", "mdb-stack");
  const panel = mdbPanel("Film diary");
  root.append(panel);
  const draw = () => {
    const diary = movieLibActive("diary").filter((item) => item.date);
    panel.replaceChildren(mdbNode("h3", "", "Film diary"));
    const undatedSeen = [...mdbTracked().entries()].filter(([id, entry]) => entry.status === "done" && !diary.some((item) => item.tmdbId === id)).length;
    if (!diary.length) {
      panel.append(mdbEmpty("Your diary is empty. Open any movie and choose “Log a viewing” to add the date you watched it, a rating and a review."));
      if (undatedSeen) panel.append(mdbNode("p", "mdb-note", `${undatedSeen} movies are marked seen without a date; log them from their pages to add them here.`));
      return;
    }
    const years = [...new Set(diary.map((item) => item.date.slice(0, 4)))].sort().reverse();
    const genres = [...new Set(diary.flatMap((item) => movieMetaGet(item.tmdbId)?.g || []))].sort();
    const controls = mdbNode("div", "mdb-form-grid");
    const year = mdbSelect([["", "All years"], ...years.map((value) => [value, value])], mdbDiaryUi.year, "Year");
    const month = mdbSelect([["", "All months"], ...Array.from({ length: 12 }, (_, index) => [String(index + 1).padStart(2, "0"), new Date(2000, index, 1).toLocaleDateString(undefined, { month: "long" })])], mdbDiaryUi.month, "Month");
    const genre = mdbSelect([["", "All genres"], ...genres.map((value) => [value, value])], mdbDiaryUi.genre, "Genre");
    const rating = mdbSelect([["", "Any rating"], ...[10, 9, 8, 7, 6, 5].map((value) => [String(value), `★ ${value}+`])], mdbDiaryUi.rating, "Rating");
    for (const control of [year, month, genre, rating]) control.addEventListener("change", () => { Object.assign(mdbDiaryUi, { year: year.value, month: month.value, genre: genre.value, rating: rating.value }); draw(); });
    controls.append(mdbField("Year", year), mdbField("Month", month), mdbField("Genre", genre, genres.length ? "" : "Open movies to load genres"), mdbField("Rating", rating));
    const exportButton = mdbNode("button", "secondary", "Export diary (CSV)");
    exportButton.type = "button";
    exportButton.addEventListener("click", () => mdbDownload("movie-diary.csv", movieDiaryCsv(movieLibActive("diary"))));
    panel.append(controls);
    const list = diary.filter((item) => (!mdbDiaryUi.year || item.date.startsWith(mdbDiaryUi.year)) && (!mdbDiaryUi.month || item.date.slice(5, 7) === mdbDiaryUi.month)
      && (!mdbDiaryUi.genre || (movieMetaGet(item.tmdbId)?.g || []).includes(mdbDiaryUi.genre)) && (!mdbDiaryUi.rating || (item.rating || 0) >= Number(mdbDiaryUi.rating)))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
    panel.append(mdbNode("p", "mdb-note", `${list.length} of ${diary.length} entries${undatedSeen ? ` · ${undatedSeen} seen movies have no diary date` : ""}`));
    let month2 = "";
    let group = null;
    for (const item of list) {
      // One poster wall per year (months alone hold too few films to fill a row).
      const key = item.date.slice(0, 4);
      if (key !== month2) {
        month2 = key;
        // Month header with its count and average rating, then that month's viewings as a poster wall.
        const inMonth = list.filter((entry) => entry.date.startsWith(key));
        const rated = inMonth.filter((entry) => entry.rating);
        const head = mdbNode("div", "mdb-diary-month");
        head.append(mdbNode("h4", "mdb-subhead", key),
          mdbNode("span", "mdb-note", [`${inMonth.length} film${inMonth.length === 1 ? "" : "s"}`, rated.length ? `★ ${(rated.reduce((sum, entry) => sum + entry.rating, 0) / rated.length).toFixed(1)} average` : ""].filter(Boolean).join(" · ")));
        panel.append(head);
        group = mdbNode("ol", "mdb-diary is-wall");
        panel.append(group);
      }
      const movie = mdbDiaryMovie(item);
      const li = mdbNode("li", "mdb-diary-item");
      const day = mdbNode("span", "mdb-diary-day", new Date(`${item.date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
      day.setAttribute("aria-label", mdbDate(item.date));
      const link = mdbLink("", `#movies/movie/${movie.id}`, "mdb-diary-poster");
      link.append(mdbPoster(movie.poster, movie.title, "mdb-thumb"));
      link.setAttribute("aria-label", `${movie.title}, watched ${mdbDate(item.date)}${item.rating ? `, rated ${item.rating}/10` : ""}${item.rewatch ? ", rewatch" : ""}`);
      if (item.rating) link.append(mdbNode("span", "mdb-diary-rating", `★ ${item.rating}`));
      if (item.rewatch) link.append(mdbNode("span", "mdb-diary-rewatch", "↻"));
      const body = mdbNode("div", "mdb-diary-body");
      const title = mdbLink(movie.title, `#movies/movie/${movie.id}`, "mdb-diary-title");
      // The rating and rewatch mark are on the poster; the note keeps the year and format.
      body.append(title, mdbNode("span", "mdb-note", [movie.year, item.rewatch ? "Rewatch" : "", { theater: "Theater", streaming: "Streaming", physical: "Physical media", tv: "TV", other: "Other" }[item.format] || ""].filter(Boolean).join(" · ")));
      if (item.review) body.append(mdbSpoiler(item.review.length > 280 ? `${item.review.slice(0, 280)}…` : item.review, item.spoiler));
      const actions = mdbNode("div", "mdb-actions");
      const edit = mdbNode("button", "secondary mdb-small", "Edit");
      edit.type = "button";
      edit.addEventListener("click", () => li.replaceWith(createDiaryForm(movie, item, draw)));
      const remove = mdbNode("button", "secondary mdb-small", "Delete");
      remove.type = "button";
      remove.addEventListener("click", () => { if (confirm(`Delete this diary entry for ${movie.title}?`)) { movieLibRemove("diary", item.id); draw(); } });
      actions.append(edit, remove);
      body.append(actions);
      li.append(day, link, body);
      group.append(li);
    }
    if (!list.length) panel.append(mdbEmpty("No diary entries match these filters."));
    panel.append(exportButton);
  };
  draw();
  return root;
}

// ---------- lists ----------

function mdbListCover(list) {
  const cover = mdbNode("span", "mdb-list-cover");
  const items = (list.items || []).slice(0, 4);
  for (const item of items) cover.append(mdbPoster(item.poster, item.title, "mdb-poster"));
  if (!items.length) cover.append(mdbNode("span", "mdb-note", "Empty list"));
  return cover;
}

function createMovieLists() {
  const root = mdbNode("div", "mdb-stack");
  const panel = mdbPanel("Your lists");
  root.append(panel);
  const form = mdbNode("form", "mdb-form-grid mdb-list-new");
  const name = Object.assign(document.createElement("input"), { type: "text", required: true, maxLength: 120, placeholder: "e.g. Best Korean thrillers" });
  const description = Object.assign(document.createElement("input"), { type: "text", maxLength: 500, placeholder: "Optional" });
  const ranked = mdbNode("label", "mdb-check");
  const rankedBox = Object.assign(document.createElement("input"), { type: "checkbox" });
  ranked.append(rankedBox, mdbNode("span", "", "Ranked list"));
  const create = mdbNode("button", "", "Create list");
  create.type = "submit";
  form.append(mdbField("New list", name), mdbField("Description", description), ranked, create);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!name.value.trim()) return;
    const list = movieLibPut("lists", { name: name.value.trim(), description: description.value.trim(), ranked: rankedBox.checked, items: [] });
    location.hash = `#movies/list/${list.id}`;
  });
  panel.append(form);
  const lists = movieLibActive("lists").sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  if (!lists.length) {
    panel.append(mdbEmpty("No lists yet. Create one above, then add movies from any movie page or from the list itself."));
  } else {
    const grid = mdbNode("div", "mdb-list-grid");
    for (const list of lists) {
      const card = mdbLink("", `#movies/list/${list.id}`, "mdb-list-card");
      card.append(mdbListCover(list), mdbNode("strong", "", list.name), mdbNode("small", "", `${(list.items || []).length} films${list.ranked ? " · ranked" : ""}`));
      if (list.description) card.append(mdbNode("small", "mdb-note", list.description));
      grid.append(card);
    }
    panel.append(grid);
  }
  return root;
}

function createMovieListPage(listId) {
  const root = mdbNode("div", "mdb-stack");
  const draw = () => {
    const list = movieLibActive("lists").find((item) => item.id === listId);
    root.replaceChildren();
    if (!list) { root.append(mdbEmpty("This list doesn’t exist (it may have been deleted).", mdbLink("Your lists", "#movies/lists", "mdb-more"))); return; }
    const save = (fields) => movieLibPut("lists", { ...list, ...fields });
    const panel = mdbPanel("");
    const head = mdbNode("div", "mdb-form-grid");
    const name = Object.assign(document.createElement("input"), { type: "text", value: list.name, maxLength: 120 });
    const description = Object.assign(document.createElement("textarea"), { rows: 2, value: list.description || "", maxLength: 500 });
    name.addEventListener("change", () => { if (name.value.trim()) save({ name: name.value.trim() }); });
    description.addEventListener("change", () => save({ description: description.value.trim() }));
    const ranked = mdbNode("label", "mdb-check");
    const rankedBox = Object.assign(document.createElement("input"), { type: "checkbox", checked: Boolean(list.ranked) });
    rankedBox.addEventListener("change", () => { save({ ranked: rankedBox.checked }); draw(); });
    ranked.append(rankedBox, mdbNode("span", "", "Ranked"));
    head.append(mdbField("List name", name), mdbField("Description", description), ranked);
    panel.append(mdbLink("← All lists", "#movies/lists", "mdb-more"), head);

    // Items with drag-and-drop ordering (and buttons for keyboards and touch screens).
    const items = [...(list.items || [])];
    const ol = mdbNode(list.ranked ? "ol" : "ul", "mdb-list-items");
    let dragFrom = -1;
    const move = (from, to) => {
      if (to < 0 || to >= items.length || from === to) return;
      const [item] = items.splice(from, 1);
      items.splice(to, 0, item);
      save({ items });
      draw();
      root.querySelectorAll(".mdb-list-items > li")[to]?.querySelector("button")?.focus();
    };
    items.forEach((item, index) => {
      const li = mdbNode("li", "mdb-list-item");
      li.draggable = true;
      li.addEventListener("dragstart", (event) => { dragFrom = index; li.classList.add("is-dragging"); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); });
      li.addEventListener("dragend", () => li.classList.remove("is-dragging"));
      li.addEventListener("dragover", (event) => { event.preventDefault(); li.classList.add("is-over"); });
      li.addEventListener("dragleave", () => li.classList.remove("is-over"));
      li.addEventListener("drop", (event) => { event.preventDefault(); li.classList.remove("is-over"); move(dragFrom, index); });
      if (list.ranked) li.append(mdbNode("span", "mdb-rank", String(index + 1)));
      const handle = mdbNode("span", "mdb-handle", "⋮⋮");
      handle.setAttribute("aria-hidden", "true");
      const link = mdbLink("", `#movies/movie/${item.tmdbId}`, "mdb-film-link");
      link.append(mdbPoster(item.poster, item.title, "mdb-thumb"));
      const text = mdbNode("span");
      text.append(mdbNode("strong", "", item.title), mdbNode("small", "", item.year ? String(item.year) : ""));
      link.append(text);
      const note = Object.assign(document.createElement("input"), { type: "text", value: item.note || "", maxLength: 200, placeholder: "Note" });
      note.setAttribute("aria-label", `Note for ${item.title}`);
      note.addEventListener("change", () => { items[index] = { ...item, note: note.value.trim() }; save({ items }); });
      const up = mdbNode("button", "secondary mdb-small", "↑");
      up.type = "button";
      up.disabled = index === 0;
      up.setAttribute("aria-label", `Move ${item.title} up`);
      up.addEventListener("click", () => move(index, index - 1));
      const down = mdbNode("button", "secondary mdb-small", "↓");
      down.type = "button";
      down.disabled = index === items.length - 1;
      down.setAttribute("aria-label", `Move ${item.title} down`);
      down.addEventListener("click", () => move(index, index + 1));
      const remove = mdbNode("button", "secondary mdb-small", "Remove");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${item.title} from the list`);
      remove.addEventListener("click", () => { items.splice(index, 1); save({ items }); draw(); });
      const actions = mdbNode("div", "mdb-actions");
      actions.append(up, down, remove);
      li.append(handle, link, note, actions);
      ol.append(li);
    });
    panel.append(mdbNode("h4", "mdb-subhead", `${items.length} films`), items.length ? ol : mdbEmpty("No films yet. Add some below or from any movie page."));

    // Add movies.
    const add = mdbNode("div", "mdb-list-add");
    const search = Object.assign(document.createElement("input"), { type: "search", placeholder: "Add a movie…", maxLength: 80 });
    search.setAttribute("aria-label", "Search for a movie to add");
    const found = mdbNode("div", "mdb-chips");
    let timer = 0;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        found.replaceChildren();
        if (search.value.trim().length < 2) return;
        try {
          const result = await mdbSearch(search.value, { limit: 8 });
          for (const raw of result.movies) {
            const movie = mdbMovie(raw);
            const button = mdbNode("button", "mdb-chip", `${movie.title}${movie.year ? ` (${movie.year})` : ""}`);
            button.type = "button";
            button.disabled = items.some((item) => item.tmdbId === movie.id);
            button.addEventListener("click", () => { items.push({ tmdbId: movie.id, title: movie.title, year: movie.year, poster: movie.poster }); save({ items }); draw(); });
            found.append(button);
          }
          if (!result.movies.length) found.append(mdbNode("span", "mdb-note", "No matching movies."));
        } catch (error) { found.append(mdbNode("span", "mdb-note", error.offline ? "Search isn’t available offline." : error.message)); }
      }, 250);
    });
    add.append(mdbField("Add movies", search), found);
    panel.append(add);

    // Share and export.
    const share = mdbNode("div", "mdb-actions");
    const copy = mdbNode("button", "secondary", "Copy share link");
    copy.type = "button";
    const message = mdbNode("span", "mdb-note");
    message.setAttribute("role", "status");
    copy.addEventListener("click", async () => {
      const url = `${location.origin}${location.pathname}#movies/shared?d=${movieListShareCode(list)}`;
      try { await navigator.clipboard.writeText(url); message.textContent = "Link copied. Anyone with it can view the list."; } catch { prompt("Copy this link:", url); }
    });
    const csv = mdbNode("button", "secondary", "Export CSV");
    csv.type = "button";
    csv.addEventListener("click", () => mdbDownload(`${list.name.replace(/[^\w-]+/g, "-").slice(0, 40) || "list"}.csv`, movieListCsv(list)));
    const json = mdbNode("button", "secondary", "Export JSON");
    json.type = "button";
    json.addEventListener("click", () => mdbDownload(`${list.name.replace(/[^\w-]+/g, "-").slice(0, 40) || "list"}.json`, JSON.stringify({ name: list.name, description: list.description, ranked: list.ranked, items: list.items }, null, 2), "application/json"));
    const remove = mdbNode("button", "secondary le-danger", "Delete list");
    remove.type = "button";
    remove.addEventListener("click", () => { if (confirm(`Delete the list “${list.name}”?`)) { movieLibRemove("lists", list.id); location.hash = "#movies/lists"; } });
    share.append(copy, csv, json, remove, message);
    panel.append(share, mdbNode("p", "mdb-note", "Share links carry the list in the address itself (names and TMDB ids) — nothing is uploaded."));
    root.append(panel);
  };
  draw();
  return root;
}

function createSharedList(code) {
  const root = mdbNode("div", "mdb-stack");
  const shared = movieListFromShareCode(code);
  if (!shared) { root.append(mdbEmpty("This share link is incomplete or damaged.")); return root; }
  const panel = mdbPanel(shared.name);
  if (shared.description) panel.append(mdbNode("p", "", shared.description));
  panel.append(mdbNode("p", "mdb-note", `A shared ${shared.ranked ? "ranked " : ""}list of ${shared.ids.length} films.`), mdbSkeletonGrid(Math.min(12, shared.ids.length || 1)));
  root.append(panel);
  (async () => {
    const live = await mdbLive();
    const pool = live ? null : new Map(((await mdbSnapshot("movies").catch(() => null))?.movies || []).map((movie) => [String(movie.id), movie]));
    const movies = [];
    for (let index = 0; index < shared.ids.length; index += 8) {
      const batch = await Promise.all(shared.ids.slice(index, index + 8).map((id) => (live ? tmdb(`movie/${id}`).catch(() => null) : Promise.resolve(pool.get(String(id)) || null))));
      movies.push(...batch.map((movie, offset) => movie || { id: shared.ids[index + offset], title: `TMDB #${shared.ids[index + offset]}` }));
    }
    const grid = mdbNode(shared.ranked ? "ol" : "div", shared.ranked ? "mdb-grid is-ranked" : "mdb-grid");
    for (const movie of movies) {
      const card = mdbCard(movie);
      if (shared.ranked) { const li = mdbNode("li"); li.append(card); grid.append(li); } else grid.append(card);
    }
    panel.querySelector(".mdb-grid[aria-busy]")?.replaceWith(grid);
    const copy = mdbNode("button", "", "Save a copy to my lists");
    copy.type = "button";
    copy.addEventListener("click", () => {
      const list = movieLibPut("lists", { name: shared.name, description: shared.description, ranked: shared.ranked,
        items: movies.map((raw) => { const movie = mdbMovie(raw); return { tmdbId: movie.id, title: movie.title, year: movie.year, poster: movie.poster }; }) });
      location.hash = `#movies/list/${list.id}`;
    });
    panel.append(copy);
    if (!live) panel.append(mdbNode("p", "mdb-note", "Offline: films outside the snapshot show only their TMDB id."));
  })();
  root.append(mdbAttribution());
  return root;
}

// ---------- statistics ----------

function mdbBars(title, rows, { link = null, label = (key) => key } = {}) {
  const box = mdbNode("section", "media-hub-bars");
  box.append(mdbNode("h4", "", title));
  if (!rows.length) { box.append(mdbNode("p", "mdb-note", "Not enough data yet.")); return box; }
  const top = Math.max(...rows.map((row) => row[1]));
  for (const [key, value] of rows) {
    const row = mdbNode("div", "media-hub-bar");
    const track = mdbNode("span", "media-hub-track");
    const fill = mdbNode("span", "media-hub-fill");
    fill.style.width = `${(value / top) * 100}%`;
    track.append(fill);
    row.append(link ? mdbLink(label(key), link(key)) : mdbNode("span", "", label(key)), track, mdbNode("strong", "", String(value)));
    box.append(row);
  }
  return box;
}

function mdbColumns(title, values, labels, caption) {
  const box = mdbNode("section", "mdb-columns-box");
  box.append(mdbNode("h4", "", title));
  const max = Math.max(1, ...values);
  const chart = mdbNode("div", "mdb-columns");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", `${title}: ${values.map((value, index) => `${labels[index]} ${value}`).join(", ")}`);
  values.forEach((value, index) => {
    const column = mdbNode("span", "mdb-column");
    const bar = mdbNode("span", "mdb-column-bar");
    bar.style.height = `${(value / max) * 100}%`;
    bar.title = `${labels[index]}: ${value}`;
    column.append(mdbNode("small", "mdb-column-value", value ? String(value) : ""), bar, mdbNode("small", "", labels[index]));
    chart.append(column);
  });
  box.append(chart);
  if (caption) box.append(mdbNode("p", "mdb-note", caption));
  return box;
}

function mdbHeatmap(days, year) {
  const box = mdbNode("section", "mdb-heatmap-box");
  box.append(mdbNode("h4", "", `Viewing activity, ${year}`));
  const start = new Date(year, 0, 1);
  const offset = start.getDay();
  const total = (new Date(year, 11, 31) - start) / 86400000 + 1;
  const weeks = Math.ceil((total + offset) / 7);
  const size = 12;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${weeks * (size + 2) + 2} ${7 * (size + 2) + 2}`);
  svg.setAttribute("class", "mdb-heatmap");
  const values = Object.entries(days).filter(([day]) => day.startsWith(String(year)));
  const max = Math.max(1, ...values.map(([, value]) => value));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${values.reduce((sum, [, value]) => sum + value, 0)} viewings on ${values.length} days in ${year}`);
  for (let index = 0; index < total; index++) {
    const date = new Date(year, 0, 1 + index);
    const key = `${year}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const value = days[key] || 0;
    const cell = index + offset;
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", String(2 + Math.floor(cell / 7) * (size + 2)));
    rect.setAttribute("y", String(2 + (cell % 7) * (size + 2)));
    rect.setAttribute("width", String(size));
    rect.setAttribute("height", String(size));
    rect.setAttribute("rx", "2");
    rect.setAttribute("class", `mdb-heat-${value ? Math.min(4, Math.ceil((value / max) * 4)) : 0}`);
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${mdbDate(key)}: ${value} viewing${value === 1 ? "" : "s"}`;
    rect.append(title);
    svg.append(rect);
  }
  const scroll = mdbNode("div", "mdb-scroll");
  scroll.append(svg);
  box.append(scroll);
  return box;
}

function createMovieStats() {
  const root = mdbNode("div", "mdb-stack");
  const draw = () => {
    root.replaceChildren();
    const diary = movieLibActive("diary");
    const links = movieLibActive("links");
    const year = mdbStatsUi.year;
    const stats = movieStats({ entries, diary, links, meta: movieMetaGet, year });
    const panel = mdbPanel("Your movie statistics");
    root.append(panel);
    if (!stats.watched && !diary.length && !stats.rated) {
      panel.append(mdbEmpty("Mark movies as seen, rate them, or log viewings in the diary to see your statistics."));
      return;
    }
    const years = [...new Set([new Date().getFullYear(), ...diary.map((item) => Number(String(item.date).slice(0, 4))).filter(Boolean)])].sort((a, b) => b - a);
    const yearSelect = mdbSelect(years.map((value) => [String(value), String(value)]), String(year), "Year");
    yearSelect.addEventListener("change", () => { mdbStatsUi.year = Number(yearSelect.value); draw(); });
    panel.append(mdbField("Year", yearSelect));
    const tiles = mdbNode("div", "mdb-metrics");
    const tile = (label, value, note) => { const box = mdbNode("div", "mdb-metric"); box.append(mdbNode("span", "", label), mdbNode("strong", "", value), mdbNode("small", "", note)); tiles.append(box); };
    tile("Movies watched", stats.watched.toLocaleString(), `${stats.viewings} viewings logged or marked seen`);
    tile(`Watched in ${year}`, String(stats.thisYear), "from diary dates");
    tile("Average rating", stats.averageRating === null ? "—" : `★ ${stats.averageRating.toFixed(1)}`, `${stats.rated} rated`);
    tile("Time watched", `${Math.round(stats.runtimeMinutes / 60).toLocaleString()} h`, "runtime of films with TMDB details");
    tile("Rewatches", String(stats.rewatches), "diary entries marked rewatch");
    panel.append(tiles);
    if (stats.missingDetails || stats.unlinkedSeen) {
      const note = mdbNode("div", "mdb-banner");
      if (stats.missingDetails) {
        note.append(mdbNode("span", "", `${stats.missingDetails} watched films don’t have TMDB details cached on this device, so genres, people and runtime leave them out. `));
        const fetchButton = mdbNode("button", "secondary mdb-small", "Load details");
        fetchButton.type = "button";
        fetchButton.addEventListener("click", async () => {
          fetchButton.disabled = true;
          fetchButton.textContent = "Loading…";
          const ids = [...mdbWatched()].filter((id) => !movieMetaGet(id));
          try {
            for (let index = 0; index < ids.length; index += 4) {
              await Promise.all(ids.slice(index, index + 4).map((id) => tmdb(`movie/${id}`, { append_to_response: "credits" }).then((details) => details && mdbRemember(details))));
            }
            draw();
          } catch (error) {
            fetchButton.replaceWith(mdbNode("span", "", error.offline ? "This needs live TMDB." : `Failed: ${error.message}`));
          }
        });
        note.append(fetchButton);
      }
      if (stats.unlinkedSeen) {
        note.append(mdbNode("span", "", ` ${stats.unlinkedSeen} seen movies aren’t connected to TMDB yet. `), mdbLink("Connect them", "#movies/watchlist", "mdb-more"));
      }
      panel.append(note);
    }
    const months = Array.from({ length: 12 }, (_, index) => new Date(2000, index, 1).toLocaleDateString(undefined, { month: "short" }));
    const charts = mdbNode("div", "mdb-chart-grid");
    charts.append(mdbColumns(`Movies watched by month, ${year}`, stats.months, months, "From diary dates."),
      mdbColumns("Ratings distribution", stats.distribution, Array.from({ length: 10 }, (_, index) => String(index + 1)), "Your 1–10 ratings."));
    panel.append(charts, mdbHeatmap(stats.days, year));
    const grid = mdbNode("div", "media-hub-grid");
    grid.append(
      mdbBars("Favorite genres", stats.genres),
      mdbBars("Most-watched directors", stats.directors.map((item) => [`${item.id}|${item.name}`, item.count]), { link: (key) => `#movies/person/${key.split("|")[0]}`, label: (key) => key.split("|").slice(1).join("|") }),
      mdbBars("Most-watched actors", stats.actors.map((item) => [`${item.id}|${item.name}`, item.count]), { link: (key) => `#movies/person/${key.split("|")[0]}`, label: (key) => key.split("|").slice(1).join("|") }),
      mdbBars("By country", stats.countries, { label: mdbCountry }),
      mdbBars("By original language", stats.languages, { label: mdbLanguage }),
      mdbBars("By decade", stats.decades),
    );
    panel.append(grid);
    // Director filmography completion for your most-watched directors.
    const completion = mdbPanel("Director filmography completion");
    root.append(completion);
    const top = stats.directors.slice(0, 6);
    if (!top.length) { completion.append(mdbNode("p", "mdb-note", "Watch films with TMDB details to see how much of each director’s work you’ve seen.")); return; }
    completion.append(mdbNode("p", "mdb-note", "Loading…"));
    Promise.all(top.map((director) => tmdb(`person/${director.id}/movie_credits`).then((credits) => ({ director, credits })).catch((error) => ({ director, error }))))
      .then((results) => {
        completion.replaceChildren(mdbNode("h3", "", "Director filmography completion"));
        const watched = mdbWatched();
        const list = mdbNode("ul", "mdb-completion");
        for (const { director, credits, error } of results) {
          const li = mdbNode("li");
          li.append(mdbLink(director.name, `#movies/person/${director.id}`));
          if (error) { li.append(mdbNode("span", "mdb-note", error.offline ? " needs live TMDB" : " unavailable")); list.append(li); continue; }
          const result = movieCompletion((credits?.crew || []).filter((credit) => credit.job === "Director"), watched);
          const bar = mdbNode("div", "mdb-progress");
          const fill = mdbNode("span");
          fill.style.width = `${result.percent * 100}%`;
          bar.append(fill);
          const ring=mdbNode("span","sc-rate");ring.setAttribute("aria-hidden","true");
          ring.style.setProperty("--portion",String(result.percent));
          li.append(bar, mdbNode("small", "", `${result.watched} of ${result.total} (${Math.round(result.percent * 100)}%)`));
          li.lastElementChild.prepend(ring);
          list.append(li);
        }
        completion.append(list);
      });
  };
  draw();
  root.append(mdbAttribution());
  return root;
}

// ---------- connecting older saved movies to TMDB (shown on the Watchlist tab) ----------

function createMovieMatcher() {
  const panel = mdbPanel("Connect your saved movies to TMDB", "mdb-matcher");
  const pending = [];
  const draw = () => {
    panel.replaceChildren(mdbNode("h3", "", "Connect your saved movies to TMDB"));
    const links = movieLibActive("links");
    const resolved = new Set(links.map((link) => link.entryId));
    const movies = entries.filter((entry) => entry.channel === "movies");
    const waiting = new Set(pending.map((item) => item.entry.id));
    const unlinked = movies.filter((entry) => entry.meta?.source !== "tmdb" && !movieIsTvEntry(entry) && !resolved.has(entry.id) && !waiting.has(entry.id));
    const linked = links.filter((link) => link.tmdbId && movies.some((entry) => entry.id === link.entryId));
    panel.append(mdbNode("p", "mdb-note", "Older entries were saved from Wikipedia. Connecting them to TMDB adds them to your filmography completion, statistics and recommendations. Your titles, ratings, statuses and notes are never changed; only clear matches (same IMDb id, or one film with the same title and year) connect automatically."));
    if (!unlinked.length && !pending.length) {
      panel.append(mdbNode("p", "", movies.length ? "All your saved movies are connected (or marked as not on TMDB)." : "You haven’t saved any movies yet."));
    } else if (unlinked.length) {
      const run = mdbNode("button", "", `Find matches for ${unlinked.length} movie${unlinked.length === 1 ? "" : "s"}`);
      run.type = "button";
      const status = mdbNode("p", "mdb-note");
      status.setAttribute("role", "status");
      run.addEventListener("click", async () => {
        run.disabled = true;
        let auto = 0;
        for (let index = 0; index < unlinked.length; index++) {
          const entry = unlinked[index];
          status.textContent = `Checking ${index + 1} of ${unlinked.length}: ${entry.title}`;
          try {
            const imdb = entry.meta?.imdb ? (await tmdb(`find/${entry.meta.imdb}`, { external_source: "imdb_id" }))?.movie_results?.[0] || null : null;
            const search = imdb ? { results: [] } : await tmdb("search/movie", { query: entry.meta?.title || entry.title.replace(/\s*\(\d{4}\)\s*$/, ""), include_adult: "false" });
            const result = movieMatch(entry, search?.results || [], imdb);
            if (result.decision === "auto") {
              movieLibPut("links", { id: `link-${entry.id}`, entryId: entry.id, tmdbId: String(result.best.id), method: "auto", reason: result.reason, title: result.best.title });
              auto++;
            } else {
              pending.push({ entry, result });
            }
          } catch (error) {
            status.textContent = error.offline ? "Matching needs live TMDB data." : `Stopped: ${error.message}`;
            run.disabled = false;
            if (error.offline) panel.append(mdbLink("How to connect TMDB", "#movies/about", "mdb-more"));
            return;
          }
        }
        status.textContent = `${auto} connected automatically; ${pending.length} need your choice.`;
        draw();
      });
      panel.append(run, status);
    }
    // Ambiguous entries: the person picks.
    for (const item of [...pending]) {
      if (resolved.has(item.entry.id)) { pending.splice(pending.indexOf(item), 1); continue; }
      const box = mdbNode("div", "mdb-match");
      const year = item.entry.meta?.year ? ` (${item.entry.meta.year})` : "";
      box.append(mdbNode("strong", "", `${item.entry.title}${year}`), mdbNode("p", "mdb-note", `${item.result.reason}. Pick the right film, or skip it.`));
      const options = mdbNode("div", "mdb-match-options");
      const choose = (tmdbId, title) => {
        movieLibPut("links", { id: `link-${item.entry.id}`, entryId: item.entry.id, tmdbId: tmdbId ? String(tmdbId) : null, method: tmdbId ? "manual" : "none", title: title || "" });
        pending.splice(pending.indexOf(item), 1);
        draw();
      };
      for (const raw of item.result.candidates) {
        const movie = mdbMovie(raw);
        const option = mdbNode("button", "mdb-match-option");
        option.type = "button";
        option.append(mdbPoster(movie.poster, movie.title, "mdb-thumb"), mdbNode("span", "", ""));
        option.lastChild.append(mdbNode("strong", "", movie.title), mdbNode("small", "", [movie.year || "No date", movie.original && movie.original !== movie.title ? movie.original : "", movie.votes ? `${movie.votes.toLocaleString()} votes` : ""].filter(Boolean).join(" · ")),
          mdbNode("small", "mdb-note", (raw.overview || "").slice(0, 120)));
        option.addEventListener("click", () => choose(movie.id, movie.title));
        options.append(option);
      }
      if (!item.result.candidates.length) options.append(mdbNode("p", "mdb-note", "TMDB returned nothing for this title."));
      const manual = Object.assign(document.createElement("input"), { type: "search", placeholder: "Search TMDB by another title…", maxLength: 80 });
      manual.setAttribute("aria-label", `Search TMDB for ${item.entry.title}`);
      manual.addEventListener("keydown", async (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        try {
          const search = await tmdb("search/movie", { query: manual.value.trim(), include_adult: "false" });
          item.result = { ...item.result, candidates: (search?.results || []).slice(0, 6), reason: "Search results" };
          draw();
        } catch (error) { manual.setCustomValidity(error.message); manual.reportValidity(); }
      });
      const skip = mdbNode("button", "secondary mdb-small", "Not on TMDB / skip");
      skip.type = "button";
      skip.addEventListener("click", () => choose(null));
      box.append(options, manual, skip);
      panel.append(box);
    }
    if (linked.length) {
      const details = document.createElement("details");
      details.append(mdbNode("summary", "", `Connected movies (${linked.length})`));
      const list = mdbNode("ul", "mdb-linked");
      for (const link of linked) {
        const entry = movies.find((item) => item.id === link.entryId);
        const li = mdbNode("li");
        li.append(mdbNode("span", "", `${entry.title} → `), mdbLink(link.title || `TMDB #${link.tmdbId}`, `#movies/movie/${link.tmdbId}`), mdbNode("small", "mdb-note", ` ${link.method === "auto" ? `automatic (${link.reason || "match"})` : "chosen by you"} `));
        const unlink = mdbNode("button", "secondary mdb-small", "Disconnect");
        unlink.type = "button";
        unlink.addEventListener("click", () => { movieLibRemove("links", link.id); draw(); });
        li.append(unlink);
        list.append(li);
      }
      details.append(list);
      panel.append(details);
    }
  };
  draw();
  return panel;
}
