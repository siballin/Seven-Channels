// Live Events visuals for the Signal design (lazy, loaded before live-events.js).
// - Your concert years: a row per year, a cell per month with a dot for each show (shaded by your rating), and the
//   year's shows, spend and average rating.
// - Favorite artists as bars: shows seen, with the average rating.
// - Journal rows as ticket stubs: a date block, the show, and a ten-segment rating meter.
// Pure helpers (liveYearStats, liveTopArtists) are tested in tests/live-viz.test.js.

/** Per year, newest first: { year, shows, months: [[entry…] ×12], spent: { amount, currency } | null, average }. */
function liveYearStats(entries) {
  const years = new Map();
  for (const entry of entries || []) {
    const year = String(entry.date || "").slice(0, 4);
    const month = Number(String(entry.date || "").slice(5, 7)) - 1;
    if (!/^\d{4}$/.test(year) || month < 0 || month > 11) continue;
    if (!years.has(year)) years.set(year, { year, shows: 0, months: Array.from({ length: 12 }, () => []), prices: new Map(), ratings: [] });
    const item = years.get(year);
    item.shows++;
    item.months[month].push(entry);
    if (Number.isFinite(entry.price) && entry.price > 0) {
      const currency = entry.currency || "USD";
      item.prices.set(currency, (item.prices.get(currency) || 0) + entry.price);
    }
    if (Number.isInteger(entry.rating)) item.ratings.push(entry.rating);
  }
  return [...years.values()].sort((a, b) => b.year.localeCompare(a.year)).map(({ prices, ratings, ...item }) => {
    // Spend in the currency used most that year (mixing currencies would add apples to oranges).
    const top = [...prices].sort((a, b) => b[1] - a[1])[0];
    return { ...item, spent: top ? { amount: Math.round(top[1] * 100) / 100, currency: top[0], mixed: prices.size > 1 } : null,
      average: ratings.length ? Math.round(ratings.reduce((sum, value) => sum + value, 0) / ratings.length * 10) / 10 : null };
  });
}

/** Artists by shows seen, then average rating: [{ name, shows, average }]. */
function liveTopArtists(entries, limit = 6) {
  const byArtist = new Map();
  for (const entry of entries || []) {
    const name = entry.artist?.name;
    if (!name) continue;
    const item = byArtist.get(name) || { name, shows: 0, ratings: [] };
    item.shows++;
    if (Number.isInteger(entry.rating)) item.ratings.push(entry.rating);
    byArtist.set(name, item);
  }
  return [...byArtist.values()].map(({ ratings, ...item }) => ({ ...item, average: ratings.length ? Math.round(ratings.reduce((sum, value) => sum + value, 0) / ratings.length * 10) / 10 : null }))
    .sort((a, b) => b.shows - a.shows || (b.average ?? 0) - (a.average ?? 0) || a.name.localeCompare(b.name)).slice(0, limit);
}

if (typeof module !== "undefined" && module.exports) module.exports = { liveYearStats, liveTopArtists };

// ---------- page (browser) ----------

function liveMoneyText(spent) {
  if (!spent) return "";
  try {
    return spent.amount.toLocaleString(undefined, { style: "currency", currency: spent.currency, maximumFractionDigits: 0 });
  } catch {
    return `${Math.round(spent.amount)} ${spent.currency}`;
  }
}

function createLiveYears(entries) {
  const years = liveYearStats(entries);
  if (!years.length) return null;
  const figure = leEl("figure", "lev-years");
  const months = Array.from({ length: 12 }, (_, index) => new Date(2000, index, 1).toLocaleDateString(undefined, { month: "short" }));
  const head = leEl("div", "lev-row is-head");
  head.setAttribute("aria-hidden", "true");
  head.append(leEl("span", "lev-year"), ...months.map((name) => leEl("span", "lev-month-name", name)), leEl("span", "lev-sum"));
  figure.append(head);
  for (const year of years) {
    const row = leEl("div", "lev-row");
    const sum = [`${year.shows} show${year.shows === 1 ? "" : "s"}`, liveMoneyText(year.spent), year.average === null ? "" : `${year.average.toFixed(1)} avg`].filter(Boolean).join(" · ");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `${year.year}: ${sum}`);
    row.append(leEl("strong", "lev-year", year.year));
    year.months.forEach((shows, index) => {
      const cell = leEl("span", `lev-month${shows.length ? " has-shows" : ""}`);
      for (const entry of shows.sort((a, b) => a.date.localeCompare(b.date))) {
        const dot = leLink("", `#live/journal/${encodeURIComponent(entry.id)}`, "lev-dot");
        // Ratings cluster high, so 5/10 and below is the palest shade and 10/10 the darkest.
        dot.style.setProperty("--r", String(Number.isInteger(entry.rating) ? Math.max(.08, Math.min(1, (entry.rating - 5) / 5)) : .4));
        const label = `${entry.artist.name}, ${leDate(entry.date, { month: "short", day: "numeric" })}${entry.venue ? `, ${entry.venue}` : ""}${entry.rating ? `, ${entry.rating}/10` : ""}`;
        dot.title = label;
        dot.setAttribute("aria-label", label);
        dot.style.setProperty("--n",String(row.childElementCount));
        cell.append(dot);
      }
      cell.title = `${months[index]} ${year.year}: ${shows.length} show${shows.length === 1 ? "" : "s"}`;
      row.append(cell);
    });
    row.append(leEl("span", "lev-sum", sum));
    figure.append(row);
  }
  const key = leEl("figcaption", "lev-key");
  key.append(leEl("span", "", "Each dot is a show, darker the higher you rated it:"), leEl("small", "", "5/10"), leEl("i", "lev-key-ramp"), leEl("small", "", "10/10"));
  figure.append(key);
  return figure;
}

function createLiveArtistBars(entries) {
  const artists = liveTopArtists(entries);
  if (!artists.length) return null;
  const max = artists[0].shows;
  const list = leEl("ol", "lev-artists");
  for (const artist of artists) {
    const item = leEl("li");
    const bar = leEl("span", "lev-artist-bar");
    bar.style.setProperty("--v", `${(artist.shows / max) * 100}%`);
    bar.setAttribute("aria-hidden", "true");
    item.append(leEl("strong", "", artist.name), bar, leEl("b", "", String(artist.shows)),
      leEl("small", "", artist.average === null ? "" : `${artist.average.toFixed(1)}/10`));
    item.title = `${artist.name}: ${artist.shows} show${artist.shows === 1 ? "" : "s"}${artist.average === null ? "" : `, average ${artist.average.toFixed(1)}/10`}`;
    list.append(item);
  }
  return list;
}

/** A journal entry as a ticket stub (a link to the entry). */
function createLiveStub(entry) {
  const link = leLink("", `#live/journal/${encodeURIComponent(entry.id)}`, "lev-stub");
  const date = new Date(`${entry.date}T12:00:00`);
  const when = leEl("span", "lev-stub-date");
  when.append(leEl("small", "", date.toLocaleDateString(undefined, { month: "short" })), leEl("b", "", String(date.getDate())), leEl("small", "", String(date.getFullYear())));
  const body = leEl("span", "lev-stub-body");
  body.append(leEl("strong", "", entry.artist.name), leEl("span", "", [entry.venue, entry.city].filter(Boolean).join(", ") || "Venue not set"));
  const extra = [entry.setlist ? `${entry.setlist.songs.length}-song setlist` : "", entry.favorite ? `Favorite: ${entry.favorite}` : "", entry.coords ? "" : "not on map"].filter(Boolean).join(" · ");
  if (extra) body.append(leEl("small", "", extra));
  const side = leEl("span", "lev-stub-side");
  if (entry.rating) {
    const meter = leEl("span", "lev-rating");
    meter.setAttribute("aria-label", `Rated ${entry.rating} out of 10`);
    for (let index = 1; index <= 10; index++) meter.append(leEl("i", index <= entry.rating ? "is-on" : ""));
    side.append(meter, leEl("small", "", `${entry.rating}/10`));
  }
  if (Number.isFinite(entry.price) && entry.price > 0) side.append(leEl("small", "lev-stub-price", liveMoneyText({ amount: entry.price, currency: entry.currency || "USD" })));
  link.append(when, body, side);
  return link;
}

/** Journal rows as stubs; grouped adds a header per year with its stats. */
function createLiveStubList(entries, { grouped = false } = {}) {
  const wrap = leEl("div", "lev-stubs");
  if (!grouped) {
    const list = leEl("ul", "lev-stub-list");
    for (const entry of entries) {
      const item = leEl("li");
      item.append(createLiveStub(entry));
      list.append(item);
    }
    wrap.append(list);
    return wrap;
  }
  for (const year of liveYearStats(entries)) {
    const section = leEl("section", "lev-stub-year");
    const head = leEl("header", "lev-stub-year-head");
    head.append(leEl("h4", "", year.year), leEl("span", "", [`${year.shows} show${year.shows === 1 ? "" : "s"}`, liveMoneyText(year.spent), year.average === null ? "" : `${year.average.toFixed(1)} average`].filter(Boolean).join(" · ")));
    const list = leEl("ul", "lev-stub-list");
    for (const entry of year.months.flat().sort((a, b) => b.date.localeCompare(a.date))) {
      const item = leEl("li");
      item.append(createLiveStub(entry));
      list.append(item);
    }
    section.append(head, list);
    wrap.append(section);
  }
  return wrap;
}
