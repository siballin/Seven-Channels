// Run with: node tests/search.test.js
const fs = require("fs");
const assert = require("assert");
const vm = require("vm");
const context = { console };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + "/../src/core/search.js", "utf8"), context);
const rec = (group, title, extra = "") => ({ group, title, href: "#x", text: context.searchFold(`${title} ${extra}`) });
context.records = [rec("Your lists", "Beyoncé live"), rec("Concerts", "aespa", "UBS Arena Elmont"), rec("Music Lab", "aespa Supernova"), rec("Headlines", "Why aespa is touring"),
  ...Array.from({ length: 9 }, (_, i) => rec("Headlines", `Story ${i} aespa`))];
const run = (code) => vm.runInContext(code, context);
let groups = run('searchRank(records, "beyonce")');
assert.strictEqual(groups[0].items[0].title, "Beyoncé live", "accents are folded");
groups = run('searchRank(records, "AESPA")');
assert.strictEqual(groups[0].group, "Concerts", "exact title match ranks first");
const headlines = groups.find((group) => group.group === "Headlines");
assert.strictEqual(headlines.items.length, 6);
assert.strictEqual(headlines.total, 10);
groups = run('searchRank(records, "aespa elmont")');
assert.strictEqual(groups.length, 1, "every word must match");
assert.strictEqual(run('searchRank(records, "   ").length'), 0);
for (const file of ["sports-leagues", "nba-team-hub"]) {
  run(fs.readFileSync(__dirname + "/../src/sports/" + file + ".js", "utf8"));
}
const nba = context.searchNbaTeams();
assert.strictEqual(nba.length, 30);
for (const team of nba) {
  const slug = team.href.split("/").pop();
  assert.ok(run("nbaTeamIds.has(" + JSON.stringify(slug) + ")"));
  assert.strictEqual(context.searchRank(nba, team.title)[0].items[0].href, team.href);
}
const teams = [...nba, ...context.searchLeagueTeams({
  nfl: { 6: ["Dallas Cowboys", "DAL"], 19: ["New York Giants", "NYG"], invalid: ["Bad team", "BAD"] },
  mlb: { 26: ["San Francisco Giants", "SF"] }, epl: { 367: ["Tottenham Hotspur", "TOT"] },
  laliga: { 83: ["Barcelona", "BAR"] }, cbb: { 164: ["Rutgers Scarlet Knights", "RUTG"] },
  wcbb: { 164: ["Rutgers Scarlet Knights", "RUTG"] }, unknown: { 1: ["Bad league", "BAD"] }
}), rec("Headlines", "Spurs win"), rec("NBA players", "Victor Wembanyama", "SAS"),
  rec("Your lists", "Spurs"), rec("Headlines", "Cowboys today")];
const first = (query) => context.searchRank(teams, query)[0].items[0];
for (const query of ["Spurs", "SAN ANTONIO SPURS", "San Antonio", "sas", "NBA spurs", "sa spurs"]) {
  assert.strictEqual(first(query).href, "#sports/nba/teams/san-antonio-spurs", query);
}
assert.strictEqual(first("LA Lakers").title, "Los Angeles Lakers");
assert.strictEqual(first("Los Angeles Clippers").title, "LA Clippers");
assert.strictEqual(first("sixers").title, "Philadelphia 76ers");
assert.strictEqual(first("Cowboys").href, "#sports/nfl/teams/6");
assert.strictEqual(first("Giants MLB").href, "#sports/mlb/teams/26");
assert.strictEqual(first("Tottenham").href, "#sports/epl/teams/367");
assert.strictEqual(first("BAR").href, "#sports/laliga/teams/83");
assert.strictEqual(context.searchRank(teams, "Rutgers")[0].total, 2);
assert.strictEqual(context.searchRank(teams, "Bad").length, 0);
assert.strictEqual(first("Wembanyama").group, "NBA players");
console.log("search tests passed");
