// Live Events channel (#live): a private planner, concert journal and map, with imported or manually entered setlists.

let liveRoot = null;
const liveUi = { editing: null, draft: null, confirm: "", journalFilter: { year: "all", query: "" }, mapFilter: { year: "all", country: "all" }, message: "", messageError: false };
const livePlanColors = { Interested: "var(--le-c1)", Planning: "var(--le-c2)", "Ticket Purchased": "var(--le-c3)", Attending: "var(--le-c4)", Attended: "var(--le-c5)", Cancelled: "var(--muted)" };

function liveRoute() {
  const [view = "", ...rest] = location.hash.replace(/^#live\/?/, "").split("/");
  const id = rest.length ? decodeURIComponent(rest.join("/")) : "";
  return { view: ["event", "planner", "journal", "map", "settings"].includes(view) ? view : "home", id };
}

function liveRefresh(focusId) {
  if (!liveRoot?.isConnected) return;
  const activeId = focusId || document.activeElement?.id;
  const scroll = window.scrollY;
  const previous = liveRoot;
  const next = createLiveEvents();
  previous.replaceWith(next);
  if (!focusId) window.scrollTo(0, scroll);
  if (activeId) document.getElementById(activeId)?.focus({ preventScroll: !focusId });
}

function liveSetMessage(text, error = false) {
  liveUi.message = text;
  liveUi.messageError = error;
}

// ---------- Building blocks ----------

const leEl = (tag, className, text) => element(tag, className, text);

function leLink(text, href, className = "") {
  const link = leEl("a", className, text);
  link.href = href;
  if (/^https?:/.test(href)) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  return link;
}

function leButton(text, onClick, className = "secondary", id = "") {
  const button = leEl("button", className, text);
  button.type = "button";
  if (id) button.id = id;
  button.addEventListener("click", onClick);
  return button;
}

function lePanel(title, id, className = "") {
  const panel = leEl("section", `le-panel ${className}`.trim());
  const heading = leEl("h3", "", title);
  heading.id = id;
  heading.tabIndex = -1;
  panel.setAttribute("aria-labelledby", id);
  panel.append(heading);
  return panel;
}

function leEmpty(text, action) {
  const box = leEl("div", "le-empty");
  box.append(leEl("p", "", text));
  if (action) box.append(action);
  return box;
}

function leLoading(text) {
  const box = leEl("div", "le-loading");
  box.setAttribute("role", "status");
  box.append(leEl("span", "le-spinner"), leEl("span", "", text));
  return box;
}

function leError(text, retry) {
  const box = leEl("div", "le-error");
  box.setAttribute("role", "alert");
  box.append(leEl("p", "", text));
  if (retry) box.append(leButton("Try again", retry));
  return box;
}

function leField(labelText, control, hint) {
  const field = leEl("div", "field");
  const label = leEl("label", "", labelText);
  label.htmlFor = control.id;
  field.append(label, control);
  if (hint) field.append(leEl("small", "le-hint", hint));
  return field;
}

function leInput(id, value, { type = "text", placeholder = "", list, step } = {}) {
  const input = document.createElement("input");
  input.id = id;
  input.type = type;
  input.value = value ?? "";
  if (placeholder) input.placeholder = placeholder;
  if (list) input.setAttribute("list", list);
  if (step) input.step = step;
  return input;
}

function leSelect(id, options, value) {
  const select = document.createElement("select");
  select.id = id;
  for (const option of options) {
    const [optionValue, label] = Array.isArray(option) ? option : [option, option];
    const node = leEl("option", "", label);
    node.value = optionValue;
    node.selected = optionValue === value;
    select.append(node);
  }
  return select;
}

function leTextarea(id, value, placeholder = "", rows = 3) {
  const area = document.createElement("textarea");
  area.id = id;
  area.value = value ?? "";
  area.placeholder = placeholder;
  area.rows = rows;
  return area;
}

function leImage(src, className, fallback = "♫") {
  const frame = leEl("span", `${className} le-media`);
  frame.dataset.fallback = fallback;
  if (src) {
    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove(), { once: true });
    frame.append(image);
  }
  return frame;
}

function leDate(value, options = { weekday: "short", month: "short", day: "numeric", year: "numeric" }) {
  if (!value) return "Date to be announced";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, options).format(date);
}

function leTime(value) {
  if (!value) return "";
  const [hours, minutes] = value.split(":").map(Number);
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, hours, minutes));
}

function leDaysUntil(date) {
  if (!date) return null;
  return Math.round((new Date(`${date}T00:00:00`) - new Date(`${liveToday()}T00:00:00`)) / 86400000);
}

function leCountdown(date, className = "le-countdown") {
  const days = leDaysUntil(date);
  if (days === null || days < 0) return null;
  const text = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
  const node = leEl("span", className, text);
  node.title = leDate(date);
  return node;
}

function leConfirm(key, label, onConfirm) {
  const armed = liveUi.confirm === key;
  const id = `le-confirm-${key.replace(/[^\w-]/g, "-")}`;
  const button = leButton(armed ? `Confirm ${label.toLowerCase()}` : label, () => {
    if (!armed) {
      liveUi.confirm = key;
      liveRefresh(id);
      return;
    }
    liveUi.confirm = "";
    onConfirm();
  }, "secondary le-danger", id);
  button.addEventListener("blur", () => setTimeout(() => {
    if (button.isConnected && liveUi.confirm === key) {
      liveUi.confirm = "";
      button.textContent = label;
    }
  }, 0));
  return button;
}

// ---------- Shell ----------

function createLiveTabs(active) {
  const nav = leEl("nav", "le-tabs");
  nav.setAttribute("aria-label", "Live Events sections");
  for (const [view, label, href] of [["home", "Dashboard", "#live"], ["planner", "Planner", "#live/planner"],
    ["journal", "Concert journal", "#live/journal"], ["map", "Map", "#live/map"], ["settings", "Settings", "#live/settings"]]) {
    const link = leLink(label, href);
    if (view === active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  return nav;
}

function createLiveEvents() {
  const route = liveRoute();
  const root = leEl("div", "live-events");
  root.append(createLiveTabs(route.view));
  if (liveUi.message) {
    const message = leEl("p", `le-message${liveUi.messageError ? " error" : ""}`, liveUi.message);
    message.id = "le-message";
    message.tabIndex = -1;
    message.setAttribute("role", "status");
    root.append(message);
  }
  const views = { home: createLiveDashboard, event: () => createLiveEvent(route.id), planner: createLivePlanner, journal: () => createLiveJournal(route.id), map: createLiveMap, settings: createLiveSettings };
  root.append(views[route.view]());
  liveRoot = root;
  return root;
}

function lePlanSelect(event, plan) {
  const select = leSelect(`le-plan-${event.id}`, [["", plan ? "Remove from planner" : "Add to planner…"], ...livePlanStatuses.map((status) => [status, status])], plan?.status || "");
  select.setAttribute("aria-label", `Planner status for ${event.name}`);
  select.addEventListener("change", () => {
    if (!select.value) {
      if (plan) liveRemove("plans", plan.id);
      liveSetMessage(`Removed “${event.name}” from your planner.`);
    } else {
      liveUpsert("plans", { ...(plan || { id: liveId("plan") }), event: { ...event, fetchedAt: new Date().toISOString() }, status: select.value });
      liveSetMessage(`“${event.name}” is in your planner as ${select.value}.`);
    }
    liveRefresh(select.id);
  });
  return select;
}

// ---------- Dashboard ----------

function createLiveDashboard() {
  const state = liveGetState();
  const today = liveToday();
  const wrap = leEl("div", "le-stack");
  const upcomingPlans = state.plans.filter((plan) => plan.event.date >= today && !["Cancelled", "Attended"].includes(plan.status)).sort((a, b) => a.event.date.localeCompare(b.event.date));
  const counts = new Map();
  for (const entry of state.journal) counts.set(entry.artist.name, [...(counts.get(entry.artist.name) || []), entry]);
  const favorites = [...counts].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const metrics = leEl("div", "le-metrics");
  for (const [label, value, note] of [["Concerts attended", String(state.journal.length), state.journal.length ? "In your journal" : "Log a show to get started"], ["Upcoming plans", String(upcomingPlans.length), ""], ["Artists logged", String(counts.size), ""], ["Most seen live", favorites[0]?.[0] || "—", favorites[0] ? `${favorites[0][1].length} logged show${favorites[0][1].length === 1 ? "" : "s"}` : ""]]) {
    const tile = leEl("div", "le-metric"); tile.append(leEl("span", "", label), leEl("strong", "", value)); if (note) tile.append(leEl("small", "", note)); metrics.append(tile);
  }
  wrap.append(metrics); const grid = leEl("div", "le-grid");
  const planned = lePanel("Upcoming plans", "le-planned-title", "le-span-2");
  if (upcomingPlans.length) { const list = leEl("ul", "le-simple-list"); for (const plan of upcomingPlans.slice(0, 8)) { const item = leEl("li"); item.append(leLink(plan.event.name, `#live/event/${encodeURIComponent(plan.event.id)}`), leEl("small", "", `${leDate(plan.event.date)} · ${[plan.event.venue.name, plan.event.venue.city].filter(Boolean).join(", ")}`)); list.append(item); } planned.append(list); }
  else planned.append(leEmpty("Your planner is empty.", leLink("Add a planned concert", "#live/planner", "le-text-link")));
  grid.append(planned);
  const years = typeof createLiveYears === "function" ? createLiveYears(state.journal) : null;
  if (years) { const panel = lePanel("Your concert years", "le-years-title", "le-span-2"); panel.append(years); grid.append(panel); }
  const past = lePanel("Concerts you’ve been to", "le-past-title"); const recent = [...state.journal].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  past.append(recent.length ? leJournalList(recent) : leEmpty("Your concert journal is empty.", leLink("Log a concert", "#live/journal", "le-text-link"))); grid.append(past);
  const loved = lePanel("Favorite artists seen live", "le-favorites-title"); const bars = typeof createLiveArtistBars === "function" ? createLiveArtistBars(state.journal) : null;
  if (bars) loved.append(bars); else if (favorites.length) { const list = leEl("ol", "le-simple-list"); for (const [name, entries] of favorites.slice(0, 6)) { const rated = entries.filter((entry) => entry.rating); const item = leEl("li"); item.append(leEl("strong", "", name), leEl("small", "", `${entries.length} show${entries.length === 1 ? "" : "s"}${rated.length ? ` · average ${(rated.reduce((sum, entry) => sum + entry.rating, 0) / rated.length).toFixed(1)}/10` : ""}`)); list.append(item); } loved.append(list); } else loved.append(leEmpty("Artists you see most often appear here once you log shows."));
  grid.append(loved); wrap.append(grid); return wrap;
}

function createLiveEvent(id) {
  const wrap = leEl("div", "le-stack"); const plan = liveGetState().plans.find((item) => item.event.id === id);
  if (!plan) { wrap.append(leEmpty("This show isn’t in your planner.", leLink("Open your planner", "#live/planner", "le-text-link"))); return wrap; }
  const event = plan.event; const head = leEl("section", "le-panel le-event-head"); head.setAttribute("aria-labelledby", "le-event-name"); head.append(leImage(event.image, "le-event-poster"));
  const copy = leEl("div", "le-stack-tight"); const title = leEl("h3", "", event.name); title.id = "le-event-name"; title.tabIndex = -1; copy.append(title, leEl("p", "le-meta", "Your planned event"));
  const when = leEl("p", "le-when", `${leDate(event.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${event.time ? ` · ${leTime(event.time)}` : ""}`); const countdown = leCountdown(event.date); if (countdown && !["Attended", "Cancelled"].includes(plan.status)) when.append(" ", countdown);
  copy.append(when, leEl("p", "le-where", [event.venue.name, event.venue.address, [event.venue.city, event.venue.state].filter(Boolean).join(", "), event.venue.country].filter(Boolean).join(" · "))); head.append(copy); wrap.append(head);
  if (event.attractions?.length) { const lineup = lePanel("Artists", "le-lineup-title"); lineup.append(leEl("p", "", event.attractions.map((artist) => artist.name).join(" · "))); wrap.append(lineup); }
  if (event.venue.coords) { const venue = lePanel("Venue", "le-venue-title"); const mapBox = leEl("div", "le-map le-map-small"); venue.append(mapBox); leRenderMap(mapBox, [{ coords: event.venue.coords, title: event.venue.name, lines: [event.venue.city] }], { zoom: 14 }); venue.append(leEl("p", "le-hint", "Map © OpenStreetMap contributors.")); wrap.append(venue); }
  wrap.append(createLivePlanForm(event, plan)); const setlist = lePanel("Setlist", "le-event-setlist-title"); if (!liveSetlists) liveLoadSetlists().then(() => liveRefresh());
  const entry = liveGetState().journal.find((item) => item.eventId === event.id); const fromSnapshot = liveFindSetlist(event.attractions?.[0]?.mbid, event.date);
  if (entry?.setlist) setlist.append(leSetlistView(entry.setlist)); else if (fromSnapshot) setlist.append(leSetlistView(liveSetlistFromSnapshot(fromSnapshot))); else setlist.append(leEmpty("No setlist for this show yet. Add one in your concert journal."));
  wrap.append(setlist); return wrap;
}

// ---------- Planner ----------

function createLivePlanForm(event, plan) {
  const panel = lePanel("Your plans (private)", `le-plan-form-${event.id}`);
  panel.append(leEl("p", "le-hint", "Only you see this: it’s saved in your browser and your own synced account."));
  const form = leEl("form", "le-form-grid");
  const status = leSelect("le-p-status", livePlanStatuses.map((value) => [value, value]), plan?.status || "Interested");
  const price = leInput("le-p-price", plan?.price ?? "", { type: "number", step: "0.01" });
  const expenses = leInput("le-p-expenses", plan?.expenses ?? "", { type: "number", step: "0.01" });
  const currency = leInput("le-p-currency", plan?.currency || "", { placeholder: "USD" });
  const seat = leInput("le-p-seat", plan?.seat || "", { placeholder: "Section, row, seat" });
  const friends = leInput("le-p-friends", plan?.friends || "", { placeholder: "Who’s going" });
  const travel = leTextarea("le-p-travel", plan?.travel || "", "Flights, trains, parking");
  const hotel = leTextarea("le-p-hotel", plan?.hotel || "", "Where you’re staying");
  const notes = leTextarea("le-p-notes", plan?.notes || "", "Anything else");
  const wide = (field) => { field.classList.add("le-wide"); return field; };
  form.append(leField("Status", status), leField("Ticket price", price), leField("Currency", currency), leField("Estimated trip expenses", expenses), leField("Seat", seat), leField("Friends attending", friends),
    wide(leField("Travel notes", travel)), wide(leField("Hotel notes", hotel)), wide(leField("Notes", notes)));
  const actions = leEl("div", "le-actions le-wide");
  const save = leEl("button", "", plan ? "Save plan" : "Add to planner");
  save.type = "submit";
  actions.append(save);
  if (plan) {
    actions.append(leConfirm(`plan-${plan.id}`, "Remove", () => {
      liveRemove("plans", plan.id);
      liveSetMessage("Removed from your planner.");
      liveRefresh("le-message");
    }));
    const journal = plan.journalId ? liveGetState().journal.find((entry) => entry.id === plan.journalId) : null;
    if (journal) actions.append(leLink("Open journal entry", `#live/journal/${encodeURIComponent(journal.id)}`, "le-text-link"));
    else if (plan.status === "Attended" || (event.date && event.date <= liveToday())) actions.append(leButton("Add to concert journal", () => liveJournalFromEvent(event, plan)));
  }
  form.append(actions);
  form.addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    const number = (input) => (input.value === "" ? null : Number(input.value));
    liveUpsert("plans", { ...(plan || { id: liveId("plan") }), event: { ...event, fetchedAt: plan?.event.fetchedAt && plan?.event.fetchedAt || new Date().toISOString() },
      status: status.value, price: number(price), expenses: number(expenses), currency: currency.value, seat: seat.value, friends: friends.value, travel: travel.value, hotel: hotel.value, notes: notes.value });
    liveSetMessage(plan ? "Plan saved." : `Added “${event.name}” to your planner.`);
    liveRefresh("le-message");
  });
  panel.append(form);
  return panel;
}

function liveJournalFromEvent(event, plan) {
  const id = liveId("show");
  liveUpsert("journal", { id, date: event.date || liveToday(), artist: { name: event.attractions[0]?.name || event.name, mbid: event.attractions[0]?.mbid || "" },
    venue: event.venue.name, city: event.venue.city, country: event.venue.country, tour: event.name !== event.attractions[0]?.name ? event.name : "",
    seat: plan?.seat || "", price: plan?.price ?? null, currency: plan?.currency || "", lineup: event.attractions.slice(1).map((attraction) => attraction.name),
    coords: event.venue.coords, eventId: event.id });
  if (plan) liveUpsert("plans", { ...plan, status: "Attended", journalId: id });
  liveUi.editing = { id };
  liveSetMessage("Added to your concert journal. Fill in your rating, favorite moment and setlist.");
  location.hash = `#live/journal/${encodeURIComponent(id)}`;
}

function createLiveManualEventForm() {
  const panel = lePanel("Add a planned concert", "le-manual-event-title"); const form = leEl("form", "le-form-grid");
  const name = leInput("le-manual-name", "", { placeholder: "Concert or event name" }); const artist = leInput("le-manual-artist", "", { placeholder: "Artist (optional)" }); const date = leInput("le-manual-date", "", { type: "date" }); const venue = leInput("le-manual-venue", "", { placeholder: "Venue (optional)" }); const city = leInput("le-manual-city", "", { placeholder: "City (optional)" });
  form.append(leField("Event", name), leField("Artist", artist), leField("Date", date), leField("Venue", venue), leField("City", city)); const actions = leEl("div", "le-actions le-wide"); const save = leEl("button", "", "Add to planner"); save.type = "submit"; actions.append(save); form.append(actions);
  form.addEventListener("submit", (event) => { event.preventDefault(); const title = name.value.trim(); if (!title || !date.value) { liveSetMessage("Enter an event name and date.", true); liveRefresh("le-message"); return; } const id = liveId("event"); const performer = artist.value.trim();
    liveUpsert("plans", { id: liveId("plan"), status: "Interested", event: { id, name: title, date: date.value, time: "", dateTime: "", timezone: "", status: "", image: "", url: "", attractions: performer ? [{ id: "", name: performer, mbid: "", image: "" }] : [], venue: { id: "", name: venue.value.trim(), city: city.value.trim(), state: "", country: "", countryCode: "", address: "", coords: null }, genre: "" } });
    liveSetMessage(`Added “${title}” to your planner.`); liveRefresh("le-message"); });
  panel.append(form); return panel;
}

function createLivePlanner() {
  const state = liveGetState();
  const wrap = leEl("div", "le-stack");
  const panel = lePanel("Event planner", "le-planner-title");
  if (!state.plans.length) {
    panel.append(leEmpty("Your planner is empty. Add a concert you’re planning to attend."));
    wrap.append(createLiveManualEventForm(), panel);
    return wrap;
  }
  const today = liveToday();
  const upcoming = state.plans.filter((plan) => !["Cancelled", "Attended"].includes(plan.status) && (!plan.event.date || plan.event.date >= today));
  const spend = upcoming.reduce((sum, plan) => sum + (plan.price || 0) + (plan.expenses || 0), 0);
  const currencies = [...new Set(upcoming.map((plan) => plan.currency).filter(Boolean))];
  panel.append(leEl("p", "le-hint", `${upcoming.length} upcoming${spend ? ` · about ${spend.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${currencies.length === 1 ? currencies[0] : ""} planned on tickets and travel${currencies.length > 1 ? " (mixed currencies)" : ""}` : ""}.`));
  for (const status of livePlanStatuses) {
    const plans = state.plans.filter((plan) => plan.status === status).sort((a, b) => (a.event.date || "9999").localeCompare(b.event.date || "9999"));
    if (!plans.length) continue;
    const group = leEl("section", "le-plan-group");
    group.style.setProperty("--le-plan", livePlanColors[status]);
    const heading = leEl("h4", "", `${status} (${plans.length})`);
    group.append(heading);
    for (const plan of plans) {
      const row = leEl("article", "le-plan");
      row.append(leImage(plan.event.image, "le-plan-poster"));
      const copy = leEl("div", "le-stack-tight");
      copy.append(leLink(plan.event.name, `#live/event/${encodeURIComponent(plan.event.id)}`, "le-event-title"));
      const when = leEl("p", "le-when", `${leDate(plan.event.date)} · ${plan.event.venue.name}, ${plan.event.venue.city}`);
      const countdown = plan.status !== "Attended" && plan.status !== "Cancelled" ? leCountdown(plan.event.date) : null;
      if (countdown) when.append(" ", countdown);
      copy.append(when);
      const extras = [plan.seat && `Seat ${plan.seat}`, plan.price !== null && `Ticket ${plan.price}${plan.currency ? ` ${plan.currency}` : ""}`, plan.expenses !== null && `Trip ~${plan.expenses}${plan.currency ? ` ${plan.currency}` : ""}`, plan.friends && `With ${plan.friends}`].filter(Boolean).join(" · ");
      if (extras) copy.append(leEl("p", "le-hint", extras));
      row.append(copy, lePlanSelect(plan.event, plan));
      group.append(row);
    }
    panel.append(group);
  }
  wrap.append(createLiveManualEventForm(), panel);
  return wrap;
}

// ---------- Journal ----------

function leJournalList(entries, { grouped = false } = {}) {
  // Ticket stubs (live-viz.js); the plain list is the fallback.
  if (typeof createLiveStubList === "function") return createLiveStubList(entries, { grouped });
  const list = leEl("ul", "le-journal-list");
  for (const entry of entries) {
    const item = leEl("li");
    const link = leLink("", `#live/journal/${encodeURIComponent(entry.id)}`, "le-journal-item");
    link.append(leEl("strong", "", entry.artist.name), leEl("span", "", `${leDate(entry.date)} · ${[entry.venue, entry.city].filter(Boolean).join(", ")}`),
      leEl("small", "", [entry.rating ? `${entry.rating}/10` : "", entry.setlist ? `${entry.setlist.songs.length}-song setlist` : "", entry.coords ? "" : "not on map"].filter(Boolean).join(" · ")));
    item.append(link);
    list.append(item);
  }
  return list;
}

function createLiveJournal(id) {
  const state = liveGetState();
  const wrap = leEl("div", "le-stack");
  if (id === "new" || liveUi.editing?.id === id || (id && !state.journal.some((entry) => entry.id === id) && id !== "new")) {
    if (id && id !== "new" && !state.journal.some((entry) => entry.id === id)) {
      wrap.append(leEmpty("This journal entry doesn’t exist (it may have been deleted).", leLink("Your journal", "#live/journal", "le-text-link")));
      return wrap;
    }
    wrap.append(createLiveJournalForm(id === "new" ? null : state.journal.find((entry) => entry.id === id)));
    return wrap;
  }
  if (id) {
    wrap.append(createLiveJournalEntry(state.journal.find((entry) => entry.id === id)));
    return wrap;
  }
  const panel = lePanel("Concert journal", "le-journal-title");
  const filters = liveUi.journalFilter;
  const years = [...new Set(state.journal.map((entry) => entry.date.slice(0, 4)))].sort().reverse();
  const head = leEl("div", "le-panel-head");
  const toolbar = leEl("div", "le-filters");
  const search = leInput("le-j-search", filters.query, { type: "search", placeholder: "Artist, venue, city, song" });
  const year = leSelect("le-j-year", [["all", "All years"], ...years.map((value) => [value, value])], filters.year);
  toolbar.append(leField("Search", search), leField("Year", year));
  head.append(toolbar, leLink("Log a concert", "#live/journal/new", "le-button"));
  const count = leEl("p", "le-count");
  count.setAttribute("aria-live", "polite");
  const results = leEl("div");
  const render = () => {
    const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = state.journal.filter((entry) => (filters.year === "all" || entry.date.startsWith(filters.year))
      && words.every((word) => `${entry.artist.name} ${entry.venue} ${entry.city} ${entry.country} ${entry.tour} ${entry.lineup.join(" ")} ${entry.setlist?.songs.map((song) => song.name).join(" ") || ""} ${entry.notes}`.toLowerCase().includes(word)))
      .sort((a, b) => b.date.localeCompare(a.date));
    count.textContent = `${rows.length} of ${state.journal.length} concert${state.journal.length === 1 ? "" : "s"}`;
    results.replaceChildren(rows.length ? leJournalList(rows, { grouped: true }) : leEmpty(state.journal.length ? "No concerts match." : "Log the shows you’ve been to: who, where, your seat, rating, favorite moment, photos and the setlist."));
  };
  search.addEventListener("input", () => { filters.query = search.value; render(); });
  year.addEventListener("change", () => { filters.year = year.value; render(); });
  render();
  panel.append(head, count, results);
  wrap.append(panel);
  return wrap;
}

function createLiveJournalEntry(entry) {
  const panel = lePanel(`${entry.artist.name} · ${leDate(entry.date)}`, "le-entry-title", "le-entry");
  const meta = leEl("p", "le-meta");
  meta.append(leSourceBadge("Your entry"), ` ${[entry.venue, entry.city, entry.country].filter(Boolean).join(", ")}`);
  panel.append(meta);
  const facts = leEl("dl", "le-facts");
  for (const [label, value] of [["Tour", entry.tour], ["Seat", entry.seat], ["Ticket", entry.price !== null ? `${entry.price}${entry.currency ? ` ${entry.currency}` : ""}` : ""], ["Rating", entry.rating ? `${entry.rating}/10` : ""],
    ["Favorite performance", entry.favorite], ["Also on the bill", entry.lineup.join(", ")]]) {
    if (!value) continue;
    facts.append(leEl("dt", "", label), leEl("dd", "", value));
  }
  panel.append(facts);
  if (entry.notes) panel.append(leEl("p", "le-notes", entry.notes));
  if (entry.photos.length) {
    const photos = leEl("div", "le-photos");
    entry.photos.forEach((url, index) => {
      const link = leLink("", url, "le-photo");
      const image = document.createElement("img");
      image.src = url;
      image.alt = `Photo ${index + 1} from ${entry.artist.name}`;
      image.loading = "lazy";
      image.addEventListener("error", () => image.replaceWith(leEl("span", "", `Photo link ${index + 1} ↗`)), { once: true });
      link.append(image);
      photos.append(link);
    });
    panel.append(photos);
  }
  if (entry.setlist) {
    panel.append(leEl("h4", "", "Setlist"), leSetlistView(entry.setlist));
  }
  if (entry.coords) {
    const map = leEl("div", "le-map le-map-small");
    panel.append(map);
    leRenderMap(map, [{ coords: entry.coords, title: entry.venue || entry.city, lines: [entry.artist.name] }], { zoom: 13 });
    panel.append(leEl("p", "le-hint", `Location from OpenStreetMap. Map © OpenStreetMap contributors.`));
  }
  const actions = leEl("div", "le-actions");
  actions.append(leButton("Edit", () => { liveUi.editing = { id: entry.id }; liveRefresh("le-j-date"); }, "", "le-edit-entry"), leLink("All concerts", "#live/journal", "le-text-link"));
  if (entry.eventId) actions.append(leLink("Event page", `#live/event/${encodeURIComponent(entry.eventId)}`, "le-text-link"));
  actions.append(leConfirm(`entry-${entry.id}`, "Delete", () => {
    liveRemove("journal", entry.id);
    liveSetMessage("Journal entry deleted.");
    location.hash = "#live/journal";
  }));
  panel.append(actions);
  return panel;
}

function createLiveJournalForm(entry) {
  const draft = entry || {};
  const panel = lePanel(entry ? "Edit concert" : "Log a concert", "le-journal-form-title");
  const form = leEl("form", "le-form-grid");
  form.noValidate = true;
  const follows = liveGetState().follows;
  const date = leInput("le-j-date", draft.date || liveToday(), { type: "date" });
  const artist = leInput("le-j-artist", draft.artist?.name || "", { list: "le-j-artists", placeholder: "Who you saw" });
  const venue = leInput("le-j-venue", draft.venue || "");
  const city = leInput("le-j-city", draft.city || "");
  const country = leInput("le-j-country", draft.country || "");
  const tour = leInput("le-j-tour", draft.tour || "");
  const seat = leInput("le-j-seat", draft.seat || "");
  const price = leInput("le-j-price", draft.price ?? "", { type: "number", step: "0.01" });
  const currency = leInput("le-j-currency", draft.currency || "", { placeholder: "USD" });
  const rating = leSelect("le-j-rating", [["", "Not rated"], ...Array.from({ length: 10 }, (_, index) => [String(index + 1), `${index + 1} / 10`])], draft.rating ? String(draft.rating) : "");
  const favorite = leInput("le-j-favorite", draft.favorite || "", { placeholder: "Best song or moment" });
  const lineup = leInput("le-j-lineup", (draft.lineup || []).join(", "), { placeholder: "Openers, guests (comma-separated)" });
  const photos = leTextarea("le-j-photos", (draft.photos || []).join("\n"), "One photo or album link per line (e.g. Google Photos, Instagram)", 2);
  const notes = leTextarea("le-j-notes", draft.notes || "", "How it was");
  const setlistText = leTextarea("le-j-setlist", liveSetlistText(draft.setlist?.songs), "One song per line. Type “Encore” on its own line before encore songs.", 8);
  const artistList = document.createElement("datalist");
  artistList.id = "le-j-artists";
  for (const follow of follows) {
    const option = document.createElement("option");
    option.value = follow.name;
    artistList.append(option);
  }
  const wide = (field) => { field.classList.add("le-wide"); return field; };
  form.append(leField("Date", date), leField("Artist", artist), leField("Venue", venue), leField("City", city), leField("Country", country), leField("Tour", tour), leField("Seat or section", seat),
    leField("Ticket price", price), leField("Currency", currency), leField("Your rating", rating), leField("Favorite performance", favorite), wide(leField("Other artists on the bill", lineup)),
    wide(leField("Photos", photos, "Links only; photos stay wherever you host them.")), wide(leField("Notes", notes)), artistList);
  // Setlist with optional setlist.fm import
  let setlistSource = draft.setlist?.source === "setlist.fm" ? { ...draft.setlist } : null;
  const setlistField = wide(leField("Setlist", setlistText));
  const setlistNote = leEl("p", "le-hint");
  const updateNote = () => {
    setlistNote.replaceChildren();
    if (setlistSource) setlistNote.append("Imported from ", leLink("setlist.fm", setlistSource.url || "https://www.setlist.fm/"), ". Edits you make are kept and marked as yours.");
    else setlistNote.append("Entered by you.");
  };
  updateNote();
  setlistField.append(setlistNote, leButton("Find this show on setlist.fm", async () => {
    await liveLoadSetlists();
    const follow = follows.find((item) => item.name.toLowerCase() === artist.value.trim().toLowerCase() && item.mbid);
    const found = liveFindSetlist(draft.artist?.mbid || follow?.mbid, date.value);
    if (!found) {
      setlistNote.textContent = follow?.mbid || draft.artist?.mbid ? "No setlist.fm setlist for that artist and date in the daily snapshot." : "setlist.fm lookups need a followed artist with a MusicBrainz ID that’s in the setlist snapshot.";
      return;
    }
    const imported = liveSetlistFromSnapshot(found);
    setlistText.value = liveSetlistText(imported.songs);
    setlistSource = imported;
    if (!tour.value && imported.tour) tour.value = imported.tour;
    updateNote();
  }, "secondary", "le-j-find-setlist"));
  form.append(setlistField);
  // Location: an OpenStreetMap lookup you choose.
  let coords = draft.coords || null;
  const locationField = leEl("div", "field le-wide");
  locationField.append(leEl("span", "le-label", "Map location"));
  const locationText = leEl("p", "le-hint");
  const results = leEl("ul", "le-simple-list");
  const showLocation = () => {
    locationText.textContent = coords ? `${coords.label || "Pinned"} (from OpenStreetMap)` : "Not on the map yet.";
  };
  showLocation();
  locationField.append(locationText, leButton("Look up venue on OpenStreetMap", async () => {
    results.replaceChildren(leLoading("Searching OpenStreetMap…"));
    try {
      const rows = await liveGeocode([venue.value, city.value, country.value].filter(Boolean).join(", "));
      results.replaceChildren();
      if (!rows.length) results.append(leEl("li", "le-hint", "No places found. Check the venue and city spelling."));
      for (const row of rows) {
        const item = leEl("li");
        item.append(leEl("span", "", row.label), leButton("Use this", () => {
          coords = { lat: row.lat, lon: row.lon, source: "openstreetmap", label: row.label };
          if (!city.value && row.city) city.value = row.city;
          if (!country.value && row.country) country.value = row.country;
          results.replaceChildren();
          showLocation();
        }));
        results.append(item);
      }
    } catch (error) {
      results.replaceChildren(leEl("li", "le-error", error.message));
    }
  }, "secondary", "le-j-geocode"), leButton("Remove location", () => { coords = null; showLocation(); }, "secondary"), results,
  leEl("small", "le-hint", "Search results © OpenStreetMap contributors. Nothing is pinned unless you pick a result."));
  form.append(locationField);
  const error = leEl("p", "le-message error le-wide");
  error.setAttribute("role", "alert");
  const actions = leEl("div", "le-actions le-wide");
  const save = leEl("button", "", entry ? "Save" : "Add to journal");
  save.type = "submit";
  actions.append(save, leButton("Cancel", () => {
    liveUi.editing = null;
    if (entry) liveRefresh("le-entry-title");
    else location.hash = "#live/journal";
  }));
  form.append(error, actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const problem = !liveDate(date.value) ? [date, "Pick the date of the show."] : !artist.value.trim() ? [artist, "Who did you see?"] : null;
    if (problem) {
      error.textContent = problem[1];
      problem[0].setAttribute("aria-invalid", "true");
      problem[0].focus();
      return;
    }
    const songs = liveParseSetlist(setlistText.value);
    let setlist = null;
    if (songs.length) {
      const changed = setlistSource && liveSetlistText(songs) !== liveSetlistText(setlistSource.songs);
      setlist = setlistSource ? { ...setlistSource, songs, edited: Boolean(changed || setlistSource.edited) } : { songs, source: "manual" };
    }
    const follow = follows.find((item) => item.name.toLowerCase() === artist.value.trim().toLowerCase());
    const id = entry?.id || liveId("show");
    liveUpsert("journal", { ...(entry || {}), id, date: date.value,
      artist: { name: artist.value.trim(), mbid: entry?.artist.name === artist.value.trim() ? entry.artist.mbid : follow?.mbid || "", tmId: entry?.artist.name === artist.value.trim() ? entry.artist.tmId : follow?.tmId || "" },
      venue: venue.value, city: city.value, country: country.value, tour: tour.value, seat: seat.value, price: price.value === "" ? null : Number(price.value), currency: currency.value,
      rating: rating.value ? Number(rating.value) : null, favorite: favorite.value, lineup: lineup.value.split(",").map((name) => name.trim()).filter(Boolean),
      photos: photos.value.split(/\s+/).filter(Boolean), notes: notes.value, setlist, coords });
    liveUi.editing = null;
    liveSetMessage(entry ? "Saved." : "Concert added to your journal.");
    if (location.hash === `#live/journal/${encodeURIComponent(id)}`) liveRefresh("le-message");
    else location.hash = `#live/journal/${encodeURIComponent(id)}`;
  });
  panel.append(form);
  return panel;
}

// ---------- Map ----------

let liveLeafletPromise = null;

function liveLoadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (!liveLeafletPromise) {
    liveLeafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
      document.head.append(css);
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
      script.onload = () => (window.L?.map ? resolve(window.L) : reject(new Error("The map library didn’t load.")));
      script.onerror = () => reject(new Error("The map couldn’t load. Check your connection."));
      document.head.append(script);
    }).catch((error) => {
      liveLeafletPromise = null;
      throw error;
    });
  }
  return liveLeafletPromise;
}

// points: [{ coords, title, lines: [], href }]
function leRenderMap(container, points, { zoom = 4 } = {}) {
  container.setAttribute("role", "region");
  container.setAttribute("aria-label", "Map");
  container.append(leLoading("Loading map…"));
  liveLoadLeaflet().then((L) => {
    if (!container.isConnected) return;
    container.replaceChildren();
    const map = L.map(container, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors" }).addTo(map);
    const bounds = [];
    for (const point of points) {
      const marker = L.marker([point.coords.lat, point.coords.lon], { title: point.title, alt: point.title }).addTo(map);
      const popup = leEl("div", "le-popup");
      popup.append(leEl("strong", "", point.title));
      for (const line of point.lines) {
        if (line && typeof line === "object") popup.append(leLink(line.text, line.href));
        else if (line) popup.append(leEl("span", "", line));
      }
      marker.bindPopup(popup);
      bounds.push([point.coords.lat, point.coords.lon]);
    }
    if (bounds.length === 1) map.setView(bounds[0], zoom);
    else if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
    else map.setView([20, 0], 2);
    container.leafletMap = map;
  }).catch((error) => {
    container.replaceChildren(leError(error.message));
  });
}

function createLiveMap() {
  const state = liveGetState();
  const filters = liveUi.mapFilter;
  const wrap = leEl("div", "le-stack");
  const panel = lePanel("Where you’ve seen shows", "le-map-title");
  const years = [...new Set(state.journal.map((entry) => entry.date.slice(0, 4)))].sort().reverse();
  const countries = [...new Set(state.journal.map((entry) => entry.country).filter(Boolean))].sort();
  const toolbar = leEl("div", "le-filters");
  const year = leSelect("le-map-year", [["all", "All years"], ...years.map((value) => [value, value])], filters.year);
  const country = leSelect("le-map-country", [["all", "All countries"], ...countries.map((value) => [value, value])], filters.country);
  year.addEventListener("change", () => { filters.year = year.value; liveRefresh(year.id); });
  country.addEventListener("change", () => { filters.country = country.value; liveRefresh(country.id); });
  toolbar.append(leField("Year", year), leField("Country", country));
  panel.append(toolbar);
  const entries = state.journal.filter((entry) => (filters.year === "all" || entry.date.startsWith(filters.year)) && (filters.country === "all" || entry.country === filters.country));
  const located = entries.filter((entry) => entry.coords);
  const groups = new Map();
  for (const entry of located) {
    const key = `${entry.coords.lat.toFixed(4)},${entry.coords.lon.toFixed(4)}`;
    groups.set(key, [...(groups.get(key) || []), entry]);
  }
  const points = [...groups.values()].map((list) => ({
    coords: list[0].coords, title: list[0].venue || list[0].city || "Concert",
    lines: list.sort((a, b) => b.date.localeCompare(a.date)).map((entry) => ({ text: `${entry.artist.name} · ${leDate(entry.date, { month: "short", day: "numeric", year: "numeric" })}${entry.rating ? ` · ${entry.rating}/10` : ""}`, href: `#live/journal/${encodeURIComponent(entry.id)}` }))
  }));
  panel.append(leEl("p", "le-count", `${located.length} of ${entries.length} concert${entries.length === 1 ? "" : "s"} mapped at ${groups.size} place${groups.size === 1 ? "" : "s"}`));
  if (!state.journal.length) {
    panel.append(leEmpty("Log concerts in your journal and give them a location to see them here."));
  } else {
    const map = leEl("div", "le-map");
    panel.append(map);
    leRenderMap(map, points);
    panel.append(leEl("p", "le-hint", "Map © OpenStreetMap contributors. Pins use locations you added with OpenStreetMap; concerts without a location aren’t mapped."));
    const list = leEl("details", "le-details");
    list.append(leEl("summary", "", "Places as a list"));
    const ul = leEl("ul", "le-simple-list");
    for (const point of points) {
      const item = leEl("li");
      item.append(leEl("strong", "", point.title));
      for (const line of point.lines) item.append(leLink(line.text, line.href));
      ul.append(item);
    }
    list.append(ul);
    panel.append(list);
    const missing = entries.filter((entry) => !entry.coords);
    if (missing.length) panel.append(leEl("p", "le-hint", `${missing.length} concert${missing.length === 1 ? " has" : "s have"} no location. Open ${missing.length === 1 ? "it" : "them"} in the journal and use “Look up venue on OpenStreetMap”.`));
  }
  wrap.append(panel);
  return wrap;
}

// ---------- Settings ----------

function createLiveSettings() {
  const wrap = leEl("div", "le-stack");
  const sources = lePanel("Data sources", "le-sources-title");
  const list = leEl("ul", "le-simple-list");
  for (const [name, text] of [["setlist.fm", "Daily setlist snapshots for artists in the configured source list."],
    ["OpenStreetMap", "Map tiles and venue/city lookups. Coordinates are never guessed."],
    ["You", "Your planner, journal, ratings, notes, photos and manual setlists."]]) {
    const item = leEl("li");
    item.append(leEl("strong", "", name), leEl("small", "", text));
    list.append(item);
  }
  sources.append(list);
  if (!liveSetlists) liveLoadSetlists().then(() => { if (liveRoute().view === "settings") liveRefresh(); });
  else sources.append(leEl("p", "le-hint", liveSetlists.status === "no-key" ? "setlist.fm: no API key is configured for the daily build yet." : liveSetlists.status === "no-artists" ? "setlist.fm: the key is set, but no artists are listed in scripts/live_events_artists.json." : liveSetlists.generatedAt ? `setlist.fm snapshot updated ${leDate(liveSetlists.generatedAt)}${liveSetlists.status === "partial" ? " (some artists failed; their last setlists are kept)" : ""}.` : "setlist.fm snapshot not built yet."));
  wrap.append(sources);
  return wrap;
}
