// Key reviewed notes to a specific roll call AND measure. A bill's contents can change
// between chambers while its original title stays in the roll-call feed.
const reviewedVotes = {
  2026383: [
    "HR6504",
    "Texas wildfire tax relief",
    "The Senate replaced the Haiti trade bill with tax relief for people who received payments after two Texas wildfires. The House voted on that replacement.",
    "hr6504eas",
  ],
  2026382: [
    "S6088",
    "Export licenses for computer chips",
    "The bill would require a license to send certain computer chips to countries the U.S. considers a security concern.",
    "s6088es",
  ],
  2026381: [
    "S2440",
    "Mississippi forest land transfer",
    "The bill would transfer federal land near Lake Okhissa in Franklin County to a regional development group, subject to conditions.",
    "s2440es",
  ],
  2026380: [
    "HR8730",
    "Security rules for connected cars",
    "The bill would restrict U.S. imports and sales of certain vehicles, software and hardware linked to foreign adversaries.",
    "hr8730enr",
  ],
  2026379: [
    "HR185",
    "Enforcing disclosure of the Epstein files",
    "The bill would let victims and certain state officials sue to enforce the release of Epstein records. The president vetoed it.",
    "hr185enr",
  ],
  2026378: [
    "HR9237",
    "Veterans’ benefits and medical care",
    "The package would change veterans’ compensation and expand access to care, including sports prosthetics for eligible veterans.",
    "hr9237enr",
  ],
  2026377: [
    "HR7273",
    "NASA funding and space exploration",
    "The bill would set NASA’s priorities, including the Artemis Moon program, and authorize funding levels for 2027. Congress allocates the money separately.",
    "hr7273eh",
  ],
  2026376: [
    "HRES1704",
    "National parks and public land repairs",
    "This resolution would accept the Senate’s plan for public land maintenance in H.R. 6703 with additional changes from the House.",
    "hres1704eh",
  ],
  "vote_119_2_00340.htm": [
    "S4784",
    "2027 defense programs",
    "The bill covers military staffing, defense programs and construction. Senators needed three-fifths to limit debate on taking it up. The 56–42 vote fell short.",
  ],
  "vote_119_2_00339.htm": [
    "S1353",
    "Surveillance powers and a D.C. memorial",
    "The House added a conditional extension of foreign intelligence surveillance powers to a bill allowing more time for changes to the Second Division Memorial.",
    "s1353enr",
  ],
  "vote_119_2_00333.htm": [
    "S4668",
    "College athletes’ endorsement rights",
    "The bill would set national rules for college athletes to earn money from their name, image and likeness.",
  ],
  "vote_119_2_00258.htm": [
    "HR2347",
    "Tax treatment of sexual abuse damages",
    "The bill would exclude certain damages for sexual acts or contact from taxable income. Punitive damages would remain taxable.",
  ],
  "vote_119_2_00257.htm": [
    "HR2347",
    "Tax treatment of sexual abuse damages",
    "The bill would exclude certain damages for sexual acts or contact from taxable income. Punitive damages would remain taxable.",
  ],
  "vote_119_2_00254.htm": [
    "HR9340",
    "Who pays for power grid upgrades",
    "The bill addresses how utilities recover the costs of upgrades needed by customers that use large amounts of electricity.",
  ],
  "vote_119_2_00253.htm": [
    "HR7008",
    "Stock ownership rules for Congress",
    "The bill would restrict stock holdings for members of Congress, their spouses and dependents.",
  ],
  "vote_119_2_00252.htm": [
    "SRES852",
    "Reporting on human rights in Israel",
    "The resolution would request information about Israel’s human rights practices under the Foreign Assistance Act.",
  ],
  "vote_119_2_00251.htm": [
    "SJRES197",
    "2027 health insurance rules",
    "The resolution aims to overturn a federal rule on health insurance benefits and payment standards for 2027.",
  ],
  2026319: [
    "HRES1650",
    "Debate rules for retirement plans",
    "The resolution sets the terms for debating H.R. 1013, a proposal to change investment rules for 403(b) retirement plans.",
  ],
  2026318: [
    "HRES1650",
    "Debate rules for retirement plans",
    "The House was considering how to debate H.R. 1013, a proposal about investment rules for 403(b) retirement plans.",
  ],
  2026317: [
    "HRES1655",
    "Referral of an impeachment resolution",
    "The question was whether a committee should review a proposal to impeach Defense Secretary Pete Hegseth. The House did not decide impeachment in this vote.",
  ],
  2026316: [
    "HR9612",
    "Uranium enrichment licenses",
    "The bill would change how federal regulators license facilities that enrich uranium.",
    "hr9612rfs",
  ],
  2026315: [
    "HR3978",
    "Nuclear fuel recycling",
    "The bill would change which nuclear fuel recycling facilities need a production facility license.",
    "hr3978pcs",
  ],
  2026314: [
    "S2403",
    "Valuing shares in retirement plans",
    "The bill would clarify how employee retirement plans determine a fair price for shares in privately held companies.",
  ],
  2026313: [
    "HR9497",
    "Water projects and navigation",
    "The bill would authorize work on rivers and harbors and projects to manage water resources.",
  ],
  2026312: [
    "HR9340",
    "Who pays for power grid upgrades",
    "The bill addresses how utilities recover the costs of upgrades needed by customers that use large amounts of electricity.",
  ],
};

function voteMeasure(url) {
  const match =
    /\/bill\/\d+(?:st|nd|rd|th)-congress\/(house|senate)-(bill|resolution|joint-resolution|concurrent-resolution)\/(\d+)\/?$/.exec(
      url || "",
    );
  if (!match) return "";
  const house = match[1] === "house";
  const prefixes = {
    bill: house ? "H.R." : "S.",
    resolution: house ? "H.Res." : "S.Res.",
    "joint-resolution": house ? "H.J.Res." : "S.J.Res.",
    "concurrent-resolution": house ? "H.Con.Res." : "S.Con.Res.",
  };
  return prefixes[match[2]] + " " + match[3];
}

// Match the immediate question first. Cloture on a nomination is not confirmation,
// and a motion to table an amendment is a vote to set that amendment aside.
function voteDecision(vote) {
  const q = vote.question || "";
  const d = vote.description || "";
  const house = vote.chamber === "House";
  const suspension = house && /suspend the rules/i.test(q);
  let threshold = "";
  if (suspension) {
    const yes = vote.tally?.Yea,
      no = vote.tally?.Nay;
    const needed = Math.ceil((2 * (Number(yes) + Number(no))) / 3);
    threshold =
      /^\d+$/.test(yes) && /^\d+$/.test(no) && needed > 0
        ? " Under the two-thirds rule, the motion needed " + needed + " yes votes and got " + yes + "."
        : " This fast-track vote required two-thirds of those voting yes or no.";
  }
  if (/motion to (?:table|lay .+ on the table)/i.test(q))
    return ["Set aside", "A yes vote would set aside the pending proposal and stop consideration of it."];
  if (/motion to reconsider/i.test(q))
    return ["Reconsideration", "A yes vote would reopen an earlier decision for another vote."];
  if (/cloture/i.test(q)) {
    const subject = /motion to proceed/i.test(q)
      ? "whether to take up the measure"
      : /\bPN\s*\d|nomination/i.test(q)
        ? "the nomination"
        : /amendment/i.test(q)
          ? "the proposed change"
          : "the pending question";
    return [
      "Debate limit",
      "A yes vote would limit debate on " + subject + ". The underlying decision requires a separate vote.",
    ];
  }
  if (/motion to proceed/i.test(q))
    return [
      "Start debate",
      "A yes vote would bring the measure up for consideration. Passage would require another vote.",
    ];
  if (/previous question/i.test(q))
    return [
      "End debate",
      "A yes vote would close debate and move the House to a direct vote on the pending question.",
    ];
  if (/objections of the president|override .+veto|veto override/i.test(q))
    return [
      "Veto override",
      "A yes vote supported passing the measure over the president’s veto. An override needs two-thirds in each chamber.",
    ];
  if (/motion to discharge/i.test(q))
    return [
      "Committee discharge",
      "A yes vote would take the proposal out of committee so the full chamber could consider it.",
    ];
  if (/\b(?:refer|recommit|commit)\b/i.test(q))
    return ["Committee referral", "A yes vote would send the proposal to a committee for review."];
  if (/motion to waive|waive .+budget/i.test(q))
    return ["Waiver", "A yes vote would waive a procedural restriction so consideration could continue."];
  if (/motion to instruct/i.test(q))
    return [
      "Negotiations",
      "A yes vote would give the chamber’s negotiators instructions for talks with the other chamber.",
    ];
  if (/motion to disagree/i.test(q))
    return ["Disagreement", "A yes vote would reject the other chamber’s changes to the measure."];
  if (/conference report/i.test(q))
    return ["Compromise", "A yes vote would approve the compromise negotiated by the two chambers."];
  if (/\bconcur\b/i.test(q)) {
    const changes = /with (?:an )?amendments?\b/i.test(q) ? " with further changes" : "";
    return [
      "Agreement on changes",
      "A yes vote would accept the " + (house ? "Senate’s" : "House’s") + " changes" + changes + "." + threshold,
    ];
  }
  if (/on (?:the )?(?:nomination|confirmation)\b/i.test(q))
    return ["Confirmation", "A yes vote supported confirming the nominee for the position."];
  if (/point of order/i.test(q))
    return [
      "Procedure",
      "The chamber was deciding a question about its rules. See the official wording for the specific request.",
    ];
  if (/on (?:agreeing to )?(?:the )?(?:[\w.-]+ )?amendment\b/i.test(q))
    return [
      "Amendment",
      "A yes vote would change the proposal. The chamber still decides separately whether to approve the full measure.",
    ];
  if (/passage|\band pass\b|pass the bill/i.test(q))
    return [
      "Passage",
      "A yes vote supported passing " +
        (/as amended/i.test(q) ? "the revised bill" : "the measure") +
        " in the " +
        (vote.chamber || "chamber") +
        "." +
        threshold,
    ];
  if (/agreeing to the resolution|and agree\b/i.test(q)) {
    if (/providing for (?:the )?consideration/i.test(d))
      return [
        "Debate rules",
        "A yes vote would set the rules for debating the legislation. Passage is a separate decision." + threshold,
      ];
    return ["Resolution", "A yes vote supported adopting the resolution." + threshold];
  }
  if (/adjourn/i.test(q)) return ["Adjournment", "A yes vote would end the current sitting of the chamber."];
  return [
    "Roll call",
    q ? "The official question was “" + q + "”." : "The record gives no further detail about the question.",
  ];
}

function explainVote(vote) {
  const [kind, decision] = voteDecision(vote);
  const measure = voteMeasure(vote.billUrl);
  const roll = (vote.url || "").split("/").pop().split("?")[0];
  const note = reviewedVotes[roll];
  const detail = (vote.description || "")
    .replace(/&#(?:38|x26);|&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  const base = { kind, decision, measure, detail };
  if (
    Array.isArray(note) &&
    note[0] === measure.replace(/[. ]/g, "").toUpperCase() &&
    vote.billUrl.includes("/119th-congress/")
  ) {
    return {
      ...base,
      topic: note[1],
      context: note[2],
      source: note[3]
        ? "https://www.govinfo.gov/content/pkg/BILLS-119" + note[3] + "/xhtml/BILLS-119" + note[3] + ".html"
        : "",
    };
  }
  const nominee = /^(.+?), of .+?, to be (.+)$/i.exec(detail);
  if (nominee && /nomination|\bPN\s*\d/i.test(vote.question)) {
    const office = nominee[2].replace(/ for (?:a |the )?term\b.*$/i, "").replace(/, vice .*/i, "");
    return {
      ...base,
      topic: nominee[1],
      context: "The president nominated " + nominee[1] + " to serve as " + office.replace(/\.$/, "") + ".",
    };
  }
  const purpose = vote.amendmentPurpose || "";
  const subject = purpose ? measure || "Proposed change" : detail;
  const cleaned = subject
    .replace(/^(?:an? (?:original )?(?:bill|(?:joint |concurrent )?resolution) )?to /i, "")
    .replace(/,? and for other purposes\.?$/i, "")
    .replace(/\.$/, "");
  const topic = cleaned
    ? cleaned[0].toUpperCase() + cleaned.slice(1)
    : measure || vote.question || "Recorded vote";
  let context = vote.summary || "";
  if (purpose) context = "Proposed change · " + purpose;
  else if (kind === "Agreement on changes" || kind === "Amendment") {
    context =
      "The listed title describes the underlying measure. Check the official record for the exact changes.";
  }
  return {
    ...base,
    topic,
    context,
    source: vote.summary && context === vote.summary && vote.billUrl ? vote.billUrl + "#summary" : "",
  };
}

if (typeof module !== "undefined") module.exports = { explainVote, voteDecision, voteMeasure };
