// K-pop hub: artist directory, group and idol profiles, agencies, family trees and survival shows.
// Profiles combine the idol directory (Wikidata, Wikipedia, Commons, Kpop Wiki photos; your edits on top), the shared
// music database (MusicBrainz discographies and credits), Wikipedia records and YouTube statistics.

// Generations are informal fan/industry shorthand; the page says so wherever it uses them.
const kpGenerations = [["1", "1st gen", 1990, 2002], ["2", "2nd gen", 2003, 2011], ["3", "3rd gen", 2012, 2017], ["4", "4th gen", 2018, 2022], ["5", "5th gen", 2023, 2100]];

function kpGeneration(debut) {
  const year = Number(String(debut || "").slice(0, 4));
  if (!year) return null;
  return kpGenerations.find(([, , from, to]) => year >= from && year <= to) || null;
}

/** Artist kinds as the directory distinguishes them (not every artist is labelled K-pop). */
function kpKind(entity, groupRecord) {
  if (entity.t === "group") {
    if (entity.x) return "Disbanded group";
    if (groupRecord?.parents?.length) return "Sub-unit";
    const country = (entity.c || groupRecord?.country || []);
    if (country.length && !country.includes("South Korea")) return "International group";
    return "Group";
  }
  if (entity.t === "idol") return "Group member";
  const occ = (entity.occ || []).join(" ").toLowerCase();
  if (/rapper|hip hop/.test(occ)) return "Hip-hop / rapper";
  if (/r&b|rhythm and blues/.test(occ)) return "R&B artist";
  return "Soloist";
}

// ---------- directory ----------

const kpPopularGroups = ["BTS","BLACKPINK","TWICE","Stray Kids","SEVENTEEN","NewJeans","TOMORROW X TOGETHER","ENHYPEN","aespa","IVE","LE SSERAFIM","Red Velvet","ITZY","EXO","NCT 127","NCT DREAM","GOT7","ATEEZ","i-dle","Girls' Generation","SHINee","BIGBANG","MONSTA X","MAMAMOO","BABYMONSTER","ILLIT","KISS OF LIFE","RIIZE","BOYNEXTDOOR","ZEROBASEONE","NMIXX","TREASURE","THE BOYZ","PLAVE","P1Harmony","TWS","fromis_9","Dreamcatcher","Kep1er","tripleS","BTOB","DAY6","SF9","CRAVITY","ONEUS","Apink","Super Junior","2PM","WJSN","VIVIZ","FIFTY FIFTY","Xdinary Heroes","CIX","ONF","WayV","KARD","VIXX","ASTRO","B.A.P","INFINITE","B1A4","NU'EST","LOONA","ARTMS","MEOVV","Hearts2Hearts","KickFlip","82MAJOR","QWER"]
  .map((name, index) => [name.toLocaleLowerCase(), index]);
const kpPopularGroupRank = new Map(kpPopularGroups);
const kpDirectoryState = { q: "", kind: "", gen: "", from: "", to: "", country: "", agency: "", status: "", members: "", view: "grid", sort: "name", shown: 60 };

async function kpDirectoryView(body) {
  body.replaceChildren(kpHeader("Artists", [["K-pop", "#kpop"], ["Artists"]], { sub: "Groups, members, soloists and K-pop-adjacent artists from Wikidata, with discographies from MusicBrainz." }), kpSkeleton(400));
  const [index, directory] = await Promise.all([mcIndex().catch(() => null), kpDirectory()]);
  const entities = index ? index.list.filter((entity) => ["group", "idol", "soloist"].includes(entity.t))
    : directory.list.map((row) => ({ id: row.id, t: row.kind, n: row.n, ko: row.k, aka: row.a, img: row.p, d: row.d, x: row.x, m: row.m, ag: row.ag, g: row.g, b: row.b }));
  const groupRecords = directory.groupRecords;
  const rows = entities.map((entity) => {
    const debut = entity.d || (entity.t !== "group" ? (directory.people.get(entity.id)?.d || "") : "");
    return { ...entity, kind: kpKind(entity, groupRecords[entity.id]), gen: kpGeneration(entity.t === "group" ? entity.d : ""),
      country: entity.t === "group" ? (entity.c || groupRecords[entity.id]?.country || []) : (entity.nat || []), debutYear: Number(String(debut).slice(0, 4)) || null };
  });
  const agencies = [...new Set(rows.flatMap((row) => row.ag || []))].sort();
  const countries = [...new Set(rows.flatMap((row) => row.country || []))].sort();
  const controls = element("div", "kp-controls");
  const field = (label, input) => { const wrap = element("label", "kp-field", label); wrap.append(input); return wrap; };
  const text = element("input");
  text.type = "search";
  text.placeholder = "Name, Korean name or alias";
  text.value = kpDirectoryState.q;
  const select = (options, value) => {
    const node = element("select");
    for (const [v, t] of options) {
      const option = element("option", "", t);
      option.value = v;
      node.append(option);
    }
    node.value = value;
    return node;
  };
  const kind = select([["", "Everyone"], ["group", "Groups"], ["Sub-unit", "Sub-units"], ["Disbanded group", "Disbanded groups"], ["International group", "International / K-pop-adjacent"],
    ["idol", "Group members"], ["former", "Former members"], ["soloist", "Soloists"], ["Hip-hop / rapper", "Hip-hop"], ["R&B artist", "R&B"]], kpDirectoryState.kind);
  const gen = select([["", "Any generation"], ...kpGenerations.map(([id, label]) => [id, label])], kpDirectoryState.gen);
  const from = element("input");
  from.type = "number";
  from.placeholder = "From";
  from.min = "1990";
  from.max = "2100";
  from.value = kpDirectoryState.from;
  const to = element("input");
  to.type = "number";
  to.placeholder = "To";
  to.value = kpDirectoryState.to;
  const country = select([["", "Any country"], ...countries.map((c) => [c, c])], kpDirectoryState.country);
  const agency = select([["", "Any agency"], ...agencies.map((a) => [a, a])], kpDirectoryState.agency);
  const status = select([["", "Active or not"], ["active", "Active"], ["inactive", "Disbanded / former"]], kpDirectoryState.status);
  const members = select([["", "Any size"], ["1-3", "1–3 members"], ["4-6", "4–6"], ["7-9", "7–9"], ["10-99", "10+"]], kpDirectoryState.members);
  const sort = select([["name", "Name"], ["popularity", "Popular groups"], ["debut-new", "Newest debut"], ["debut-old", "Oldest debut"], ["releases", "Most releases"]], kpDirectoryState.sort);
  controls.append(field("Search", text), field("Type", kind), field("Generation (informal)", gen), field("Debut from", from), field("to", to), field("Country / nationality", country),
    field("Agency", agency), field("Status", status), field("Members", members), field("Sort", sort));
  const viewSeg = kpSeg([["grid", "Grid"], ["compact", "Compact"], ["table", "Table"]], kpDirectoryState.view, (value) => { kpDirectoryState.view = value; draw(); }, "Directory view");
  const count = element("p", "kp-count");
  count.setAttribute("aria-live", "polite");
  const results = element("div", "kp-directory");
  const more = element("button", "kp-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { kpDirectoryState.shown += 60; draw(); });
  const favs = new Set(kpopGetState().favorites.map((item) => item.id));
  const formerIds = new Set(Object.values(groupRecords).flatMap((group) => (group.members || []).filter((member) => member.end).map((member) => member.id)));
  const currentIds = new Set(Object.values(groupRecords).flatMap((group) => (group.members || []).filter((member) => !member.end).map((member) => member.id)));
  const draw = () => {
    Object.assign(kpDirectoryState, { q: text.value, kind: kind.value, gen: gen.value, from: from.value, to: to.value, country: country.value, agency: agency.value, status: status.value, members: members.value, sort: sort.value });
    const q = text.value.trim();
    let list = rows.filter((row) => {
      if (kind.value === "group" && row.t !== "group") return false;
      if (kind.value === "idol" && row.t !== "idol") return false;
      if (kind.value === "former" && !(formerIds.has(row.id) && !currentIds.has(row.id))) return false;
      if (kind.value === "soloist" && row.t !== "soloist") return false;
      if (["Sub-unit", "Disbanded group", "International group", "Hip-hop / rapper", "R&B artist"].includes(kind.value) && row.kind !== kind.value) return false;
      if (gen.value && row.gen?.[0] !== gen.value) return false;
      const year = row.t === "group" ? Number(String(row.d || "").slice(0, 4)) : row.debutYear;
      if (from.value && !(year >= Number(from.value))) return false;
      if (to.value && !(year <= Number(to.value))) return false;
      if (country.value && !(row.country || []).includes(country.value)) return false;
      if (agency.value && !(row.ag || []).includes(agency.value)) return false;
      if (status.value === "active" && (row.x || (row.t === "idol" && !currentIds.has(row.id)))) return false;
      if (status.value === "inactive" && !(row.x || (row.t === "idol" && formerIds.has(row.id) && !currentIds.has(row.id)))) return false;
      if (members.value) {
        const [lo, hi] = members.value.split("-").map(Number);
        if (row.t !== "group" || !(row.m >= lo && row.m <= hi)) return false;
      }
      return true;
    });
    if (q) list = mcRank(list, q, { limit: 2000 }).map((hit) => hit.record);
    else list.sort((a, b) => sort.value === "popularity" ? ((a.t === "group" ? kpPopularGroupRank.get(a.n.toLocaleLowerCase()) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER) - (b.t === "group" ? kpPopularGroupRank.get(b.n.toLocaleLowerCase()) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER)) || a.n.localeCompare(b.n)
      : sort.value === "debut-new" ? String(b.d || "").localeCompare(String(a.d || "")) : sort.value === "debut-old" ? String(a.d || "9999").localeCompare(String(b.d || "9999"))
      : sort.value === "releases" ? (b.rg || 0) - (a.rg || 0) : a.n.localeCompare(b.n));
    count.textContent = `${list.length.toLocaleString()} artist${list.length === 1 ? "" : "s"}`;
    results.className = `kp-directory is-${kpDirectoryState.view}`;
    results.replaceChildren();
    const visible = list.slice(0, kpDirectoryState.shown);
    if (kpDirectoryState.view === "table") {
      const wrap = element("div", "kp-table-wrap");
      const table = element("table", "kp-table");
      const head = element("tr");
      for (const label of ["Artist", "Korean", "Type", "Debut", "Agency", "Members", "Releases", "Status"]) head.append(element("th", "", label));
      table.append(head);
      for (const row of visible) {
        const tr = element("tr");
        const name = element("td", "kp-td-name");
        name.append(kpPortrait(row.img, row.n, "xs"), kpLink(`#kpop/artist/${row.id}`, row.n));
        tr.append(name, element("td", "", row.ko || ""), element("td", "", row.kind), element("td", "", kpDate(row.d || row.b && "" || "")), element("td", "", (row.ag || []).join(", ")),
          element("td", "", row.t === "group" ? String(row.m || "") : ""), element("td", "", row.rg ? String(row.rg) : ""), element("td", "", row.x ? `Disbanded ${String(row.x).slice(0, 4)}` : row.t === "group" ? "Active" : ""));
        table.append(tr);
      }
      wrap.append(table);
      results.append(wrap);
    } else {
      for (const row of visible) results.append(kpArtistCard(row, favs.has(`artist:${row.id}`)));
    }
    if (!list.length) results.append(kpEmpty("No artists match these filters."));
    more.hidden = list.length <= kpDirectoryState.shown;
  };
  for (const input of [kind, gen, country, agency, status, members, sort]) input.addEventListener("change", () => { kpDirectoryState.shown = 60; draw(); });
  for (const input of [from, to]) input.addEventListener("change", () => { kpDirectoryState.shown = 60; draw(); });
  let timer;
  text.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { kpDirectoryState.shown = 60; draw(); }, 150); });
  const bar = element("div", "kp-directory-bar");
  bar.append(count, viewSeg);
  body.replaceChildren(kpHeader("Artists", [["K-pop", "#kpop"], ["Artists"]], { sub: "Groups, members, soloists and K-pop-adjacent artists from Wikidata, with discographies from MusicBrainz. Generations are informal labels by debut year." }),
    controls, bar, results, more, kpNote("Gender isn't recorded in the open data used here, so it isn't offered as a filter. Genre filters live on the Music pages, where MusicBrainz tags each release."));
  draw();
}

function kpArtistCard(row, favorite = false) {
  const card = kpLink(`#kpop/artist/${row.id}`, "", `kp-artist-card${row.x ? " is-inactive" : ""}`);
  card.append(kpPortrait(row.img, row.n, "card"));
  const text = element("span", "kp-artist-text");
  const top = element("span", "kp-artist-top");
  top.append(element("span", "", row.kind));
  if (row.gen) top.append(element("span", "kp-gen", row.gen[1]));
  text.append(top, element("strong", "", row.n));
  if (row.ko && row.ko !== row.n) text.append(element("span", "kp-hangul", row.ko));
  text.append(element("small", "", [(row.ag || [])[0], row.d ? `Debut ${String(row.d).slice(0, 4)}` : row.b ? `Born ${String(row.b).slice(0, 4)}` : "",
    row.t === "group" && row.m ? `${row.m} member${row.m === 1 ? "" : "s"}` : "", row.x ? `Disbanded ${String(row.x).slice(0, 4)}` : ""].filter(Boolean).join(" · ")));
  card.append(text);
  if (favorite) card.append(element("span", "kp-fav-mark", "★"));
  return card;
}

// ---------- artist page ----------

async function kpArtistPage(body, id, tab = "") {
  body.replaceChildren(kpSkeleton(480));
  const directory = await kpDirectory();
  const isGroup = directory.groups.has(id);
  const raw = isGroup ? directory.groupRecords[id] : await idolsPerson(id);
  if (!raw) {
    body.replaceChildren(kpHeader("Artist not found", [["K-pop", "#kpop"], ["Artists", "#kpop/artists"]]), kpEmpty("This artist isn't in the directory yet.", kpLink("#kpop/artists", "Browse artists", "kp-button")));
    return;
  }
  const record = idolsWithEdits(raw, isGroup ? "group" : "person");
  kpRemember({ href: `#kpop/artist/${id}`, title: record.name, kind: isGroup ? "group" : "idol" });
  const [index, releasesData, artistDetail] = await Promise.all([mcIndex().catch(() => null), mcReleases().catch(() => ({ byArtist: new Map(), byId: new Map() })), mcArtist(id).catch(() => null)]);
  const entity = index?.byId.get(id) || null;
  const releases = (releasesData.byArtist.get(id) || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const page = element("article", "kp-artist-page");
  const hue = mcHue(id);
  page.style.setProperty("--kp-artist-hue", String(hue));

  // Hero banner.
  const hero = element("header", "kp-artist-hero");
  const art = element("div", "kp-artist-hero-art");
  art.append(idolsPhoto(record.photo?.url, record.name, "kp-artist-hero-img"));
  const credit = idolsPhotoCredit(record.photo);
  const text = element("div", "kp-artist-hero-text");
  const crumbs = element("nav", "kp-crumbs");
  crumbs.setAttribute("aria-label", "Breadcrumb");
  crumbs.append(kpLink("#kpop", "K-pop"), " / ", kpLink("#kpop/artists", "Artists"), " / ", element("span", "", record.name));
  const current = isGroup ? record.members.filter((member) => !member.end) : [];
  const age = !isGroup ? idolsAgeSafe(record.birth, record.death) : null;
  const kindLabel = isGroup ? kpKind({ t: "group", x: record.disbanded, c: record.country }, record) : (record.groups.length ? "Group member" : "Soloist");
  text.append(crumbs, element("span", "kp-kicker", [kindLabel, kpGeneration(record.debut)?.[1] ? `${kpGeneration(record.debut)[1]} (informal)` : ""].filter(Boolean).join(" · ")));
  const title = element("h2", "kp-artist-name", record.name);
  title.id = "kp-artist-title";
  text.append(title);
  if (record.ko && record.ko !== record.name) text.append(element("p", "kp-hangul is-large", record.ko));
  const facts = isGroup
    ? [record.debut ? `Debut ${kpDate(record.debut)}` : "", record.disbanded ? `Disbanded ${kpDate(record.disbanded)}` : current.length ? `${current.length} members` : "", idolsAgencies(record).agencies.join(", "), record.fandom ? `Fandom: ${record.fandom}` : ""]
    : [record.groups.filter((g) => !g.end).map((g) => g.name).join(", "), age !== null ? `${age} years old` : "", idolsAgencies(record).agencies.join(", ")];
  text.append(element("p", "kp-artist-facts", facts.filter(Boolean).join(" · ")));
  const actions = element("div", "kp-actions");
  actions.append(kpFavButton({ key: `artist:${id}`, title: record.name, kind: isGroup ? "group" : "idol", image: record.photo?.url || "" }, { label: "Favorite artist" }));
  const names = [record.name, ...(record.aliases || []).filter((alias) => alias.length > 2)];
  if (typeof idolsFollowButton === "function" && (isGroup || !record.groups.length)) actions.append(idolsFollowButton(names));
  if (entity?.lab || entity?.cr) actions.append(kpLink(mcPersonHref(entity), "Credits in Music Lab", "kp-button"));
  actions.append(kpLink(`#kpop/credits/network/${id}`, "Creative network", "kp-button is-ghost"));
  text.append(actions);
  hero.append(art, text);
  if (credit) { credit.classList.add("kp-photo-credit"); hero.append(credit); }
  page.append(hero);

  // Tabs.
  const tabs = isGroup ? [["", "Overview"], ["music", "Music"], ["career", "Career"], ["analytics", "Analytics"], ["creative", "Creative"], ["media", "Media"]]
    : [["", "Overview"], ["music", "Music"], ["career", "Career"], ["credits", "Credits"], ["media", "Media"]];
  const tabNav = element("nav", "kp-tabs");
  tabNav.setAttribute("aria-label", "Profile sections");
  for (const [value, label] of tabs) {
    const link = kpLink(`#kpop/artist/${id}${value ? `/${value}` : ""}`, label, value === tab ? "is-active" : "");
    if (value === tab) link.setAttribute("aria-current", "page");
    tabNav.append(link);
  }
  page.append(tabNav);
  const panel = element("div", "kp-artist-panel");
  page.append(panel);
  body.replaceChildren(page);
  const ctx = { id, record, raw, isGroup, directory, entity, releases, artistDetail, index, names };
  const render = { "": kpArtistOverview, music: kpArtistMusic, career: kpArtistCareer, analytics: kpArtistAnalytics, creative: kpArtistCreative, credits: kpArtistCredits, media: kpArtistMedia }[tab] || kpArtistOverview;
  await render(panel, ctx);
}

function idolsAgeSafe(birth, death) {
  return typeof idolsAge === "function" ? idolsAge(birth, death) : null;
}

async function kpArtistOverview(panel, ctx) {
  const { record, isGroup, directory, id } = ctx;
  const grid = element("div", "kp-profile-grid");
  const main = element("div", "kp-profile-main");
  const side = element("aside", "kp-profile-side");
  const mine = new Set(record.mine || []);
  const { agencies, labels } = idolsAgencies(record);
  if (isGroup) {
    const parents = element("span");
    record.parents.forEach((parent, i) => parents.append(...(i ? [", "] : []), kpLink(`#kpop/artist/${parent.id}`, parent.name)));
    const subunits = element("span");
    record.subunits.forEach((unit, i) => subunits.append(...(i ? [", "] : []), kpLink(`#kpop/artist/${unit.id}`, unit.name)));
    side.append(idolsFacts([
      ["Debut", idolsDate(record.debut)], ["Disbanded", idolsDate(record.disbanded)], ["Fandom", record.fandom, mine.has("fandom")],
      ["Agency", agencies.map((name) => name)], ["Labels", labels],
      ["Former agencies", record.agencies.filter((agency) => agency.end).map((agency) => `${agency.name} (${idolsYears(agency.start, agency.end)})`)],
      ["Country", record.country], ["Part of", record.parents.length ? parents : ""], ["Sub-units", record.subunits.length ? subunits : ""], ["Your note", record.note, mine.has("note")]
    ]));
  } else {
    const groups = element("ul", "kp-timeline-mini");
    for (const membership of record.groups) {
      const li = element("li", membership.end ? "is-former" : "");
      li.append(kpLink(`#kpop/artist/${membership.id}`, membership.name), element("small", "", idolsYears(membership.start, membership.end)));
      groups.append(li);
    }
    side.append(idolsFacts([
      ["Stage name", record.name], ["Birth name", [record.birthName, record.birthNameEn && record.birthNameEn !== record.birthName ? record.birthNameEn : ""].filter(Boolean).join(" · ")],
      ["Korean name", record.ko], ["Born", [idolsDate(record.birth), record.birthplace].filter(Boolean).join(", ")], ["Died", record.death ? idolsDate(record.death) : ""],
      ["Nationality", record.nationality],
      ["Positions", record.positions, mine.has("positions"), record.factSources?.positions],
      ["Occupation", record.occupations], ["Debut", idolsDate(record.debut)], ["Agency", agencies], ["Labels", labels],
      ["Former agencies", (record.agencies || []).filter((agency) => agency.end).map((agency) => `${agency.name} (${idolsYears(agency.start, agency.end)})`)],
      ["Groups", record.groups.length ? groups : ""], ["Your note", record.note, mine.has("note")]
    ]));
    if (record.positions?.length) side.append(kpNote(record.factSources?.positions ? "Positions are as listed by the linked fan wiki, not an official agency announcement." : "Positions are your own edit."));
  }
  const links = idolsLinks(record.links);
  if (links) side.append(links);
  const bio = idolsBio(record);
  if (bio) main.append(bio);
  if (isGroup) {
    const byId = directory.people;
    for (const [title, list] of [["Members", record.members.filter((m) => !m.end)], ["Former members", record.members.filter((m) => m.end)]]) {
      if (!list.length) continue;
      const section = kpSection(title, { className: "kp-members" });
      const row = element("div", "kp-member-grid");
      for (const member of list) {
        const person = byId.get(member.id);
        const card = kpLink(`#kpop/artist/${member.id}`, "", `kp-member${member.end ? " is-former" : ""}`);
        card.append(kpPortrait(person?.p, member.name, "member"), element("strong", "", member.name), element("small", "", idolsYears(member.start || (member.end ? "" : record.debut), member.end) || "Member"));
        row.append(card);
      }
      section.append(row);
      main.append(section);
    }
    if (record.members.some((member) => member.start || member.end)) main.append(idolsLineupTimeline(record));
  } else {
    const mates = record.groups.filter((g) => !g.end).flatMap((g) => (directory.groupRecords[g.id]?.members || []).filter((m) => !m.end && m.id !== id));
    if (mates.length) {
      const section = kpSection("Bandmates", { className: "kp-members" });
      const row = element("div", "kp-member-grid");
      for (const mate of mates) {
        const person = directory.people.get(mate.id);
        const card = kpLink(`#kpop/artist/${mate.id}`, "", "kp-member");
        card.append(kpPortrait(person?.p, mate.name, "member"), element("strong", "", mate.name));
        row.append(card);
      }
      section.append(row);
      main.append(section);
    }
  }
  // Latest releases strip.
  if (ctx.releases.length) {
    const section = kpSection("Latest releases", { more: `#kpop/artist/${id}/music`, moreText: "Full discography" });
    const row = element("div", "kp-carousel");
    const names = await kpNames();
    for (const release of ctx.releases.filter((r) => ["Album", "EP", "Single"].includes(r.type)).slice(0, 10)) row.append(kpReleaseCard(release, names, { showArtist: false }));
    section.append(row);
    main.append(section);
  }
  const columns = element("div", "kp-two");
  columns.append(idolsUpcomingSection(ctx.names), idolsToursSection(record.name));
  main.append(columns);
  side.append(idolsEditor(ctx.raw, isGroup ? "group" : "person", () => kpArtistPage(panel.closest(".kp-body"), id, "")));
  grid.append(main, side);
  panel.replaceChildren(grid);
}

/** Visual discography: grid or timeline, filters, editions grouped under their release; ratings and collection status. */
async function kpArtistMusic(panel, ctx) {
  const { releases, id } = ctx;
  if (!releases.length) {
    panel.replaceChildren(kpEmpty(ctx.raw.links?.musicbrainz ? "MusicBrainz releases for this artist haven't been collected yet; they're added a little each day." : "This artist has no MusicBrainz link in Wikidata yet, so no discography is available.",
      ctx.raw.links?.musicbrainz ? kpExternal(ctx.raw.links.musicbrainz, "Open on MusicBrainz ↗", "kp-button") : null));
    return;
  }
  panel.replaceChildren(kpDiscography(releases, { title: "Discography", artistId: id }));
}

function kpDiscography(releases, { title = "Discography", artistId = "" } = {}) {
  const wrap = element("section", "kp-discography");
  const state = { type: "all", view: "grid", lang: "all", era: "all", mine: "all" };
  const types = [["all", "All"], ["Album", "Albums"], ["EP", "EPs"], ["Single", "Singles"], ["compilation", "Compilations & other"]];
  const years = [...new Set(releases.map((r) => String(r.date || "").slice(0, 4)).filter(Boolean))].sort();
  const eras = [];
  for (let y = Number(years[0]); y <= Number(years[years.length - 1]); y += 3) eras.push([`${y}`, `${y}–${y + 2}`]);
  const controls = element("div", "kp-controls");
  controls.append(kpSeg(types, state.type, (value) => { state.type = value; draw(); }, "Release type"),
    kpSeg([["all", "Any language"], ["jp", "Japanese"], ["en", "English"]], state.lang, (value) => { state.lang = value; draw(); }, "Language"),
    kpSeg([["all", "All"], ["rated", "Rated by you"], ["owned", "In your collection"], ["fav", "Favorites"]], state.mine, (value) => { state.mine = value; draw(); }, "Your releases"),
    kpSeg([["grid", "Grid"], ["timeline", "Timeline"]], state.view, (value) => { state.view = value; draw(); }, "View"));
  const eraSelect = element("select");
  eraSelect.setAttribute("aria-label", "Era");
  for (const [value, text] of [["all", "Every era"], ...eras]) { const o = element("option", "", text); o.value = value; eraSelect.append(o); }
  eraSelect.addEventListener("change", () => { state.era = eraSelect.value; draw(); });
  controls.append(eraSelect);
  const area = element("div");
  const owned = new Set(kpopGetState().collection.map((item) => item.release));
  const draw = async () => {
    const names = await kpNames();
    let list = releases.filter((r) => {
      if (state.type === "compilation") return !["Album", "EP", "Single"].includes(r.type) || (r.secondary || []).length;
      if (state.type !== "all" && (r.type !== state.type || (r.secondary || []).length)) return false;
      if (state.lang === "jp" && !/japan|日本|jp ver|japanese/i.test(r.title) && !(r.genres || []).includes("j-pop")) return false;
      if (state.lang === "en" && !/english/i.test(r.title)) return false;
      if (state.era !== "all") { const y = Number(String(r.date).slice(0, 4)); if (!(y >= Number(state.era) && y <= Number(state.era) + 2)) return false; }
      if (state.mine === "owned" && !owned.has(r.id)) return false;
      return true;
    });
    if (state.mine === "rated" || state.mine === "fav") {
      const details = await Promise.all(list.map((r) => mcRelease(r.id).catch(() => null)));
      list = list.filter((r, i) => {
        const item = details[i]?.rel ? mcLibraryItem(`album:${details[i].rel}`) : null;
        return state.mine === "rated" ? item?.rating != null : item?.favorite;
      });
    }
    area.replaceChildren();
    if (!list.length) { area.append(kpEmpty("No releases match.")); return; }
    if (state.view === "grid") {
      const grid = element("div", "kp-release-grid");
      for (const release of list) {
        const card = kpReleaseCard(release, names, { showArtist: !artistId || (release.artists || [])[0] !== artistId });
        if (owned.has(release.id)) card.append(element("span", "kp-owned", "In collection"));
        if (release.versions > 1) card.append(element("span", "kp-versions", `${release.versions} versions`));
        grid.append(card);
      }
      area.append(grid);
    } else {
      const byYear = new Map();
      for (const release of list) {
        const year = String(release.date || "Undated").slice(0, 4);
        if (!byYear.has(year)) byYear.set(year, []);
        byYear.get(year).push(release);
      }
      const timeline = element("ol", "kp-disc-timeline");
      for (const [year, items] of byYear) {
        const li = element("li");
        li.append(element("span", "kp-disc-year", year));
        const row = element("div", "kp-carousel");
        for (const release of items) row.append(kpReleaseCard(release, names, { showArtist: false }));
        li.append(row);
        timeline.append(li);
      }
      area.append(timeline);
    }
  };
  wrap.append(element("h3", "kp-section-title", title), controls, area, kpNote("From MusicBrainz. Physical and regional versions are grouped under each release; open a release to see them. Language filters use the release title and tags, so they can miss some."));
  draw();
  return wrap;
}

/** Career timeline from documented dates: debut, member changes, agency changes, releases, wins, awards. */
async function kpArtistCareer(panel, ctx) {
  const { record, isGroup, releases, id } = ctx;
  const records = await kpRecords().catch(() => null);
  const events = [];
  const add = (date, kind, title, detail = "", href = "") => { if (date) events.push({ date: String(date), kind, title, detail, href }); };
  add(record.debut, "debut", isGroup ? "Debut" : "Debut", "");
  if (isGroup) {
    for (const member of record.members) {
      if (member.start && member.start.slice(0, 4) !== String(record.debut || "").slice(0, 4)) add(member.start, "member", `${member.name} joined`, "", `#kpop/artist/${member.id}`);
      if (member.end) add(member.end, "member", `${member.name} left`, "", `#kpop/artist/${member.id}`);
    }
    if (record.disbanded) add(record.disbanded, "end", "Disbanded");
  } else {
    for (const g of record.groups) {
      if (g.start) add(g.start, "member", `Joined ${g.name}`, "", `#kpop/artist/${g.id}`);
      if (g.end) add(g.end, "member", `Left ${g.name}`, "", `#kpop/artist/${g.id}`);
    }
  }
  for (const agency of record.agencies || []) {
    if (agency.start) add(agency.start, "agency", `Signed with ${agency.name}`);
    if (agency.end) add(agency.end, "agency", `Left ${agency.name}`);
  }
  for (const release of releases) if (["Album", "EP"].includes(release.type) && !(release.secondary || []).length) add(release.date, "release", release.title, release.type, `#kpop/release/${release.id}`);
  const wins = (records?.shows || []).flatMap((show) => show.wins.filter((win) => win.artistId === id).map((win) => ({ ...win, show: show.name })));
  const firstWin = wins.sort((a, b) => a.date.localeCompare(b.date))[0];
  if (firstWin) add(firstWin.date, "win", `First music show win: ${firstWin.show}`, `“${firstWin.song}”`);
  for (const award of (records?.awards || []).flatMap((a) => a.wins.filter((w) => w.winnerId === id && w.won).map((w) => ({ ...w, awardName: a.name })))) {
    if (award.daesang) add(`${award.year}`, "award", `${award.awardName}: ${award.category}`, award.work);
  }
  for (const show of records?.survival || []) {
    const contestant = show.contestants.find((c) => c.id === id);
    if (contestant) add("", "survival", `Contestant on ${show.name}`);
    if (show.debutGroupId === id) add("", "survival", `Formed through ${show.name}`);
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  const filters = [["all", "Everything"], ["release", "Releases"], ["member", "Members"], ["agency", "Agencies"], ["win", "Wins & awards"]];
  let filter = "all";
  const list = element("ol", "kp-career");
  const draw = () => {
    list.replaceChildren();
    for (const event of events.filter((e) => filter === "all" || e.kind === filter || (filter === "win" && e.kind === "award"))) {
      const li = element("li", `is-${event.kind}`);
      li.append(element("time", "", kpDate(event.date)));
      const text = element("div");
      text.append(event.href ? kpLink(event.href, event.title, "kp-strong-link") : element("strong", "", event.title));
      if (event.detail) text.append(element("small", "", event.detail));
      li.append(text);
      list.append(li);
    }
    if (!list.childElementCount) list.append(element("li", "", "Nothing recorded."));
  };
  panel.replaceChildren(kpSeg(filters, filter, (value) => { filter = value; draw(); }, "Timeline filter"), list,
    kpNote("Dates from Wikidata (members, agencies), MusicBrainz (releases) and Wikipedia (music shows, awards). Some dates are only known to the year."));
  draw();
}

async function kpArtistAnalytics(panel, ctx) {
  const { id, releases } = ctx;
  const [records, youtube] = await Promise.all([kpRecords().catch(() => null), kpYoutube().catch(() => null)]);
  const grid = element("div", "kp-analytics-grid");
  const wins = (records?.shows || []).flatMap((show) => show.wins.filter((win) => win.artistId === id).map((win) => ({ ...win, show: show.name })));
  const showCard = kpSection("Music show wins", { kicker: "Wikipedia winner lists", more: "#kpop/charts/shows" });
  if (wins.length) {
    const stats = element("div", "kp-stat-row");
    const byShow = new Map();
    for (const win of wins) byShow.set(win.show, (byShow.get(win.show) || 0) + 1);
    stats.append(kpStat("Total wins", String(wins.length)), kpStat("First win", kpDate(wins.slice().sort((a, b) => a.date.localeCompare(b.date))[0].date)),
      kpStat("Triple Crowns marked", String(new Set(wins.filter((w) => w.tripleCrown).map((w) => `${w.show}|${w.song}`)).size)));
    showCard.append(stats, kpBars([...byShow].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }))));
    const bySong = mcShowStats(wins).songs.slice(0, 8);
    showCard.append(element("h4", "kp-subhead", "Most-awarded songs"), kpBars(bySong.map((song) => ({ label: song.song, value: song.wins, sub: `${kpDate(song.first)} – ${kpDate(song.last)}` }))));
  } else showCard.append(kpEmpty(records ? "No music show wins on the Wikipedia winner lists covered here." : "Music show records aren't available yet."));
  grid.append(showCard);

  const awards = (records?.awards || []).flatMap((a) => a.wins.filter((w) => w.winnerId === id).map((w) => ({ ...w, awardName: a.name })));
  const awardCard = kpSection("Awards", { kicker: "Wins and nominations", more: "#kpop/charts/awards" });
  if (awards.length) {
    const ul = element("ul", "kp-award-list");
    for (const award of awards.sort((a, b) => b.year - a.year)) {
      const li = element("li", award.won ? "is-won" : "is-nominated");
      li.append(element("span", "kp-award-year", String(award.year)), element("span", "", `${award.awardName} · ${award.category}${award.work ? ` (${award.work})` : ""}`), element("b", "", award.won ? (award.daesang ? "Daesang" : "Won") : "Nominated"));
      ul.append(li);
    }
    awardCard.append(ul);
  } else awardCard.append(kpEmpty("No awards on the Wikipedia lists covered here."));
  grid.append(awardCard);

  const numberOnes = [...(records?.charts?.digital || []), ...(records?.charts?.album || [])].filter((row) => row.artistId === id);
  const best = (records?.bestSelling || []).filter((row) => row.artistId === id);
  const chartCard = kpSection("Circle Chart & album sales", { kicker: "As documented on Wikipedia", more: "#kpop/charts/sales" });
  if (numberOnes.length || best.length) {
    if (numberOnes.length) {
      const weeks = new Map();
      for (const row of numberOnes) weeks.set(`${row.chart}|${row.title}`, { ...row, weeks: (weeks.get(`${row.chart}|${row.title}`)?.weeks || 0) + 1 });
      chartCard.append(element("h4", "kp-subhead", "Number ones"), kpBars([...weeks.values()].map((row) => ({ label: `${row.title}`, value: row.weeks, sub: `${row.chart} · first week ${kpDate(row.week)}` })), { format: (v) => `${v} wk` }));
    }
    if (best.length) chartCard.append(element("h4", "kp-subhead", "Best-selling albums in South Korea"), kpBars(best.map((row) => ({ label: row.album, value: row.sales, sub: row.salesText })), { format: kpCompact }),
      kpNote("Sales as listed on Wikipedia's best-selling albums page (Circle Chart figures with the date given there)."));
  } else chartCard.append(kpEmpty("No Circle Chart number ones or best-selling-album entries for this artist on the pages covered."));
  grid.append(chartCard);

  const videos = kpVideoList(youtube, null).filter((video) => video.artistId === id);
  const ytCard = kpSection("YouTube", { kicker: "Official channel · daily snapshots" });
  if (videos.length) {
    const top = videos.filter((v) => v.views != null).sort((a, b) => b.views - a.views).slice(0, 8);
    ytCard.append(kpBars(top.map((video) => ({ label: video.title, value: video.views, sub: `${kpDate(video.published)}${video.growth != null ? ` · +${kpCompact(video.growth)} this week` : ""}` })), { format: kpCompact }));
    const series = top.slice(0, 4).filter((v) => v.history.length > 1).map((video, i) => ({ label: video.title.slice(0, 40), points: video.history.map((p) => [Date.parse(p[0]), p[1]]), className: `is-c${i}` }));
    if (series.length) ytCard.append(kpLineChart(series, { xFormat: (x) => kpDate(new Date(x).toISOString().slice(0, 10), { month: "short", day: "numeric" }), label: "View growth" }), kpLegend(series));
  } else ytCard.append(kpEmpty(youtube ? "No videos tracked from this artist's official channel yet." : "YouTube statistics need the YOUTUBE_API_KEY secret; until it's added this panel stays empty."));
  grid.append(ytCard);

  const cadence = kpSection("Releases per year", { kicker: "MusicBrainz" });
  const byYear = new Map();
  for (const release of releases) if (release.date && ["Album", "EP", "Single"].includes(release.type)) byYear.set(release.date.slice(0, 4), (byYear.get(release.date.slice(0, 4)) || 0) + 1);
  cadence.append(byYear.size ? kpBars([...byYear].sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value }))) : kpEmpty("No dated releases yet."));
  grid.append(cadence);
  panel.replaceChildren(grid, kpNote("Each figure keeps its own source and method; nothing is added across charts or platforms."));
}

function kpStat(label, value, sub = "") {
  const box = element("div", "kp-stat");
  box.append(element("small", "", label), element("b", "", value));
  if (sub) box.append(element("span", "kp-stat-sub", sub));
  return box;
}

/** Creative identity: top contributors by role, genres and how the production team changed across eras. */
async function kpArtistCreative(panel, ctx) {
  const { artistDetail, releases, id } = ctx;
  if (!artistDetail || !Object.keys(artistDetail.top || {}).length) {
    panel.replaceChildren(kpEmpty("Credits for this artist's releases haven't been collected from MusicBrainz yet (or MusicBrainz has none). They fill in daily."));
    return;
  }
  const index = await mcIndex();
  const grid = element("div", "kp-creative-grid");
  for (const role of ["production", "composition", "lyrics", "songwriting", "arrangement", "vocalProduction", "mixing"]) {
    const rows = artistDetail.top[role];
    if (!rows?.length) continue;
    const card = kpSection(mcRoleLabels[role], { kicker: "Most credited" });
    card.append(kpBars(rows.slice(0, 8).map(([cid, count]) => { const e = index.byId.get(cid); return { label: e?.n || cid, value: count, href: mcPersonHref(e || { mb: cid }) }; }), { format: (v) => `${v} song${v === 1 ? "" : "s"}` }));
    grid.append(card);
  }
  if (artistDetail.genres?.length) {
    const card = kpSection("Genre tags", { kicker: "MusicBrainz tags on releases" });
    card.append(kpBars(artistDetail.genres.slice(0, 10).map(([label, value]) => ({ label, value })), { format: (v) => `${v} release${v === 1 ? "" : "s"}` }));
    grid.append(card);
  }
  // Era trends: the top producer and composer in each three-year span.
  const eraCard = kpSection("Creative team by era", { kicker: "Production and composition credits per period" });
  eraCard.append(kpSkeleton(120));
  grid.append(eraCard);
  panel.replaceChildren(grid, kpNote("From MusicBrainz credits. Composers, lyricists and arrangers are listed in their own roles and are never counted as producers."));
  const details = await Promise.all(releases.filter((r) => r.credited).slice(0, 60).map((r) => mcRelease(r.id).catch(() => null)));
  const eras = new Map();
  for (const detail of details.filter(Boolean)) {
    const year = Number(String(detail.d).slice(0, 4));
    if (!year) continue;
    const era = `${year - (year % 3)}–${year - (year % 3) + 2}`;
    if (!eras.has(era)) eras.set(era, { production: new Map(), composition: new Map() });
    for (const rows of Object.values(detail.cr || {})) for (const [cid, role] of rows) {
      if (cid === id || !eras.get(era)[role]) continue;
      eras.get(era)[role].set(cid, (eras.get(era)[role].get(cid) || 0) + 1);
    }
  }
  const table = element("div", "kp-table-wrap");
  const t = element("table", "kp-table");
  const head = element("tr");
  for (const label of ["Era", "Top producers", "Top composers"]) head.append(element("th", "", label));
  t.append(head);
  for (const [era, roles] of [...eras].sort()) {
    const tr = element("tr");
    tr.append(element("td", "", era));
    for (const role of ["production", "composition"]) {
      const td = element("td");
      [...roles[role]].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([cid, n], i) => {
        const e = index.byId.get(cid);
        td.append(...(i ? [", "] : []), kpLink(mcPersonHref(e || { mb: cid }), `${e?.n || cid} (${n})`));
      });
      tr.append(td);
    }
    t.append(tr);
  }
  table.append(t);
  eraCard.querySelector(".kp-skeleton").replaceWith(eras.size ? table : kpEmpty("Not enough credited releases to compare eras."));
}

/** An idol's own credits as a writer or producer (they're a contributor in the shared database). */
async function kpArtistCredits(panel, ctx) {
  const detail = await mcContributor(ctx.id).catch(() => null);
  if (!detail?.credits?.length) {
    panel.replaceChildren(kpEmpty("No songwriting or production credits recorded for this idol in the releases collected so far."));
    return;
  }
  panel.replaceChildren(await kpCreditList(detail, { title: "Songwriting & production credits" }));
}

async function kpArtistMedia(panel, ctx) {
  const { id, record, isGroup, directory } = ctx;
  const youtube = await kpYoutube().catch(() => null);
  const names = await kpNames();
  const videos = kpVideoList(youtube, null).filter((video) => video.artistId === id);
  const wrap = element("div", "kp-media-panel");
  const videoCard = kpSection("Videos", { kicker: "From the official YouTube channel" });
  if (videos.length) {
    const filters = [["all", "All"], ["mv", "Music videos"], ["performance", "Performances"], ["practice", "Dance practices"], ["teaser", "Teasers & trailers"]];
    let kind = "all";
    const grid = element("div", "kp-video-grid");
    const draw = () => {
      grid.replaceChildren(...videos.filter((v) => kind === "all" || v.kind === kind).slice(0, 24).map((v) => kpVideoCard(v, names)));
    };
    videoCard.append(kpSeg(filters, kind, (v) => { kind = v; draw(); }, "Video type"), grid);
    draw();
  } else {
    const link = idolsSafeUrl(record.links?.youtube);
    videoCard.append(kpEmpty("No videos tracked yet.", link ? kpExternal(link, "Official YouTube channel ↗", "kp-button") : null));
  }
  wrap.append(videoCard);
  const gallery = kpSection("Photos", { kicker: "Credited official and Commons photos" });
  const photos = [];
  if (record.photo?.url) photos.push({ url: record.photo.url, title: record.name, credit: record.photo });
  if (isGroup) for (const member of record.members.filter((m) => !m.end)) {
    const person = directory.people.get(member.id);
    if (person?.p) photos.push({ url: person.p, title: member.name, href: `#kpop/artist/${member.id}` });
  }
  gallery.append(photos.length ? kpGallery(photos) : kpEmpty("No photos with a usable licence yet. You can add an official photo link with “Add info or fix something” on the Overview tab."));
  wrap.append(gallery);
  panel.replaceChildren(wrap);
}

// ---------- agencies ----------

async function kpAgencyIndex() {
  const directory = await kpDirectory();
  const agencies = new Map();
  const add = (agency, artist, kind) => {
    const name = agency.name;
    if (!name) return;
    const entry = agencies.get(name) || { name, id: agency.id || "", korean: agency.korean, current: [], former: [] };
    (agency.end ? entry.former : entry.current).push({ id: artist.id, name: artist.name, kind, start: agency.start, end: agency.end, photo: artist.photo?.url || "" });
    agencies.set(name, entry);
  };
  for (const group of Object.values(directory.groupRecords)) for (const agency of group.agencies || []) add(agency, group, "group");
  return { agencies, directory };
}

async function kpAgenciesView(body) {
  body.replaceChildren(kpHeader("Agencies & labels", [["K-pop", "#kpop"], ["Artists", "#kpop/artists"], ["Agencies"]], { sub: "Companies linked to groups in Wikidata, with current and former rosters. Wikidata lists agencies and record labels together; each entry says which kind of company it is when known." }), kpSkeleton(300));
  const { agencies } = await kpAgencyIndex();
  const list = [...agencies.values()].sort((a, b) => b.current.length - a.current.length || a.name.localeCompare(b.name));
  const search = element("input");
  search.type = "search";
  search.placeholder = "Find an agency or label";
  search.setAttribute("aria-label", "Find an agency");
  const grid = element("div", "kp-agency-grid");
  const draw = () => {
    const q = mcFold(search.value);
    grid.replaceChildren(...list.filter((a) => !q || mcFold(a.name).includes(q)).slice(0, 120).map((agency) => {
      const card = kpLink(`#kpop/agency/${encodeURIComponent(agency.name)}`, "", "kp-agency-card");
      const faces = element("span", "kp-faces");
      for (const artist of agency.current.slice(0, 4)) faces.append(kpPortrait(artist.photo, artist.name, "xs"));
      card.append(faces, element("strong", "", agency.name), element("small", "", `${agency.current.length} current · ${agency.former.length} former groups${agency.korean === false ? " · overseas label" : ""}`));
      return card;
    }));
  };
  search.addEventListener("input", draw);
  body.replaceChildren(kpHeader("Agencies & labels", [["K-pop", "#kpop"], ["Artists", "#kpop/artists"], ["Agencies"]], { sub: "Companies linked to groups in Wikidata, with current and former rosters." }), search, grid);
  draw();
}

async function kpAgencyPage(body, name) {
  body.replaceChildren(kpSkeleton(300));
  const [{ agencies, directory }, records, releasesData] = await Promise.all([kpAgencyIndex(), kpRecords().catch(() => null), mcReleases().catch(() => ({ byArtist: new Map() }))]);
  const agency = agencies.get(name);
  if (!agency) { body.replaceChildren(kpHeader(name, [["K-pop", "#kpop"], ["Agencies", "#kpop/artists/agencies"]]), kpEmpty("No groups list this company in Wikidata.")); return; }
  const page = element("div", "kp-agency-page");
  page.append(kpHeader(agency.name, [["K-pop", "#kpop"], ["Agencies", "#kpop/artists/agencies"], [agency.name]], { kicker: agency.korean === false ? "Overseas record label (Wikidata)" : "Agency / label (Wikidata)" }));
  if (agency.id) page.append(kpExternal(`https://www.wikidata.org/wiki/${agency.id}`, "Company record on Wikidata ↗", "kp-button is-ghost"));
  const ids = new Set([...agency.current, ...agency.former].map((a) => a.id));
  const stats = element("div", "kp-stat-row");
  const wins = (records?.shows || []).reduce((sum, show) => sum + show.wins.filter((w) => ids.has(w.artistId)).length, 0);
  const daesangs = (records?.awards || []).reduce((sum, a) => sum + a.wins.filter((w) => ids.has(w.winnerId) && w.won && w.daesang).length, 0);
  stats.append(kpStat("Current groups", String(agency.current.length)), kpStat("Former groups", String(agency.former.length)), kpStat("Music show wins (roster)", String(wins)), kpStat("Grand prizes (roster)", String(daesangs)));
  page.append(stats);
  for (const [title, list] of [["Current roster", agency.current], ["Former roster", agency.former]]) {
    if (!list.length) continue;
    const section = kpSection(title);
    const grid = element("div", "kp-member-grid");
    for (const artist of list.sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")))) {
      const card = kpLink(`#kpop/artist/${artist.id}`, "", "kp-member");
      card.append(kpPortrait(artist.photo, artist.name, "member"), element("strong", "", artist.name), element("small", "", idolsYears(artist.start, artist.end) || "Dates not recorded"));
      grid.append(card);
    }
    section.append(grid);
    page.append(section);
  }
  // Roster timeline.
  const timelineRows = [...agency.current, ...agency.former].filter((a) => a.start || directory.groupRecords[a.id]?.debut);
  if (timelineRows.length) {
    const section = kpSection("Roster over time", { kicker: "From Wikidata start and end dates" });
    const thisYear = new Date().getFullYear();
    const startOf = (a) => Number(String(a.start || directory.groupRecords[a.id]?.debut || "").slice(0, 4));
    const endOf = (a) => Number(String(a.end || directory.groupRecords[a.id]?.disbanded || "").slice(0, 4)) || thisYear;
    const first = Math.min(...timelineRows.map(startOf));
    const span = Math.max(1, thisYear - first + 1);
    const chart = element("div", "kp-lanes");
    for (const artist of timelineRows.sort((a, b) => startOf(a) - startOf(b))) {
      const row = element("div", "kp-lane");
      const bar = element("span", `kp-lane-bar${artist.end ? " is-former" : ""}`);
      bar.style.left = `${((startOf(artist) - first) / span) * 100}%`;
      bar.style.width = `${(Math.max(1, endOf(artist) - startOf(artist) + 1) / span) * 100}%`;
      const track = element("span", "kp-lane-track");
      track.append(bar);
      row.append(kpLink(`#kpop/artist/${artist.id}`, artist.name, "kp-lane-name"), track);
      chart.append(row);
    }
    const axis = element("div", "kp-lane-axis");
    axis.append(element("span", "", String(first)), element("span", "", String(thisYear)));
    section.append(chart, axis);
    page.append(section);
  }
  // Recent releases from the roster.
  const recent = [...ids].flatMap((id) => releasesData.byArtist.get(id) || []).filter((r) => ["Album", "EP"].includes(r.type)).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 12);
  if (recent.length) {
    const section = kpSection("Recent releases from the roster");
    const row = element("div", "kp-carousel");
    const names = await kpNames();
    for (const release of recent) row.append(kpReleaseCard(release, names));
    section.append(row);
    page.append(section);
  }
  page.append(kpNote("Ownership, distribution and management aren't separated in Wikidata's agency property; parent companies and subsidiaries are on the company's Wikidata record."));
  body.replaceChildren(page);
}

// ---------- family trees ----------

async function kpFamilyView(body, rootId) {
  const directory = await kpDirectory();
  const groups = directory.groupRecords;
  const picker = element("select");
  picker.setAttribute("aria-label", "Group");
  const withLinks = Object.values(groups).filter((g) => g.subunits?.length || g.parents?.length || (g.members || []).some((m) => m.end)).sort((a, b) => a.name.localeCompare(b.name));
  for (const g of withLinks) { const o = element("option", "", g.name); o.value = g.id; picker.append(o); }
  const loona = withLinks.find((g) => /^loona$/i.test(g.name));
  const root = rootId && groups[rootId] ? rootId : (loona?.id || withLinks[0]?.id);
  picker.value = root;
  picker.addEventListener("change", () => { location.hash = `#kpop/artists/family/${picker.value}`; });
  const head = kpHeader("Group family trees", [["K-pop", "#kpop"], ["Artists", "#kpop/artists"], ["Family trees"]], { sub: "How groups, sub-units, members and later groups connect, from Wikidata membership dates. Every name opens its profile." });
  body.replaceChildren(head, picker, kpFamilyTree(root, directory));
}

function kpFamilyTree(rootId, directory) {
  const groups = directory.groupRecords;
  const root = groups[rootId];
  const wrap = element("div", "kp-tree");
  if (!root) return kpEmpty("Pick a group.");
  // Climb to the top parent so sub-units show under their main group.
  let top = root;
  const seen = new Set();
  while (top.parents?.length && groups[top.parents[0].id] && !seen.has(top.id)) { seen.add(top.id); top = groups[top.parents[0].id]; }
  const memberIds = new Set(top.members.map((m) => m.id));
  const node = (group, depth = 0) => {
    const li = element("li");
    const card = kpLink(`#kpop/artist/${group.id}`, "", `kp-tree-node is-group${group.id === rootId ? " is-root" : ""}`);
    card.append(kpPortrait(group.photo?.url, group.name, "sm"), element("strong", "", group.name), element("small", "", idolsYears(group.debut, group.disbanded)));
    li.append(card);
    const children = element("ul");
    for (const unit of (group.subunits || []).map((u) => groups[u.id]).filter(Boolean)) if (depth < 3) children.append(node(unit, depth + 1));
    const members = element("ul", "kp-tree-members");
    for (const member of group.members || []) {
      const mi = element("li");
      const person = directory.people.get(member.id);
      const m = kpLink(`#kpop/artist/${member.id}`, "", `kp-tree-node is-person${member.end ? " is-former" : ""}`);
      m.append(kpPortrait(person?.p, member.name, "xs"), element("span", "", member.name), element("small", "", idolsYears(member.start || group.debut, member.end)));
      mi.append(m);
      // Later groups for this member (any other group they joined).
      const later = Object.values(groups).filter((g) => g.id !== group.id && !memberIds.has(g.id) && g.id !== top.id && (g.members || []).some((x) => x.id === member.id)
        && !(group.subunits || []).some((u) => u.id === g.id) && !(g.parents || []).some((p) => p.id === top.id));
      if (later.length) {
        const ul = element("ul", "kp-tree-later");
        for (const g of later) {
          const gi = element("li");
          const link = kpLink(`#kpop/family-hop/${g.id}`, "", "kp-tree-node is-later");
          link.href = `#kpop/artists/family/${g.id}`;
          link.append(element("span", "", `→ ${g.name}`), element("small", "", idolsYears(g.debut, g.disbanded)));
          gi.append(link);
          ul.append(gi);
        }
        mi.append(ul);
      }
      members.append(mi);
    }
    if (depth === 0 || group.members?.length) li.append(members);
    if (children.childElementCount) li.append(children);
    return li;
  };
  const ul = element("ul", "kp-tree-root");
  ul.append(node(top));
  wrap.append(ul, kpNote("Membership and sub-units come from Wikidata. “→” marks another group a member joined; open it to see that group's own tree."));
  return wrap;
}

// ---------- survival shows ----------

async function kpSurvivalView(body, which) {
  body.replaceChildren(kpSkeleton(300));
  const [records, directory] = await Promise.all([kpRecords().catch(() => null), kpDirectory()]);
  const shows = records?.survival || [];
  const head = kpHeader("Survival shows", [["K-pop", "#kpop"], ["Artists", "#kpop/artists"], ["Survival shows"]], { sub: "Contestants, companies and the groups that formed, from Wikipedia's contestant tables. Ranks appear where the page has a final ranking table." });
  if (!shows.length) { body.replaceChildren(head, kpEmpty("Survival show records are built from Wikipedia; none are available yet.")); return; }
  const tabs = element("div", "kp-chip-list");
  const current = shows.find((s) => mcFold(s.name) === mcFold(decodeURIComponent(which || ""))) || shows[0];
  for (const show of shows) tabs.append(kpLink(`#kpop/artists/survival/${encodeURIComponent(show.name)}`, show.name, `kp-chip${show === current ? " is-active" : ""}`));
  const page = element("div", "kp-survival");
  const debut = current.debutGroupId ? directory.groupRecords[current.debutGroupId] : null;
  const top = element("div", "kp-survival-top");
  top.append(element("h3", "kp-section-title", current.name), kpExternal(current.wiki, "Wikipedia ↗", "kp-button is-ghost"));
  if (debut) {
    const card = kpLink(`#kpop/artist/${debut.id}`, "", "kp-survival-debut");
    card.append(kpPortrait(debut.photo?.url, debut.name, "lg"), element("span", "kp-kicker", "Debuted as"), element("strong", "", debut.name), element("small", "", (debut.members || []).map((m) => m.name).join(", ")));
    top.append(card);
  } else if (current.debutGroup) top.append(element("p", "", `Debuted as ${current.debutGroup}`));
  page.append(top);
  const companies = new Map();
  for (const c of current.contestants) companies.set(c.company || "Unknown", (companies.get(c.company || "Unknown") || 0) + 1);
  const cols = element("div", "kp-two");
  const table = element("div", "kp-table-wrap");
  const t = element("table", "kp-table");
  const head2 = element("tr");
  for (const label of ["Rank", "Contestant", "Company", "Now"]) head2.append(element("th", "", label));
  t.append(head2);
  for (const c of current.contestants.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999))) {
    const tr = element("tr", debut && (debut.members || []).some((m) => m.id === c.id) ? "is-debuted" : "");
    const now = c.id ? (directory.people.get(c.id)?.g || []).map((g) => directory.groups.get(g)?.n).filter(Boolean).join(", ") : "";
    const name = element("td");
    name.append(c.id ? kpLink(`#kpop/artist/${c.id}`, c.name) : document.createTextNode(c.name));
    tr.append(element("td", "", c.rank ? String(c.rank) : "–"), name, element("td", "", c.company), element("td", "", now));
    t.append(tr);
  }
  table.append(t);
  const companyCard = kpSection("Companies represented");
  companyCard.append(kpBars([...companies].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([label, value]) => ({ label, value }))));
  cols.append(table, companyCard);
  page.append(cols, kpNote(`From Wikipedia (CC BY-SA). “Now” lists the contestant's groups in the idol directory, where matched by name.`));
  body.replaceChildren(head, tabs, page);
}

/** A masonry gallery with a keyboard-friendly lightbox: photos [{ url, title, href, credit }]. */
function kpGallery(photos) {
  const grid = element("div", "kp-gallery");
  photos.forEach((photo, i) => {
    const button = element("button", "kp-gallery-item");
    button.type = "button";
    button.setAttribute("aria-label", `View ${photo.title}`);
    button.append(idolsPhoto(photo.url, photo.title, "kp-gallery-img"), element("span", "kp-gallery-caption", photo.title));
    button.addEventListener("click", () => kpLightbox(photos, i));
    grid.append(button);
  });
  return grid;
}

function kpLightbox(photos, start) {
  let index = start;
  const dialog = element("dialog", "kp-lightbox");
  const figure = element("figure");
  const caption = element("figcaption");
  const prev = element("button", "kp-lightbox-nav is-prev", "‹");
  const next = element("button", "kp-lightbox-nav is-next", "›");
  const close = element("button", "kp-lightbox-close", "✕");
  prev.setAttribute("aria-label", "Previous photo");
  next.setAttribute("aria-label", "Next photo");
  close.setAttribute("aria-label", "Close");
  const draw = () => {
    const photo = photos[index];
    const img = element("img");
    img.src = photo.url;
    img.alt = photo.title;
    img.referrerPolicy = "no-referrer";
    caption.replaceChildren(element("strong", "", photo.title));
    const credit = photo.credit ? idolsPhotoCredit(photo.credit) : null;
    if (credit) caption.append(" · ", ...credit.childNodes);
    if (photo.href) caption.append(" · ", kpLink(photo.href, "Profile"));
    figure.replaceChildren(img, caption);
  };
  prev.addEventListener("click", () => { index = (index - 1 + photos.length) % photos.length; draw(); });
  next.addEventListener("click", () => { index = (index + 1) % photos.length; draw(); });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") prev.click();
    if (event.key === "ArrowRight") next.click();
  });
  dialog.addEventListener("close", () => dialog.remove());
  dialog.append(close, prev, figure, next);
  document.body.append(dialog);
  draw();
  dialog.showModal();
}
