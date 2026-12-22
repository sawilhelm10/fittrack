// Bump VERSION on each deploy. A changed sw.js is how the browser learns there's a new release.
const VERSION = "v19";
const CACHE = `fittrack-${VERSION}`;

const FIREBASE = "https://www.gstatic.com/firebasejs/10.12.2/";
const SHELL = [
  "./", "./index.html", "./style.css", "./app.js", "./config.js", "./lifts.js", "./chart.js", "./trend.js", "./suggest.js", "./fonts/patrick-hand.woff2", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png",
  FIREBASE + "firebase-app.js", FIREBASE + "firebase-auth.js", FIREBASE + "firebase-firestore.js"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Firebase SDK files: versioned URLs never change, so cache-first is safe and fast.
  if (url.href.startsWith(FIREBASE)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }

  // Everything else that isn't ours (Firestore/Auth API calls) goes straight to the network;
  // Firestore handles its own offline queue.
  if (url.origin !== self.location.origin) return;

  // Your own files: NETWORK-FIRST. When online you always get the latest push from GitHub
  // (this is what makes "rapid updates" work); offline you fall back to the cached copy.
  // cache: "no-cache" bypasses GitHub Pages' 10-minute HTTP cache.
  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || caches.match("./index.html")))
  );
});
