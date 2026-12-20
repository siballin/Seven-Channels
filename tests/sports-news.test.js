// Unit tests for the pure helpers in sports-news.js, against real ESPN news and injury reports in
// tests/fixtures/espn-games. Run: node tests/sports-news.test.js
const assert = require('assert');
const N = require('../src/sports/sports-news.js');
const fixture = (name) => require(`./fixtures/espn-games/${name}.json`);

// Stories: ESPN links only, https, unique, with teams, players and topic tags.
const nba = N.snArticles(fixture('nba-news'), 'nba');
assert.ok(nba.length >= 20);
assert.ok(nba.every((story) => /^https:\/\/([a-z]+\.)?espn\.com\//.test(story.url) && story.headline));
assert.strictEqual(new Set(nba.map((story) => story.url)).size, nba.length);
assert.ok(nba.some((story) => story.teams.length) && nba.some((story) => story.athletes.length));
assert.ok(nba.every((story) => !story.tags.some((tag) => /frontpage|^news$/i.test(tag))));
assert.ok(nba.filter((story) => story.image).every((story) => /^https:\/\//.test(story.image)));
assert.deepStrictEqual(N.snArticles({ articles: [
  { headline: 'A', links: { web: { href: 'http://www.espn.com/a' } } },
  { headline: 'A', links: { web: { href: 'https://www.espn.com/a-copy' } } }, // same headline
  { headline: 'B', links: { web: { href: 'https://evil.example/espn.com' } } },
  { headline: 'C', links: { web: { href: 'javascript:alert(1)' } } },
] }).map((story) => story.url), ['https://www.espn.com/a']);
assert.deepStrictEqual(N.snArticles(null), []);

// Layout: a followed team's photo story leads; cards and list split the rest.
const lakers = N.snArticles(fixture('nba-team-news'), 'nba');
const mixed = [...nba, ...lakers.filter((story) => !nba.some((other) => other.url === story.url))];
const layout = N.snLayout(mixed, new Set(['13']), 4);
assert.ok(layout.lead.teams.some((team) => team.id === '13') && layout.lead.image);
assert.strictEqual(layout.cards.length, 4);
assert.strictEqual(1 + layout.cards.length + layout.list.length, mixed.length);
assert.ok(layout.cards.every((story) => story.kind !== 'Video'));
const plain = N.snLayout(nba);
assert.strictEqual(plain.lead.published, nba.filter((story) => story.image && story.kind !== 'Video').map((story) => story.published).sort().at(-1));
assert.deepStrictEqual(N.snLayout([]), { lead: null, cards: [], list: [] });

// Related: shares a player or team, never itself.
const withTeam = nba.find((story) => story.teams.length && N.snRelated(story, nba).length);
const related = N.snRelated(withTeam, nba, 3);
assert.ok(related.length && related.every((other) => other.id !== withTeam.id
  && (other.teams.some((team) => withTeam.teams.some((mine) => mine.id === team.id)) || other.athletes.some((athlete) => withTeam.athletes.some((mine) => mine.id === athlete.id)))));

// Injuries: filtered to followed teams, ids recovered, "Active" players dropped, most serious first.
const injuries = N.snInjuries(fixture('nba-injuries'));
assert.ok(injuries.length >= 3);
assert.ok(injuries.every((team) => team.players.every((player, index, list) => index === 0 || list[index - 1].severity <= player.severity)));
assert.ok(injuries.flatMap((team) => team.players).every((player) => /^\d+$/.test(player.id)));
assert.deepStrictEqual(N.snInjuries(fixture('nba-injuries'), ['1']).map((team) => team.team.name), ['Atlanta Hawks']);
const nfl = N.snInjuries(fixture('nfl-injuries'));
assert.ok(nfl.flatMap((team) => team.players).every((player) => !/^active$/i.test(player.status)));
assert.ok(nfl.flatMap((team) => team.players).some((player) => player.status === 'Injured Reserve'));
assert.deepStrictEqual(['Out', 'Injured Reserve', 'Doubtful', 'Questionable', 'Day-To-Day'].map(N.snSeverity), [1, 1, 2, 3, 4]);

// Time labels.
const now = Date.parse('2026-12-04T18:00:00Z');
assert.strictEqual(N.snAgo('2026-12-04T17:59:30Z', now), 'just now');
assert.strictEqual(N.snAgo('2026-12-04T17:15:00Z', now), '45m ago');
assert.strictEqual(N.snAgo('2026-12-04T13:00:00Z', now), '5h ago');
assert.strictEqual(N.snAgo('2026-12-03T10:00:00Z', now), 'Yesterday');
assert.strictEqual(N.snAgo('', now), '');

// Leaders from a game summary, per team.
const nflSummary = fixture('nfl-summary');
const rams = N.snLeaders(nflSummary, '14');
assert.deepStrictEqual(rams.map((leader) => leader.category).slice(0, 3), ['Passing Yards', 'Rushing Yards', 'Receiving Yards']);
assert.ok(rams.every((leader) => leader.name && leader.value));
assert.deepStrictEqual(N.snLeaders(nflSummary, '999'), []);
console.log('sports-news tests passed');
