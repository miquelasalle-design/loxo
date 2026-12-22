// Sin conexión: páginas y datos ya visitados. Los viajes viven en IndexedDB.
const V = "loxo-v5", MAX = 800;
const CORE = ["/", "/viajes", "/guardados", "/mapa", "/explorar", "/nuevo", "/perfil", "/compartido"];

/* Guarda cada pantalla principal junto con los scripts y estilos que enlaza. Un fallo suelto no impide instalar. */
const precache = async () => {
  const c = await caches.open(V), assets = new Set();
  await Promise.allSettled(CORE.map(async (p) => {
    const res = await fetch(p);
    if (!res.ok) return;
    for (const m of (await res.clone().text()).matchAll(/\/_next\/static\/[\w./~-]+\.(?:js|css|woff2)/g)) assets.add(m[0]);
    await c.put(p, res);
  }));
  // Las piezas que se cargan bajo demanda (el mapa, el globo) solo aparecen citadas dentro de los scripts.
  const seen = new Set();
  for (let todo = [...assets]; todo.length;) {
    todo.forEach((a) => seen.add(a));
    await Promise.allSettled(todo.filter((a) => a.endsWith(".js")).map(async (a) => {
      for (const m of (await (await fetch(a)).text()).matchAll(/static\/(?:immutable\/)?chunks\/[\w.~-]+\.(?:js|css)/g)) assets.add("/_next/" + m[0]);
    }));
    todo = [...assets].filter((a) => !seen.has(a));
  }
  await Promise.allSettled([...assets, "/maplibre-gl-worker.mjs", "/icon.svg"].map((a) => c.add(a)));
};
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(precache()); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())));

const put = async (req, res) => {
  const c = await caches.open(V);
  await c.put(req, res);
  const k = await c.keys();
  if (k.length > MAX) await Promise.all(k.filter((x) => !CORE.includes(new URL(x.url).pathname)).slice(0, k.length - MAX).map((x) => c.delete(x)));
};
// Next pide datos internos a la misma dirección con ?_rsc: nunca deben servirse como página.
const isData = (u) => u.searchParams.has("_rsc");
const page = async (u) => {
  const c = await caches.open(V), k = await c.keys();
  const hit = k.find((x) => { const y = new URL(x.url); return y.origin === u.origin && y.pathname === u.pathname && !isData(y); });
  return (hit && (await c.match(hit, { ignoreVary: true }))) || c.match("/", { ignoreVary: true });
};

self.addEventListener("fetch", (e) => {
  const { request: r } = e, u = new URL(r.url);
  if (r.method !== "GET" || !u.protocol.startsWith("http")) return;
  const own = u.origin === location.origin;
  // Inmutables y teselas: primero la caché.
  if ((own && u.pathname.startsWith("/_next/static/")) || /openfreemap\.org$/.test(u.host) || (r.destination === "image" && /wikimedia\.org$/.test(u.host))) {
    e.respondWith(caches.match(r, { ignoreVary: true }).then((hit) => hit || fetch(r).then((res) => { if (res.ok || res.type === "opaque") e.waitUntil(put(r, res.clone())); return res; })));
    return;
  }
  // Los datos internos no se guardan: sin red, Next recarga la página y se sirve la copia HTML.
  if (!own || isData(u)) return;
  // Páginas y datos: primero la red; si falla, la última copia.
  e.respondWith(fetch(r).then((res) => { if (res.ok) e.waitUntil(put(r, res.clone())); return res; })
    .catch(async () => (r.mode === "navigate" ? await page(u) : await caches.match(r, { ignoreVary: true })) || Response.error()));
});
