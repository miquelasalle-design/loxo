/** Transporte del viaje: tipos, orden de rutas, coste y comparación de abonos. Sin red: se puede probar. */
import data from "../data/fares.json" with { type: "json" };
import { haversine } from "./geo.ts";
import type { LatLon, Trip } from "./types.ts";

export type TMode = "pie" | "metro" | "tranvia" | "bus" | "tren" | "ferry" | "funicular";
export interface JStop extends LatLon { name: string }
export interface JLeg {
  mode: TMode; minutes: number; meters?: number; from: JStop; to: JStop; dep: string; arr: string;
  line?: string; color?: string; headsign?: string; operator?: string; stops?: string[]; live?: boolean; path: [number, number][];
}
/** `tarifa`: la da el operador para este trayecto. `referencia`: billete publicado por el operador, consultado en una fecha. */
export interface Fare { amount: number; currency: string; name?: string; kind: "tarifa" | "referencia"; source: string; url?: string }
export interface Journey { id: string; minutes: number; dep: string; arr: string; transfers: number; walkMin: number; walkM: number; legs: JLeg[]; fare?: Fare; next: string[]; live: boolean; provider: string; ref: string }
/** `ref`: fecha usada cuando los horarios del día pedido aún no están publicados. */
export interface Routes { journeys: Journey[]; date: string; ref?: string; fetchedAt: string }

export type Sort = "rapido" | "barato" | "transbordos" | "andar" | "comodo";
export const SORTS: Record<Sort, string> = { rapido: "Más rápido", barato: "Más barato", transbordos: "Menos transbordos", andar: "Menos a pie", comodo: "Más cómodo" };
export function sortJourneys(l: Journey[], by: Sort): Journey[] {
  const key: Record<Sort, (j: Journey) => number> = {
    rapido: (j) => j.minutes, barato: (j) => (j.fare?.amount ?? 1e6) * 1000 + j.minutes, transbordos: (j) => j.transfers * 1000 + j.minutes,
    andar: (j) => j.walkMin * 1000 + j.minutes, comodo: (j) => j.minutes + j.transfers * 8 + j.walkMin * 0.8,
  };
  return [...l].sort((a, b) => key[by](a) - key[by](b));
}

/* ---------- Títulos publicados por los operadores ---------- */

export interface Pass { name: string; kind: string; days?: number; trips?: number; prices: [string, number][]; note: string; within?: LatLon & { m: number } }
export interface CityFares { id: number; city: string; currency: string; url: string; source: string; single?: { name: string; prices: [string, number][]; note: string; modes: string[]; operators: string; covers: string }; passes: Pass[] }
export const FARES = data as unknown as { checked: string; cities: CityFares[] };
export const faresOf = (cityId: number) => FARES.cities.find((c) => c.id === cityId);
/** Precio vigente en una fecha; el más antiguo si es anterior a todos. */
export const priceOn = (p: [string, number][], date: string) => (p.filter(([d]) => d <= date).at(-1) ?? p[0])[1];

/** Tarifa de referencia para una ruta urbana, solo si todos los tramos son del operador que publica el billete. */
export function referenceFare(c: CityFares | undefined, legs: Pick<JLeg, "mode" | "operator">[], date: string): Fare | undefined {
  const s = c?.single, rides = legs.filter((l) => l.mode !== "pie");
  if (!c || !s || !rides.length || !rides.every((l) => s.modes.includes(l.mode) && (!s.operators || new RegExp(s.operators, "i").test(l.operator ?? "")))) return undefined;
  // El metro cuenta como un solo viaje aunque se cambie de línea.
  const vehicles = rides.filter((l, i) => !(i && l.mode === "metro" && rides[i - 1].mode === "metro")).length;
  if (s.covers === "vehiculo" && vehicles > 1) return undefined;
  return { amount: priceOn(s.prices, date), currency: c.currency, name: s.name, kind: "referencia", source: c.source, url: c.url };
}

/* ---------- Coste del viaje ---------- */

export interface Ride { day: number; date: string; stop: number; title: string; fare?: Fare; arrival?: boolean; ends: LatLon[] }
/** Trayectos en transporte público del itinerario, incluida la llegada al alojamiento. */
export function ridesOf(t: Trip): Ride[] {
  return t.days.flatMap((d, day) => d.items.flatMap((i) => [i.access?.leg, i.leg].flatMap((l, k) => (l?.mode === "transporte" && l.journey ? [{ day, date: d.date, stop: d.stop, title: i.title, fare: l.journey.fare, arrival: k === 0, ends: l.journey.legs.filter((x) => x.mode !== "pie").flatMap((x) => [x.from, x.to]) }] : []))));
}
const cents = (n: number) => Math.round(n * 100) / 100;
/** Suma por moneda, por persona. `missing`: trayectos sin precio conocido, que ni se suman ni se inventan. */
export function rideCost(rides: Ride[]) {
  const by = new Map<string, number>(); let missing = 0;
  for (const r of rides) if (r.fare) by.set(r.fare.currency, cents((by.get(r.fare.currency) ?? 0) + r.fare.amount)); else missing++;
  return { by, missing, count: rides.length };
}

export interface PassOption { pass: Pass; units: number; cost: number; diff: number }
/** Compara billetes sueltos con abonos en una parada del viaje, por persona. Si falta algún precio, no hay comparación.
 *  Quedan fuera los trayectos que el abono puede no cubrir: la llegada desde el aeropuerto y, en Londres, los que
 *  salen de la distancia al centro que con seguridad está en las zonas 1 y 2. `left` dice cuántos son. */
export function comparePasses(t: Trip, stop: number) {
  const f = faresOf(t.brief.stops[stop].city.id), all = ridesOf(t).filter((r) => r.stop === stop), area = f?.passes.find((p) => p.within)?.within;
  const rides = all.filter((r) => !r.arrival && (!area || r.ends.every((e) => haversine(e, area) <= area.m)));
  if (!f || !rides.length || rides.some((r) => r.fare?.currency !== f.currency)) return undefined;
  const singles = cents(rides.reduce((s, r) => s + r.fare!.amount, 0)), days = [...new Set(rides.map((r) => r.date))].sort();
  const options = f.passes.map((pass): PassOption => {
    let units = 0, cost = 0;
    if (pass.trips) { units = Math.ceil(rides.length / pass.trips); cost = units * priceOn(pass.prices, days[0]); }
    // Un tope no se compra: cada día se paga lo gastado hasta llegar a él.
    else if (pass.kind === "tope") { units = days.length; for (const d of days) cost += Math.min(priceOn(pass.prices, d), rides.filter((r) => r.date === d).reduce((x, r) => x + r.fare!.amount, 0)); }
    else for (let until = ""; ;) { const d = days.find((x) => x >= until); if (!d) break; units++; cost += priceOn(pass.prices, d); until = new Date(Date.parse(d + "T00:00:00Z") + pass.days! * 864e5).toISOString().slice(0, 10); }
    return { pass, units, cost: cents(cost), diff: cents(singles - cost) };
  }).sort((a, b) => a.cost - b.cost);
  return { fares: f, rides: rides.length, left: all.length - rides.length, singles, options };
}
