/**
 * Transporte público. Londres: API de TfL, con la tarifa de cada trayecto. Resto del mundo: Transitous (MOTIS),
 * que reúne los horarios abiertos (GTFS y GTFS-Realtime) de los operadores; algunos incluyen tarifas.
 * Nada se completa a mano: sin horarios no hay ruta y sin tarifa publicada no hay precio.
 */
import catalog from "../../data/catalog.json" with { type: "json" };
import { addDays, fmtTime, haversine, nowIn, zoned } from "../geo.ts";
import { faresOf, referenceFare, type Fare, type JLeg, type Journey, type Routes, type TMode } from "../transport.ts";
import type { LatLon, Place } from "../types.ts";
import { getJSON } from "./http.ts";
import { base, replaced } from "./sources.ts";

const inLondon = (p: LatLon) => p.lat > 51.28 && p.lat < 51.7 && p.lon > -0.52 && p.lon < 0.33;
const thin = (l: [number, number][]) => { const k = Math.ceil(l.length / 160); return l.filter((_, i) => i % k === 0 || i === l.length - 1).map(([x, y]): [number, number] => [+x.toFixed(5), +y.toFixed(5)]); };

export async function transit(a: LatLon, b: LatLon, o: { date: string; minutes: number; tz: string }): Promise<Routes> {
  const today = nowIn(o.tz).date;
  let date = o.date, ref: string | undefined;
  // Los horarios se publican con pocas semanas de antelación: para fechas lejanas se usa el mismo día de la semana más próximo, y se avisa.
  if (date < today || date > addDays(today, 9)) {
    const dow = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
    date = ref = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).find((d) => dow(d) === dow(o.date))!;
  }
  const ttl = date === today ? 90 : 12 * 3600;
  const got = inLondon(a) && inLondon(b) ? await tfl(a, b, date, o.minutes, ttl).catch(() => motis(a, b, date, o, ttl)) : await motis(a, b, date, o, ttl);
  // Las tarifas publicadas son las de la fecha del viaje, no las del día de referencia.
  const city = catalog.destinations.find((d) => haversine(d, a) < 10000 && haversine(d, b) < 10000);
  const journeys = got.journeys.map((j) => ({ ...j, fare: referenceFare(city && faresOf(city.id), j.legs, o.date) ?? j.fare }));
  return { journeys: group(journeys), date: o.date, ref, fetchedAt: got.fetchedAt };
}

/** Une las salidas de una misma combinación de líneas: queda la primera, con las siguientes como dato. */
function group(l: Journey[]): Journey[] {
  const by = new Map<string, Journey>();
  for (const j of l) {
    const k = j.legs.filter((x) => x.mode !== "pie").map((x) => `${x.mode}${x.line}${x.from.name}${x.to.name}`).join("|"), had = by.get(k);
    if (!had) by.set(k, j); else if (!had.next.includes(j.dep) && j.dep !== had.dep && had.next.length < 3) had.next.push(j.dep);
  }
  return [...by.values()].slice(0, 6);
}

const finish = (legs: JLeg[], x: Pick<Journey, "minutes" | "provider" | "ref"> & { fare?: Fare }): Journey => {
  const walk = legs.filter((l) => l.mode === "pie"), rides = legs.filter((l) => l.mode !== "pie");
  return {
    ...x, id: rides.map((r) => r.line).join("-") + legs[0].dep, dep: legs[0].dep, arr: legs[legs.length - 1].arr, transfers: Math.max(0, rides.length - 1),
    walkMin: walk.reduce((s, l) => s + l.minutes, 0), walkM: Math.round(walk.reduce((s, l) => s + (l.meters ?? 0), 0)), legs, next: [], live: rides.some((r) => r.live),
  };
};

/* ---------- Transitous (MOTIS) ---------- */

/** Con un servidor propio, los datos ya no son de Transitous: se cita la página de fuentes que se indique. */
const motisSource = () => (replaced("transit") ? { provider: "MOTIS", ref: process.env.MOTIS_SOURCES_URL || "/fuentes" } : { provider: "Transitous", ref: "https://transitous.org/sources/" });

interface MPlace { name: string; lat: number; lon: number }
interface MLeg { mode: string; from: MPlace; to: MPlace; startTime: string; endTime: string; duration: number; distance?: number; realTime?: boolean; routeShortName?: string; displayName?: string; routeColor?: string; headsign?: string; agencyName?: string; intermediateStops?: MPlace[]; legGeometry: { points: string; precision?: number } }
interface MProduct { name: string; amount: number; currency: string }
interface MItin { duration: number; legs: MLeg[]; fareTransfers?: { rule?: string; transferProducts?: MProduct[]; effectiveFareLegProducts: MProduct[][][] }[] }

const MMODE: Record<string, TMode | undefined> = { WALK: "pie", SUBWAY: "metro", METRO: "metro", TRAM: "tranvia", BUS: "bus", COACH: "bus", FERRY: "ferry", FUNICULAR: "funicular", AERIAL_LIFT: "funicular", CABLE_CAR: "funicular", RAIL: "tren", HIGHSPEED_RAIL: "tren", LONG_DISTANCE: "tren", NIGHT_RAIL: "tren", REGIONAL_RAIL: "tren", REGIONAL_FAST_RAIL: "tren", SUBURBAN: "tren" };

export function decode(s: string, precision = 6): [number, number][] {
  const out: [number, number][] = [], f = 10 ** precision; let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, sh = 0, b: number; do { b = s.charCodeAt(i++) - 63; r += (b & 31) * 2 ** sh; sh += 5; } while (b >= 32); return r % 2 ? -(r + 1) / 2 : r / 2; };
  while (i < s.length) { lat += next(); lon += next(); out.push([lon / f, lat / f]); }
  return out;
}

/** Suma la opción más barata de cada tramo. Si a alguno le falta tarifa, no hay precio total. */
export function motisFare(it: Pick<MItin, "fareTransfers">): Fare | undefined {
  let sum = 0, currency = ""; const names = new Set<string>();
  const add = (l: MProduct[]) => { for (const p of l) { if (currency && p.currency !== currency) return false; currency = p.currency; sum += p.amount; names.add(p.name); } return true; };
  for (const t of it.fareTransfers ?? []) {
    if (t.rule === "AB" && !t.transferProducts?.length) return undefined;
    if (t.transferProducts && !add(t.transferProducts)) return undefined;
    for (const alts of t.rule === "AB" ? [] : t.rule === "A_AB" ? t.effectiveFareLegProducts.slice(0, 1) : t.effectiveFareLegProducts) {
      const best = alts.filter((a) => a.length).sort((x, y) => x.reduce((s, p) => s + p.amount, 0) - y.reduce((s, p) => s + p.amount, 0))[0];
      if (!best || !add(best)) return undefined;
    }
  }
  return currency && sum > 0 ? { amount: Math.round(sum * 100) / 100, currency, name: [...names].join(" + "), kind: "tarifa", source: `Operador, vía ${motisSource().provider}` } : undefined;
}

async function motis(a: LatLon, b: LatLon, date: string, o: { minutes: number; tz: string }, ttl: number) {
  // Los márgenes a pie amplios hacen falta en aeropuertos y parques, donde la parada no está en la puerta.
  const q = new URLSearchParams({ fromPlace: `${a.lat.toFixed(5)},${a.lon.toFixed(5)}`, toPlace: `${b.lat.toFixed(5)},${b.lon.toFixed(5)}`, time: zoned(date, o.minutes, o.tz).toISOString(), withFares: "true", numItineraries: "6", maxMatchingDistance: "400", maxPreTransitTime: "1800", maxPostTransitTime: "1800" });
  const { data, fetchedAt } = await getJSON<{ itineraries: MItin[] }>(`${base("transit")}/api/v5/plan?${q}`, { ttl, timeout: 20000, valid: (d) => Array.isArray((d as { itineraries?: unknown }).itineraries) });
  const at = (iso: string) => fmtTime(nowIn(o.tz, new Date(iso)).minutes);
  const name = (p: MPlace) => (p.name === "START" ? "Salida" : p.name === "END" ? "Destino" : p.name);
  const journeys = data.itineraries.flatMap((it): Journey[] => {
    if (it.legs.some((l) => !MMODE[l.mode]) || !it.legs.some((l) => l.mode !== "WALK")) return [];
    const legs = it.legs.filter((l) => l.mode !== "WALK" || l.duration >= 30).map((l): JLeg => {
      const mode = MMODE[l.mode]!;
      return {
        mode, minutes: Math.max(1, Math.round(l.duration / 60)), meters: l.distance, from: { name: name(l.from), lat: l.from.lat, lon: l.from.lon }, to: { name: name(l.to), lat: l.to.lat, lon: l.to.lon },
        dep: at(l.startTime), arr: at(l.endTime), path: thin(decode(l.legGeometry.points, l.legGeometry.precision)),
        ...(mode === "pie" ? {} : { line: l.displayName || l.routeShortName || undefined, color: /^#?[\da-f]{6}$/i.test(l.routeColor ?? "") ? "#" + l.routeColor!.replace("#", "") : undefined, headsign: l.headsign, operator: l.agencyName, stops: (l.intermediateStops ?? []).map((s) => s.name), live: !!l.realTime }),
      };
    });
    return [finish(legs, { minutes: Math.round(it.duration / 60), fare: motisFare(it), provider: motisSource().provider, ref: motisSource().ref })];
  });
  return { journeys, fetchedAt };
}

/* ---------- Estaciones de un aeropuerto ---------- */

/** Un aeropuerto ocupa kilómetros: la ruta sale de la estación de cada terminal, no del centro de las pistas. */
export async function terminals(at: LatLon): Promise<Place[]> {
  const d = 0.028, e = d / Math.cos((at.lat * Math.PI) / 180);
  const { data, fetchedAt } = await getJSON<{ name: string; lat: number; lon: number; modes?: string[]; importance?: number }[]>(
    `${base("transit")}/api/v1/map/stops?min=${(at.lat - d).toFixed(3)},${(at.lon - e).toFixed(3)}&max=${(at.lat + d).toFixed(3)},${(at.lon + e).toFixed(3)}`, { ttl: 30 * 86400, timeout: 15000, valid: Array.isArray });
  const out: (Place & { w: number })[] = [];
  for (const s of data.filter((x) => (x.modes ?? []).some((m) => m !== "WALK" && m !== "AIRPLANE" && MMODE[m] && MMODE[m] !== "bus")).sort((a, b) => b.name.length - a.name.length)) {
    if (!/a[eéè]r[oó]p|airport|terminal|flughafen|luchthaven|lufthavn|havaliman|空港|공항/i.test(s.name)) continue;
    const same = out.find((p) => haversine(p, s) < 300), w = (s.importance ?? 0) + (s.modes!.every((m) => m === "TRAM") ? 0 : 1);
    if (same) { if (w > same.w) Object.assign(same, { lat: s.lat, lon: s.lon, w }); continue; }
    out.push({ id: `stop:${s.lat.toFixed(5)},${s.lon.toFixed(5)}`, name: short(s.name), category: "transporte", lat: s.lat, lon: s.lon, w, source: { provider: motisSource().provider, ref: motisSource().ref, fetchedAt, status: "consultado" } } as Place & { w: number });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 5).map(({ w: _, ...p }) => p as Place);
}

/* ---------- Transport for London ---------- */

interface TPoint { commonName: string; lat: number; lon: number }
interface TLeg { duration: number; distance?: number; mode: { id: string }; departureTime: string; arrivalTime: string; departurePoint: TPoint; arrivalPoint: TPoint; routeOptions?: { name?: string; directions?: string[]; lineIdentifier?: { id: string; name: string } }[]; path: { lineString: string; stopPoints?: { name: string }[] } }
const TMODE: Record<string, TMode | undefined> = { walking: "pie", tube: "metro", dlr: "metro", "elizabeth-line": "tren", overground: "tren", "national-rail": "tren", tram: "tranvia", bus: "bus", "river-bus": "ferry", "cable-car": "funicular" };
/** Colores oficiales de las líneas. */
const TCOLOR: Record<string, string> = { bakerloo: "#B26300", central: "#DC241F", circle: "#FFC80A", district: "#007D32", "hammersmith-city": "#F589A6", jubilee: "#838D93", metropolitan: "#9B0058", northern: "#000000", piccadilly: "#0019A8", victoria: "#039BE5", "waterloo-city": "#76D0BD", dlr: "#00AFAD", elizabeth: "#60399E", tram: "#5FB526" };
const short = (s: string) => s.replace(/ (Underground|DLR|Rail) Station$/, "");

async function tfl(a: LatLon, b: LatLon, date: string, minutes: number, ttl: number) {
  const key = process.env.TFL_APP_KEY ? `&app_key=${process.env.TFL_APP_KEY}` : "";
  const { data, fetchedAt } = await getJSON<{ journeys: { duration: number; fare?: { totalCost?: number }; legs: TLeg[] }[] }>(
    `https://api.tfl.gov.uk/Journey/JourneyResults/${a.lat.toFixed(5)},${a.lon.toFixed(5)}/to/${b.lat.toFixed(5)},${b.lon.toFixed(5)}?mode=tube,bus,dlr,overground,elizabeth-line,tram,walking&date=${date.replace(/-/g, "")}&time=${fmtTime(minutes).replace(":", "")}${key}`,
    { ttl, timeout: 20000, valid: (d) => Array.isArray((d as { journeys?: unknown }).journeys) });
  const journeys = data.journeys.flatMap((j): Journey[] => {
    if (j.legs.some((l) => !TMODE[l.mode.id]) || !j.legs.some((l) => l.mode.id !== "walking")) return [];
    const legs = j.legs.map((l): JLeg => {
      const mode = TMODE[l.mode.id]!, r = l.routeOptions?.[0], id = r?.lineIdentifier?.id ?? "", p = (x: TPoint) => ({ name: short(x.commonName), lat: x.lat, lon: x.lon });
      return {
        mode, minutes: l.duration, meters: l.distance, from: p(l.departurePoint), to: p(l.arrivalPoint), dep: l.departureTime.slice(11, 16), arr: l.arrivalTime.slice(11, 16),
        path: thin((JSON.parse(l.path.lineString || "[]") as [number, number][]).map(([y, x]) => [x, y])),
        ...(mode === "pie" ? {} : { line: r?.lineIdentifier?.name ?? r?.name, color: TCOLOR[id] ?? (l.mode.id === "bus" ? "#DC241F" : undefined), headsign: r?.directions?.[0] && short(r.directions[0]), operator: "Transport for London", stops: (l.path.stopPoints ?? []).slice(0, -1).map((s) => short(s.name)), live: false }),
      };
    });
    const pence = j.fare?.totalCost;
    return [finish(legs, { minutes: j.duration, fare: pence ? { amount: pence / 100, currency: "GBP", name: "Oyster o tarjeta sin contacto", kind: "tarifa", source: "Transport for London" } : undefined, provider: "TfL Open Data", ref: "https://tfl.gov.uk/info-for/open-data-users/" })];
  });
  if (!journeys.length) throw new Error("sin rutas");
  return { journeys, fetchedAt };
}
