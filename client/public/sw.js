/* Service worker: makes the app installable, lets the app shell open offline,
   and shows real push notifications sent from the server (Phase 10) — these
   arrive even when every tab is closed.
   Task data is NOT cached. It always comes live from the API. */

const VERSION = "v1";
const SHELL = `ta-shell-${VERSION}`;
const RUNTIME = `ta-runtime-${VERSION}`;
// The app may live in a sub-folder: every path is built from the folder this worker controls.
const SCOPE = self.registration.scope; // always ends with "/"
const PRECACHE = [SCOPE, SCOPE + "manifest.webmanifest", SCOPE + "favicon.svg", SCOPE + "icon-192.png", SCOPE + "icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, RUNTIME].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API calls go straight to the network

  // Page loads: try the network, fall back to the cached app shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(SCOPE, copy));
          return res;
        })
        .catch(() => caches.match(SCOPE).then((r) => r || Response.error()))
    );
    return;
  }

  // Built assets (hashed file names) and icons: cache first, then network.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});

// A push arrived from the server (see server/src/services/pushService.js).
// The payload is JSON: { title, body, url, tag }.
self.addEventListener("push", (event) => {
  let data = { title: "ITG Assistant", body: "You have a reminder." };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    /* not JSON: keep the default text */
  }

  const options = {
    body: data.body,
    tag: data.tag || "task-assistant",
    icon: SCOPE + "icon-192.png",
    badge: SCOPE + "icon-192.png",
    data: { url: SCOPE + String(data.url || "/").replace(/^\//, "") },
  };

  // Show the system notification, and tell any open page so it can refresh its bell and beep.
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title, options),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: "push" }))),
    ])
  );
});

// Tapping a reminder notification opens (or focuses) the app.
self.addEventListener("notificationclick", (event) => {
  const targetUrl = event.notification.data?.url || SCOPE;
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
