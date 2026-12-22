// Playback stays in this tab. Visuals sample the local file, never an embedded third-party player.
function musicScope() {
  const box = element("details", "music-panel sc-scope");
  box.append(element("summary", "", "Audio visualizer"));
  const choose = element("input"),
    audio = element("audio"),
    canvas = element("canvas"),
    disc = element("i", "sc-record");
  choose.type = "file";
  choose.accept = "audio/*";
  choose.setAttribute("aria-label", "Choose a local audio file");
  audio.controls = true;
  audio.preload = "metadata";
  canvas.width = 900;
  canvas.height = 210;
  canvas.setAttribute("aria-hidden", "true");
  disc.setAttribute("aria-hidden", "true");
  const view = element("div", "sc-deck"),
    note = element("small", "", "Choose a track from this device. Audio stays on this device.");
  view.append(disc, canvas);
  box.append(note, choose, audio, view);
  audio.hidden = view.hidden = true;
  let ctx,
    scope,
    file,
    frame,
    bins,
    wave,
    previous = 0;
  const paint = canvas.getContext("2d");
  function draw(time) {
    if (audio.paused || !box.isConnected || !box.open || channelMotion.reduce.matches) return;
    frame = requestAnimationFrame(draw);
    if (time - previous < 32) return;
    previous = time;
    scope.getByteFrequencyData(bins);
    scope.getByteTimeDomainData(wave);
    paint.clearRect(0, 0, 900, 210);
    paint.fillStyle = "#7769e5";
    for (let i = 0; i < 75; i++) {
      const height = bins[Math.floor((i / 75) ** 2 * bins.length)] * 0.68;
      paint.fillRect(i * 12, 200 - height, 8, height);
    }
    paint.beginPath();
    paint.strokeStyle = "#72f4ce";
    paint.lineWidth = 3;
    wave.forEach((v, i) => paint.lineTo((i * 900) / (wave.length - 1), 105 + (v - 128) * 0.72));
    paint.stroke();
  }
  function sync() {
    cancelAnimationFrame(frame);
    disc.classList.toggle("is-playing", !audio.paused);
    if (scope && box.open && !audio.paused && !channelMotion.reduce.matches) frame = requestAnimationFrame(draw);
  }
  choose.onchange = () => {
    const track = choose.files?.[0];
    if (!track) return;
    audio.pause();
    if (file) URL.revokeObjectURL(file);
    file = URL.createObjectURL(track);
    audio.src = file;
    audio.hidden = view.hidden = false;
    note.textContent = track.name + " · Local playback";
    paint?.clearRect(0, 0, 900, 210);
  };
  audio.onplay = async () => {
    try {
      if (paint && !ctx) {
        ctx = new AudioContext();
        scope = ctx.createAnalyser();
        scope.fftSize = 1024;
        bins = new Uint8Array(scope.frequencyBinCount);
        wave = new Uint8Array(scope.fftSize);
        const source = ctx.createMediaElementSource(audio);
        source.connect(ctx.destination);
        source.connect(scope);
      }
      await ctx?.resume();
      sync();
    } catch {
      note.textContent = "Visualizer unavailable in this browser.";
    }
  };
  audio.onerror = () => {
    note.textContent = "This track could not play. Try another audio format.";
  };
  audio.onpause = box.ontoggle = sync;
  channelMotion.reduce.addEventListener("change", sync);
  const cleanup = new MutationObserver(() => {
    if (box.isConnected) return;
    cleanup.disconnect();
    channelMotion.reduce.removeEventListener("change", sync);
    cancelAnimationFrame(frame);
    audio.pause();
    ctx?.close();
    if (file) URL.revokeObjectURL(file);
  });
  cleanup.observe(document.getElementById("view"), { childList: true, subtree: true });
  return box;
}
