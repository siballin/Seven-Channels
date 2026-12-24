const test = require("node:test");
const assert = require("node:assert/strict");
const { explainVote, voteDecision } = require("../src/politics/vote-explainers.js");
const snapshot = require("../data/politics.json");

test("Each archived record has a topic and voting explanation without changing the source", () => {
  for (const vote of [...snapshot.house.items, ...snapshot.senate.items]) {
    const original = structuredClone(vote);
    const result = explainVote(vote);
    assert.ok(result.topic && result.kind && result.decision);
    assert.deepEqual(vote, original);
  }
});

test("The roll call and the bill must both match before using a reviewed note", () => {
  const vote = {
    chamber: "House",
    question: "On Motion to Suspend the Rules and Concur in the Senate Amendments",
    description: "Haiti Economic Lift Program Extension Act",
    url: "https://clerk.house.gov/Votes/2026383",
    billUrl: "https://www.congress.gov/bill/119th-congress/house-bill/6504",
    tally: { Yea: "182", Nay: "150", Present: "0", "Not voting": "100" },
  };
  const info = explainVote(vote);
  assert.equal(info.measure, "H.R. 6504");
  assert.match(info.topic, /wildfire/);
  assert.match(info.decision, /needed 222 yes votes and got 182/);
  assert.match(info.source, /119hr6504eas/);
  for (const change of [
    { url: "https://clerk.house.gov/Votes/2026001" },
    { billUrl: vote.billUrl + "1" },
    { billUrl: vote.billUrl.replace("119th", "120th") },
  ]) {
    assert.doesNotMatch(explainVote({ ...vote, ...change }).topic, /wildfire/);
  }
});

test("Cloture on a nomination and confirmation are separate decisions", () => {
  const nominee = { chamber: "Senate", description: "Alex Lee, of New York, to be Ambassador to Canada" };
  const debate = explainVote({ ...nominee, question: "On the Cloture Motion PN999" });
  assert.equal(debate.topic, "Alex Lee");
  assert.match(debate.context, /Ambassador to Canada/);
  assert.match(debate.decision, /limit debate on the nomination/);
  assert.equal(explainVote({ ...nominee, question: "On the Nomination PN999" }).kind, "Confirmation");
});

test("The immediate procedural question takes priority over what follows", () => {
  for (const [question, kind] of [
    ["On Cloture on the Motion to Proceed S. 100", "Debate limit"],
    ["On the Motion to Proceed S. 100", "Start debate"],
    ["On the Motion to Table the Amendment", "Set aside"],
    ["On Motion to Recommit", "Committee referral"],
    ["On Ordering the Previous Question", "End debate"],
    ["Passage, Objections of the President To The Contrary Notwithstanding", "Veto override"],
    ["On Motion to Suspend the Rules and Pass, as Amended", "Passage"],
  ])
    assert.equal(voteDecision({ question })[0], kind);
});

test("Future votes use the matching official summary or the amendment purpose, without guessing", () => {
  const bill = {
    chamber: "Senate",
    question: "On Passage of the Bill",
    description: "A bill to improve parks, and for other purposes.",
    summary: "This bill funds new park trails.",
    billUrl: "https://www.congress.gov/bill/120th-congress/senate-bill/11",
  };
  assert.equal(explainVote(bill).context, bill.summary);
  assert.equal(explainVote(bill).topic, "Improve parks");
  const amendment = explainVote({ ...bill, question: "On the Amendment", amendmentPurpose: "To add a deadline." });
  assert.equal(amendment.kind, "Amendment");
  assert.match(amendment.context, /deadline/);
  assert.equal(amendment.source, "");
  assert.equal(explainVote({}).kind, "Roll call");
});
