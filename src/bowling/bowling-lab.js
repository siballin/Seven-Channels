// Bowling Lab: optional profile, equipment, lane observations and performance tools.
// All persistent additions use the existing bowling account state and record-level merge.
const bowlingLabCollections = ["profiles", "equipment", "maintenance", "measurements", "observations", "drills"];
const bowlingLabConditions = [["", "Unknown"], ["fresh", "Fresh"], ["transition", "Transition"], ["burn", "Burn"], ["carrydown", "Carrydown"]];
const bowlingLabResults = [["", "Not tagged"], ["strike", "Strike"], ["pocket", "Pocket hit"], ["flat10", "Flat 10"], ["ring10", "Ringing 10"], ["high", "High"], ["light", "Light"], ["skid", "Skid / no recovery"], ["overhook", "Overhook"], ["missright", "Miss right"], ["missleft", "Miss left"], ["other", "Other"]];
const bowlingLabRoles = [["", "Unassigned"], ["fresh", "Fresh / strong"], ["benchmark", "Benchmark"], ["transition", "Transition"], ["burn", "Burn / weaker"], ["spare", "Spare"]];
const bowlingLabDrills = [
  ["Target accuracy", "Throw 10 first balls at one arrow target. Count shots within one board; repeat with the same ball."],
  ["10-pin spare", "Shoot 10 single 10-pin attempts; record makes, not total score."],
  ["Speed control", "Alternate your normal speed with a slightly slower comfortable approach. Keep target and release consistent."],
  ["Release consistency", "Use a one-step or foul-line drill at comfortable speed; compare balance and target accuracy."],
  ["Lane transition", "Record a baseline line, then change one variable at a time after the reaction changes."],
  ["Pocket carry", "Record pocket hits separately from strikes. Label observed flat and ringing corner pins only when you can see them."]
];
function bowlingLabNumber(value, min, max, integer = false) {
  if (value === "" || value === null || value === undefined || typeof value === "boolean") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null;
}
function bowlingLabChoice(value, options) { return options.some(([v]) => v === value) ? value : ""; }
function bowlingLabText(value, max = 120) { return bowlingText(value, max); }
function bowlingLabShot(value) {
  if (!value || typeof value !== "object") return null;
  const shot = {
    foot: bowlingLabNumber(value.foot, 1, 39), laydown: bowlingLabNumber(value.laydown, 1, 39),
    arrows: bowlingLabNumber(value.arrows, 1, 39), breakpoint: bowlingLabNumber(value.breakpoint, 1, 39),
    distance: bowlingLabNumber(value.distance, 15, 60), speed: bowlingLabNumber(value.speed, 1, 35),
    rpm: bowlingLabNumber(value.rpm, 1, 1000), lane: bowlingLabNumber(value.lane, 1, 200, true),
    pair: bowlingLabText(value.pair, 30), side: bowlingLabChoice(value.side, [["left"],["right"]]), oilLength: bowlingLabNumber(value.oilLength, 10, 60), center: bowlingLabText(value.center, 60),
    pattern: bowlingLabText(value.pattern, 60), condition: bowlingLabChoice(value.condition, bowlingLabConditions),
    result: bowlingLabChoice(value.result, bowlingLabResults), move: bowlingLabText(value.move, 100),
    notes: bowlingLabText(value.notes, 250), ball: bowlingNormalizeBallRef(value.ball)
  };
  return Object.values(shot).some(v => v !== null && v !== "") ? shot : null;
}
function bowlingLabShotRows(frames, input) {
  if (!Array.isArray(frames) || !Array.isArray(input)) return null;
  const rows = frames.map((frame, i) => frame.map((_, j) => bowlingLabShot(input[i]?.[j])));
  return rows.some(row => row.some(Boolean)) ? rows : null;
}
function bowlingLabRecord(value, kind) {
  if (!value || typeof value !== "object" || typeof value.id !== "string" || !value.id) return null;
  const base = { id: value.id.slice(0, 100), updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "", deleted: value.deleted === true };
  if (base.deleted) return base;
  const date = bowlingValidDate(value.date) ? value.date : "";
  if (kind === "profiles") return { ...base, id: "profile", handedness: bowlingLabChoice(value.handedness, [["right"], ["left"]]), style: bowlingLabChoice(value.style, [["one"], ["two"]]),
    speed: bowlingLabNumber(value.speed, 1, 35), rpm: bowlingLabNumber(value.rpm, 1, 1000), papOver: bowlingLabNumber(value.papOver, 0, 8), papUp: bowlingLabNumber(value.papUp, -5, 5),
    rotation: bowlingLabNumber(value.rotation, 0, 90), tilt: bowlingLabNumber(value.tilt, 0, 90), steps: bowlingLabNumber(value.steps, 1, 8, true), angle: bowlingLabText(value.angle, 80), notes: bowlingLabText(value.notes, 300) };
  if (kind === "equipment") return { ...base, role: bowlingLabChoice(value.role, bowlingLabRoles),
    read: bowlingLabNumber(value.read, 0, 10), shape: bowlingLabNumber(value.shape, 0, 10), strength: bowlingLabNumber(value.strength, 0, 10),
    weight: bowlingLabNumber(value.weight, 6, 16, true), bought: bowlingValidDate(value.bought) ? value.bought : "",
    status: bowlingLabChoice(value.status, [["active"], ["retired"], ["sold"]]), notes: bowlingLabText(value.notes, 250) };
  if (kind === "maintenance") {
    if (!date || !value.ballId || !["surface", "extraction", "drill", "clean", "other"].includes(value.kind)) return null;
    return { ...base, date, ballId: bowlingLabText(value.ballId, 80), kind: value.kind, surface: bowlingLabText(value.surface, 60), layout: bowlingLabText(value.layout, 40), notes: bowlingLabText(value.notes, 250) };
  }
  if (kind === "measurements") {
    if (!date) return null;
    return { ...base, date, fps: bowlingLabNumber(value.fps, 1, 1000), elapsed: bowlingLabNumber(value.elapsed, 1, 100000),
      feet: bowlingLabNumber(value.feet, 1, 80), revFrames: bowlingLabNumber(value.revFrames, 1, 10000), revs: bowlingLabNumber(value.revs, 0.25, 100),
      notes: bowlingLabText(value.notes, 250) };
  }
  if (kind === "observations") {
    const shot = bowlingLabShot(value.shot);
    if (!date || !shot) return null;
    return { ...base, date, game: bowlingLabNumber(value.game, 1, 12, true), frame: bowlingLabNumber(value.frame, 1, 10, true), shot };
  }
  if (kind === "drills") {
    if (!date || !bowlingLabDrills.some(([name]) => name === value.drill)) return null;
    const attempts = bowlingLabNumber(value.attempts, 1, 1000, true);
    return { ...base, date, drill: value.drill, attempts, made: attempts === null ? null : bowlingLabNumber(value.made, 0, attempts, true), notes: bowlingLabText(value.notes, 250) };
  }
  return null;
}
function bowlingLabNormalize(value) {
  const source = value && typeof value === "object" ? value : {};
  const result = {};
  for (const kind of bowlingLabCollections) {
    const records = new Map();
    for (const raw of Array.isArray(source[kind]) ? source[kind] : []) {
      const item = bowlingLabRecord(raw, kind);
      if (item && (!records.has(item.id) || bowlingNewerRecord(item, records.get(item.id)))) records.set(item.id, item);
    }
    result[kind] = [...records.values()].sort((a, b) => a.id.localeCompare(b.id));
  }
  return result;
}
function bowlingLabMerge(local, remote) {
  return bowlingLabNormalize(Object.fromEntries(bowlingLabCollections.map(kind => [kind, [...(local?.[kind] || []), ...(remote?.[kind] || [])]])));
}
function bowlingLabItems(state, kind) {
  return (state.lab?.[kind] || []).filter(v => !v.deleted).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.updatedAt.localeCompare(a.updatedAt));
}
function bowlingLabProfile(state = bowlingGetState()) { return bowlingLabItems(state, "profiles")[0] || {}; }
function bowlingLabEquipment(state, id) { return bowlingLabItems(state, "equipment").find(item => item.id === id) || {}; }
function bowlingLabUpsert(kind, record, mutation) {
  const saved = bowlingCommit((next, now) => {
    next.lab ||= bowlingLabNormalize({});
    const item = bowlingLabRecord({ ...record, id: record.id || bowlingId(kind), updatedAt: now }, kind);
    if (!item) throw new TypeError("Invalid Bowling Lab record");
    next.lab[kind] = next.lab[kind].filter(v => v.id !== item.id).concat(item);
    mutation?.(next, now, item);
  });
  if (saved && typeof showNotice === "function") showNotice("Bowling Lab saved.");
  return saved;
}
function bowlingLabRemove(kind, item) {
  if (!window.confirm("Remove this entry? It will also be removed from synced devices.")) return;
  bowlingLabUpsert(kind, { id: item.id, deleted: true });
  bowlingRefresh();
}
function bowlingLabMeasurement(values) {
  const fps = bowlingLabNumber(values.fps, 1, 1000), elapsed = bowlingLabNumber(values.elapsed, 1, 100000),
    feet = bowlingLabNumber(values.feet, 1, 80), revFrames = bowlingLabNumber(values.revFrames, 1, 10000),
    revs = bowlingLabNumber(values.revs, .25, 100);
  return { mph: fps && elapsed && feet ? feet * fps / elapsed * 3600 / 5280 : null,
    rpm: fps && revFrames && revs ? fps * revs / revFrames * 60 : null };
}
function bowlingLabHandicap(base, percentage, average) {
  return [base, percentage, average].every(Number.isFinite) ? Math.max(0, Math.floor((base - average) * percentage / 100)) : null;
}
// Scored games used after maintenance date; use actual throw metadata where available.
function bowlingLabUsage(state, ballId, after = "") {
  let tracked = 0, inferred = 0;
  for (const session of state.sessions) {
    let current = session.startBall?.id || "";
    for (const game of session.games) {
      const used = new Set([current, ...game.adjustments.map(a => a.ball?.id)].filter(Boolean));
      const actual = game.balls?.flat().filter(Boolean) || [];
      if (session.date > after && game.score !== null) {
        if (actual.includes(ballId)) tracked++;
        else if (!actual.length && used.has(ballId)) inferred++;
      }
      const last = game.adjustments.filter(a => a.ball).at(-1);
      if (last) current = last.ball.id;
    }
  }
  return { tracked, inferred, total: tracked + inferred };
}
// All known first-ball observations (including tenth-frame first throw only in frame aggregates).
function bowlingLabActualShots(sessions) {
  const rows = [];
  for (const session of sessions) {
    session.games.forEach((game, gameIndex) => {
      if (!game.frames) return;
      const replay = bowlingReplayFrames(game.frames);
      if (!replay.complete) return;
      replay.frames.forEach((frame, frameIndex) => frame.throws.forEach((item, slot) => {
        const meta = game.shotMeta?.[frameIndex]?.[slot] || {};
        rows.push({ source: "tracked", date: session.date, sessionId: session.id, game: gameIndex + 1, frame: frameIndex + 1,
          slot, fresh: item.fresh, before: item.before, mask: item.mask, strike: item.fresh ? item.mask === 0 : null,
          pocket: game.pocket?.[frameIndex]?.[slot] ?? null, ballId: game.balls?.[frameIndex]?.[slot] || meta.ball?.id || "",
          ...meta, center: meta.center || session.center, gameId: game.id });
      }));
    });
  }
  return rows;
}
function bowlingLabAnalytics(sessions) {
  const shots = bowlingLabActualShots(sessions), first = shots.filter(s => s.fresh), spares = shots.filter(s => !s.fresh && !bowlingIsSplit(s.before));
  const known = first.filter(s => s.pocket === 0 || s.pocket === 1);
  const flat10 = first.filter(s => s.result === "flat10" && s.mask === bowlingPinBit(10)).length;
  const ring10 = first.filter(s => s.result === "ring10" && s.mask === bowlingPinBit(10)).length;
  const tens = first.filter(s => s.mask === bowlingPinBit(10)).length;
  const groups = (rows, key) => {
    const grouped = new Map();
    for (const s of rows) {
      const name = key(s);
      if (name === "" || name === null || name === undefined) continue;
      const row = grouped.get(name) || { name, count: 0, strikes: 0, pocket: 0, known: 0 };
      row.count++; row.strikes += Number(s.strike);
      if (s.pocket !== null) { row.known++; row.pocket += Number(s.pocket === 1); }
      grouped.set(name, row);
    }
    return [...grouped.values()];
  };
  // For frames 1–9, estimate direct scoring gain if a missed non-split spare was made,
  // holding the next first ball constant. Include the extra pins in a preceding strike bonus.
  let spareOpportunity = 0, spareOpportunityFrames = 0;
  for (const session of sessions) for (const game of session.games) {
    if (!game.frames) continue;
    const replay = bowlingReplayFrames(game.frames);
    if (!replay.complete) continue;
    for (let i = 0; i < 9; i++) {
      const [first, second] = replay.frames[i].throws;
      if (!second || first.mask === 0 || second.mask === 0 || bowlingIsSplit(first.mask)) continue;
      const missed = bowlingPinCount(second.mask), nextFirst = replay.frames[i+1].throws[0].knocked;
      spareOpportunity += missed + nextFirst + (i > 0 && replay.frames[i-1].throws[0].mask === 0 ? missed : 0);
      spareOpportunityFrames++;
    }
  }
  const switches = [];
  const bySession = new Map();
  for (const s of first) {
    if (!s.ballId) { bySession.delete(s.sessionId); continue; }
    const prior = bySession.get(s.sessionId);
    if (prior && prior.ballId !== s.ballId) switches.push({ before: prior, after: s });
    bySession.set(s.sessionId, s);
  }
  return { shots, first, known, flat10, ring10, tens, nonSplit: spares.length, nonSplitMade: spares.filter(s => s.mask === 0).length,
    missedPins: spares.reduce((n, s) => n + bowlingPinCount(s.mask), 0), spareOpportunity, spareOpportunityFrames, switches,
    byGame: groups(first, s => s.game).sort((a,b) => a.name-b.name), byFrame: groups(first.filter(s => s.slot === 0), s => s.frame).sort((a,b) => a.name-b.name),
    byLane: groups(first, s => s.lane), bySide: groups(first, s => s.side),
    byCondition: groups(first, s => s.condition), byPattern: groups(first, s => s.pattern), byCenter: groups(first, s => s.center), bySurface: groups(first, s => s.ball?.surface ? s.ball.name + " · " + s.ball.surface : "") };
}
function bowlingLabParseFrames(values) {
  // Each frame uses slash-separated lists of standing pins; "-" is no pins left.
  if (!Array.isArray(values) || values.length !== 10) return null;
  const frames = [];
  for (const value of values) {
    const throws = String(value).trim().split("/");
    if (throws.length > 3) return null;
    const masks = [];
    for (const part of throws) {
      const token = part.trim();
      if (token === "-" || token.toUpperCase() === "X") { masks.push(0); continue; }
      if (!/^\d{1,2}(?:[ ,+-]+\d{1,2})*$/.test(token)) return null;
      const pins = token.split(/[ ,+-]+/).map(Number);
      if (pins.some(p => p < 1 || p > 10) || new Set(pins).size !== pins.length) return null;
      masks.push(pins.reduce((m,p) => m | bowlingPinBit(p), 0));
    }
    frames.push(masks);
  }
  const replay = bowlingReplayFrames(frames);
  return replay.complete && JSON.stringify(replay.data) === JSON.stringify(frames) ? replay : null;
}
function bowlingLabCorrectGame(game, frames) {
  const prior = bowlingReplayFrames(game.frames || []), corrected = bowlingReplayFrames(frames);
  const keep = (i,j) => {
    const a = prior.frames[i]?.throws[j], b = corrected.frames[i]?.throws[j];
    return a && b && a.mask === b.mask && a.before === b.before && a.fresh === b.fresh;
  };
  return { ...game, frames, score: corrected.total,
    balls: frames.map((frame,i) => frame.map((_,j) => keep(i,j) ? game.balls?.[i]?.[j] || "" : "")),
    pocket: frames.map((frame,i) => frame.map((_,j) => keep(i,j) ? game.pocket?.[i]?.[j] ?? null : null)),
    shotMeta: frames.map((frame,i) => frame.map((_,j) => keep(i,j) ? game.shotMeta?.[i]?.[j] || null : null)) };
}

// Shared view building blocks.
function bowlingLabPanel(title, description = "") {
  const panel = element("section", "bowling-panel bl-panel");
  panel.append(element("h3", "", title));
  if (description) panel.append(element("p", "bowling-panel-intro", description));
  return panel;
}
function bowlingLabLink(label, route) { const a = element("a", "bl-link", label); a.href = "#bowling" + (route ? "/" + route : ""); return a; }
function bowlingLabButton(label, action, secondary = false) {
  const btn = element("button", secondary ? "secondary" : "", label); btn.type = "button"; btn.addEventListener("click", action); return btn;
}
function bowlingLabFields(parent, fields, prefix, data = {}) {
  const grid = element("div", "bl-fields"), controls = {};
  for (const f of fields) {
    const [key, label, type, a, b, step] = f;
    const id = prefix + "-" + key, value = data[key] ?? "";
    let control;
    if (type === "select") control = bowlingSelect(id, a, String(value));
    else if (type === "textarea") { control = element("textarea", ""); control.id = id; control.rows = 2; control.maxLength = a || 250; control.value = value; }
    else {
      control = bowlingInput(id, String(value), { type: type || "text", maxLength: type === "text" ? a || 120 : undefined });
      if (type === "number") { control.min = a; control.max = b; control.step = step || "any"; control.inputMode = "decimal"; }
    }
    controls[key] = control;
    grid.append(bowlingField(label, control));
  }
  parent.append(grid);
  return { controls, read: () => Object.fromEntries(Object.entries(controls).map(([k,c]) => [k, c.value])) };
}
function bowlingLabForm(panel, label, submit) {
  const form = element("form", "bl-form");
  panel.append(form);
  const footer = element("div", "bl-form-actions"), button = element("button", "", label), status = element("span", "bowling-status");
  button.type = "submit"; status.setAttribute("role", "status");
  form.addEventListener("submit", event => {
    event.preventDefault();
    try { const result = submit(); if (typeof result === "string") status.textContent = result; }
    catch (err) { status.textContent = err.message || "Could not save."; status.classList.add("error"); }
  });
  return { form, finish: () => { footer.append(button, status); form.append(footer); }, status };
}
function bowlingLabTable(title, headers, rows) {
  return bowlingStatsTable(title, headers, rows.map(row => row.map(cell => typeof cell === "object" && cell !== null ? cell : String(cell ?? "—"))));
}
function bowlingLabRate(made, total) { return total ? `${Math.round(made / total * 100)}% (${made}/${total})${total < 10 ? " · small sample" : ""}` : "—"; }
function bowlingLabMetric(label, value, note = "") {
  const metric = element("div", "bowling-metric");
  metric.append(element("span", "", label), element("strong", "", String(value ?? "—")));
  if (note) metric.append(element("small", "", note)); return metric;
}
function bowlingLabMetrics(items) { const div = element("div","bowling-metrics bl-metrics"); div.append(...items.map(item => bowlingLabMetric(...item))); return div; }
function bowlingLabBallOptions(state) { return [["", "Not selected"], ...state.balls.map(b => [b.id, b.name + (b.archived ? " (retired)" : "")])]; }
function bowlingLabEmpty(text) { return element("p", "bowling-empty", text); }
function bowlingLabShotFields(includeBall, state) {
  return [...(includeBall ? [["ballId","Ball","select",bowlingLabBallOptions(state)]] : []),
    ["foot","Feet / setup board","number",1,39,.5], ["laydown","Laydown board","number",1,39,.5], ["arrows","Arrow board","number",1,39,.5],
    ["breakpoint","Breakpoint board","number",1,39,.5], ["distance","Breakpoint distance (ft)","number",15,60,.5],
    ["speed","Speed (mph)","number",1,35,.1], ["rpm","Rev rate","number",1,1000,1],
    ["lane","Lane number","number",1,200,1], ["pair","Lane pair","text",30], ["side","Lane within pair","select",[["","Unknown"],["left","Left"],["right","Right"]]], ["center","Center","text",60],
    ["pattern","Oil pattern","text",60], ["oilLength","Oil length (ft)","number",10,60,.5], ["condition","Lane condition","select",bowlingLabConditions],
    ["result","Observed reaction","select",bowlingLabResults], ["move","Adjustment","text",100], ["notes","Notes","textarea",250]];
}
function bowlingLabShotWithBall(value, ball) { return bowlingLabShot({ ...value, ball: bowlingBallSnapshot(ball) }); }

function createBowlingLabOverview(state) {
  const root = element("div", "bl-stack");
  root.append(createBowlingDashboard(state));
  const panel = bowlingLabPanel("Bowling Lab", "Prepare for the next set, then record what actually happens on the lanes.");
  const profile = bowlingLabProfile(state), league = state.leagues.find(l => !l.archived && l.night === new Date().getDay());
  const last = state.sessions.find(s => bowlingScores(s).length);
  const measurements = [profile.speed !== null && profile.speed !== undefined ? profile.speed + " mph" : "", profile.rpm ? profile.rpm + " RPM" : ""].filter(Boolean).join(" · ");
  panel.append(bowlingLabMetrics([
    ["Tonight", league?.name || "No league scheduled", league?.center || "Select a session type in Live Bowling"],
    ["Last set", last ? bowlingScores(last).join(" / ") : "—", last ? bowlingFormatDate(last.date) : "Log a session"],
    ["Active arsenal", state.balls.filter(b => !b.archived).length, "Balls in your inventory"],
    ["Bowler profile", measurements || "Not set", "Release speed and rev rate"]
  ]));
  const actions = element("div", "bl-tiles");
  for (const [title, href, desc] of [
    ["Start live bowling", "scorer", "Score each throw, log your ball and optional line."],
    ["Log / edit a session", "log", "Enter scores and adjustment notes, review scoresheets."],
    ["Plan your line", "lane", "Map shots, lane conditions and transitions."],
    ["Manage arsenal", "arsenal", "Compare reaction shapes and track maintenance."],
    ["Bowler profile", "profile", "Track PAP, release, style and measurements."],
    ["Coach & practice", "coach", "Work on one adjustment or skill at a time."]
  ]) {
    const link = element("a", "bl-tile"); link.href = "#bowling/" + href;
    link.append(element("strong", "", title), element("span", "", desc)); actions.append(link);
  }
  panel.append(actions); root.append(panel, createBowlingLabTransfer(state));
  return root;
}

function createBowlingLabProfile(state) {
  const root = element("div", "bl-stack"), panel = bowlingLabPanel("Bowler profile", "Your current measurements — edit them as your release changes. Nothing is inferred from ball speed alone.");
  const current = bowlingLabProfile(state);
  let fields;
  const editor = bowlingLabForm(panel, "Save profile", () => {
    const value = fields.read();
    bowlingLabUpsert("profiles", { ...value, id: "profile" }); bowlingRefresh("bl-profile-speed");
  });
  fields = bowlingLabFields(editor.form, [
    ["handedness","Handedness","select",[["","Not set"],["right","Right"],["left","Left"]]],
    ["style","Delivery style","select",[["","Not set"],["one","One-handed"],["two","Two-handed"]]],
    ["speed","Release speed (mph)","number",1,35,.1], ["rpm","Rev rate (RPM)","number",1,1000,1],
    ["papOver","PAP over (inches)","number",0,8,.125], ["papUp","PAP up (+) / down (−)","number",-5,5,.125],
    ["rotation","Axis rotation (°)","number",0,90,1], ["tilt","Axis tilt (°)","number",0,90,1],
    ["steps","Approach steps","number",1,8,1], ["angle","Preferred angles","text",80], ["notes","Technique notes","textarea",300]
  ], "bl-profile", current); editor.finish();
  root.append(panel, createBowlingLabMeasurements(state));
  return root;
}
function createBowlingLabMeasurements(state) {
  const panel = bowlingLabPanel("Video measurement lab", "Count frames in your video. Speed is average over the entered distance, not necessarily release speed; RPM is calculated over the counted revolutions.");
  let fields;
  const output = element("div", "bl-measure-result");
  const editor = bowlingLabForm(panel, "Save measurement", () => {
    const value = fields.read(), result = bowlingLabMeasurement(value);
    if (!result.mph && !result.rpm) return "Enter enough valid measurements to calculate speed or RPM.";
    bowlingLabUpsert("measurements", value); bowlingRefresh("bl-measure-fps");
  });
  fields = bowlingLabFields(editor.form, [
    ["date","Date","date"], ["fps","Video FPS","number",1,1000,1], ["elapsed","Frames traveled","number",1,100000,1],
    ["feet","Distance traveled (ft)","number",1,80,.1], ["revFrames","Frames for rotation(s)","number",1,10000,.1],
    ["revs","Revolutions counted","number",.25,100,.25], ["notes","Measurement notes","textarea",250]
  ], "bl-measure", { date: bowlingToday(), fps: 60, feet: 60, revs: 1 });
  fields.controls.date.required = true;
  const videoTools = element("details","bl-live-extra");
  videoTools.append(element("summary","","Open a local video and mark measurements"));
  const video = element("video","bl-video"); video.controls = true; video.preload = "metadata";
  const pick = element("input",""); pick.type = "file"; pick.accept = "video/*"; pick.id = "bl-video-file";
  const time = element("p","bowling-stats-note","Choose a local clip. It stays on this device.");
  const marks = { release:null, impact:null, revStart:null, revEnd:null };
  let videoUrl = "";
  const fps = () => bowlingLabNumber(fields.controls.fps.value,1,1000);
  const updateTime = () => { time.textContent = `Time: ${video.currentTime.toFixed(3)} s · approximate frame ${fps()?Math.round(video.currentTime*fps()):"—"} (using entered FPS)`; };
  const step = delta => { if (!fps() || !Number.isFinite(video.duration)) return; video.pause(); video.currentTime = Math.max(0,Math.min(video.duration,video.currentTime+delta/fps())); };
  const setMark = key => {
    if (!Number.isFinite(video.duration)||!fps()) return;
    marks[key] = video.currentTime;
    if(marks.release!==null&&marks.impact!==null&&marks.impact>marks.release) fields.controls.elapsed.value=Math.max(1,Math.round((marks.impact-marks.release)*fps()));
    if(marks.revStart!==null&&marks.revEnd!==null&&marks.revEnd>marks.revStart) fields.controls.revFrames.value=Math.max(1,Math.round((marks.revEnd-marks.revStart)*fps()));
    draw(); updateTime(); markNote.textContent=Object.entries(marks).filter(([,v])=>v!==null).map(([k,v])=>k+": "+v.toFixed(3)+"s").join(" · ");
  };
  const markNote=element("p","bowling-stats-note","");
  pick.addEventListener("change",()=>{
    if(videoUrl)URL.revokeObjectURL(videoUrl);
    Object.keys(marks).forEach(k=>marks[k]=null);markNote.textContent="";
    if(!pick.files?.[0])return;
    videoUrl=URL.createObjectURL(pick.files[0]);video.src=videoUrl;
  });
  video.addEventListener("timeupdate",updateTime);
  video.addEventListener("seeked",updateTime);
  const markControls=element("div","bl-inline");
  markControls.append(bowlingLabButton("−1 frame",()=>step(-1),true),bowlingLabButton("+1 frame",()=>step(1),true),
    bowlingLabButton("Mark release",()=>setMark("release"),true),bowlingLabButton("Mark impact",()=>setMark("impact"),true),
    bowlingLabButton("Mark rotation start",()=>setMark("revStart"),true),bowlingLabButton("Mark rotation end",()=>setMark("revEnd"),true));
  videoTools.append(bowlingField("Local clip (not uploaded)",pick),video,time,markControls,markNote,element("p","bowling-stats-note","Browser seeking and variable-frame-rate footage can affect accuracy. Enter the actual recording FPS and verify visible landmarks; this is manual marking, not automated tracking."));
  editor.form.append(videoTools);
  const draw = () => {
    const result = bowlingLabMeasurement(fields.read());
    output.replaceChildren(bowlingLabMetric("Average speed", result.mph ? result.mph.toFixed(2) + " mph" : "—"), bowlingLabMetric("Rev rate", result.rpm ? result.rpm.toFixed(0) + " RPM" : "—"));
  };
  Object.values(fields.controls).forEach(control => control.addEventListener("input", draw)); draw();
  editor.form.append(output, bowlingLabButton("Use measured RPM in profile", () => {
    const result = bowlingLabMeasurement(fields.read());
    if (!result.rpm || result.rpm > 1000) { editor.status.textContent = "Enter valid rotation measurements first."; return; }
    bowlingLabUpsert("profiles", { ...bowlingLabProfile(), id: "profile", rpm: Math.round(result.rpm) }); bowlingRefresh("bl-profile-rpm");
  }, true)); editor.finish();
  const history = bowlingLabItems(state, "measurements");
  if (history.length) {
    panel.append(bowlingLabTable("Measurement history", ["Date","Speed (average)","RPM","Notes",""], history.map(m => {
      const v = bowlingLabMeasurement(m);
      return [m.date, v.mph ? v.mph.toFixed(2) + " mph" : "—", v.rpm ? Math.round(v.rpm) : "—", m.notes, bowlingLabButton("Remove", () => bowlingLabRemove("measurements", m), true)];
    })));
    const series = history.slice().reverse();
    for (const [key, label, max] of [["mph","Average speed (mph)",35],["rpm","Rev rate (RPM)",1000]]) {
      const rows = series.filter(m => bowlingLabMeasurement(m)[key] !== null).map(m => ({ label:m.date, short:m.date.slice(5), values:{ value:bowlingLabMeasurement(m)[key] } }));
      if (rows.length > 1) panel.append(element("h4","",label), bowlingStatsLineChart({ rows, series:[{name:label,key:"value",className:"is-c1",line:true,dots:true}], min:0,max:Math.max(max,...rows.map(r=>r.values.value)),format:v=>Number(v).toFixed(key==="mph"?1:0),ariaLabel:label }));
    }
  } else panel.append(bowlingLabEmpty("Save your first measurement to see progress over time."));
  return panel;
}

// Lane chart is an observation diagram, not a physics simulator. Board 1 on bowler's right.
function bowlingLabLaneCanvas(rows, current, onPoint) {
  const canvas = element("canvas", "bl-lane");
  canvas.width = 420; canvas.height = 670; canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label","Bowling lane, 39 boards from right to left, arrows at 15 feet and headpin at 60 feet. Paths connect recorded points.");
  const ctx = canvas.getContext("2d");
  const left = 45, right = 375, top = 35, bottom = 605;
  const x = board => right - (board - .5) / 39 * (right-left), y = feet => bottom - feet / 60 * (bottom-top);
  const colors = ["#7dd3fc", "#fbbf24", "#c4b5fd", "#86efac", "#fb7185", "#fcb8f2"];
  if (ctx) {
    ctx.fillStyle = "#18242d"; ctx.fillRect(0,0,420,670);
    ctx.fillStyle = "#b98850"; ctx.fillRect(left,top,right-left,bottom-top);
    for (let board=1; board<=39; board++) {
      const bx = x(board); ctx.fillStyle = board % 2 ? "#d7a971" : "#c99b63";
      ctx.fillRect(bx-(right-left)/78,top,(right-left)/39,bottom-top);
      if (board%5===0) { ctx.strokeStyle="#b28250";ctx.beginPath();ctx.moveTo(bx,top);ctx.lineTo(bx,bottom);ctx.stroke(); }
    }
    for (const feet of [0,15,30,45,60]) {
      ctx.strokeStyle=feet===0?"#f5f5f4":"#85613c"; ctx.lineWidth=feet===0?3:1; ctx.beginPath();ctx.moveTo(left,y(feet));ctx.lineTo(right,y(feet));ctx.stroke();
      ctx.fillStyle="#f1f5f9";ctx.font="12px system-ui";ctx.textAlign="right";ctx.fillText(feet+" ft",left-6,y(feet)+4);
    }
    for (const board of [5,10,15,20,25,30,35]) {
      const bx=x(board), by=y(15);
      ctx.fillStyle="#634423";ctx.beginPath();ctx.moveTo(bx,by-6);ctx.lineTo(bx-4,by+6);ctx.lineTo(bx+4,by+6);ctx.closePath();ctx.fill();
    }
    for (const board of [1,5,10,15,20,25,30,35,39]) { ctx.fillStyle="#f1f5f9";ctx.font="12px system-ui";ctx.textAlign="center";ctx.fillText(String(board),x(board),bottom+22); }
    ctx.fillStyle="#f8fafc";ctx.beginPath();ctx.arc(x(20),top+3,5,0,Math.PI*2);ctx.fill();
    const lane = document.createElement("canvas");
    lane.width=canvas.width; lane.height=canvas.height;
    lane.getContext("2d").drawImage(canvas,0,0);
    const draw = (shot,color,preview,progress) => {
      const points = laneSamples(shot,progress);
      if (points.length) {
        ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=preview?3:2;
        ctx.setLineDash(preview?[7,4]:[]);ctx.beginPath();
        points.forEach(([board,feet],i) => i?ctx.lineTo(x(board),y(feet)):ctx.moveTo(x(board),y(feet)));ctx.stroke();ctx.setLineDash([]);
        for (const [board,feet] of points) { ctx.beginPath();ctx.arc(x(board),y(feet),preview?5:3.5,0,Math.PI*2);ctx.fill(); }
      }
      if (Number.isFinite(shot.foot)) { ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x(shot.foot),bottom+44,5,0,Math.PI*2);ctx.stroke(); }
    };
    canvas.drawLines=(progress=1,active=null)=>{
      ctx.drawImage(lane,0,0);
      if(active) draw(active,"#fff",false,progress);
      else {
        rows.forEach((row,i)=>draw(row,colors[i%colors.length],false,progress));
        if(current) draw(current,"#fff",true,progress);
      }
    };
    canvas.drawLines();
  }
  if (onPoint) canvas.addEventListener("pointerdown", event => {
    const rect=canvas.getBoundingClientRect(), px=(event.clientX-rect.left)*420/rect.width, py=(event.clientY-rect.top)*670/rect.height;
    if(px<left || px>right || py<top || py>bottom+52) return;
    onPoint(Math.max(1,Math.min(39,Math.round(((right-px)/(right-left)*39+.5)*2)/2)), Math.max(15,Math.min(60,Math.round((bottom-py)/(bottom-top)*60*2)/2)));
  });
  return canvas;
}
function bowlingLabLaneRows(state) {
  // Journal observations are not added to score-based strike/carry totals.
  const manual = bowlingLabItems(state,"observations").map(o=>({...o.shot,date:o.date,game:o.game,frame:o.frame,source:"journal",id:o.id,ballId:o.shot.ball?.id||""}));
  const live = bowlingLabActualShots(state.sessions).filter(s=>s.fresh && (s.laydown!=null || s.arrows!=null || s.breakpoint!=null || s.foot!=null || s.condition || s.move || s.result || s.pattern || s.lane!=null || s.oilLength!=null || s.side));
  return manual.concat(live).sort((a,b)=>b.date.localeCompare(a.date));
}
function createBowlingLabLane(state) {
  const root = element("div","bl-stack"), panel = bowlingLabPanel("Lane Lab", "Map observed line points. Board 1 is on the right side as viewed from the approach. Lines connect observations; they do not predict ball motion.");
  let fields, journal = bowlingLabLaneRows(state), mapped = journal.filter(s=>[s.foot,s.laydown,s.arrows,s.breakpoint].some(v=>v!=null)), selected = mapped.slice(0,6), step = "laydown";
  const layout=element("div","bl-lane-layout"), map=element("div","bl-map"), editorPanel=element("div","bl-lane-editor"), chart=element("div","bl-chart");
  const controls=element("div","bl-map-controls");
  const stage=bowlingSelect("bl-map-stage",[["foot","Feet / setup"],["laydown","Laydown"],["arrows","Arrows"],["breakpoint","Breakpoint"]],step);
  stage.addEventListener("change",()=>step=stage.value);
  const legend=element("div","bl-legend"), filter=bowlingSelect("bl-lane-filter",[["all","Latest 6 mapped shots"],...Array.from(new Set(journal.map(s=>s.date))).slice(0,100).map(date=>[date,date])],"all");
  const colors=["#7dd3fc","#fbbf24","#c4b5fd","#86efac","#fb7185","#fcb8f2"];
  const refresh=()=>{
    const current=bowlingLabShot(fields.read());
    chart.replaceChildren(bowlingLabLaneCanvas(selected,current,(board,feet)=>{
      fields.controls[step].value=String(board);
      if(step==="breakpoint") fields.controls.distance.value=String(feet);
      refresh();
    }));
    const canvas=chart.firstChild;
    if(canvas.drawLines)chart.append(lanePlayer(selected,current,mapped.filter(s=>filter.value==="all"||s.date===filter.value),canvas));
    legend.replaceChildren(...selected.map((s,i)=>{
      const text=element("div","bl-legend-item"); const dot=element("span","bl-dot");dot.style.background=colors[i%colors.length];
      text.append(dot,element("span","",`${s.date} · G${s.game??"?"} F${s.frame??"?"} · ${s.ball?.name||bowlingBallNameFor(s.ballId,state)||"Ball not set"}`));return text;
    }),element("small","","White dashed = current observation"));
  };
  controls.append(bowlingField("Tap lane to set",stage),bowlingField("Overlay sessions",filter));
  filter.addEventListener("change",()=>{selected=mapped.filter(s=>filter.value==="all"||s.date===filter.value).slice(0,6);refresh();});
  map.append(controls, chart, legend);
  let editing=null;
  const logging=bowlingLabForm(editorPanel,"Save lane observation",()=>{
    const value=fields.read(), shot=editing?.shot.ball?.id===value.ballId ? bowlingLabShot({...value,ball:editing.shot.ball}) : bowlingLabShotWithBall(value,state.balls.find(b=>b.id===value.ballId));
    if(!shot || !value.date) return "Enter a date and at least one observation.";
    bowlingLabUpsert("observations",{id:editing?.id,date:value.date,game:value.game,frame:value.frame,shot}); bowlingRefresh("bl-lane-date");
  });
  fields=bowlingLabFields(logging.form,[["date","Date","date"],["game","Game","number",1,12,1],["frame","Frame","number",1,10,1],...bowlingLabShotFields(true,state)],"bl-lane",{date:bowlingToday(),center:state.sessions[0]?.center||""});
  fields.controls.date.required=true; Object.values(fields.controls).forEach(c=>c.addEventListener("input",refresh)); logging.finish();
  refresh(); layout.append(map,editorPanel);panel.append(layout);root.append(panel);
  const log=bowlingLabPanel("Transition journal","Filter the overlay above by date. Manual observations are kept separately from score-based metrics.");
  if (journal.length) log.append(bowlingLabTable("Lane observations",["Date","Game / frame","Ball","Line (lay / arrows / BP)","Condition / lane","Reaction / adjustment",""],journal.slice(0,100).map(s=>{
    const actions=element("div","bl-inline");
    if (s.source==="journal") {
      const item=bowlingLabItems(state,"observations").find(o=>o.id===s.id);
      actions.append(bowlingLabButton("Edit",()=>{
        editing=item;
        const values={...item.shot,date:item.date,game:item.game,frame:item.frame,ballId:item.shot.ball?.id||""};
        Object.entries(fields.controls).forEach(([k,c])=>c.value=values[k]??""); refresh();panel.scrollIntoView({block:"start"});
      },true),bowlingLabButton("Remove",()=>bowlingLabRemove("observations",item),true));
    } else actions.append(element("small","","Live scorecard"));
    return [s.date,`G${s.game??"—"} / F${s.frame??"—"}`,s.ball?.name||bowlingBallNameFor(s.ballId,state)||"—",`${s.laydown??"—"} / ${s.arrows??"—"} / ${s.breakpoint??"—"}${s.distance?" @ "+s.distance+" ft":""}`,[s.condition,s.pattern,s.oilLength?s.oilLength+" ft":"",s.side,s.lane?"Lane "+s.lane:"",s.pair].filter(Boolean).join(" · ")||"—",[bowlingLabResults.find(([v])=>v===s.result)?.[1],s.move,s.notes].filter(Boolean).join(" · "),actions];
  }))); else log.append(bowlingLabEmpty("No observations yet. Save a line here, or enable shot tracking during Live Bowling."));
  root.append(log);return root;
}

function createBowlingLabArsenal(state) {
  const root=element("div","bl-stack"), top=bowlingLabPanel("Equipment Lab","Your observed ball reactions, maintenance and equipment history.");
  top.append(bowlingLabLink("Compare database balls","compare"));
  const active=state.balls.filter(b=>!b.archived), rated=active.map(b=>({ball:b,settings:bowlingLabEquipment(state,b.id)})).filter(x=>x.settings.read!=null&&x.settings.shape!=null);
  const plot=element("div","bl-matrix");plot.setAttribute("role","group");plot.setAttribute("aria-label","Observed arsenal motion: early to late on horizontal axis, smooth to angular on vertical axis.");
  const yLabel=element("span","bl-axis-y","Angular ↑ · Smooth ↓"), xLabel=element("span","bl-axis-x","Early read  ←  Lane read  →  Late read");
  const area=element("div","bl-matrix-area");
  for(const {ball,settings} of rated) {
    const point=element("div","bl-ball-point");
    point.style.left=(settings.read/10*100)+"%";point.style.bottom=(settings.shape/10*100)+"%";
    const size=24+(settings.strength??5)*3;
    const marker=element("span","bl-ball-marker");marker.dataset.catalogId=ball.catalog?.id||"";marker.style.width=size+"px";marker.style.height=size+"px";
    const catalog=bowlingCatalog?.balls.find(b=>b.id===ball.catalog?.id);
    const image=catalog?.image;
    if(image&&/^https:\/\//.test(image)) {const img=element("img","");img.src=image;img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";marker.append(img);}
    else marker.textContent="●";
    point.append(marker,element("span","bl-ball-label",ball.name));area.append(point);
  }
  plot.append(yLabel,area,xLabel);top.append(plot);
  top.append(rated.length?bowlingLabTable("Observed motion ratings",["Ball","Role","Read (0 early – 10 late)","Shape (0 smooth – 10 angular)","Strength (0–10)"],rated.map(({ball,settings})=>[ball.name,bowlingLabRoles.find(([v])=>v===settings.role)?.[1],settings.read,settings.shape,settings.strength])):bowlingLabEmpty("Rate your active balls below to populate the matrix. Ratings reflect your observations, not manufacturer claims."));
  root.append(top);
  if(!bowlingCatalog&&!bowlingCatalogFailed) bowlingLoadCatalog().then(catalog=>{
    if(!top.isConnected)return;
    for(const marker of top.querySelectorAll("[data-catalog-id]")){
      const ball=catalog.balls.find(b=>b.id===marker.dataset.catalogId);
      if(ball?.image?.startsWith("https://")) marker.replaceChildren(bowlingCatalogImage(ball,"bl-matrix-image"));
    }
  },()=>{});
  const gear=bowlingLabPanel("Ball profiles","Assign roles relative to your own arsenal; actual strength depends on the lane and your release.");
  let fields;
  const editor=bowlingLabForm(gear,"Save ball profile",()=>{
    const v=fields.read(); if(!v.ballId)return "Select a ball first.";
    bowlingLabUpsert("equipment",{...v,id:v.ballId},(next,now,item)=>{
      const ball=next.balls.find(b=>b.id===item.id);if(ball&&item.status){ball.archived=item.status!=="active";ball.updatedAt=now;}
    });bowlingRefresh("bl-gear-ballId");
  });
  const options=bowlingLabBallOptions(state);
  fields=bowlingLabFields(editor.form,[["ballId","Ball","select",options],["role","Primary role","select",bowlingLabRoles],
    ["read","Read (0 early, 10 late)","number",0,10,.5],["shape","Shape (0 smooth, 10 angular)","number",0,10,.5],["strength","Relative strength (0–10)","number",0,10,.5],
    ["weight","Actual ball weight (lb)","number",6,16,1],["bought","Purchase date","date"],
    ["status","Inventory status","select",[["","Not set"],["active","Active"],["retired","Retired"],["sold","Sold"]]],["notes","Best uses / observations","textarea",250]],"bl-gear",{ballId:active[0]?.id||state.balls[0]?.id||""});
  const populate=()=>{
    const ball=state.balls.find(b=>b.id===fields.controls.ballId.value), settings=bowlingLabEquipment(state,ball?.id);
    Object.entries(fields.controls).forEach(([key,c])=>{if(key!=="ballId")c.value=settings[key]??(key==="status"&&ball?(ball.archived?"retired":"active"):"");});
  };
  fields.controls.ballId.addEventListener("change",populate);populate();editor.finish();
  if(state.balls.length) gear.append(bowlingLabTable("Equipment roles",["Ball","Status","Role","Weight","Purchased","Observed notes"],state.balls.map(b=>{
    const s=bowlingLabEquipment(state,b.id);return [b.name,s.status==="sold"&&b.archived?"Sold":b.archived?"Retired":"Active",bowlingLabRoles.find(([v])=>v===s.role)?.[1]||"Unassigned",s.weight?s.weight+" lb":"—",s.bought,s.notes];
  })));
  root.append(gear,createBowlingLabMaintenance(state),createBowlingArsenal(state));return root;
}
function createBowlingLabMaintenance(state) {
  const panel=bowlingLabPanel("Maintenance tracker","Log surface changes, oil extractions, drilling and cleaning. Games since service count dates after the service; tracked and inferred use are separated.");
  const items=bowlingLabItems(state,"maintenance");
  if(state.balls.length) panel.append(bowlingLabTable("Maintenance status",["Ball","Last surface","Games since surface","Last extraction","Games since extraction"],state.balls.map(b=>{
    const surf=items.find(i=>i.ballId===b.id&&i.kind==="surface"), extract=items.find(i=>i.ballId===b.id&&i.kind==="extraction");
    const summary=record=>{if(!record)return "No service logged";const u=bowlingLabUsage(state,b.id,record.date);return `${u.total} (${u.tracked} tracked, ${u.inferred} inferred)`;};
    return [b.name,surf?.date||"—",summary(surf),extract?.date||"—",summary(extract)];
  })));
  let fields;
  const editor=bowlingLabForm(panel,"Log maintenance",()=>{
    const v=fields.read();if(!v.ballId||!v.date||!v.kind)return "Select a ball, date and maintenance type.";
    bowlingLabUpsert("maintenance",v,(next,now,item)=>{
      const ball=next.balls.find(b=>b.id===item.ballId);
      // Only a service recorded today updates the current specs, avoiding accidental historical rewrites.
      if(ball&&item.date===bowlingToday()) {if(item.kind==="surface"&&item.surface)ball.surface=item.surface;if(item.kind==="drill"&&item.layout)ball.layout=item.layout;ball.updatedAt=now;}
    });bowlingRefresh("bl-maint-ballId");
  });
  fields=bowlingLabFields(editor.form,[["ballId","Ball","select",bowlingLabBallOptions(state)],["date","Date","date"],
    ["kind","Type","select",[["surface","Surface / resurfacing"],["extraction","Oil extraction"],["drill","Drilling / layout"],["clean","Cleaning"],["other","Other"]]],
    ["surface","Surface (grit / polish)","text",60],["layout","Layout","text",40],["notes","Notes","textarea",250]],"bl-maint",{date:bowlingToday(),ballId:state.balls.find(b=>!b.archived)?.id||"",kind:"surface"});
  fields.controls.date.required=true;editor.finish();
  const allShots=bowlingLabActualShots(state.sessions).filter(s=>s.fresh);
  const comparisons=state.balls.map(b=>{
    const event=items.find(i=>i.ballId===b.id&&i.kind==="surface");
    if(!event)return null;
    const before=allShots.filter(s=>s.ballId===b.id&&s.date<event.date);
    const after=allShots.filter(s=>s.ballId===b.id&&s.date>event.date);
    return [b.name,event.date,bowlingLabRate(before.filter(s=>s.strike).length,before.length),bowlingLabRate(after.filter(s=>s.strike).length,after.length)];
  }).filter(Boolean);
  if(comparisons.length)panel.append(bowlingLabTable("Before / after latest logged surface service",["Ball","Service date","Strike rate before","Strike rate after"],comparisons),element("p","bowling-stats-note","Same-day shots are excluded; changes may reflect lane conditions or execution as well as surface."));
  if(items.length) panel.append(bowlingLabTable("Service history",["Date","Ball","Service","Surface / layout","Notes",""],items.map(i=>[i.date,bowlingBallNameFor(i.ballId,state),i.kind,[i.surface,i.layout].filter(Boolean).join(" · "),i.notes,bowlingLabButton("Remove",()=>bowlingLabRemove("maintenance",i),true)])));
  return panel;
}
function createBowlingLabCompare(state) {
  const panel=bowlingLabPanel("Ball comparison","Compare up to four balls at the same listed specification weight. Filter first; unavailable same-weight data is never estimated.");
  createBowlingCatalogLoading(panel,catalog=>{
    const weights=[...new Set(catalog.balls.map(b=>b.weight).filter(Boolean))].sort((a,b)=>a-b);
    const weight=bowlingSelect("bl-compare-weight",weights.map(w=>[String(w),w+" lb"]),String(weights.includes(15)?15:weights[0]));
    const form=element("div","bl-compare-controls"), result=element("div","bl-stack");
    const selects=Array.from({length:4},(_,i)=>bowlingSelect("bl-compare-"+i,[["","Choose a ball"]],""));
    const search=bowlingInput("bl-compare-search","",{placeholder:"Filter by ball or brand"});
    const render=()=>{
      const chosen=[...new Set(selects.map(s=>s.value).filter(Boolean))].map(id=>catalog.balls.find(b=>b.id===id)).filter(Boolean);
      result.replaceChildren();
      if(!chosen.length){result.append(bowlingLabEmpty("Select two or more balls to compare."));return;}
      const grid=element("div","bl-compare-cards");
      for(const ball of chosen){
        const card=element("div","bl-equipment-card");card.append(bowlingCatalogImage(ball,"bl-compare-image"),element("strong","",ball.brand+" "+ball.name),element("small","",ball.weight+" lb specs"));grid.append(card);
      }
      result.append(grid);
      const fields=[["Weight",b=>b.weight+" lb"],["RG",b=>bowlingFormatSpec(b.rg)],["Differential",b=>bowlingFormatSpec(b.diff)],["Intermediate diff.",b=>bowlingFormatSpec(b.intDiff)],["Cover type",b=>b.coverTypeLabel||bowlingCoverLabel(b.coverType)],["Coverstock",b=>b.coverstock],["Core",b=>b.core+" ("+(b.symmetry||"unknown")+")"],["Factory finish",b=>b.finish],["Performance class",b=>b.performance||"—"]];
      const stats=bowlingStatsBalls(state.sessions,state);
      for(const [label,get] of [
        ["Observed arsenal role",(s)=>bowlingLabRoles.find(([v])=>v===s.role)?.[1]],
        ["Observed read / shape / strength",(s)=>[s.read??"—",s.shape??"—",s.strength??"—"].join(" / ")],
        ["Personal strike rate",(s,b)=>{let row=stats.find(r=>r.id===b.id);return row?bowlingLabRate(row.strikes,row.firstBalls):"—";}],
        ["Personal carry",(s,b)=>{let row=stats.find(r=>r.id===b.id);return row?bowlingLabRate(row.pocketStrikes,row.pocketHits):"—";}]
      ]) fields.push([label,b=>{const owned=state.balls.find(x=>x.catalog?.id===b.id);return owned?get(bowlingLabEquipment(state,owned.id),owned):"Not in arsenal";}]);
      result.append(bowlingLabTable("Same-weight specifications",["Metric",...chosen.map(b=>b.name)],fields.map(([label,get])=>[label,...chosen.map(get)])));
    };
    const repopulate=()=>{
      const needle=search.value.toLowerCase().trim();
      const options=catalog.balls.filter(b=>String(b.weight)===weight.value).sort((a,b)=>(a.brand+" "+a.name).localeCompare(b.brand+" "+b.name));
      for(const select of selects){
        const value=select.value;select.replaceChildren(element("option","","Choose a ball"));select.firstChild.value="";
        for(const b of options.filter(b=>!needle||(b.brand+" "+b.name).toLowerCase().includes(needle)||b.id===value)){const option=element("option","",b.brand+" "+b.name);option.value=b.id;select.append(option);}select.value=options.some(b=>b.id===value)?value:"";
      }render();
    };
    weight.addEventListener("change",repopulate);search.addEventListener("input",repopulate);selects.forEach(s=>s.addEventListener("change",render));
    form.append(bowlingField("Spec weight",weight),bowlingField("Search",search),...selects.map((s,i)=>bowlingField("Ball "+(i+1),s)));panel.append(form,result);repopulate();
  });return panel;
}

function createBowlingLabAnalytics(sessions, state) {
  const panel=bowlingLabPanel("Performance Lab","These are recorded first-ball and spare observations from completed scorecards. Skipped fields stay unknown; manual lane journal entries are excluded from scoring rates.");
  const data=bowlingLabAnalytics(sessions), known=data.known, hit=known.filter(s=>s.pocket===1);
  panel.append(bowlingLabMetrics([
    ["Pocket accuracy",bowlingLabRate(hit.length,known.length),"Only explicitly marked hits/misses"],
    ["Carry",bowlingLabRate(hit.filter(s=>s.strike).length,hit.length),"Strikes on marked pocket hits"],
    ["Non-split spares",bowlingLabRate(data.nonSplitMade,data.nonSplit),"Excludes recorded splits"],
    ["Unconverted pins",data.missedPins,"Pins left on non-split spare attempts"],
    ["Estimated spare points",data.spareOpportunity,`${data.spareOpportunityFrames} opens in frames 1–9; next first ball held constant`],
    ["Flat 10",bowlingLabRate(data.flat10,data.flat10+data.ring10),`${data.flat10} of ${data.tens} total 10-pin leaves tagged flat`],
    ["Ringing 10",bowlingLabRate(data.ring10,data.flat10+data.ring10),`${data.ring10} of ${data.tens} total 10-pin leaves tagged ringing`]
  ]));
  const summaries=[["Game number",data.byGame,g=>"Game "+g],["Frame (first throw)",data.byFrame,g=>"Frame "+g],["Lane number",data.byLane,g=>"Lane "+g],["Lane within pair",data.bySide,g=>g],["Lane condition",data.byCondition,g=>g],["Oil pattern",data.byPattern,g=>g],["Bowling center",data.byCenter,g=>g],["Recorded surface",data.bySurface,g=>g]];
  const grid=element("div","bl-analytics-grid");
  for(const [title,rows,label] of summaries){
    if(!rows.length)continue;
    const part=element("div","bl-analysis-card");part.append(element("h4","",title),bowlingLabTable(title,["Group","First balls","Strike rate","Pocket accuracy"],rows.map(r=>[label(r.name),r.count,bowlingLabRate(r.strikes,r.count),bowlingLabRate(r.pocket,r.known)])));grid.append(part);
  }
  if(grid.childElementCount)panel.append(grid);
  const before=data.switches.filter(v=>v.before.strike).length, after=data.switches.filter(v=>v.after.strike).length;
  panel.append(element("h4","","Immediate response after ball switches"),bowlingLabMetrics([["Before switch",bowlingLabRate(before,data.switches.length),"Previous first ball"],["After switch",bowlingLabRate(after,data.switches.length),"Next first ball"],["Switches",data.switches.length,"Consecutive known first-ball selections"]]));
  if(data.switches.length)panel.append(bowlingLabTable("Ball transitions",["Date","Before","After","First-ball result"],data.switches.slice(-50).reverse().map(v=>[v.after.date,bowlingBallNameFor(v.before.ballId,state),bowlingBallNameFor(v.after.ballId,state),`${v.before.strike?"Strike":"Non-strike"} → ${v.after.strike?"Strike":"Non-strike"}`])));
  panel.append(element("p","bowling-stats-note","Switch comparisons describe an immediate association, not proof that equipment alone caused a change."));
  const centers=[...new Set(sessions.map(s=>s.center).filter(Boolean))], leagues=[...new Set(sessions.map(s=>s.league?.id).filter(Boolean))];
  if(centers.length)panel.append(bowlingLabTable("Scoring by center",["Center","Games","Average"],centers.map(center=>{const O=bowlingOverall(sessions.filter(s=>s.center===center));return [center,O.games,bowlingFormatAverage(O.average)];})));
  if(leagues.length)panel.append(bowlingLabTable("League season comparison",["League / season","Games","Average","High series"],leagues.map(id=>{const l=state.leagues.find(x=>x.id===id),O=bowlingOverall(sessions.filter(s=>s.league?.id===id));return [[l?.name||id,l?.seasonStart,l?.seasonEnd].filter(Boolean).join(" · "),O.games,bowlingFormatAverage(O.average),O.highSeries];})));
  return panel;
}
const bowlingLabAdvice={
  skid:["Ball is skidding too far","Check whether the ball reaches the intended breakpoint. If repeated well-executed shots still skid, test a small move toward friction or a ball that reads earlier. Do not change speed, release and line simultaneously.","fresh"],
  flat10:["Flat 10 / weak corner","Verify the ball reached the pocket and still had useful continuation. Compare one small line adjustment or a ball with a more suitable read; a flat 10 alone cannot diagnose early roll versus too much skid.","benchmark"],
  ring10:["Ringing 10","Review entry location and ball motion over several shots. Test a small target/feet adjustment and observe pocket carry. Do not automatically jump to a stronger ball after a single ringing 10.","transition"],
  high:["Hitting high","Check target accuracy first. If repeated good shots go high, try a small parallel or feet-and-eyes move into more oil (mirror for left hand), or a later-reading option.","transition"],
  light:["Hitting light","Confirm whether the ball missed the target or slid past the breakpoint. Test a small move toward friction or an earlier-reading option only if the shot was on target.","benchmark"],
  overhook:["Overreaction at breakpoint","Try a smoother observed reaction or smaller angle change, keeping speed and release steady. Watch whether the ball reads too early or jumps at the end of the pattern.","burn"],
  missright:["Miss right / 1-2-4","Separate execution and reaction. Check laydown, arrow target and balance; if good shots consistently leave a light combination, test an earlier read or a smaller angle. Mirror the diagnostic for left-handers.","benchmark"]
};
function createBowlingLabCoach(state) {
  const root=element("div","bl-stack"), panel=bowlingLabPanel("Bowling coach","Rule-based decision support. Make one controlled change; use the result to choose the next step rather than treating a leave as a definitive diagnosis.");
  const profile=bowlingLabProfile(state);
  const problem=bowlingSelect("bl-coach-problem",Object.entries(bowlingLabAdvice).map(([k,v])=>[k,v[0]]),"skid");
  const condition=bowlingSelect("bl-coach-condition",bowlingLabConditions,""), ball=bowlingSelect("bl-coach-ball",bowlingLabBallOptions(state),"");
  const controls=element("div","bl-fields");controls.append(bowlingField("Observed problem",problem),bowlingField("Condition",condition),bowlingField("Current ball",ball));panel.append(controls);
  const output=element("div","bl-coach-output");
  const render=()=>{
    const [title,advice,role]=bowlingLabAdvice[problem.value] || bowlingLabAdvice.skid, selected=state.balls.find(b=>b.id===ball.value), current=bowlingLabEquipment(state,ball.value), desired=condition.value==="burn"?"burn":condition.value==="fresh"&&problem.value==="skid"?"fresh":role;
    const candidates=state.balls.filter(b=>!b.archived&&b.id!==ball.value&&bowlingLabEquipment(state,b.id).role===desired);
    let text=advice;
    if(profile.style==="two")text+=" With a two-handed delivery, keep the release feel and approach timing consistent while testing the change.";
    if(profile.handedness==="left")text+=" Mirror right-handed board movements and pocket references.";
    if(profile.speed&&profile.rpm)text+=` Your saved profile: ${profile.speed} mph / ${profile.rpm} RPM; these measurements alone do not determine the right ball.`;
    const observed=bowlingLabActualShots(state.sessions).filter(s=>s.fresh&&(!selected||s.ballId===selected.id)&&(!condition.value||s.condition===condition.value));
    output.replaceChildren(element("h4","",title),element("p","",text),element("p","",`Recorded comparable first balls: ${observed.length}; strike rate: ${bowlingLabRate(observed.filter(s=>s.strike).length,observed.length)}.`),
      element("p","",candidates.length?`Arsenal options assigned the ${bowlingLabRoles.find(([v])=>v===desired)?.[1]} role: ${candidates.map(b=>b.name).join(", ")}. Check their motion in warm-up.`:"Assign observed roles in Arsenal to get candidate balls from your own equipment."));
    if(current.role)output.append(element("small","","Current ball role: "+bowlingLabRoles.find(([v])=>v===current.role)?.[1]));
    output.append(bowlingLabLink("Record the adjustment in Lane Lab","lane"));
  };
  [problem,condition,ball].forEach(c=>c.addEventListener("change",render));panel.append(output);render();root.append(panel);
  const drills=bowlingLabPanel("Practice planner","Pick a drill, record attempts and successful outcomes, and track repeated practice.");
  let fields;
  const editor=bowlingLabForm(drills,"Log drill",()=>{
    const v=fields.read();
    if(!v.date||!v.attempts||v.made===""||Number(v.made)>Number(v.attempts))return "Enter a date, attempts and valid successful attempts.";
    bowlingLabUpsert("drills",v);bowlingRefresh("bl-drill-drill");
  });
  fields=bowlingLabFields(editor.form,[["date","Date","date"],["drill","Drill","select",bowlingLabDrills.map(([name])=>[name,name])],["attempts","Attempts","number",1,1000,1],["made","Successful attempts","number",0,1000,1],["notes","Notes","textarea",250]],"bl-drill",{date:bowlingToday(),drill:bowlingLabDrills[0][0],attempts:10});
  fields.controls.date.required=true;const hint=element("p","bowling-stats-note");
  const show=()=>hint.textContent=bowlingLabDrills.find(([n])=>n===fields.controls.drill.value)?.[1]||"";fields.controls.drill.addEventListener("change",show);show();editor.form.append(hint);editor.finish();
  const history=bowlingLabItems(state,"drills");if(history.length)drills.append(bowlingLabTable("Practice log",["Date","Drill","Result","Notes",""],history.map(d=>[d.date,d.drill,bowlingLabRate(d.made,d.attempts),d.notes,bowlingLabButton("Remove",()=>bowlingLabRemove("drills",d),true)])));
  root.append(drills);return root;
}
// Live advanced metadata is opt-in; all recorded shots also snapshot selected equipment.
function createBowlingLabLiveFields(state, live, next) {
  const details=element("details","bl-live-extra"); details.open=live.labOpen===true;
  details.append(element("summary","","Advanced shot tracking (optional)"));
  details.addEventListener("toggle",()=>{live.labOpen=details.open;bowlingStoreLive();});
  const values=live.labDraft||{};
  const fields=bowlingLabFields(details,bowlingLabShotFields(false,state),"bl-live",values);
  const keep=()=>{live.labDraft=fields.read();bowlingStoreLive();};
  Object.values(fields.controls).forEach(c=>{c.addEventListener("input",keep);c.addEventListener("change",keep);});
  const hint=element("p","bowling-stats-note","Line and lane fields carry forward. Reaction, move and notes clear after each ball. Add only fields you actually observed.");
  details.append(hint,bowlingLabButton("Clear shot fields",()=>{live.labDraft={};bowlingStoreLive();bowlingRefresh("bl-live-lane");},true));
  return details;
}
function createBowlingLabCorrection(session, game, index) {
  const wrap=element("details","bl-correction");
  wrap.append(element("summary","",`Correct Game ${index+1} scorecard`));
  wrap.append(element("p","bowling-stats-note","Enter the pins still standing after each delivery, separated by / within a frame. Use - for no pins left (strike or spare), and e.g. 7,10 / 10 for a split with one pin remaining. Unchanged throws retain their recorded ball and shot metadata."));
  const form=element("form","bl-form"), vals={};
  for(let i=0;i<10;i++) vals["f"+i]=(game.frames?.[i]||[]).map(mask=>bowlingLeaveName(mask)||"-").join(" / ");
  const fields=bowlingLabFields(form,Array.from({length:10},(_,i)=>["f"+i,"Frame "+(i+1),"text",80]),"bl-correct-"+game.id,vals);
  const result=element("p","bowling-status");result.setAttribute("role","status");
  const check=()=>{const replay=bowlingLabParseFrames(Object.values(fields.read()));result.textContent=replay?"Corrected score: "+replay.total:"Enter a complete, valid ten-frame game.";return replay;};
  Object.values(fields.controls).forEach(c=>c.addEventListener("input",check));check();
  const submit=element("button","","Save corrected scorecard");submit.type="submit";
  form.append(result,submit);form.addEventListener("submit",event=>{
    event.preventDefault();const replay=check();if(!replay)return;
    if(!window.confirm("Save this corrected scorecard? Metadata for changed deliveries may be cleared."))return;
    bowlingCommit((state,now)=>{
      const s=state.sessions.find(x=>x.id===session.id),i=s?.games.findIndex(g=>g.id===game.id);
      if(s&&i>=0){s.games[i]=bowlingLabCorrectGame(s.games[i],replay.data);s.updatedAt=now;}
    }); if(typeof showNotice==="function") showNotice("Corrected scorecard saved."); bowlingRefresh("bowling-history-title");
  });wrap.append(form);return wrap;
}

function bowlingLabCsvCell(value) {
  let s=String(value??"");if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';
}
function bowlingLabExportCsv(state) {
  const rows=[["session_id","date","type","league","center","game","score"]];
  for(const s of state.sessions)s.games.forEach((g,i)=>{if(g.score!==null)rows.push([s.id,s.date,s.type,s.league?.name||"",s.center,i+1,g.score]);});
  return rows.map(row=>row.map(bowlingLabCsvCell).join(",")).join("\r\n")+"\r\n";
}
function bowlingLabParseCsv(text) {
  const rows=[];let row=[], cell="", quoted=false;
  text=String(text).replace(/^\uFEFF/,"");
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}
    else if(c==='"'&&!cell)quoted=true;
    else if(c===","){row.push(cell);cell="";}
    else if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell="";}
    else cell+=c;
  }
  if(quoted)throw new Error("CSV has an unclosed quoted field.");
  row.push(cell);if(row.some(Boolean))rows.push(row);return rows;
}
function bowlingLabImportCsv(text,state,now) {
  const [header,...rows]=bowlingLabParseCsv(text);if(!header)throw new Error("Empty CSV.");
  const keys=header.map(s=>s.trim().toLowerCase()),index=key=>keys.indexOf(key);
  if(["date","game","score"].some(key=>index(key)<0))throw new Error("CSV requires date, game and score columns.");
  const groups=new Map();
  for(const row of rows){
    const get=key=>row[index(key)]?.trim()||"", date=get("date"),game=bowlingLabNumber(get("game"),1,12,true),score=bowlingLabNumber(get("score"),0,300,true);
    if(!bowlingValidDate(date)||game===null||score===null)throw new Error("Invalid date, game number or score in CSV. Nothing was imported.");
    const type=bowlingSessionTypes.some(([v])=>v===get("type"))?get("type"):"league", center=get("center").slice(0,60), league=state.leagues.find(l=>l.name.toLowerCase()===get("league").toLowerCase());
    const id=get("session_id").slice(0,80), key=id||JSON.stringify([date,type,center,get("league")]);
    let record=groups.get(key);
    if(!record){record={id:id||bowlingId("session"),date,type,center,league:league?{id:league.id,name:league.name}:null,notes:"Imported from score CSV",games:[],createdAt:now,updatedAt:now};groups.set(key,record);}
    if(record.date!==date||record.type!==type||record.center!==center||record.games[game-1])throw new Error("Conflicting session or duplicate game in CSV.");
    record.games[game-1]={id:bowlingId("game"),score,adjustments:[]};
  }
  const imported=[];
  for(const item of groups.values()){
    item.games=Array.from({length:item.games.length},(_,i)=>item.games[i]||{id:bowlingId("game"),score:null,adjustments:[]});
    const same=state.sessions.some(s=>s.id===item.id||(s.date===item.date&&s.type===item.type&&s.center===item.center&&(s.league?.id||"")===(item.league?.id||"")&&JSON.stringify(s.games.map(g=>g.score))===JSON.stringify(item.games.map(g=>g.score))));
    if(!same&&!state.deletedSessionIds.includes(item.id))imported.push(item);
  }
  return imported;
}
function bowlingLabDownload(filename, payload, mime) {
  const url=URL.createObjectURL(new Blob([payload],{type:mime}));
  const link=element("a","");link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function createBowlingLabTransfer(state) {
  const panel=bowlingLabPanel("Backup & score import","JSON includes the full Bowling state. CSV contains scored games only. Imports merge without replacing existing records by default.");
  const actions=element("div","bl-inline");
  actions.append(bowlingLabButton("Export full JSON",()=>bowlingLabDownload("seven-channels-bowling-"+bowlingToday()+".json",JSON.stringify({format:"seven-channels-bowling",version:1,state},null,2),"application/json"),true),
    bowlingLabButton("Export scores CSV",()=>bowlingLabDownload("bowling-scores-"+bowlingToday()+".csv",bowlingLabExportCsv(state),"text/csv;charset=utf-8"),true));
  const file=element("input","");file.type="file";file.id="bl-import";file.accept=".json,.csv,application/json,text/csv";
  const status=element("p","bowling-status");status.setAttribute("role","status");
  const button=bowlingLabButton("Import selected file",async()=>{
    const selected=file.files?.[0];if(!selected){status.textContent="Choose a JSON or CSV file.";return;}
    if(selected.size>15*1024*1024){status.textContent="File is too large (15 MB maximum).";return;}
    try{
      const content=await selected.text(), current=bowlingGetState();
      if(selected.name.toLowerCase().endsWith(".csv")){
        const imported=bowlingLabImportCsv(content,current,new Date().toISOString());
        if(!imported.length){status.textContent="No new sessions found.";return;}
        if(!window.confirm(`Import ${imported.length} score-only sessions? Existing sessions will not be changed.`))return;
        bowlingCommit(next=>{next.sessions.push(...imported);});
      }else{
        const parsed=JSON.parse(content),incoming=parsed.format==="seven-channels-bowling"&&parsed.version===1?parsed.state:parsed;
        if(!bowlingValidState(incoming))throw new Error("This is not a supported Bowling backup.");
        const clean=bowlingNormalizeState(incoming);
        // Merge only previously unknown records, never overwrite existing or apply incoming session deletion markers.
        if(!window.confirm(`Merge missing records from this backup (${clean.sessions.length} sessions, ${clean.balls.length} balls)? Current records will be retained.`))return;
        bowlingCommit(next=>{
          for(const key of ["sessions","balls","leagues"]){const ids=new Set(next[key].map(v=>v.id));next[key].push(...clean[key].filter(v=>!ids.has(v.id)));}
          for(const kind of bowlingLabCollections){const ids=new Set(next.lab[kind].map(v=>v.id));next.lab[kind].push(...clean.lab[kind].filter(v=>!v.deleted&&!ids.has(v.id)));}
        });
      }
      bowlingRefresh("bl-import");
    }catch(err){status.textContent=err.message||"Import failed.";status.classList.add("error");}
  },true);
  panel.append(actions,bowlingField("Import JSON backup or scores CSV",file),button,status,element("small","bowling-stats-note","CSV columns: date (YYYY-MM-DD), game (1–12), score (0–300); optional session_id, type, league and center. Group matching rows into one session."));
  return panel;
}
