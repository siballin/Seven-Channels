// Movies & TV: TV shows (#movies/tv, #movies/tv?genres=…, #movies/show/<TMDB id>, #movies/show/<id>/season/<n>).
// Uses the TMDB client and UI helpers from movies-db.js. Shows you track are ordinary entries in this channel whose
// meta has source "tmdb-tv" (kept apart from movies, so a show and a movie with the same TMDB number never mix).

const mdbTvLabels = { "Returning Series": "Returning series", Ended: "Ended", Canceled: "Canceled", "In Production": "In production", Planned: "Planned", Pilot: "Pilot" };

// A show from any TMDB shape (or the snapshot's compact form) -> one shape.
function mdbShow(raw) {
  if (!raw) return null;
  if (raw.t !== undefined && raw.id) {
    return { id: String(raw.id), title: raw.t, year: raw.y || null, date: raw.d || "", poster: raw.p || "", backdrop: raw.b || "", vote: raw.va || 0, votes: raw.vc || 0, language: raw.l || "" };
  }
  return { id: String(raw.id), title: raw.name || raw.original_name || raw.title || "", original: raw.original_name || "", year: Number(String(raw.first_air_date || "").slice(0, 4)) || null,
    date: raw.first_air_date || "", poster: raw.poster_path || "", backdrop: raw.backdrop_path || "", vote: raw.vote_average || 0, votes: raw.vote_count || 0,
    language: raw.original_language || "", character: raw.character || raw.roles?.[0]?.character || "", job: raw.job || raw.jobs?.[0]?.job || "", episodes: raw.episode_count || raw.total_episode_count || 0 };
}

function mdbShowCard(raw, { extra = "" } = {}) {
  const show = mdbShow(raw);
  const card = mdbLink("", `#movies/show/${show.id}`, "mdb-card");
  card.setAttribute("aria-label", `${show.title}${show.year ? ` (${show.year})` : ""}, TV show`);
  const art = mdbPoster(show.poster, show.title);
  const entry = mdbShowEntry(show.id);
  if (entry) art.append(mdbNode("span", `mdb-badge is-${entry.status === "done" ? "seen" : entry.status === "now" ? "watching" : "watchlist"}`, entry.status === "done" ? `Watched${entry.rating ? ` ★${entry.rating}` : ""}` : entry.status === "now" ? "Watching" : "Watchlist"));
  card.append(art, mdbNode("strong", "mdb-card-title", show.title));
  const facts = [show.year, show.vote && show.votes >= 10 ? `★ ${show.vote.toFixed(1)}` : "", extra].filter(Boolean).join(" · ");
  if (facts) card.append(mdbNode("small", "mdb-card-meta", facts));
  return card;
}

function mdbShowRow(title, shows, { note = "", href = "" } = {}) {
  const section = mdbNode("section", "mdb-row");
  const head = mdbNode("div", "mdb-row-head");
  head.append(mdbNode("h3", "", title));
  if (href) head.append(mdbLink("See all", href, "mdb-more"));
  section.append(head);
  if (note) section.append(mdbNode("p", "mdb-note", note));
  const track = mdbNode("div", "mdb-track");
  for (const show of shows) track.append(mdbShowCard(show));
  section.append(shows.length ? track : mdbEmpty("Nothing here right now."));
  return section;
}

// ---------- your shows (entries) ----------

function mdbShowEntry(tvId) {
  return entries.find((entry) => entry.channel === "movies" && entry.meta?.source === "tmdb-tv" && String(entry.meta.id) === String(tvId)) || null;
}

function mdbShowEntryMeta(show) {
  return cleanMediaMeta({ source: "tmdb-tv", id: String(show.id), title: show.title, year: show.year, poster: mdbImg(show.poster, "w185"),
    url: `https://www.themoviedb.org/tv/${show.id}`, genres: show.genres || [], episodes: show.episodes || undefined, director: (show.creators || []).slice(0, 2).join(" & ") }, "movies");
}

function mdbSetShowStatus(show, status) {
  let entry = mdbShowEntry(show.id);
  if (!status) {
    if (!entry || !confirm(`Remove “${entry.title}” from your list?`)) return;
    entries = entries.filter((item) => item.id !== entry.id);
    saveEntries();
    return;
  }
  if (!entry) {
    entry = { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`, channel: "movies", title: show.title, note: "TV show", status,
      created: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase(), meta: mdbShowEntryMeta(show) };
    entries = [entry, ...entries];
  } else {
    entry.status = status;
  }
  saveEntries();
}

function mdbSetShowRating(show, rating) {
  if (!mdbShowEntry(show.id)) mdbSetShowStatus(show, "done");
  const entry = mdbShowEntry(show.id);
  if (rating) entry.rating = rating;
  else delete entry.rating;
  saveEntries();
}

function renderShowControls(show) {
  const panel = mdbPanel("Your show", "mdb-mine");
  const draw = () => {
    panel.replaceChildren(mdbNode("h3", "", "Your show"));
    const entry = mdbShowEntry(show.id);
    const status = mdbSelect([["", "Not on your list"], ["next", "Watchlist"], ["now", "Watching"], ["done", "Watched"]], entry?.status || "", "Status");
    status.addEventListener("change", () => { mdbSetShowStatus(show, status.value); draw(); });
    const rating = mdbSelect([["", "No rating"], ...Array.from({ length: 10 }, (_, index) => [String(10 - index), `★ ${10 - index}/10`])], entry?.rating ? String(entry.rating) : "", "Your rating");
    rating.addEventListener("change", () => { mdbSetShowRating(show, Number(rating.value) || null); draw(); });
    const grid = mdbNode("div", "mdb-form-grid");
    grid.append(mdbField("Status", status), mdbField("Rating", rating));
    panel.append(grid, mdbNode("p", "mdb-note", "Shows you add appear on the Watchlist tab with your movies."));
  };
  draw();
  return panel;
}

// ---------- TV browse ----------

const mdbTvRegions = [["ko", "Korean dramas", { with_original_language: "ko" }], ["gb", "British TV", { with_origin_country: "GB" }], ["ja", "Japanese TV", { with_original_language: "ja", without_genres: "16" }],
  ["es", "Spanish-language TV", { with_original_language: "es" }]];

async function mdbTvHome() {
  const snapshot = await mdbSnapshot("tv").catch(() => null);
  if (snapshot?.sections?.length) return snapshot;
  if (!(await mdbLive())) return null;
  const get = (path, params = {}) => tmdb(path, params).then((data) => data?.results || []).catch(() => []);
  const quality = { "vote_count.gte": 200, sort_by: "vote_average.desc", without_genres: "10767,10763,10764" };
  const [trending, popular, top, onAir, ...regions] = await Promise.all([get("trending/tv/week"), get("tv/popular"), get("tv/top_rated"), get("tv/on_the_air"),
    ...mdbTvRegions.map(([, , params]) => get("discover/tv", { ...quality, ...params }))]);
  return { source: "live", sections: [
    { key: "trending", label: "Trending shows", shows: trending }, { key: "popular", label: "Popular shows", shows: popular },
    { key: "top_rated", label: "Top rated shows", shows: top }, { key: "on_air", label: "On the air this week", shows: onAir },
    ...mdbTvRegions.map(([key, label], index) => ({ key, label, shows: regions[index] })),
  ] };
}

function createTvBrowse(params) {
  const root = mdbNode("div", "mdb-stack");
  const genre = params.get("genres") || "";
  const chips = mdbPanel("Browse shows by genre");
  root.append(chips);
  const body = mdbNode("div", "mdb-stack");
  body.append(mdbSkeletonGrid(8));
  root.append(body);
  (async () => {
    const live = await mdbLive();
    const genres = live ? (await tmdb("genre/tv/list").catch(() => null))?.genres || [] : (await mdbSnapshot("tv").catch(() => null))?.genres || [];
    const row = mdbNode("div", "mdb-chips");
    row.append(mdbLink("All", "#movies/tv", `mdb-chip${genre ? "" : " is-on"}`));
    for (const item of genres) row.append(mdbLink(item.name, `#movies/tv?genres=${item.id}`, `mdb-chip${String(item.id) === genre ? " is-on" : ""}`));
    if (genres.length) chips.append(row);
    else chips.append(mdbNode("p", "mdb-note", "Genres load with live TMDB data."));
    if (genre) {
      body.replaceChildren();
      const panel = mdbPanel(`${genres.find((item) => String(item.id) === genre)?.name || "Genre"} shows`);
      if (!live) {
        panel.append(mdbError({ offline: true }));
      } else {
        const data = await tmdb("discover/tv", { with_genres: genre, sort_by: "popularity.desc", "vote_count.gte": 50 }).catch((error) => ({ error }));
        if (data?.error) panel.append(mdbError(data.error));
        else {
          const grid = mdbNode("div", "mdb-grid");
          for (const show of data?.results || []) grid.append(mdbShowCard(show));
          panel.append(grid);
        }
      }
      body.append(panel);
      return;
    }
    const home = await mdbTvHome().catch(() => null);
    body.replaceChildren();
    if (!home) {
      body.append(mdbEmpty("TV listings come from TMDB, which isn’t connected yet.", mdbLink("How to connect TMDB", "#movies/about", "mdb-more")));
      return;
    }
    for (const section of home.sections) body.append(mdbShowRow(section.label, section.shows || []));
    body.append(mdbNode("p", "mdb-note", home.source === "live" ? "Live from TMDB." : `Lists refreshed ${mdbDate(home.generatedAt)}.`), mdbAttribution());
  })().catch((error) => body.replaceChildren(mdbError(error)));
  return root;
}

// ---------- Show page ----------

function mdbTvRating(details) {
  const pick = (country) => details.content_ratings?.results?.find((item) => item.iso_3166_1 === country)?.rating || "";
  const us = pick("US");
  if (us) return us;
  for (const country of details.origin_country || []) if (pick(country)) return `${pick(country)} (${country})`;
  return "";
}

function createShowPage(tvId) {
  const root = mdbNode("article", "mdb-movie");
  root.append(mdbNode("div", "mdb-hero is-skeleton"), mdbSkeletonGrid(6));
  const load = async () => {
    try {
      const details = await tmdb(`tv/${tvId}`, { append_to_response: "aggregate_credits,videos,content_ratings,watch/providers,recommendations,similar,external_ids", include_image_language: "en,null" });
      if (!details) { root.replaceChildren(mdbEmpty("TMDB has no show with this id.")); return; }
      renderShowPage(root, details);
    } catch (error) {
      root.replaceChildren(mdbError(error, load));
    }
  };
  load();
  return root;
}

function renderShowPage(root, details) {
  const first = Number(String(details.first_air_date || "").slice(0, 4)) || null;
  const last = Number(String(details.last_air_date || "").slice(0, 4)) || null;
  const ongoing = details.in_production || details.status === "Returning Series";
  const years = first ? `${first}${ongoing ? "–" : last && last !== first ? `–${last}` : ""}` : "";
  const creators = (details.created_by || []).map((person) => person.name);
  const show = { ...mdbShow(details), genres: (details.genres || []).map((genre) => genre.name), episodes: details.number_of_episodes || 0, creators };
  document.title = `${show.title}${first ? ` (${first})` : ""} · Movies & TV · Seven Channels`;

  const hero = mdbNode("header", "mdb-hero");
  if (details.backdrop_path) hero.style.setProperty("--backdrop", `url("${mdbImg(details.backdrop_path, "w1280")}")`);
  const copy = mdbNode("div", "mdb-hero-copy");
  copy.append(mdbNode("span", "mdb-kicker", "TV show"), mdbNode("h2", "", show.title));
  if (details.original_name && details.original_name !== details.name) copy.append(mdbNode("p", "mdb-original", `Original title: ${details.original_name}`));
  const runtime = (details.episode_run_time || [])[0];
  copy.append(mdbNode("p", "mdb-hero-facts", [years, mdbTvLabels[details.status] || details.status, details.number_of_seasons ? `${details.number_of_seasons} season${details.number_of_seasons === 1 ? "" : "s"}` : "",
    details.number_of_episodes ? `${details.number_of_episodes} episodes` : "", runtime ? `${runtime} min episodes` : "", mdbTvRating(details), mdbLanguage(details.original_language)].filter(Boolean).join(" · ")));
  const genres = mdbNode("div", "mdb-chips");
  for (const genre of details.genres || []) genres.append(mdbLink(genre.name, `#movies/tv?genres=${genre.id}`, "mdb-chip"));
  copy.append(genres);
  if (details.vote_count) {
    const score = mdbNode("p", "mdb-score");
    score.append(mdbNode("strong", "", details.vote_average.toFixed(1)), mdbNode("span", "", ` / 10 on TMDB · ${details.vote_count.toLocaleString()} votes`));
    copy.append(score);
  }
  if (details.tagline) copy.append(mdbNode("p", "mdb-tagline", details.tagline));
  if (details.created_by?.length) {
    const line = mdbNode("p", "mdb-credit-line");
    line.append(mdbNode("span", "", "Created by "));
    details.created_by.forEach((person, index) => line.append(index ? ", " : "", mdbLink(person.name, `#movies/person/${person.id}`)));
    copy.append(line);
  }
  hero.append(mdbPoster(details.poster_path, show.title, "mdb-poster is-large"), copy);
  root.replaceChildren(hero);

  const layout = mdbNode("div", "mdb-movie-layout");
  const main = mdbNode("div", "mdb-stack");
  const side = mdbNode("aside", "mdb-stack");
  layout.append(main, side);
  root.append(layout);

  const about = mdbPanel("Synopsis");
  about.append(details.overview ? mdbSpoiler(details.overview, false) : mdbNode("p", "mdb-note", "TMDB has no synopsis for this show yet."));
  main.append(about);

  // Seasons.
  const seasons = (details.seasons || []).filter((season) => season.episode_count);
  if (seasons.length) {
    const panel = mdbPanel(`Seasons (${seasons.filter((season) => season.season_number > 0).length})`);
    const grid = mdbNode("div", "mdb-grid");
    for (const season of seasons) {
      const card = mdbLink("", `#movies/show/${details.id}/season/${season.season_number}`, "mdb-card");
      card.append(mdbPoster(season.poster_path || details.poster_path, season.name), mdbNode("strong", "mdb-card-title", season.name),
        mdbNode("small", "mdb-card-meta", [season.air_date ? season.air_date.slice(0, 4) : "", `${season.episode_count} episode${season.episode_count === 1 ? "" : "s"}`].filter(Boolean).join(" · ")));
      grid.append(card);
    }
    panel.append(grid);
    if (details.next_episode_to_air) panel.append(mdbNode("p", "mdb-banner", `Next episode: S${details.next_episode_to_air.season_number} E${details.next_episode_to_air.episode_number} “${details.next_episode_to_air.name}” · ${mdbDate(details.next_episode_to_air.air_date)}`));
    main.append(panel);
  }

  // Cast across all seasons (with how many episodes each appears in).
  const cast = (details.aggregate_credits?.cast || []).slice(0, 60);
  if (cast.length) {
    const panel = mdbPanel("Cast");
    const grid = mdbNode("div", "mdb-people-grid");
    const show18 = (count) => grid.replaceChildren(...cast.slice(0, count).map((member) => mdbPersonCard(member,
      [member.roles?.[0]?.character, member.total_episode_count ? `${member.total_episode_count} ep${member.total_episode_count === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · "))));
    show18(18);
    panel.append(grid);
    if (cast.length > 18) {
      const more = mdbNode("button", "secondary", `Show ${cast.length - 18} more`);
      more.type = "button";
      more.addEventListener("click", () => { show18(cast.length); more.remove(); });
      panel.append(more);
    }
    main.append(panel);
  }

  // Key crew.
  const crew = details.aggregate_credits?.crew || [];
  const byJob = (jobs) => crew.filter((member) => (member.jobs || []).some((job) => jobs.includes(job.job))).sort((a, b) => (b.total_episode_count || 0) - (a.total_episode_count || 0));
  const roles = [["Directed by", ["Director"]], ["Written by", ["Writer", "Screenplay", "Teleplay", "Story"]], ["Executive producers", ["Executive Producer"]], ["Music", ["Original Music Composer", "Music"]], ["Cinematography", ["Director of Photography"]]];
  const list = mdbNode("dl", "mdb-crew");
  for (const [label, jobs] of roles) {
    const people = byJob(jobs);
    if (!people.length) continue;
    const dd = mdbNode("dd");
    people.slice(0, 6).forEach((person, index) => dd.append(index ? ", " : "", mdbLink(person.name, `#movies/person/${person.id}`), person.total_episode_count ? ` (${person.total_episode_count} ep)` : ""));
    if (people.length > 6) dd.append(` and ${people.length - 6} more`);
    list.append(mdbNode("dt", "", label), dd);
  }
  if (list.children.length) {
    const panel = mdbPanel("Crew");
    panel.append(list);
    main.append(panel);
  }

  const videos = (details.videos?.results || []).filter((video) => video.site === "YouTube" && ["Trailer", "Teaser"].includes(video.type)).slice(0, 3);
  if (videos.length) {
    const panel = mdbPanel("Trailers");
    const row = mdbNode("div", "mdb-videos");
    for (const video of videos) {
      const button = mdbNode("button", "mdb-video");
      button.type = "button";
      button.setAttribute("aria-label", `Play ${video.name}`);
      const thumb = Object.assign(document.createElement("img"), { src: `https://i.ytimg.com/vi/${encodeURIComponent(video.key)}/hqdefault.jpg`, alt: "", loading: "lazy" });
      button.append(thumb, mdbNode("span", "mdb-play", "▶"), mdbNode("span", "mdb-video-title", video.name));
      button.addEventListener("click", () => {
        const frame = Object.assign(document.createElement("iframe"), { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.key)}?autoplay=1`, title: video.name, allow: "autoplay; encrypted-media; picture-in-picture", allowFullscreen: true, className: "mdb-video-frame" });
        button.replaceWith(frame);
      });
      row.append(button);
    }
    panel.append(row);
    main.append(panel);
  }

  side.append(renderShowControls(show));
  const facts = mdbPanel("Details");
  const dl = mdbNode("dl", "mdb-facts");
  const add = (label, value) => { if (value) { const dd = mdbNode("dd"); dd.append(value); dl.append(mdbNode("dt", "", label), dd); } };
  add("First aired", details.first_air_date ? mdbDate(details.first_air_date) : "");
  add("Last aired", details.last_air_date ? mdbDate(details.last_air_date) : "");
  add("Status", mdbTvLabels[details.status] || details.status || "");
  add("Network", (details.networks || []).map((network) => network.name).join(", "));
  add("Country", (details.origin_country || []).map(mdbCountry).join(", "));
  add("Production", (details.production_companies || []).slice(0, 4).map((company) => company.name).join(", "));
  facts.append(dl);
  const links = mdbNode("div", "mdb-chips");
  links.append(mdbExternal("TMDB ↗", `https://www.themoviedb.org/tv/${details.id}`, "mdb-chip"));
  if (details.external_ids?.imdb_id) links.append(mdbExternal("IMDb ↗", `https://www.imdb.com/title/${details.external_ids.imdb_id}/`, "mdb-chip"));
  facts.append(links);
  side.append(facts);

  const watch = mdbPanel("Where to watch (US)");
  const providers = details["watch/providers"]?.results?.US;
  if (!providers) {
    watch.append(mdbNode("p", "mdb-note", "No US streaming, rental or purchase options are listed right now."));
  } else {
    for (const [key, label] of [["flatrate", "Stream"], ["free", "Free"], ["ads", "With ads"], ["buy", "Buy"]]) {
      if (!providers[key]?.length) continue;
      const row = mdbNode("div", "mdb-providers");
      row.append(mdbNode("span", "mdb-field-label", label));
      for (const provider of providers[key]) {
        const logo = mdbImage(provider.logo_path, "w92", provider.provider_name, "mdb-provider");
        logo.title = provider.provider_name;
        row.append(logo);
      }
      watch.append(row);
    }
    if (providers.link) watch.append(mdbExternal("See links on TMDB ↗", providers.link, "mdb-more"));
  }
  watch.append(mdbNode("p", "mdb-note", "Availability data from JustWatch."));
  side.append(watch);

  const recommended = (details.recommendations?.results || []).slice(0, 18);
  const similar = (details.similar?.results || []).slice(0, 18);
  if (recommended.length) main.append(mdbShowRow("Recommended", recommended, { note: "Popular among people who watched this show (TMDB recommendations)." }));
  if (similar.length) main.append(mdbShowRow("Similar shows", similar));
  root.append(mdbAttribution({ justWatch: Boolean(providers) }));
}

// ---------- Season page ----------

function createSeasonPage(tvId, number) {
  const root = mdbNode("div", "mdb-stack");
  const panel = mdbPanel("Season");
  panel.append(mdbSkeletonGrid(4));
  root.append(panel);
  Promise.all([tmdb(`tv/${tvId}`), tmdb(`tv/${tvId}/season/${number}`)]).then(([show, season]) => {
    if (!show || !season) { panel.replaceChildren(mdbEmpty("TMDB has no such season.")); return; }
    document.title = `${show.name} ${season.name} · Movies & TV · Seven Channels`;
    panel.replaceChildren();
    const head = mdbNode("div", "mdb-season-head");
    const copy = mdbNode("div", "mdb-stack");
    copy.append(mdbLink(`← ${show.name}`, `#movies/show/${tvId}`, "mdb-more"), mdbNode("h3", "", season.name),
      mdbNode("p", "mdb-note", [season.air_date ? mdbDate(season.air_date) : "", `${season.episodes?.length || 0} episodes`].filter(Boolean).join(" · ")));
    if (season.overview) copy.append(mdbSpoiler(season.overview, false));
    head.append(mdbPoster(season.poster_path || show.poster_path, season.name, "mdb-poster mdb-season-poster"), copy);
    panel.append(head);
    // Other seasons.
    const others = (show.seasons || []).filter((item) => item.episode_count);
    if (others.length > 1) {
      const nav = mdbNode("nav", "mdb-chips");
      nav.setAttribute("aria-label", "Seasons");
      for (const item of others) {
        const link = mdbLink(item.name, `#movies/show/${tvId}/season/${item.season_number}`, `mdb-chip${item.season_number === season.season_number ? " is-on" : ""}`);
        if (item.season_number === season.season_number) link.setAttribute("aria-current", "page");
        nav.append(link);
      }
      panel.append(nav);
    }
    const list = mdbNode("ol", "mdb-episodes");
    const today = new Date().toISOString().slice(0, 10);
    for (const episode of season.episodes || []) {
      const item = mdbNode("li", "mdb-episode");
      const still = mdbNode("span", "mdb-still mdb-episode-still");
      if (episode.still_path) still.append(mdbImage(episode.still_path, "w300", ""));
      const body = mdbNode("div", "mdb-stack mdb-episode-body");
      body.append(mdbNode("strong", "", `${episode.episode_number}. ${episode.name}`),
        mdbNode("small", "mdb-note", [episode.air_date ? (episode.air_date > today ? `Airs ${mdbDate(episode.air_date)}` : mdbDate(episode.air_date)) : "Date TBA", episode.runtime ? `${episode.runtime} min` : "",
          episode.vote_count >= 5 ? `★ ${episode.vote_average.toFixed(1)}` : ""].filter(Boolean).join(" · ")));
      // Episode summaries can spoil; they stay blurred until revealed (unless spoilers are shown in About & data).
      if (episode.overview) body.append(mdbSpoiler(episode.overview, true));
      item.append(still, body);
      list.append(item);
    }
    panel.append(list, mdbAttribution());
  }).catch((error) => panel.replaceChildren(mdbError(error)));
  return root;
}

// ---------- TV on person pages ----------

// A person's TV work (from tv_credits), one card per show; talk, news and reality appearances as themselves are left out.
function mdbPersonTvPanel(person) {
  const credits = person.tv_credits;
  if (!credits) return null;
  const skipGenres = new Set([10767, 10763, 10764]);
  const self = /^(self|himself|herself|themselves|host|narrator \(voice\)|guest)\b/i;
  const shows = new Map();
  const add = (credit, role) => {
    if ((credit.genre_ids || []).some((id) => skipGenres.has(id))) return;
    if (role && self.test(role)) return;
    const existing = shows.get(credit.id);
    if (existing) {
      if (role && !existing.roles.includes(role)) existing.roles.push(role);
      existing.episodes = Math.max(existing.episodes, credit.episode_count || 0);
      return;
    }
    shows.set(credit.id, { ...credit, roles: role ? [role] : [], episodes: credit.episode_count || 0 });
  };
  for (const credit of credits.cast || []) add(credit, credit.character || "");
  for (const credit of credits.crew || []) add(credit, credit.job || "");
  const list = [...shows.values()].sort((a, b) => b.episodes - a.episodes || (b.popularity || 0) - (a.popularity || 0)).slice(0, 36);
  if (!list.length) return null;
  const panel = mdbPanel(`TV (${shows.size})`);
  const grid = mdbNode("div", "mdb-grid");
  for (const show of list) grid.append(mdbShowCard(show, { extra: [show.roles.slice(0, 2).join(", "), show.episodes ? `${show.episodes} ep${show.episodes === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") }));
  panel.append(grid);
  return panel;
}
