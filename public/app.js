"use strict";
const $ = (id) => document.getElementById(id),
  api = "https://localjagoff.github.io/localjagoff-news/",
  store = "https://www.localjagoff.com/",
  nws = "https://forecast.weather.gov/MapClick.php?lat=40.4406&lon=-79.9959";
const paths = {
  save: "M5 3h14v18l-7-5-7 5z",
  moon: "M20 15a9 9 0 0 1-11-11A9 9 0 1 0 20 15Z",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  share: "M12 16V2m-5 5 5-5 5 5M6 10H3v11h18V10h-3",
  cloud: "M6 19a5 5 0 0 1 0-10 6 6 0 0 1 12 1 4.5 4.5 0 0 1 0 9Z",
  sun: "M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  audio:
    "M3 15v-3a9 9 0 0 1 18 0v3M3 13h4v8H5a2 2 0 0 1-2-2zm18 0h-4v8h2a2 2 0 0 0 2-2z",
  play: "M6 3v18l14-9z",
};
const ico = (k) =>
  '<svg viewBox="0 0 24 24" fill="' +
  (k === "play" ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[k] +
  '"/></svg>';
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const safe = (s) => (/^https:\/\/[^\s]+$/.test(s) ? esc(s) : "#about");
const fmt = (d, opt) =>
    new Date(d).toLocaleString("en-US", {
      timeZone: "America/New_York",
      ...opt,
    }),
  time = (d) => fmt(d, { hour: "numeric", minute: "2-digit" }),
  date = (d) => fmt(d, { month: "short", day: "numeric" }),
  now = () => Date.now(),
  age = (d) => (now() - Date.parse(d)) / 60000;
const get = (k, alt) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? alt;
  } catch {
    return alt;
  }
};
function set(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}
const toast = (s) => {
  $("toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").textContent = ""), 3800);
};
let data,
  stories = [],
  labels = {},
  timer,
  saved = get("lj-saved", {}),
  fallback = false,
  edition,
  offline = false;
const route = () =>
    location.hash === "#content"
      ? location.pathname.startsWith("/story/")
        ? location.pathname.slice(1)
        : "home"
      : location.hash.slice(1) ||
        (location.pathname.startsWith("/story/")
          ? location.pathname.slice(1)
          : "home"),
  live = (a) => Date.parse(a.expires) > now(),
  byId = (id) => stories.find((a) => a.id === id) || saved[id];
const link = (k, t) =>
  '<a href="#' +
  k +
  '" class="' +
  (route() === k ? "active" : "") +
  '">' +
  esc(t || labels[k]) +
  "</a>";
const go = (a, t) =>
  '<a href="/story/' + a.id + '">' + esc(t || a.title) + "</a>";
const button = (k, t) => '<a class="button" href="#' + k + '">' + t + "</a>";
const title = (k, t) =>
  '<div class="headline"><h2>' +
  esc(t || labels[k]) +
  "</h2>" +
  link(k, "View all →") +
  "</div>";
const source = (a) =>
  a.category === "reactions"
    ? "Anonymous reaction"
    : a.links.map((l) => l.name).join(" + ") || "Local Jagoff";
function when(a) {
  return (
    '<time datetime="' +
    esc(a.date) +
    '">' +
    (a.day
      ? date(a.date)
      : date(a.date) === date(now())
        ? time(a.date)
        : date(a.date) + " · " + time(a.date)) +
    "</time>"
  );
}
const credit = (a) =>
  '<div class="credit">' +
  esc(a.links[0]?.by ? "By " + a.links[0].by + " · " + source(a) : source(a)) +
  " · " +
  when(a) +
  (a.updated ? " · Updated " + date(a.updated) + " " + time(a.updated) : "") +
  "</div>";
function actions(a, share = true) {
  return (
    '<div class="actions"><button data-save="' +
    a.id +
    '" aria-label="' +
    (saved[a.id] ? "Unsave" : "Save") +
    ' story" aria-pressed="' +
    !!saved[a.id] +
    '">' +
    ico("save") +
    "</button>" +
    (share
      ? '<button data-share="' +
        a.id +
        '" aria-label="Share story">' +
        ico("share") +
        "</button>"
      : "") +
    "</div>"
  );
}

const photo = (a) =>
  a.photo ||
  (/Allegheny Passage/i.test(a.title) && [
    "trail.jpg",
    "Great Allegheny Passage at Ohiopyle State Park",
  ]) ||
  (/steelers?|McCarthy|Allar/i.test(a.title)
    ? ["sports.jpg", "Acrisure Stadium"]
    : a.category === "traffic"
      ? ["road.jpg", "Rachel Carson Bridge"]
      : a.category === "sports"
        ? ["bridge.webp", "Roberto Clemente Bridge"]
        : a.category === "around"
          ? ["street.jpg", "Penn Avenue"]
          : ["city.webp", "Pittsburgh skyline"]);
const imageFor = (a, large = false) => {
  const [file, caption] = photo(a);
  const path = /^[a-z]+\.(webp|jpg)$/.test(file) ? file : "city.webp";
  return (
    '<img src="/' +
    path +
    '" class="' +
    (large ? "feature" : "thumb") +
    '" alt="File photo · ' +
    esc(caption) +
    '" ' +
    (large ? "" : 'loading="lazy"') +
    ' decoding="async">'
  );
};
const line = (a) =>
  '<article class="line"><div class="copy">' +
  credit(a) +
  "<h3>" +
  go(a) +
  "</h3>" +
  (a.summary ? '<p class="deckline">' + esc(a.summary) + "</p>" : "") +
  '</div><a class="thumbLink" tabindex="-1" aria-hidden="true" href="/story/' +
  a.id +
  '">' +
  imageFor(a) +
  "</a>" +
  actions(a, true) +
  "</article>";
const lines = (arr, full = false) => arr.map((a) => line(a, full)).join("");
function weather() {
  const w = data.weather.obs,
    valid = w && age(w.date) < 120,
    symbol =
      w && /clear|fair|sunny/i.test(w.text)
        ? +fmt(now(), { hour: "numeric", hourCycle: "h23" }) >= 18 ||
          +fmt(now(), { hour: "numeric", hourCycle: "h23" }) < 7
          ? "moon"
          : "sun"
        : "cloud";
  $("wx").innerHTML = valid
    ? ico(symbol) +
      "<strong>" +
      w.f +
      "°F</strong><span><b>Pittsburgh, PA</b> " +
      esc(w.text) +
      "</span>"
    : ico("cloud") + "Weather N’at";
  let out =
    "<p>" +
    (valid
      ? "<b>" +
        w.f +
        "°F · " +
        esc(w.text) +
        "</b><br>Allegheny County Airport, " +
        time(w.date) +
        " ET"
      : "Current observation unavailable.") +
    "</p>";
  out += (data.weather.forecast || [])
    .filter((p) => age(p.endTime) < 0)
    .map(
      (p) =>
        '<div class="forecast"><strong>' +
        esc(p.name) +
        "</strong>" +
        esc(p.shortForecast) +
        "<b>" +
        p.temperature +
        "°" +
        esc(p.temperatureUnit) +
        "</b></div>",
    )
    .join("");
  return (
    out +
    '<p><a href="' +
    nws +
    '">National Weather Service forecast &amp; warnings ↗</a></p>'
  );
}
async function updateWarnings() {
  if (
    !data?.health.alert ||
    data.paused ||
    age(data.health.alert.success) < 5 ||
    !navigator.onLine
  )
    return;
  try {
    const r = await fetch(
      "https://api.weather.gov/alerts/active?point=40.4406,-79.9959",
      { signal: AbortSignal.timeout(6500) },
    );
    if (!r.ok) return;
    const obj = await r.json();
    if (!Array.isArray(obj.features)) return;
    data.weather.alert = obj.features
      .map((x) => x.properties)
      .filter(
        (x) =>
          x.status === "Actual" &&
          x.messageType !== "Cancel" &&
          age(x.expires) < 0,
      )
      .map((x) => ({ title: x.event, end: x.expires }));
    data.health.alert.success = new Date().toISOString();
    alerts();
  } catch {}
}
function alerts() {
  const fresh = age(data.health.alert?.success) < 15 && !data.paused;
  const active = fresh
    ? (data.weather.alert || []).filter((x) => age(x.end) < 0)
    : [];
  const stale = age(data.updated) > 12 || offline || data.paused || fallback;
  const edition = data.health.local;
  $("notice").innerHTML =
    (stale
      ? '<div class="warn">' +
        (data.paused ? "Collection paused." : "Showing cached news.") +
        " Last collection " +
        date(data.updated) +
        " at " +
        time(data.updated) +
        " ET. Check original sources for changes.</div>"
      : "") +
    (edition && (!edition.success || age(edition.success) > 20)
      ? '<div class="warn">WTAE links ' +
        (edition.success
          ? "last checked " +
            date(edition.success) +
            " at " +
            time(edition.success) +
            " ET"
          : "are delayed") +
        '. <a href="#about">Source status</a></div>'
      : "") +
    (!fresh
      ? '<div class="warn">Alert feed delayed. <a href="' +
        nws +
        '">Check NWS warnings ↗</a></div>'
      : "") +
    active
      .map(
        (x) =>
          '<a class="urgent" href="' +
          nws +
          '">NWS · ' +
          esc(x.title) +
          " · Until " +
          time(x.end) +
          " ET ↗</a>",
      )
      .join("") +
    stories
      .filter((a) => a.breaking && age(a.date) < 60 && !stale)
      .map(
        (a) =>
          '<a class="urgent" href="/story/' +
          a.id +
          '">' +
          esc(labels.breaking) +
          " · " +
          esc(a.title) +
          "</a>",
      )
      .join("");
}
function home() {
  const [a, ...rest] = stories;
  const hero = a
    ? '<article class="lead lead-' +
      esc(photo(a)[0].split(".")[0]) +
      '"><span class="kicker">Top story</span><span class="tag">' +
      esc(labels[a.category]) +
      "</span><h1>" +
      go(a) +
      "</h1>" +
      (a.summary
        ? "<p>" +
          esc(
            a.summary.length > 210 ? a.summary.slice(0, 207) + "…" : a.summary,
          ) +
          "</p>"
        : "") +
      '<div class="credit">' +
      esc(
        a.links[0]?.by ? "By " + a.links[0].by + " · " + source(a) : source(a),
      ) +
      " · " +
      when(a) +
      (a.updated
        ? " · Updated " + date(a.updated) + " " + time(a.updated)
        : "") +
      actions(a) +
      "</div></article>"
    : "<p>No current headlines. Check back after the next collection.</p>";
  const brief =
    '<section class="listen">' +
    ico("audio") +
    "<div><strong>" +
    esc(labels.brief) +
    "</strong><small>" +
    esc(data.brief.edition) +
    ' briefing · Read or listen</small></div><div class="wave"></div>' +
    button("brief", ico("play") + " Briefings") +
    "</section>";
  const h =
    '<div class="grid">' +
    hero +
    '<aside class="rail">' +
    title("latest", "The latest") +
    lines(rest.slice(0, 3)) +
    "</aside></div>" +
    brief;
  const cols = [
    "sports",
    "around",
    "traffic",
    "events",
    "reactions",
    "jagoff",
    "odd",
  ]
    .map((k) => {
      const list = stories.filter((a) => a.category === k).slice(0, 3);
      return list.length
        ? "<section>" + title(k) + lines(list) + "</section>"
        : "";
    })
    .join("");
  const popular = (data.trending || []).map(byId).filter((a) => a && live(a));
  const shop = data.shop;
  return (
    h +
    (popular.length
      ? '<section><h2 class="subhead">Trending today · Story opens</h2>' +
        lines(popular) +
        "</section>"
      : "") +
    '<div class="columns">' +
    cols +
    "<section>" +
    title("weather") +
    weather() +
    "</section></div>" +
    (shop.enabled
      ? '<aside class="promo">' +
        (shop.url === store + "product/475474242"
          ? '<img loading="lazy" src="/hoodie.webp" alt="Black Local Jagoff crown hoodie">'
          : "") +
        '<div><span class="label">From the shop</span><strong>' +
        esc(shop.title) +
        '</strong></div><a class="button" href="' +
        safe(shop.url) +
        '">Shop Local Jagoff ↗</a></aside>'
      : "")
  );
}
function article(a) {
  if (!a)
    return (
      "<p>This story has left the live index. " +
      link("latest", "See current headlines →") +
      "</p>"
    );
  document.title = a.title + " | Local Jagoff News";
  const related = stories
    .filter((b) => b.id !== a.id && a.category === b.category)
    .slice(0, 4);
  return (
    '<div class="tag">' +
    link(a.category) +
    "</div><h1>" +
    esc(a.title) +
    "</h1>" +
    "<figure>" +
    imageFor(a, true) +
    "<figcaption>File photo · " +
    esc(photo(a)[1]) +
    " · " +
    (photo(a)[0] === "trail.jpg"
      ? '<a href="https://commons.wikimedia.org/wiki/File:Entering_Ohiopyle_State_Park_boundary_(50045729842).jpg">daveynin</a>, <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>, resized and cropped'
      : "Cbaile19, CC0") +
    "</figcaption></figure>" +
    credit(a) +
    actions(a) +
    (live(a)
      ? ""
      : '<p class="warn">Saved archive. Information may have changed.</p>') +
    (a.feature ? '<span class="tag">' + esc(a.feature) + "</span>" : "") +
    (a.summary ? "<p>" + esc(a.summary) + "</p>" : "") +
    (a.body || []).map((p) => "<p>" + esc(p) + "</p>").join("") +
    (a.category === "traffic" ? traffic : "") +
    (a.correction
      ? "<p><b>Correction</b> · " + esc(a.correction) + "</p>"
      : "") +
    (a.commentary
      ? '<p class="editorial"><b>Jagoff commentary</b>' +
        esc(a.commentary) +
        "</p>"
      : "") +
    a.links
      .map(
        (l) =>
          '<a class="button gold" rel="noopener" href="' +
          safe(l.url) +
          '">Read at ' +
          esc(l.name) +
          ' ↗</a><div class="credit">' +
          (l.by ? "By " + esc(l.by) + " · " : "") +
          when(l) +
          "</div>",
      )
      .join("") +
    (related.length ? title(a.category, "More coverage") + lines(related) : "")
  );
}
const empty = {
  reactions:
    "No approved reactions yet. Names and screenshots stay off the front page.",
  jagoff: "The crown stays in the drawer until the editor calls it.",
  odd: "Nothing filed under “you gotta be kidding me” just yet.",
  saved: "Tap the bookmark on any story to keep a copy on this device.",
  traffic: "No recent road headlines. This does not mean the roads are clear.",
};
const intros = {
  sports: "Your Black & Gold update, assuming Sunday wasn’t enough.",
  events: "Make plans now. Argue about where to park later.",
  around: "Openings, closings, and what’s going on down the street.",
  reactions: "The comments section, with the names left aht.",
  odd: "Only in the Burgh. At least we hope so.",
  jagoff: "One crown. Plenty of competition.",
};
const traffic =
  '<p>Road headlines can lag behind conditions. <a href="https://www.511pa.com/">Check 511PA for live closures and delays ↗</a></p>';
function section(k) {
  if (k.startsWith("story/")) return article(byId(k.slice(6)));
  if (k === "brief") return briefing();
  if (k === "reactions") {
    const topics = [
      "Comment of the Day",
      "Jagoff of the Day",
      "Facebook University",
      "Armchair Coaches",
      "Yinz Actually Said That?",
      "Meanwhile, in Pittsburgh",
    ];
    return (
      "<h1>" +
      esc(labels.reactions) +
      '</h1><p>Real reactions, reviewed by the desk. We keep the names out and the context in.</p><select id="featureFilter" aria-label="Feature"><option value="">All features</option>' +
      topics.map((t) => "<option>" + esc(t) + "</option>").join("") +
      '</select><div id="reactionList">' +
      (lines(
        stories.filter((a) => ["reactions", "jagoff"].includes(a.category)),
      ) || '<p class="message">' + esc(empty.reactions) + "</p>") +
      "</div>"
    );
  }
  if (k === "about")
    return (
      '<h1>About the roundup</h1><p>Local Jagoff gathers public Pittsburgh headlines and links to the people who reported them. Follow the source for the full story and any corrections. File photos show local landmarks for context.</p><p>Humor and reader reactions need editorial approval. For corrections, contact <a href="mailto:hello@localjagoff.com">Local Jagoff</a>.</p><p>Bookmarks and preferences stay in this browser. Cloudflare serves the site and its five-minute news index. GitHub Pages provides backup data. When alert checks run late, your browser asks weather.gov for Pittsburgh alerts directly. These providers receive standard web requests. We count visits, section and story views, completed share actions, audio starts and shop clicks using static requests. Trending uses daily counts of browser-initiated article opens. It excludes known bots and stores no reader identifier. Only the last visit date stays on this device to estimate returning browsers. No unique reader ID, search text or referral URL is sent. Global Privacy Control or Do Not Track turns these counts off.</p><p>To install, choose Add to Home Screen in your browser’s share or menu options.</p><p>Trail photo by <a href="https://commons.wikimedia.org/wiki/File:Entering_Ohiopyle_State_Park_boundary_(50045729842).jpg">daveynin</a>, <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>, resized and cropped. City photography by <a href="https://commons.wikimedia.org/wiki/File:Pittsburgh_Skyline_from_Mount_Washington,_2015-09-30,_01_nr.jpg">Cbaile19, CC0</a>.</p><h2>Last successful checks</h2>' +
      Object.entries(data.health)
        .map(
          ([i, h]) =>
            '<div class="forecast">' +
            esc(h.name || i) +
            " · " +
            (h.success
              ? date(h.success) + " " + time(h.success)
              : "Unavailable") +
            (h.error ? " · Retrying · " + esc(h.error) : "") +
            (h.newest
              ? " · Latest item " +
                date(h.newest) +
                (h.items ? " · " + h.items + " recent" : "")
              : "") +
            "</div>",
        )
        .join("")
    );
  if (k === "weather") return "<h1>" + esc(labels[k]) + "</h1>" + weather();
  if (k === "search")
    return (
      '<h1>Search headlines</h1><div class="flex"><input id="q" type="search" placeholder="Search stories or sources" aria-label="Search stories or sources"><select id="cat" aria-label="Category"><option value="">All sections</option>' +
      [
        "latest",
        "sports",
        "events",
        "traffic",
        "around",
        "reactions",
        "odd",
        "jagoff",
      ]
        .map((i) => '<option value="' + i + '">' + esc(labels[i]) + "</option>")
        .join("") +
      '</select></div><div id="results">' +
      lines(stories, true) +
      "</div>"
    );
  const filtered =
    k === "saved"
      ? Object.values(saved).reverse()
      : k === "latest"
        ? stories
        : k === "breaking"
          ? stories.filter((a) => a.breaking && age(a.date) < 60)
          : stories.filter((a) => a.category === k);
  return (
    "<h1>" +
    esc(k === "saved" ? "Saved stories" : labels[k] || "News") +
    "</h1>" +
    (k === "traffic"
      ? traffic
      : intros[k]
        ? '<p class="note">' + esc(intros[k]) + "</p>"
        : "") +
    (lines(filtered, true) ||
      '<p class="message">' +
        esc(empty[k] || "No current stories in this section.") +
        "</p>")
  );
}
function render() {
  if (!data) return;
  const k = route();
  labels = data.sections;
  stories = data.stories.filter(live);
  edition = edition || data.brief.edition;
  document.title = labels[k]
    ? labels[k] + " | Local Jagoff News"
    : "Local Jagoff News | Pittsburgh headlines, sports & weather";
  $("today").textContent = fmt(now(), {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  $("asof").textContent =
    "Index checked " +
    (date(data.updated) === date(now()) ? "" : date(data.updated) + " ") +
    time(data.updated) +
    " ET";
  $("links").innerHTML =
    link("home", "Home") +
    ["latest", "sports", "weather", "traffic", "around", "events"]
      .map((i) => link(i))
      .join("");
  $("menu").innerHTML =
    Object.keys(labels)
      .map((i) => link(i))
      .join("") + link("about", "About & sources");
  weather();
  alerts();
  $("content").innerHTML =
    k === "home"
      ? home()
      : '<div class="detail">' +
        link("home", "← Front page") +
        section(k) +
        "</div>";
  if (k === "search") {
    $("q").oninput = $("cat").onchange = () => {
      $("results").innerHTML =
        lines(
          stories.filter(
            (a) =>
              (!$("cat").value || $("cat").value === a.category) &&
              (a.title + " " + source(a) + " " + (a.summary || ""))
                .toLowerCase()
                .includes($("q").value.toLowerCase().trim()),
          ),
          true,
        ) || "<p>No matching stories.</p>";
    };
    $("q").focus();
  }
  if (k === "brief" && $("edition")) initPlayer();
  if (k === "home" && stories[0]) {
    const pic = photo(stories[0])[0];
    if (/^[a-z]+\.(jpg|webp)$/.test(pic)) {
      const lead = document.querySelector(".lead");
      lead.classList.add("lead-" + pic.split(".")[0]);
    }
  }
  if (k === "reactions")
    $("featureFilter").onchange = () => {
      const v = $("featureFilter").value;
      const matches = stories.filter(
        (a) =>
          (a.category === "reactions" || a.category === "jagoff") &&
          (!v ||
            a.feature === v ||
            (a.category === "jagoff" && v === "Jagoff of the Day")),
      );
      $("reactionList").innerHTML =
        lines(matches) ||
        '<p class="message">No approved entries for this feature yet.</p>';
    };
}
function count(event, detail = "") {
  if (
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === "1" ||
    location.hostname !== "news.localjagoff.com"
  )
    return;
  const key = event + (detail ? "-" + detail : "");
  if (!/^[a-z0-9-]{1,60}$/.test(key)) return;
  fetch("/count.txt?e=" + key, {
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => {});
}
function countOpen() {
  const key = route(),
    a = key.startsWith("story/") ? byId(key.slice(6)) : null;
  if (a) count("story", a.id + "-" + a.category);
  else if (key === "home" || Object.hasOwn(labels, key)) count("section", key);
}
function visit() {
  if (
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === "1" ||
    location.hostname !== "news.localjagoff.com"
  )
    return;
  const day = fmt(now(), { year: "numeric", month: "2-digit", day: "2-digit" }),
    last = get("lj-last-day", null);
  const ref = document.referrer ? new URL(document.referrer).hostname : "";
  const via = !ref
    ? "direct"
    : /(facebook|instagram|tiktok|reddit|x\.com)/.test(ref)
      ? "social"
      : /(google|bing|duckduckgo|yahoo)/.test(ref)
        ? "search"
        : ref.endsWith(".localjagoff.com")
          ? "jagoff"
          : "other";
  if (day !== last) {
    count("daily", last ? "return" : "first");
    set("lj-last-day", day);
  }
  count("visit", via);
}
function menu(show) {
  $("menu").hidden = !show;
  $("more").setAttribute("aria-expanded", String(show));
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("a")?.hostname === "www.localjagoff.com") count("shop");
  const nav = e.target.closest('a[href^="#"]');
  if (
    nav &&
    location.pathname.startsWith("/story/") &&
    nav.hash !== "#content"
  ) {
    e.preventDefault();
    location.assign("/" + nav.hash);
    return;
  }
  const b = e.target.closest("button");
  menu(b?.id === "more" && $("menu").hidden);
  if (!b) return;
  if (b.id === "theme") {
    const dark = document.body.classList.toggle("dark");
    set("lj-dark", dark);
    b.innerHTML = ico(dark ? "sun" : "moon");
  }
  if (b.dataset.save) {
    const id = b.dataset.save;
    if (saved[id]) delete saved[id];
    else saved[id] = byId(id);
    const ok = set("lj-saved", saved);
    toast(
      ok
        ? saved[id]
          ? "Saved on this device"
          : "Bookmark removed"
        : "Storage unavailable. Saved for this tab only.",
    );
    if (route() === "saved") render();
    else
      document.querySelectorAll('[data-save="' + id + '"]').forEach((el) => {
        el.setAttribute("aria-pressed", String(!!saved[id]));
        el.setAttribute(
          "aria-label",
          saved[id] ? "Unsave story" : "Save story",
        );
      });
  }
  if (b.dataset.share) {
    const a = byId(b.dataset.share),
      url = location.origin + "/story/" + a.id;
    try {
      if (navigator.share) await navigator.share({ title: a.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Story link copied");
      }
      count("share", a.id);
    } catch (e) {
      if (e.name !== "AbortError") prompt("Copy story link", url);
    }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});
window.addEventListener("hashchange", () => {
  endAudio();
  selectedRecording = null;
  edition = null;
  render();
  countOpen();
  scrollTo(0, 0);
  if (route() !== "search") $("content").focus({ preventScroll: true });
});
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = ico(el.dataset.icon)));
if (get("lj-dark", false)) {
  document.body.classList.add("dark");
  $("theme").innerHTML = ico("sun");
}
async function refresh() {
  try {
    let d;
    try {
      const r = await fetch("/api/news.json", {
        cache: "no-cache",
        signal: AbortSignal.timeout(6500),
      });
      if (!r.ok) throw Error();
      d = await r.json();
      fallback = false;
      if (age(d.updated) > 12) throw Error();
    } catch {
      fallback = true;
      const r = await fetch(
        api + "news.json?window=" + Math.floor(now() / 300000),
        { cache: "no-cache", signal: AbortSignal.timeout(6500) },
      );
      if (r.ok) {
        const backup = await r.json();
        if (!d || Date.parse(backup.updated) > Date.parse(d.updated))
          d = backup;
      }
    }
    if (!Array.isArray(d.stories) || !d.health) throw Error();
    if (!data || Date.parse(d.updated) >= Date.parse(data.updated)) {
      if (
        age(data?.health?.alert?.success) < 5 &&
        d.health.alert &&
        age(d.health.alert.success) > 5
      ) {
        d.weather.alert = data.weather.alert || [];
        d.health.alert.success = data.health.alert.success;
      }
      if (d.brief?.recordings?.length) archive = d.brief.recordings;
      data = d;
      set("lj-index", d);
      for (const a of d.stories) if (saved[a.id]) saved[a.id] = a;
      if (Object.keys(saved).length) set("lj-saved", saved);
    }
    offline = false;
  } catch {
    offline = true;
    if (!data)
      try {
        data = await (await fetch("/snapshot.json")).json();
      } catch {}
  }
  if (!data) {
    $("content").innerHTML =
      "<p>News unavailable. Please reconnect and reload.</p>";
    return;
  }
  if (
    !$("mp3") &&
    (!document.querySelector("main h1") ||
      !["search", "brief"].includes(route()) ||
      (route() === "brief" && !$("mp3")))
  )
    render();
  else alerts();
  updateWarnings();
}
let lastOpen = now();
fetch("/audio/editions.json", { cache: "no-cache" })
  .then((r) => r.json())
  .then((rows) => {
    archive = rows;
    if (data && route() === "brief" && !$("mp3")) render();
  })
  .catch(() => {});
data = get("lj-index", null);
if (data && !location.pathname.startsWith("/story/")) render();
visit();
refresh().then(countOpen);
function checkUpdate() {
  if (!document.hidden && now() - lastOpen >= 285000) {
    lastOpen = now();
    refresh();
  }
}
setInterval(() => {
  checkUpdate();
  if (data) alerts();
}, 30000);
document.addEventListener("visibilitychange", checkUpdate);
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
