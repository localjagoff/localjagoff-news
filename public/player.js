"use strict";
let archive = [],
  requestedEdition = null,
  selectedRecording = null;
// A cached index can render before today's feed arrives. Only an explicit
// listener choice should take precedence over the live default.
function editionFor(brief) {
  return selectedRecording?.edition || requestedEdition || brief.edition;
}
const easternDay = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(
    new Date(),
  );
const clockPart = (n) => {
  const total = Math.floor(Number(n) || 0);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
};
function briefing() {
  const matches = archive.filter(
    (r) => r.edition === edition && r.date === easternDay(),
  );
  const rec = selectedRecording || matches[0],
    e = data.brief.editions[edition];
  const transcript = rec?.transcript || e.text;
  const list = rec
    ? stories.filter((a) =>
        a.links.some((l) => rec.stories?.some((k) => l.url.endsWith("/" + k))),
      )
    : e.ids.map(byId).filter(Boolean);
  const title = rec
    ? rec.edition + " · " + rec.date
    : "Rolling text · " +
      date(data.updated) +
      " at " +
      time(data.updated) +
      " ET";
  const opts = Object.keys(data.brief.editions)
    .map(
      (k) =>
        "<option " +
        (k === edition ? "selected" : "") +
        ">" +
        esc(k) +
        "</option>",
    )
    .join("");
  const choices = archive
    .map(
      (r, i) =>
        '<button class="archive-row" data-rec="' +
        i +
        '">' +
        esc(r.date) +
        " · " +
        esc(r.edition) +
        " · Chris <b>" +
        clockPart(r.duration) +
        " ▶</b></button>",
    )
    .join("");
  const player = rec
    ? '<div class="player"><div class="onair">' +
      ico("audio") +
      '<div><strong>Local Jagoff Radio</strong><p>Chris · AI voice from ElevenLabs</p></div></div><audio id="mp3" preload="metadata" data-src="' +
      esc(rec.src) +
      '"></audio><div class="progress"><span id="elapsed">0:00</span><input id="seek" aria-label="Playback position" type="range" min="0" step=".1" value="0" max="' +
      rec.duration +
      '"><span id="duration">' +
      clockPart(rec.duration) +
      '</span></div><div class="deck"><button id="backTen" aria-label="Back 10 seconds">−10s</button><button id="play" class="button gold">▶ Play</button><button id="aheadTen" aria-label="Forward 10 seconds">+10s</button><button id="stop">Stop</button><select id="speed" aria-label="Playback speed"><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></div><a href="' +
      esc(rec.src) +
      '" download>Download MP3 ↓</a><span id="audioStatus" role="status"></span></div>'
    : '<p class="note">This edition is available in writing. Choose a recording below to listen to Chris.</p>';
  return (
    "<h1>" +
    esc(labels.brief) +
    '</h1><div class="flex"><select aria-label="Briefing edition" id="edition">' +
    opts +
    "</select><b>" +
    esc(title) +
    "</b></div>" +
    player +
    '<h2 class="subhead">' +
    (rec ? "Transcript" : "Written briefing") +
    '</h2><div id="spoken">' +
    transcript
      .split(/\n+/)
      .map((t) => "<p>" + esc(t) + "</p>")
      .join("") +
    "</div>" +
    (list.length
      ? '<h2 class="subhead">In this edition</h2>' + lines(list)
      : "") +
    '<h2 class="subhead">Recording archive</h2>' +
    (choices || "<p>No recordings available.</p>")
  );
}
function initPlayer() {
  $("edition").onchange = () => {
    endAudio();
    selectedRecording = null;
    requestedEdition = $("edition").value;
    render();
  };
  document.querySelectorAll("[data-rec]").forEach(
    (b) =>
      (b.onclick = () => {
        endAudio();
        selectedRecording = archive[Number(b.dataset.rec)];
        requestedEdition = null;
        render();
        $("play")?.focus();
      }),
  );
  const m = $("mp3");
  if (!m) return;
  const show = () => {
    const t = m.currentTime || 0,
      d = m.duration || Number($("seek").max);
    $("elapsed").textContent = clockPart(t);
    $("duration").textContent = clockPart(d);
    $("seek").max = d;
    $("seek").value = t;
    $("seek").setAttribute(
      "aria-valuetext",
      clockPart(t) + " of " + clockPart(d),
    );
  };
  const failure = () => {
    $("audioStatus").textContent =
      " Playback unavailable. The transcript is below.";
  };
  const seek = (n) => {
    if (Number.isFinite(m.duration)) {
      m.currentTime = Math.max(0, Math.min(m.duration, n));
      show();
    }
  };
  $("play").disabled = true;
  fetch(m.dataset.src, { cache: "force-cache" })
    .then(async (r) => {
      if (!r.ok) throw Error();
      const blob = await r.blob();
      if (!m.isConnected) return;
      m.src = URL.createObjectURL(blob);
      $("play").disabled = false;
    })
    .catch(failure);
  const play = () => m.play().catch(failure);
  m.ontimeupdate = m.onloadedmetadata = show;
  m.onerror = failure;
  m.onplay = () => {
    $("play").textContent = "Pause";
    if (!m.dataset.counted) {
      count("audio", edition.toLowerCase());
      m.dataset.counted = "1";
    }
  };
  m.onpause = () => {
    $("play").textContent = m.ended || !m.currentTime ? "▶ Play" : "Resume";
  };
  m.onended = () => {
    $("play").textContent = "▶ Replay";
  };
  $("play").onclick = () => (m.paused ? play() : m.pause());
  $("stop").onclick = () => {
    m.pause();
    seek(0);
    $("play").textContent = "▶ Play";
  };
  $("speed").onchange = (e) => (m.playbackRate = Number(e.target.value));
  $("seek").oninput = (e) => seek(Number(e.target.value));
  $("backTen").onclick = () => seek(m.currentTime - 10);
  $("aheadTen").onclick = () => seek(m.currentTime + 10);
  if ("mediaSession" in navigator && "MediaMetadata" in window) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: "Today in a Nutshell · " + edition,
      artist: "Local Jagoff News",
      artwork: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }],
    });
    for (const [cmd, handler] of Object.entries({
      play,
      pause: () => m.pause(),
      seekbackward: () => seek(m.currentTime - 10),
      seekforward: () => seek(m.currentTime + 10),
    }))
      try {
        navigator.mediaSession.setActionHandler(cmd, handler);
      } catch {}
  }
}
function endAudio() {
  const m = $("mp3");
  if (m) {
    m.pause();
    if (m.src.startsWith("blob:")) URL.revokeObjectURL(m.src);
  }
  if ("mediaSession" in navigator)
    for (const name of ["play", "pause", "seekbackward", "seekforward"])
      try {
        navigator.mediaSession.setActionHandler(name, null);
      } catch {}
}
