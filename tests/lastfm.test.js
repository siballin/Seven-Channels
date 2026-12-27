const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

test("Last.fm matches artist and song, refreshes and clears session data", async () => {
  const element = (tag, cls, textContent) => ({
    tag, textContent, dataset: {}, style: {}, children: [],
    setAttribute() {}, addEventListener(name, fn) { this[name] = fn; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; }
  });
  const storage = new Map();
  let plays = 47;
  const nodes = {};
  const lastfm = vm.runInNewContext(fs.readFileSync("src/core/lastfm.js", "utf8") + "\nmcLastFm", {
    element, URLSearchParams, AbortSignal,
    document: { querySelectorAll: selector => nodes[selector] || [] },
    sessionStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
    fetch: async url => {
      const params = new URL(url).searchParams;
      assert.equal(params.get("user"), "siballin");
      const data = params.get("method") === "user.getRecentTracks"
        ? { recenttracks: { track: [{ artist: { "#text": "Red Velvet" }, name: "Chill Kill", date: { uts: "1700000000" } }] } }
        : { toptracks: { track: [{ artist: { name: "Red Velvet" }, name: "Chill Kill", playcount: plays }] } };
      return { ok: true, json: async () => data };
    }
  });
  const panel = lastfm.panel("music-button");
  const track = lastfm.track("red velvet", "Chill Kill");
  nodes["[data-lastfm-panel]"] = [panel];
  nodes["[data-lastfm-track]"] = [track];
  const form = panel.children.find(n => n.tag === "form");
  form.children[1].value = "sample";
  form.submit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(track.textContent, /47 plays · Last played/);
  assert.equal(lastfm.track("Other", "Chill Kill").hidden, true);
  assert.equal(storage.size, 1);
  plays++;
  await panel.children.find(n => n.textContent === "Refresh").click();
  assert.match(track.textContent, /48 plays/);
  panel.children.find(n => n.textContent === "Disconnect").click();
  assert.equal(track.hidden, true);
  assert.equal(storage.size, 0);
});
