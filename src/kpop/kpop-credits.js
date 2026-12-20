// K-pop hub: Producer Explorer, contributor pages (K-pop view; the full profile is in Music Lab), the creative network
// graph, producer comparison, contributors by role and the Discover engine. Every connection is a real MusicBrainz
// credit; nothing is scored for "quality".

const kpExplorerState = { q: "", role: "production", from: "", to: "", min: 3, shown: 60, sort: "credits" };

async function kpProducerExplorer(body) {
  body.replaceChildren(kpHeader("Producer Explorer", [["K-pop", "#kpop"], ["Credits"]]), kpSkeleton(400));
  const index = await mcIndex();
  const people = index.list.filter((e) => e.cr > 0 || (e.t === "contributor" && e.lab));
  const controls = element("div", "kp-controls");
  const q = element("input");
  q.type = "search";
  q.placeholder = "Name or alias";
  q.value = kpExplorerState.q;
  q.setAttribute("aria-label", "Search contributors");
  const role = element("select");
  role.setAttribute("aria-label", "Role");
  for (const [value, label] of [["", "Any role"], ...mcRoles.filter(([r]) => r !== "other")]) { const o = element("option", "", label); o.value = value; role.append(o); }
  role.value = kpExplorerState.role;
  const min = element("input");
  min.type = "number";
  min.min = "0";
  min.value = String(kpExplorerState.min);
  min.setAttribute("aria-label", "Minimum credits");
  const active = element("select");
  active.setAttribute("aria-label", "Active");
  for (const [value, label] of [["", "Any period"], [String(new Date().getFullYear() - 1), "Active last 2 years"], ["2015", "Active since 2015"]]) { const o = element("option", "", label); o.value = value; active.append(o); }
  active.value = kpExplorerState.from;
  const sort = element("select");
  sort.setAttribute("aria-label", "Sort");
  for (const [value, label] of [["credits", "Most credits in role"], ["recent", "Most recent"], ["name", "Name"]]) { const o = element("option", "", label); o.value = value; sort.append(o); }
  sort.value = kpExplorerState.sort;
  const field = (label, input) => { const w = element("label", "kp-field", label); w.append(input); return w; };
  controls.append(field("Search", q), field("Role", role), field("Min. credits", min), field("Active", active), field("Sort", sort));
  const grid = element("div", "kp-person-grid");
  const count = element("p", "kp-count");
  const more = element("button", "kp-button", "Show more");
  more.type = "button";
  more.addEventListener("click", () => { kpExplorerState.shown += 60; draw(); });
  const following = new Set((typeof musicLabGetState === "function" ? musicLabGetState().items : []).filter((i) => i.following || i.favorite).map((i) => i.key.slice(7)));
  const draw = () => {
    Object.assign(kpExplorerState, { q: q.value, role: role.value, min: Number(min.value) || 0, from: active.value, sort: sort.value });
    const value = (e) => role.value ? (e.roles?.[role.value] || 0) : (e.cr || 0);
    let list = people.filter((e) => value(e) >= kpExplorerState.min && (!active.value || (e.y?.[1] || "0") >= active.value));
    if (q.value.trim()) list = mcRank(list, q.value, { limit: 1000 }).map((h) => h.record);
    else list.sort((a, b) => sort.value === "name" ? a.n.localeCompare(b.n) : sort.value === "recent" ? String(b.y?.[1] || "").localeCompare(String(a.y?.[1] || "")) || value(b) - value(a) : value(b) - value(a));
    count.textContent = `${list.length.toLocaleString()} contributors`;
    grid.replaceChildren(...list.slice(0, kpExplorerState.shown).map((e) => kpPersonCard(e, value(e), role.value, following.has(e.lab) || following.has(e.mb))));
    if (!list.length) grid.append(kpEmpty("No one matches. Lower the minimum or pick another role."));
    more.hidden = list.length <= kpExplorerState.shown;
  };
  for (const input of [role, min, active, sort]) input.addEventListener("change", () => { kpExplorerState.shown = 60; draw(); });
  let timer;
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { kpExplorerState.shown = 60; draw(); }, 150); });
  const intro = element("div", "kp-explorer-intro");
  intro.append(element("p", "", "Producers, songwriters, composers, arrangers and engineers credited on K-pop releases. Each card's K-pop view lists their credits by artist and year; "),
    kpLink("#music/people", "Music Lab"), document.createTextNode(" has their full cross-genre profile."));
  body.replaceChildren(kpHeader("Producer Explorer", [["K-pop", "#kpop"], ["Credits"]], { sub: "Built from MusicBrainz credits on directory artists' releases, joined with Music Lab's producer database." }), intro, controls, count, grid, more, kpCoverageNote(index));
  draw();
}

function kpPersonCard(entity, value, role, followed = false) {
  const card = element("article", "kp-person-card");
  card.append(kpPortrait(entity.img, entity.n, "md"));
  const text = element("div", "kp-person-text");
  const name = kpLink(mcKpopPersonHref(entity), entity.n, "kp-strong-link");
  text.append(name);
  if (entity.ko && entity.ko !== entity.n) text.append(element("span", "kp-hangul", entity.ko));
  const roles = Object.entries(entity.roles || {}).filter(([r]) => r !== "other" && r !== "performance").slice(0, 3).map(([r, n]) => `${mcRoleLabels[r]} ${n}`).join(" · ");
  text.append(element("small", "", roles || (entity.lab ? "Music Lab profile" : "")));
  if (entity.y?.length) text.append(element("small", "", `K-pop credits ${entity.y[0]}–${entity.y[1]}`));
  const actions = element("div", "kp-actions");
  actions.append(kpLink(mcPersonHref(entity), "Explore in Music Lab", "kp-button is-small"));
  if (["group", "idol", "soloist"].includes(entity.t)) actions.append(kpLink(`#kpop/artist/${entity.id}`, "Artist profile", "kp-button is-small is-ghost"));
  text.append(actions);
  card.append(text);
  if (role && value) card.append(element("b", "kp-person-count", String(value)));
  if (followed) card.append(element("span", "kp-fav-mark", "★"));
  return card;
}

/** K-pop view of a contributor: credits by artist and year, collaborators, with a prominent Music Lab link. */
async function kpPersonPage(body, id) {
  body.replaceChildren(kpSkeleton(420));
  const [detail, index, names] = await Promise.all([mcContributor(id), mcIndex(), kpNames()]);
  const entity = detail?.entity || index.byId.get(id) || index.byLab.get(id) || index.byMb.get(id);
  if (!detail && !entity) {
    body.replaceChildren(kpHeader("Contributor not found", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"]]), kpEmpty("This person isn't credited on any release in the database yet.", kpLink(`#music/person/${id}`, "Try Music Lab", "kp-button")));
    return;
  }
  kpRemember({ href: `#kpop/credits/person/${encodeURIComponent(entity?.id || id)}`, title: entity?.n || detail.n, kind: "contributor" });
  const page = element("article", "kp-person-page");
  const hero = element("header", "kp-person-hero");
  hero.append(kpPortrait(entity?.img, entity?.n || detail.n, "xl"));
  const text = element("div");
  const crumbs = element("nav", "kp-crumbs");
  crumbs.setAttribute("aria-label", "Breadcrumb");
  crumbs.append(kpLink("#kpop", "K-pop"), " / ", kpLink("#kpop/credits", "Producer Explorer"), " / ", element("span", "", entity?.n || detail.n));
  text.append(crumbs, element("span", "kp-kicker", "Producer / songwriter · K-pop credits"), element("h2", "kp-page-title", entity?.n || detail.n));
  if (detail?.ko || entity?.ko) text.append(element("p", "kp-hangul is-large", detail?.ko || entity?.ko));
  const aliases = [...new Set([...(detail?.aka || []), ...(entity?.aka || [])])].filter((a) => a && a !== (entity?.n || detail.n));
  if (aliases.length) text.append(element("p", "kp-page-sub", `Also credited as ${aliases.slice(0, 6).join(", ")}`));
  const actions = element("div", "kp-actions");
  actions.append(kpLink(mcPersonHref(entity || { mb: id }), "Explore in Music Lab →", "kp-button is-primary"));
  if (entity && (entity.lab || entity.mb)) actions.append(kpFavButton({ key: `person:${entity.lab || entity.mb}`, title: entity.n, subtitle: "Producer / songwriter", image: entity.img || "" }, { label: "Follow producer" }));
  actions.append(kpLink(`#kpop/credits/network/${encodeURIComponent(entity?.id || id)}`, "Creative network", "kp-button"), kpLink(`#kpop/credits/compare/${encodeURIComponent(entity?.id || id)}`, "Compare", "kp-button is-ghost"));
  if (["group", "idol", "soloist"].includes(entity?.t)) actions.append(kpLink(`#kpop/artist/${entity.id}`, "Artist profile", "kp-button is-ghost"));
  text.append(actions);
  hero.append(text);
  page.append(hero);
  if (!detail?.credits?.length) {
    page.append(kpEmpty("No K-pop credits collected for this person yet. Their Music Lab profile covers their other work."));
    body.replaceChildren(page);
    return;
  }
  const stats = element("div", "kp-stat-row");
  const releases = new Set(detail.credits.map((c) => c[1]));
  const songs = new Set(detail.credits.map((c) => c[0]));
  const years = Object.keys(detail.years || {});
  stats.append(kpStat("Songs", String(songs.size)), kpStat("Releases", String(releases.size)), kpStat("Artists", String(detail.artists.length)), kpStat("Active", years.length ? `${years[0]}–${years[years.length - 1]}` : "–"));
  page.append(stats);
  const grid = element("div", "kp-two is-wide-left");
  const left = element("div");
  left.append(await kpCreditList(detail, { title: "Credits" }));
  const right = element("aside");
  const roleCard = kpSection("Roles");
  roleCard.append(kpBars(Object.entries(detail.roles || {}).map(([r, n]) => ({ label: mcRoleLabels[r] || r, value: n })), { format: (v) => `${v}` }));
  right.append(roleCard);
  const yearCard = kpSection("Credits by year");
  yearCard.append(kpBars(Object.entries(detail.years || {}).map(([y, n]) => ({ label: y, value: n }))));
  right.append(yearCard);
  const artistCard = kpSection("Most frequent artists");
  artistCard.append(kpBars(detail.artists.slice(0, 10).map(([aid, n]) => ({ label: names.get(aid) || aid, value: n, href: index.byId.get(aid) ? mcHref(index.byId.get(aid)) : "" }))));
  right.append(artistCard);
  const coCard = kpSection("Frequent collaborators", { kicker: "Credited on the same songs" });
  coCard.append(detail.co.length ? kpBars(detail.co.slice(0, 12).map(([cid, n]) => { const e = index.byId.get(cid); return { label: e?.n || cid, value: n, href: e ? mcKpopPersonHref(e) : "" }; }), { format: (v) => `${v} song${v === 1 ? "" : "s"}` }) : kpEmpty("No shared credits yet."));
  right.append(coCard);
  grid.append(left, right);
  page.append(grid);
  body.replaceChildren(page);
}

/** A contributor's credits grouped by release, filterable by role and artist. */
async function kpCreditList(detail, { title = "Credits" } = {}) {
  const [releasesData, songs, names] = await Promise.all([mcReleases(), mcSongs(), kpNames()]);
  const card = kpSection(title);
  const byRelease = new Map();
  for (const [rec, rg, role] of detail.credits) {
    if (!byRelease.has(rg)) byRelease.set(rg, new Map());
    const songsMap = byRelease.get(rg);
    if (!songsMap.has(rec)) songsMap.set(rec, new Set());
    songsMap.get(rec).add(role);
  }
  const roles = [...new Set(detail.credits.map((c) => c[2]))];
  let role = "";
  let artist = "";
  const roleSelect = element("select");
  roleSelect.setAttribute("aria-label", "Role");
  for (const [v, t] of [["", "All roles"], ...roles.map((r) => [r, mcRoleLabels[r] || r])]) { const o = element("option", "", t); o.value = v; roleSelect.append(o); }
  const artistSelect = element("select");
  artistSelect.setAttribute("aria-label", "Artist");
  for (const [v, t] of [["", "All artists"], ...detail.artists.map(([aid, n]) => [aid, `${names.get(aid) || aid} (${n})`])]) { const o = element("option", "", t); o.value = v; artistSelect.append(o); }
  const list = element("ol", "kp-credit-releases");
  const draw = () => {
    list.replaceChildren();
    const rows = [...byRelease].map(([rg, songsMap]) => ({ rg, release: releasesData.byId.get(rg), songsMap }))
      .filter((row) => !artist || (row.release?.artists || []).includes(artist))
      .sort((a, b) => String(b.release?.date || "").localeCompare(String(a.release?.date || "")));
    for (const row of rows) {
      const entries = [...row.songsMap].filter(([, set]) => !role || set.has(role));
      if (!entries.length) continue;
      const li = element("li");
      const head = kpLink(`#kpop/release/${row.rg}`, "", "kp-credit-release-head");
      head.append(kpCover(row.rg, row.release?.title, 250, "kp-search-cover"));
      const t = element("span");
      t.append(element("strong", "", row.release?.title || "Release"), element("small", "", [(row.release?.artists || []).map((a) => names.get(a)).filter(Boolean).join(", "), row.release?.type, kpDate(row.release?.date)].filter(Boolean).join(" · ")));
      head.append(t);
      li.append(head);
      const ul = element("ul", "kp-credit-songs");
      for (const [rec, set] of entries) {
        const s = element("li");
        s.append(kpLink(`#kpop/song/${rec}`, songs.byId.get(rec)?.title || "Song"), element("small", "", ` ${[...set].map((r) => mcRoleLabels[r] || r).join(", ")}`));
        ul.append(s);
      }
      li.append(ul);
      list.append(li);
    }
    if (!list.childElementCount) list.append(element("li", "", "No credits match."));
  };
  roleSelect.addEventListener("change", () => { role = roleSelect.value; draw(); });
  artistSelect.addEventListener("change", () => { artist = artistSelect.value; draw(); });
  const controls = element("div", "kp-controls");
  controls.append(roleSelect, artistSelect);
  card.append(controls, list);
  draw();
  return card;
}

// ---------- contributors by role (directors, choreographers, engineers…) ----------

async function kpRolesView(body, role = "arrangement") {
  const index = await mcIndex();
  const tabs = element("div", "kp-chip-list");
  for (const [value, label] of mcRoles.filter(([r]) => !["other", "performance"].includes(r))) tabs.append(kpLink(`#kpop/credits/roles/${value}`, label, `kp-chip${value === role ? " is-active" : ""}`));
  const people = index.list.filter((e) => e.roles?.[role]).sort((a, b) => b.roles[role] - a.roles[role]).slice(0, 120);
  const grid = element("div", "kp-person-grid");
  for (const e of people) grid.append(kpPersonCard(e, e.roles[role], role));
  body.replaceChildren(kpHeader(`${mcRoleLabels[role] || role}`, [["K-pop", "#kpop"], ["Credits", "#kpop/credits"], ["By role"]], { sub: "Everyone credited in this role on K-pop releases in the database." }), tabs, people.length ? grid : kpEmpty("No one credited in this role yet."),
    kpNote("Music video directors, choreographers, photographers and art directors are rarely documented on MusicBrainz, so they appear only when they are. Add the ones you know as corrections on a song; they stay labelled as your additions."));
}

// ---------- creative network ----------

async function kpNetworkView(body, seedId) {
  body.replaceChildren(kpHeader("Creative network", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"], ["Network"]]), kpSkeleton(480));
  const [edges, index] = await Promise.all([mcGraph(), mcIndex()]);
  const pickDefault = () => {
    const counts = new Map();
    for (const [a, b, w] of edges) { counts.set(a, (counts.get(a) || 0) + w); counts.set(b, (counts.get(b) || 0) + w); }
    return [...counts].sort((x, y) => y[1] - x[1])[0]?.[0];
  };
  const seed = (seedId && (index.byId.get(seedId) || index.byLab.get(seedId) || index.byMb.get(seedId))?.id) || pickDefault();
  if (!seed) { body.replaceChildren(kpHeader("Creative network", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"]]), kpEmpty("The network needs credits from MusicBrainz; they're still being collected.")); return; }
  const state = { kinds: ["credit", "co"], limit: 10, expanded: new Set([seed]), pathTo: "" };
  const controls = element("div", "kp-controls");
  const seedSearch = kpEntityPicker(index, "Start from an artist or producer", (entity) => { location.hash = `#kpop/credits/network/${encodeURIComponent(entity.id)}`; });
  const kindSeg = kpSeg([["both", "Credits & collaborations"], ["credit", "Artist ↔ contributor"], ["co", "Contributor ↔ contributor"]], "both", (value) => { state.kinds = value === "both" ? ["credit", "co"] : [value]; draw(); }, "Connection type");
  const limit = element("input");
  limit.type = "range";
  limit.min = "4";
  limit.max = "20";
  limit.value = "10";
  limit.setAttribute("aria-label", "Connections per node");
  limit.addEventListener("input", () => { state.limit = Number(limit.value); draw(); });
  const pathPicker = kpEntityPicker(index, "Shortest path to…", (entity) => { state.pathTo = entity.id; draw(); });
  controls.append(seedSearch, kindSeg, kpWrapField("Connections per node", limit), pathPicker);
  const stage = element("div", "kp-graph-stage");
  const info = element("div", "kp-graph-info");
  const pathBox = element("div", "kp-graph-path");
  const draw = () => {
    const nodes = new Map();
    const links = [];
    const add = (id, depth) => { if (!nodes.has(id)) nodes.set(id, { id, depth, entity: index.byId.get(id) }); };
    add(seed, 0);
    for (const id of state.expanded) {
      add(id, id === seed ? 0 : 1);
      for (const n of mcNeighbours(edges, id, { kinds: state.kinds, limit: state.limit })) {
        if (nodes.size >= 60 && !nodes.has(n.id)) continue;
        add(n.id, (nodes.get(id)?.depth || 0) + 1);
        links.push([id, n.id, n.weight, n.kind]);
      }
    }
    let path = [];
    if (state.pathTo) {
      path = mcShortestPath(edges.filter((e) => state.kinds.includes(e[3])), seed, state.pathTo, 6);
      path.forEach((id, i) => { add(id, i); if (i) links.push([path[i - 1], id, 1, "path"]); });
      pathBox.replaceChildren();
      if (path.length) {
        pathBox.append(element("strong", "", "Shortest connection: "));
        path.forEach((id, i) => pathBox.append(...(i ? [" → "] : []), kpLink(kpNodeHref(index.byId.get(id), id), index.byId.get(id)?.n || id)));
      } else pathBox.append(`No connection within six steps between ${index.byId.get(seed)?.n} and ${index.byId.get(state.pathTo)?.n}.`);
    }
    stage.replaceChildren(kpForceGraph([...nodes.values()], links, { seed, path: new Set(path), onExpand: (id) => { state.expanded.add(id); draw(); }, onSelect: (node) => kpGraphInfo(info, node, edges, index) }));
    kpGraphInfo(info, nodes.get(seed), edges, index);
  };
  body.replaceChildren(kpHeader("Creative network", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"], ["Network"]], { sub: "Artists and the people credited on their songs, and contributors credited together. Click a node for details; double-click (or press Enter) to expand it. Drag to pan, scroll or pinch to zoom." }),
    controls, pathBox, element("div", "kp-graph-wrap"));
  const wrap = body.querySelector(".kp-graph-wrap");
  wrap.append(stage, info);
  body.append(kpNote("Edges are real credits from MusicBrainz: an artist–contributor edge counts songs credited; a contributor–contributor edge counts songs they're both credited on (2 or more). At most 60 nodes show at once."));
  draw();
}

function kpNodeHref(entity, id) {
  if (!entity) return `#music/person/${id}`;
  return ["group", "idol", "soloist"].includes(entity.t) ? `#kpop/artist/${entity.id}` : mcKpopPersonHref(entity);
}

function kpWrapField(label, input) {
  const wrap = element("label", "kp-field", label);
  wrap.append(input);
  return wrap;
}

/** A small autocomplete over the registry for pickers. */
function kpEntityPicker(index, placeholder, onPick, types = null) {
  const wrap = element("div", "kp-picker");
  const input = element("input");
  input.type = "search";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  const list = element("ul", "kp-search-results");
  list.hidden = true;
  input.addEventListener("input", () => {
    const hits = mcRank(index.list.filter((e) => !types || types.includes(e.t)), input.value, { limit: 8 });
    list.replaceChildren(...hits.map(({ record }) => {
      const li = element("li", "kp-search-item");
      li.append(kpPortrait(record.img, record.n, "xs"));
      const t = element("span", "kp-search-text");
      t.append(element("strong", "", record.n), element("small", "", kpTypeLabel(record.t)));
      li.append(t);
      li.addEventListener("mousedown", (event) => { event.preventDefault(); input.value = record.n; list.hidden = true; onPick(record); });
      return li;
    }));
    list.hidden = !hits.length;
  });
  input.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 150));
  wrap.append(input, list);
  return wrap;
}

function kpGraphInfo(box, node, edges, index) {
  if (!node) return;
  const entity = node.entity || index.byId.get(node.id);
  box.replaceChildren();
  box.append(kpPortrait(entity?.img, entity?.n || node.id, "lg"), element("strong", "kp-graph-name", entity?.n || node.id), element("small", "", kpTypeLabel(entity?.t || "contributor")));
  const top = mcNeighbours(edges, node.id, { limit: 6 });
  if (top.length) {
    const ul = element("ul", "kp-mini-list is-plain");
    for (const n of top) { const e = index.byId.get(n.id); const li = element("li"); li.append(kpLink(kpNodeHref(e, n.id), e?.n || n.id), element("small", "", ` ${n.weight} song${n.weight === 1 ? "" : "s"}`)); ul.append(li); }
    box.append(ul);
  }
  const actions = element("div", "kp-actions");
  actions.append(kpLink(kpNodeHref(entity, node.id), "Open profile", "kp-button is-small"));
  if (entity && entity.t === "contributor") actions.append(kpLink(mcPersonHref(entity), "Music Lab", "kp-button is-small is-ghost"));
  box.append(actions);
}

/** A small force-directed SVG graph (no library): nodes [{ id, depth, entity }], links [[a, b, weight, kind]]. */
function kpForceGraph(nodes, links, { seed, path = new Set(), onExpand, onSelect }) {
  const width = 900;
  const height = 620;
  const svg = kpSvg("svg", { viewBox: `0 0 ${width} ${height}`, class: "kp-graph", role: "img", "aria-label": `Network of ${nodes.length} artists and contributors` });
  const view = kpSvg("g");
  svg.append(view);
  const pos = new Map();
  nodes.forEach((n, i) => {
    const angle = (i / nodes.length) * Math.PI * 2;
    const r = n.id === seed ? 0 : 120 + n.depth * 90;
    pos.set(n.id, { x: width / 2 + Math.cos(angle) * r, y: height / 2 + Math.sin(angle) * r, vx: 0, vy: 0 });
  });
  const linkPairs = links.filter(([a, b]) => pos.has(a) && pos.has(b));
  for (let step = 0; step < 220; step += 1) {
    for (const a of nodes) for (const b of nodes) {
      if (a === b) continue;
      const pa = pos.get(a.id), pb = pos.get(b.id);
      const dx = pa.x - pb.x, dy = pa.y - pb.y;
      const d2 = Math.max(80, dx * dx + dy * dy);
      const f = 2600 / d2;
      pa.vx += dx * f / Math.sqrt(d2);
      pa.vy += dy * f / Math.sqrt(d2);
    }
    for (const [a, b, w] of linkPairs) {
      const pa = pos.get(a), pb = pos.get(b);
      const dx = pb.x - pa.x, dy = pb.y - pa.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d - (110 - Math.min(40, w * 3))) * 0.02;
      pa.vx += (dx / d) * f; pa.vy += (dy / d) * f;
      pb.vx -= (dx / d) * f; pb.vy -= (dy / d) * f;
    }
    for (const n of nodes) {
      const p = pos.get(n.id);
      if (n.id === seed) { p.x = width / 2; p.y = height / 2; p.vx = p.vy = 0; continue; }
      p.vx += (width / 2 - p.x) * 0.002;
      p.vy += (height / 2 - p.y) * 0.002;
      p.x += p.vx * 0.6; p.y += p.vy * 0.6;
      p.vx *= 0.7; p.vy *= 0.7;
      p.x = Math.max(30, Math.min(width - 30, p.x));
      p.y = Math.max(24, Math.min(height - 24, p.y));
    }
  }
  const maxW = Math.max(1, ...linkPairs.map((l) => l[2]));
  for (const [a, b, w, kind] of linkPairs) {
    const pa = pos.get(a), pb = pos.get(b);
    const line = kpSvg("line", { x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, class: `kp-edge is-${kind}${path.has(a) && path.has(b) ? " is-path" : ""}`, "stroke-width": String(1 + (w / maxW) * 4) });
    line.append(kpSvg("title", {}, `${w} song${w === 1 ? "" : "s"}`));
    view.append(line);
  }
  for (const n of nodes) {
    const p = pos.get(n.id);
    const isArtist = ["group", "idol", "soloist"].includes(n.entity?.t);
    const g = kpSvg("g", { class: `kp-node${isArtist ? " is-artist" : ""}${n.id === seed ? " is-seed" : ""}${path.has(n.id) ? " is-path" : ""}`, transform: `translate(${p.x},${p.y})`, tabindex: "0", role: "button",
      "aria-label": `${n.entity?.n || n.id}, ${kpTypeLabel(n.entity?.t || "contributor")}. Enter to expand.` });
    g.append(kpSvg(isArtist ? "rect" : "circle", isArtist ? { x: -9, y: -9, width: 18, height: 18, rx: 4 } : { r: n.id === seed ? 12 : 8 }));
    g.append(kpSvg("text", { y: 22, "text-anchor": "middle" }, (n.entity?.n || n.id).slice(0, 22)));
    g.addEventListener("click", () => onSelect(n));
    g.addEventListener("dblclick", () => onExpand(n.id));
    g.addEventListener("keydown", (event) => { if (event.key === "Enter") { onSelect(n); onExpand(n.id); } });
    view.append(g);
  }
  // Pan and zoom.
  let scale = 1, tx = 0, ty = 0, drag = null;
  const apply = () => view.setAttribute("transform", `translate(${tx},${ty}) scale(${scale})`);
  svg.addEventListener("wheel", (event) => { event.preventDefault(); const k = event.deltaY < 0 ? 1.12 : 1 / 1.12; scale = Math.max(0.4, Math.min(3, scale * k)); apply(); }, { passive: false });
  svg.addEventListener("pointerdown", (event) => { if (event.target.closest(".kp-node")) return; drag = { x: event.clientX, y: event.clientY, tx, ty }; svg.setPointerCapture(event.pointerId); });
  svg.addEventListener("pointermove", (event) => { if (!drag) return; const rect = svg.getBoundingClientRect(); tx = drag.tx + (event.clientX - drag.x) * (width / rect.width); ty = drag.ty + (event.clientY - drag.y) * (height / rect.height); apply(); });
  svg.addEventListener("pointerup", () => { drag = null; });
  const wrap = element("div", "kp-graph-box");
  const zoom = element("div", "kp-graph-zoom");
  for (const [label, k] of [["+", 1.25], ["−", 0.8], ["Reset", 0]]) {
    const b = element("button", "kp-button is-small", label);
    b.type = "button";
    b.addEventListener("click", () => { if (!k) { scale = 1; tx = ty = 0; } else scale = Math.max(0.4, Math.min(3, scale * k)); apply(); });
    zoom.append(b);
  }
  wrap.append(svg, zoom);
  return wrap;
}

// ---------- compare producers ----------

async function kpCompareView(body, preset = "") {
  body.replaceChildren(kpHeader("Compare producers", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"], ["Compare"]]), kpSkeleton(300));
  const index = await mcIndex();
  const ids = decodeURIComponent(preset || "").split(",").filter(Boolean).slice(0, 4);
  const chosen = ids.map((id) => index.byId.get(id) || index.byLab.get(id) || index.byMb.get(id)).filter(Boolean);
  const picker = kpEntityPicker(index, "Add a producer, writer or idol", (entity) => {
    const next = [...new Set([...chosen.map((e) => e.id), entity.id])].slice(0, 4);
    location.hash = `#kpop/credits/compare/${encodeURIComponent(next.join(","))}`;
  });
  const chips = element("div", "kp-chip-list");
  for (const e of chosen) {
    const chip = kpLink(`#kpop/credits/compare/${encodeURIComponent(chosen.filter((x) => x !== e).map((x) => x.id).join(","))}`, `${e.n} ✕`, "kp-chip is-active");
    chip.setAttribute("aria-label", `Remove ${e.n}`);
    chips.append(chip);
  }
  const head = kpHeader("Compare producers", [["K-pop", "#kpop"], ["Credits", "#kpop/credits"], ["Compare"]], { sub: "Up to four people side by side: credited songs, roles, active years, artists in common and shared partners. No quality scores; only counts of documented credits." });
  if (chosen.length < 2) { body.replaceChildren(head, picker, chips, kpEmpty("Pick at least two people to compare.")); return; }
  const details = await Promise.all(chosen.map((e) => mcContributor(e.id)));
  const names = await kpNames();
  const page = element("div", "kp-compare");
  const table = element("div", "kp-table-wrap");
  const t = element("table", "kp-table");
  const header = element("tr");
  header.append(element("th", "", ""), ...chosen.map((e) => { const th = element("th"); th.append(kpLink(mcKpopPersonHref(e), e.n)); return th; }));
  t.append(header);
  const row = (label, values) => { const tr = element("tr"); tr.append(element("th", "", label), ...values.map((v) => element("td", "", v))); t.append(tr); };
  row("Credited songs", details.map((d) => String(new Set((d?.credits || []).map((c) => c[0])).size)));
  row("Releases", details.map((d) => String(new Set((d?.credits || []).map((c) => c[1])).size)));
  row("Artists", details.map((d) => String(d?.artists?.length || 0)));
  row("Active years", details.map((d) => { const y = Object.keys(d?.years || {}); return y.length ? `${y[0]}–${y[y.length - 1]}` : "–"; }));
  const thisYear = String(new Date().getFullYear());
  row(`Credits in ${Number(thisYear) - 1}–${thisYear}`, details.map((d) => String((d?.years?.[thisYear] || 0) + (d?.years?.[String(Number(thisYear) - 1)] || 0))));
  row("Main roles", details.map((d) => Object.entries(d?.roles || {}).slice(0, 3).map(([r, n]) => `${mcRoleLabels[r]} ${n}`).join(", ")));
  table.append(t);
  page.append(table);
  // Role shares radar.
  const radarRoles = ["production", "composition", "lyrics", "arrangement", "vocalProduction", "mixing"];
  const series = details.map((d, i) => {
    const total = Object.values(d?.roles || {}).reduce((s, n) => s + n, 0) || 1;
    return { label: chosen[i].n, values: radarRoles.map((r) => (d?.roles?.[r] || 0) / total), className: `is-c${i}` };
  });
  const radarCard = kpSection("Role mix", { kicker: "Share of each person's credits by role" });
  radarCard.append(kpRadar(radarRoles.map((r) => mcRoleLabels[r]), series), kpLegend(series));
  // Credits by year.
  const yearCard = kpSection("Credits by year");
  const yearSeries = details.map((d, i) => ({ label: chosen[i].n, points: Object.entries(d?.years || {}).map(([y, n]) => [Number(y), n]), className: `is-c${i}` }));
  yearCard.append(kpLineChart(yearSeries, { xFormat: (x) => String(Math.round(x)), yFormat: (y) => String(Math.round(y)), label: "Credits by year" }), kpLegend(yearSeries));
  const charts = element("div", "kp-two");
  charts.append(radarCard, yearCard);
  page.append(charts);
  // Shared artists heatmap.
  const artistSets = details.map((d) => new Map(d?.artists || []));
  const allArtists = [...new Set(artistSets.flatMap((m) => [...m.keys()]))].map((aid) => ({ aid, total: artistSets.reduce((s, m) => s + (m.get(aid) || 0), 0), shared: artistSets.filter((m) => m.has(aid)).length }))
    .sort((a, b) => b.shared - a.shared || b.total - a.total).slice(0, 18);
  const heat = kpSection("Artists heatmap", { kicker: "Songs credited per artist; artists shared by several people first" });
  const ht = element("table", "kp-heatmap");
  const hh = element("tr");
  hh.append(element("th", "", "Artist"), ...chosen.map((e) => element("th", "", e.n)));
  ht.append(hh);
  const maxCell = Math.max(1, ...allArtists.flatMap((a) => artistSets.map((m) => m.get(a.aid) || 0)));
  for (const a of allArtists) {
    const tr = element("tr");
    const name = element("th");
    name.append(kpLink(`#kpop/artist/${a.aid}`, names.get(a.aid) || a.aid));
    tr.append(name);
    for (const m of artistSets) {
      const v = m.get(a.aid) || 0;
      const td = element("td", "", v ? String(v) : "");
      td.style.setProperty("--a", String(v / maxCell));
      tr.append(td);
    }
    ht.append(tr);
  }
  heat.append(ht);
  page.append(heat);
  // Shared partners and overlapping songs.
  const coSets = details.map((d) => new Set((d?.co || []).map(([cid]) => cid)));
  const sharedPartners = [...coSets[0]].filter((cid) => coSets.every((s) => s.has(cid)) && !chosen.some((e) => e.id === cid));
  const songSets = details.map((d) => new Set((d?.credits || []).map((c) => c[0])));
  const together = [...songSets[0]].filter((rec) => songSets.every((s) => s.has(rec)));
  const overlap = kpSection("Overlap");
  overlap.append(element("p", "", `${together.length} song${together.length === 1 ? "" : "s"} credit all ${chosen.length}. ${sharedPartners.length} collaborator${sharedPartners.length === 1 ? "" : "s"} in common.`));
  if (sharedPartners.length) { const ul = element("ul", "kp-chip-list"); for (const cid of sharedPartners.slice(0, 20)) { const e = index.byId.get(cid); ul.append(kpLink(e ? mcKpopPersonHref(e) : "#", e?.n || cid, "kp-chip")); } overlap.append(ul); }
  if (together.length) {
    const songs = await mcSongs();
    const ul = element("ul", "kp-mini-list is-plain");
    for (const rec of together.slice(0, 12)) { const s = songs.byId.get(rec); const li = element("li"); li.append(kpLink(`#kpop/song/${rec}`, s?.title || rec), element("small", "", ` ${(s?.artists || []).map((a) => names.get(a)).filter(Boolean).join(", ")}`)); ul.append(li); }
    overlap.append(ul);
  }
  page.append(overlap);
  const lab = element("p", "kp-note");
  lab.append("For deeper comparison across all genres, open ", kpLink(`#music/research/compare`, "Music Lab's compare tool"), ".");
  body.replaceChildren(head, picker, chips, page, lab);
}

/** Radar chart: axes labels, series [{ label, values (0..1), className }]. */
function kpRadar(labels, series) {
  const size = 320, cx = 160, cy = 160, r = 110;
  const svg = kpSvg("svg", { viewBox: `-60 -10 ${size + 120} ${size + 20}`, class: "kp-radar", role: "img", "aria-label": `Role mix: ${series.map((s) => s.label).join(", ")}` });
  const point = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / labels.length; return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v]; };
  for (const ring of [0.25, 0.5, 0.75, 1]) svg.append(kpSvg("polygon", { points: labels.map((_, i) => point(i, ring).join(",")).join(" "), class: "kp-radar-ring" }));
  labels.forEach((label, i) => {
    const [x, y] = point(i, 1);
    svg.append(kpSvg("line", { x1: cx, y1: cy, x2: x, y2: y, class: "kp-radar-ring" }));
    const [lx, ly] = point(i, 1.18);
    svg.append(kpSvg("text", { x: lx, y: ly + 4, "text-anchor": lx < cx - 5 ? "end" : lx > cx + 5 ? "start" : "middle", class: "kp-axis" }, label));
  });
  const max = Math.max(0.01, ...series.flatMap((s) => s.values));
  for (const s of series) svg.append(kpSvg("polygon", { points: s.values.map((v, i) => point(i, v / max).join(",")).join(" "), class: `kp-radar-shape ${s.className}` }));
  return svg;
}

// ---------- discover ----------

/** Seeds from your activity: favorite artists, followed/favorite people (Music Lab), rated and owned releases. */
async function kpSeeds() {
  const index = await mcIndex();
  const state = kpopGetState();
  const lab = typeof musicLabGetState === "function" ? musicLabGetState().items : [];
  const artists = new Set(state.favorites.filter((f) => f.id.startsWith("artist:")).map((f) => f.id.slice(7)));
  const contributors = new Set();
  for (const item of lab) {
    if (!item.key.startsWith("person:") || !(item.following || item.favorite || (item.rating || 0) >= 7)) continue;
    const e = index.byLab.get(item.key.slice(7)) || index.byMb.get(item.key.slice(7)) || index.byId.get(item.key.slice(7));
    if (e) contributors.add(e.id);
  }
  const likedReleases = lab.filter((i) => i.key.startsWith("album:") && ((i.rating || 0) >= 8 || i.favorite)).map((i) => i.key.slice(6));
  const owned = new Set(state.collection.map((c) => c.release));
  return { artists, contributors, likedReleases, owned, index };
}

/** Recommendations with reasons from documented credits; used on the Overview and in Discover. */
async function kpRecommendations(limit = 24, mode = "all") {
  const seeds = await kpSeeds();
  const { index } = seeds;
  // Add the main producers of your favorite artists and loved releases.
  for (const aid of seeds.artists) {
    const detail = await mcArtist(aid).catch(() => null);
    for (const [cid] of (detail?.top?.production || []).slice(0, 3)) seeds.contributors.add(cid);
  }
  const releasesData = await mcReleases();
  const relIdToGroup = new Map();
  for (const release of releasesData.list) relIdToGroup.set(release.id, release);
  const likedGenres = new Map();
  for (const relKey of seeds.likedReleases) {
    // Music Lab stores the release id; find its group through the version lists is costly, so genre likes use favorite artists' tags.
    void relKey;
  }
  for (const aid of seeds.artists) for (const release of releasesData.byArtist.get(aid) || []) for (const genre of release.genres || []) likedGenres.set(genre, (likedGenres.get(genre) || 0) + 1);
  if (!seeds.artists.size && !seeds.contributors.size) return [];
  const candidates = new Map();
  for (const cid of [...seeds.contributors].slice(0, 12)) {
    const detail = await mcContributor(cid).catch(() => null);
    for (const [, rg, role] of detail?.credits || []) {
      const release = relIdToGroup.get(rg);
      if (!release) continue;
      const entry = candidates.get(rg) || { ...release, contributors: [] };
      entry.contributors.push([cid, role]);
      candidates.set(rg, entry);
    }
  }
  if (mode !== "producers") for (const aid of seeds.artists) for (const release of (releasesData.byArtist.get(aid) || []).slice(0, 8)) if (!candidates.has(release.id)) candidates.set(release.id, { ...release, contributors: [] });
  const names = new Map(index.list.map((e) => [e.id, e.n]));
  const owned = new Set(seeds.owned);
  return mcRecommend([...candidates.values()].filter((r) => ["Album", "EP", "Single"].includes(r.type)), { artists: mode === "producers" ? new Set() : seeds.artists, contributors: seeds.contributors, releases: owned, likedGenres }, names, { limit });
}

async function kpDiscoverView(body, mode = "") {
  const modes = [["", "For you"], ["producer", "Because you like a producer"], ["team", "Explore a creative team"], ["bsides", "Deep cuts"], ["random", "Random album"], ["new", "New artists"],
    ["rnb", "Korean R&B"], ["hiphop", "Korean hip-hop"], ["experimental", "Experimental pop"], ["generation", "By generation"], ["year", "By year"], ["genre", "By genre"]];
  const tabs = element("div", "kp-chip-list");
  for (const [value, label] of modes) tabs.append(kpLink(`#kpop/discover${value ? `/${value}` : ""}`, label, `kp-chip${value === mode ? " is-active" : ""}`));
  const head = kpHeader("Discover", [["K-pop", "#kpop"], ["Discover"]], { sub: "Recommendations from documented connections: shared producers, writers and artists, MusicBrainz genre tags, release years and your own favorites and ratings. Each one says why it's here. No audio analysis is used." });
  const area = element("div", "kp-discover");
  body.replaceChildren(head, tabs, area);
  area.append(kpSkeleton(300));
  const [releasesData, names, index] = await Promise.all([mcReleases(), kpNames(), mcIndex()]);
  const show = (items, why, empty = "Nothing to show yet.") => {
    area.replaceChildren();
    if (!items.length) { area.append(kpEmpty(empty)); return; }
    const grid = element("div", "kp-release-grid");
    for (const item of items) {
      const card = kpReleaseCard(item.release || item, names);
      card.append(element("small", "kp-why", item.reasons ? item.reasons.join(" · ") : why(item)));
      grid.append(card);
    }
    area.append(grid);
  };
  const albums = releasesData.list.filter((r) => ["Album", "EP"].includes(r.type) && !(r.secondary || []).length);
  if (!mode) {
    const recs = await kpRecommendations(30);
    show(recs, () => "", "Favorite some artists, follow producers (★ on their pages) or rate albums, and recommendations with reasons appear here.");
  } else if (mode === "producer" || mode === "team") {
    const picker = kpEntityPicker(index, mode === "team" ? "Pick a producer to explore their team" : "Pick a producer you like", async (entity) => {
      const detail = await mcContributor(entity.id);
      const rgs = new Map();
      for (const [, rg, role] of detail?.credits || []) rgs.set(rg, [...(rgs.get(rg) || []), role]);
      let items = [...rgs].map(([rg, roles]) => ({ release: releasesData.byId.get(rg), reasons: [`${[...new Set(roles)].map((r) => mcRoleLabels[r]).join(", ")} by ${entity.n}`] })).filter((x) => x.release);
      if (mode === "team") {
        const partners = (detail?.co || []).slice(0, 5);
        const extra = [];
        for (const [cid, n] of partners) {
          const pd = await mcContributor(cid).catch(() => null);
          for (const [, rg] of pd?.credits || []) if (!rgs.has(rg) && releasesData.byId.get(rg)) extra.push({ release: releasesData.byId.get(rg), reasons: [`${index.byId.get(cid)?.n || "A collaborator"} (credited with ${entity.n} on ${n} songs)`] });
        }
        items = [...items.slice(0, 12), ...extra.slice(0, 24)];
      }
      showWithPicker(items.sort((a, b) => String(b.release.date).localeCompare(String(a.release.date))).slice(0, 48));
    }, ["contributor", "idol", "soloist"]);
    const showWithPicker = (items) => { show(items, () => ""); area.prepend(picker); };
    area.replaceChildren(picker, kpEmpty("Search for a producer, songwriter or composer."));
  } else if (mode === "bsides") {
    const pick = kpWeeklyPick(albums.filter((r) => r.credited), "deepcut-album");
    const picks = [];
    for (let i = 0; i < 12 && albums.length; i += 1) {
      const r = albums[mcHue(`${kpWeekSeed()}-deep-${i}`) % albums.length];
      if (r.credited && !picks.includes(r)) picks.push(r);
    }
    area.replaceChildren();
    const ul = element("ul", "kp-rec-list");
    for (const r of [pick, ...picks].filter(Boolean)) {
      const detail = await mcRelease(r.id).catch(() => null);
      const lead = new Set(detail?.lead || []);
      const tracks = (detail?.tr || []).filter((t) => !lead.has(t[2]) && mcFold(t[3]) !== mcFold(r.title));
      if (!tracks.length) continue;
      const t = tracks[mcHue(`${kpWeekSeed()}-${r.id}`) % tracks.length];
      const li = element("li");
      li.append(kpCover(r.id, r.title, 250, "kp-search-cover"));
      const text = element("span");
      text.append(kpLink(`#kpop/song/${t[2]}`, t[3], "kp-strong-link"), element("small", "", `From ${r.title} · ${(r.artists || []).map((a) => names.get(a)).filter(Boolean).join(", ")} · not released as a single`));
      li.append(text);
      ul.append(li);
    }
    area.append(element("p", "kp-note", "Album tracks that weren't singles, picked fresh each week from releases with credits."), ul);
  } else if (mode === "random") {
    const pool = albums.filter((r) => r.credited);
    const button = element("button", "kp-button is-primary", "Pick a random album");
    button.type = "button";
    const out = element("div");
    const roll = () => { const r = pool[Math.floor(Math.random() * pool.length)]; out.replaceChildren(r ? kpReleaseCard(r, names) : kpEmpty("No albums yet.")); };
    button.addEventListener("click", roll);
    area.replaceChildren(button, out);
    roll();
  } else if (mode === "new") {
    const directory = await kpDirectory();
    const recent = [...directory.groups.values()].filter((g) => Number(String(g.d).slice(0, 4)) >= new Date().getFullYear() - 1).sort((a, b) => String(b.d).localeCompare(String(a.d)));
    area.replaceChildren();
    const grid = element("div", "kp-directory is-grid");
    for (const g of recent.slice(0, 48)) grid.append(kpArtistCard({ id: g.id, n: g.n, ko: g.k, img: g.p, d: g.d, m: g.m, ag: g.ag, t: "group", kind: "Group", gen: kpGeneration(g.d) }));
    area.append(element("p", "kp-note", "Groups that debuted in the last two years (Wikidata debut dates)."), grid);
  } else if (["rnb", "hiphop", "experimental"].includes(mode)) {
    const patterns = { rnb: /r&b|rnb|soul|neo-soul|contemporary r&b/, hiphop: /hip hop|hip-hop|rap|trap|boom bap/, experimental: /experimental|hyperpop|art pop|avant|glitch|electronic/ };
    const items = releasesData.list.filter((r) => (r.genres || []).some((g) => patterns[mode].test(g))).slice(0, 60);
    show(items, (r) => `Tagged ${(r.genres || []).filter((g) => patterns[mode].test(g)).slice(0, 2).join(", ")} on MusicBrainz`, "No releases carry these tags yet.");
  } else if (mode === "generation") {
    const directory = await kpDirectory();
    const select = element("select");
    select.setAttribute("aria-label", "Generation");
    for (const [id, label] of kpGenerations) { const o = element("option", "", `${label} (informal)`); o.value = id; select.append(o); }
    const out = element("div");
    const draw = () => {
      const gen = kpGenerations.find((g) => g[0] === select.value);
      const ids = new Set([...directory.groups.values()].filter((g) => kpGeneration(g.d)?.[0] === gen[0]).map((g) => g.id));
      const items = albums.filter((r) => (r.artists || []).some((a) => ids.has(a))).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const grid = element("div", "kp-release-grid");
      for (const r of items.slice(0, 60)) { const c = kpReleaseCard(r, names); c.append(element("small", "kp-why", `${gen[1]} group · ${String(r.date).slice(0, 4)}`)); grid.append(c); }
      out.replaceChildren(items.length ? grid : kpEmpty("No albums for this generation yet."));
    };
    select.addEventListener("change", draw);
    area.replaceChildren(select, out);
    draw();
  } else if (mode === "year" || mode === "genre") {
    const select = element("select");
    select.setAttribute("aria-label", mode === "year" ? "Year" : "Genre");
    const values = mode === "year" ? [...new Set(albums.map((r) => String(r.date).slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse()
      : [...albums.reduce((m, r) => { for (const g of r.genres || []) m.set(g, (m.get(g) || 0) + 1); return m; }, new Map())].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([g]) => g);
    for (const v of values) { const o = element("option", "", v); o.value = v; select.append(o); }
    const out = element("div");
    const draw = () => {
      const items = albums.filter((r) => mode === "year" ? String(r.date).startsWith(select.value) : (r.genres || []).includes(select.value));
      const grid = element("div", "kp-release-grid");
      for (const r of items.slice(0, 80)) grid.append(kpReleaseCard(r, names));
      out.replaceChildren(items.length ? grid : kpEmpty("Nothing here yet."));
    };
    select.addEventListener("change", draw);
    area.replaceChildren(select, out);
    draw();
  }
}
