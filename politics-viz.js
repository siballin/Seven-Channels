// Politics visuals for the Signal design (lazy, loaded with the Politics channel).
// - Seat bar: a chamber's seats by party (Democrats from the left, Republicans from the right, independents and
//   vacancies between) with a marker at the seats needed for a majority of the full chamber.
// - Tally bar: a roll call's Yea / Nay / Present / Not voting as one split bar. Votes use green and slate, not party
//   colours, because red and blue mean parties on this page.
// - Party split: how each party voted, as a Yes/No bar per party.
// Pure helpers (politicsSeatData, politicsTallyData) are tested in tests/politics-viz.test.js.

const politicsPartyNames = { D: "Democrats", R: "Republicans", I: "Independents", ID: "Independents" };

/** Seats in order D, I, vacant, R (other parties before vacant), with the majority line for a full chamber of `size`. */
function politicsSeatData(counts = {}, size = null) {
  const value = (key) => Math.max(0, Number(counts[key]) || 0);
  const others = Object.keys(counts).filter((key) => !["D", "R", "I", "ID", "Vacant"].includes(key));
  const segments = [["D", value("D")], ["I", value("I") + value("ID")], ...others.map((key) => [key, value(key)]), ["Vacant", value("Vacant")], ["R", value("R")]]
    .filter(([, seats]) => seats > 0).map(([party, seats]) => ({ party, seats }));
  const total = size || segments.reduce((sum, item) => sum + item.seats, 0);
  const majority = Math.floor(total / 2) + 1;
  const largest = segments.filter((item) => item.party !== "Vacant").sort((a, b) => b.seats - a.seats)[0] || null;
  return { segments, total, majority, largest, controls: largest && largest.seats >= majority ? largest.party : null };
}

/** A roll call's tally as numbers: { yea, nay, present, notVoting, total }. Senate "Guilty"/"Not Guilty" count as yea/nay. */
function politicsTallyData(tally = {}) {
  const read = (...names) => names.reduce((sum, name) => sum + (Number(tally[name]) || 0), 0);
  const yea = read("Yea", "Yes", "Aye", "Guilty");
  const nay = read("Nay", "No", "Not Guilty");
  const present = read("Present");
  const notVoting = read("Not voting", "Not Voting");
  return { yea, nay, present, notVoting, total: yea + nay + present + notVoting };
}

if (typeof module !== "undefined" && module.exports) module.exports = { politicsSeatData, politicsTallyData };

// ---------- page (browser) ----------

function createPoliticsSeatBar(label, membership, size) {
  const data = politicsSeatData(membership?.counts || {}, size);
  if (!data.segments.length) return null;
  const figure = element("figure", "pol-seats");
  const head = element("figcaption", "pol-seats-head");
  const control = data.controls ? `${politicsPartyNames[data.controls] || data.controls} hold a majority` : "No party holds a majority";
  head.append(element("strong", "", label), element("span", "", `${control} · ${data.majority} of ${data.total} needed`));
  const bar = element("div", "pol-seat-bar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `${label}: ${data.segments.map((item) => `${politicsPartyNames[item.party] || item.party} ${item.seats}`).join(", ")}. ${data.majority} seats needed for a majority.`);
  for (const item of data.segments) {
    const segment = element("span", `is-${item.party.toLowerCase()}`);
    segment.style.flexGrow = String(item.seats);
    segment.title = `${politicsPartyNames[item.party] || item.party}: ${item.seats}`;
    if (item.seats / data.total > .06) segment.append(element("b", "", `${item.party === "Vacant" ? "" : item.party} ${item.seats}`.trim()));
    bar.append(segment);
  }
  const line = element("i", "pol-majority");
  line.style.left = `${(data.majority / data.total) * 100}%`;
  line.title = `${data.majority} seats for a majority`;
  bar.append(line);
  figure.append(head, bar);
  return figure;
}

function createPoliticsTallyBar(tally, { large = false } = {}) {
  const data = politicsTallyData(tally);
  if (!data.total) return null;
  const bar = element("span", `pol-tally${large ? " is-large" : ""}`);
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `Yea ${data.yea}, Nay ${data.nay}${data.present ? `, Present ${data.present}` : ""}, Not voting ${data.notVoting}`);
  for (const [key, value] of [["yea", data.yea], ["nay", data.nay], ["present", data.present], ["absent", data.notVoting]]) {
    if (!value) continue;
    const segment = element("span", `is-${key}`);
    segment.style.flexGrow = String(value);
    if (large && value / data.total > .08) segment.append(element("b", "", String(value)));
    bar.append(segment);
  }
  return bar;
}

/** How each party voted: a Yes/No/other bar per party, from the roll call's member list. */
function createPoliticsPartySplit(members) {
  const parties = new Map();
  for (const member of members || []) {
    const party = member.party || "Unspecified";
    const row = parties.get(party) || { yes: 0, no: 0, other: 0 };
    if (/^(yea|yes|aye|guilty)$/i.test(member.vote || "")) row.yes++;
    else if (/^(nay|no|not guilty)$/i.test(member.vote || "")) row.no++;
    else row.other++;
    parties.set(party, row);
  }
  if (!parties.size) return null;
  const list = element("ul", "pol-split");
  for (const [party, row] of [...parties].sort((a, b) => (b[1].yes + b[1].no + b[1].other) - (a[1].yes + a[1].no + a[1].other))) {
    const item = element("li");
    item.append(element("strong", `pol-party is-${party.toLowerCase()}`, politicsPartyNames[party] || party));
    const bar = createPoliticsTallyBar({ Yea: row.yes, Nay: row.no, "Not voting": row.other });
    if (bar) item.append(bar);
    item.append(element("small", "", `${row.yes} yes · ${row.no} no${row.other ? ` · ${row.other} other` : ""}`));
    list.append(item);
  }
  return list;
}
