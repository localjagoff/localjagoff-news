import { test } from "node:test";
import assert from "node:assert/strict";
import { update, parse, idFor, same, config } from "../indexer.mjs";
const now = Date.parse("2026-12-31T02:00Z"),
  src = {
    id: "local",
    url: "https://news.example.org/rss",
    name: "Local",
    minutes: 5,
    kind: "rss",
    enabled: true,
  };
const c = { sources: [src], edits: {}, posts: [], enabled: true };
test("new settings window and safe fallback for delayed editorial data", async () => {
  const urls = [];
  const readConfig = async (url) => {
    urls.push(url);
    return { body: JSON.stringify({ ...c, sections: {} }) };
  };
  for (const stamp of [now, now + 1000, now + 300000]) {
    assert.equal((await config(c, readConfig, stamp)).ok, true);
  }
  assert.equal(urls[0], urls[1]);
  assert.notEqual(urls[0], urls[2]);
  assert.deepEqual(
    await config(c, async () => {
      throw Error();
    }),
    { c, ok: false },
  );
});
const read = async () => ({
  body: "<rss><item><title>Gateway Clipper boat fire in Pittsburgh</title><link>https://news.example.org/fire</link><pubDate>2026-12-31T01:58:00Z</pubDate></item></rss>",
  etag: "tag",
});
test("dedup across outlets", async () => {
  const a = await update(c, {}, now, read);
  const b = a.data.stories[0];
  assert.equal(b.discoveryMinutes, 2);
  assert(
    same(b, {
      ...b,
      id: "test",
      title: "Pittsburgh Gateway Clipper fire under review",
    }),
  );
});
test("conditional refresh, cache, 429, recovery", async () => {
  const a = await update(c, {}, now, read);
  const b = await update(c, a, now + 290000, async (u, h) => {
    assert.equal(h["If-None-Match"], "tag");
    return null;
  });
  assert.equal(b.data.stories.length, 1);
  const d = await update(c, b, now + 620000, async () => {
    throw Object.assign(Error("HTTP 429"), { after: 1800 });
  });
  assert.equal(d.data.health.local.error, "HTTP 429");
  assert.equal(d.data.stories.length, 1);
  assert.equal(d.data.health.local.next, now + 2420000);
  const e = await update(c, d, now + 2450000, read);
  assert.equal(e.data.health.local.fail, 0);
});
test("reject dangerous xml", async () => {
  await assert.rejects(parse(src, "<!ENTITY x>", now));
});
test("pause and expiry", async () => {
  let a = await update(c, {}, now, read);
  const b = await update({ ...c, enabled: false }, a, now + 9 * 86400000, read);
  assert.equal(b.data.stories.length, 0);
  assert.equal(b.data.health.local.attempts, 1);
});

test("existing publisher edition retains the real check time and uses only one read", async () => {
  const rss = await read(),
    s = { ...src, url: "https://www.wtae.com/local-news-rss" };
  const raw = await parse(
      s,
      rss.body.replace("news.example.org", "www.wtae.com"),
      now,
    ),
    stamp = "2026-12-31T01:59:00Z";
  let count = 0;
  const a = await update(
    { ...c, sources: [s, { ...s, id: "sports" }] },
    {},
    now,
    async (u) => {
      assert(u.startsWith("https://localjagoff.github.io/"));
      count++;
      return {
        body: JSON.stringify({
          health: { local: { success: stamp }, sports: { success: stamp } },
          raw: { local: raw, sports: [] },
        }),
      };
    },
  );
  assert.equal(count, 1);
  assert.equal(a.data.stories.length, 1);
  assert.equal(a.data.health.local.success, stamp);
  const b = await update({ ...c, sources: [s] }, a, now + 900000, async () => {
    throw Error();
  });
  assert.equal(b.data.health.local.success, stamp);
  assert.equal(b.data.stories.length, 1);
  assert(b.data.health.local.error);
});
