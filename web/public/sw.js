// minglos service worker: makes the site installable and quick to reopen.
// Pages and page data: network first, bypassing the browser HTTP cache (a warm installed app must not reuse stale HTML),
// cached copy only when offline. Site code (hashed file names): cache first. Generated mobile images: cache first per build. Other icons + photos: show the saved copy, refresh it in the background.
// Never touches Supabase or any other site.
// BUILD is stamped on every deploy by scripts/fix-export.mjs ("<unix seconds>-<commit>"), so every deploy gets a new worker and a new cache.
const BUILD = "__BUILD__";
const V = "meetra-" + BUILD;
// Where the site lives: "/meetra" on github.io and localhost, "" on minglos.in. Taken from where this worker is registered.
const B = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const esc = B.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Restrict every notification target to this site's scope (including older /meetra links).
function notificationUrl(raw) {
  const fallback = new URL(B + "/saved/", self.location.origin);
  if (typeof raw !== "string" || /[\\\u0000-\u0020]/.test(raw)) return fallback.href;
  try {
    const u = new URL(raw, self.location.origin);
    if (u.origin !== self.location.origin || !/^https?:$/.test(u.protocol)) return fallback.href;
    const path = u.pathname.replace(/^\/meetra(?=\/)/, "");
    u.pathname = B && !path.startsWith(B + "/") ? B + path : path;
    return u.href;
  } catch { return fallback.href; }
}
let pushQueue = Promise.resolve();
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Minglos", body: e.data && e.data.text() }; }
  if (!d || typeof d !== "object") d = {};
  e.waitUntil(pushQueue = pushQueue.catch(() => {}).then(async () => {
    const tag = typeof d.tag === "string" ? d.tag.slice(0,160) : undefined;
    let receipts = null; try { receipts = await caches.open("minglos-notification-receipts"); } catch { /* delivery still works if cache storage is unavailable */ }
    const key = tag ? new URL("/__push_receipts/" + encodeURIComponent(tag), self.location.origin).href : null;
    if (key && receipts && await receipts.match(key)) return;
    await self.registration.showNotification(typeof d.title === "string" ? d.title : "Minglos", {
      body: typeof d.body === "string" ? d.body : "", tag, renotify: false,
      icon: B + "/icons/icon-192.png?v=4", badge: B + "/icons/notification-badge-96.png?v=4", data: { url: notificationUrl(d.url || d.link) },
    });
    if (key && receipts) { await receipts.put(key, new Response("shown")); const keys = await receipts.keys(); for (const old of keys.slice(0, Math.max(0,keys.length-200))) await receipts.delete(old); }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = notificationUrl(e.notification.data && (e.notification.data.url || e.notification.data.link));
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      const current = new URL(c.url);
      if (current.origin !== self.location.origin || !current.pathname.startsWith(B + "/")) continue;
      try { const next = await c.navigate(url); if (next) { await next.focus(); return; } } catch { /* open a fresh tab */ }
      break;
    }
    await self.clients.openWindow(url);
  })());
});
const HASHED = new RegExp("^" + esc + "/_next/static/");            // file name changes with every build, so a saved copy is never wrong
const STATIC = new RegExp("^" + esc + "/(icons|images|mobile-images)/");           // same name can hold a new file after a deploy
const DATA = new RegExp("^" + esc + "/(?:.*/)?__next\\.[^/]*\\.txt$");   // page data the site fetches when you tap between pages
// The update nonce bypasses the old HTTP copy, but the downloaded page should
// still be available under its normal URL while offline.
const pageKey = req => {
  if (req.mode !== "navigate") return req;
  const url = new URL(req.url);
  if (!url.searchParams.has("__minglos_update")) return req;
  url.searchParams.delete("__minglos_update");
  return url.href;
};
const save = (e, req, r) => {
  if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(V).then(c => c.put(pageKey(req), copy)).catch(() => {})); }
  return r;
};
// Ask the network, never the phone's HTTP cache, for mutable HTML and route data.
const fresh = (e, req) => fetch(req, { cache: "no-store" }).then(r => save(e, req, r));
// Offline only: prefer this build before falling back to a previous cached build.
const offline = async req => (await (await caches.open(V)).match(req)) || (await caches.match(req));

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  // keep this build and the build before it (a tab left open during a deploy may still ask for its code files), delete the rest
  const built = (k) => { const m = /^meetra-(\d+)-/.exec(k); return m ? Number(m[1]) : -1; };
  const others = (await caches.keys()).filter((k) => k !== V && /^meetra-\d+-/.test(k)).sort((a, b) => built(b) - built(a));
  const keep = others.length && built(others[0]) > 0 ? others[0] : null;
  for (const k of others) if (k !== keep) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(B + "/")) return;
  // The release probe must always reach the network; do not cache or fake a version when offline.
  if (url.pathname === B + "/app-version.json") return;
  // The deploy commit in the stylesheet URL identifies immutable content, just like hashed JS.
  const versionedCss = url.pathname === B + "/site.css" && /^[0-9a-f]{12}$/.test(url.searchParams.get("v") || "");
  if (HASHED.test(url.pathname) || versionedCss) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => save(e, req, r))));
  } else if (STATIC.test(url.pathname)) {
    e.respondWith(caches.open(V).then(async (c) => {
      const hit = await c.match(req);
      if (hit && url.pathname.startsWith(B + "/mobile-images/")) return hit;
      const net = fetch(req, { cache: "no-cache" }).then((r) => { if (r.ok) e.waitUntil(c.put(req, r.clone()).catch(() => {})); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net.catch(async () => (await caches.match(req)) || Response.error());
    }));
  } else if (req.mode === "navigate") {
    e.respondWith(fresh(e, req).catch(async () => (await offline(pageKey(req))) || (await offline(B + "/")) || Response.error()));
  } else if (DATA.test(url.pathname)) {
    e.respondWith(fresh(e, req).catch(async () => (await offline(req)) || Response.error()));
  }
});
