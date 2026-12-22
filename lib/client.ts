"use client";
import { useCallback, useEffect, useState } from "react";
import { addDays, fmtTime } from "./geo";
import type { Category, LatLon, Trip, TripBrief, TripDay, Place } from "./types";

type Params = Record<string, string | number | undefined>;
export const apiUrl = (op: string, p: Params) =>
  `/api/${op}?` + new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));

export async function api<T>(op: string, p: Params, signal?: AbortSignal): Promise<T> {
  const r = await fetch(apiUrl(op, p), { signal }).catch((e) => {
    if (e.name === "AbortError") throw e;
    throw new Error("Sin conexión. Comprueba tu red e inténtalo de nuevo.");
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error ?? "No se ha podido consultar la fuente de datos.");
  return d as T;
}

export interface Query<T> { data?: T; error?: string; loading: boolean; retry: () => void }
/** Consulta con cancelación. `params: null` la deja en espera. */
export function useApi<T>(op: string, params: Params | null): Query<T> {
  const key = params ? apiUrl(op, params) : "";
  const [s, set] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  const [n, bump] = useState(0);
  useEffect(() => {
    if (!key) return;
    const c = new AbortController();
    api<T>(op, params!, c.signal).then((data) => set({ key, data }), (e) => { if (e.name !== "AbortError") set({ key, error: e.message }); });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, n]);
  const mine = s.key === key;
  return { data: mine ? s.data : undefined, error: mine ? s.error : undefined, loading: !!key && !mine, retry: useCallback(() => { set({ key: "" }); bump((x) => x + 1); }, []) };
}

export function useDebounced<T>(v: T, ms = 280) {
  const [d, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/** Lanza el planificador y transmite el progreso real del servidor. */
export async function generate(brief: TripBrief, onStep: (s: string) => void) {
  const r = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(brief) })
    .catch(() => { throw new Error("Sin conexión: el plan necesita consultar mapas y lugares."); });
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? "No se ha podido generar el plan.");
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += value ?? "";
    const lines = buf.split("\n");
    buf = lines.pop()!;
    for (const l of lines) {
      const m = JSON.parse(l) as { step?: string; error?: string; done?: boolean; days: TripDay[]; pool: Place[]; warnings: string[] };
      if (m.error) throw new Error(m.error);
      if (m.step) onStep(m.step);
      if (m.done) return m;
    }
    if (done) throw new Error("La generación se ha interrumpido. Inténtalo de nuevo.");
  }
}

export const CATEGORY: Record<Category, string> = {
  museo: "Museo", monumento: "Monumento", templo: "Templo", palacio: "Palacio o castillo", parque: "Parque", mirador: "Mirador", plaza: "Plaza",
  barrio: "Barrio", mercado: "Mercado", playa: "Playa", puente: "Puente", teatro: "Teatro", naturaleza: "Naturaleza", ocio: "Ocio",
  restaurante: "Restaurante", cafe: "Cafetería", bar: "Bar", panaderia: "Panadería", hotel: "Alojamiento", tienda: "Tienda", transporte: "Transporte", otro: "Lugar",
};

/** Códigos WMO de estado del cielo. */
export function sky(code: number): { text: string; icon: "sun" | "cloud-sun" | "cloud" | "fog" | "rain" | "snow" | "storm" } {
  if (code === 0) return { text: "Despejado", icon: "sun" };
  if (code <= 2) return { text: "Nubes y claros", icon: "cloud-sun" };
  if (code === 3) return { text: "Nublado", icon: "cloud" };
  if (code <= 48) return { text: "Niebla", icon: "fog" };
  if (code <= 67 || (code >= 80 && code <= 82)) return { text: code <= 57 ? "Llovizna" : "Lluvia", icon: "rain" };
  if (code <= 86) return { text: "Nieve", icon: "snow" };
  return { text: "Tormenta", icon: "storm" };
}

/** ¿Es un aeropuerto? Entonces las rutas salen de la estación de una terminal. */
export const isAirport = (p: { id?: string; name?: string }) => !p.id?.startsWith("stop:") && /a[eé]rop|airport|flughafen|luchthaven|lufthavn|havaliman/i.test(p.name ?? "") && !/hotel|inn\b|parking/i.test(p.name ?? "");
export const mainTerminal = async <T extends LatLon & { id?: string; name?: string }>(p: T): Promise<T | Place> => (isAirport(p) ? (await api<Place[]>("terminals", { lat: p.lat, lon: p.lon }).catch(() => []))[0] ?? p : p);

/** Símbolo solo cuando no se confunde con el de otra moneda (kr o $ de varios países). */
const SYMBOL = new Set(["GBP", "JPY", "KRW", "TRY", "INR", "PLN", "CZK", "HUF", "THB", "ILS", "VND"]);
export const money = (n: number, cur: string) => {
  try { return n.toLocaleString("es", { style: "currency", currency: cur, currencyDisplay: SYMBOL.has(cur) ? "narrowSymbol" : "symbol", maximumFractionDigits: n % 1 ? 2 : 0 }); }
  catch { return `${n} ${cur}`; }
};

export function download(name: string, type: string, body: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Calendario iCalendar en hora local flotante: cada cita conserva la hora del destino. */
export function toICS(t: Trip) {
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const at = (d: string, m: number) => `${addDays(d, Math.floor(m / 1440)).replace(/-/g, "")}T${fmtTime(m).replace(":", "")}00`;
  const ev = t.days.flatMap((d) => d.items.map((i) => ["BEGIN:VEVENT", `UID:${i.id}@${t.id}.loxo`, `DTSTAMP:${stamp}`, `DTSTART:${at(d.date, i.start)}`, `DTEND:${at(d.date, i.start + Math.max(15, i.duration))}`,
    `SUMMARY:${esc(i.title)}`, ...(i.place ? [`GEO:${i.place.lat};${i.place.lon}`, `LOCATION:${esc(i.place.address ?? i.place.name)}`] : []), ...(i.notes ? [`DESCRIPTION:${esc(i.notes)}`] : []), "END:VEVENT"].join("\r\n")));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Loxo//ES", ...ev, "END:VCALENDAR", ""].join("\r\n");
}
