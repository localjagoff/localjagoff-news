"use strict";
const token = location.hash.slice(1);
history.replaceState(null, "", "/");
const $ = (id) => document.getElementById(id),
  p = $("panel"),
  msg = (s) => ($("status").textContent = s);
let state,
  c,
  queue,
  section = "Stories",
  draft = false;
const html = (t) =>
  String(t ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const text = (k, t, v = "", big = false) =>
  "<label>" +
  html(t) +
  (big
    ? '<textarea id="' + k + '">' + html(v) + "</textarea>"
    : '<input id="' + k + '" value="' + html(v) + '">') +
  "</label>";
const check = (k, t, v = false) =>
  '<label><input type="checkbox" id="' +
  k +
  '" ' +
  (v ? "checked" : "") +
  "> " +
  html(t) +
  "</label>";
const val = (k) => $(k).value.trim(),
  checked = (k) => $(k).checked;
const command = (k, t, n = "") =>
  '<button data-do="' + k + '" data-n="' + n + '">' + html(t) + "</button>";
const stamp = () => new Date().toISOString();
const when = (s) =>
  new Date(s).toLocaleString("en-US", { timeZone: "America/New_York" });
const tabs = [
  "Stories",
  "Write",
  "Reactions",
  "LJ Dot",
  "Radio",
  "Sources",
  "Sections & shop",
  "Usage",
  "Review changes",
];
async function api(path, d = {}) {
  const r = await fetch(path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(d),
  });
  const out = await r.json();
  if (!r.ok) throw Error(out.error || "Request rejected");
  return out;
}
function screen(s = section) {
  section = s;
  window.scrollTo(0, 0);
  $("tabs").innerHTML = tabs
    .map(
      (t) =>
        '<button class="' +
        (s === t ? "active" : "") +
        '" data-do="tab" data-n="' +
        t +
        '">' +
        t +
        "</button>",
    )
    .join("");
  const n = state.news;
  const r = state.radio;
  $("balance").textContent = r.offline
    ? "ElevenLabs balance unavailable. Written editions only."
    : (r.warning ? "Low balance · " : "") +
      r.remaining.toLocaleString() +
      " ElevenLabs credits left · Automatic recording off · Chris " +
      (r.retired ? "retired" : "expires Dec 31, 2026");
  if (s === "Radio") {
    p.innerHTML =
      "<h2>Today in a Nutshell · Chris</h2><p>Automatic production is off. Never substitute a voice without Alex’s approval.</p>" +
      (r.offline
        ? ""
        : "<article><strong>" +
          r.available.toLocaleString() +
          " credits available for review</strong><p>Reserve " +
          r.reserve.toLocaleString() +
          " · News cap " +
          r.cap.toLocaleString() +
          " per cycle · Low balance warning below 10,000 · Reset " +
          when(r.reset * 1000) +
          " ET</p><p>At 926 characters per recording, 90 editions would require up to 83,340 credits at one credit per character. Playback uses zero credits.</p></article>") +
      command("balance", "Refresh balance") +
      "<h2>Check a script</h2><p>Checks the archive and budget. This sends no text to ElevenLabs and consumes no credits.</p>" +
      text(
        "day",
        "Pittsburgh date · YYYY-MM-DD",
        new Intl.DateTimeFormat("sv-SE", {
          timeZone: "America/New_York",
        }).format(new Date()),
      ) +
      '<label>Edition<select id="slot"><option>Morning</option><option>Afternoon</option><option>Evening</option></select></label>' +
      text("script", "Spoken copy", "", true) +
      check("significant", "Significant update") +
      check("correct", "Verified factual correction") +
      command("quote", "Check script") +
      '<p role="status" id="estimate"></p><h2>Recordings</h2>' +
      (n.brief.recordings || [])
        .map(
          (a) =>
            "<article>" +
            html(a.date + " · " + a.edition + " · " + a.voice) +
            "<p>" +
            html(a.transcript) +
            '</p><a href="https://news.localjagoff.com' +
            html(a.src) +
            '" target="_blank" rel="noreferrer">Open MP3 ↗</a></article>',
        )
        .join("");
    return;
  }
  if (s === "LJ Dot") {
    p.innerHTML =
      '<h2>Private research inbox</h2><p>Import one JSON file received from Dot through a trusted channel. Treat every item as unverified. Open the original report separately and check the time and context before staging your own copy.</p><label>Submission<input type="file" accept=".json" id="dotfile"></label>' +
      command("import", "Import for private review") +
      state.inbox
        .map(
          (a, i) =>
            "<article><strong>" +
            html(a.type) +
            " · " +
            html(a.source) +
            " · " +
            html(a.date) +
            "</strong><pre>" +
            html(
              [a.story, a.post, a.text, a.commentary]
                .filter(Boolean)
                .join("\n\n"),
            ) +
            "</pre>" +
            (a.type === "reaction"
              ? command("draftReaction", "Review reaction", i)
              : "") +
            "</article>",
        )
        .join("");
    return;
  }
  if (s === "Stories") {
    p.innerHTML =
      "<h2>Current index · " +
      n.stories.length +
      " stories</h2><p>Open the original reporting before making corrections. Stage changes, then use Review changes to publish.</p>" +
      n.stories
        .map(
          (a, i) =>
            "<article><small>" +
            html(a.links.map((l) => l.name).join(" + ") || "Local Jagoff") +
            " · " +
            when(a.date) +
            (a.day ? " · date only" : " ET") +
            (Number.isFinite(a.discoveryMinutes)
              ? " · Discovered " + a.discoveryMinutes + " min after publication"
              : "") +
            "</small><h3>" +
            html(a.title) +
            "</h3>" +
            (a.category === "reactions"
              ? command("tab", "Review reactions", "Reactions")
              : command("edit", "Edit / hide", i)) +
            a.links
              .map(
                (l) =>
                  ' <a target="_blank" rel="noreferrer" href="' +
                  html(l.url) +
                  '">Source ↗</a>',
              )
              .join("") +
            "</article>",
        )
        .join("") +
      "<h2>Previous edits</h2>" +
      Object.keys(c.edits)
        .map(
          (k, i) =>
            "<article>" +
            html(k) +
            " " +
            command("undo", "Remove override", i) +
            "</article>",
        )
        .join("") +
      "<h2>Original posts</h2>" +
      c.posts
        .map(
          (a, i) =>
            "<article>" +
            html(a.title) +
            command("unpublish", "Remove from public index", i) +
            "</article>",
        )
        .join("");
  } else if (s === "Write") editor();
  else if (s === "Reactions") {
    p.innerHTML =
      "<h2>Private reaction queue</h2><p>Only the reviewed public copy and optional public story link are staged for GitHub. Original comments, Facebook links and screenshots stay on this PC.</p>" +
      command("reaction", "New submission") +
      queue
        .map(
          (r, i) =>
            "<article><b>" +
            html(r.status) +
            " · " +
            html(r.source) +
            (/\b(yinz|n'at|dahntahn|jagoff|nebby|redd up|jawn|n'at|yunz|stillers|neb nose)\b/i.test(
              r.reaction,
            )
              ? " · Local slang"
              : "") +
            "</b><p>" +
            html(r.reaction || r.post || "Screenshot") +
            "</p>" +
            command("reaction", "Review", i) +
            "</article>",
        )
        .join("");
  } else if (s === "Sources") {
    p.innerHTML =
      "<h2>Collection</h2>" +
      check("enabled", "Automatic collection", c.enabled) +
      command("toggle", "Stage collection setting") +
      command("add", "Add RSS source") +
      c.sources
        .map((r, i) => {
          let h = n.health[r.id];
          return (
            "<article><h3>" +
            html(r.name) +
            "</h3><small>" +
            html(r.url) +
            "<br>" +
            (h?.success
              ? "Last success " + when(h.success) + " ET"
              : "No successful check") +
            " · " +
            (h?.attempts || 0) +
            " attempts · " +
            (h?.errors || 0) +
            " failures " +
            html(h?.error) +
            (h?.via
              ? " · " + html(h.via) + " · Direct " + html(h.direct)
              : "") +
            (h?.newest
              ? " · Latest publication " + when(h.newest) + " ET"
              : "") +
            "</small>" +
            check("on" + i, "Enabled", r.enabled) +
            text("m" + i, "Minimum minutes between checks", r.minutes) +
            command("source", "Stage setting", i) +
            command("remove", "Remove source", i) +
            "</article>"
          );
        })
        .join("");
  } else if (s === "Sections & shop") {
    p.innerHTML =
      "<h2>Section names</h2>" +
      Object.entries(c.sections)
        .map(([k, v]) => text(k, k, v))
        .join("") +
      "<h2>Store placement</h2>" +
      check("promo", "Show promotion", c.shop.enabled) +
      text("product", "Title", c.shop.title) +
      text("url", "www.localjagoff.com URL", c.shop.url) +
      command("labels", "Stage changes");
  } else if (s === "Usage") {
    p.innerHTML =
      "<h2>Reader events · past 24 hours</h2>" +
      (!Object.keys(state.metrics).length
        ? "<p>No report available. Requires Cloudflare zone read and analytics read access. Counts are estimates.</p>"
        : Object.entries(state.metrics)
            .sort((a, b) => b[1] - a[1])
            .map(
              ([k, v]) =>
                "<p>" +
                html(n.stories.find((x) => k.includes(x.id))?.title || k) +
                " · " +
                html(k) +
                " · " +
                Number(v) +
                "</p>",
            )
            .join("")) +
      "<h2>Collection and delivery</h2><article>Latest index " +
      when(n.updated) +
      " ET · " +
      new Blob([JSON.stringify(n)]).size +
      " bytes<br>" +
      Object.values(n.health)
        .reduce((v, h) => v + (h.bytes || 0), 0)
        .toLocaleString() +
      " source bytes across last payloads<br>Cloudflare · 5 minute schedule · " +
      Number(n.scheduledRuns || 0) +
      " scheduled updates · Last trigger " +
      html(n.lastTrigger || "GitHub backup") +
      "</article><h3>GitHub backup runs</h3>" +
      state.runs
        .map(
          (r) =>
            "<p>" +
            when(r.time) +
            " ET · " +
            html(r.event) +
            " · " +
            html(r.status) +
            "</p>",
        )
        .join("") +
      '<a href="https://github.com/localjagoff/localjagoff-news/actions" target="_blank" rel="noreferrer">GitHub Actions ↗</a> · <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare analytics ↗</a>';
  } else {
    p.innerHTML =
      "<h2>Review public changes</h2><p>Everything below will be public in Git history, including deleted items in prior versions. Never add personal information, credentials or unredacted comments.</p><article><pre>" +
      html(JSON.stringify(c, null, 2)) +
      "</pre></article>" +
      check(
        "review",
        "I reviewed all public copy, safety, rights, source links and dates.",
      ) +
      '<button class="gold" data-do="publish">Publish approved changes</button>';
  }
}
function editor(i) {
  let a = i === undefined ? {} : state.news.stories[i],
    key = a.links?.[0]?.source ? a.links[0].url : a.id;
  a = { ...a, ...c.edits[key] };
  p.innerHTML =
    "<h2>" +
    (key ? "Edit story" : "Original reporting") +
    "</h2>" +
    text("title", "Headline", a.title) +
    text("summary", "Two or three sentences for the card", a.summary, true) +
    text(
      "body",
      "Verified details, with a blank line between paragraphs",
      (a.body || []).join("\n\n"),
      true,
    ) +
    '<label>Section<select id="category">' +
    Object.entries(c.sections)
      .filter(
        ([k]) =>
          !["weather", "brief", "breaking", "reactions"].includes(k) ||
          k === a.category,
      )
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (a.category === k ? "selected" : "") +
          ">" +
          html(v) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    text(
      "commentary",
      "Approved commentary only. Keep emergencies and victims out.",
      a.commentary,
      true,
    ) +
    (key
      ? text("correction", "Correction note", a.correction) +
        check("hidden", "Hide this story", a.hidden)
      : text("link", "Optional original source URL") +
        text("sourceName", "Source name")) +
    check("pin", "Pin to front page", a.pin) +
    check(
      "breaking",
      "Verified breaking story for first hour after publication",
      a.breaking,
    ) +
    text(
      "until",
      "Optional expiry with offset, e.g. 2027-01-01T10:00:00-05:00",
      a.until,
    ) +
    check("safe", "I verified accuracy and approved any humor.") +
    command("stage", "Stage story", i ?? "");
}
function reaction(i, fromDot) {
  const r = fromDot || queue[i] || {};
  p.innerHTML =
    "<h2>Private submission</h2>" +
    text(
      "story",
      "Original news article URL (optional, public if approved)",
      r.story,
    ) +
    text("post", "Private Facebook post URL", r.post) +
    text("reaction", "Private original comment", r.reaction, true) +
    text("source", "Private source", r.source || "Facebook") +
    text("date", "Original date", r.date || new Date().toLocaleDateString()) +
    text("joke", "Private suggested commentary", r.joke, true) +
    '<label>Private screenshot, up to 4 MB<input id="file" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
    (r.shot
      ? '<img alt="Private screenshot" src="' + html(r.shot) + '">'
      : "") +
    "<h2>Publication copy</h2>" +
    '<label>Feature<select id="feature">' +
    state.features
      .map(
        (v) =>
          "<option " +
          (r.feature === v ? "selected" : "") +
          ">" +
          html(v) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    text(
      "public",
      "Anonymous reaction, paraphrased and cleared for publication",
      r.public,
      true,
    ) +
    text("caption", "Approved commentary", r.caption) +
    check(
      "review",
      "I removed names and identifiers, checked rights, and ruled out sensitive, threatening or defamatory material.",
    ) +
    ["Pending", "Rejected", "Approved"]
      .map((k) =>
        command(
          k,
          k === "Approved" ? "Approve and stage" : "Save as " + k,
          i ?? "",
        ),
      )
      .join("");
}
function stage(s = "Stories") {
  draft = true;
  msg("Changes staged in this session. Review changes to publish.");
  screen(s);
}
async function act(k, i) {
  if (k === "balance") {
    state.radio = await api("/budget");
    screen("Radio");
  }
  if (k === "quote") {
    const q = await api("/quote", {
      date: val("day"),
      edition: val("slot"),
      transcript: val("script"),
      significant: checked("significant"),
      correction: checked("correct"),
    });
    state.radio = q.radio;
    const help = {
      reuse: "Reuse the archived MP3.",
      review: "Review whether this edition has materially changed.",
      text: "Written edition only. The voice or budget is unavailable.",
      "manual review":
        "Within the current planning limit. Producer review required.",
    };
    $("estimate").textContent =
      help[q.result] +
      " Estimated " +
      q.estimate +
      " credits for a fresh recording · " +
      q.radio.available +
      " available under safeguards.";
  }
  if (k === "import") {
    const f = $("dotfile").files[0];
    if (!f || f.size > 50000) throw Error("Choose a JSON file up to 50 KB.");
    state.inbox = (await api("/dot", JSON.parse(await f.text()))).inbox;
    screen("LJ Dot");
  }
  if (k === "draftReaction") {
    const d = state.inbox[i];
    reaction("", { ...d, reaction: d.text, joke: d.commentary });
  }
  if (k === "tab") screen(i);
  if (k === "edit") editor(i);
  if (k === "undo") {
    delete c.edits[Object.keys(c.edits)[i]];
    stage();
  }
  if (k === "unpublish") {
    c.posts.splice(+i, 1);
    stage();
  }
  if (k === "stage") {
    if (!checked("safe") || !val("title"))
      throw Error("Review the story and include a headline.");
    const info = {
      title: val("title"),
      summary: val("summary"),
      body: val("body")
        .split(/\n\s*\n/)
        .map((x) => x.trim())
        .filter(Boolean),
      category: val("category"),
      commentary: val("commentary"),
      pin: checked("pin"),
      breaking: checked("breaking"),
    };
    if (val("until")) info.until = new Date(val("until")).toISOString();
    if (i !== "") {
      let a = state.news.stories[i];
      c.edits[a.links[0]?.source ? a.links[0].url : a.id] = {
        ...info,
        hidden: checked("hidden"),
        correction: val("correction"),
      };
    } else {
      const date = stamp();
      c.posts.unshift({
        ...info,
        id: id(),
        date,
        links: val("link")
          ? [{ name: val("sourceName") || "Source", url: val("link"), date }]
          : [],
      });
    }
    stage("Review changes");
  }
  if (k === "reaction") reaction(i);
  if (["Pending", "Rejected", "Approved"].includes(k)) {
    const old = queue[i] || {},
      r = { id: old.id || id(), status: k, shot: old.shot || "" };
    for (const key of [
      "story",
      "post",
      "reaction",
      "source",
      "date",
      "joke",
      "public",
      "caption",
      "feature",
    ])
      r[key] = val(key);
    if (k === "Approved" && (!checked("review") || !r.public))
      throw Error("Review the public version first.");
    const f = $("file").files[0];
    if (f) {
      if (f.size > 4e6) throw Error("Choose an image under 4 MB.");
      r.shot = await new Promise((ok, fail) => {
        const reader = new FileReader();
        reader.onload = () => ok(reader.result);
        reader.onerror = fail;
        reader.readAsDataURL(f);
      });
    }
    queue = (await api("/queue", r)).queue;
    if (k === "Approved") {
      const date = stamp();
      c.posts = c.posts.filter((a) => a.id !== r.id);
      c.posts.unshift({
        id: r.id,
        date,
        category: "reactions",
        feature: r.feature,
        title: r.public.length > 95 ? r.public.slice(0, 92) + "…" : r.public,
        summary: r.public.length > 95 ? r.public : "",
        commentary: r.caption,
        links: r.story ? [{ name: "Original story", url: r.story, date }] : [],
      });
      stage("Review changes");
    } else {
      const before = c.posts.length;
      c.posts = c.posts.filter((a) => a.id !== r.id);
      if (before !== c.posts.length) stage("Review changes");
      else {
        screen("Reactions");
        msg("Private submission saved.");
      }
    }
  }
  if (k === "toggle") {
    c.enabled = checked("enabled");
    stage("Sources");
  }
  if (k === "source") {
    const minutes = Number(val("m" + i));
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440)
      throw Error("Use 5–1440 minutes.");
    Object.assign(c.sources[i], { minutes, enabled: checked("on" + i) });
    stage("Sources");
  }
  if (k === "remove") {
    c.sources.splice(+i, 1);
    stage("Sources");
  }
  if (k === "add")
    p.innerHTML =
      text("name", "Source name") +
      text("url", "Public HTTPS RSS URL, no credentials") +
      check(
        "rights",
        "I verified permission to syndicate headlines. Only same-host article links are accepted.",
      ) +
      command("new", "Stage new source");
  if (k === "new") {
    if (
      !checked("rights") ||
      !val("name") ||
      !val("url").startsWith("https://")
    )
      throw Error("Check source and permission.");
    c.sources.push({
      id: id(),
      name: val("name"),
      url: val("url"),
      enabled: true,
      minutes: 60,
      kind: "rss",
    });
    stage("Sources");
  }
  if (k === "labels") {
    for (const key in c.sections) c.sections[key] = val(key) || c.sections[key];
    c.shop = {
      title: val("product"),
      url: val("url"),
      enabled: checked("promo"),
    };
    stage("Review changes");
  }
  if (k === "publish") {
    if (!checked("review") || !draft)
      throw Error("Stage and review changes first.");
    const result = await api("/publish", {
      settings: c,
      sha: state.sha,
      reviewed: true,
    });
    state.sha = result.sha;
    draft = false;
    msg(
      "Published commit " +
        result.commit.slice(0, 10) +
        ". Wait for the index to refresh before reopening the desk.",
    );
    p.innerHTML = "";
  }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  try {
    if (b.id === "close") {
      if (draft && !confirm("Discard staged changes?")) return;
      await api("/close");
      draft = false;
      document.body.textContent = "Session closed.";
      return;
    }
    b.disabled = true;
    await act(b.dataset.do, b.dataset.n);
  } catch (e) {
    msg(e.message);
  } finally {
    b.disabled = false;
  }
});
window.addEventListener("beforeunload", (e) => {
  if (draft) {
    e.preventDefault();
    e.returnValue = true;
  }
});
api("/state")
  .then((s) => {
    state = s;
    c = s.settings;
    queue = s.queue;
    msg("Verified owner · Private session ends in one hour.");
    screen();
  })
  .catch((e) => msg(e.message));
