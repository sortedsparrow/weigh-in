// Keeps a copy of the app's own files so it opens with no signal.
// Only same-origin files are cached: weight data never passes through here.
const CACHE = "weigh-in";
const FILES = ["./", "index.html", "styles.css", "app.js", "data.js", "stats.js", "chart.js", "format.js", "config.js",
  "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const base = new URL("./", self.location).href;
  if (request.method !== "GET" || !FILES.some((f) => new URL(f, base).href === request.url.split("?")[0])) return;
  e.respondWith(freshOrCached(e, request));
});

// Newest version when online; the saved copy if offline or slow to answer.
async function freshOrCached(e, request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request.url, { cache: "no-cache" }).then(async (res) => {
    if (res.ok) await cache.put(request, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const saved = await cache.match(request, { ignoreSearch: true });
  if (!saved) return network;
  const timeout = new Promise((r) => setTimeout(() => r(saved), 2500));
  return Promise.race([network.then((r) => (r.ok ? r : saved)).catch(() => saved), timeout]);
}
