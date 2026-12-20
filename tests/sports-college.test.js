// Unit tests for the pure helpers in sports-college.js, on ESPN responses saved in December 2026
// (tests/fixtures/espn-college/). Run: node tests/sports-college.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../src/sports/sports-college.js');

const load = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'espn-college', name), 'utf8'));
const post = load('cfb-postseason.json');
const cfbRankings = load('cfb-rankings.json');

// Round and bowl names from ESPN's notes.
assert.strictEqual(C.collegeCfpRound('College Football Playoff First Round Game'), 'first');
assert.strictEqual(C.collegeCfpRound('College Football Playoff Quarterfinal at the Vrbo Fiesta Bowl'), 'quarter');
assert.strictEqual(C.collegeCfpRound('College Football Playoff Semifinal at the Allstate Sugar Bowl'), 'semi');
assert.strictEqual(C.collegeCfpRound('College Football Playoff National Championship Presented by AT&T'), 'final');
assert.strictEqual(C.collegeCfpRound('Valero Alamo Bowl'), '');
assert.strictEqual(C.collegeBowlName('College Football Playoff Quarterfinal at the Rose Bowl Presented by Prudential'), 'Rose Bowl');
assert.strictEqual(C.collegeBowlName('College Football Playoff National Championship Presented by AT&T'), 'National Championship');
assert.strictEqual(C.collegeBowlName('Valero Alamo Bowl'), 'Valero Alamo Bowl');
assert.strictEqual(C.collegeShortBowl('Chick-fil-A Peach Bowl'), 'Peach Bowl');
assert.strictEqual(C.collegeShortBowl('Valero Alamo Bowl'), 'Valero Alamo Bowl');

// The CFP's 12 seeds.
const seeds = C.collegeSeeds(cfbRankings);
assert.strictEqual(seeds.size, 12);
assert.strictEqual(seeds.get('61'), 1); // Georgia
assert.strictEqual(seeds.get('68'), 12); // Boise State

// Bracket after the first round: placed by seed, quarterfinals filled with the first-round winners.
const bracket = C.collegeCfpBracket(post.events, seeds);
assert.ok(bracket.structured);
assert.deepStrictEqual(bracket.rounds.map((round) => [round.id, round.slots.length]), [['first', 4], ['quarter', 4], ['semi', 2], ['final', 1]]);
const first = bracket.rounds[0].slots;
assert.deepStrictEqual(first.map((slot) => slot.sides.map((side) => `${side.seed}${side.abbr}`)), [['9IU', '8BYU'], ['12BOIS', '5TEX'], ['10TTU', '7MIA'], ['11IOWA', '6TENN']]);
assert.deepStrictEqual(first.map((slot) => slot.sides.find((side) => side.winner)?.abbr), ['BYU', 'TEX', 'MIA', 'IOWA']);
const quarter = bracket.rounds[1].slots;
assert.deepStrictEqual(quarter.map((slot) => [C.collegeShortBowl(slot.game.name), ...slot.sides.map((side) => `${side.seed}${side.abbr}`)]),
  [['Peach Bowl', '8BYU', '1UGA'], ['Rose Bowl', '5TEX', '4WAKE'], ['Fiesta Bowl', '7MIA', '2UTAH'], ['Cotton Bowl', '11IOWA', '3ND']]);
// Semifinals aren't set yet: placeholders name the quarterfinal bowls, and the column lists both semifinal bowls.
const semi = bracket.rounds[2];
assert.deepStrictEqual(semi.slots.map((slot) => slot.sides.map((side) => side.name)), [['Winner of Peach Bowl', 'Winner of Rose Bowl'], ['Winner of Fiesta Bowl', 'Winner of Cotton Bowl']]);
assert.ok(semi.slots.every((slot) => slot.game === null));
assert.deepStrictEqual(semi.venues.map((venue) => venue.name), ['Orange Bowl', 'Sugar Bowl']);
assert.deepStrictEqual(bracket.rounds[3].slots[0].sides.map((side) => side.name), ['Winner of semifinal', 'Winner of semifinal']);
assert.strictEqual(bracket.champion, null);

// Before a first-round game is played, its quarterfinal shows "Winner of #9 IU / #8 BYU".
const before = JSON.parse(JSON.stringify(post.events));
const indianaGame = before.find((event) => event.name.startsWith('Indiana'));
indianaGame.competitions[0].status.type = { state: 'pre', completed: false, shortDetail: '12/19 - 8:00 PM EST' };
for (const side of indianaGame.competitions[0].competitors) delete side.winner;
const peach = before.find((event) => /Peach/.test(JSON.stringify(event.competitions[0].notes)));
peach.competitions[0].competitors.find((side) => side.team.abbreviation === 'BYU').team = { id: '-1', abbreviation: 'TBD', displayName: 'TBD' };
const early = C.collegeCfpBracket(before, seeds);
assert.strictEqual(early.rounds[1].slots[0].sides[0].name, 'Winner of #9 IU / #8 BYU');
assert.strictEqual(early.rounds[1].slots[0].sides[1].abbr, 'UGA');

// Without published seeds: the CFP games in date order, by round.
const unseeded = C.collegeCfpBracket(post.events, new Map());
assert.strictEqual(unseeded.structured, false);
assert.deepStrictEqual(unseeded.rounds.map((round) => round.slots.length), [4, 4, 2, 1]);

// Bowl list: every postseason game, by day, CFP games marked.
const days = C.collegeBowls(post.events);
const games = days.flatMap((day) => day.games);
assert.strictEqual(games.length, 47);
assert.strictEqual(games.filter((game) => game.round).length, 11);
assert.strictEqual(games[0].name, 'IS4S Salute to Veterans Bowl');
assert.strictEqual(games[0].place, 'Montgomery, AL');
assert.ok(days.every((day, index) => index === 0 || day.day > days[index - 1].day));
const alamo = games.find((game) => /Alamo/.test(game.name));
assert.deepStrictEqual(alamo.sides.map((side) => [side.abbr, side.rank]), [['HOU', 18], ['ORE', 17]]);
assert.strictEqual(games.find((game) => /Salute/.test(game.name)).sides.find((side) => side.winner).abbr, 'TLSA');

// Polls: the seeding list is left out; movement from last week.
const polls = C.collegeRankings(cfbRankings);
assert.deepStrictEqual(polls.map((poll) => poll.type), ['cfp', 'ap', 'usa']);
const ap = polls.find((poll) => poll.type === 'ap');
assert.deepStrictEqual([ap.ranks[3].rank, ap.ranks[3].previous, ap.ranks[3].move], [4, 7, 3]);
assert.ok(ap.ranks[0].points > ap.ranks[24].points);
const wPolls = C.collegeRankings(load('wcbb-rankings.json'));
assert.deepStrictEqual(wPolls.map((poll) => poll.short), ['AP Poll', 'Coaches Poll']);
assert.strictEqual(wPolls[0].ranks.length, 25);

// Standings: one table per conference; divisions merged with their names kept.
const wcbb = C.collegeStandings(load('wcbb-standings.json'));
const sec = wcbb.find((conference) => conference.short === 'SEC');
assert.strictEqual(sec.teams[0].team.full, 'South Carolina Gamecocks');
assert.strictEqual(sec.teams[0].overall, '14-0');
assert.strictEqual(sec.teams[0].pct, 1);
assert.ok(sec.teams.every((row) => row.conf));
const cfb = C.collegeStandings(load('cfb-standings.json'));
const sunBelt = cfb.find((conference) => /Sun Belt/.test(conference.name));
assert.ok(sunBelt.teams.length >= 14);
assert.strictEqual(new Set(sunBelt.teams.map((row) => row.division)).size, 2);
const confPct = (row) => { const [w, l] = row.conf.split('-').map(Number); return w / (w + l); };
assert.ok(sunBelt.teams.every((row, index) => index === 0 || confPct(row) <= confPct(sunBelt.teams[index - 1])));

console.log('sports-college tests passed');
