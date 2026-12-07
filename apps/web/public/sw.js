// Jazze service worker.
//
// Kept deliberately small: it makes the app start fast and show a friendly
// page when the network is gone, but it never caches HTML or API responses.
// Those carry the signed-in user's data and must always come fresh from the
// server, so logging out or switching user can never show stale content.
//
// Bump VERSION to drop every cache from older versions on the next visit.
const VERSION = "v1";
const STATIC_CACHE = `jazze-static-${VERSION}`;
const ASSET_CACHE = `jazze-assets-${VERSION}`;
const OFFLINE_URL = "/offline.html";

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/album-cover.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, ASSET_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("jazze-") && !keep.has(name))
          .map((name) => caches.delete(name)),
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});

// Hashed build output never changes under the same URL.
function isImmutableAsset(url) {
  return url.pathname.startsWith("/_next/static/");
}

// Images, fonts and the alphaTab assets: serve from cache, refresh behind.
function isRefreshableAsset(url) {
  return (
    url.pathname.startsWith("/_next/image") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/alphatab/") ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(event.request);
  const network = fetch(event.request)
    .then((response) => {
      if (response.ok) cache.put(event.request, response.clone());
      return response;
    })
    .catch(() => cached);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return network;
}

async function networkFirstNavigation(event) {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) return preloaded;
    return await fetch(event.request);
  } catch {
    const offline = await caches.match(OFFLINE_URL);
    return offline ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Every navigation, including /api/ and /oauth/, is answered here. With
  // navigation preload on, the browser has already sent the request before
  // this handler runs; returning without respondWith throws that response
  // away and sends the request a second time. For the sign-in link
  // (/api/auth/callback/…) the first request spent the token and set the
  // session cookie, and the second landed on Auth.js's "Verification" error
  // page. The preload response comes straight from the server and is never
  // cached.
  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(event));
    return;
  }

  // Data, auth and MCP always go straight to the network.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/oauth/")) {
    return;
  }

  // React Server Component payloads are per-user page data.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    return;
  }

  if (isImmutableAsset(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (isRefreshableAsset(url)) {
    event.respondWith(staleWhileRevalidate(event));
  }
});
