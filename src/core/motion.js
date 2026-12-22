// Motion is progressive enhancement. Keep every final view usable without animation.
const channelMotion = (() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let current;
  const played = new Set();
  const snapshots = new Map();
  function change(channel, previousTop) {
    if (current === channel) return;
    current = channel;
    played.clear();
    if (reduce.matches) return;
    const link = document.querySelector('.dial a[aria-current="page"]');
    if (link && previousTop != null && innerWidth >= 900) {
      link.style.setProperty("--travel", previousTop - link.getBoundingClientRect().top + "px");
      link.classList.add("tuned");
    }
    const bar = document.createElement("div");
    bar.className = "tune-bar";
    bar.setAttribute("aria-hidden", "true");
    if (link) bar.style.backgroundColor = getComputedStyle(link).getPropertyValue("--chan");
    document.body.append(bar);
    setTimeout(() => bar.remove(), 600);
    const title = document.querySelector("#view .channel-heading, #home-greeting");
    title?.classList.add("tune-title");
  }
  function reorder(selector, update) {
    const positions = new Map();
    if (!reduce.matches)
      document
        .querySelectorAll(selector)
        .forEach((el) => positions.set(el.dataset.widget, el.getBoundingClientRect()));
    update();
    if (positions.size)
      requestAnimationFrame(() =>
        document.querySelectorAll(selector).forEach((el) => {
          const before = positions.get(el.dataset.widget);
          if (!before) return;
          const after = el.getBoundingClientRect();
          el.animate(
            [
              { transform: "translate(" + (before.x - after.x) + "px," + (before.y - after.y) + "px)" },
              { transform: "none" },
            ],
            { duration: 245, easing: "ease-out" },
          );
        }),
      );
  }
  // Compare real updates, without replaying animations every time a poll rebuilds the DOM.
  function delta(key, value) {
    const old = snapshots.get(key);
    if (snapshots.size >= 3000 && !snapshots.has(key)) snapshots.delete(snapshots.keys().next().value);
    snapshots.set(key, value);
    if (old == null || value == null || reduce.matches || old === value) return 0;
    // Box-score columns include strings like field goals made-attempted.
    const diff = Number(value) - Number(old);
    return Number.isFinite(diff) ? diff : 1;
  }
  function score(el, key, color, live) {
    const diff = delta(key, el.textContent);
    if (diff && live) {
      el.classList.add("score-roll");
      el.style.setProperty("--flash", color || "var(--signal)");
    }
  }
  function once(node, key, fn) {
    if (reduce.matches || played.has(key)) return;
    requestAnimationFrame(() => {
      if (!node.isConnected || played.has(key) || reduce.matches) return;
      if (played.size >= 800) played.delete(played.values().next().value);
      played.add(key);
      fn();
    });
  }
  function trace(path, key) {
    // Wait for initial ResizeObserver layout before marking the trace as played.
    requestAnimationFrame(() =>
      once(path, key, () => {
        const len = path.getTotalLength();
        if (!len) return;
        const dot = document.createElementNS(path.namespaceURI, "circle");
        dot.setAttribute("r", "5");
        dot.setAttribute("fill", "var(--signal)");
        dot.setAttribute("pointer-events", "none");
        path.ownerSVGElement.append(dot);
        const start = performance.now();
        function tick(time) {
          let p = Math.max(0, Math.min(1, (time - start) / 1150));
          if (p === 1 || !path.isConnected || reduce.matches) {
            dot.remove();
            path.style.removeProperty("stroke-dasharray");
            return;
          }
          const at = len * (1 - (1 - p) ** 2),
            point = path.getPointAtLength(at);
          path.style.strokeDasharray = at + " " + (len + 1);
          dot.setAttribute("cx", point.x);
          dot.setAttribute("cy", point.y);
          requestAnimationFrame(tick);
        }
        tick(start);
      }),
    );
  }
  // Shared play, pause, scrub and finish controls. No idle clocks or requests after navigation.
  function player(label, count, ms, paint) {
    const host = element("div", "sc-transport");
    const button = element("button", "secondary", label),
      range = document.createElement("input"),
      end = element("button", "secondary", "End");
    const caption = element("output", "sc-caption");
    caption.setAttribute("aria-live", "off");
    button.type = end.type = "button";
    range.type = "range";
    range.min = 0;
    range.max = count;
    range.value = count;
    range.setAttribute("aria-label", label + " progress");
    host.append(button, range, end, caption);
    let frame = 0,
      pos = count,
      last = 0;
    function show(next) {
      pos = Math.min(count, Math.max(0, next));
      range.value = pos;
      caption.textContent = paint(pos) || "";
      range.setAttribute("aria-valuetext", caption.textContent || String(pos));
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      button.textContent = pos < count ? (reduce.matches ? "Next" : "Resume") : label;
    }
    function advance(time) {
      if (!host.isConnected || document.hidden || reduce.matches) {
        stop();
        return;
      }
      const steps = Math.floor((time - last) / ms);
      if (steps > 0) {
        show(pos + steps);
        last += steps * ms;
      }
      if (pos >= count) stop();
      else frame = requestAnimationFrame(advance);
    }
    button.onclick = () => {
      if (frame) {
        stop();
        return;
      }
      if (pos >= count) show(0);
      if (reduce.matches) {
        show(pos + 1);
        button.textContent = pos === count ? label : "Next";
        return;
      }
      button.textContent = "Pause";
      last = performance.now();
      frame = requestAnimationFrame(advance);
    };
    range.oninput = () => {
      show(+range.value);
      stop();
    };
    end.onclick = () => {
      show(count);
      stop();
    };
    return host;
  }
  return { change, delta, once, score, trace, player, reorder, reduce };
})();
