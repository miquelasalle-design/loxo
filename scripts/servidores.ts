// Comprueba, ciudad a ciudad, que transporte, direcciones y rutas responden con datos. Usa la configuración de la app.
import { existsSync, readFileSync } from "node:fs";
import { base, replaced, type SourceId } from "../lib/server/sources.ts";

for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
const UA = { "User-Agent": process.env.LOXO_USER_AGENT || "LoxoTravelApp/0.1 (check)" };
const get = async (url: string) => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
const list = JSON.parse(readFileSync("data/transporte.json", "utf8")).ciudades as { id: number; ciudad: string }[];
const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")).destinations as { id: number; lat: number; lon: number }[];

for (const id of ["transit", "geocoder", "routing"] as SourceId[]) console.log(`${id}: ${replaced(id) ? "servidor propio" : "servidor PÚBLICO, no apto para uso comercial"}`);
let bad = 0;
const check = async (what: string, run: () => Promise<string | false>) => {
  const t = Date.now(), r = await run().catch((e: Error) => { console.log(`  FALLO  ${what}: ${e.message}`); return null; });
  if (r === null) { bad++; return; }
  if (!r) { bad++; console.log(`  VACÍO  ${what}`); } else console.log(`  bien   ${what}: ${r} (${Date.now() - t} ms)`);
};
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10) + "T10:00:00Z";
for (const c of list) {
  const { lat, lon } = catalog.find((d) => d.id === c.id)!, to = { lat: lat + 0.02, lon: lon + 0.025 };
  console.log("\n" + c.ciudad);
  await check("direcciones", async () => { const n = (await get(`${base("geocoder")}/reverse?lat=${lat}&lon=${lon}&radius=1&limit=10&osm_tag=amenity:cafe`)).features.length; return n > 0 && n + " cafés cerca"; });
  for (const m of ["foot", "bike", "car"]) await check("ruta " + m, async () => { const d = await get(`${base("routing").replace("{mode}", m)}/route/v1/driving/${lon},${lat};${to.lon},${to.lat}?overview=false`); return d.code === "Ok" && Math.round(d.routes[0].duration / 60) + " min"; });
  await check("transporte", async () => { const d = await get(`${base("transit")}/api/v5/plan?fromPlace=${lat},${lon}&toPlace=${to.lat},${to.lon}&time=${tomorrow}&withFares=true`); return d.itineraries.length > 0 && d.itineraries.length + " opciones"; });
}
console.log(bad ? `\n${bad} comprobaciones sin resultado.` : "\nTodo responde.");
process.exitCode = bad ? 1 : 0;
