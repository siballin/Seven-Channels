// Video Games hub: pure helpers (statuses, backlog math, the tonight picker, discovery reasons, statistics, Wrapped,
// price and player-count summaries, hardware compatibility, sim-racing lap analytics, imports) with CommonJS exports
// for tests, then the browser loaders for the IGDB catalog (data/games-catalog) and the research layer
// (data/games-research), and helpers that read and write your game entries (channel "games", as before).
// Estimated values (time to beat) are always kept apart from recorded ones (your hours and sessions).

const gdStatuses = [["playing", "Playing"], ["backlog", "Backlog"], ["wishlist", "Wishlist"], ["onhold", "On Hold"], ["replaying", "Replaying"],
  ["completed", "Completed"], ["hundred", "100% Completed"], ["dropped", "Dropped"]];
const gdStatusLabels = Object.fromEntries(gdStatuses);
const gdUnfinished = new Set(["playing", "backlog", "onhold", "replaying"]);
const gdTypeLabels = { 0: "Main game", 1: "DLC", 2: "Expansion", 4: "Standalone expansion", 8: "Remake", 9: "Remaster", 10: "Expanded game", 11: "Port" };
const gdFamilyLabels = { pc: "PC", ps: "PlayStation", xb: "Xbox", ns: "Nintendo", mobile: "Mobile", arcade: "Arcade", sega: "Sega" };

/** Your status for an entry: the hub's status if set, else the classic Playing/Backlog/Finished. */
function gdStatusOf(entry) {
  if (gdStatusLabels[entry?.gameStatus]) return entry.gameStatus;
  return entry?.status === "now" ? "playing" : entry?.status === "done" ? "completed" : "backlog";
}

/** The classic status a hub status is stored as, so the older list still groups it sensibly. */
function gdEntryStatusFor(status) {
  return { playing: "now", replaying: "now", backlog: "next", onhold: "next", wishlist: "next", completed: "done", hundred: "done", dropped: "done" }[status] || "next";
}

function gdSessionMinutes(entry) {
  return (Array.isArray(entry?.sessions) ? entry.sessions : []).reduce((sum, s) => sum + (Number.isFinite(s?.minutes) ? s.minutes : 0), 0);
}

/** Recorded play time in minutes: your hours field (manual or synced from Steam) or your logged sessions, whichever is larger. */
function gdRecordedMinutes(entry) {
  const hours = Number(entry?.hours);
  return Math.max(Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : 0, gdSessionMinutes(entry));
}

/** Time to beat (hours, IGDB community data) for an entry: its own snapshot or the catalog detail. */
function gdTimeToBeat(entry, detail) {
  return detail?.timeToBeat || entry?.game?.timeToBeat || null;
}

/**
 * Backlog summary. Estimated remaining hours = IGDB main-story time minus your recorded time (never below zero), only
 * for games with a time to beat; games without one are counted separately so the estimate isn't overstated.
 */
function gdBacklog(entryList, detailOf = () => null) {
  const games = entryList.filter((e) => e.channel === "games");
  const unfinished = games.filter((e) => gdUnfinished.has(gdStatusOf(e)));
  const completed = games.filter((e) => ["completed", "hundred"].includes(gdStatusOf(e)));
  const dropped = games.filter((e) => gdStatusOf(e) === "dropped");
  let remaining = 0, known = 0;
  const rows = unfinished.map((e) => {
    const ttb = gdTimeToBeat(e, detailOf(e));
    const main = Number(ttb?.main) || null;
    const recordedHours = gdRecordedMinutes(e) / 60;
    const left = main ? Math.max(0, main - recordedHours) : null;
    if (left !== null) { remaining += left; known += 1; }
    return { entry: e, main, recordedHours, left };
  });
  const lengths = rows.filter((r) => r.main).map((r) => r.main);
  return {
    unfinished: unfinished.length, completed: completed.length, dropped: dropped.length,
    estimatedRemainingHours: Math.round(remaining), withEstimate: known, withoutEstimate: unfinished.length - known,
    completionRate: completed.length + unfinished.length ? completed.length / (completed.length + unfinished.length) : null,
    averageLength: lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : null,
    shortest: rows.filter((r) => r.left !== null).sort((a, b) => a.left - b.left).slice(0, 8),
    longest: rows.filter((r) => r.left !== null).sort((a, b) => b.left - a.left).slice(0, 8),
    rows,
  };
}

// Moods map to IGDB genres, themes and keywords (shown with each pick so the match is explainable).
const gdMoods = {
  relaxing: { label: "Relaxing", genres: ["Simulator", "Puzzle", "Point-and-click"], themes: ["Sandbox"], keywords: ["relaxing", "cozy", "farming", "casual"] },
  challenging: { label: "Challenging", genres: ["Fighting"], themes: [], keywords: ["difficult", "soulslike", "souls-like", "permadeath", "roguelike", "bullet hell"] },
  story: { label: "Story-driven", genres: ["Adventure", "Visual Novel", "Role-playing (RPG)"], themes: ["Drama", "Mystery"], keywords: ["story rich", "narrative", "choices matter"] },
  action: { label: "Action", genres: ["Shooter", "Hack and slash/Beat 'em up", "Fighting"], themes: ["Action"], keywords: ["fast-paced"] },
  explore: { label: "Exploration", genres: ["Adventure"], themes: ["Open world", "Survival"], keywords: ["exploration", "open world"] },
  scary: { label: "Scary", genres: [], themes: ["Horror", "Survival"], keywords: ["horror", "psychological horror"] },
  social: { label: "With friends", genres: [], themes: ["Party"], keywords: ["co-op", "multiplayer", "local multiplayer"] },
  thinking: { label: "Thinking", genres: ["Puzzle", "Strategy", "Real Time Strategy (RTS)", "Turn-based strategy (TBS)", "Tactical"], themes: [], keywords: ["puzzle"] },
  racing: { label: "Racing", genres: ["Racing"], themes: [], keywords: ["racing simulator", "sim racing"] },
};

function gdMoodHits(detail, mood) {
  const m = gdMoods[mood];
  if (!m || !detail) return [];
  const hits = [];
  for (const g of detail.genres || []) if (m.genres.includes(g)) hits.push(g);
  for (const t of detail.themes || []) if (m.themes.includes(t)) hits.push(t);
  for (const k of detail.keywords || []) if (m.keywords.includes(String(k).toLowerCase())) hits.push(k);
  return [...new Set(hits)];
}

/**
 * "What should I play tonight?": candidates are [{ id, detail, entry }]. Answers: minutes, mood, genre, family, players
 * (solo|multi), scope (library|unfinished|all), maxHours, startNew. Every pick lists the answers it matched.
 */
function gdTonight(candidates, answers = {}) {
  const out = [];
  for (const c of candidates) {
    const d = c.detail || c.entry?.game || {};
    const status = c.entry ? gdStatusOf(c.entry) : "";
    if (answers.scope === "library" && !c.entry) continue;
    if (answers.scope === "unfinished" && !gdUnfinished.has(status)) continue;
    if (answers.scope === "library" && ["completed", "hundred", "dropped"].includes(status) && !answers.replay) continue;
    if (answers.genre && !(d.genres || []).includes(answers.genre)) continue;
    if (answers.family && !(d.families || []).includes(answers.family) && !(c.entry?.platform && gdFamilyOfPlatform(c.entry.platform) === answers.family)) continue;
    const modes = d.modes || [];
    if (answers.players === "multi" && !modes.some((m) => /multiplayer|co-operative|mmo|battle royale/i.test(m))) continue;
    if (answers.players === "solo" && modes.length && !modes.includes("Single player")) continue;
    const main = Number(d.timeToBeat?.main) || null;
    const left = main && c.entry ? Math.max(0, main - gdRecordedMinutes(c.entry) / 60) : main;
    if (answers.maxHours && !(left !== null && left <= answers.maxHours)) continue;
    const why = [];
    let score = 0;
    if (answers.mood) {
      const hits = gdMoodHits(d, answers.mood);
      if (!hits.length) continue;
      score += hits.length * 2;
      why.push(`${gdMoods[answers.mood].label}: ${hits.slice(0, 2).join(", ")}`);
    }
    if (status === "playing" || status === "onhold") { score += 3; why.push(status === "playing" ? "You're in the middle of it" : "On hold — worth returning to"); }
    if (left !== null) {
      why.push(`${Math.round(left * 10) / 10} h ${c.entry ? "left (estimate)" : "to beat (IGDB estimate)"}`);
      if (answers.minutes && left * 60 <= answers.minutes) { score += 2; why.push("Could finish in the time you have"); }
    }
    if (Number.isFinite(d.criticScore)) { score += d.criticScore / 40; why.push(`Critics ${d.criticScore} (IGDB)`); }
    if (c.entry?.rating) score += c.entry.rating / 5;
    out.push({ ...c, score, why, left, status });
  }
  return out.sort((a, b) => b.score - a.score);
}

function gdFamilyOfPlatform(text) {
  const t = String(text || "");
  if (/PS|PlayStation/i.test(t)) return "ps";
  if (/Xbox/i.test(t)) return "xb";
  if (/Switch|Nintendo|Wii|3DS/i.test(t)) return "ns";
  if (/PC|Steam|Windows|Mac|Linux|Deck/i.test(t)) return "pc";
  if (/iOS|Android|Mobile/i.test(t)) return "mobile";
  return "";
}

/**
 * Discovery with named reasons: shared developers, franchises, engines, credited people (Wikidata), IGDB themes,
 * keywords and perspectives, with games you rated highly or completed. candidates: [{ id, detail, credits }].
 * seeds: { developers: Set<companyId>, franchises: Set, engines: Set, people: Set<qid>, themes: Set, keywords: Set }.
 */
function gdRecommend(candidates, seeds, { names = new Map(), limit = 30, exclude = new Set() } = {}) {
  const out = [];
  for (const c of candidates) {
    if (exclude.has(c.id)) continue;
    const d = c.detail || {};
    let score = 0;
    const reasons = [];
    for (const [cid, name, roles] of d.companies || []) if (roles.includes("d") && seeds.developers?.has(cid)) { score += 3; reasons.push(`Developed by ${name}, like games you rated highly`); }
    for (const [fid, name] of [...(d.franchises || []), ...(d.collections || [])]) if (seeds.franchises?.has(fid)) { score += 2.5; reasons.push(`Part of ${name}`); }
    for (const [eid, name] of d.engines || []) if (seeds.engines?.has(eid)) { score += 0.75; reasons.push(`Built on ${name}`); }
    for (const [role, people] of Object.entries(c.credits || {})) {
      for (const pid of people) if (seeds.people?.has(pid)) {
        score += role === "director" || role === "composer" ? 2.5 : 1.5;
        reasons.push(`${{ director: "Directed", composer: "Music", writer: "Written", producer: "Produced", designer: "Designed", voice: "Voiced" }[role] || "Credited"} by ${names.get(pid) || "someone you like"}`);
      }
    }
    const themeHits = (d.themes || []).filter((t) => seeds.themes?.has(t));
    const keywordHits = (d.keywords || []).filter((k) => seeds.keywords?.has(k));
    if (themeHits.length + keywordHits.length >= 2) { score += Math.min(3, (themeHits.length + keywordHits.length) / 2); reasons.push(`Shares ${[...themeHits, ...keywordHits].slice(0, 3).join(", ")} with your favourites`); }
    if (score > 0) out.push({ ...c, score: score + Math.min(1, (d.rating || d.criticScore || 0) / 100), reasons: [...new Set(reasons)].slice(0, 3) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Personal statistics from recorded data only. Spending and cost per hour use purchase prices you entered. */
function gdStats(entryList, state, detailOf = () => null, { year = null } = {}) {
  const games = entryList.filter((e) => e.channel === "games");
  const lib = new Map((state?.library || []).map((r) => [r.id, r]));
  const byStatus = Object.fromEntries(gdStatuses.map(([s]) => [s, 0]));
  const genres = new Map(), developers = new Map(), franchises = new Map(), platforms = new Map(), months = new Map();
  const ratings = [];
  let minutes = 0, spent = 0, spentMinutes = 0, owned = 0;
  for (const e of games) {
    const status = gdStatusOf(e);
    byStatus[status] += 1;
    const d = detailOf(e) || e.game || {};
    const record = lib.get(`g:${e.game?.id}`) || {};
    if (record.owned || record.format) owned += 1;
    const sessions = (e.sessions || []).filter((s) => !year || String(s.date).startsWith(String(year)));
    const recorded = year ? sessions.reduce((a, s) => a + (s.minutes || 0), 0) : gdRecordedMinutes(e);
    minutes += recorded;
    for (const s of sessions) months.set(String(s.date).slice(0, 7), (months.get(String(s.date).slice(0, 7)) || 0) + (s.minutes || 0));
    if (Number.isFinite(e.rating)) ratings.push(e.rating);
    const weight = status === "dropped" || status === "wishlist" ? 0 : 1;
    for (const g of d.genres || []) genres.set(g, (genres.get(g) || 0) + weight);
    for (const [cid, name, roles] of d.companies || []) if (roles.includes("d")) developers.set(name, (developers.get(name) || 0) + weight);
    if (!d.companies) for (const name of d.developers || []) developers.set(name, (developers.get(name) || 0) + weight);
    for (const [, name] of d.franchises || []) franchises.set(name, (franchises.get(name) || 0) + weight);
    if (e.platform) platforms.set(e.platform, (platforms.get(e.platform) || 0) + 1);
    const price = Number(record.price);
    if (Number.isFinite(price) && price >= 0 && (!year || String(record.purchased || "").startsWith(String(year)))) {
      spent += price;
      if (recorded) spentMinutes += recorded;
    }
  }
  const sortMap = (m) => [...m].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const finished = byStatus.completed + byStatus.hundred + byStatus.dropped;
  return {
    total: games.length, owned, byStatus, recordedHours: Math.round(minutes / 60), ratings: Array.from({ length: 10 }, (_, i) => ratings.filter((r) => r === i + 1).length),
    meanRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    completionRate: finished ? (byStatus.completed + byStatus.hundred) / finished : null,
    genres: sortMap(genres), developers: sortMap(developers), franchises: sortMap(franchises), platforms: sortMap(platforms), months: [...months].sort(),
    spent: Math.round(spent * 100) / 100, costPerHour: spent && spentMinutes ? Math.round((spent / (spentMinutes / 60)) * 100) / 100 : null,
    achievements: (state?.achievements || []).filter((a) => a.unlocked && (!year || String(a.unlocked).startsWith(String(year)))).length,
  };
}

/** Price summary from daily snapshots [[day, price, store, retail]] and CheapShark's cheapest-ever [price, day]. */
function gdPriceSummary(history = [], ever = null) {
  const valid = history.filter((p) => Number.isFinite(p[1]));
  if (!valid.length && !ever) return null;
  const current = valid.length ? valid[valid.length - 1] : null;
  const lowSnap = valid.reduce((low, p) => (!low || p[1] < low[1] ? p : low), null);
  const low = ever && (!lowSnap || ever[0] <= lowSnap[1]) ? { price: ever[0], day: ever[1], source: "CheapShark cheapest ever" } : lowSnap ? { price: lowSnap[1], day: lowSnap[0], source: "our snapshots" } : null;
  const retail = current?.[3] || null;
  return {
    current: current ? { price: current[1], store: current[2], day: current[0] } : null, low, retail,
    discount: current && retail ? Math.round((1 - current[1] / retail) * 100) : null,
    atLow: Boolean(current && low && current[1] <= low.price + 0.001), days: valid.length,
  };
}

/** Player-count summary from [[day, latest, peak]] (Steam only). */
function gdPlayerSummary(points = []) {
  if (!points.length) return null;
  const last = points[points.length - 1];
  const recent = points.slice(-30);
  const peak = points.reduce((best, p) => (p[2] > best[2] ? p : best), points[0]);
  return { latest: last[1], latestDay: last[0], peak: peak[2], peakDay: peak[0], avg30: Math.round(recent.reduce((a, p) => a + p[1], 0) / recent.length), days: points.length };
}

function gdGb(text) {
  const m = /(\d+(?:\.\d+)?)\s*(TB|GB|MB)/i.exec(String(text || ""));
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toUpperCase() === "TB" ? n * 1024 : m[2].toUpperCase() === "MB" ? n / 1024 : n;
}

/**
 * Compare one documented requirement tier with your hardware profile. Memory and storage compare numerically; CPU and
 * GPU only match when your part is one of the listed models (we don't rank hardware), otherwise "check". Never a
 * performance estimate.
 */
function gdCompat(tier, profile) {
  if (!tier || !profile) return [];
  const rows = [];
  const num = (label, need, have) => {
    const n = gdGb(need), h = gdGb(have);
    rows.push({ field: label, need: need || "—", have: have || "not set", status: !need ? "unknown" : n === null || h === null ? "check" : h >= n ? "meets" : "below" });
  };
  num("RAM", tier.ram, profile.ram);
  num("Video memory", tier.vram, profile.vram);
  num("Storage", tier.storage, profile.storageFree || profile.storage);
  const listed = (label, need, have) => {
    if (!need?.length) return;
    const h = String(have || "").toLowerCase().replace(/\s+/g, " ").trim();
    const match = h && need.some((n) => { const x = n.toLowerCase(); return x.includes(h) || h.includes(x.replace(/^(nvidia|amd|intel)\s+/i, "")); });
    rows.push({ field: label, need: need.join(" / "), have: have || "not set", status: !h ? "unknown" : match ? "meets" : "check" });
  };
  listed("Processor", tier.cpu, profile.cpu);
  listed("Graphics", tier.gpu, profile.gpu);
  return rows;
}

/** "1:23.456" / "83.456" -> milliseconds; null if not a time. */
function gdParseLap(text) {
  const m = /^\s*(?:(\d+):)?(\d{1,2}(?:\.\d{1,3})?)\s*$/.exec(String(text || ""));
  if (!m) return null;
  return Math.round(((Number(m[1]) || 0) * 60 + Number(m[2])) * 1000);
}

function gdFormatLap(ms) {
  if (!Number.isFinite(ms)) return "—";
  const minutes = Math.floor(ms / 60000);
  const seconds = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  return minutes ? `${minutes}:${seconds}` : seconds.replace(/^0/, "");
}

/** Lap analytics over valid laps: best, theoretical best (best sectors), average, consistency (std dev), sector bests. */
function gdLapStats(laps = []) {
  const valid = laps.filter((l) => Number.isFinite(l.ms) && !l.invalid);
  if (!valid.length) return null;
  const best = valid.reduce((a, l) => (l.ms < a.ms ? l : a), valid[0]);
  const avg = valid.reduce((a, l) => a + l.ms, 0) / valid.length;
  const sd = Math.sqrt(valid.reduce((a, l) => a + (l.ms - avg) ** 2, 0) / valid.length);
  const sectorCount = Math.max(0, ...valid.map((l) => (l.sectors || []).length));
  const sectorBest = Array.from({ length: sectorCount }, (_, i) => Math.min(...valid.map((l) => l.sectors?.[i]).filter(Number.isFinite)));
  const theoretical = sectorCount && sectorBest.every(Number.isFinite) ? sectorBest.reduce((a, b) => a + b, 0) : null;
  return { best, average: Math.round(avg), stdDev: Math.round(sd), laps: valid.length, sectorBest, theoretical };
}

/** Telemetry CSV (time/distance, speed, throttle, brake, steering, gear; any order, common header names) -> columns. */
function gdParseTelemetry(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const split = (line) => line.split(/[,;\t]/).map((s) => s.trim().replace(/^"|"$/g, ""));
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const find = (...names) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(`${n} `) || h.startsWith(`${n}(`) || h.startsWith(`${n}_`)));
  const cols = { time: find("time", "t", "laptime", "elapsed"), distance: find("distance", "dist", "lapdist", "lap distance"), speed: find("speed", "speedkmh", "speed_kmh", "velocity"),
    throttle: find("throttle", "gas"), brake: find("brake"), steer: find("steer", "steering", "steering angle"), gear: find("gear") };
  if (cols.speed < 0 && cols.throttle < 0) return null;
  const out = Object.fromEntries(Object.keys(cols).map((k) => [k, []]));
  for (const line of lines.slice(1)) {
    const row = split(line);
    for (const [key, index] of Object.entries(cols)) if (index >= 0) out[key].push(Number(row[index]));
  }
  for (const key of Object.keys(out)) if (cols[key] < 0 || !out[key].some(Number.isFinite)) delete out[key];
  out.rows = lines.length - 1;
  return out;
}

/** A library CSV (ours, Backloggd-style or a spreadsheet): title plus optional platform, status, hours, rating, finished. */
function gdParseLibraryCsv(text) {
  const rows = [];
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return rows;
  const parse = (line) => {
    const out = [];
    let cur = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"' && quoted) { cur += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const head = parse(lines[0]).map((h) => h.toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const c = { title: col("title", "name", "game"), platform: col("platform", "platforms"), status: col("status", "state"), hours: col("hours", "playtime", "time played", "hours played"),
    rating: col("rating", "score", "my rating"), finished: col("finished", "completed", "completion date", "date completed"), igdb: col("igdb", "igdb id", "igdb_id") };
  if (c.title < 0) return rows;
  const statusMap = { playing: "playing", "currently playing": "playing", completed: "completed", finished: "completed", beaten: "completed", mastered: "hundred", "100%": "hundred",
    backlog: "backlog", "plan to play": "backlog", wishlist: "wishlist", shelved: "onhold", "on hold": "onhold", paused: "onhold", abandoned: "dropped", dropped: "dropped", retired: "dropped", replaying: "replaying" };
  for (const line of lines.slice(1)) {
    const r = parse(line);
    const title = r[c.title];
    if (!title) continue;
    let rating = c.rating >= 0 ? Number(r[c.rating]) : null;
    if (Number.isFinite(rating) && rating > 10) rating = Math.round(rating / 10);
    else if (Number.isFinite(rating) && rating <= 5 && rating > 0 && String(r[c.rating]).includes(".")) rating = Math.round(rating * 2);
    rows.push({ title: title.slice(0, 100), platform: c.platform >= 0 ? r[c.platform].slice(0, 40) : "", status: statusMap[String(r[c.status] || "").toLowerCase()] || "backlog",
      hours: c.hours >= 0 && Number.isFinite(Number(r[c.hours])) ? Number(r[c.hours]) : null, rating: Number.isFinite(rating) && rating >= 1 && rating <= 10 ? Math.round(rating) : null,
      finished: c.finished >= 0 && /^\d{4}-\d{2}-\d{2}/.test(r[c.finished]) ? r[c.finished].slice(0, 10) : "", igdb: c.igdb >= 0 ? Number(r[c.igdb]) || null : null });
  }
  return rows;
}

/** Franchise orders: release (IGDB dates), personal (your completion dates), platform (games available on a family). */
function gdFranchiseOrder(games, mode = "release", { family = "", completedOn = new Map() } = {}) {
  const byDate = (a, b) => String(a.released || "9999").localeCompare(String(b.released || "9999")) || a.id - b.id;
  if (mode === "personal") return games.filter((g) => completedOn.has(g.id)).sort((a, b) => String(completedOn.get(a.id)).localeCompare(String(completedOn.get(b.id))));
  if (mode === "platform") return games.filter((g) => (g.families || []).includes(family)).sort(byDate);
  if (mode === "main") return games.filter((g) => !g.type || [0, 8, 9, 10].includes(g.type)).sort(byDate);
  return [...games].sort(byDate);
}

/** Recap for a month (YYYY-MM) or year from recorded sessions, completion dates, ratings and purchases only. */
function gdWrapped(entryList, state, period, detailOf = () => null) {
  const inPeriod = (d) => String(d || "").startsWith(String(period));
  const games = entryList.filter((e) => e.channel === "games");
  const played = games.map((e) => ({ e, minutes: (e.sessions || []).filter((s) => inPeriod(s.date)).reduce((a, s) => a + (s.minutes || 0), 0) })).filter((x) => x.minutes)
    .sort((a, b) => b.minutes - a.minutes);
  const completed = games.filter((e) => inPeriod(e.finished));
  const months = new Map();
  for (const e of games) for (const s of e.sessions || []) if (inPeriod(s.date)) months.set(String(s.date).slice(0, 7), (months.get(String(s.date).slice(0, 7)) || 0) + (s.minutes || 0));
  const genres = new Map();
  for (const { e, minutes } of played) for (const g of (detailOf(e) || e.game || {}).genres || []) genres.set(g, (genres.get(g) || 0) + minutes);
  const purchases = (state?.library || []).filter((r) => inPeriod(r.purchased));
  return {
    minutes: played.reduce((a, x) => a + x.minutes, 0), mostPlayed: played.slice(0, 5), completed, topRated: completed.filter((e) => e.rating).sort((a, b) => b.rating - a.rating).slice(0, 5),
    bestMonth: [...months].sort((a, b) => b[1] - a[1])[0] || null, genres: [...genres].sort((a, b) => b[1] - a[1]).slice(0, 5),
    purchases: purchases.length, spent: purchases.reduce((a, r) => a + (Number(r.price) || 0), 0),
    achievements: (state?.achievements || []).filter((a) => inPeriod(a.unlocked)).length,
  };
}

function gdFold(text) {
  return String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { gdStatuses, gdStatusLabels, gdStatusOf, gdEntryStatusFor, gdRecordedMinutes, gdBacklog, gdMoods, gdMoodHits, gdTonight, gdFamilyOfPlatform, gdRecommend,
    gdStats, gdPriceSummary, gdPlayerSummary, gdGb, gdCompat, gdParseLap, gdFormatLap, gdLapStats, gdParseTelemetry, gdParseLibraryCsv, gdFranchiseOrder, gdWrapped, gdFold };
}

// ---------- browser loaders ----------
// The catalog and research files are built in the Pages deploy; a branch preview without them borrows the live site's.

const gdLive = "https://siballin.github.io/Seven-Channels/";
const gdFiles = new Map();
function gdLoad(path) {
  if (!gdFiles.has(path)) {
    const get = (base) => fetch(new URL(path, base)).then((response) => {
      if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
      return response.json();
    });
    const onLive = typeof location !== "undefined" && location.hostname === new URL(gdLive).hostname;
    const promise = get(location.href).catch((error) => (onLive ? Promise.reject(error) : get(gdLive)));
    promise.catch(() => gdFiles.delete(path));
    gdFiles.set(path, promise);
  }
  return gdFiles.get(path);
}

const gdIndexFields = ["id", "name", "year", "cover", "type", "pop", "families", "steam", "series"];
let gdIndexPromise = null;
/** The catalog index: rows as objects, plus maps by id and Steam app id. */
function gdIndex() {
  gdIndexPromise ||= gdLoad("data/games-catalog/index.json").then((data) => {
    const games = data.games.map((row) => {
      const g = Object.fromEntries(gdIndexFields.map((f, i) => [f, row[i] ?? null]));
      g.families = g.families ? String(g.families).split(" ") : [];
      g.key = gdFold(g.name);
      return g;
    });
    return { games, byId: new Map(games.map((g) => [g.id, g])), bySteam: new Map(games.filter((g) => g.steam).map((g) => [g.steam, g])), shards: data.shards || 64,
      generatedAt: data.generatedAt, rich: data.games[0]?.length > 4 };
  });
  gdIndexPromise.catch(() => { gdIndexPromise = null; });
  return gdIndexPromise;
}

async function gdDetail(id) {
  const index = await gdIndex().catch(() => ({ shards: 64 }));
  const shard = await gdLoad(`data/games-catalog/details-${String(Number(id) % index.shards).padStart(2, "0")}.json`).catch(() => ({}));
  const d = shard[String(id)];
  return d ? { id: Number(id), ...d } : null;
}

/** Details for many ids (loads each needed shard once). */
async function gdDetails(ids) {
  const out = new Map();
  await Promise.all([...new Set(ids)].map(async (id) => { const d = await gdDetail(id); if (d) out.set(Number(id), d); }));
  return out;
}

const gdCompanies = () => gdLoad("data/games-catalog/companies.json").then((d) => d.companies || {});
const gdEngines = () => gdLoad("data/games-catalog/engines.json").then((d) => d.engines || {});
const gdFranchises = () => gdLoad("data/games-catalog/franchises.json").then((d) => d.franchises || []);
const gdEvents = () => gdLoad("data/games-catalog/events.json").then((d) => d.events || []);
const gdPlatforms = () => gdLoad("data/games-catalog/platforms.json").then((d) => d.platforms || []);
const gdPopularity = () => gdLoad("data/games-catalog/popularity.json").then((d) => d.popularity || {});
let gdFacetsPromise = null;
/** Compact filter data for every catalog game: Map id -> { genres, themes, perspectives, modes, engines, developers, publishers, critic, rating, ttb, keywords }. */
function gdFacets() {
  gdFacetsPromise ||= gdLoad("data/games-catalog/facets.json").then((d) => {
    const f = d.facets;
    const map = new Map();
    for (const [id, g, t, p, m, engines, developers, publishers, critic, rating, ttb, k, alt] of f.rows) {
      map.set(id, { genres: g.map((i) => f.genres[i]), themes: t.map((i) => f.themes[i]), perspectives: p.map((i) => f.perspectives[i]), modes: m.map((i) => f.modes[i]),
        engines, developers, publishers, critic, rating, ttb, keywords: k.map((i) => f.keywords[i]), alt: alt || [] });
    }
    return { map, genres: f.genres, themes: f.themes, perspectives: f.perspectives, modes: f.modes };
  });
  gdFacetsPromise.catch(() => { gdFacetsPromise = null; });
  return gdFacetsPromise;
}
const gdCrosswalk = () => gdLoad("data/games-research/crosswalk.json");
const gdPeople = () => gdLoad("data/games-research/people.json").then((d) => d.people || {});
const gdPlayers = () => gdLoad("data/games-research/players.json").then((d) => d.apps || {});
const gdPatches = () => gdLoad("data/games-research/patches.json").then((d) => d.apps || {});
const gdPrices = () => gdLoad("data/games-research/prices.json").then((d) => d.games || {});
const gdResearchMeta = () => gdLoad("data/games-research/meta.json");
const gdSidebar = () => gdLoad("data/games-sidebar.json");
async function gdTech(id) {
  const shard = await gdLoad(`data/games-research/tech/${String(Number(id) % 64).padStart(2, "0")}.json`).catch(() => ({}));
  return shard[String(id)] || null;
}

const gdImg = (imageId, size = "t_cover_big") => (imageId ? `https://images.igdb.com/igdb/image/upload/${size}/${encodeURIComponent(imageId)}.jpg` : "");

// ---------- your games (channel entries) ----------

function gdEntries() {
  return (typeof entries !== "undefined" ? entries : []).filter((e) => e.channel === "games");
}

function gdEntry(igdbId) {
  return gdEntries().find((e) => Number(e.game?.id) === Number(igdbId)) || null;
}

/** Snapshot fields copied onto an entry (same shape as the classic list's gamesSnapshot). */
function gdSnapshot(detail) {
  return {
    id: detail.id, name: detail.name, cover: detail.cover || "", released: detail.released || "", platforms: detail.platforms || [], genres: (detail.genres || []).slice(0, 4), url: detail.url || "",
    ...(Number.isFinite(detail.criticScore) ? { criticScore: detail.criticScore, criticCount: detail.criticCount } : {}), ...(detail.timeToBeat ? { timeToBeat: detail.timeToBeat } : {}),
  };
}

/** Create or update your entry for a game; keeps the classic fields so the older list still works. */
function gdSetStatus(detail, status) {
  let entry = gdEntry(detail.id);
  if (!status) {
    if (entry && confirm(`Remove “${entry.title}” from your games? Its sessions go with it.`)) { entries = entries.filter((e) => e.id !== entry.id); saveEntries(); }
    return null;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (!entry) {
    entry = { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`, created: new Date().toLocaleDateString(), channel: "games",
      title: String(detail.name).slice(0, 100), note: "", status: gdEntryStatusFor(status), platform: "", hours: null, rating: null, started: "", finished: "", game: gdSnapshot(detail) };
    if (detail.steam) entry.steamAppId = detail.steam;
    entries = [entry, ...entries];
  }
  entry.gameStatus = status;
  entry.status = gdEntryStatusFor(status);
  if (status === "playing" && !entry.started) entry.started = today;
  if ((status === "completed" || status === "hundred") && !entry.finished) entry.finished = today;
  saveEntries();
  return entry;
}

function gdUpdate(entry, patch) {
  Object.assign(entry, patch);
  saveEntries();
  return entry;
}

function gdLib(igdbId) {
  return gamesLibGetState().library.find((r) => r.id === `g:${igdbId}`) || null;
}

function gdPutLib(igdbId, patch) {
  return gamesLibPut("library", { ...(gdLib(igdbId) || { id: `g:${igdbId}`, game: Number(igdbId) }), ...patch });
}
