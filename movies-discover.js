// Movies: Discover (default tab — advanced filters, curated rows, international cinema, personal recommendations)
// and the Movies browse tab (#movies/films). Uses the TMDB client and UI helpers from movies-db.js.

const mdbSorts = [["popularity.desc", "Popularity"], ["primary_release_date.desc", "Release date (newest)"], ["primary_release_date.asc", "Release date (oldest)"],
  ["vote_average.desc", "Rating"], ["vote_count.desc", "Vote count"], ["title.asc", "Title (A–Z)"]];
const mdbFilterKeys = ["excl", "genres", "from", "to", "country", "lang", "rmin", "rmax", "rating", "votes", "pop", "director", "directorName", "actor", "actorName", "provider", "avail", "sort"];
const mdbDiscoverUi = { includeWatched: false, decade: "" };

function mdbCatalog() {
  return mdbSnapshot("catalog").catch(() => null).then(async (catalog) => {
    if (catalog?.genres?.length) return catalog;
    if (!(await mdbLive())) return catalog || { genres: [], providers: [], languages: [], countries: [] };
    const [genres, providers] = await Promise.all([tmdb("genre/movie/list").catch(() => null), tmdb("watch/providers/movie", { watch_region: "US" }).catch(() => null)]);
    return { genres: genres?.genres || [], providers: (providers?.results || []).slice(0, 60).map((item) => ({ id: item.provider_id, name: item.provider_name, logo: item.logo_path })), languages: [], countries: [] };
  });
}

// Discovery rows: the daily snapshot, or live TMDB lists when there's no snapshot.
async function mdbHomeData() {
  const home = await mdbSnapshot("home").catch(() => null);
  if (home?.sections?.length) return { ...home, source: "snapshot" };
  if (!(await mdbLive())) return null;
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const lists = await Promise.all([
    tmdb("trending/movie/week"), tmdb("movie/popular", { region: "US" }), tmdb("movie/top_rated"),
    tmdb("discover/movie", { "primary_release_date.gte": today, "primary_release_date.lte": later, region: "US", with_release_type: "2|3", sort_by: "popularity.desc" }),
    tmdb("discover/movie", { "vote_average.gte": 7.2, "vote_count.gte": 150, "vote_count.lte": 3000, sort_by: "vote_average.desc", without_genres: mdbCuratedExclude }),
    tmdb("movie/now_playing", { region: "US" }),
  ].map((promise) => promise.catch(() => null)));
  const [trending, popular, top, upcoming, gems, playing] = lists.map((list) => list?.results || []);
  return {
    source: "live", generatedAt: new Date().toISOString(),
    sections: [
      { key: "trending_week", label: "Trending this week", movies: trending }, { key: "popular", label: "Popular this week", movies: popular },
      { key: "top_rated", label: "Highly rated films", movies: top }, { key: "now_playing", label: "In theaters", movies: playing },
      { key: "upcoming", label: "Upcoming releases", movies: upcoming }, { key: "hidden_gems", label: "Hidden gems", movies: gems.filter((movie) => movieIsHiddenGem(movie)) },
    ],
    international: null, underrated: null,
  };
}

// Curated rows leave out documentaries, concert films and TV movies, and rank by a vote-weighted score.
const mdbCuratedExclude = "99,10402,10770";
function mdbWeighted(movie) {
  const votes = movie.vote_count ?? movie.vc ?? 0;
  return (votes * (movie.vote_average ?? movie.va ?? 0) + 500 * 6.8) / (votes + 500);
}

const mdbInternational = [
  ["ko", "Korean", { lang: "ko" }], ["ja", "Japanese", { lang: "ja" }], ["hk", "Hong Kong", { country: "HK" }], ["fr", "French", { lang: "fr" }],
  ["cn", "Chinese-language", { lang: "zh" }], ["in", "Indian", { country: "IN" }], ["es", "Spanish-language", { lang: "es" }], ["it", "Italian", { lang: "it" }],
  ["de", "German", { lang: "de" }], ["nordic", "Nordic", { lang: "sv|da|no|fi|is" }],
];

function mdbDiscoverHref(filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ""));
  return `#movies/discover${params.toString() ? `?${params}` : ""}`;
}

// UI filters -> TMDB /discover/movie parameters.
function mdbDiscoverParams(filters, page = 1) {
  const params = { include_adult: "false", page, sort_by: filters.sort || "popularity.desc" };
  if (filters.genres) params.with_genres = filters.genres;
  if (filters.excl) params.without_genres = filters.excl;
  if (filters.from) params["primary_release_date.gte"] = `${filters.from}-01-01`;
  if (filters.to) params["primary_release_date.lte"] = `${filters.to}-12-31`;
  if (filters.country) params.with_origin_country = filters.country;
  if (filters.lang) params.with_original_language = filters.lang;
  if (filters.rmin) params["with_runtime.gte"] = filters.rmin;
  if (filters.rmax) params["with_runtime.lte"] = filters.rmax;
  if (filters.rating) params["vote_average.gte"] = filters.rating;
  // Rating sorts need a vote floor, or one-vote films top the list.
  const minVotes = Number(filters.votes) || (/^vote_average/.test(params.sort_by) ? 200 : 0);
  if (minVotes) params["vote_count.gte"] = minVotes;
  if (filters.pop === "popular") params["vote_count.gte"] = Math.max(minVotes, 2000);
  if (filters.pop === "lesser") { params["vote_count.gte"] = Math.max(minVotes, 50); params["vote_count.lte"] = 1000; }
  if (filters.director) params.with_crew = filters.director;
  if (filters.actor) params.with_cast = filters.actor;
  if (filters.provider || filters.avail === "streaming") {
    params.watch_region = "US";
    params.with_watch_monetization_types = "flatrate|free|ads";
    if (filters.provider) params.with_watch_providers = filters.provider;
  }
  if (filters.avail === "theaters") { params.with_release_type = "2|3"; params.region = "US"; }
  if (filters.sort === "primary_release_date.desc" && !filters.to) params["primary_release_date.lte"] = new Date().toISOString().slice(0, 10);
  return params;
}

// Without live TMDB: filter the snapshot's pool of widely seen films. Filters it can't answer are reported.
function mdbFilterPool(pool, filters) {
  const unsupported = ["country", "rmin", "rmax", "director", "actor", "provider", "avail"].filter((key) => filters[key]);
  const genres = (filters.genres || "").split(",").filter(Boolean).map(Number);
  const langs = (filters.lang || "").split("|").filter(Boolean);
  let list = pool.filter((movie) => (!genres.length || genres.every((id) => (movie.g || []).includes(id)))
    && (!filters.from || (movie.y && movie.y >= Number(filters.from))) && (!filters.to || (movie.y && movie.y <= Number(filters.to)))
    && (!langs.length || langs.includes(movie.l)) && (!filters.rating || movie.va >= Number(filters.rating)) && (!filters.votes || movie.vc >= Number(filters.votes))
    && (filters.pop !== "popular" || movie.vc >= 2000) && (filters.pop !== "lesser" || (movie.vc >= 50 && movie.vc <= 1000)));
  const sorters = {
    "popularity.desc": (a, b) => b.pop - a.pop, "primary_release_date.desc": (a, b) => String(b.d).localeCompare(String(a.d)),
    "primary_release_date.asc": (a, b) => String(a.d).localeCompare(String(b.d)), "vote_average.desc": (a, b) => b.va - a.va || b.vc - a.vc,
    "vote_count.desc": (a, b) => b.vc - a.vc, "title.asc": (a, b) => a.t.localeCompare(b.t),
  };
  list = list.sort(sorters[filters.sort] || sorters["popularity.desc"]);
  return { list, unsupported };
}

function createDiscover(params) {
  const filters = Object.fromEntries(mdbFilterKeys.map((key) => [key, params.get(key) || ""]).filter(([, value]) => value));
  const active = Object.keys(filters).some((key) => !["sort", "directorName", "actorName"].includes(key));
  const root = mdbNode("div", "mdb-stack");
  root.append(createDiscoverFilters(filters));
  if (active || filters.sort) root.append(createDiscoverResults(filters));
  else root.append(createDiscoverHome());
  root.append(mdbAttribution());
  return root;
}

function createDiscoverFilters(filters) {
  const panel = mdbPanel("", "mdb-filters");
  const details = document.createElement("details");
  details.open = Object.keys(filters).length > 0;
  details.append(mdbNode("summary", "", "Discover with filters"));
  const form = mdbNode("form", "mdb-filter-form");
  const grid = mdbNode("div", "mdb-form-grid");
  const input = (type, value, attributes = {}) => Object.assign(document.createElement("input"), { type, value: value || "", ...attributes });
  const genreBox = mdbNode("div", "mdb-genre-picks");
  genreBox.setAttribute("role", "group");
  genreBox.setAttribute("aria-label", "Genres (all selected must match)");
  const selectedGenres = new Set((filters.genres || "").split(",").filter(Boolean));
  const year = new Date().getFullYear();
  const from = input("number", filters.from, { min: 1880, max: year + 5, placeholder: "From" });
  const to = input("number", filters.to, { min: 1880, max: year + 5, placeholder: "To" });
  const decade = mdbSelect([["", "Any decade"], ...Array.from({ length: Math.floor(year / 10) * 10 / 10 - 191 }, (_, index) => { const start = 1920 + index * 10; return [String(start), `${start}s`]; }).reverse()], "", "Decade");
  decade.addEventListener("change", () => { if (decade.value) { from.value = decade.value; to.value = String(Number(decade.value) + 9); } });
  const country = mdbSelect([["", "Any country"]], filters.country, "Country of origin");
  const lang = mdbSelect([["", "Any language"]], filters.lang, "Original language");
  const rmin = input("number", filters.rmin, { min: 0, max: 600, placeholder: "Min" });
  const rmax = input("number", filters.rmax, { min: 0, max: 600, placeholder: "Max" });
  const rating = mdbSelect([["", "Any"], ...[9, 8.5, 8, 7.5, 7, 6.5, 6, 5].map((value) => [String(value), `${value}+`])], filters.rating, "Minimum rating");
  const votes = mdbSelect([["", "Any"], ...[50, 100, 250, 500, 1000, 5000, 10000].map((value) => [String(value), `${value.toLocaleString()}+`])], filters.votes, "Minimum votes");
  const pop = mdbSelect([["", "Any"], ["popular", "Widely seen (2,000+ votes)"], ["lesser", "Lesser known (50–1,000 votes)"]], filters.pop, "Popularity");
  const provider = mdbSelect([["", "Any service"]], filters.provider, "Streaming service");
  const avail = mdbSelect([["", "Any"], ["streaming", "Streaming now (US)"], ["theaters", "Theatrical release (US)"]], filters.avail, "Availability");
  const sort = mdbSelect(mdbSorts, filters.sort || "popularity.desc", "Sort");
  const person = (kind, id, name) => {
    const box = mdbNode("div", "mdb-person-pick");
    const hidden = { id: id || "", name: name || "" };
    const field = input("search", "", { placeholder: kind === "director" ? "Director name" : "Actor name", maxLength: 60 });
    const chosen = mdbNode("div", "mdb-chips");
    const choices = mdbNode("div", "mdb-chips");
    const drawChosen = () => {
      chosen.replaceChildren();
      if (!hidden.id) return;
      const chip = mdbNode("button", "mdb-chip is-on", `${hidden.name || `#${hidden.id}`} ×`);
      chip.type = "button";
      chip.setAttribute("aria-label", `Remove ${hidden.name}`);
      chip.addEventListener("click", () => { hidden.id = ""; hidden.name = ""; drawChosen(); });
      chosen.append(chip);
    };
    let timer = 0;
    field.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        choices.replaceChildren();
        if (field.value.trim().length < 2) return;
        try {
          const found = await mdbSearch(field.value, { limit: 5 });
          const people = kind === "director" ? [...found.directors, ...found.actors] : [...found.actors, ...found.directors];
          for (const item of people.slice(0, 5)) {
            const button = mdbNode("button", "mdb-chip", item.name);
            button.type = "button";
            button.addEventListener("click", () => { hidden.id = String(item.id); hidden.name = item.name; field.value = ""; choices.replaceChildren(); drawChosen(); });
            choices.append(button);
          }
        } catch { /* search unavailable */ }
      }, 250);
    });
    drawChosen();
    box.append(field, choices, chosen);
    return { box, value: hidden };
  };
  const director = person("director", filters.director, filters.directorName);
  const actor = person("actor", filters.actor, filters.actorName);
  const pair = (a, b) => { const wrap = mdbNode("div", "mdb-pair"); wrap.append(a, b); return wrap; };
  grid.append(mdbField("Release years", pair(from, to)), mdbField("Decade", decade), mdbField("Country of origin", country), mdbField("Original language", lang),
    mdbField("Runtime (minutes)", pair(rmin, rmax)), mdbField("Minimum rating", rating), mdbField("Minimum votes", votes), mdbField("Popularity", pop),
    mdbField("Director", director.box), mdbField("Actor", actor.box), mdbField("Streaming service (US)", provider), mdbField("Availability", avail), mdbField("Sort by", sort));
  const apply = mdbNode("button", "", "Show movies");
  apply.type = "submit";
  const clear = mdbLink("Clear filters", "#movies", "mdb-more");
  const actions = mdbNode("div", "mdb-actions");
  actions.append(apply, clear);
  const note = mdbNode("p", "mdb-note");
  form.append(mdbField("Genres", genreBox, "Every selected genre must match"), grid, actions, note);
  details.append(form);
  panel.append(details);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const next = {
      genres: [...selectedGenres].join(","), from: from.value, to: to.value, country: country.value, lang: lang.value, rmin: rmin.value, rmax: rmax.value,
      rating: rating.value, votes: votes.value, pop: pop.value, director: director.value.id, directorName: director.value.name, actor: actor.value.id, actorName: actor.value.name,
      provider: provider.value, avail: avail.value, sort: sort.value === "popularity.desc" ? "" : sort.value, excl: filters.excl || "",
    };
    location.hash = mdbDiscoverHref(next);
  });
  Promise.all([mdbCatalog(), mdbLive()]).then(([catalog, live]) => {
    for (const genre of catalog?.genres || []) {
      const button = mdbNode("button", `mdb-chip${selectedGenres.has(String(genre.id)) ? " is-on" : ""}`, genre.name);
      button.type = "button";
      button.setAttribute("aria-pressed", String(selectedGenres.has(String(genre.id))));
      button.addEventListener("click", () => {
        const key = String(genre.id);
        if (selectedGenres.has(key)) selectedGenres.delete(key); else selectedGenres.add(key);
        button.classList.toggle("is-on", selectedGenres.has(key));
        button.setAttribute("aria-pressed", String(selectedGenres.has(key)));
      });
      genreBox.append(button);
    }
    if (!catalog?.genres?.length) genreBox.append(mdbNode("span", "mdb-note", "Genres load with TMDB data."));
    const fill = (select, items, current) => { for (const item of items) select.append(new Option(item.name, item.code ?? item.id)); select.value = current || ""; };
    const languages = catalog?.languages?.length ? catalog.languages : [["en"], ["ko"], ["ja"], ["fr"], ["es"], ["zh"], ["cn"], ["hi"], ["it"], ["de"], ["sv"], ["da"], ["pt"], ["ru"], ["fa"], ["tr"], ["th"]].map(([code]) => ({ code, name: mdbLanguage(code) }));
    fill(lang, [{ code: "sv|da|no|fi|is", name: "Nordic languages" }, ...languages], filters.lang);
    const countries = catalog?.countries?.length ? catalog.countries : ["US", "GB", "KR", "JP", "HK", "FR", "CN", "TW", "IN", "ES", "MX", "IT", "DE", "SE", "DK", "BR", "AR", "IR", "CA", "AU"].map((code) => ({ code, name: mdbCountry(code) }));
    fill(country, countries, filters.country);
    fill(provider, catalog?.providers || [], filters.provider);
    if (!live) {
      for (const control of [country, rmin, rmax, provider, avail]) control.disabled = true;
      director.box.querySelector("input").disabled = true;
      actor.box.querySelector("input").disabled = true;
      note.textContent = "Offline mode: filtering the snapshot of widely seen films. Country, runtime, people and streaming filters need live TMDB.";
    }
  });
  return panel;
}

function createDiscoverResults(filters) {
  const panel = mdbPanel("Results");
  const chips = mdbNode("div", "mdb-chips");
  const describe = [filters.directorName && `Directed by ${filters.directorName}`, filters.actorName && `With ${filters.actorName}`, filters.lang && `Language: ${filters.lang.includes("|") ? "Nordic" : mdbLanguage(filters.lang)}`,
    filters.country && `From ${mdbCountry(filters.country)}`, (filters.from || filters.to) && `${filters.from || "…"}–${filters.to || "…"}`, filters.rating && `${filters.rating}+ rating`,
    filters.excl && "No documentaries, concert films or TV movies", filters.avail === "streaming" && "Streaming now", filters.avail === "theaters" && "Theatrical", filters.pop === "lesser" && "Lesser known", filters.pop === "popular" && "Widely seen"].filter(Boolean);
  for (const text of describe) chips.append(mdbNode("span", "mdb-chip is-on", text));
  const status = mdbNode("p", "mdb-note");
  status.setAttribute("aria-live", "polite");
  const grid = mdbNode("div", "mdb-grid");
  const more = mdbNode("button", "secondary", "Load more");
  more.type = "button";
  more.hidden = true;
  panel.append(chips, status, mdbSkeletonGrid(12));
  let page = 1;
  let total = 0;
  const load = async () => {
    try {
      if (await mdbLive()) {
        const data = await tmdb("discover/movie", mdbDiscoverParams(filters, page));
        total = data?.total_results || 0;
        for (const movie of data?.results || []) grid.append(mdbCard(movie));
        status.textContent = `${total.toLocaleString()} movies match.`;
        more.hidden = page >= Math.min(data?.total_pages || 1, 500);
      } else {
        const pool = (await mdbSnapshot("movies").catch(() => null))?.movies || [];
        if (!pool.length) throw Object.assign(new Error("offline"), { offline: true });
        const { list, unsupported } = mdbFilterPool(pool, filters);
        grid.replaceChildren(...list.slice(0, page * 48).map((movie) => mdbCard(movie)));
        status.textContent = `${list.length.toLocaleString()} of ${pool.length.toLocaleString()} widely seen films match (offline snapshot).${unsupported.length ? " Some filters need live TMDB and were ignored." : ""}`;
        more.hidden = list.length <= page * 48;
      }
      panel.querySelector(".mdb-grid[aria-busy]")?.replaceWith(grid);
      if (!grid.children.length) grid.replaceWith(mdbEmpty("No movies match these filters. Try loosening them."));
    } catch (error) {
      panel.querySelector(".mdb-grid[aria-busy]")?.remove();
      panel.append(mdbError(error, () => { panel.replaceWith(createDiscoverResults(filters)); }));
    }
  };
  more.addEventListener("click", () => { page++; load(); });
  panel.append(more);
  load();
  return panel;
}

function createDiscoverHome() {
  const root = mdbNode("div", "mdb-stack");
  const personal = mdbNode("div", "mdb-stack");
  const rows = mdbNode("div", "mdb-stack");
  rows.append(mdbSkeletonGrid(8));
  root.append(personal, rows);
  createRecommendations(personal);
  mdbHomeData().then(async (home) => {
    rows.replaceChildren();
    if (!home) {
      rows.append(mdbEmpty("Discovery lists come from TMDB, which isn’t connected yet. Your saved movies are under Watchlist.", mdbLink("How to connect TMDB", "#movies/about", "mdb-more")));
      return;
    }
    const section = (key) => home.sections.find((item) => item.key === key)?.movies || [];
    const featured = section("trending_week").find((movie) => mdbMovie(movie).backdrop);
    if (featured) rows.append(mdbFeature(featured));
    rows.append(mdbRow("Trending movies", section("trending_week")), mdbRow("Popular this week", section("popular")),
      mdbRow("Highly rated films", section("top_rated"), { href: mdbDiscoverHref({ sort: "vote_average.desc", votes: "1000" }) }),
      mdbRow("Hidden gems", section("hidden_gems"), { note: "Rated 7.2+ by 150–3,000 TMDB voters and not currently popular, ranked by a vote-weighted score (documentaries and concert films left out) — liked by the people who found them, but not widely seen." }));
    rows.append(createInternational(home), mdbRow("Upcoming releases", section("upcoming"), { note: "US theatrical releases in the next three months." }));
    rows.append(await createPeopleDiscovery(), createUnderrated(home));
    rows.append(mdbNode("p", "mdb-note", home.source === "snapshot" ? `Lists refreshed ${mdbDate(home.generatedAt)}.` : "Live from TMDB."));
  }).catch((error) => rows.replaceChildren(mdbError(error)));
  return root;
}

function mdbFeature(raw) {
  const movie = mdbMovie(raw);
  const card = mdbLink("", `#movies/movie/${movie.id}`, "mdb-feature");
  card.style.setProperty("--backdrop", `url("${mdbImg(movie.backdrop, "w1280")}")`);
  const copy = mdbNode("span", "mdb-feature-copy");
  copy.append(mdbNode("span", "mdb-kicker", "Trending now"), mdbNode("strong", "", movie.title), mdbNode("span", "", [movie.year, movie.votes ? `★ ${movie.vote.toFixed(1)}` : ""].filter(Boolean).join(" · ")));
  card.append(copy);
  return card;
}

function createInternational(home) {
  const section = mdbNode("section", "mdb-row");
  const head = mdbNode("div", "mdb-row-head");
  head.append(mdbNode("h3", "", "International cinema"));
  section.append(head);
  const tabs = mdbNode("div", "mdb-tabs");
  tabs.setAttribute("role", "tablist");
  const body = mdbNode("div");
  section.append(tabs, body);
  const show = async (key) => {
    for (const button of tabs.children) button.setAttribute("aria-selected", String(button.dataset.key === key));
    const [, label, filters] = mdbInternational.find(([item]) => item === key);
    const href = mdbDiscoverHref({ ...filters, excl: mdbCuratedExclude, sort: "vote_average.desc", votes: "300" });
    let movies = home.international?.find((item) => item.key === key)?.movies;
    body.replaceChildren(mdbSkeletonGrid(6));
    if (!movies) {
      try { movies = (await tmdb("discover/movie", mdbDiscoverParams({ ...filters, excl: mdbCuratedExclude, sort: "vote_average.desc", votes: "300" }))).results.sort((a, b) => mdbWeighted(b) - mdbWeighted(a)); } catch (error) { body.replaceChildren(mdbError(error)); return; }
    }
    const track = mdbNode("div", "mdb-track");
    for (const movie of movies.slice(0, 20)) track.append(mdbCard(movie));
    body.replaceChildren(track, mdbLink(`Explore all ${label} films`, href, "mdb-more"));
  };
  for (const [key, label] of mdbInternational) {
    const button = mdbNode("button", "secondary", label);
    button.type = "button";
    button.dataset.key = key;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => show(key));
    tabs.append(button);
  }
  show("ko");
  return section;
}

function createUnderrated(home) {
  const section = mdbNode("section", "mdb-row");
  const head = mdbNode("div", "mdb-row-head");
  head.append(mdbNode("h3", "", "Underrated films by decade"));
  const decades = (home.underrated || []).map((item) => item.decade);
  const list = decades.length ? decades : Array.from({ length: 8 }, (_, index) => 1950 + index * 10);
  const select = mdbSelect(list.map((decade) => [String(decade), `${decade}s`]), mdbDiscoverUi.decade || String(list.at(-1)), "Decade");
  head.append(select);
  const body = mdbNode("div");
  section.append(head, mdbNode("p", "mdb-note", "Rated 7+ by 100–1,500 TMDB voters: well regarded but rarely talked about."), body);
  const show = async () => {
    mdbDiscoverUi.decade = select.value;
    const decade = Number(select.value);
    let movies = home.underrated?.find((item) => item.decade === decade)?.movies;
    body.replaceChildren(mdbSkeletonGrid(6));
    if (!movies) {
      try {
        movies = (await tmdb("discover/movie", { "primary_release_date.gte": `${decade}-01-01`, "primary_release_date.lte": `${decade + 9}-12-31`, "vote_average.gte": 7, "vote_count.gte": 100, "vote_count.lte": 1500, sort_by: "vote_average.desc", without_genres: mdbCuratedExclude })).results.sort((a, b) => mdbWeighted(b) - mdbWeighted(a));
      } catch (error) { body.replaceChildren(mdbError(error)); return; }
    }
    const track = mdbNode("div", "mdb-track");
    for (const movie of movies.slice(0, 20)) track.append(mdbCard(movie));
    body.replaceChildren(movies.length ? track : mdbEmpty("No films found for this decade."));
  };
  select.addEventListener("change", show);
  show();
  return section;
}

// Discover by director / actor: your most-watched people first, then popular ones from the directory.
async function createPeopleDiscovery() {
  const wrap = mdbNode("div", "mdb-split");
  const stats = movieStats({ entries, diary: movieLibActive("diary"), links: movieLibActive("links"), meta: movieMetaGet });
  const [directors, actors] = await Promise.all([mdbSnapshot("people/directors").catch(() => null), mdbSnapshot("people/actors").catch(() => null)]);
  const block = (title, mine, directory, kind) => {
    const section = mdbNode("section", "mdb-row");
    const head = mdbNode("div", "mdb-row-head");
    head.append(mdbNode("h3", "", title), mdbLink("Directory", `#movies/people/${kind}`, "mdb-more"));
    section.append(head);
    const people = [...mine.map((item) => ({ id: item.id, n: item.name, sub: `${item.count} seen` })),
      ...(directory?.people || []).slice(0, 40).map((person) => ({ ...person, sub: (person.k || []).map(([, title2]) => title2)[0] || "" }))];
    const seen = new Set();
    const grid = mdbNode("div", "mdb-people-grid is-compact");
    for (const person of people) {
      if (seen.has(String(person.id)) || seen.size >= 12) continue;
      seen.add(String(person.id));
      const card = mdbPersonCard(person, person.sub);
      card.href = mdbDiscoverHref({ [kind === "directors" ? "director" : "actor"]: String(person.id), [kind === "directors" ? "directorName" : "actorName"]: person.n, sort: "vote_average.desc" });
      grid.append(card);
    }
    section.append(grid.children.length ? grid : mdbEmpty(`Rate a few movies or wait for the daily build to see ${kind} here.`));
    section.append(mdbNode("p", "mdb-note", mine.length ? `Starts with the ${kind} you’ve watched most. Opens their films, best rated first.` : `Opens their films, best rated first.`));
    return section;
  };
  wrap.append(block("Discover by director", stats.directors, directors, "directors"), block("Discover by actor", stats.actors, actors, "actors"));
  return wrap;
}

// ---------- personal recommendations ----------

async function mdbRecommendationData() {
  const tracked = mdbTracked();
  const seedsMap = new Map();
  for (const [id, entry] of tracked) if (Number(entry.rating) >= 8) seedsMap.set(id, { id, title: entry.title, rating: Number(entry.rating), at: entry.updatedAt || "" });
  for (const favorite of movieLibActive("favorites")) if (!seedsMap.has(favorite.tmdbId)) seedsMap.set(favorite.tmdbId, { id: favorite.tmdbId, title: favorite.title, rating: 9, at: favorite.updatedAt });
  const seeds = [...seedsMap.values()].sort((a, b) => b.rating - a.rating || String(b.at).localeCompare(String(a.at))).slice(0, 6);
  if (!seeds.length) return { seeds: [] };
  const sources = {};
  await Promise.all(seeds.map(async (seed) => {
    const details = await tmdb(`movie/${seed.id}`, { append_to_response: "credits,recommendations,similar" }).catch(() => null);
    if (!details) return;
    mdbRemember(details);
    seed.title = details.title || seed.title;
    const director = (details.credits?.crew || []).find((member) => member.job === "Director");
    let byDirector = [];
    if (director) {
      const credits = await tmdb(`person/${director.id}/movie_credits`).catch(() => null);
      byDirector = (credits?.crew || []).filter((credit) => credit.job === "Director" && credit.release_date && credit.vote_count >= 20);
    }
    sources[seed.id] = { recommendations: details.recommendations?.results || [], similar: (details.similar?.results || []).slice(0, 10), byDirector };
  }));
  const catalog = await mdbCatalog();
  const genreNames = Object.fromEntries((catalog?.genres || []).map((genre) => [genre.id, genre.name]));
  return { seeds, sources, genreNames };
}

function createRecommendations(container) {
  mdbLive().then(async (live) => {
    const seedsExist = [...mdbTracked().values()].some((entry) => Number(entry.rating) >= 8) || movieLibActive("favorites").length > 0;
    if (!seedsExist) {
      container.append(mdbEmpty("Rate movies 8 or higher (or mark favorites) and recommendations based on them will show up here."));
      return;
    }
    if (!live) {
      container.append(mdbEmpty("Personal recommendations need live TMDB data.", mdbLink("How to connect TMDB", "#movies/about", "mdb-more")));
      return;
    }
    const panel = mdbNode("section", "mdb-stack mdb-recs");
    panel.append(mdbSkeletonGrid(6));
    container.append(panel);
    const data = await mdbRecommendationData();
    const draw = () => {
      panel.replaceChildren();
      const picks = movieRecommend({ seeds: data.seeds, sources: data.sources, watched: mdbWatched(), includeWatched: mdbDiscoverUi.includeWatched,
        favoriteGenres: movieFavoriteGenres(entries, movieLibActive("links"), movieMetaGet), genreNames: data.genreNames });
      const head = mdbNode("div", "mdb-row-head");
      head.append(mdbNode("h3", "", "Recommended for you"));
      const toggle = mdbNode("label", "mdb-check");
      const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: mdbDiscoverUi.includeWatched });
      box.addEventListener("change", () => { mdbDiscoverUi.includeWatched = box.checked; draw(); });
      toggle.append(box, mdbNode("span", "", "Include movies I’ve seen"));
      head.append(toggle);
      panel.append(head);
      if (!picks.length) { panel.append(mdbEmpty("No new recommendations yet — rate more movies you loved.")); return; }
      const track = mdbNode("div", "mdb-track");
      for (const pick of picks.slice(0, 18)) track.append(mdbCard(pick.movie, { reason: pick.reasons[0] }));
      panel.append(track, mdbNode("p", "mdb-note", "Based on movies you rated 8+ or marked as favorites: same director, TMDB’s “people also watched” recommendations, TMDB’s similar films, and your favorite genres."));
      for (const seed of data.seeds.slice(0, 3)) {
        const forSeed = picks.filter((pick) => pick.seeds.includes(String(seed.id))).slice(0, 12);
        if (forSeed.length < 3) continue;
        const row = mdbNode("section", "mdb-row");
        const rowHead = mdbNode("div", "mdb-row-head");
        const heading = mdbNode("h3", "", "Because you liked ");
        heading.append(mdbLink(seed.title, `#movies/movie/${seed.id}`));
        rowHead.append(heading);
        row.append(rowHead);
        const seedTrack = mdbNode("div", "mdb-track");
        for (const pick of forSeed) seedTrack.append(mdbCard(pick.movie, { reason: pick.reasons.find((reason) => reason.endsWith(seed.title)) || pick.reasons[0] }));
        row.append(seedTrack);
        panel.append(row);
      }
    };
    draw();
  }).catch((error) => container.append(mdbError(error)));
}

// ---------- Movies browse tab ----------

function createFilmsBrowse() {
  const root = mdbNode("div", "mdb-stack");
  const rows = mdbNode("div", "mdb-stack");
  rows.append(mdbSkeletonGrid(8));
  root.append(rows);
  mdbHomeData().then(async (home) => {
    rows.replaceChildren();
    const catalog = await mdbCatalog();
    if (catalog?.genres?.length) {
      const genres = mdbPanel("Browse by genre");
      const chips = mdbNode("div", "mdb-chips");
      for (const genre of catalog.genres) chips.append(mdbLink(genre.name, mdbDiscoverHref({ genres: String(genre.id) }), "mdb-chip"));
      genres.append(chips);
      rows.append(genres);
    }
    if (home) {
      const section = (key) => home.sections.find((item) => item.key === key)?.movies || [];
      rows.append(mdbRow("In theaters", section("now_playing")), mdbRow("Popular", section("popular")), mdbRow("Top rated", section("top_rated")), mdbRow("Coming soon", section("upcoming")));
    } else {
      rows.append(mdbEmpty("Browsing lists come from TMDB, which isn’t connected yet.", mdbLink("How to connect TMDB", "#movies/about", "mdb-more")));
    }
    // The original release calendar (Wikidata), kept as is.
    const calendar = mdbPanel("Release calendar");
    const body = mdbNode("div", "media-hub-panel");
    calendar.append(body);
    rows.append(calendar);
    mediaHubController?.abort();
    mediaHubController = new AbortController();
    mediaHubMovieCalendar(entries, body, mediaHubController.signal);
    rows.append(mdbAttribution());
  }).catch((error) => rows.replaceChildren(mdbError(error)));
  return root;
}
