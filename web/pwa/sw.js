/* The build injects the content revision and the public shell allowlist. */
const cacheName = "__SHELL_CACHE__";
const shell = __SHELL_PATHS__;

async function notifyWindows(type) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (client.url.startsWith(self.registration.scope)) client.postMessage({ type, revision: cacheName });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.map(path => new Request(path, { cache: "reload" })));
    if (self.registration.active) await notifyWindows("cattell:update-ready");
  })());
});
self.addEventListener("message", event => {
  if (event.data?.type === "cattell:get-revision") {
    event.source?.postMessage({ type: "cattell:active-revision", revision: cacheName });
  }
  // Previously installed clients also use this command to accept an update.
  if (event.data === "activate-update") event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("cattell-shell-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
    await notifyWindows("cattell:active-revision");
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!shell.includes(url.pathname) || (url.search && request.mode !== "navigate")) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(url.pathname) ?? fetch(request);
  })());
});
