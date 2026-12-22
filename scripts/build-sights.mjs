// Genera data/sights/<id>.json: lugares de interés (Wikipedia, Wikidata, Commons) de cada destino del catálogo.
// Va despacio a propósito para respetar el cupo de Wikimedia, y puede interrumpirse: continúa donde lo dejó.
// Uso: node scripts/build-sights.mjs [--todo]   (--todo rehace también los existentes)
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { wikiSights } from "../lib/server/providers.ts";

const { destinations } = JSON.parse(await readFile("data/catalog.json", "utf8"));
await mkdir("data/sights", { recursive: true });
// Excepciones: Tokio, cuyo punto oficial cae lejos del centro histórico, y destinos de naturaleza, con los lugares más dispersos.
const CENTER = { 1850147: { lat: 35.69, lon: 139.755, km: 9 }, 7647007: { lat: -41.14557, lon: -71.30822, km: 25 }, 6204696: { lat: -45.03023, lon: 168.6627, km: 25 } };
let failed = 0;
for (const d of destinations) {
  const file = `data/sights/${d.id}.json`;
  if (!process.argv.includes("--todo") && await access(file).then(() => true, () => false)) continue;
  for (let i = 0; ; i++) {
    try {
      const list = await wikiSights(CENTER[d.id] ?? d, CENTER[d.id]?.km ?? 7);
      if (list.length < 5) throw new Error(`solo ${list.length} lugares`);
      if (!list.some((p) => p.photo)) throw new Error("sin fotos: Commons no ha respondido");
      await writeFile(file, JSON.stringify(list));
      console.log(d.name, list.length, "con foto", list.filter((p) => p.photo).length, "|", list.slice(0, 6).map((p) => p.name).join(", "));
      break;
    } catch (e) {
      if (i >= 4 || /solo/.test(e.message)) { console.error("FALLO", d.name, e.message); failed++; break; }
      await new Promise((s) => setTimeout(s, 62000));
    }
  }
}
process.exitCode = failed ? 1 : 0;
