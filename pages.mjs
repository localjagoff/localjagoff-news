export const root = "https://news.localjagoff.com";
const escape = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const url = (a) => root + "/story/" + a.id;
export function photo(a) {
  const t = a.title;
  if (/Penn State|Nittany Lions/i.test(t))
    return ["college.jpg", "Beaver Stadium, home of Penn State football"];
  if (/Penguins|Crosby|PPG Paints/i.test(t))
    return ["rink.jpg", "PPG Paints Arena, Pittsburgh"];
  if (/Squirrel Hill|Allderdice/i.test(t))
    return ["murray.jpg", "Murray Avenue in Squirrel Hill"];
  if (/barge|deckhand|Gateway Clipper|Monongahela/i.test(t))
    return ["river.jpg", "Bridges across the Monongahela River"];
  if (/Allegheny Passage/i.test(t))
    return ["trail.jpg", "Great Allegheny Passage at Ohiopyle State Park"];
  if (/steelers?|acrisure|Allar|McCarthy/i.test(t))
    return ["sports.jpg", "Acrisure Stadium and the Fort Pitt Bridge"];
  if (/First Night|arts landing|new year/i.test(t))
    return ["city.webp", "Downtown Pittsburgh from Mount Washington"];
  if (/Giant Eagle|Downtown|Liberty Ave|shopping|grocery/i.test(t))
    return ["downtown.jpg", "Liberty Avenue in Downtown Pittsburgh"];
  if (
    /city of pittsburgh|allegheny county council|mayor|pittsburgh police|city hall|Pittsburgh City/i.test(
      t,
    )
  )
    return ["civic.jpg", "Pittsburgh City-County Building"];
  if (
    /bridge|traffic|turnpike|tolling|PRT|crash|Waymo/i.test(t) ||
    a.category === "traffic"
  )
    return ["road.jpg", "Entrance to the Rachel Carson Bridge"];
  if (a.category === "around" || a.category === "events")
    return ["street.jpg", "Penn Avenue in Downtown Pittsburgh"];
  if (a.category === "sports")
    return ["bridge.webp", "Roberto Clemente Bridge at night"];
  return ["city.webp", "Pittsburgh skyline from Mount Washington"];
}
export function detail(base, a) {
  const e = escape,
    title = e(a.title),
    desc = e(a.summary || a.title),
    [img, caption] = photo(a),
    src = root + "/" + img,
    href = url(a);
  const source = a.links
    .map(
      (l) =>
        '<p><a href="' +
        e(l.url) +
        '">' +
        e(l.name) +
        (l.by ? " · " + e(l.by) : "") +
        " ↗</a></p>",
    )
    .join("");
  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    image: src,
    description: a.summary || a.title,
    url: href,
    mainEntityOfPage: href,
    author: { "@type": "Organization", name: "Local Jagoff News", url: root },
    publisher: { "@type": "Organization", name: "Local Jagoff News" },
    citation: a.links.map((l) => l.url),
    datePublished: a.discovered || a.date,
    dateModified: a.updated || a.discovered || a.date,
  };
  const tags =
    "<title>" +
    title +
    ' | Local Jagoff News</title><meta name="description" content="' +
    desc +
    '"><link rel="canonical" href="' +
    href +
    '"><meta property="og:type" content="article"><meta property="og:url" content="' +
    href +
    '"><meta property="og:title" content="' +
    title +
    '"><meta property="og:description" content="' +
    desc +
    '"><meta property="og:image" content="' +
    src +
    '"><meta property="og:image:alt" content="' +
    e(caption) +
    ' · File photo"><script type="application/ld+json">' +
    JSON.stringify(schema).replaceAll("<", "\\u003c") +
    "</script>";
  const html =
    '<div class="detail"><h1>' +
    title +
    '</h1><figure><img class="feature" src="/' +
    img +
    '" alt="' +
    e(caption) +
    '"><figcaption>File photo · ' +
    e(caption) +
    " · " +
    '<a href="/photos#' +
    img.split(".")[0] +
    '">Photo credit and license ↗</a>' +
    "</figcaption></figure>" +
    [
      a.summary,
      ...(a.body || []),
      a.correction ? "Correction · " + a.correction : "",
    ]
      .filter(Boolean)
      .map((v) => "<p>" + e(v) + "</p>")
      .join("") +
    source +
    "</div>";
  return base
    .replace(/<link\s+rel="canonical"[^>]+>/g, "")
    .replace(/<title>[\s\S]*?(?=<meta name="twitter:card")/, () => tags + "\n")
    .replace(/(<main\b[^>]*>)[\s\S]*?<\/main>/, (_, m) => m + html + "</main>")
    .replaceAll('href="#home"', 'href="/"');
}
export function xml(data, sitemap) {
  const stories = data.stories.filter(
    (a) => Date.parse(a.expires) > Date.now(),
  );
  const pre = '<?xml version="1.0" encoding="UTF-8"?>';
  if (sitemap)
    return (
      pre +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
      root +
      "/</loc></url>" +
      stories
        .map(
          (a) =>
            "<url><loc>" +
            url(a) +
            "</loc><lastmod>" +
            (a.updated || a.discovered || a.date) +
            "</lastmod></url>",
        )
        .join("") +
      "</urlset>"
    );
  return (
    pre +
    '<rss version="2.0"><channel><title>Local Jagoff News • Desk updates</title><link>' +
    root +
    "/</link><description>New and changed Pittsburgh links</description>" +
    stories
      .map(
        (a) =>
          '<item><guid isPermaLink="false">' +
          a.id +
          "-" +
          (a.updated || a.discovered || a.date) +
          "</guid><title>" +
          escape(a.title) +
          "</title><link>" +
          url(a) +
          "</link><pubDate>" +
          new Date(a.updated || a.discovered || a.date).toUTCString() +
          "</pubDate></item>",
      )
      .join("") +
    "</channel></rss>"
  );
}
