import data from "@/data/catalog.json";
import { haversine } from "./geo";
import type { CatalogDestination, City, LatLon } from "./types";

export const catalog = data.destinations as CatalogDestination[];
export const climateSource = data.climateSource;
export const byId = (id: number) => catalog.find((d) => d.id === id);

export const STYLES: Record<string, string> = {
  ciudad: "Grandes ciudades", cultura: "Cultura e historia", gastronomia: "Comer bien", arquitectura: "Arquitectura",
  playa: "Playa y costa", naturaleza: "Naturaleza", aventura: "Aventura", tranquilo: "Con calma",
};
export const MONTH = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export type Warmth = "fresco" | "templado" | "calor" | "igual";
const IDEAL: Record<Exclude<Warmth, "igual">, number> = { fresco: 11, templado: 22, calor: 30 };

/** Afinidad 0–100 con lo pedido. Clasificación propia sobre clima histórico y distancia; no usa precios. */
export function match(d: CatalogDestination, o: { styles: string[]; month: number; warmth: Warmth; origin?: LatLon; maxKm?: number }) {
  const c = d.climate![o.month], reasons: string[] = [];
  const hit = o.styles.filter((s) => d.tags.includes(s));
  const style = o.styles.length ? hit.length / o.styles.length : 0.7;
  if (hit.length) reasons.push(hit.map((s) => STYLES[s].toLowerCase()).join(", "));
  const temp = o.warmth === "igual" ? 1 : Math.max(0, 1 - Math.abs(c.hi - IDEAL[o.warmth]) / 15);
  const dry = 1 - Math.min(1, c.wet / 20);
  reasons.push(`${c.lo}–${c.hi} °C y ${c.wet} ${c.wet === 1 ? "día" : "días"} con lluvia en ${MONTH[o.month]}`);
  const km = o.origin ? haversine(o.origin, d) / 1000 : undefined;
  if (km !== undefined) reasons.push(`a ${Math.round(km).toLocaleString("es")} km en línea recta`);
  const tooFar = km !== undefined && o.maxKm !== undefined && km > o.maxKm;
  return { d, km, tooFar, reasons, value: Math.round(100 * (0.45 * style + 0.35 * temp + 0.2 * dry)) };
}

export const asCity = ({ id, name, country, cc, lat, lon, tz }: City): City => ({ id, name, country, cc, lat, lon, tz });
export const savedCity = (d: CatalogDestination) => ({ id: `city:${d.id}`, name: d.name, lat: d.lat, lon: d.lon, collection: "Quiero visitar", photo: d.photo, cityId: d.id, subtitle: d.country });
