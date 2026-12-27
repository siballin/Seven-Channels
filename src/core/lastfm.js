// Shared read-only Last.fm snapshot. Keep credentials out of account sync and site assets.
const mcLastFm = (() => {
  const storageKey = "seven.lastfm";
  let config, snapshot, pending, error = "";
  try { config = JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
  const normalize = value => String(value || "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
  const key = (artist, title) => JSON.stringify([normalize(artist), normalize(title)]);

  async function request(account, method) {
    const params = new URLSearchParams({ method, user: account.user, api_key: account.token, format: "json", limit: "200" });
    const response = await fetch("https://ws.audioscrobbler.com/2.0/?" + params, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.message || "Last.fm is unavailable.");
    return data;
  }

  function build(recent, top) {
    const stats = new Map();
    const find = track => {
      const id = key(track.artist.name || track.artist["#text"], track.name);
      if (!stats.has(id)) stats.set(id, {});
      return stats.get(id);
    };
    for (const track of top) find(track).plays = Number(track.playcount);
    for (const track of recent) {
      const item = find(track);
      if (track["@attr"]?.nowplaying === "true") item.live = true;
      if (track.date?.uts && !item.last) item.last = new Date(Number(track.date.uts) * 1000);
    }
    return { stats, recent, time: Date.now() };
  }

  function drawTrack(node) {
    const item = snapshot?.stats.get(node.dataset.lastfmTrack);
    node.hidden = !item;
    node.textContent = item ? ["Last.fm", item.live && "Now playing", item.plays && `${item.plays.toLocaleString()} plays`, item.last && "Last played " + item.last.toLocaleDateString()].filter(Boolean).join(" · ") : "";
  }

  function redraw() {
    document.querySelectorAll("[data-lastfm-track]").forEach(drawTrack);
    document.querySelectorAll("[data-lastfm-panel]").forEach(drawPanel);
  }

  async function refresh() {
    if (!config || pending) return;
    const account = pending = config;
    error = "";
    redraw();
    try {
      const [recent, top] = await Promise.all([request(account, "user.getRecentTracks"), request(account, "user.getTopTracks")]);
      if (config !== account) return;
      snapshot = build(recent.recenttracks.track, top.toptracks.track);
      try { sessionStorage.setItem(storageKey, JSON.stringify(account)); } catch {}
    } catch {
      if (config === account) error = "Could not sync. Check your username and API key, then retry.";
    } finally {
      if (pending === account) { pending = null; redraw(); }
    }
  }

  function drawPanel(panel) {
    const summary = element("summary", "", "Last.fm · " + (config?.user || "Connect"));
    summary.style.cursor = "pointer";
    const status = element("p", "", pending ? "Syncing…" : error || (snapshot ? "Updated " + new Date(snapshot.time).toLocaleTimeString() + " · Matches your latest 200 scrobbles and 200 most played tracks of all time by artist and title." : "Read-only access. Your API key stays in this tab for this session. Use the API key only, never your shared secret."));
    status.setAttribute("role", "status");
    panel.replaceChildren(summary, status);
    if (!snapshot || error) {
      const form = element("form");
      form.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center";
      const user = element("input"), token = element("input");
      user.value = config?.user || "siballin";
      token.type = "password";
      token.autocomplete = "off";
      for (const [input, name] of [[user, "Last.fm username"], [token, "Last.fm API key"]]) {
        input.required = true;
        input.placeholder = name;
        input.setAttribute("aria-label", name);
        input.disabled = !!pending;
        form.append(input);
      }
      const connect = element("button", panel.dataset.lastfmPanel, "Connect");
      connect.disabled = !!pending;
      const link = element("a", "", "Get an API key ↗");
      link.href = "https://www.last.fm/api/account/create";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      form.append(connect, link);
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (pending || !user.value.trim() || !token.value.trim()) return;
        disconnect();
        config = { user: user.value.trim(), token: token.value.trim() };
        refresh();
      });
      panel.append(form);
    }
    if (snapshot) {
      const list = element("ol");
      for (const t of snapshot.recent.slice(0, 5)) {
        list.append(element("li", "", (t.date ? "" : "Now playing · ") + t.artist["#text"] + " — " + t.name));
      }
      panel.append(list);
    }
    if (config) {
      for (const [label, action] of [["Refresh", refresh], ["Disconnect", disconnect]]) {
        const button = element("button", panel.dataset.lastfmPanel, label);
        button.type = "button";
        button.disabled = action === refresh && !!pending;
        button.addEventListener("click", action);
        panel.append(button);
      }
    }
  }

  function disconnect() {
    config = snapshot = pending = null;
    error = "";
    try { sessionStorage.removeItem(storageKey); } catch {}
    redraw();
  }

  function panel(buttonClass) {
    const node = element("details");
    node.dataset.lastfmPanel = buttonClass;
    if (config && (!snapshot || Date.now() - snapshot.time > 300000)) refresh();
    drawPanel(node);
    return node;
  }

  function track(artist, title) {
    const node = element("small");
    node.dataset.lastfmTrack = key(artist, title);
    drawTrack(node);
    return node;
  }
  return { panel, track };
})();
