const HOUR = 3600000,
  DAY = 24 * HOUR,
  dt = (t) => new Date(t).toISOString(),
  ms = Date.parse;
const tz = "America/New_York";
export const idFor = async (url) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url)),
    ).slice(0, 8),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
const clean = (s) =>
  String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(
      /&(amp|lt|gt|apos|quot|nbsp|#\d{1,6}|#x[\da-f]{1,5});/gi,
      (_, c) =>
        c.startsWith("#")
          ? String.fromCodePoint(
              c[1] === "x" ? parseInt(c.slice(2), 16) : Number(c.slice(1)),
            )
          : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[c],
    )
    .replace(/\s+/g, " ")
    .trim();
const sports =
  /\b(Pittsburgh|Steelers?|Pens|Penguins?|Pirates?|Pitt|Penn State|Nittany Lions|McCarthy|Allar|WPIAL|Roethlisberger|Big Ben|Crosby)\b/i;
function section(t, s) {
  if (
    s === "sports" ||
    /\b(Steelers?|Penguins?|Pirates?|Penn State|WPIAL|Pitt Panthers)\b/i.test(t)
  )
    return "sports";
  if (
    /\b(parkway|turnpike|highway|I-\d+|traffic|detour|road clos\w*|bridge clos\w*|tolling|tunnel|crash\w*|PRT)\b/i.test(
      t,
    )
  )
    return "traffic";
  if (
    /\b(death|dies|killed|shooting|homicide|fugitive|fire|victim|missing|threat)\b/i.test(
      t,
    )
  )
    return "latest";
  if (
    /first night|celebration|weekend|festival|concert|things to do|ski |laurel mountain|ice rink|parade|museum/i.test(
      t,
    )
  )
    return "events";
  return s === "public" ||
    /\b(restaurant|school|zoo|bakery|business|neighborhood|grocery|open\w*|clos\w*|tea|food|cafe)\b/i.test(
      t,
    )
    ? "around"
    : "latest";
}
function pressDate(s) {
  const noon = Date.parse(s + " 12:00:00 GMT");
  const h = Number(
    new Date(noon).toLocaleString("en-US", {
      timeZone: tz,
      hour: "2-digit",
      hourCycle: "h23",
    }),
  );
  return noon - h * HOUR;
}
export async function parse(s, body, now) {
  if (["obs", "alert", "forecast"].includes(s.kind)) {
    const j = JSON.parse(body),
      p = j.properties;
    if (s.kind === "alert")
      return j.features
        .map((x) => x.properties)
        .filter(
          (x) =>
            x.status === "Actual" &&
            x.messageType !== "Cancel" &&
            ms(x.expires) > now,
        )
        .map((x) => ({ title: x.event, end: x.expires, severity: x.severity }));
    if (s.kind === "obs") {
      if (
        !Number.isFinite(p.temperature.value) ||
        p.temperature.unitCode !== "wmoUnit:degC" ||
        !(now - ms(p.timestamp) < 7200000)
      )
        throw Error("observation delayed");
      return {
        date: p.timestamp,
        text: p.textDescription,
        f: Math.round(p.temperature.value * 1.8 + 32),
      };
    }
    if (!p.periods?.length || ms(p.periods[0].endTime) < now)
      throw Error("forecast delayed");
    return p.periods
      .slice(0, 6)
      .map(
        ({
          name,
          shortForecast,
          temperature,
          temperatureUnit,
          startTime,
          endTime,
        }) => ({
          name,
          shortForecast,
          temperature,
          temperatureUnit,
          startTime,
          endTime,
        }),
      );
  }
  const rows = [],
    day = s.kind === "press";
  if (day) {
    for (const r of body.split(/<a\s+href="/i).slice(1)) {
      const head = r.split("</a>", 1)[0].slice(0, 3500);
      const t = head.match(/class="list-item-title"[^>]*>([\s\S]*?)<\/h[23]>/i),
        d = head.match(/Published on\s+([A-Za-z]+ \d{1,2}, \d{4})/i);
      if (t && d) rows.push([t[1], head.split('"')[0], pressDate(d[1]), ""]);
    }
  } else {
    if (/<!DOCTYPE|<!ENTITY/i.test(body)) throw Error("unsafe feed");
    for (const m of body.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
      const tag = (n) =>
        clean(
          m[1].match(
            new RegExp("<" + n + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + n + ">", "i"),
          )?.[1],
        );
      rows.push([
        tag("title"),
        tag("link"),
        ms(tag("pubDate")),
        tag("dc:creator"),
      ]);
      if (rows.length === 50) break;
    }
  }
  if (!rows.length) throw Error("empty feed");
  const list = [];
  for (const [t, u, d, b] of rows.slice(0, 60)) {
    const title = clean(t).slice(0, 300),
      url = clean(u);
    if (
      !Number.isFinite(d) ||
      now - d > 7 * DAY ||
      d > now + 60000 ||
      title.length < 9 ||
      !url.startsWith(new URL(s.url).origin + "/")
    )
      continue;
    if (s.id === "sports" && !sports.test(title)) continue;
    if (
      s.id === "pgh" &&
      /mayor.{0,40}schedule|Public-Safety-Blotter/i.test(title + " " + url)
    )
      continue;
    if (
      s.id === "capital" &&
      (!b || /staff favorites|most read|commentary|opinion/i.test(title))
    )
      continue;
    const date = dt(d),
      id = await idFor(url);
    list.push({
      id,
      title,
      date,
      category: section(title, s.id),
      day,
      links: [
        {
          name: s.name,
          source: s.id,
          url,
          date,
          by: clean(b).slice(0, 100),
          day,
        },
      ],
    });
  }
  return list;
}
const tokens = (t) =>
  new Set(
    (t.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
      (w) =>
        !"the in on of to with after and as by at for is a an police say says pittsburgh update officials over from"
          .split(" ")
          .includes(w),
    ),
  );
export function same(a, b) {
  if (a.id === b.id) return true;
  if (
    !a.links[0]?.source ||
    !b.links[0]?.source ||
    Math.abs(ms(a.date) - ms(b.date)) > 36 * HOUR
  )
    return false;
  const x = tokens(a.title),
    y = tokens(b.title),
    inter = [...x].filter((w) => y.has(w));
  return (
    (inter.length >= 4 &&
      inter.length / (x.size + y.size - inter.length) >= 0.53) ||
    ["gateway", "clipper", "fire"].every((w) => inter.includes(w))
  );
}
function edition(stories, now, wx) {
  const updated = dt(now),
    h = Number(
      new Date(now).toLocaleString("en-US", {
        timeZone: tz,
        hour: "numeric",
        hourCycle: "h23",
      }),
    );
  const edition = h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening",
    editions = {};
  const day = new Date(now).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: tz,
  });
  for (const [name, order] of Object.entries({
    Morning: ["latest", "around", "sports"],
    Afternoon: ["around", "latest", "events"],
    Evening: ["around", "sports", "events"],
  })) {
    const parts = [
        "It’s " +
          day +
          ". Here’s your " +
          name.toLowerCase() +
          " update from Local Jagoff News.",
      ],
      ids = [];
    for (const k of order) {
      const group = stories.filter(
        (a) =>
          a.category === k && now - ms(a.date) < DAY && !a.day && !a.correction,
      );
      const a =
        group.find((a) => a.summary && a.summary.length < 240) || group[0];
      if (!a) continue;
      ids.push(a.id);
      const prefix =
        k === "sports"
          ? "In sports, "
          : k === "events"
            ? "Looking ahead, "
            : ids.length > 1
              ? "Elsewhere in the region, "
              : "";
      parts.push(
        prefix +
          (a.links[0]?.name || "Local Jagoff") +
          " reports. " +
          (a.summary && a.summary.length < 240 ? a.summary : a.title).replace(
            /[.]+$/,
            "",
          ) +
          ".",
      );
    }
    if (wx.obs && now - ms(wx.obs.date) < 90 * 60000)
      parts.push(
        "At Allegheny County Airport, the latest reading is " +
          wx.obs.f +
          " degrees.",
      );
    parts.push(
      ids.length
        ? "That’s Pittsburgh in a nutshell. You’ll find the original reporting on our front page."
        : "We’re waiting for fresh reports.",
    );
    editions[name] = { ids, text: parts.join(" ") };
  }
  return { updated, edition, editions };
}
async function pull(url, validator) {
  const r = await fetch(url, {
    headers: {
      "User-Agent": "LocalJagoffNews/2.0 (+https://news.localjagoff.com/)",
      ...validator,
    },
    redirect: "manual",
    signal: AbortSignal.timeout(11000),
    cf: { cacheTtl: 0 },
  });
  if (r.status === 304) return null;
  if (r.status !== 200) {
    const err = Error("HTTP " + r.status);
    err.after = r.headers.get("retry-after");
    throw err;
  }
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 2400000) {
      await reader.cancel();
      throw Error("oversize feed");
    }
    body += decoder.decode(value, { stream: true });
  }
  return {
    body: body + decoder.decode(),
    bytes,
    etag: r.headers.get("etag"),
    modified: r.headers.get("last-modified"),
  };
}
export async function update(c, prev = {}, now = Date.now(), read = pull) {
  const health = {},
    raw = {},
    weather = {},
    rows = [],
    active = c.sources.filter((x) => x.enabled).slice(0, 24);
  const old = new Map((prev.data?.stories || []).map((a) => [a.id, a]));
  // The US publisher feeds are part of the independent, existing Pages edition.
  // Cloudflare returned 451. Don't retry these URLs here or claim a newer check.
  let editionRead;
  async function check(s) {
    if (
      !/^[a-z0-9_-]{2,25}$/.test(s.id) ||
      !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(s.url)
    )
      return;
    const i = s.id,
      h = { ...(prev.data?.health?.[i] || {}), name: s.name },
      key = await idFor(s.url);
    let value = prev.raw?.[i];
    if (h.key !== key) {
      value = undefined;
      delete h.etag;
      delete h.modified;
      h.next = 0;
      delete h.success;
    }
    if (
      ["local", "sports"].includes(i) &&
      new URL(s.url).hostname === "www.wtae.com"
    ) {
      if (c.enabled)
        try {
          editionRead ??= read(
            "https://localjagoff.github.io/localjagoff-news/headlines.json",
            {},
          ).then((r) => JSON.parse(r.body));
          const copy = await editionRead,
            info = copy.health[i];
          if (
            !info?.success ||
            ms(info.success) > now + 60000 ||
            info.error ||
            copy.paused
          )
            throw Error();
          if (!h.success || ms(info.success) >= ms(h.success)) {
            value = copy.raw[i]
              .filter(
                (a) =>
                  a.links[0]?.source === i &&
                  a.links[0].url.startsWith("https://www.wtae.com/"),
              )
              .map(({ id, title, date, category, links }) => ({
                id,
                title,
                date,
                category,
                links: links.slice(0, 1),
              }));
            Object.assign(h, {
              key,
              interval: s.minutes,
              success: info.success,
              checked: info.checked,
              error: "",
              bytes: info.bytes,
              via: "GitHub edition",
              direct: "HTTP 451",
              attempts: (h.attempts || 0) + 1,
            });
          }
        } catch {
          h.error = "Publisher edition delayed";
        }
    } else {
      const interval = Math.max(5, s.minutes) * 60000;
      if (c.enabled && (h.interval !== s.minutes || now >= (h.next || 0))) {
        Object.assign(h, {
          key,
          interval: s.minutes,
          checked: dt(now),
          attempts: (h.attempts || 0) + 1,
        });
        try {
          const headers = {};
          if (h.etag && value) headers["If-None-Match"] = h.etag;
          if (h.modified && value) headers["If-Modified-Since"] = h.modified;
          const res = await read(s.url, headers);
          if (res) {
            const result = await parse(s, res.body, now);
            value = result;
            Object.assign(h, {
              etag: res.etag,
              modified: res.modified,
              bytes: res.bytes,
            });
          }
          if (value === undefined) throw Error("missing prior");
          Object.assign(h, {
            success: dt(now),
            error: "",
            fail: 0,
            next: now + interval - 25000,
          });
        } catch (e) {
          const retry = e.after
            ? Number(e.after) * 1000 || ms(e.after) - now || 0
            : 0;
          h.fail = (h.fail || 0) + 1;
          h.errors = (h.errors || 0) + 1;
          h.next =
            now +
            Math.max(
              retry,
              Math.min(6 * HOUR, interval * 2 ** Math.min(5, h.fail - 1)),
            );
          h.error =
            /^(HTTP \d+|empty feed|unsafe feed|oversize feed|observation delayed|forecast delayed)$/.test(
              e.message,
            )
              ? e.message
              : "fetch or parse failed";
        }
      }
    }
    health[i] = h;
    if (value === undefined) return;
    raw[i] = value;
    if (["alert", "forecast", "obs"].includes(s.kind)) {
      if (now - ms(h.success) < (i === "alert" ? 900000 : 7200000))
        weather[i] = value;
    } else {
      h.items = value.length;
      h.newest =
        value
          .map((a) => a.date)
          .sort()
          .at(-1) || null;
      rows.push(...value);
    }
  }
  for (let i = 0; i < active.length; i += 5)
    await Promise.all(active.slice(i, i + 5).map(check));
  const stories = [];
  for (const item of [...rows, ...c.posts].sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  )) {
    const edit =
        c.edits[item.id] ||
        (item.links?.[0]?.source && c.edits[item.links[0].url]) ||
        {},
      a = { ...item, ...edit, links: [...item.links] };
    const expires = Math.min(
      ms(a.date) +
        (["events", "around", "jagoff", "reactions"].includes(a.category)
          ? 7
          : 3) *
          DAY,
      a.until ? ms(a.until) : Infinity,
    );
    if (a.hidden || !(expires > now)) continue;
    a.expires = dt(expires);
    if (a.day || now - ms(a.date) > HOUR) a.breaking = false;
    const other = stories.find((b) => same(a, b));
    if (other) {
      for (const l of a.links)
        if (!other.links.some((m) => m.url === l.url)) other.links.push(l);
      continue;
    }
    stories.push(a);
  }
  stories.sort((a, b) => Number(!!b.pin) - Number(!!a.pin));
  stories.splice(100);
  for (const a of stories) {
    const last = old.get(a.id);
    a.discovered = last?.discovered || dt(now);
    const changed =
      last &&
      [
        "title",
        "summary",
        "body",
        "links",
        "correction",
        "commentary",
        "date",
      ].some((k) => JSON.stringify(last[k]) !== JSON.stringify(a[k]));
    a.updated = changed ? dt(now) : last?.updated || null;
    a.discoveryMinutes =
      a.day || !a.links[0]?.source
        ? null
        : Math.max(0, Math.round((ms(a.discovered) - ms(a.date)) / 60000));
  }
  const data = {
    updated: dt(now),
    paused: !c.enabled,
    health,
    weather,
    stories,
    brief: edition(stories, now, weather),
    shop: c.shop,
    sections: c.sections,
  };
  return { raw, data };
}
export async function config(last, read = pull, now = Date.now()) {
  try {
    // GitHub caches raw files for five minutes. One shared URL per collection
    // window avoids replaying the previous edition just as a new one goes live.
    const result = await read(
      "https://raw.githubusercontent.com/localjagoff/localjagoff-news/main/settings.json?window=" +
        Math.floor(now / 300000),
      {},
    );
    const c = JSON.parse(result.body);
    if (!Array.isArray(c.sources) || !c.sections || !c.edits || !c.posts)
      throw Error();
    return { c, ok: true };
  } catch {
    return { c: last, ok: false };
  }
}
