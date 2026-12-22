// Interpolate only between observed positions, never past the last observation.
function laneSamples(shot, fraction) {
  const points = [
    [shot.laydown, 0],
    [shot.arrows, 15],
    [shot.breakpoint, shot.distance],
  ].filter((p) => p.every(Number.isFinite));
  if (points.length < 2 || fraction >= 1) return points;
  const start = points[0][1],
    end = points.at(-1)[1];
  const ft = start + Math.max(0, fraction) * (end - start);
  const ahead = points.findIndex((p) => p[1] > ft);
  if (ahead < 1) return points;
  const [x, y] = points[ahead - 1],
    [u, v] = points[ahead];
  return points.slice(0, ahead).concat([[x + ((u - x) * (ft - y)) / (v - y), ft]]);
}
function lanePlayer(rows, current, all, canvas) {
  const slot = element("div", "bl-playback");
  const modes = [
    ["overlay", "Compare lines"],
    ["sequence", "Lane transition"],
  ];
  const select = bowlingSelect("lane-replay-mode", modes, "overlay");
  const controls = element("div", "");
  const timeline = all
    .filter((r) => laneSamples(r, 1).length >= 2)
    .sort((a, b) => a.date.localeCompare(b.date) || a.game - b.game || a.frame - b.frame);
  const hasLine = [...rows, current].some((r) => r && laneSamples(r, 1).length >= 2);
  if (!hasLine && !timeline.length) return slot;
  if (timeline.length && hasLine) slot.append(bowlingField("Playback", select));
  if (!hasLine) select.value = "sequence";
  slot.append(controls);
  const build = () => {
    canvas.drawLines();
    const series = select.value === "sequence";
    const steps = series ? timeline.length * 36 : 84;
    controls.replaceChildren(
      channelMotion.player("Replay", steps, series ? 32 : 20, (n) => {
        const active = series ? timeline[Math.min(timeline.length - 1, Math.floor(n / 36))] : null;
        const progress = n === steps ? 1 : series ? (n % 36) / 36 : n / steps;
        canvas.drawLines(progress, active);
        return active
          ? [active.date, "Game " + (active.game ?? "–"), "Frame " + (active.frame ?? "–"), active.ball?.name]
              .filter(Boolean)
              .join(" · ")
          : "Recorded points · " + Math.round(progress * 100) + "%";
      }),
    );
    if (series) {
      const reset = element("button", "secondary", "Show overlay");
      reset.type = "button";
      reset.onclick = () => {
        select.value = "overlay";
        build();
      };
      if (hasLine) controls.append(reset);
    }
  };
  select.onchange = build;
  build();
  return slot;
}
function bowlingStrikeChain(throws) {
  let count = 0;
  for (const ball of throws) count = ball.fresh && ball.mask === 0 ? count + 1 : 0;
  return count;
}
if (typeof module !== "undefined") module.exports = { laneSamples, bowlingStrikeChain };
