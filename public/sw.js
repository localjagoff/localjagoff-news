const version = "lj-news-5",
  files = [
    "/",
    "/app.js",
    "/player.js",
    "/phase.css",
    "/audio/editions.json",
    "/site.css",
    "/city.webp",
    "/wave.svg",
    "/small.png",
    "/icon.png",
    "/inter.woff2",
    "/barlow-condensed.woff2",
    "/snapshot.json",
    "/manifest.webmanifest",
  ];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("lj-news-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== location.origin ||
    !files.includes(url.pathname) ||
    event.request.method !== "GET"
  )
    return;
  event.respondWith(
    fetch(event.request)
      .then(async (res) => {
        if (res.ok)
          await (await caches.open(version)).put(url.pathname, res.clone());
        return res;
      })
      .catch(() => caches.match(url.pathname)),
  );
});
