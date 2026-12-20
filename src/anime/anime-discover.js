// Anime hub: discovery. Recommendations with named reasons (shared director, composer, writer, character designer,
// studio, AniList tags and genres), transparent curated categories, a mood quiz, roulette and a comparison tool.
// No similarity claims beyond those documented connections.

anViews.discover = function discover(route) {
  const sub = route.sub || "";
  if (sub === "categories") return anCategoriesView(route);
  if (sub === "quiz") return anQuizView();
  if (sub === "roulette") return anRouletteView(route);
  if (sub === "compare") return anCompareView(route);
  return anForYouView();
};

/** Staff keys ([personId, roleGroup]) for a title's important roles, from its detail shard. */
async function anStaffKey(id) {
  const detail = await anDetail(id).catch(() => null);
  if (!detail) return [];
  const keep = new Set(["director", "music", "composition", "characterDesign", "original"]);
  return detail.staff.map(([pid, role]) => [pid, anRoleGroup(role)]).filter(([, group]) => keep.has(group));
}

function anForYouView() {
  const page = element("div", "an-discover");
  page.append(element("h2", "an-page-title", "Discover"), anNote("Every pick says why it's here: people, studios and AniList tags it shares with titles you rated 8+, favourited or completed."));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const [index, people] = await Promise.all([anIndex(), anPeople().catch(() => null)]);
    const seeds = anSeeds(index);
    if (!seeds.titles.length) {
      return [anEmpty("Add and rate a few titles first — or start from a mood.", anLink("#anime/discover/quiz", "Take the mood quiz", "an-button is-primary")), anCategoryTeasers(index)];
    }
    // People seeds: directors, composers, writers, designers and original creators of up to 12 of your favourites.
    for (const m of seeds.titles.slice(0, 12)) for (const [pid] of await anStaffKey(m.id)) seeds.people.add(pid);
    const names = new Map([...index.studios.values()].map((s) => [`s${s.id}`, s.name]));
    for (const p of people?.list || []) if (seeds.people.has(p.id)) names.set(p.id, p.name);
    const mine = new Set(anEntries().map((e) => Number(e.meta?.id)));
    // Candidate staff keys come from the seed people's own credit lists (one people shard each), not from every title.
    const keep = new Set(["director", "music", "composition", "characterDesign", "original"]);
    const staffOf = new Map();
    for (const pid of [...seeds.people].slice(0, 60)) {
      const person = await anPerson(pid).catch(() => null);
      for (const [mid, role] of person?.credits || []) {
        const group = anRoleGroup(role);
        if (!keep.has(group)) continue;
        if (!staffOf.has(mid)) staffOf.set(mid, []);
        staffOf.get(mid).push([pid, group]);
      }
    }
    const pool = index.anime.filter((m) => !mine.has(m.id) && m.status !== "NOT_YET_RELEASED" && ((m.popularity || 0) > 3000 || staffOf.has(m.id)));
    const candidates = pool.map((m) => ({ ...m, studios: (m.studios || []).map(([id, anim, main]) => [id, "", anim, main]), staffKey: staffOf.get(m.id) || [] }));
    const picks = anRecommend(candidates, seeds, { names, limit: 36, exclude: mine });
    const grid = element("div", "an-reco-grid");
    for (const pick of picks) {
      const item = element("div", "an-reco");
      item.append(anPosterCard(index.byId.get(pick.media.id)), element("small", "an-reco-why", pick.reasons.join(" · ")));
      grid.append(item);
    }
    const basis = anCard("Based on", { kicker: `${seeds.titles.length} titles` });
    basis.append(anRow(seeds.titles.slice(0, 12)));
    return [picks.length ? grid : anEmpty("No connected titles found in the database yet."), basis];
  }, { height: 420 });
  return page;
}

// Curated categories are plain filters over AniList data; the rule is shown with each.
const anCategories = [
  ["short", "Short series", "TV series of 13 episodes or fewer", (m) => m.format === "TV" && m.episodes && m.episodes <= 13],
  ["gems", "Hidden gems", "Finished, AniList 78%+, less popular than the median", null],
  ["films", "Acclaimed films", "Films with an AniList average of 80%+", (m) => m.format === "MOVIE" && (m.score || 0) >= 80],
  ["originals", "Anime originals", "Original stories (AniList source: Original), 75%+", (m) => m.source === "ORIGINAL" && (m.score || 0) >= 75],
  ["classics", "Before 2000", "Started before 2000, 75%+", (m) => m.year && m.year < 2000 && (m.score || 0) >= 75],
  ["beginner", "Popular starting points", "The 40 most popular finished TV series", null],
  ["iyashikei", "Comfort watches", "AniList tag Iyashikei at 60%+", (m) => (m.tags || []).some((t) => t[0] === "Iyashikei" && t[1] >= 60)],
  ["psych", "Psychological", "AniList genre Psychological, 75%+", (m) => (m.genres || []).includes("Psychological") && (m.score || 0) >= 75],
  ["sports", "Sports", "AniList genre Sports, 75%+", (m) => (m.genres || []).includes("Sports") && (m.score || 0) >= 75],
  ["mecha", "Mecha", "AniList genre Mecha, 72%+", (m) => (m.genres || []).includes("Mecha") && (m.score || 0) >= 72],
  ["shorts", "Bite-sized", "Episodes of 15 minutes or less", (m) => m.duration && m.duration <= 15 && m.format !== "MUSIC"],
  ["novels", "From light novels", "AniList source: Light novel, 75%+", (m) => m.source === "LIGHT_NOVEL" && (m.score || 0) >= 75],
  ["games", "From video games", "AniList source: Video game", (m) => m.source === "VIDEO_GAME"],
  ["donghua", "Chinese animation", "Country of origin: China", (m) => m.country === "CN"],
];

function anCategoryList(index, key) {
  const cat = anCategories.find((c) => c[0] === key);
  if (!cat) return [];
  if (key === "gems") return anHiddenGems(index);
  if (key === "beginner") return index.anime.filter((m) => m.format === "TV" && m.status === "FINISHED").slice(0, 40);
  return index.anime.filter(cat[3]).sort((a, b) => (b.score || 0) - (a.score || 0));
}

function anCategoryTeasers(index) {
  const box = element("div", "an-category-teasers");
  for (const [key, label, rule] of anCategories.slice(0, 6)) {
    const card = anCard(label, { kicker: rule, more: `#anime/discover/categories?c=${key}` });
    card.append(anRow(anCategoryList(index, key).slice(0, 10)));
    box.append(card);
  }
  return box;
}

function anCategoriesView(route) {
  const params = anParams(route.raw);
  const key = params.get("c") || "";
  const page = element("div");
  page.append(element("h2", "an-page-title", "Categories"));
  page.append(anChipRow([["", "All"], ...anCategories.map(([k, l]) => [k, l])], key, (v) => anSetParams("#anime/discover/categories", new URLSearchParams(v ? { c: v } : {})), "Category"));
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const index = await anIndex();
    if (!key) return anCategoryTeasers(index);
    const cat = anCategories.find((c) => c[0] === key);
    return [anNote(`Rule: ${cat[2]}.`), anGrid(anCategoryList(index, key).slice(0, 120))];
  }, { height: 400 });
  return page;
}

// ---------- mood quiz ----------

function anQuizView() {
  const page = element("div", "an-quiz");
  page.append(element("h2", "an-page-title", "Mood quiz"), anNote("Moods map to AniList tags and genres (listed under each mood). Results show which answers they matched."));
  const answers = { moods: [], length: "", era: null, finished: "", genres: [] };
  const form = element("form", "an-quiz-form");
  const group = (title, options, multi, key) => {
    const fieldset = element("fieldset", "an-quiz-group");
    fieldset.append(element("legend", "", title));
    for (const [value, label, hint] of options) {
      const wrap = element("label", "an-quiz-option");
      const input = element("input");
      input.type = multi ? "checkbox" : "radio";
      input.name = key;
      input.value = value;
      input.addEventListener("change", () => {
        if (multi) answers[key] = [...form.querySelectorAll(`input[name="${key}"]:checked`)].map((i) => i.value);
        else answers[key] = key === "era" ? (value ? value.split("-").map(Number) : null) : value;
      });
      const text = element("span");
      text.append(element("b", "", label));
      if (hint) text.append(element("small", "", hint));
      wrap.append(input, text);
      fieldset.append(wrap);
    }
    return fieldset;
  };
  form.append(group("How do you want to feel?", Object.entries(anMoods).map(([k, m]) => [k, m.label, [...m.tags.slice(0, 3), ...m.genres.slice(0, 1)].join(", ")]), true, "moods"),
    group("How much time?", [["", "Anything"], ["short", "A short series or film", "≤13 episodes"], ["medium", "One or two cours", "14–26 episodes"], ["long", "Something long", "27+ episodes"], ["movie", "Just a film"]], false, "length"),
    group("From when?", [["", "Any era"], ["1960-1999", "Classic", "before 2000"], ["2000-2014", "2000s–early 2010s"], ["2015-2030", "Recent", "2015 on"]], false, "era"),
    group("Finished or ongoing?", [["", "Either"], ["finished", "Finished"], ["ongoing", "Airing now"]], false, "finished"));
  const submit = element("button", "an-button is-primary", "Find something");
  submit.type = "submit";
  form.append(submit);
  const results = element("div", "an-quiz-results");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    results.replaceChildren();
    anAsync(results, async () => {
      const index = await anIndex();
      const exclude = new Set(anEntries().filter((e) => ["completed", "dropped"].includes(anStatusOf(e))).map((e) => Number(e.meta?.id)));
      const picks = anQuiz(index.anime, answers, { exclude }).slice(0, 24);
      animePut("quiz", { id: `q:${Date.now()}`, answers, results: picks.slice(0, 5).map((p) => p.media.id), at: new Date().toISOString() });
      if (!picks.length) return anEmpty("Nothing matches all of that — try fewer moods or a wider era.");
      const grid = element("div", "an-reco-grid");
      for (const pick of picks) {
        const item = element("div", "an-reco");
        item.append(anPosterCard(pick.media), element("small", "an-reco-why", pick.why.join(" · ") || "Matches your filters"));
        grid.append(item);
      }
      return grid;
    });
  });
  page.append(form, results);
  return page;
}

// ---------- roulette ----------

function anRouletteView(route) {
  const page = element("div", "an-roulette");
  page.append(element("h2", "an-page-title", "Roulette"), anNote("A random pick from your plan-to-watch list, or from the database with filters."));
  const params = anParams(route.raw);
  const pool = params.get("pool") || "plan";
  page.append(anChipRow([["plan", "My plan to watch"], ["onhold", "On hold"], ["all", "Whole database"]], pool, (v) => { params.set("pool", v); anSetParams("#anime/discover/roulette", params); }, "Pick from"));
  const out = element("div", "an-roulette-out");
  const box = element("div");
  page.append(box, out);
  anAsync(box, async () => {
    const index = await anIndex();
    const genre = element("select", "an-select");
    genre.setAttribute("aria-label", "Genre");
    for (const g of ["", ...new Set(index.anime.flatMap((m) => m.genres || []))].sort()) { const o = element("option", "", g || "Any genre"); o.value = g; genre.append(o); }
    const length = element("select", "an-select");
    length.setAttribute("aria-label", "Length");
    for (const [v, t] of [["", "Any length"], ["short", "≤13 episodes"], ["movie", "Films"], ["long", "27+ episodes"]]) { const o = element("option", "", t); o.value = v; length.append(o); }
    const spin = () => {
      let list = pool === "all" ? index.anime.filter((m) => m.status !== "NOT_YET_RELEASED" && (m.popularity || 0) > 5000)
        : anEntries().filter((e) => anStatusOf(e) === pool).map((e) => index.byId.get(Number(e.meta?.id))).filter(Boolean);
      if (genre.value) list = list.filter((m) => (m.genres || []).includes(genre.value));
      if (length.value === "short") list = list.filter((m) => m.episodes && m.episodes <= 13);
      if (length.value === "movie") list = list.filter((m) => m.format === "MOVIE");
      if (length.value === "long") list = list.filter((m) => m.episodes > 26);
      if (!list.length) return out.replaceChildren(anEmpty(pool === "all" ? "Nothing matches." : "Nothing on that list matches — add titles or switch to the whole database."));
      const pick = list[Math.floor(Math.random() * list.length)];
      out.replaceChildren(anHero(pick, `1 of ${list.length}`));
    };
    const controls = element("div", "an-filters");
    controls.append(genre, length, anButton("Spin", spin, "an-button is-primary"));
    return controls;
  });
  return page;
}

// ---------- compare ----------

function anCompareView(route) {
  const params = anParams(route.raw);
  const ids = (params.get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, 4);
  const page = element("div", "an-compare");
  page.append(element("h2", "an-page-title", "Compare"), anNote("Up to four titles side by side: AniList data, shared staff and your own ratings."));
  const picker = element("form", "an-filters");
  const input = element("input", "an-input");
  input.placeholder = "Add a title…";
  input.setAttribute("aria-label", "Add a title to compare");
  const suggestions = element("div", "an-suggest");
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const hits = input.value.trim().length > 1 ? await anSearch(input.value, { types: ["anime", "manga"], limit: 6 }).catch(() => []) : [];
      suggestions.replaceChildren(...hits.map((hit) => anButton(hit.name, () => { params.set("ids", [...ids, hit.id].join(",")); anSetParams("#anime/discover/compare", params); }, "an-chip")));
    }, 200);
  });
  picker.addEventListener("submit", (event) => event.preventDefault());
  picker.append(input, suggestions);
  page.append(picker);
  if (!ids.length) { page.append(anEmpty("Search for titles to compare.")); return page; }
  const box = element("div");
  page.append(box);
  anAsync(box, async () => {
    const titles = await Promise.all(ids.map((id) => anLoadTitle(id).catch(() => null)));
    const valid = titles.filter(Boolean);
    const table = element("table", "an-table is-compare");
    const head = element("tr");
    head.append(element("th", "", ""));
    for (const t of valid) {
      const th = element("th");
      th.append(anCover(t.media, "an-cover is-small"), anLink(anHref(t.media), anTitleOf(t.media)), anButton("✕", () => { params.set("ids", ids.filter((x) => x !== t.media.id).join(",")); anSetParams("#anime/discover/compare", params); }, "an-chip"));
      head.append(th);
    }
    table.append(element("thead"), element("tbody"));
    table.tHead.append(head);
    const row = (label, fn) => {
      const tr = element("tr");
      tr.append(element("th", "", label));
      for (const t of valid) tr.append(element("td", "", String(fn(t) ?? "—")));
      table.tBodies[0].append(tr);
    };
    row("Format", (t) => anFormat(t.media));
    row("Year", (t) => t.media.year);
    row("Episodes / chapters", (t) => t.media.episodes || t.media.chapters);
    row("AniList score", (t) => anScore(t.media.score));
    row("Popularity", (t) => (t.media.popularity || 0).toLocaleString());
    row("Genres", (t) => (t.media.genres || []).join(", "));
    row("Studio", (t) => (t.media.studios || []).filter(([, a, main]) => a && main).map(([id]) => anStudioName(id, t)).join(", "));
    row("Director", (t) => t.detail.staff.filter(([, r]) => anRoleGroup(r) === "director").map(([pid]) => t.peopleById.get(pid)?.name).filter(Boolean).join(", "));
    row("Music", (t) => t.detail.staff.filter(([, r]) => /^music$/i.test(r.trim())).map(([pid]) => t.peopleById.get(pid)?.name).filter(Boolean).join(", "));
    row("Your status", (t) => (anEntry(t.media.id) ? anStatusLabels[anStatusOf(anEntry(t.media.id))] : ""));
    row("Your rating", (t) => anEntry(t.media.id)?.rating ? `${anEntry(t.media.id).rating}/10` : "");
    const wrap = element("div", "an-table-wrap");
    wrap.append(table);
    // Shared staff across the compared titles.
    const counts = new Map();
    for (const t of valid) for (const pid of new Set(t.detail.staff.map(([p]) => p))) counts.set(pid, (counts.get(pid) || 0) + 1);
    const shared = [...counts].filter(([, n]) => n > 1);
    const card = anCard("Shared staff");
    const list = element("div", "an-link-list");
    for (const [pid, n] of shared.slice(0, 30)) {
      const person = valid.map((t) => t.peopleById.get(pid)).find(Boolean);
      list.append(anLink(`#anime/person/${pid}`, `${person?.name || pid} (${n})`, "an-link-pill"));
    }
    card.append(shared.length ? list : anEmpty("No staff in common among the listed credits."));
    return [wrap, card];
  });
  return page;
}
