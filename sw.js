const CACHE = "text-to-audio-shell-v6";
const SHELL = ["/", "/index.html", "/style.css", "/app.js", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) return;

  // Always prefer the current deployed page so installed/mobile copies
  // cannot keep showing an older layout after a production update.
  const isPageOrStyle =
    request.mode === "navigate" ||
    /\\.(?:html|css|js|webmanifest)$/i.test(url.pathname);

  if (isPageOrStyle) {
    event.respondWith(
      fetch(request, { cache: "no-store" }).then(response => {
        if (response.ok) {
          const copy = response.clone();
          const cacheKey = request.mode === "navigate" ? "/index.html" : request;
          caches.open(CACHE).then(cache => cache.put(cacheKey, copy));
        }
        return response;
      }).catch(() => {
        const cacheKey = request.mode === "navigate" ? "/index.html" : request;
        return caches.match(cacheKey).then(cached => cached || caches.match("/index.html"));
      })
    );
    return;
  }

  // Other static assets remain cache-first for faster repeat visits.
  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
