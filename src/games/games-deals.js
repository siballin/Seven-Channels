// Video Games hub: Deals. CheapShark (PC stores, USD, US region) for current prices, plus our own daily snapshots for
// price history (popular games, in data/games-research/prices.json, and games you check, kept in your library);
// wishlist price targets with alerts (the classic list's price-alert notifications), Game Pass additions and
// departures (Xbox's public US lists), and free-game giveaways (Epic and GamerPower). Prices are never invented:
// every figure names its store, currency and date.

const gmStoreNames = new Map();
let gmStoresPromise = null;
function gmStores() {
  gmStoresPromise ||= fetch("https://www.cheapshark.com/api/1.0/stores").then((r) => (r.ok ? r.json() : [])).then((list) => {
    for (const s of list) gmStoreNames.set(String(s.storeID), s.storeName);
    return gmStoreNames;
  }).catch(() => gmStoreNames);
  return gmStoresPromise;
}

const gmLiveDeals = new Map();
/** Live CheapShark lookup by Steam app id or title: { title, deals: [[store, price, retail, dealID]], ever: [price, day] }. */
function gmLivePrice({ steam, title }) {
  const key = steam ? `s:${steam}` : `t:${gdFold(title)}`;
  if (!gmLiveDeals.has(key)) {
    const find = steam ? `https://www.cheapshark.com/api/1.0/games?steamAppID=${encodeURIComponent(steam)}&limit=1` : `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(title)}&limit=5`;
    gmLiveDeals.set(key, Promise.all([gmStores(), fetch(find).then((r) => (r.ok ? r.json() : []))]).then(async ([stores, found]) => {
      const match = steam ? found[0] : found.find((g) => gdFold(g.external) === gdFold(title)) || null;
      if (!match) return null;
      const data = await fetch(`https://www.cheapshark.com/api/1.0/games?id=${encodeURIComponent(match.gameID)}`).then((r) => (r.ok ? r.json() : null));
      if (!data) return null;
      const deals = (data.deals || []).map((d) => [stores.get(String(d.storeID)) || `Store ${d.storeID}`, Number(d.price), Number(d.retailPrice), d.dealID]).sort((a, b) => a[1] - b[1]);
      const ever = data.cheapestPriceEver?.price ? [Number(data.cheapestPriceEver.price), new Date(data.cheapestPriceEver.date * 1000).toISOString().slice(0, 10)] : null;
      return { id: match.gameID, title: data.info?.title || title, deals, ever };
    }).catch(() => null));
  }
  return gmLiveDeals.get(key);
}

/** Remember a price you saw (one point per game per day) so history builds for games outside the shared snapshots. */
function gmRememberPrice(gameId, live) {
  if (!live?.deals?.length) return;
  const best = live.deals[0];
  const day = new Date().toISOString().slice(0, 10);
  const rec = gamesLibGetState().saved.find((s) => s.id === `price:${gameId}`) || { id: `price:${gameId}`, kind: "price", game: gameId, history: [] };
  const history = (rec.history || []).filter((p) => p[0] !== day).concat([[day, best[1], best[0], best[2]]]).slice(-365);
  gamesLibPut("saved", { ...rec, history, title: live.title });
}

function gmDealRows(deals) {
  const table = element("table", "gm-table");
  table.createTHead().insertRow().append(...["Store", "Price", "Regular", "Discount", ""].map((h) => element("th", "", h)));
  const body = table.createTBody();
  for (const [store, price, retail, dealID] of deals) {
    const tr = body.insertRow();
    const link = element("td");
    if (dealID) link.append(gmExternal(`https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(dealID)}`, "Go to store"));
    tr.append(element("td", "", store), element("td", "", gmMoney(price)), element("td", "gm-muted", gmMoney(retail)), element("td", "", retail ? `${Math.round((1 - price / retail) * 100)}%` : ""), link);
  }
  const wrap = element("div", "gm-table-wrap");
  wrap.append(table);
  return wrap;
}

/** Game page: Deals. */
function gmGameDeals(game) {
  const box = element("div");
  gmAsync(box, async () => {
    const [shared, live] = await Promise.all([gdPrices().catch(() => ({})), gmLivePrice({ steam: game.steam, title: game.name })]);
    const snap = Object.values(shared).find((p) => p.igdb === game.id || (game.steam && p.steam === game.steam));
    if (live) gmRememberPrice(game.id, live);
    const mine = gamesLibGetState().saved.find((s) => s.id === `price:${game.id}`)?.history || [];
    const history = snap?.history?.length ? snap.history : mine;
    const summary = gdPriceSummary(history, live?.ever || snap?.ever);
    const nodes = [];
    if (!live && !snap) return [gmEmpty("CheapShark lists no PC store prices for this game (it covers PC stores such as Steam, GOG, Epic, Humble and Fanatical; console stores aren't covered)."), ...gmStoreLinks(game)];
    const head = element("div", "gm-stat-row");
    head.append(gmStat(summary?.current ? gmMoney(summary.current.price) : live?.deals?.[0] ? gmMoney(live.deals[0][1]) : "—", "best current price", summary?.current?.store || live?.deals?.[0]?.[0] || ""),
      gmStat(summary?.low ? gmMoney(summary.low.price) : "—", "lowest recorded", summary?.low ? `${gmDate(summary.low.day)} · ${summary.low.source}` : ""),
      gmStat(summary?.discount !== null && summary?.discount !== undefined ? `${summary.discount}%` : "—", "off regular price"));
    nodes.push(head, gmNote("Prices in USD for the US region, from CheapShark. Editions can differ between stores."));
    if (live?.deals?.length) { const c = gmCard("Stores now", { kicker: "CheapShark" }); c.append(gmDealRows(live.deals)); nodes.push(c); }
    if (history.length > 1) {
      const c = gmCard("Price history", { kicker: snap?.history?.length ? "Daily snapshots (shared)" : "Prices you've seen here" });
      c.append(gmLineChart([{ label: "Lowest price", points: history.map((p) => [new Date(p[0]), p[1]]) }], { yFormat: (v) => `$${Math.round(v)}`, describe: `Lowest PC price over time for ${game.name}` }));
      nodes.push(c);
    } else nodes.push(gmNote("Price history builds up from daily snapshots; check back later for a chart."));
    const target = gmCard("Price target", { kicker: "Alerts through Seven Channels notifications" });
    target.append(gmPriceTargetForm(game));
    nodes.push(target);
    return nodes;
  }, { height: 240 });
  return box;
}

function gmStoreLinks(game) {
  const list = element("div", "gm-link-list");
  for (const [name, url] of Object.entries(game.stores || {})) list.append(gmExternal(url, name, "gm-link-pill"));
  return list.children.length ? [list] : [];
}

/** Uses the classic list's price alerts (games-more.js) so notifications keep working: target on the entry. */
function gmPriceTargetForm(game) {
  const form = element("form", "gm-filters");
  const entry = gdEntry(game.id);
  const input = element("input", "gm-input");
  input.type = "number";
  input.step = "0.01";
  input.min = "0";
  input.value = entry?.priceAlert?.target ?? gdLib(game.id)?.target ?? "";
  input.placeholder = "Target price (USD)";
  input.setAttribute("aria-label", "Target price");
  const save = element("button", "gm-button", "Save target");
  save.type = "submit";
  const status = element("small", "gm-muted");
  form.append(input, save, status);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const target = input.value === "" ? null : Number(input.value);
    const en = gdEntry(game.id) || gdSetStatus(game, "wishlist");
    gdPutLib(game.id, { target });
    if (target === null) delete en.priceAlert; else en.priceAlert = { ...(en.priceAlert || {}), target };
    saveEntries();
    status.textContent = target === null ? "Target removed." : `You'll be alerted when it drops to ${gmMoney(target)} (with notifications on).`;
  });
  return form;
}

async function gmWishlistPrices(limit = 50) {
  const list = gdEntries().filter((e) => e.game?.id && ["wishlist", "backlog"].includes(gdStatusOf(e)) && (gdStatusOf(e) === "wishlist" || !gdLib(e.game.id)?.owned)).slice(0, limit);
  if (!list.length) return gmEmpty("Wishlist games show their best PC price here.", gmLink("#games/database", "Find games", "gm-button"));
  const shared = await gdPrices().catch(() => ({}));
  const rows = [];
  for (const e of list.slice(0, limit)) {
    const snap = Object.values(shared).find((p) => p.igdb === e.game.id);
    const live = snap ? null : await gmLivePrice({ title: e.title });
    const best = snap?.deals?.[0] || live?.deals?.[0];
    const ever = snap?.ever || live?.ever;
    const target = gdLib(e.game.id)?.target ?? e.priceAlert?.target;
    rows.push({ e, best, ever, target });
  }
  const table = element("table", "gm-table");
  table.createTHead().insertRow().append(...["Game", "Best price", "Store", "Lowest ever", "Your target"].map((h) => element("th", "", h)));
  const body = table.createTBody();
  for (const { e, best, ever, target } of rows.sort((a, b) => (a.best ? a.best[1] / (a.best[2] || a.best[1]) : 2) - (b.best ? b.best[1] / (b.best[2] || b.best[1]) : 2))) {
    const tr = body.insertRow();
    const name = element("td");
    name.append(gmLink(`#games/game/${e.game.id}/deals`, e.title));
    const hit = best && target && best[1] <= target;
    tr.append(name, element("td", hit ? "is-hit" : "", best ? `${gmMoney(best[1])}${best[2] && best[1] < best[2] ? ` (−${Math.round((1 - best[1] / best[2]) * 100)}%)` : ""}` : "—"), element("td", "", best?.[0] || ""),
      element("td", "gm-muted", ever ? `${gmMoney(ever[0])} · ${gmDate(ever[1])}` : "—"), element("td", "", target ? `${gmMoney(target)}${hit ? " ✓" : ""}` : ""));
  }
  const wrap = element("div", "gm-table-wrap");
  wrap.append(table);
  return [wrap, gmNote("CheapShark, PC stores, USD (US region).")];
}

gmViews.deals = function deals(route) {
  if (route.sub === "wishlist") { const p = element("div"); p.append(element("h2", "gm-page-title", "Wishlist prices")); gmAsync(p, () => gmWishlistPrices(80), { height: 300 }); return p; }
  if (route.sub === "subscriptions") return gmSubscriptionsView();
  if (route.sub === "free") return gmFreeView();
  const page = element("div", "gm-deals");
  page.append(element("h2", "gm-page-title", "Deals"), gmNote("Current PC deals from CheapShark (USD, US region), and price history from our daily snapshots of popular games."));
  const live = gmCard("Top deals right now", { kicker: "CheapShark deal rating" });
  gmAsync(live, async () => {
    const [stores, deals] = await Promise.all([gmStores(), fetch("https://www.cheapshark.com/api/1.0/deals?pageSize=24&sortBy=Deal%20Rating&onSale=1").then((r) => (r.ok ? r.json() : []))]);
    if (!deals.length) return gmEmpty("CheapShark didn't return deals right now.");
    const index = await gdIndex().catch(() => null);
    const grid = element("div", "gm-deal-grid");
    for (const d of deals) {
      const g = d.steamAppID ? index?.bySteam.get(Number(d.steamAppID)) : null;
      const card = gmExternal(`https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}`, "", "gm-deal");
      if (d.thumb) { const img = document.createElement("img"); img.src = d.thumb; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; card.append(img); }
      const text = element("span");
      text.append(element("strong", "", d.title), element("small", "", `${stores.get(String(d.storeID)) || "Store"} · ${gmMoney(Number(d.salePrice))} (−${Math.round(Number(d.savings))}%) · was ${gmMoney(Number(d.normalPrice))}`));
      card.append(text);
      if (g) { const wrap = element("div", "gm-deal-wrap"); wrap.append(card, gmLink(gmGameHref(g), "Game page", "gm-mini-link")); grid.append(wrap); } else grid.append(card);
    }
    return grid;
  }, { height: 300 });
  const lows = gmCard("At or near their lowest", { kicker: "From our daily snapshots" });
  gmAsync(lows, async () => {
    const [prices, index] = await Promise.all([gdPrices(), gdIndex().catch(() => null)]);
    const rows = Object.values(prices).map((p) => ({ p, s: gdPriceSummary(p.history, p.ever) })).filter(({ s }) => s?.current && s.low && s.current.price <= s.low.price * 1.05 && s.discount > 0)
      .sort((a, b) => b.s.discount - a.s.discount).slice(0, 24);
    if (!rows.length) return gmEmpty("Nothing at a recorded low right now (or history is still building).");
    return gmBars(rows.map(({ p, s }) => [`${p.title} — ${gmMoney(s.current.price)} at ${s.current.store}`, s.discount, p.igdb && index?.byId.has(p.igdb) ? `#games/game/${p.igdb}/deals` : null]), { format: (v) => `−${v}%`, max: 100 });
  }, { height: 200 });
  page.append(live, lows);
  return page;
};

function gmSubscriptionsView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Subscriptions"), gmNote("Game Pass lists come from Xbox's public catalog feeds (US market; console and/or PC as marked). PlayStation Plus, EA Play and Ubisoft+ don't publish an open catalog feed, so they're not tracked automatically — you can mark games you play through a subscription in your library (format: Subscription)."));
  gmAsync(page, async () => {
    const sidebar = await gdSidebar();
    const pass = sidebar.gamePass?.items?.[0];
    if (!pass) return gmEmpty("No Game Pass data right now.");
    const index = await gdIndex().catch(() => null);
    const byName = new Map((index?.games || []).filter((g) => !g.type).map((g) => [g.key, g]));
    const mine = new Map(gdEntries().map((e) => [gdFold(e.title), e]));
    const nodes = [];
    for (const [key, label] of [["recent", "Recently added"], ["coming", "Coming soon"], ["leaving", "Leaving soon"]]) {
      const list = pass[key] || [];
      if (!list.length) continue;
      const card = gmCard(`${label} (${list.length})`, { kicker: "Xbox Game Pass" });
      const grid = element("div", "gm-sub-grid");
      for (const item of list) {
        const g = byName.get(gdFold(item.title.replace(/[™®]/g, "")));
        const entry = mine.get(gdFold(item.title.replace(/[™®]/g, "")));
        const el = gmExternal(item.url, "", `gm-sub-item${entry ? " is-mine" : ""}`);
        if (item.image) { const img = document.createElement("img"); img.src = item.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; el.append(img); }
        el.append(element("strong", "", item.title), element("small", "", [(item.on || []).join(" + "), entry ? `In your library: ${gdStatusLabels[gdStatusOf(entry)]}` : ""].filter(Boolean).join(" · ")));
        const wrap = element("div");
        wrap.append(el);
        if (g) wrap.append(gmLink(gmGameHref(g), "Game page", "gm-mini-link"));
        grid.append(wrap);
      }
      card.append(grid);
      nodes.push(card);
    }
    nodes.push(gmNote(`Checked ${gmDate(sidebar.gamePass.fetchedAt)}. Tiers aren't in the public lists; availability can vary by region.`));
    return nodes;
  }, { height: 300 });
  return page;
}

function gmFreeView() {
  const page = element("div");
  page.append(element("h2", "gm-page-title", "Free games"));
  gmAsync(page, async () => {
    const sidebar = await gdSidebar();
    const nodes = [];
    for (const [key, label, src] of [["freeGames", "Free on Epic", "Epic Games Store"], ["freeEverywhere", "Giveaways elsewhere", "GamerPower"]]) {
      const items = sidebar[key]?.items || [];
      const card = gmCard(label, { kicker: src });
      if (!items.length) { card.append(gmEmpty("Nothing listed right now.")); nodes.push(card); continue; }
      const grid = element("div", "gm-deal-grid");
      for (const it of items) {
        const a = gmExternal(it.url, "", "gm-deal");
        if (it.image) { const img = document.createElement("img"); img.src = it.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; a.append(img); }
        const text = element("span");
        text.append(element("strong", "", it.title), element("small", "", [it.store || it.platforms, it.worth ? `worth ${it.worth}` : "", it.end ? `until ${gmDate(it.end)}` : "", it.state === "upcoming" ? `from ${gmDate(it.start)}` : ""].filter(Boolean).join(" · ")));
        a.append(text);
        grid.append(a);
      }
      card.append(grid);
      nodes.push(card);
    }
    return nodes;
  }, { height: 300 });
  return page;
}
