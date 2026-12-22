"use client";
/** Respuestas con datos del copiloto. Cada cifra sale de una fuente conectada o del propio viaje. */
import { api, isAirport, mainTerminal, money } from "./client";
import { convert, currencyOf, rateDate } from "./currency";
import { loadRates } from "./fx";
import { fmtDate, haversine, nowIn } from "./geo";
import { plain, type Intent, type When } from "./intents";
import { alternatives } from "./planner";
import { comparePasses, FARES, faresOf, priceOn, rideCost, ridesOf, type Sort } from "./transport";
import { baseOf, pairs } from "./tripops";
import type { LatLon, Place, Trip } from "./types";

export interface RouteAsk { day: number; from: LatLon; fromName: string; to: Place; minutes: number; sort: Sort; mode?: "pie" | "transporte" }
export interface Answer { text: string; route?: RouteAsk; places?: Place[]; near?: LatLon }

const both = async (n: number, c: string, home: string) => { const v = c === home ? undefined : convert(await loadRates(), n, c, home); return money(n, c) + (v === undefined ? "" : ` (≈ ${money(Math.round(v * 100) / 100, home)})`); };
const dayFor = (t: Trip, w: When | undefined, seen: number) => {
  if (w !== "hoy" && w !== "mañana") return seen;
  const now = nowIn(t.brief.stops[0].city.tz).date, i = t.days.findIndex((d) => d.date === now), n = w === "hoy" ? i : i + 1;
  return i >= 0 && t.days[n] ? n : seen;
};
const inTrip = (t: Trip, name: string) => { const q = plain(name).replace(/^(el|la|los|las) /, ""); const hit = (x: string) => { const y = plain(x); return y.includes(q) || (y.length > 5 && q.includes(y)); }; return q.length < 3 ? undefined : t.days.flatMap((d) => d.items).find((i) => i.place && (hit(i.title) || hit(i.place.name)))?.place; };
const HOME = /^(mi |nuestro )?(hotel|alojamiento|apartamento|hostal|casa|centro)$/;

async function find(t: Trip, day: number, name: string): Promise<Place | undefined> {
  const stop = t.brief.stops[t.days[day].stop], c = stop.city;
  if (HOME.test(plain(name))) return stop.lodging ?? { id: `centro:${c.id}`, name: `Centro de ${c.name}`, category: "barrio", lat: c.lat, lon: c.lon, source: { provider: "GeoNames", status: "consultado" } } as Place;
  if (/^aeropuerto\b/.test(plain(name))) { const l = await api<Place[]>("airports", { lat: c.lat, lon: c.lon }); const rest = plain(name).replace(/^aeropuerto( de)?/, "").trim(); const hit = l.find((p) => rest && plain(p.name).includes(rest)) ?? l[0]; return hit && ((await mainTerminal(hit)) as Place); }
  const hit = inTrip(t, name) ?? t.pool.find((p) => plain(p.name).includes(plain(name))) ?? (await api<Place[]>("places", { q: name.slice(0, 100), lat: c.lat, lon: c.lon })).find((p) => haversine(p, c) < 80000);
  return hit && isAirport(hit) ? ((await mainTerminal(hit)) as Place) : hit;
}

export async function answer(t: Trip, seen: number, i: Intent): Promise<Answer> {
  const home = t.brief.currency, day = dayFor(t, "when" in i ? i.when : undefined, seen), d = t.days[day], city = t.brief.stops[d.stop].city;
  switch (i.k) {
    case "cambio": {
      const to = i.to ?? (i.from === home ? currencyOf(city.cc) ?? home : home), r = await loadRates(), v = convert(r, i.amount, i.from, to);
      if (v === undefined) return { text: `No tengo un tipo de cambio de ${i.from} a ${to} ahora mismo.` };
      const on = rateDate(r, i.from, to);
      return { text: `${money(i.amount, i.from)} son unos ${money(Math.round(v * 100) / 100, to)}. Cambio${on ? ` del ${fmtDate(on, { day: "numeric", month: "long" })}` : ""}, de ${r!.provider}. Tu banco puede aplicar otro.` };
    }
    case "billete": {
      const f = faresOf(city.id);
      if (!f) return { text: `No tengo tarifas oficiales de ${city.name}. Si el operador publica el precio, lo verás en cada ruta.` };
      const s = f.single;
      if (!s) return { text: `En ${city.name} el precio depende del trayecto: pregúntame cómo llegar a un sitio y lo verás. ${f.passes.map((p) => `${p.name}: ${money(priceOn(p.prices, d.date), f.currency)}`).join(". ")}. Fuente: ${f.source}.` };
      return { text: `${s.name}: ${await both(priceOn(s.prices, d.date), f.currency, home)}. ${s.note} Fuente: ${f.source}, consultada el ${fmtDate(FARES.checked, { day: "numeric", month: "long" })}.` };
    }
    case "gasto": {
      const all = i.when === "viaje" || !i.when, rides = ridesOf(t).filter((r) => all || r.day === day), c = rideCost(rides), label = all ? "En todo el viaje" : `El ${fmtDate(d.date, { weekday: "long", day: "numeric" })}`;
      if (!rides.length) return { text: `${label} no hay trayectos en transporte público en tu itinerario.` };
      const sums = await Promise.all([...c.by].map(([cur, n]) => both(n, cur, home)));
      return { text: `${label}: ${rides.length} ${rides.length === 1 ? "trayecto" : "trayectos"}${sums.length ? `, ${sums.join(" y ")} por persona, tarifa de adulto` : ""}.${c.missing ? ` ${c.missing} sin precio disponible, así que no ${c.missing === 1 ? "está sumado" : "están sumados"}.` : ""}` };
    }
    case "abono": {
      const c = comparePasses(t, d.stop), f = faresOf(city.id);
      if (!c) return { text: f ? `Todavía no puedo compararlo: hacen falta trayectos en transporte público con precio dentro de ${city.name}, sin contar la llegada desde el aeropuerto.` : `No tengo tarifas oficiales de abonos en ${city.name}, así que no puedo compararlos.` };
      const best = c.options[0], cur = c.fares.currency;
      return { text: `${c.rides === 1 ? "Tu trayecto suelto cuesta" : `Tus ${c.rides} trayectos sueltos suman`} ${await both(c.singles, cur, home)} por persona. ${!best ? "" : best.diff > 0 ? `Con ${best.pass.name} serían ${money(best.cost, cur)}: ${money(best.diff, cur)} menos.` : `La opción más cercana, ${best.pass.name}, cuesta ${money(best.cost, cur)}: no te ahorra nada.`}${c.left ? ` No he contado ${c.left === 1 ? "un trayecto que podría" : `${c.left} trayectos que podrían`} quedar fuera de su zona.` : ""} Fuente: ${c.fares.source}.` };
    }
    case "cerca": {
      const now = nowIn(city.tz), at = d.items.filter((x) => x.place && (d.date !== now.date || x.start <= now.minutes)).at(d.date === now.date ? -1 : 0)?.place ?? baseOf(t, d);
      const places = alternatives(t, at, undefined, 20).filter((p) => haversine(p, at) < 1500).slice(0, 5);
      return places.length ? { text: `Cerca de ${"name" in at ? (at as Place).name : city.name}:`, places, near: at } : { text: "No hay más lugares documentados a menos de 1,5 km." };
    }
    case "ruta": {
      const to = await find(t, day, i.to);
      if (!to) return { text: `No encuentro «${i.to}» cerca de ${city.name}.` };
      const from = i.from ? await find(t, day, i.from) : undefined;
      if (i.from && !from) return { text: `No encuentro «${i.from}» cerca de ${city.name}.` };
      // Sin origen: el punto anterior del itinerario o, si el destino no está en él, el alojamiento.
      const pair = pairs(t, d).find((p) => p.item.place!.id === to.id), prev = pair && d.items.slice(0, d.items.indexOf(pair.item)).filter((x) => x.place).at(-1)?.place, base = baseOf(t, d);
      const a: LatLon = from ?? pair?.a ?? base, fromName = from?.name ?? prev?.name ?? t.brief.stops[d.stop].lodging?.name ?? `el centro de ${city.name}`;
      if (haversine(a, to) < 25) return { text: "El origen y el destino son el mismo sitio." };
      return { text: `De ${fromName} a ${to.name}, el ${fmtDate(d.date, { weekday: "long", day: "numeric" })}:`, route: { day, from: a, fromName, to, minutes: pair ? pair.item.start - 30 : 600, sort: i.sort, mode: i.mode } };
    }
  }
}
