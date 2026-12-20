// Unit tests for the pure helpers in sports-gamecenter.js, against real ESPN game summaries in tests/fixtures/espn-games.
// Run: node tests/sports-gamecenter.test.js
const assert = require('assert');
const G = require('../src/sports/sports-gamecenter.js');
const fixture = (name) => require(`./fixtures/espn-games/${name}.json`);

// Box score lines and game score.
const line = G.sgcNbaLine(['MIN', 'PTS', 'FG', '3PT', 'FT', 'REB', 'AST', 'TO', 'STL', 'BLK', 'OREB', 'DREB', 'PF', '+/-'],
  ['37', '19', '8-18', '0-1', '3-4', '14', '4', '2', '1', '3', '1', '13', '1', '+5']);
assert.deepStrictEqual([line.pts, line.fgm, line.fga, line.ftm, line.fta, line.reb, line.pm], [19, 8, 18, 3, 4, 14, 5]);
// 19 + 3.2 - 12.6 - 0.4 + 0.7 + 3.9 + 1 + 2.8 + 2.1 - 0.4 - 2 = 17.3
assert.strictEqual(G.sgcGameScore(line), 17.3);
assert.deepStrictEqual(G.sgcMilestones({ pts: 31, reb: 12, ast: 11 }), ['Triple-double']);
assert.deepStrictEqual(G.sgcMilestones({ pts: 52, reb: 4, ast: 3, fg3m: 9 }), ['52-point game', '9 threes']);
assert.deepStrictEqual(G.sgcMilestones({ pts: 33, reb: 15, ast: 2 }), ['30-point double-double']);
assert.deepStrictEqual(G.sgcMilestones({ pts: 12, reb: 4 }), []);

// Standouts from a real NBA box score: each player appears once; defense needs 4+ stocks.
const nba = fixture('nba-summary');
const players = G.sgcNbaPlayers(nba, '401910086');
assert.ok(players.length >= 16 && players.every((player) => player.line.min > 0 && player.team.id));
const cards = G.sgcStandouts(players);
assert.strictEqual(cards[0].kind, 'potn');
assert.strictEqual(cards[0].player.gameScore, Math.max(...players.map((player) => player.gameScore)));
const scorer = cards.find((card) => card.kind === 'scorer');
assert.ok(scorer && scorer.value === Math.max(...players.filter((player) => player.id !== cards[0].player.id).map((player) => player.line.pts)));
assert.strictEqual(new Set(cards.map((card) => card.player.id)).size, cards.length);
assert.ok(cards.filter((card) => card.kind === 'defense').every((card) => card.value >= 4));
assert.deepStrictEqual(G.sgcStandouts([]), []);

// Hot streak: last five vs the season; needs 10 games.
const games = Array.from({ length: 12 }, (_, index) => ({ season: '2026-27', postseason: false, pts: index < 5 ? 30 : 20 }));
assert.deepStrictEqual(G.sgcHotStreak(games), { last5: 30, season: 24.2, diff: 5.8, values: [30, 30, 30, 30, 30], games: 12 });
assert.strictEqual(G.sgcHotStreak(games.slice(0, 9)), null);

// Scoreboard leaders: per-competitor (NBA/NHL/MLB) and game-level (NFL); averages are skipped.
const nflLeaders = G.sgcLeaderCards(fixture('nfl-scoreboard').events);
assert.deepStrictEqual(nflLeaders.map((card) => card.category), ['Passing Leader', 'Rushing Leader', 'Receiving Leader']);
assert.ok(nflLeaders.every((card) => card.team.abbreviation && card.athlete.displayName));
assert.ok(!G.sgcLeaderCards(fixture('mlb-scoreboard').events).some((card) => /average/i.test(card.category)));
assert.deepStrictEqual(G.sgcLeaderCards([{ id: '1', competitions: [{ status: { type: { state: 'pre' } }, competitors: [] }] }]), []);

// NBA shots: free throws and off-court coordinates are dropped; threes are flagged.
const shots = G.sgcShots(nba);
assert.ok(shots.length > 100);
assert.ok(shots.every((shot) => shot.x >= 0 && shot.x <= 50 && !/free throw/i.test(shot.text)));
assert.ok(shots.filter((shot) => shot.three).every((shot) => /three point/i.test(shot.text) || shot.value === 3));
assert.strictEqual(shots.filter((shot) => shot.made).length, nba.plays.filter((play) => play.shootingPlay && play.scoringPlay && !/free throw/i.test(play.type.text) && play.coordinate.x >= 0).length);
// NHL rink coordinates.
assert.ok(G.sgcShots(fixture('nhl-summary'), 'nhl').every((shot) => Math.abs(shot.x) <= 100 && Math.abs(shot.y) <= 43));

// Lead changes, ties and runs on a small made-up sequence (home-away).
const seq = (pairs) => pairs.map(([home, away], index) => ({ homeScore: home, awayScore: away, period: { number: 1 }, clock: { displayValue: String(index) } }));
const flow = G.sgcGameFlowStats(seq([[0, 0], [2, 0], [2, 3], [2, 5], [2, 7], [5, 7], [7, 7], [9, 7], [11, 7], [13, 7], [15, 7], [17, 7], [19, 7]]), 8);
assert.deepStrictEqual([flow.leadChanges, flow.ties, flow.homeLead, flow.awayLead], [2, 1, 12, 5]);
assert.deepStrictEqual(flow.runs.map((run) => [run.side, run.points]), [['home', 17]]);
assert.strictEqual(flow.bestAway.points, 7); // best runs count every run; the list only shows 8+
// The real game's timeline ends on the play-by-play's last score (ESPN's header can differ from its plays: 125 vs 123 here).
const real = G.sgcGameFlowStats(nba.plays);
const lastPlay = nba.plays.at(-1);
assert.deepStrictEqual([real.timeline.at(-1).home, real.timeline.at(-1).away], [lastPlay.homeScore, lastPlay.awayScore]);
assert.ok(real.leadChanges > 0 && real.timeline.length > 50);

// Win probability: percentages with periods.
const win = G.sgcWinSeries(nba);
assert.strictEqual(win.length, nba.winprobability.length);
assert.ok(win.every((point) => point.home >= 0 && point.home <= 100 && point.period >= 1));
assert.strictEqual(win.at(-1).period, 4);
assert.deepStrictEqual(G.sgcWinSeries({}), []);

// NFL drives on one field (0 = home goal line).
assert.strictEqual(G.sgcYard('KC 29', 'LAR'), 71);
assert.strictEqual(G.sgcYard('LAR 20', 'LAR'), 20);
assert.strictEqual(G.sgcYard('50', 'LAR'), 50);
assert.strictEqual(G.sgcYard('', 'LAR', 33), 33);
const nfl = fixture('nfl-summary');
const drives = G.sgcDrives(nfl);
assert.strictEqual(drives.length, nfl.drives.previous.length);
for (const [index, drive] of drives.entries()) assert.strictEqual(drive.start, nfl.drives.previous[index].start.yardLine); // matches ESPN's own scale
assert.ok(drives.some((drive) => drive.result === 'Touchdown' && drive.end === (drive.home ? 100 : 0)));
const splits = G.sgcNflSplits(nfl);
assert.ok(splits.every((team) => Number.isFinite(team.passing) && Number.isFinite(team.rushing) && /^\d+-\d+$/.test(team.redZone)));

// MLB pitches and balls in play.
const mlb = fixture('mlb-summary');
const pitches = G.sgcPitches(mlb);
assert.ok(pitches.length > 200 && pitches.every((pitch) => ['ball', 'strike', 'foul', 'inplay'].includes(pitch.result) && pitch.pitcher));
assert.ok(pitches.every((pitch) => pitch.pitch)); // result rows that repeat a pitch are left out
const spray = G.sgcSpray(mlb);
assert.ok(spray.length > 20 && spray.every((ball) => ['hit', 'hr', 'out'].includes(ball.result)));
assert.ok(!spray.some((ball) => /foul/i.test(ball.label)));
assert.strictEqual(spray.filter((ball) => ball.result === 'hr').length, mlb.plays.filter((play) => play.type?.type === 'home-run' && play.hitCoordinate).length);

// Play icons.
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Driving Dunk Shot' }, shootingPlay: true, scoringPlay: true, scoreValue: 2 }).badge, 'DUNK');
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Jump Shot' }, text: 'X makes 26-foot three point jumper', shootingPlay: true, scoringPlay: true, scoreValue: 3 }).badge, '3PT');
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Jump Shot' }, text: 'X misses jumper', shootingPlay: true, scoringPlay: false }), null);
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Bad Pass\nTurnover' } }).kind, 'turnover');
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Pass' }, text: 'P.Mahomes pass INTERCEPTED by X' }, 'nfl').badge, 'INT');
assert.strictEqual(G.sgcPlayKind({ type: { text: 'Goal' } }, 'nhl').badge, 'G');
console.log('sports-gamecenter tests passed');
