// Never infer a confirmed lineup from roster order. Projections only use earlier games.
function lineupSelection(rows, games, date, unavailable = new Set()) {
  const byId = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.athlete?.id) continue;
    const id = String(row.athlete.id),
      before = byId.get(id);
    byId.set(id, before ? { ...before, ...row, athlete: { ...before.athlete, ...row.athlete } } : row);
  }
  const roster = [...byId.values()];
  const starters = roster.filter((r) => r.starter === true && !r.didNotPlay);
  const confirmed = starters.length === 5;
  const prior = (Array.isArray(games) ? games : [])
    .filter(
      (g) =>
        g &&
        Date.parse(g.date) < Date.parse(date) &&
        Date.parse(date) - Date.parse(g.date) < 45 * 86400000 &&
        Array.isArray(g.starters),
    )
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 5);
  if (!confirmed && starters.length < 5) {
    for (let i = starters.length - 1; i >= 0; i--)
      if (unavailable.has(String(starters[i].athlete.id))) starters.splice(i, 1);
    const weights = new Map();
    prior.forEach((g, i) =>
      new Set(g.starters).forEach((id) => weights.set(String(id), (weights.get(String(id)) || 0) + 5 - i)),
    );
    const options = roster.filter(
      (r) =>
        !r.didNotPlay &&
        !starters.includes(r) &&
        !unavailable.has(String(r.athlete.id)) &&
        weights.has(String(r.athlete.id)),
    );
    options.sort((a, b) => weights.get(String(b.athlete.id)) - weights.get(String(a.athlete.id)));
    starters.push(...options.slice(0, 5 - starters.length));
  }
  const five = starters.length === 5 ? starters : [];
  return { five, confirmed, bench: roster.filter((r) => !five.includes(r)), through: prior[0]?.date };
}
if (typeof module !== "undefined") module.exports = { lineupSelection };

const lineupState = new Map();
// Source photo stays intact. The editorial card crops it with a CSS silhouette.
const lineupArt = {
  5104157: {
    team: "24",
    src: "assets/lineups/5104157.jpg",
    credit: "Daiei Onoguchi",
    source: "https://commons.wikimedia.org/wiki/File:Victor_Wembanyama_San_Antonio_Spurs_2025_NBA_Cup.jpg",
    style: "cup-25",
  },
};
function lineupPortrait(a, team, credits) {
  const holder = element("span", "five-photo");
  const art = lineupArt[a.id]?.team === String(team.id) ? lineupArt[a.id] : null;
  const head =
    a.headshot?.href ||
    a.headshot ||
    (/^\d+$/.test(a.id) ? "https://a.espncdn.com/i/headshots/nba/players/full/" + a.id + ".png" : "");
  const options = [
    [art?.src, art?.style],
    [typeof head === "string" && /^https:\/\//.test(head) && head, "portrait"],
  ];
  if (a.jersey != null && a.jersey !== "") options.push(["jersey", "jersey"]);
  else options.push([team.logo || team.logos?.[0]?.href, "badge"]);
  function load() {
    const next = options.shift();
    if (!next) {
      holder.textContent = team.abbreviation || a.displayName?.slice(0, 2) || "—";
      return;
    }
    const [src, kind] = next;
    if (!src) return load();
    holder.className = "five-photo " + kind;
    if (kind === "jersey") {
      holder.replaceChildren(element("strong", "", a.jersey));
      return;
    }
    const img = new Image();
    img.alt = "";
    img.onerror = () => {
      img.remove();
      load();
    };
    img.src = src;
    holder.replaceChildren(img);
  }
  load();
  if (art) {
    const link = element("a", "", a.displayName + " · " + art.credit);
    link.href = art.source;
    const license = element("a", "", "CC BY 4.0");
    license.href = "https://creativecommons.org/licenses/by/4.0/";
    credits.append(link, " · ", license, " · Cropped for display");
  }
  return holder;
}
async function lineupAverage(target, a, year) {
  try {
    if (!year || !/^\d+$/.test(a.id)) return;
    const index = await shFetch("data/nba/index.json", 3600000);
    const data = await shFetch(
      "data/nba/players/" + String(Number(a.id) % index.shards).padStart(2, "0") + ".json",
      3600000,
    );
    const columns = data.seasonColumns || index.seasonColumns;
    const lines = (data.players[a.id]?.seasons || []).filter(
      (r) => Number(r[columns.indexOf("year")]) === Number(year),
    );
    const line = lines.find((r) => r[columns.indexOf("team")] === "TOT") || lines[0];
    if (!line) return;
    target.textContent = ["pts", "reb", "ast"]
      .map((k, i) => (line[columns.indexOf(k)] ?? "–") + " " + ["PPG", "RPG", "APG"][i])
      .join(" · ");
    target.title = year + " season · database snapshot " + String(data.generatedAt || "").slice(0, 10);
  } catch {
    /* The game box score remains available offline. */
  }
}
function nbaLineups(event, summary) {
  const section = sgcSection("Starting five"),
    bar = element("div", "sgc-seg"),
    body = element("div", "five-body");
  const teams = shTeams(event)
    .map((c) => c.team)
    .filter(Boolean);
  const state = lineupState.get(event.id) || { team: teams[0]?.id };
  if (lineupState.size > 80) lineupState.delete(lineupState.keys().next().value);
  lineupState.set(event.id, state);
  section.append(bar, body);
  let request = 0;
  async function show(team) {
    const token = ++request;
    state.team = team.id;
    for (const button of bar.children)
      button.setAttribute("aria-pressed", String(button.dataset.id === String(team.id)));
    body.replaceChildren(element("p", "sgc-note", "Checking starter designations…"));
    const boxes = summary.boxscore?.players;
    const box = Array.isArray(boxes)
      ? boxes.find((t) => String(t?.team?.id) === String(team.id))?.statistics?.[0]
      : null;
    let rows = Array.isArray(box?.athletes) ? box.athletes.filter((r) => r?.athlete?.id) : [],
      games = [];
    const out = new Set(
      (Array.isArray(summary.injuries) ? summary.injuries : [])
        .flatMap((g) => g?.injuries || [])
        .filter((r) => /^(out|suspended|inactive)$/i.test(r?.status))
        .map((r) => String(r.athlete?.id)),
    );
    if (shState(event).state === "pre" && rows.filter((r) => r.starter === true && !r.didNotPlay).length < 5) {
      const get = (url) => shFetch(url, 300000).catch(() => null);
      const [roster, log] = await Promise.all([
        get(
          "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/" +
            encodeURIComponent(team.id) +
            "/roster",
        ),
        get("data/nba-props/teams/" + encodeURIComponent(team.id) + ".json"),
      ]);
      if (token !== request) return;
      const athletes = (Array.isArray(roster?.athletes) ? roster.athletes : [])
        .flatMap((a) => a?.items || [a])
        .filter((a) => a?.id);
      for (const a of athletes)
        if (Array.isArray(a.injuries) && a.injuries.some((i) => /^(out|suspended|inactive)$/i.test(i?.status)))
          out.add(String(a.id));
      rows = athletes.map((athlete) => ({ athlete })).concat(rows);
      games = log?.games || [];
    }
    const { five, bench, confirmed, through } = lineupSelection(rows, games, event.date, out);
    const note = element(
      "p",
      "sgc-note",
      confirmed
        ? "Confirmed · ESPN box score"
        : five.length
          ? "Projected from recent starts through " + through.slice(0, 10) + " · Subject to change"
          : "Starting five unavailable. Waiting for five verified starters or enough recent starts.",
    );
    body.replaceChildren(note);
    const stage = element("div", "five-stage"),
      credits = element("small", "five-credit"),
      detail = element("div", "five-detail");
    stage.style.setProperty("--club", sgcColor(team));
    const logo = team.logo || team.logos?.[0]?.href;
    if (logo) {
      const mark = new Image();
      mark.alt = "";
      mark.className = "five-mark";
      mark.onerror = () => mark.remove();
      mark.src = logo;
      stage.append(mark);
    }
    const cards = [];
    function select(row) {
      state.player = row.athlete.id;
      for (const [button, r] of cards) button.setAttribute("aria-pressed", String(row === r));
      const a = row.athlete;
      const profile = element("a", "", a.displayName || a.shortName);
      profile.href = "#sports/players/" + encodeURIComponent(a.id);
      const line = (Array.isArray(box?.labels) ? box.labels : [])
        .map((k, i) => (row.stats?.[i] != null ? row.stats[i] + " " + k : ""))
        .filter(Boolean);
      detail.replaceChildren(
        profile,
        element(
          "span",
          "",
          line.join("  ·  ") ||
            [a.position?.displayName, a.displayHeight, a.displayWeight].filter(Boolean).join("  ·  "),
        ),
      );
    }
    for (const row of five) {
      const a = row.athlete,
        card = element("button", "five-card"),
        avg = element("small", "five-avg", "Season stats unavailable");
      card.type = "button";
      card.style.setProperty("--order", cards.length);
      card.append(
        element("span", "five-number", a.jersey || ""),
        lineupPortrait(a, team, credits),
        element(
          "span",
          "five-role",
          [a.position?.abbreviation, a.jersey ? "#" + a.jersey : ""].filter(Boolean).join(" · "),
        ),
        element("strong", "five-name", a.displayName || a.shortName),
        avg,
      );
      lineupAverage(avg, a, event.season?.year || summary.header?.season?.year);
      card.onclick = () => select(row);
      cards.push([card, row]);
      stage.append(card);
    }
    if (five.length) {
      body.append(stage, detail, credits);
      // A live refresh should leave the same starter in view on narrow screens.
      state.scroll ??= new Map();
      stage.onscroll = () => {
        if (stage.isConnected) state.scroll.set(team.id, stage.scrollLeft);
      };
      const left = state.scroll.get(team.id);
      if (left)
        requestAnimationFrame(() => {
          if (stage.isConnected) stage.scrollLeft = left;
        });
      select(five.find((r) => r.athlete.id === state.player) || five[0]);
      channelMotion.once(stage, "lineup:" + event.id + ":" + team.id, () => stage.classList.add("five-intro"));
    }
    if (bench.length) {
      const more = element("details", "five-bench");
      more.open = !!state.open || !five.length;
      more.ontoggle = () => {
        if (more.isConnected) state.open = more.open;
      };
      more.append(element("summary", "", (five.length ? "Bench & inactive" : "Roster") + " · " + bench.length));
      for (const r of bench) {
        const a = r.athlete,
          link = element(
            "a",
            "",
            [a.position?.abbreviation, a.displayName, r.didNotPlay ? "DNP" : out.has(String(a.id)) ? "Out" : ""]
              .filter(Boolean)
              .join(" · "),
          );
        link.href = "#sports/players/" + encodeURIComponent(a.id);
        more.append(link);
      }
      body.append(more);
    }
  }
  for (const team of teams) {
    const btn = element("button", "", team.shortDisplayName || team.abbreviation);
    btn.type = "button";
    btn.dataset.id = team.id;
    btn.onclick = () => show(team);
    bar.append(btn);
  }
  if (teams.length) show(teams.find((t) => t.id === state.team) || teams[0]);
  else body.textContent = "Lineups are unavailable for this game.";
  return section;
}
