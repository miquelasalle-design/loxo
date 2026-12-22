// Genera public/models/<id>.json: monumentos en 3D a partir de los volúmenes que documenta OpenStreetMap
// (building:part con altura, base, color y forma de cubierta). Geometría real y georreferenciada, licencia ODbL.
// Si un monumento no tiene volúmenes documentados NO se genera nada: la app lo muestra sin modelo.
// Uso: node scripts/build-models.mjs [--todo]
import { access, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { slices, ringsOf, centroid, meters } from "./model-geometry.mjs";

// id de Wikidata, nombre, centro y radio en metros que ocupa.
const LIST = [
  ["Q41225", "Big Ben", 51.50073, -0.12463, 13], ["Q83125", "Tower Bridge", 51.50555, -0.07536, 140], ["Q160659", "London Eye", 51.50333, -0.11955, 75],
  ["Q173882", "Catedral de San Pablo", 51.51384, -0.09835, 95], ["Q18536", "The Shard", 51.5045, -0.0865, 45],
  ["Q243", "Torre Eiffel", 48.85837, 2.29448, 85], ["Q64436", "Arco de Triunfo", 48.87379, 2.29503, 35], ["Q19675", "Museo del Louvre", 48.8611, 2.3358, 60], ["Q2981", "Notre-Dame", 48.85296, 2.34987, 75],
  ["Q48435", "Sagrada Família", 41.40363, 2.17436, 85], ["Q461371", "Casa Batlló", 41.39164, 2.16477, 20], ["Q207870", "Casa Milà", 41.39526, 2.16191, 32],
  ["Q10285", "Coliseo", 41.89021, 12.49223, 110], ["Q12512", "Basílica de San Pedro", 41.90222, 12.45333, 115], ["Q9202", "Estatua de la Libertad", 40.68925, -74.0445, 45], ["Q9188", "Empire State Building", 40.74844, -73.98566, 60],
  ["Q215003", "Torre de Belém", 38.69158, -9.21597, 30],
];
const HOSTS = ["overpass-api.de", "overpass.kumi.systems", "overpass.private.coffee", "maps.mail.ru/osm/tools"];
const UA = { "User-Agent": "LoxoTravelApp/0.2 (one-off model build)", "Content-Type": "application/x-www-form-urlencoded" };
const wait = (ms) => new Promise((s) => setTimeout(s, ms));

async function overpass(q) {
  for (let i = 0; i < 24; i++) {
    const h = HOSTS[i % HOSTS.length];
    try {
      const r = await fetch(`https://${h}${h.includes("/") ? "/overpass" : ""}/api/interpreter`, { method: "POST", headers: UA, body: "data=" + encodeURIComponent(`[out:json][timeout:25];${q}`), signal: AbortSignal.timeout(30000) });
      const t = await r.text();
      if (r.ok && t[0] === "{") { const d = JSON.parse(t); if (!/error|timed out/i.test(d.remark ?? "")) return d; }
    } catch { /* siguiente servidor */ }
    if (i % HOSTS.length === HOSTS.length - 1) await wait(20000);
  }
  throw new Error("ningún servidor Overpass responde");
}

await mkdir("public/models", { recursive: true });
const all = process.argv.includes("--todo");
for (const [id, name, lat, lon, r] of LIST) {
  const file = `public/models/${id}.json`;
  if (!all && await access(file).then(() => true, () => false)) continue;
  try {
    const d = await overpass(`(way["building:part"](around:${r},${lat},${lon});relation["building:part"](around:${r},${lat},${lon});way[building](around:${Math.min(r, 25)},${lat},${lon});relation[building](around:${Math.min(r, 25)},${lat},${lon}););out geom;`);
    const inside = d.elements.filter((e) => ringsOf(e).length && meters(centroid(ringsOf(e)[0][0]), [lon, lat]) <= r);
    const parts = inside.filter((e) => e.tags["building:part"] && e.tags["building:part"] !== "no");
    // Sin volúmenes, el contorno con altura sirve si el propio edificio lleva el identificador del monumento.
    const use = parts.length ? parts : inside.filter((e) => e.tags.wikidata === id && e.tags.height);
    const features = use.flatMap(slices);
    if (!features.length) { console.log("SIN MODELO", name); continue; }
    const top = Math.max(...features.map((f) => f.properties.h));
    await writeFile(file, JSON.stringify({ type: "FeatureCollection", id, name, center: [lon, lat], radius: r, height: Math.round(top), parts: use.length, fetchedAt: new Date().toISOString().slice(0, 10), features }));
    console.log(name, "volúmenes", use.length, "capas", features.length, "altura", top);
  } catch (e) { console.log("FALLO", name, e.message); }
  await wait(1500);
}
const index = [];
for (const f of (await readdir("public/models")).filter((x) => /^Q\d+\.json$/.test(x))) {
  const { id, name, center, radius, height, parts, fetchedAt } = JSON.parse(await readFile(`public/models/${f}`, "utf8"));
  index.push({ id, name, center, radius, height, parts, fetchedAt });
}
await writeFile("data/landmarks.json", JSON.stringify(index, null, 1));
console.log(index.length, "modelos");
