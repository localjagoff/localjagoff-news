import { update, config, idFor } from "./indexer.mjs";
import { detail, photo, xml } from "./pages.mjs";
import defaults from "./settings.json";
import recordings from "./public/audio/editions.json";
const root = "https://news.localjagoff.com";
const response = (
  body,
  type = "application/json; charset=utf-8",
  status = 200,
  ttl = 45,
) =>
  new Response(body, {
    status,
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=" + ttl + ", must-revalidate",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
      "strict-transport-security": "max-age=31536000",
      "content-security-policy":
        "default-src 'self'; media-src 'self' blob:; connect-src 'self' https://localjagoff.github.io https://api.weather.gov; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
export class PittsburghIndex {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.ctx = state;
  }
  async refresh(trigger) {
    if (this.pending) return this.pending;
    if (this.retryAfter > Date.now()) return;
    this.retryAfter = Date.now() + 60000;
    this.pending = this.tick(trigger).finally(() => {
      this.pending = null;
    });
    return this.pending;
  }
  async tick(trigger) {
    const prior = (await this.storage.get("state")) || {};
    this.release ??= await idFor(JSON.stringify(defaults));
    if (
      prior.release === this.release &&
      Date.now() - Date.parse(prior.data?.updated) < 210000
    )
      return;
    const { c, ok } = await config(prior.c || defaults);
    const next = await update(c, prior);
    next.data.trending = [];
    const today = new Date().toLocaleDateString("sv-SE", {
      timeZone: "America/New_York",
    });
    const sql = this.storage.sql;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS reads(day TEXT, story TEXT, hits INTEGER, PRIMARY KEY(day,story))",
    );
    sql.exec("DELETE FROM reads WHERE day<>?", today);
    this.day = today;
    next.data.trending = sql
      .exec(
        "SELECT story FROM reads WHERE day=? AND hits>=5 ORDER BY hits DESC LIMIT 5",
        today,
      )
      .toArray()
      .map((a) => a.story)
      .filter((id) => next.data.stories.some((a) => a.id === id));
    next.data.configHealthy = ok;
    for (const a of next.data.stories) a.photo = photo(a);
    next.data.runs = (prior.data?.runs || 0) + 1;
    next.data.lastTrigger = trigger;
    next.data.scheduledRuns =
      (prior.data?.scheduledRuns || 0) + Number(trigger === "cron");
    next.data.brief.recordings = recordings;
    next.data.previous = prior.data?.updated;
    next.c = c;
    next.release = this.release;
    await this.storage.put("state", next);
    this.cached = JSON.stringify(next.data);
    this.checked = Date.parse(next.data.updated);
  }
  async fetch(r) {
    const path = new URL(r.url).pathname;
    if (/^\/view\/[0-9a-f]{16}$/.test(path)) {
      const today = new Date().toLocaleDateString("sv-SE", {
        timeZone: "America/New_York",
      });
      if (
        this.day !== undefined ||
        this.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='reads'",
          )
          .toArray().length
      )
        this.storage.sql.exec(
          "INSERT INTO reads(day,story,hits) VALUES(?,?,1) ON CONFLICT(day,story) DO UPDATE SET hits=hits+1 WHERE hits<10000",
          today,
          path.slice(6),
        );
      return new Response(null, { status: 204 });
    }
    if (r.method === "POST") {
      await this.refresh("cron");
      return new Response("ok");
    }
    if (!this.cached) {
      const state = await this.storage.get("state");
      if (!state?.data) await this.refresh("initial");
      else {
        // Refresh once per deployed settings change, retaining source timers.
        this.release ??= await idFor(JSON.stringify(defaults));
        if (state.release !== this.release) {
          await this.refresh("release").catch(() => {});
          if (this.cached) return new Response(this.cached);
        }
        for (const a of state.data.stories) a.photo = photo(a);
        state.data.brief.recordings = recordings;
        this.cached = JSON.stringify(state.data);
        this.checked = Date.parse(state.data.updated);
      }
    }
    if (!this.cached) return new Response("warming", { status: 503 });
    if (Date.now() - this.checked > 315000)
      this.ctx.waitUntil(this.refresh("recovery"));
    return new Response(this.cached);
  }
}
function db(env) {
  return env.FEED.get(env.FEED.idFromName("pittsburgh-v2"));
}
async function current(env, ctx) {
  const key = root + "/api/news.json?schema=4",
    cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await db(env).fetch("https://internal/read");
  if (!res.ok)
    return response('{"error":"first collection pending"}', undefined, 503, 0);
  const out = response(await res.text());
  ctx.waitUntil(cache.put(key, out.clone()).catch(() => {}));
  return out;
}
export default {
  async scheduled(event, env, ctx) {
    const result = await db(env).fetch("https://internal/tick", {
      method: "POST",
    });
    if (!result.ok) throw Error("scheduled collection failed");
  },
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("Method not allowed", { status: 405 });
    if (path === "/api/news.json" || path === "/api/headlines.json") {
      const feed = await current(env, ctx);
      const live = new Response(feed.body, feed);
      live.headers.set("cache-control", "private, no-store");
      live.headers.delete("age");
      return live;
    }
    if (
      path === "/sitemap.xml" ||
      path === "/updates.xml" ||
      /^\/story\/[a-f0-9]{16}$/.test(path)
    ) {
      const idx = await current(env, ctx);
      if (!idx.ok) return idx;
      const data = await idx.json();
      if (path.endsWith(".xml"))
        return response(
          xml(data, path === "/sitemap.xml"),
          "application/xml; charset=utf-8",
        );
      const article = data.stories.find(
        (a) => a.id === path.slice(7) && Date.parse(a.expires) > Date.now(),
      );
      if (!article)
        return response(
          '<!doctype html><title>Story expired</title><p>This story has left the index. <a href="/">Current headlines</a></p>',
          "text/html; charset=utf-8",
          410,
          60,
        );
      const h = request.headers;
      if (
        request.method === "GET" &&
        h.get("sec-fetch-dest") === "document" &&
        h.get("sec-fetch-user") === "?1" &&
        h.get("dnt") !== "1" &&
        h.get("sec-gpc") !== "1" &&
        !/bot|spider|crawl|preview|headless/i.test(h.get("user-agent") || "")
      )
        ctx.waitUntil(
          db(env)
            .fetch("https://internal/view/" + article.id)
            .catch(() => {}),
        );
      const base = await env.ASSETS.fetch(new Request(root + "/"));
      return response(
        detail(await base.text(), article),
        "text/html; charset=utf-8",
      );
    }
    if (path === "/api/briefing.json") {
      const idx = await current(env, ctx);
      if (!idx.ok) return idx;
      return response(JSON.stringify((await idx.json()).brief));
    }
    return env.ASSETS.fetch(request);
  },
};
