"use client";
/** Herramientas del copiloto, ejecutadas sobre el viaje local. Cada entrada se valida antes de usarse. */
import { answer } from "./answers";
import { api, money } from "./client";
import { fmtDate, fmtTime, haversine, nowIn, parseTime } from "./geo";
import { alternatives, conflicts } from "./planner";
import type { Forecast } from "./server/providers";
import { getTrip } from "./store";
import { rideCost, ridesOf, type Journey } from "./transport";
import { addPlace, applyRoute, baseOf, editDays, findItem, findRoutes, journeyLeg, moveItem, patchItem, removeItem, replacePlace, routeFit } from "./tripops";
import type { Category, LatLon, Leg, Place, Trip } from "./types";

type Input = Record<string, unknown>;
export const WRITES = new Set(["add_place", "replace_place", "remove_item", "move_item", "set_time", "add_free_time", "set_route"]);

/** Solo se pueden añadir lugares que ya ha devuelto una fuente: el modelo no puede inventarlos. */
const known = new Map<string, Place>();
const remember = (l: Place[]) => { l.forEach((p) => known.set(p.id, p)); return l; };
const lookup = (t: Trip, id: unknown) => known.get(String(id)) ?? t.pool.find((p) => p.id === id) ?? t.days.flatMap((d) => d.items).find((i) => i.place?.id === id)?.place;

const need = <T,>(v: T | undefined, msg: string): T => { if (v === undefined) throw new Error(msg); return v; };
const dayOf = (t: Trip, v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || !t.days[n]) throw new Error(`No existe el día ${String(v)}. Hay ${t.days.length} días, del 0 al ${t.days.length - 1}.`); return n; };
const itemOf = (t: Trip, v: unknown) => need(findItem(t, String(v)), `No existe el elemento ${String(v)}. Consulta get_trip.`);
const minutes = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 5 || n > 720) throw new Error("La duración debe estar entre 5 y 720 minutos."); return n; };
const clock = (v: unknown) => { if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(v))) throw new Error("La hora debe tener formato HH:MM."); return parseTime(String(v)); };
const index = (v: unknown) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error("Posición no válida."); return n; };

/** Rutas ya consultadas: el modelo solo puede proponer una de estas. */
const routes = new Map<string, { day: number; from: LatLon; to: Place; leg: Leg }>();
const pointOf = (t: Trip, day: number, v: unknown): Place | LatLon => (v === "alojamiento" ? baseOf(t, t.days[day]) : findItem(t, String(v))?.it.place ?? need(lookup(t, v), `Punto desconocido: ${String(v)}. Usa "alojamiento", un item_id o un place_id ya visto.`));
const journey = (j: Journey) => ({ minutes: j.minutes, depart: j.dep, arrive: j.arr, transfers: j.transfers, walk_min: j.walkMin, steps: j.legs.map((l) => (l.mode === "pie" ? `a pie ${l.minutes} min` : `${l.mode} ${l.line ?? ""} de ${l.from.name} a ${l.to.name}`)), fare: j.fare ? { amount: j.fare.amount, currency: j.fare.currency, type: j.fare.kind, source: j.fare.source } : "precio no disponible", realtime: j.live });

const brief = (p: Place, near?: { lat: number; lon: number }) => ({ place_id: p.id, name: p.name, category: p.category, description: p.description, address: p.address, cuisine: p.cuisine, hours: p.hours, distance_m: near ? Math.round(haversine(near, p)) : undefined });

/** Vista del viaje para el modelo: sin reservas, gastos ni diario. */
export function snapshot(t: Trip, only?: number) {
  const now = nowIn(t.brief.stops[0].city.tz);
  return {
    title: t.title, local_now: `${now.date} ${fmtTime(now.minutes)}`, pace: t.brief.pace, interests: t.brief.interests, travellers: { adults: t.brief.adults, children: t.brief.children }, max_walk_km: t.brief.maxWalkKm,
    lodging: t.brief.stops.map((s) => ({ city: s.city.name, name: s.lodging?.name })),
    days: t.days.flatMap((d, i) => (only !== undefined && i !== only ? [] : [{
      day: i, date: d.date, city: t.brief.stops[d.stop].city.name,
      items: d.items.map((x) => ({ item_id: x.id, kind: x.kind, title: x.title, place_id: x.place?.id, start: fmtTime(x.start), duration_min: x.duration, fixed: x.fixed, done: x.done, hours: x.hoursStatus, travel: x.leg && `${x.leg.minutes} min ${x.leg.mode}, ${x.leg.meters} m (${x.leg.status})` })),
      conflicts: conflicts(d).map((c) => c.text),
    }])),
  };
}

export async function read(id: string, name: string, i: Input): Promise<unknown> {
  const t = need(getTrip(id), "El viaje ya no existe.");
  switch (name) {
    case "get_trip": return snapshot(t);
    case "find_ideas": {
      const d = dayOf(t, i.day), near = t.days[d].items.find((x) => x.place)?.place ?? t.brief.stops[t.days[d].stop].city, cat = i.category === "cualquiera" ? undefined : (i.category as Category);
      return remember(alternatives(t, near, cat, 60).filter((p) => !cat || p.category === cat).slice(0, 12)).map((p) => brief(p, near));
    }
    case "find_nearby": {
      const at = need(itemOf(t, i.item_id).it.place, "Ese elemento no tiene ubicación.");
      const r = Math.min(3000, Math.max(100, Number(i.radius_m) || 700));
      return remember((await api<Place[]>("pois", { lat: at.lat, lon: at.lon, kind: String(i.kind), r })).slice(0, 15)).map((p) => brief(p, at));
    }
    case "search_place": {
      const c = t.brief.stops[t.days[dayOf(t, i.day)].stop].city;
      return remember(await api<Place[]>("places", { q: String(i.query).slice(0, 100), lat: c.lat, lon: c.lon })).slice(0, 6).map((p) => brief(p, c));
    }
    case "get_weather": {
      const d = t.days[dayOf(t, i.day)], c = t.brief.stops[d.stop].city, f = await api<Forecast>("forecast", { lat: c.lat, lon: c.lon });
      return f.days.find((x) => x.date === d.date) ?? "Aún no hay previsión para esa fecha: solo cubre 16 días.";
    }
    case "get_routes": {
      const day = dayOf(t, i.day), d = t.days[day], from = pointOf(t, day, i.from), to = pointOf(t, day, i.to), tz = t.brief.stops[d.stop].city.tz;
      if (!("id" in to)) throw new Error("El destino debe ser un lugar concreto.");
      const r = await findRoutes(from, to, d.date, i.depart === undefined ? 600 : clock(i.depart), tz), keep = (leg: Leg) => { const id = `r${routes.size + 1}`; routes.set(id, { day, from, to, leg }); return id; };
      const walk = haversine(from, to) < 6000 ? await api<{ minutes: number; meters: number }>("route", { mode: "foot", pts: `${from.lat.toFixed(5)},${from.lon.toFixed(5)};${to.lat.toFixed(5)},${to.lon.toFixed(5)}` }).catch(() => undefined) : undefined;
      return { timetable_date: r.ref ?? r.date, note: r.ref ? "Los horarios del día pedido aún no están publicados: son de otro día equivalente." : undefined, public_transport: r.journeys.map((j) => ({ route_id: keep(journeyLeg(j)), ...journey(j) })),
        walking: walk && { route_id: keep({ mode: "pie", minutes: Math.round(walk.minutes), meters: Math.round(walk.meters), status: "calculado" }), minutes: Math.round(walk.minutes), meters: Math.round(walk.meters) } };
    }
    case "convert_currency": {
      const n = Number(i.amount), code = (v: unknown) => { const c = String(v).toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) throw new Error("Usa códigos ISO de tres letras."); return c; };
      if (!(n > 0)) throw new Error("Importe no válido.");
      return (await answer(t, 0, { k: "cambio", amount: n, from: code(i.from), to: code(i.to) })).text;
    }
    case "get_transport_cost": {
      const day = i.day === undefined ? undefined : dayOf(t, i.day);
      const f = async (k: "billete" | "abono") => (await answer(t, day ?? 0, { k })).text;
      const rides = ridesOf(t).filter((r) => day === undefined || r.day === day), c = rideCost(rides);
      return { rides: rides.length, per_person: [...c.by].map(([cur, n]) => money(n, cur)), rides_without_price: c.missing, single_ticket: await f("billete"), passes: await f("abono") };
    }
  }
  throw new Error(`Herramienta desconocida: ${name}`);
}

/** Texto de la propuesta. Lanza si la entrada no es válida, antes de mostrar nada. */
export function describe(id: string, name: string, i: Input): string {
  const t = need(getTrip(id), "El viaje ya no existe."), when = (d: number) => fmtDate(t.days[d].date);
  const place = () => need(lookup(t, i.place_id), `Lugar desconocido: ${String(i.place_id)}. Búscalo antes con una herramienta.`);
  switch (name) {
    case "add_place": index(i.position); return `Añadir «${place().name}» el ${when(dayOf(t, i.day))}`;
    case "replace_place": return `Cambiar «${itemOf(t, i.item_id).it.title}» por «${place().name}»`;
    case "remove_item": return `Quitar «${itemOf(t, i.item_id).it.title}»`;
    case "move_item": index(i.position); return `Mover «${itemOf(t, i.item_id).it.title}» al ${when(dayOf(t, i.day))}`;
    case "set_time": {
      if (i.start === undefined && i.duration_min === undefined) throw new Error("Indica hora o duración.");
      return `«${itemOf(t, i.item_id).it.title}»${i.start !== undefined ? ` a las ${fmtTime(clock(i.start))}` : ""}${i.duration_min !== undefined ? `, ${minutes(i.duration_min)} min` : ""}`;
    }
    case "add_free_time": return `Reservar ${minutes(i.duration_min)} min libres el ${when(dayOf(t, i.day))}`;
    case "set_route": {
      const r = need(routes.get(String(i.route_id)), "Ruta desconocida. Consulta antes get_routes."), fit = routeFit(t, r.day, r.from, r.to), f = r.leg.journey?.fare;
      if (!fit) throw new Error("El itinerario llega a ese lugar desde otro punto: consulta la ruta desde la parada anterior.");
      return `${fit === "nuevo" ? `Añadir «${r.to.name}» el ${when(r.day)} y llegar` : `Llegar a «${r.to.name}»`} ${r.leg.mode === "pie" ? "a pie" : "en transporte público"}, ${r.leg.minutes} min${f ? `, ${money(f.amount, f.currency)}` : ""}`;
    }
  }
  throw new Error(`Herramienta desconocida: ${name}`);
}

export function write(id: string, name: string, i: Input): unknown {
  describe(id, name, i); // revalida: un cambio anterior del grupo puede haber alterado el viaje
  const t = getTrip(id)!, hit = i.item_id !== undefined ? itemOf(t, i.item_id) : undefined;
  if (name === "set_route") { const r = routes.get(String(i.route_id))!; applyRoute(id, r.day, r.from, r.to, r.leg); return { status: "aplicado", result: snapshot(getTrip(id)!, r.day).days }; }
  let day = hit?.day ?? Number(i.day);
  if (name === "add_place") addPlace(id, day, lookup(t, i.place_id)!, index(i.position));
  if (name === "replace_place") replacePlace(id, day, hit!.it.id, lookup(t, i.place_id)!);
  if (name === "remove_item") removeItem(id, day, hit!.it.id);
  if (name === "move_item") { day = Number(i.day); moveItem(id, hit!.day, hit!.it.id, day, index(i.position)); }
  if (name === "set_time") patchItem(id, day, hit!.it.id, { ...(i.start !== undefined ? { start: clock(i.start), fixed: true } : {}), ...(i.duration_min !== undefined ? { duration: minutes(i.duration_min) } : {}) });
  if (name === "add_free_time") editDays(id, [day], (d) => { const n = d.items.at(-1)?.kind === "salida" ? d.items.length - 1 : d.items.length; return { ...d, items: [...d.items.slice(0, n), { id: crypto.randomUUID().slice(0, 8), kind: "nota", title: "Tiempo libre", start: 0, duration: minutes(i.duration_min) }, ...d.items.slice(n)] }; });
  return { status: "aplicado", result: snapshot(getTrip(id)!, day).days };
}
