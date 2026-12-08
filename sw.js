const CACHE = "pantomime-static-v1";
const CORE = ["./","./index.html","./app.js","./data/words.json","./manifest.json"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch", event => {
  const u = new URL(event.request.url);
  if (event.request.method !== "GET" || u.origin !== location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(event.request, copy)); return res;
  }).catch(() => cached)));
});