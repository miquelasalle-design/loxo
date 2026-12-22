"use client";
/** Operaciones sobre un viaje. Las usan por igual la interfaz y el copiloto. */
import { api } from "./client";
import { haversine, nowIn } from "./geo";
import { openCheck } from "./hours";
import { estimateLeg, retimeDay, VISIT, type LegFn } from "./planner";
import type { Route } from "./server/providers";
import { getTrip, updateTrip } from "./store";
import type { Journey, Routes } from "./transport";
import type { LatLon, Leg, Place, Trip, TripDay, TripItem } from "./types";

export interface Segment { coords: [number, number][]; color?: string; walk?: boolean }
const real = new Map<string, Leg & { line?: [number, number][] }>();
const p5 = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
export const pairKey = (a: LatLon, b: LatLon) => `${p5(a)};${p5(b)}`;

/** Lo elegido por la persona manda; después la ruta real conocida, y si no, la estimación. */
const legFor = (t: Trip): LegFn => { const est = estimateLeg((t.brief.maxWalkKm * 1000) / 2); return (a, b) => { const mine = t.legs?.[pairKey(a, b)]; if (mine) return mine; const r = real.get(pairKey(a, b)); if (!r) return est(a, b); const { line: _, ...leg } = r; return leg; }; };

export const baseOf = (t: Trip, d: TripDay): LatLon => t.brief.stops[d.stop].lodging ?? t.brief.stops[d.stop].city;
export function pairs(t: Trip, day: TripDay) {
  let prev: LatLon = baseOf(t, day);
  return day.items.flatMap((i) => { if (!i.place) return []; const p = { a: prev, b: i.place, item: i }; prev = i.place; return p.item.kind === "traslado" ? [] : [p]; });
}
function seed(t: Trip, day: TripDay) {
  for (const { a, b, item } of pairs(t, day)) if (item.leg?.status === "calculado" && !item.leg.chosen && !real.has(pairKey(a, b))) real.set(pairKey(a, b), item.leg);
}

export function retimed(t: Trip, i: number): Trip {
  const d = retimeDay(t, i, legFor(t), openCheck(t.brief.stops[t.days[i].stop].city.cc));
  return { ...t, days: t.days.map((x, j) => (j === i ? d : x)) };
}

/** Edita una o varias jornadas y recalcula solo esas. */
export function editDays(id: string, idx: number[], fn: (d: TripDay, i: number) => TripDay) {
  updateTrip(id, (t) => {
    idx.forEach((i) => seed(t, t.days[i]));
    let n: Trip = { ...t, days: t.days.map((d, i) => (idx.includes(i) ? fn(d, i) : d)) };
    idx.forEach((i) => { n = retimed(n, i); });
    return n;
  });
}

export const journeyLeg = (j: Journey): Leg => ({ meters: Math.round(j.legs.reduce((s, l) => s + (l.meters ?? 0), 0)), minutes: j.minutes, mode: "transporte", status: "calculado", journey: j });
export const journeyPaths = (j: Journey): Segment[] => j.legs.map((l) => ({ coords: l.path, color: l.color, walk: l.mode === "pie" }));
export const findRoutes = (a: LatLon, b: LatLon, date: string, min: number, tz: string, signal?: AbortSignal) => api<Routes>("transit", { from: p5(a), to: p5(b), date, min: Math.max(0, Math.min(1439, Math.round(min))), tz }, signal);

const osrm = async (a: LatLon, b: LatLon, mode: Leg["mode"]) => {
  const r = await api<Route>("route", { mode: mode === "pie" ? "foot" : mode === "bici" ? "bike" : "car", pts: `${p5(a)};${p5(b)}` });
  // En coche se añaden 5 minutos de margen para subir y aparcar.
  return { meters: Math.round(r.meters), minutes: Math.max(1, Math.round(r.minutes + (mode === "coche" ? 5 : 0))), mode, status: "calculado" as const, line: r.line };
};
const lines = new Map<string, [number, number][]>();

/**
 * Consulta las rutas reales de una jornada y devuelve su trazado. Los tramos largos prueban primero
 * el transporte público; si no hay horarios publicados, quedan en coche o taxi.
 */
export async function loadLegs(t: Trip, i: number): Promise<{ paths: Segment[]; changed: boolean }> {
  const est = estimateLeg((t.brief.maxWalkKm * 1000) / 2), day = t.days[i], tz = t.brief.stops[day.stop].city.tz;
  let changed = false;
  const out = await Promise.all(pairs(t, day).map(async ({ a, b, item }): Promise<Segment[]> => {
    const key = pairKey(a, b), mine = t.legs?.[key];
    if (haversine(a, b) < 25) return [];
    if (mine?.journey) return journeyPaths(mine.journey);
    if (mine) {
      if (!lines.has(key + mine.mode)) try { lines.set(key + mine.mode, (await osrm(a, b, mine.mode)).line); } catch { return []; }
      return [{ coords: lines.get(key + mine.mode)!, walk: mine.mode === "pie" }];
    }
    let r = real.get(key);
    if (!r?.line && !r?.journey) {
      const mode = est(a, b).mode;
      if (mode === "coche") try {
        const { journeys } = await findRoutes(a, b, day.date, item.start - 25, tz), best = [...journeys].sort((x, y) => x.minutes + x.transfers * 6 - y.minutes - y.transfers * 6)[0];
        if (best && best.minutes <= 90) real.set(key, r = journeyLeg(best));
      } catch { if (item.leg?.journey) return journeyPaths(item.leg.journey); /* sin red vale el último guardado; sin horarios se prueba en coche */ }
      if (!r?.journey) try { real.set(key, r = await osrm(a, b, mode)); } catch { return []; }
    }
    if (item.leg && (item.leg.status !== "calculado" || item.leg.mode !== r!.mode)) changed = true;
    return r!.journey ? journeyPaths(r!.journey) : [{ coords: r!.line!, walk: r!.mode === "pie" }];
  }));
  const first = day.items.find((x) => x.access)?.access;
  return { paths: [...(first?.leg.journey ? journeyPaths(first.leg.journey) : []), ...out.flat()], changed };
}

/** Fija el transporte entre dos puntos. Sirve también si más tarde se reordena el día. */
export function setLeg(id: string, day: number, a: LatLon, b: LatLon, leg?: Leg) {
  updateTrip(id, (t) => {
    const legs = { ...t.legs };
    if (leg) legs[pairKey(a, b)] = { ...leg, chosen: true }; else delete legs[pairKey(a, b)];
    return retimed({ ...t, legs }, day);
  });
}
/** Trayecto desde el punto de llegada hasta el alojamiento. */
export const setAccess = (id: string, day: number, item: string, access?: TripItem["access"]) => patchItem(id, day, item, { access });

export const newItem = (p: Place): TripItem => ({
  id: crypto.randomUUID().slice(0, 8), title: p.name, place: p, start: 0,
  kind: ["restaurante", "cafe", "bar", "panaderia"].includes(p.category) ? "comida" : "visita",
  duration: VISIT[p.category] ?? (p.category === "restaurante" ? 75 : 45),
});

/** Inserta antes de la salida si la hay. */
const endIndex = (d: TripDay) => (d.items.at(-1)?.kind === "salida" ? d.items.length - 1 : d.items.length);

export const addPlace = (id: string, day: number, p: Place, at?: number) => {
  const it = newItem(p);
  editDays(id, [day], (d) => { const i = Math.min(at ?? endIndex(d), endIndex(d)); return { ...d, items: [...d.items.slice(0, i), it, ...d.items.slice(i)] }; });
  return it.id;
};
/** Añade un destino detrás del punto de partida de la ruta, y conserva el transporte elegido. */
export function addWithRoute(id: string, day: number, from: LatLon, to: Place, leg: Leg) {
  const t = getTrip(id);
  if (!t) return;
  const d = t.days[day], near = (x?: LatLon) => !!x && haversine(x, from) < 120, i = d.items.findLastIndex((x) => near(x.place));
  const intro = d.items.filter((x) => ["llegada", "traslado"].includes(x.kind)).length, at = i >= 0 ? i + 1 : near(baseOf(t, d)) ? intro : endIndex(d);
  const prev = d.items.slice(0, at).filter((x) => x.place).at(-1)?.place ?? baseOf(t, d);
  updateTrip(id, (x) => ({ ...x, legs: { ...x.legs, ...(near(prev) ? { [pairKey(prev, to)]: { ...leg, chosen: true } } : {}) } }), true);
  addPlace(id, day, to, at);
  return near(prev);
}
/** Dónde encaja una ruta en una jornada: en un tramo que ya existe, como parada nueva, o en ningún sitio. */
export function routeFit(t: Trip, day: number, from: LatLon, to: Place): { a: LatLon; b: LatLon } | "nuevo" | undefined {
  const at = pairs(t, t.days[day]).filter((p) => p.item.place!.id === to.id || haversine(p.b, to) < 25);
  return at.length ? at.find((p) => haversine(p.a, from) < 120) : "nuevo";
}
export function applyRoute(id: string, day: number, from: LatLon, to: Place, leg: Leg) {
  const t = getTrip(id), fit = t && routeFit(t, day, from, to);
  if (!fit) throw new Error("El itinerario llega a ese lugar desde otro sitio.");
  if (fit === "nuevo") addWithRoute(id, day, from, to, leg); else setLeg(id, day, fit.a, fit.b, leg);
}
export const removeItem = (id: string, day: number, item: string) => editDays(id, [day], (d) => ({ ...d, items: d.items.filter((i) => i.id !== item) }));
export const patchItem = (id: string, day: number, item: string, p: Partial<TripItem>) => editDays(id, [day], (d) => ({ ...d, items: d.items.map((i) => (i.id === item ? { ...i, ...p } : i)) }));
export function moveItem(id: string, from: number, item: string, to: number, index?: number) {
  const it = getTrip(id)?.days[from].items.find((i) => i.id === item);
  if (!it) return;
  editDays(id, from === to ? [from] : [from, to], (d, i) => {
    const items = d.items.filter((x) => x.id !== item);
    if (i !== to) return { ...d, items };
    const at = index ?? endIndex({ ...d, items });
    return { ...d, items: [...items.slice(0, at), from === to ? it : { ...it, fixed: undefined }, ...items.slice(at)] };
  });
}
export const replacePlace = (id: string, day: number, item: string, p: Place) =>
  editDays(id, [day], (d) => ({ ...d, items: d.items.map((i) => (i.id === item ? { ...newItem(p), id: i.id, kind: i.kind, fixed: i.fixed, start: i.start, ...(i.kind === "comida" ? { duration: i.duration } : {}) } : i)) }));
export const findItem = (t: Trip, item: string) => { for (const [day, d] of t.days.entries()) { const it = d.items.find((i) => i.id === item); if (it) return { day, it }; } };

/** «Voy con retraso»: desplaza lo pendiente de hoy a partir de ahora. */
export const delayFrom = (id: string, day: number, now: number) =>
  updateTrip(id, (t) => {
    const items = t.days[day].items, first = items.findIndex((i) => !i.done && !i.fixed && i.kind !== "llegada");
    if (first < 0) return t;
    let shift = Math.max(0, now + (items[first].leg?.minutes ?? 0) - items[first].start);
    return { ...t, days: t.days.map((d, j) => (j !== day ? d : { ...d, items: d.items.map((it, n) => {
      if (n < first || it.fixed) return it;
      const p = items[n - 1];
      // Los huecos libres absorben parte del retraso.
      if (n > first && p) shift = Math.max(0, shift - Math.max(0, it.start - (p.start + p.duration + (it.leg?.minutes ?? 0)) - 5));
      return { ...it, start: Math.ceil((it.start + shift) / 5) * 5 };
    }) })) };
  });

/** Viaje en curso, si lo hay; si no, el próximo. */
export function currentTrip(trips: Trip[]) {
  const ahead = trips.filter((t) => t.days[t.days.length - 1].date >= nowIn(t.brief.stops[0].city.tz).date).sort((a, b) => a.brief.start.localeCompare(b.brief.start));
  const now = ahead.find((t) => t.brief.start <= nowIn(t.brief.stops[0].city.tz).date);
  return { now, next: now ?? ahead[0] };
}
