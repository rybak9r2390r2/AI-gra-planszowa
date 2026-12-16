// Service Worker (Cache-First). Klasyczny skrypt bez importów.
// Znacznik BUILD_MANIFEST zastępuje scripts/build.mjs listą plików i hashem wersji.
const BUILD = "__BUILD_MANIFEST__" as unknown as { version: string; files: string[] };
const CACHE = `kalkulator-${BUILD.version}`;
const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener("install", (event) => {
  // Bez skipWaiting: nowa wersja czeka, aż użytkownik kliknie „Aktualizuj” (poza aktywną partią).
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(BUILD.files.map((f) => new Request(f, { cache: "reload" })))));
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kalkulator-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") sw.skipWaiting();
});

sw.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== sw.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === "navigate") {
        const shell = await cache.match("./index.html");
        if (shell) return shell;
      }
      return fetch(req);
    })(),
  );
});
