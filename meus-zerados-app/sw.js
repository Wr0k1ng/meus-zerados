/* Meus Zerados: service worker. Guarda o app no aparelho para abrir sem internet. */
const VERSION = "826f33cace";
const CORE = "zerados-core-" + VERSION;
const FONTS = "zerados-fonts-v1";
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Inter:wght@400;500;600&display=swap";
const SHELL = [
  "./", "index.html", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png",
  "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    try { await Promise.race([precacheFonts(), new Promise((r) => setTimeout(r, 10000))]); } catch (e) {}
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.indexOf("zerados-core-") === 0 && k !== CORE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) event.respondWith(appResponse(event, req));
  else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") event.respondWith(fontResponse(req));
});

/* App files: serve from the device, refresh in the background for next time. */
async function appResponse(event, req) {
  const cache = await caches.open(CORE);
  let hit = await cache.match(req, { ignoreSearch: true });
  if (!hit && req.mode === "navigate") hit = await cache.match("index.html");
  const refresh = fetch(req).then((res) => {
    if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { event.waitUntil(refresh); return hit; }
  return (await refresh) || Response.error();
}

/* Fonts: keep what was downloaded once. */
async function fontResponse(req) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return Response.error();
  }
}

/* On install, fetch the Latin font files so the first offline visit already looks right. */
async function precacheFonts() {
  const cache = await caches.open(FONTS);
  let css = await cache.match(FONT_CSS);
  if (!css) {
    const res = await fetch(FONT_CSS);
    if (!res.ok) return;
    await cache.put(FONT_CSS, res.clone());
    css = res;
  }
  const text = await css.clone().text();
  const parts = text.split(/\/\*\s*([a-z-]+)\s*\*\//);
  const urls = [];
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i] !== "latin" && parts[i] !== "latin-ext") continue;
    const re = /url\((['"]?)(https:[^)'"]+)\1\)/g;
    let m;
    while ((m = re.exec(parts[i + 1]))) urls.push(m[2]);
  }
  await Promise.all(urls.map(async (u) => {
    try {
      if (await cache.match(u)) return;
      const r = await fetch(u);
      if (r.ok) await cache.put(u, r);
    } catch (e) {}
  }));
}
