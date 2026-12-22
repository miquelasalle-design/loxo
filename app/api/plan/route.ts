import { openCheck } from "@/lib/hours";
import { estimateLeg, nearestStop, planDays, score, type LegFn } from "@/lib/planner";
import * as P from "@/lib/server/providers";
import type { LatLon, Place, TripBrief } from "@/lib/types";

const key = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

function invalid(b: TripBrief): string | null {
  if (!b || !Array.isArray(b.stops) || !b.stops.length || b.stops.length > 8) return "Indica entre 1 y 8 destinos.";
  if (!b.stops.every((s) => Number.isInteger(s.nights) && s.nights >= 0 && Number.isFinite(s.city?.lat) && Number.isFinite(s.city?.lon))) return "Destino no válido.";
  if (b.stops.reduce((n, s) => n + s.nights, 0) > 60) return "El viaje puede durar hasta 60 noches.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.start) || Number.isNaN(Date.parse(b.start))) return "Fecha no válida.";
  if (!["relajado", "equilibrado", "completo"].includes(b.pace)) return "Ritmo no válido.";
  if (!Array.isArray(b.must) || !Array.isArray(b.avoid) || !Array.isArray(b.interests)) return "Preferencias no válidas.";
  return null;
}

/** Genera el plan emitiendo el progreso real en líneas JSON. */
export async function POST(req: Request) {
  const brief = (await req.json().catch(() => null)) as TripBrief;
  const bad = invalid(brief);
  if (bad) return Response.json({ error: bad }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (o: unknown) => ctl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        const pools: Place[][] = [], warnings: string[] = [];
        for (const s of brief.stops) {
          send({ step: `Buscando lugares en ${s.city.name}` });
          try {
            const found = await P.sights(s.city);
            pools.push(found);
            if (found.length < (s.nights + 1) * 3) warnings.push(`Hay pocos lugares documentados cerca de ${s.city.name}, así que algunos días quedan con huecos. Puedes añadir los tuyos desde el itinerario.`);
            if (found.length && !found.some((p) => p.fame)) warnings.push(`Wikipedia no responde ahora, así que en ${s.city.name} no sabemos cuáles son los imprescindibles: hemos usado museos, castillos, miradores y parques de OpenStreetMap. Vuelve a generar el viaje en unos minutos para un plan mejor.`);
          }
          catch { pools.push([]); warnings.push(`No se han podido consultar lugares de ${s.city.name}. Puedes añadirlos a mano o regenerar más tarde.`); }
        }
        // Horarios y distancias solo para los candidatos con opciones reales de entrar.
        const legs = new Map<string, { m: number; min: number }>();
        const maxWalk = (brief.maxWalkKm * 1000) / 2;
        send({ step: "Contrastando horarios y distancias" });
        const mustOf = brief.stops.map((_, i) => brief.must.filter((p) => nearestStop(brief.stops, p) === i));
        await Promise.all(brief.stops.map(async (s, i) => {
          const need = Math.min(45, (s.nights + 1) * 7 + 6);
          const must = mustOf[i];
          const top = [...pools[i]].sort((a, b) => score(b, brief.interests) - score(a, brief.interests)).slice(0, need);
          const pts: LatLon[] = [s.lodging ?? s.city, ...must, ...top];
          const [rich, table] = await Promise.all([P.withHours([...must, ...top]), P.walkTable(pts).catch(() => null)]);
          const timed = new Map(rich.map((p) => [p.id, p]));
          pools[i] = pools[i].map((p) => timed.get(p.id) ?? p);
          brief.must = brief.must.map((p) => timed.get(p.id) ?? p);
          if (table) pts.forEach((a, x) => pts.forEach((b, y) => { if (table.durations[x][y] != null) legs.set(key(a) + key(b), { m: table.distances[x][y], min: table.durations[x][y] / 60 }); }));
          else { warnings.push(`Los trayectos de ${s.city.name} son estimaciones: el servicio de rutas no ha respondido.`); }
        }));
        const est = estimateLeg(maxWalk);
        const leg: LegFn = (a, b) => {
          const r = legs.get(key(a) + key(b));
          return r && r.m <= maxWalk ? { meters: Math.round(r.m), minutes: Math.max(1, Math.round(r.min)), mode: "pie", status: "calculado" } : est(a, b);
        };
        send({ step: "Agrupando por zonas y ordenando cada día" });
        const checks = brief.stops.map((s) => openCheck(s.city.cc));
        const days = planDays({ brief, pools, leg, open: (p, ...r) => checks[nearestStop(brief.stops, p)](p, ...r) });
        if (![...pools].flat().some((p) => p.hours)) warnings.push("Los horarios de apertura no se han podido verificar. Confírmalos en la web de cada lugar.");
        send({ done: true, days, pool: pools.flat(), warnings });
      } catch (e) {
        console.error("[api/plan]", e);
        send({ error: "No se ha podido generar el plan. Inténtalo de nuevo." });
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
