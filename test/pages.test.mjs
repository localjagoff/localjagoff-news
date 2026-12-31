import { test } from "node:test";
import assert from "node:assert/strict";
import { detail, xml, photo } from "../pages.mjs";
import { readFileSync } from "node:fs";
const article = {
  id: "abcd",
  title: "A & B </script>",
  summary: 'More <details> "here"',
  date: "2026-12-31T00:00:00Z",
  links: [],
  expires: "2099-01-01T00:00:00Z",
};
test("unique canonical URL and sanitized metadata", () => {
  const page = detail(readFileSync("public/index.html", "utf8"), article);
  for (const v of [
    'rel="canonical"',
    "og:title",
    'og:image"',
    "og:description",
    "ld+json",
  ])
    assert.equal(page.split(v).length, 2);
  assert(page.includes("/story/abcd"));
  assert(!page.includes(article.title));
  assert(page.includes("&lt;details&gt;"));
});
test("RSS and sitemap", () => {
  const d = { stories: [article] };
  assert(xml(d, true).includes("news.localjagoff.com/story/abcd"));
  assert(xml(d, false).includes("A &amp; B"));
});
test("Editorial images have local files and photo credits", () => {
  const credits = readFileSync("public/photos.html", "utf8");
  for (const title of [
    "Penguins",
    "Squirrel Hill",
    "Penn State",
    "Gateway Clipper",
    "Allegheny Passage",
    "Steelers",
    "City Hall",
    "Waymo",
    "Giant Eagle",
    "First Night",
  ]) {
    const [file] = photo({ title });
    assert(readFileSync("public/" + file).length > 1024);
    assert(credits.includes('id="' + file.split(".")[0] + '"'));
    assert(credits.includes('src="/' + file + '"'));
  }
});
