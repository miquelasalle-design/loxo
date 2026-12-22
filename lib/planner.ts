/**
 * Motor de itinerarios. Determinista y sin IA: puntúa, agrupa por zonas, ordena y pone horas.
 * No hace peticiones de red; los tiempos reales a pie llegan mediante `Legs`.
 */
import { addDays, haversine } from "./geo.ts";
import type { Category, Interest, LatLon, Leg, Pace, Place, Stop, Trip, TripBrief, TripDay, TripItem } from "./types.ts";

/** Duraciones de visita orientativas (minutos). Se muestran siempre como estimación. */
export const VISIT: Partial<Record<Category, number>> = {
  museo: 105, palacio: 90, monumento: 45, templo: 40, parque: 60, mirador: 30, plaza: 25, barrio: 75, mercado: 45,
  playa: 120, puente: 20, teatro: 40, naturaleza: 120, ocio: 120,
};

const AFFINITY: Record<Interest, Category[]> = {
  museos: ["museo"],
  arquitectura: ["palacio", "templo", "puente", "teatro", "monumento"],
  naturaleza: ["parque", "naturaleza", "playa"],
  gastronomia: ["mercado"],
  barrios: ["barrio", "plaza", "mercado"],
  miradores: ["mirador"],
  playa: ["playa"],
  historia: ["monumento", "palacio", "templo", "museo"],
  ocio: ["ocio", "teatro"],
};

const PACE: Record<Pace, { visits: number; gap: number; end: number }> = {
  relajado: { visits: 3, gap: 30, end: 18 * 60 },
  equilibrado: { visits: 4, gap: 15, end: 19 * 60 },
  completo: { visits: 6, gap: 5, end: 20 * 60 },
};

const LUNCH = { from: 13 * 60, duration: 75 };
/** Factor de rodeo y velocidad para estimar a pie cuando no hay ruta calculada. */
const DETOUR = 1.3, WALK_M_PER_MIN = 75, DRIVE_M_PER_MIN = 400;

export type { Leg } from "./types.ts";
export type LegFn = (a: LatLon, b: LatLon) => Leg;

export const estimateLeg = (maxWalkM = 2500): LegFn => (a, b) => {
  const meters = Math.round(haversine(a, b) * DETOUR);
  return meters <= maxWalkM
    ? { meters, minutes: Math.max(1, Math.round(meters / WALK_M_PER_MIN)), mode: "pie", status: "estimado" }
    : { meters, minutes: Math.round(8 + meters / DRIVE_M_PER_MIN), mode: "coche", status: "estimado" };
};

/** ¿Abierto durante toda la visita? null = no hay dato. */
export type OpenFn = (p: Place, date: string, start: number, end: number) => boolean | null;

/** Clasificación interna 0–1; no es una valoración del lugar. */
export function score(p: Place, interests: Interest[]) {
  const fame = Math.min(1, Math.log1p(p.fame ?? 0) / Math.log1p(80));
  const match = interests.length === 0 ? 0.5 : interests.some((i) => AFFINITY[i].includes(p.category)) ? 1 : (p.fame ?? 0) >= 60 ? 0.7 : 0; // un icono mundial interesa casi siempre
  return 0.6 * fame + 0.4 * match;
}

const uid = () => crypto.randomUUID().slice(0, 8);

/** Selección con variedad: cada repetición de categoría resta un poco. */
export function select(pool: Place[], n: number, brief: Pick<TripBrief, "interests" | "avoid">, must: Place[] = []) {
  const chosen = [...must];
  const count = new Map<Category, number>();
  must.forEach((p) => count.set(p.category, (count.get(p.category) ?? 0) + 1));
  const rest = pool.filter((p) => !brief.avoid.includes(p.id) && !must.some((m) => m.id === p.id));
  while (chosen.length < n && rest.length) {
    let best = 0, bestScore = -Infinity;
    rest.forEach((p, i) => {
      const s = score(p, brief.interests) - 0.06 * (count.get(p.category) ?? 0);
      if (s > bestScore) { bestScore = s; best = i; }
    });
    const [p] = rest.splice(best, 1);
    // Dos nombres para el mismo punto (p. ej. un conjunto y su iglesia) no merecen dos paradas.
    if (chosen.some((c) => haversine(c, p) < 60)) continue;
    chosen.push(p);
    count.set(p.category, (count.get(p.category) ?? 0) + 1);
  }
  return chosen;
}

/** Reparte lugares en días por cercanía, respetando el cupo de cada día. */
export function cluster(places: Place[], caps: number[]): Place[][] {
  const k = caps.length;
  const groups: Place[][] = caps.map(() => []);
  if (!places.length || !k) return groups;
  // Semillas alejadas entre sí (farthest-first).
  const centers: LatLon[] = [places[0]];
  while (centers.length < k) {
    const far = places.reduce((a, b) =>
      Math.min(...centers.map((c) => haversine(c, a))) >= Math.min(...centers.map((c) => haversine(c, b))) ? a : b);
    centers.push(far);
  }
  for (let it = 0; it < 12; it++) {
    groups.forEach((g) => (g.length = 0));
    const pairs = places.flatMap((p, i) => centers.map((c, d) => ({ i, d, dist: haversine(p, c) }))).sort((a, b) => a.dist - b.dist);
    const placed = new Set<number>();
    for (const { i, d } of pairs) {
      if (placed.has(i) || groups[d].length >= caps[d]) continue;
      groups[d].push(places[i]);
      placed.add(i);
    }
    groups.forEach((g, d) => {
      if (g.length) centers[d] = { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lon: g.reduce((s, p) => s + p.lon, 0) / g.length };
    });
  }
  // Remate: intercambia parejas entre días mientras las jornadas queden más compactas.
  for (let improved = true, n = 0; improved && n < 40; n++) {
    improved = false;
    for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) for (let i = 0; i < groups[a].length; i++) for (let j = 0; j < groups[b].length; j++) {
      const now = spreadOf(groups[a]) + spreadOf(groups[b]);
      const A = groups[a].with(i, groups[b][j]), B = groups[b].with(j, groups[a][i]);
      if (spreadOf(A) + spreadOf(B) < now - 1) { groups[a] = A; groups[b] = B; improved = true; }
    }
  }
  return groups;
}

/** Suma de distancias entre todos los lugares de un día. */
const spreadOf = (g: Place[]) => g.reduce((s, p, i) => s + g.slice(i + 1).reduce((x, q) => x + haversine(p, q), 0), 0);

/** Un lugar que obliga a cruzar la ciudad cede su sitio a otro de interés parecido en la zona del día. */
export function compact(groups: Place[][], pool: Place[], brief: Pick<TripBrief, "interests" | "avoid" | "must">): Place[][] {
  const used = new Set(groups.flat().map((p) => p.id)), near = (p: Place, g: Place[]) => Math.min(...g.map((q) => haversine(p, q)));
  // Los más notorios de la ciudad no se cambian aunque queden lejos: son la razón del viaje.
  const icons = new Set(pool.filter((p) => p.fame).sort((a, b) => b.fame! - a.fame!).slice(0, 5).map((p) => p.id));
  return groups.map((g) => {
    let out = g;
    for (const p of g) {
      const rest = out.filter((x) => x !== p);
      if (!rest.length || near(p, rest) < 3000 || icons.has(p.id) || brief.must.some((m) => m.id === p.id)) continue;
      const alt = pool.filter((x) => { const m = near(x, rest); return !used.has(x.id) && !brief.avoid.includes(x.id) && m > 60 && m < 1500; })
        .sort((a, b) => score(b, brief.interests) - score(a, brief.interests))[0];
      if (!alt || score(alt, brief.interests) < 0.7 * score(p, brief.interests)) continue;
      used.add(alt.id);
      out = [...rest, alt];
    }
    return out;
  });
}

/** Orden de visita: vecino más próximo + 2-opt sobre camino abierto desde `from`. */
export function order(places: Place[], from: LatLon | undefined, leg: LegFn): Place[] {
  if (places.length < 2) return [...places];
  const left = [...places], path: Place[] = [];
  let cur: LatLon = from ?? left[0];
  while (left.length) {
    let b = 0;
    left.forEach((p, i) => { if (leg(cur, p).minutes < leg(cur, left[b]).minutes) b = i; });
    cur = left[b];
    path.push(...left.splice(b, 1));
  }
  const cost = (p: Place[]) => p.reduce((s, x, i) => s + (i ? leg(p[i - 1], x).minutes : from ? leg(from, x).minutes : 0), 0);
  for (let improved = true; improved;) {
    improved = false;
    for (let i = 0; i < path.length - 1; i++) for (let j = i + 1; j < path.length; j++) {
      const alt = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
      if (cost(alt) < cost(path) - 0.5) { path.splice(0, path.length, ...alt); improved = true; }
    }
  }
  return path;
}

export interface Conflict { itemId: string; text: string }

/**
 * Pone horas a una jornada conservando el orden dado. Los elementos fijos no se mueven;
 * los demás se encadenan detrás del anterior.
 */
export function retime(items: TripItem[], o: { start: number; origin?: LatLon; leg: LegFn; gap: number; date: string; open?: OpenFn }): TripItem[] {
  let t = o.start, prev = o.origin;
  return items.map((raw) => {
    const it: TripItem = { ...raw };
    // Un traslado termina en otra ciudad: su duración ya incluye el trayecto.
    const leg = it.place && prev && it.kind !== "traslado" ? o.leg(prev, it.place) : undefined;
    it.leg = leg && leg.meters > 30 ? leg : undefined;
    const arrive = t + (it.leg?.minutes ?? 0);
    // Se redondea a 5 minutos: más precisión sería falsa.
    if (!it.fixed) it.start = Math.ceil(arrive / 5) * 5;
    if (it.kind === "visita" && it.place) {
      const open = o.open?.(it.place, o.date, it.start, it.start + it.duration) ?? null;
      it.hoursStatus = open === null ? "sin-verificar" : open ? "abierto" : "cerrado";
    }
    // Tras aterrizar, el día empieza cuando se llega al alojamiento.
    t = Math.max(t, it.start + it.duration + (it.access?.leg.minutes ?? 0) + (it.kind === "visita" ? o.gap : 0));
    if (it.place) prev = it.place;
    return it;
  });
}

export function conflicts(day: TripDay): Conflict[] {
  const out: Conflict[] = [];
  day.items.forEach((it, i) => {
    const p = day.items[i - 1];
    if (p && p.start + p.duration + (p.access?.leg.minutes ?? 0) + (it.leg?.minutes ?? 0) > it.start)
      out.push({ itemId: it.id, text: `No da tiempo a llegar desde «${p.title}».` });
    if (it.hoursStatus === "cerrado") out.push({ itemId: it.id, text: "Cerrado a esa hora según OpenStreetMap." });
    if (it.start + it.duration > 23 * 60 + 30) out.push({ itemId: it.id, text: "Termina demasiado tarde." });
  });
  return out;
}

const lunchItem = (): TripItem => ({ id: uid(), kind: "comida", title: "Comida", start: LUNCH.from, duration: LUNCH.duration });
const visitItem = (p: Place): TripItem => ({ id: uid(), kind: "visita", title: p.name, place: p, start: 0, duration: VISIT[p.category] ?? 60 });

/** Coloca la comida cerca de las 13:00 sin alargar la jornada con esperas. */
function withLunch(items: TripItem[], time: (i: TripItem[]) => TripItem[], from: number, until: number) {
  if (from > LUNCH.from + 60 || until < LUNCH.from + LUNCH.duration) return time(items);
  let best: TripItem[] = [], bestCost = Infinity;
  for (let i = 0; i <= items.length; i++) {
    const lunch = lunchItem(), put = (l: TripItem) => time([...items.slice(0, i), l, ...items.slice(i)]);
    let cand = put(lunch);
    // Antes de las 12:30 se espera: mejor un hueco que comer a las once.
    if (cand[i].start < 12 * 60 + 30) cand = put({ ...lunch, fixed: true }).map((x) => (x.id === lunch.id ? { ...x, fixed: undefined } : x));
    const end = last(cand).start + last(cand).duration;
    // Pasarse de la hora de fin costaría una visita: es lo que más pesa.
    const cost = Math.abs(cand[i].start - LUNCH.from) + end + 10 * Math.max(0, end - until);
    if (cost < bestCost) { best = cand; bestCost = cost; }
  }
  return best;
}

export interface PlanInput {
  brief: TripBrief;
  /** Candidatos por parada. */
  pools: Place[][];
  leg?: LegFn;
  open?: OpenFn;
}

export function dayWindow(brief: TripBrief, index: number, total: number) {
  return {
    from: index === 0 ? Math.max(brief.dayStart, brief.arrival + 60) : brief.dayStart,
    to: index === total - 1 ? Math.min(PACE[brief.pace].end, brief.departure - 150) : PACE[brief.pace].end,
  };
}

export const gapFor = (pace: Pace) => PACE[pace].gap;

export function planDays({ brief, pools, leg = estimateLeg(brief.maxWalkKm * 1000 / 2), open }: PlanInput): TripDay[] {
  const pace = PACE[brief.pace];
  const nights = brief.stops.reduce((s, x) => s + x.nights, 0);
  const total = nights + 1;
  const days: TripDay[] = Array.from({ length: total }, (_, i) => ({ date: addDays(brief.start, i), stop: 0, items: [] }));
  // Cada día pertenece a la ciudad donde se duerme; el último, a la final.
  let d = 0;
  brief.stops.forEach((s, si) => { for (let n = 0; n < s.nights; n++) days[d++].stop = si; });
  if (d < total) days[d].stop = brief.stops.length - 1;

  brief.stops.forEach((stop, si) => {
    const own = days.map((day, i) => ({ day, i })).filter((x) => x.day.stop === si);
    const base: LatLon = stop.lodging ?? stop.city;
    const windows = own.map(({ i }) => {
      const w = dayWindow(brief, i, total);
      // El día en que se cambia de ciudad, el traslado ocupa la mañana.
      const transfer = si > 0 && own[0].i === i ? transferItem(brief.stops[si - 1], stop, brief.dayStart) : undefined;
      return { ...w, from: transfer ? transfer.start + transfer.duration + 30 : w.from, transfer };
    });
    const caps = windows.map((w) => {
      const free = w.to - w.from;
      return free < 60 ? 0 : Math.max(1, Math.min(pace.visits, Math.floor((free - (w.from < LUNCH.from ? LUNCH.duration : 0)) / 95)));
    });
    const must = brief.must.filter((p) => nearestStop(brief.stops, p) === si);
    const chosen = select(pools[si] ?? [], caps.reduce((a, b) => a + b, 0), brief, must);
    const groups = compact(cluster(chosen, caps), pools[si] ?? [], brief);
    own.forEach(({ day, i }, k) => {
      const w = windows[k];
      const time = (items: TripItem[]) => retime(items, { start: w.from, origin: base, leg, gap: pace.gap, date: day.date, open });
      let visits = order(groups[k], base, leg).map(visitItem);
      let items = withLunch(visits, time, w.from, w.to);
      // Si no cabe todo, cae lo menos relevante; lo obligatorio es lo último en caer.
      const value = (v: TripItem) => score(v.place!, brief.interests) + (brief.must.some((m) => m.id === v.place!.id) ? 9 : 0);
      while (visits.length > 1 && last(items).start + last(items).duration > w.to + 20) {
        const drop = visits.reduce((a, b) => (value(b) <= value(a) ? b : a));
        visits = visits.filter((v) => v !== drop);
        items = withLunch(visits, time, w.from, w.to);
      }
      const pre: TripItem[] = [];
      if (i === 0) pre.push({ id: uid(), kind: "llegada", title: `Llegada a ${stop.city.name}`, start: brief.arrival, duration: 45, fixed: true });
      if (w.transfer) pre.push(w.transfer);
      const post: TripItem[] = i === total - 1
        ? [{ id: uid(), kind: "salida", title: `Salida de ${stop.city.name}`, start: brief.departure, duration: 0, fixed: true }] : [];
      day.items = [...pre, ...items, ...post];
    });
  });
  return days;
}

const last = <T,>(a: T[]) => a[a.length - 1];

export function nearestStop(stops: Stop[], p: LatLon) {
  let b = 0;
  stops.forEach((s, i) => { if (haversine(s.city, p) < haversine(stops[b].city, p)) b = i; });
  return b;
}

function transferItem(a: Stop, b: Stop, start: number): TripItem {
  const km = haversine(a.city, b.city) / 1000;
  // Sin proveedor de transporte interurbano: reserva de tiempo orientativa, señalada como tal.
  const duration = Math.round((km < 700 ? 60 + (km / 85) * 60 : 240 + (km / 750) * 60) / 15) * 15;
  return {
    id: uid(), kind: "traslado", title: `${a.city.name} → ${b.city.name}`, start, duration, fixed: true,
    notes: `Tiempo reservado estimado para ${Math.round(km)} km en línea recta. Sustitúyelo por el horario real de tu tren, vuelo o bus.`,
  };
}

/** Recalcula una jornada editada sin tocar el resto del viaje. */
export function retimeDay(trip: Trip, index: number, leg: LegFn, open?: OpenFn): TripDay {
  const day = trip.days[index], b = trip.brief;
  const w = dayWindow(b, index, trip.days.length);
  const stop = b.stops[day.stop];
  return { ...day, items: retime(day.items, { start: day.items[0]?.fixed ? day.items[0].start : w.from, origin: stop.lodging ?? stop.city, leg, gap: gapFor(b.pace), date: day.date, open }) };
}

/** Alternativas cercanas para sustituir una parada. */
export function alternatives(trip: Trip, near: LatLon, category?: Category, n = 6) {
  const used = new Set(trip.days.flatMap((d) => d.items.map((i) => i.place?.id)));
  return trip.pool
    .filter((p) => !used.has(p.id) && haversine(p, near) < 6000)
    .map((p) => ({ p, s: score(p, trip.brief.interests) - haversine(p, near) / 6000 + (p.category === category ? 0.15 : 0) }))
    .sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.p);
}

const INDOOR: Category[] = ["museo", "palacio", "templo", "teatro", "mercado"];
/** Plan B para lluvia: cambia visitas al aire libre por interiores cercanos. Devuelve propuestas, no las aplica. */
export function rainPlan(trip: Trip, dayIndex: number) {
  const taken = new Set<string>();
  return trip.days[dayIndex].items.flatMap((it) => {
    if (it.kind !== "visita" || !it.place || it.fixed || it.done || INDOOR.includes(it.place.category)) return [];
    const alt = alternatives(trip, it.place, undefined, 40).find((p) => INDOOR.includes(p.category) && !taken.has(p.id));
    if (!alt) return [];
    taken.add(alt.id);
    return [{ itemId: it.id, from: it.place, to: alt }];
  });
}
