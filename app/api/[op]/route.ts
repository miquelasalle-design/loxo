import type { NextRequest } from "next/server";
import { haversine } from "@/lib/geo";
import * as P from "@/lib/server/providers";
import { NotLicensed } from "@/lib/server/sources";
import { terminals, transit } from "@/lib/server/transit";

const num = (v: string | null, min: number, max: number) => {
  const n = v === null || v === "" ? NaN : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new BadInput("Parámetro numérico no válido");
  return n;
};
class BadInput extends Error {}
const text = (v: string | null, max = 120) => {
  const s = (v ?? "").trim();
  if (!s || s.length > max) throw new BadInput("Texto no válido");
  return s;
};
const at = (q: URLSearchParams) => ({ lat: num(q.get("lat"), -90, 90), lon: num(q.get("lon"), -180, 180) });

const OPS: Record<string, (q: URLSearchParams) => Promise<unknown>> = {
  cities: (q) => P.searchCities(text(q.get("q"))),
  city: (q) => P.getCity(num(q.get("id"), 1, 1e12)),
  cityinfo: async (q) => P.cityInfo(await P.getCity(num(q.get("id"), 1, 1e12))),
  country: (q) => {
    const cc = text(q.get("cc"), 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) throw new BadInput("País no válido");
    return P.countryInfo(cc);
  },
  places: (q) => P.searchPlaces(text(q.get("q")), q.get("lat") ? at(q) : undefined),
  sights: (q) => P.sights(at(q), q.get("r") ? num(q.get("r"), 1, 25) : 7),
  pois: (q) => {
    const kind = q.get("kind") as P.PoiKind;
    if (!Object.hasOwn(P.POI_TAGS, kind)) throw new BadInput("Categoría no válida");
    return P.pois(kind, at(q), q.get("r") ? num(q.get("r"), 100, 5000) : 1500);
  },
  summary: (q) => P.summary(text(q.get("url"), 400)),
  forecast: (q) => P.forecast(at(q)),
  climate: (q) => P.climate(at(q)),
  rates: () => P.rates(),
  airports: (q) => P.airports(at(q)),
  terminals: (q) => terminals(at(q)),
  highlights: (q) => P.highlights(q.get("cat") || undefined),
  transit: (q) => {
    const pt = (k: string) => { const [lat, lon] = text(q.get(k), 40).split(","); return { lat: num(lat, -90, 90), lon: num(lon, -180, 180) }; };
    const date = text(q.get("date"), 10), tz = text(q.get("tz"), 60);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new BadInput("Fecha no válida");
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new BadInput("Zona horaria no válida"); }
    const a = pt("from"), b = pt("to");
    if (haversine(a, b) > 200000) throw new BadInput("La búsqueda llega hasta 200 km");
    return transit(a, b, { date, minutes: num(q.get("min"), 0, 1439), tz });
  },
  route: (q) => {
    const mode = q.get("mode") as P.Mode;
    if (!["foot", "bike", "car"].includes(mode)) throw new BadInput("Modo no válido");
    const pts = text(q.get("pts"), 1500).split(";").map((s) => { const [lat, lon] = s.split(","); return { lat: num(lat, -90, 90), lon: num(lon, -180, 180) }; });
    if (pts.length < 2 || pts.length > 25) throw new BadInput("Entre 2 y 25 puntos");
    // OSRM responde 400 cuando no hay camino entre los puntos: es un resultado, no una avería.
    return P.route(mode, pts).catch((e) => { if (/HTTP 400/.test(String(e))) return null; throw e; });
  },
};

/** Segundos que la red de distribución puede reutilizar una respuesta: menos consultas a los servicios abiertos. */
const SHARED: Record<string, number> = { transit: 60, forecast: 1800, rates: 3600 };

export async function GET(req: NextRequest, ctx: { params: Promise<{ op: string }> }) {
  const { op } = await ctx.params;
  if (!Object.hasOwn(OPS, op)) return Response.json({ error: "No existe" }, { status: 404 });
  try {
    const data = await OPS[op](req.nextUrl.searchParams);
    return Response.json(data, { headers: { "Cache-Control": `public, max-age=0, s-maxage=${SHARED[op] ?? 21600}` } });
  } catch (e) {
    if (e instanceof BadInput) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof NotLicensed) { console.warn(`[api/${op}]`, e.message); return Response.json({ error: e.shown }, { status: 503 }); }
    console.error(`[api/${op}]`, e instanceof Error ? e.message : e);
    return Response.json({ error: "La fuente de datos no responde ahora mismo." }, { status: 502 });
  }
}
