// UFC hub data layer (lazy): loads data/ufc/*.json (built by scripts/build_ufc.py) and provides the pure helpers the
// views share: career statistics with filters, splits, the analyzer's advantages, the model's prediction, odds maths,
// scorecards, pick'em and calendar export. Statistics follow UFC Stats' definitions (see stat labels below).

// ---------- pure helpers (also used by tests/ufc-data.test.js) ----------

const UFC_STAT_KEYS = ["kd", "sigL", "sigA", "totL", "totA", "tdL", "tdA", "sub", "rev", "ctrl", "headL", "headA", "bodyL", "bodyA",
  "legL", "legA", "disL", "disA", "cliL", "cliA", "gndL", "gndA"];
const UFC_STAT_INDEX = Object.fromEntries(UFC_STAT_KEYS.map((key, index) => [key, index]));

const UFC_STATS = {
  slpm: { label: "Sig. strikes landed / min", short: "SLpM", fmt: (v) => v.toFixed(2), better: "high" },
  sapm: { label: "Sig. strikes absorbed / min", short: "SApM", fmt: (v) => v.toFixed(2), better: "low" },
  strAcc: { label: "Striking accuracy", short: "Str. Acc.", fmt: (v) => `${Math.round(v * 100)}%`, better: "high" },
  strDef: { label: "Striking defense", short: "Str. Def.", fmt: (v) => `${Math.round(v * 100)}%`, better: "high" },
  diff: { label: "Strike differential / min", short: "Diff.", fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`, better: "high" },
  tdAvg: { label: "Takedowns / 15 min", short: "TD Avg.", fmt: (v) => v.toFixed(2), better: "high" },
  tdAcc: { label: "Takedown accuracy", short: "TD Acc.", fmt: (v) => `${Math.round(v * 100)}%`, better: "high" },
  tdDef: { label: "Takedown defense", short: "TD Def.", fmt: (v) => `${Math.round(v * 100)}%`, better: "high" },
  subAvg: { label: "Submission attempts / 15 min", short: "Sub. Avg.", fmt: (v) => v.toFixed(2), better: "high" },
  kdAvg: { label: "Knockdowns / 15 min", short: "KD Avg.", fmt: (v) => v.toFixed(2), better: "high" },
  ctrlShare: { label: "Share of fight time in control", short: "Control", fmt: (v) => `${Math.round(v * 100)}%`, better: "high" },
};

/** Career rates from summed totals (UFC Stats' formulas), as scripts/build_ufc.py's rates(). */
function ufcRates(sum) {
  const minutes = sum.seconds / 60;
  const ratio = (a, b) => (b ? a / b : null);
  return {
    slpm: ratio(sum.sigL, minutes), sapm: ratio(sum.o_sigL, minutes), strAcc: ratio(sum.sigL, sum.sigA),
    strDef: sum.o_sigA ? 1 - sum.o_sigL / sum.o_sigA : null, tdAvg: ratio(sum.tdL * 15, minutes), tdAcc: ratio(sum.tdL, sum.tdA),
    tdDef: sum.o_tdA ? 1 - sum.o_tdL / sum.o_tdA : null, subAvg: ratio(sum.sub * 15, minutes), kdAvg: ratio(sum.kd * 15, minutes),
    ctrlShare: ratio(sum.ctrl, sum.seconds), diff: minutes ? (sum.sigL - sum.o_sigL) / minutes : null,
    head: ratio(sum.headL, sum.sigL), body: ratio(sum.bodyL, sum.sigL), leg: ratio(sum.legL, sum.sigL),
    distance: ratio(sum.disL, sum.sigL), clinch: ratio(sum.cliL, sum.sigL), ground: ratio(sum.gndL, sum.sigL),
  };
}

/** Sums a fighter's per-fight stat arrays (fights from data/ufc/fighters/<shard>.json). Fights without stats count for time only. */
function ufcSum(fights) {
  const sum = { fights: 0, statFights: 0, seconds: 0, totalSeconds: 0, ...Object.fromEntries(UFC_STAT_KEYS.flatMap((key) => [[key, 0], [`o_${key}`, 0]])) };
  for (const fight of fights) {
    sum.fights += 1;
    sum.totalSeconds += fight.s || 0;
    if (!fight.my || !fight.op || !fight.s) continue;
    sum.statFights += 1;
    sum.seconds += fight.s;
    UFC_STAT_KEYS.forEach((key, index) => { sum[key] += fight.my[index]; sum[`o_${key}`] += fight.op[index]; });
  }
  return sum;
}

/** Fight-sample filters for the analyzer: career, last3/5/10, wins, five (five-round fights), division (current weight class). */
function ufcFilterFights(fights, mode = "career", division = "") {
  const done = fights.filter((fight) => ["W", "L", "D", "NC"].includes(fight.r));
  if (mode === "last3") return done.slice(0, 3);
  if (mode === "last5") return done.slice(0, 5);
  if (mode === "last10") return done.slice(0, 10);
  if (mode === "wins") return done.filter((fight) => fight.r === "W");
  if (mode === "five") return done.filter((fight) => fight.sch === 5);
  if (mode === "division") return done.filter((fight) => fight.div === division);
  return done;
}

function ufcRecord(fights) {
  const out = { W: 0, L: 0, D: 0, NC: 0 };
  for (const fight of fights) out[fight.r in out ? fight.r : "NC"] += 1;
  return out;
}

function ufcRecordText(rec) {
  const [w, l, d, nc] = Array.isArray(rec) ? rec : [rec.W, rec.L, rec.D, rec.NC];
  return `${w}-${l}${d ? `-${d}` : ""}${nc ? ` (${nc} NC)` : ""}`;
}

function ufcAge(dob, on = new Date()) {
  const birth = Date.parse(dob || "");
  if (!Number.isFinite(birth)) return null;
  const now = on instanceof Date ? on : new Date(on);
  return Math.floor((now - birth) / (365.25 * 86400000));
}

function ufcHeight(inches) {
  return Number.isFinite(inches) ? `${Math.floor(inches / 12)}′${Math.round(inches % 12)}″` : "–";
}

function ufcDaysSince(date, now = Date.now()) {
  const time = Date.parse(date || "");
  return Number.isFinite(time) ? Math.floor((now - time) / 86400000) : null;
}

/** Results against southpaws/orthodox fighters and taller / longer-reach opponents (needs the opponents' bios). */
function ufcSplits(fights, byId, me) {
  const groups = { southpaw: [], orthodox: [], switch: [], taller: [], shorter: [], longerReach: [], shorterReach: [] };
  for (const fight of fights) {
    if (!["W", "L", "D"].includes(fight.r)) continue;
    const opp = byId.get(fight.o);
    if (!opp) continue;
    const stance = String(opp.st || "").toLowerCase();
    if (stance === "southpaw") groups.southpaw.push(fight.r);
    else if (stance === "orthodox") groups.orthodox.push(fight.r);
    else if (stance === "switch") groups.switch.push(fight.r);
    if (Number.isFinite(me.h) && Number.isFinite(opp.h) && opp.h !== me.h) groups[opp.h > me.h ? "taller" : "shorter"].push(fight.r);
    if (Number.isFinite(me.r) && Number.isFinite(opp.r) && opp.r !== me.r) groups[opp.r > me.r ? "longerReach" : "shorterReach"].push(fight.r);
  }
  return Object.fromEntries(Object.entries(groups).map(([key, results]) => [key, { n: results.length, w: results.filter((r) => r === "W").length,
    l: results.filter((r) => r === "L").length, d: results.filter((r) => r === "D").length }]));
}

/** Output by round: average sig. strikes landed/attempted, takedowns and control per round number (fights with round stats). */
function ufcRoundProfile(fights) {
  const rounds = new Map();
  for (const fight of fights) {
    for (const [round, mine, theirs] of fight.rs || []) {
      if (!mine) continue;
      const row = rounds.get(round) || { round, n: 0, sigL: 0, sigA: 0, tdA: 0, tdL: 0, ctrl: 0, oSigL: 0 };
      row.n += 1;
      row.sigL += mine[UFC_STAT_INDEX.sigL];
      row.sigA += mine[UFC_STAT_INDEX.sigA];
      row.tdA += mine[UFC_STAT_INDEX.tdA];
      row.tdL += mine[UFC_STAT_INDEX.tdL];
      row.ctrl += mine[UFC_STAT_INDEX.ctrl];
      row.oSigL += theirs ? theirs[UFC_STAT_INDEX.sigL] : 0;
      rounds.set(round, row);
    }
  }
  return [...rounds.values()].sort((a, b) => a.round - b.round).map((row) => ({ round: row.round, n: row.n, sigL: row.sigL / row.n, sigA: row.sigA / row.n,
    tdA: row.tdA / row.n, tdL: row.tdL / row.n, ctrl: row.ctrl / row.n, oSigL: row.oSigL / row.n }));
}

/** Opponents both fighters have faced, with each one's results against them. */
function ufcCommonOpponents(fightsA, fightsB) {
  const byOpp = (fights) => {
    const map = new Map();
    for (const fight of fights) {
      if (!map.has(fight.o)) map.set(fight.o, []);
      map.get(fight.o).push(fight);
    }
    return map;
  };
  const a = byOpp(fightsA);
  const b = byOpp(fightsB);
  return [...a.keys()].filter((id) => b.has(id)).map((id) => ({ opponent: id, a: a.get(id), b: b.get(id) }));
}

/**
 * Measurable advantages between two fighters: [{ side: 0 | 1, area, text }]. Each sentence quotes the numbers it is
 * built on; a gap smaller than the threshold isn't called an advantage.
 */
function ufcAdvantages(a, b, ra, rb, now = new Date()) {
  const out = [];
  const name = (side) => (side === 0 ? a.n : b.n).split(" ").slice(-1)[0];
  const push = (side, area, text) => out.push({ side, area, text });
  if (Number.isFinite(a.r) && Number.isFinite(b.r) && Math.abs(a.r - b.r) >= 2) {
    const side = a.r > b.r ? 0 : 1;
    push(side, "Physical", `${name(side)} has a ${Math.abs(a.r - b.r).toFixed(1)}″ reach advantage (${(side ? b : a).r}″ vs ${(side ? a : b).r}″).`);
  }
  if (Number.isFinite(a.h) && Number.isFinite(b.h) && Math.abs(a.h - b.h) >= 2) {
    const side = a.h > b.h ? 0 : 1;
    push(side, "Physical", `${name(side)} is ${Math.abs(a.h - b.h)}″ taller (${ufcHeight((side ? b : a).h)} vs ${ufcHeight((side ? a : b).h)}).`);
  }
  const ageA = ufcAge(a.dob, now);
  const ageB = ufcAge(b.dob, now);
  if (ageA !== null && ageB !== null && Math.abs(ageA - ageB) >= 4) {
    const side = ageA < ageB ? 0 : 1;
    push(side, "Physical", `${name(side)} is ${Math.abs(ageA - ageB)} years younger (${side ? ageB : ageA} vs ${side ? ageA : ageB}).`);
  }
  const stat = (key, threshold, area, text) => {
    const va = ra?.[key];
    const vb = rb?.[key];
    if (va == null || vb == null || Math.abs(va - vb) < threshold) return;
    const better = UFC_STATS[key].better === "low" ? (va < vb ? 0 : 1) : (va > vb ? 0 : 1);
    const mine = better ? vb : va;
    const theirs = better ? va : vb;
    push(better, area, text(name(better), UFC_STATS[key].fmt(mine), UFC_STATS[key].fmt(theirs), name(1 - better)));
  };
  stat("slpm", 0.75, "Striking volume", (n, m, t, o) => `${n} lands ${m} significant strikes a minute to ${o}'s ${t}.`);
  stat("strDef", 0.05, "Defense", (n, m, t, o) => `${n} avoids ${m} of significant strikes thrown at them (${o}: ${t}).`);
  stat("sapm", 0.75, "Defense", (n, m, t, o) => `${n} absorbs ${m} significant strikes a minute, ${o} ${t}.`);
  stat("tdAvg", 0.75, "Wrestling", (n, m, t, o) => `${n} averages ${m} takedowns per 15 minutes (${o}: ${t}).`);
  stat("tdDef", 0.1, "Wrestling", (n, m, t, o) => `${n} stops ${m} of takedown attempts (${o}: ${t}).`);
  stat("subAvg", 0.5, "Grappling", (n, m, t, o) => `${n} attempts ${m} submissions per 15 minutes (${o}: ${t}).`);
  stat("ctrlShare", 0.08, "Grappling", (n, m, t, o) => `${n} spends ${m} of fight time in control (${o}: ${t}).`);
  const fights = [a.nf, b.nf];
  if (Math.abs(fights[0] - fights[1]) >= 5) {
    const side = fights[0] > fights[1] ? 0 : 1;
    push(side, "Experience", `${name(side)} has ${fights[side]} UFC fights to ${name(1 - side)}'s ${fights[1 - side]}.`);
  }
  const titleA = a.tf || 0;
  const titleB = b.tf || 0;
  if (titleA !== titleB && Math.max(titleA, titleB) >= 2) {
    const side = titleA > titleB ? 0 : 1;
    push(side, "Experience", `${name(side)} has been in ${Math.max(titleA, titleB)} UFC title fights (${name(1 - side)}: ${Math.min(titleA, titleB)}).`);
  }
  const idleA = ufcDaysSince(a.last, now.getTime());
  const idleB = ufcDaysSince(b.last, now.getTime());
  if (idleA !== null && idleB !== null && Math.abs(idleA - idleB) >= 180) {
    const side = idleA < idleB ? 0 : 1;
    push(side, "Activity", `${name(side)} fought more recently: ${Math.min(idleA, idleB)} days ago vs ${Math.max(idleA, idleB)}.`);
  }
  const finish = (f) => { const wins = f.rec[0]; return wins ? ((f.wm.KO || 0) + (f.wm.SUB || 0)) / wins : null; };
  const fa = finish(a);
  const fb = finish(b);
  if (fa !== null && fb !== null && a.rec[0] >= 3 && b.rec[0] >= 3 && Math.abs(fa - fb) >= 0.2) {
    const side = fa > fb ? 0 : 1;
    push(side, "Finishing", `${name(side)} finished ${Math.round(Math.max(fa, fb) * 100)}% of UFC wins (${name(1 - side)}: ${Math.round(Math.min(fa, fb) * 100)}%).`);
  }
  return out;
}

function ufcSigmoid(value) {
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, value))));
}

/**
 * The model's win probability for A over B, from data/ufc/model.json (same features as scripts/build_ufc.py's
 * feature_vector, using what's known today). Returns null when the model isn't validated or has no weights.
 */
function ufcPredict(model, a, b, sa, sb, now = new Date()) {
  if (!model?.validated || !Array.isArray(model.weights)) return null;
  const pre = (f, s) => ({ elo: f.elo, n: f.nf, age: f.dob ? (now - Date.parse(f.dob)) / (365.25 * 86400000) : null, reach: f.r ?? null,
    form: [...(f.form || "").slice(-3)].reduce((sum, r) => sum + (r === "W" ? 1 : r === "L" ? -1 : 0), 0),
    slpm: s?.slpm ?? null, sapm: s?.sapm ?? null, tdAvg: s?.tdAvg ?? null, tdDef: s?.tdDef ?? null, statFights: s?.statFights || 0 });
  const pa = pre(a, sa);
  const pb = pre(b, sb);
  const diff = (key, scale, minimum = 0) => {
    if (pa[key] == null || pb[key] == null) return 0;
    if (minimum && (pa.statFights < minimum || pb.statFights < minimum)) return 0;
    return (pa[key] - pb[key]) / scale;
  };
  const exp = pa.n !== pb.n ? Math.sign(pa.n - pb.n) * Math.log1p(Math.abs(pa.n - pb.n)) : 0;
  const x = [diff("elo", 100), diff("reach", 3), -diff("age", 3), diff("form", 1), diff("slpm", 1, 2), -diff("sapm", 1, 2), diff("tdAvg", 1, 2), diff("tdDef", 0.2, 2), exp];
  const p = ufcSigmoid(model.weights.reduce((sum, w, i) => sum + w * x[i], 0));
  const known = [pa.age != null && pb.age != null, pa.reach != null && pb.reach != null, pa.statFights >= 2 && pb.statFights >= 2, pa.n > 0 && pb.n > 0];
  return { p, completeness: known.filter(Boolean).length / known.length, debut: !pa.n || !pb.n };
}

/** P(method | winner) from the winner's win methods and the loser's loss methods, shrunk toward base rates. */
function ufcMethodOdds(winner, loser, base, smoothing = 6) {
  const keys = ["KO", "SUB", "DEC"];
  const counts = Object.fromEntries(keys.map((key) => [key, (winner.wm?.[key] || 0) + (loser.lm?.[key] || 0)]));
  const total = keys.reduce((sum, key) => sum + counts[key], 0);
  const raw = Object.fromEntries(keys.map((key) => [key, (counts[key] + smoothing * (base?.[key] ?? 1 / 3)) / (total + smoothing)]));
  const norm = keys.reduce((sum, key) => sum + raw[key], 0) || 1;
  return Object.fromEntries(keys.map((key) => [key, raw[key] / norm]));
}

function ufcImplied(american) {
  const price = Number(american);
  if (!Number.isFinite(price) || price === 0) return null;
  return price > 0 ? 100 / (price + 100) : -price / (-price + 100);
}

function ufcNoVig(a, b) {
  const pa = ufcImplied(a);
  const pb = ufcImplied(b);
  if (pa == null || pb == null) return null;
  return [pa / (pa + pb), pb / (pa + pb)];
}

/** 10-point must totals for a personal scorecard: rounds [{ a, b, dedA, dedB }]. */
function ufcScoreTotals(rounds) {
  return (rounds || []).reduce((sum, round) => {
    const a = Number(round.a) || 0;
    const b = Number(round.b) || 0;
    return [sum[0] + (a ? a - (Number(round.dedA) || 0) : 0), sum[1] + (b ? b - (Number(round.dedB) || 0) : 0)];
  }, [0, 0]);
}

/** A round score is valid when the winner gets 10 and the loser 10, 9, 8 or 7 (10-10 is allowed but rare). */
function ufcValidRound(a, b) {
  const pair = [Number(a), Number(b)];
  return pair.includes(10) && pair.every((value) => value >= 7 && value <= 10);
}

function ufcPickLocked(pick, now = Date.now()) {
  const lock = Date.parse(pick?.lockAt || "");
  return Number.isFinite(lock) && now >= lock;
}

/** Grades a pick against a result { winner, method: KO|SUB|DEC|..., round, distance, fotn }. */
function ufcGradePick(pick, result) {
  if (!result || !result.winner) return null;
  const grade = { winner: pick.winner ? pick.winner === result.winner : null };
  if (pick.method) grade.method = grade.winner ? pick.method === result.method : false;
  if (pick.round) grade.round = grade.winner && result.method !== "DEC" ? Number(pick.round) === Number(result.round) : false;
  if (pick.distance != null) grade.distance = Boolean(pick.distance) === (result.method === "DEC");
  if (pick.fotn != null && result.fotn != null) grade.fotn = Boolean(pick.fotn) === Boolean(result.fotn);
  return grade;
}

/** Pick'em summary: accuracy overall, by method/division/month, and the current streak of correct winners. */
function ufcPickStats(graded) {
  const done = graded.filter((item) => item.grade && item.grade.winner !== null).sort((a, b) => String(a.pick.lockAt).localeCompare(String(b.pick.lockAt)));
  const rate = (list, key = "winner") => {
    const scored = list.filter((item) => item.grade[key] !== undefined && item.grade[key] !== null);
    return scored.length ? { n: scored.length, correct: scored.filter((item) => item.grade[key]).length } : { n: 0, correct: 0 };
  };
  let streak = 0;
  for (const item of [...done].reverse()) {
    if (item.grade.winner) streak += 1;
    else break;
  }
  const group = (keyOf) => {
    const map = new Map();
    for (const item of done) {
      const key = keyOf(item);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return [...map].map(([key, list]) => ({ key, ...rate(list) }));
  };
  return { overall: rate(done), method: rate(done, "method"), round: rate(done, "round"), distance: rate(done, "distance"), streak,
    byDivision: group((item) => item.pick.division || "Other"), byMonth: group((item) => String(item.pick.lockAt || "").slice(0, 7)),
    byEvent: group((item) => item.pick.event || "Event") };
}

/** iCalendar text for events [{ id, name, start, end, location }]. */
function ufcIcs(events, now = new Date()) {
  const stamp = (value) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (text) => String(text || "").replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Seven Channels//UFC//EN", "CALSCALE:GREGORIAN"];
  for (const event of events) {
    const start = Date.parse(event.start);
    if (!Number.isFinite(start)) continue;
    const end = Number.isFinite(Date.parse(event.end)) ? Date.parse(event.end) : start + 5 * 3600000;
    lines.push("BEGIN:VEVENT", `UID:${esc(event.id || event.name)}@seven-channels-ufc`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${esc(event.name)}`, ...(event.location ? [`LOCATION:${esc(event.location)}`] : []), "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function ufcPercentile(value, values) {
  const list = values.filter((v) => v != null && Number.isFinite(v));
  if (value == null || !list.length) return null;
  const below = list.filter((v) => v < value).length;
  const equal = list.filter((v) => v === value).length;
  return Math.round(((below + equal / 2) / list.length) * 100);
}

function ufcFold(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { UFC_STAT_KEYS, UFC_STAT_INDEX, UFC_STATS, ufcRates, ufcSum, ufcFilterFights, ufcRecord, ufcRecordText, ufcAge, ufcHeight, ufcDaysSince,
    ufcSplits, ufcRoundProfile, ufcCommonOpponents, ufcAdvantages, ufcSigmoid, ufcPredict, ufcMethodOdds, ufcImplied, ufcNoVig, ufcScoreTotals, ufcValidRound,
    ufcPickLocked, ufcGradePick, ufcPickStats, ufcIcs, ufcPercentile, ufcFold };
}

// ---------- data loading (browser) ----------

const ufcFiles = new Map();
/** Cached JSON from data/ufc (or data/odds); a failed request isn't cached. */
function ufcLoad(path) {
  if (!ufcFiles.has(path)) {
    const promise = fetch(new URL(path, location.href)).then((response) => {
      if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
      return response.json();
    }).catch((error) => { ufcFiles.delete(path); throw error; });
    ufcFiles.set(path, promise);
  }
  return ufcFiles.get(path);
}

let ufcIndexPromise = null;
/** Fighters index with lookup maps: { data, list, byId, byName }. */
function ufcIndex() {
  ufcIndexPromise ||= ufcLoad("data/ufc/index.json").then((data) => {
    const list = data.fighters || [];
    return { data, list, byId: new Map(list.map((f) => [f.id, f])), byName: new Map(list.map((f) => [ufcFold(f.n), f])) };
  });
  return ufcIndexPromise;
}

const ufcStats = () => ufcLoad("data/ufc/stats.json");
const ufcEvents = () => ufcLoad("data/ufc/events.json");
const ufcModel = () => ufcLoad("data/ufc/model.json");
const ufcRankings = () => ufcLoad("data/ufc/rankings.json");
const ufcChampions = () => ufcLoad("data/ufc/champions.json");
const ufcHistory = () => ufcLoad("data/ufc/history.json");
const ufcUpcoming = () => ufcLoad("data/ufc/upcoming.json");
const ufcOdds = () => ufcLoad("data/odds/ufc.json").catch(() => ({ bouts: [] }));

function ufcShard(id) {
  return /^[0-9a-f]{2}/.test(id) ? id.slice(0, 2) : "nn";
}

/** A fighter's full UFC record: { fights (newest first), elo: [[date, rating]] }. */
function ufcFighterRecord(id) {
  return ufcLoad(`data/ufc/fighters/${ufcShard(id)}.json`).then((shard) => shard[id] || { fights: [], elo: [] });
}

function ufcEventFights(event) {
  return ufcLoad(`data/ufc/events/${String(event.date || "0000").slice(0, 4)}.json`).then((year) => (year[event.id] || []).sort((a, b) => a.o - b.o));
}
