import type { LatLon } from "./types.ts";

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distancia en línea recta, en metros. */
export function haversine(a: LatLon, b: LatLon) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const fmtDistance = (m: number) =>
  m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString("es", { maximumFractionDigits: m < 20000 ? 1 : 0 })} km`;

export const fmtDuration = (min: number) => {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

export const fmtTime = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export const parseTime = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
};

/** Aritmética de fechas civiles en UTC para no depender de la zona del dispositivo. */
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
export const fmtDate = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("es", { ...o, timeZone: "UTC" });

/** Instante UTC de una hora civil en una zona horaria. */
export function zoned(date: string, min: number, tz: string) {
  const want = Date.parse(date + "T00:00:00Z") + min * 60000;
  let t = want;
  // Dos pasadas bastan también en los cambios de hora.
  for (let i = 0; i < 2; i++) { const l = nowIn(tz, new Date(t)); t += want - (Date.parse(l.date + "T00:00:00Z") + l.minutes * 60000); }
  return new Date(t);
}

/** Fecha y minuto locales de una zona horaria. */
export function nowIn(tz: string, at = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
