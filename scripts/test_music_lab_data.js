// Tests for music-lab-data.js: identities, saved-state migration, research queries, versions. Run: node scripts/test_music_lab_data.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const lab = require("../music-lab-data.js");

const MB_TEDDY = "fd65c60b-2aaa-4537-85c8-18b07c9a12e7";
const MB_KUSH = "11111111-1111-1111-1111-111111111111";
const rec = (id, title, artist, credits, extra = {}) => ({ id, title, date: extra.date || "2020-01-01", artists: [{ id: extra.artistId || "", name: artist, join: "" }],
  credits: credits.filter((c) => !c.work), writers: credits.filter((c) => c.work), release: { id: `rel-${id}`, title: "Album", date: extra.date || "2020-01-01", group: { id: `rg-${id}`, title: "Album", type: "Album" } }, fetchedAt: "2026-01-01T00:00:00Z", ...extra });
const producer = (id, name, type = "producer", attributes = []) => ({ type, attributes, id, name });
const writer = (id, name) => ({ type: "writer", attributes: [], id, name, work: "w-1" });

function sampleSnapshot() {
  return {
    generatedAt: "2026-11-30T00:00:00Z", complete: true, identityVersion: 2,
    people: [
      { id: "teddy-park", key: "teddy-park", mbid: MB_TEDDY, name: "Teddy Park", aliases: ["TEDDY"], legacyKeys: [MB_TEDDY], credits: [], status: "ok" },
      { id: "kush", key: "kush", mbid: MB_KUSH, name: "KUSH", aliases: [], legacyKeys: [MB_KUSH], credits: [], status: "ok" },
      // No MusicBrainz ID: found in the catalog by an alias it's credited under.
      { id: "dem-jointz", key: "dem-jointz", mbid: null, name: "Dem Jointz", aliases: ["DEM JOINTZ"], legacyKeys: [], credits: [], status: "unlinked", kind: "person" },
      { id: "p-13", key: "p-13", mbid: null, name: "13", aliases: ["Score & Megatone"], legacyKeys: [], kind: "team", credits: [], status: "unlinked" },
    ],
    recordings: {
      r1: rec("r1", "Ddu-Du Ddu-Du", "BLACKPINK", [producer(MB_TEDDY, "TEDDY"), producer(MB_KUSH, "KUSH", "producer", ["co"]), writer(MB_TEDDY, "TEDDY")], { artistId: "bp", date: "2018-06-15" }),
      r2: rec("r2", "Ddu-Du Ddu-Du (Remix)", "BLACKPINK", [producer(MB_TEDDY, "TEDDY", "remixer")], { artistId: "bp", date: "2019-01-02" }),
      r3: rec("r3", "Ddu-Du Ddu-Du - Remastered", "BLACKPINK", [producer(MB_TEDDY, "TEDDY", "mix")], { artistId: "bp", date: "2018-06-15" }),
      r4: rec("r4", "Lovesick Girls", "BLACKPINK", [producer(MB_TEDDY, "TEDDY"), writer("", "Dem Jointz")], { artistId: "bp", date: "2020-10-02" }),
      r5: rec("r5", "Monster", "EXO", [producer("", "DEM JOINTZ"), producer(MB_KUSH, "KUSH", "mix")], { artistId: "exo", date: "2016-06-09" }),
      r6: rec("r6", "Antifragile", "LE SSERAFIM", [producer("", "13"), writer("", "Score & Megatone")], { artistId: "lsf", date: "2022-10-17" }),
    },
    works: {},
    discogsTracks: {
      // The same song again on a vinyl pressing: one song, two sources.
      "555:A1": { title: "Ddu-Du Ddu-Du", artists: ["BLACKPINK"], release: 555, releaseTitle: "Square Up (LP)", year: 2018, url: "https://www.discogs.com/release/555", fetchedAt: "2026-01-01T00:00:00Z",
        recording: "r1", credits: [{ category: "engineering", label: "Mastered By", name: "Chris Gehringer", id: 9 }, { category: "songwriting", label: "Lyrics By", name: "TEDDY", id: 0 }] },
    },
    geniusSongs: {},
    curated: { producers: { "dem-jointz": { credits: [{ title: "Love Shot", artist: "EXO", role: "Vocal director", category: "vocalProduction", source: { url: "https://label.example/love-shot", type: "label" } }] } }, disputes: [] },
  };
}

// ---------- Legacy route resolution and identity aliases ----------
const snapshot = lab.musicLabIndexSnapshot(sampleSnapshot());
assert.strictEqual(lab.musicLabResolvePerson("teddy-park", snapshot).id, "teddy-park");
assert.strictEqual(lab.musicLabResolvePerson(MB_TEDDY, snapshot).id, "teddy-park", "old MusicBrainz-ID URLs still open the profile");
assert.strictEqual(lab.musicLabResolvePerson("dem-jointz", snapshot).mbid, null);
assert.strictEqual(lab.musicLabResolvePerson("nobody", snapshot), null);
const identity = lab.musicLabIdentityFromSnapshot(snapshot);
assert.strictEqual(identity.get(MB_TEDDY), "teddy-park");
assert.ok(!identity.has("dem-jointz"));
// Older snapshots (no ids) keep working: the MusicBrainz ID is the id, and nothing needs migrating.
const old = lab.musicLabIndexSnapshot({ people: [{ key: MB_TEDDY, mbid: MB_TEDDY, name: "Teddy Park", credits: [] }], recordings: {} });
assert.strictEqual(old.people[0].id, MB_TEDDY);
assert.strictEqual(lab.musicLabIdentityFromSnapshot(old).size, 0);

// ---------- Profiles without external IDs ----------
const dem = snapshot.byKey.get("dem-jointz");
assert.deepStrictEqual(dem.songs.map((song) => song.title).sort(), ["Love Shot", "Lovesick Girls", "Monster"], "credited-as name and curated credits reach the profile");
const loveShot = dem.songs.find((song) => song.title === "Love Shot");
assert.strictEqual(loveShot.roles[0].source, "curated");
assert.strictEqual(loveShot.roles[0].evidence.url, "https://label.example/love-shot");
const team = snapshot.byKey.get("p-13");
assert.strictEqual(team.kind, "team");
assert.deepStrictEqual(team.songs[0].roles.map((role) => role.category).sort(), ["production", "songwriting"], "alias of a team (Score & Megatone) counts toward the team");

// ---------- Version grouping and duplicates ----------
const catalog = snapshot.catalog;
const teddySongs = [...catalog.byPerson.get("teddy-park")].map((key) => catalog.songs.get(key));
assert.deepStrictEqual(teddySongs.map((song) => song.title).sort(), ["Ddu-Du Ddu-Du", "Ddu-Du Ddu-Du (Remix)", "Lovesick Girls"]);
const original = catalog.songs.get("ddu du ddu du|blackpink");
assert.strictEqual(original.variants.length, 2, "the remaster is the same song, not a second one");
assert.deepStrictEqual([...original.sources].sort(), ["discogs", "musicbrainz"]);
const remix = catalog.songs.get("ddu du ddu du remix|blackpink");
assert.strictEqual(remix.versionType, "remix");
assert.strictEqual(remix.group, original.group, "the remix is grouped with the original but kept separate");
assert.ok(remix.entries.some((entry) => entry.label === "Remixer"));
// The remaster's mix credit is kept on the merged song (individual credits aren't discarded).
assert.ok(original.entries.some((entry) => entry.personKey === "teddy-park" && entry.category === "mixing"));
// Old snapshot categories are refined from the role text: lyrics and mastering stay distinct.
assert.ok(original.entries.some((entry) => entry.category === "mastering" && entry.label === "Mastered By"));
assert.ok(original.entries.some((entry) => entry.category === "lyrics" && entry.source === "discogs"));
assert.deepStrictEqual(lab.musicLabVersionInfo("Song (Live at Tokyo Dome)"), { base: "Song", type: "live", markers: ["Live at Tokyo Dome"] });
assert.strictEqual(lab.musicLabVersionInfo("Song (feat. X) [Acoustic Ver.]").type, "acoustic");
assert.strictEqual(lab.musicLabVersionInfo("Mix Tape").type, "original");
assert.strictEqual(lab.musicLabVersionInfo("Song (English Version)").type, "language");
// Evidence is kept per credit.
const mbEntry = original.entries.find((entry) => entry.source === "musicbrainz" && entry.personKey === "kush");
assert.strictEqual(mbEntry.evidence.url, "https://musicbrainz.org/recording/r1");
assert.strictEqual(mbEntry.evidence.original, "producer · co");
assert.strictEqual(mbEntry.label, "Co-producer");

// ---------- Role-specific shared-credit queries ----------
const both = lab.musicLabCompareProducers(catalog, "teddy-park", "kush");
assert.deepStrictEqual(both.shared.map((item) => item.song.title), ["Ddu-Du Ddu-Du"]);
assert.ok(both.shared[0].aRoles.some((role) => role.category === "production") && both.shared[0].bRoles[0].label === "Co-producer");
assert.strictEqual(lab.musicLabCompareProducers(catalog, "teddy-park", "kush", { role: "mixing" }).shared.length, 0, "Teddy mixed the remaster, KUSH only produced it");
assert.deepStrictEqual(both.sharedArtists.map((item) => item.name), ["BLACKPINK"]);
const bpKey = [...catalog.artists.values()].find((artist) => artist.name === "BLACKPINK").key;
assert.strictEqual(lab.musicLabCompareProducers(catalog, "teddy-park", "kush", { artist: bpKey }).shared.length, 1);
const contributors = lab.musicLabArtistContributors(catalog, bpKey, { role: "production" });
assert.deepStrictEqual(contributors.map((item) => [item.name, item.songs.size]), [["Teddy Park", 2], ["KUSH", 1]]);
assert.strictEqual(lab.musicLabArtistContributors(catalog, bpKey, { role: "production", from: "2020", to: "2020" }).length, 1);
const exoKey = [...catalog.artists.values()].find((artist) => artist.name === "EXO").key;
const sharedProducers = lab.musicLabSharedContributors(catalog, bpKey, exoKey);
assert.deepStrictEqual(sharedProducers.map((item) => item.name).sort(), ["Dem Jointz", "KUSH"]);
// Role-specific: Dem Jointz wrote for BLACKPINK but produced for EXO; KUSH produced BLACKPINK but mixed EXO.
assert.deepStrictEqual(lab.musicLabSharedContributors(catalog, bpKey, exoKey, { role: "production" }), [], "nobody produced for both");
assert.deepStrictEqual(lab.musicLabSharedContributors(catalog, exoKey, bpKey, { role: "production" }), []);
const kushShared = sharedProducers.find((item) => item.name === "KUSH");
assert.deepStrictEqual([kushShared.songsA.length, kushShared.songsB.length], [1, 1], "supporting tracks for each artist");
const pairs = lab.musicLabPairs(catalog, "teddy-park");
const kushPair = pairs.find((pair) => pair.personKey === "kush");
assert.ok(kushPair.types.has("co-production"));
assert.strictEqual(lab.musicLabPairs(catalog, "teddy-park", { relation: "co-writing" }).find((pair) => pair.personKey === "kush"), undefined);
assert.deepStrictEqual([...lab.musicLabRelationTypes([{ category: "mixing" }], [{ category: "production" }])], ["engineering"]);
// Unexplored work.
const unexplored = lab.musicLabUnexplored(catalog, "teddy-park", new Set(["song:r1"]));
assert.deepStrictEqual(unexplored.map((song) => song.title), ["Lovesick Girls", "Ddu-Du Ddu-Du (Remix)"]);

// ---------- Saved-state migration ----------
const legacyState = {
  items: [
    { key: `person:${MB_TEDDY}`, title: "Teddy Park", following: true, note: "Watch his 808s", updatedAt: "2026-01-01T00:00:00Z" },
    { key: "person:teddy-park", title: "Teddy Park", following: true, note: "Layered vocal chops", updatedAt: "2026-02-01T00:00:00Z" },
    { key: `person:${MB_KUSH}`, title: "KUSH", following: false, updatedAt: "2026-01-01T00:00:00Z" },
    { key: "song:r1", title: "Ddu-Du Ddu-Du", rating: 9, updatedAt: "2026-01-01T00:00:00Z" },
    { key: "person:22222222-2222-2222-2222-222222222222", title: "Someone live", following: true, updatedAt: "2026-01-01T00:00:00Z" },
  ],
  lists: [{ id: "l1", name: "Study", items: [{ key: `person:${MB_TEDDY}`, title: "Teddy Park" }, { key: "person:teddy-park", title: "Teddy Park" }, { key: "song:r1", title: "Ddu" }], updatedAt: "2026-01-01T00:00:00Z" }],
  corrections: [{ id: "c1", target: "song:r4", role: "vocalProduction", name: "Teddy", person: MB_TEDDY, source: "https://x.example/a", updatedAt: "2026-01-01T00:00:00Z" }],
  history: [{ key: `person:${MB_TEDDY}`, title: "Teddy Park", viewedAt: "2026-01-03T00:00:00Z" }, { key: "person:teddy-park", title: "Teddy Park", viewedAt: "2026-01-02T00:00:00Z" }],
  observations: [{ id: "o1", song: "song:r1", person: `person:${MB_TEDDY}`, at: "1:12", tags: ["drums", "nonsense"], text: "Snare switches to claps", updatedAt: "2026-01-01T00:00:00Z" }],
};
lab.musicLabSetIdentity(identity);
const migrated = lab.musicLabNormalizeState(legacyState);
const teddy = migrated.items.filter((item) => item.key === "person:teddy-park");
assert.strictEqual(teddy.length, 1, "no duplicate identity after migration");
assert.ok(teddy[0].note.includes("Layered vocal chops") && teddy[0].note.includes("Watch his 808s"), "both notes are kept");
assert.ok(migrated.items.some((item) => item.key === "person:kush"));
assert.ok(migrated.items.some((item) => item.key === "person:22222222-2222-2222-2222-222222222222"), "people outside the snapshot keep their MusicBrainz key");
assert.deepStrictEqual(migrated.lists[0].items.map((item) => item.key), ["person:teddy-park", "song:r1"]);
assert.strictEqual(migrated.corrections[0].person, "teddy-park");
assert.deepStrictEqual(migrated.history.map((item) => [item.key, item.viewedAt]), [["person:teddy-park", "2026-01-03T00:00:00Z"]]);
assert.strictEqual(migrated.observations[0].person, "person:teddy-park");
assert.deepStrictEqual(migrated.observations[0].tags, ["drums"]);
// Repeated migration is a no-op.
assert.deepStrictEqual(lab.musicLabNormalizeState(migrated), migrated);
assert.deepStrictEqual(lab.musicLabNormalizeState(lab.musicLabNormalizeState(legacyState)), migrated);
// A device still holding the old key merges cleanly into the migrated state (no duplicate, newest edit wins).
const merged = lab.musicLabMergeState(migrated, { items: [{ key: `person:${MB_TEDDY}`, title: "Teddy Park", following: false, updatedAt: "2026-03-01T00:00:00Z" }], lists: [] });
const mergedTeddy = merged.items.filter((item) => item.key === "person:teddy-park");
assert.strictEqual(mergedTeddy.length, 1);
assert.strictEqual(mergedTeddy[0].following, false, "the later unfollow from the other device wins");
// Keys for producers and songs without MusicBrainz IDs are valid library keys; malformed ones aren't.
assert.ok(lab.musicLabValidKey("person:dem-jointz") && lab.musicLabValidKey("song:dg-555-a1") && lab.musicLabValidKey(`album:${MB_TEDDY}`));
assert.ok(!lab.musicLabValidKey("album:not-an-id") && !lab.musicLabValidKey("person:Bad Key") && !lab.musicLabValidKey("thing:x"));

// ---------- The repository snapshot indexes cleanly ----------
lab.musicLabSetIdentity(null);
const real = lab.musicLabIndexSnapshot(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "music-lab.json"), "utf8")));
assert.ok(real.people.every((person) => person.id && Array.isArray(person.songs)), "every configured producer has a profile");
assert.ok(real.people.some((person) => !person.mbid), "including producers without a MusicBrainz ID");
assert.strictEqual(new Set(real.people.map((person) => person.id)).size, real.people.length);
console.log("music-lab-data tests passed");
