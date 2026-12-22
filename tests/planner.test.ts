import { test } from "node:test";
import assert from "node:assert/strict";
import { compact, cluster, conflicts, estimateLeg, order, planDays, rainPlan, retimeDay, select } from "../lib/planner.ts";
import { addDays, diffDays, fmtTime, haversine, nowIn } from "../lib/geo.ts";
import type { Category, City, Place, Trip, TripBrief } from "../lib/types.ts";

const city: City = { id: 1, name: "Prueba", country: "X", cc: "XX", tz: "Europe/Madrid", lat: 40, lon: -3 };
const cats: Category[] = ["museo", "parque", "plaza", "templo", "mirador", "monumento"];
const place = (i: number, lat = 40 + ((i * 7) % 11) * 0.002, lon = -3 + ((i * 5) % 13) * 0.002): Place => ({
  id: `t:${i}`, name: `Lugar ${i}`, category: cats[i % cats.length], lat, lon, fame: 80 - i, source: { provider: "test", status: "verificado" },
});
const pool = Array.from({ length: 60 }, (_, i) => place(i));
const brief = (o: Partial<TripBrief> = {}): TripBrief => ({
  stops: [{ city, nights: 2 }], start: "2027-05-10", arrival: 600, departure: 1080, adults: 2, children: 0, pace: "equilibrado",
  interests: [], maxWalkKm: 8, dayStart: 570, must: [], avoid: [], currency: "EUR", ...o,
});
const visits = (days: ReturnType<typeof planDays>) => days.flatMap((d) => d.items.filter((i) => i.kind === "visita"));

test("fechas: sin saltos por cambio de hora ni zona", () => {
  assert.equal(addDays("2027-03-27", 2), "2027-03-29");
  assert.equal(diffDays("2027-02-27", "2027-03-02"), 3);
  assert.equal(fmtTime(605), "10:05");
  assert.deepEqual(nowIn("Asia/Tokyo", new Date("2027-01-01T20:30:00Z")), { date: "2027-01-02", minutes: 330 });
});

test("haversine Madrid–Barcelona ≈ 505 km", () => {
  const km = haversine({ lat: 40.4168, lon: -3.7038 }, { lat: 41.3874, lon: 2.1686 }) / 1000;
  assert.ok(Math.abs(km - 505) < 5, String(km));
});

test("escapada: sin repetidos, sin solapes, dentro de la ventana y con comida", () => {
  for (const pace of ["relajado", "equilibrado", "completo"] as const) {
    const days = planDays({ brief: brief({ pace }), pools: [pool] });
    assert.equal(days.length, 3);
    const ids = visits(days).map((v) => v.place!.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const d of days) assert.deepEqual(conflicts(d), [], JSON.stringify(d.items.map((i) => [i.title, i.start, i.duration, i.leg?.minutes])));
    const lunch = days[1].items.find((i) => i.kind === "comida")!;
    assert.ok(lunch.start >= 750 && lunch.start <= 900, fmtTime(lunch.start));
  }
});

test("el ritmo cambia el número de visitas", () => {
  const n = (pace: TripBrief["pace"]) => visits(planDays({ brief: brief({ pace }), pools: [pool] })).length;
  assert.ok(n("relajado") < n("completo"), `${n("relajado")} < ${n("completo")}`);
});

test("obligatorios entran y vetados no", () => {
  const must = place(55), days = planDays({ brief: brief({ must: [must], avoid: ["t:0", "t:1"] }), pools: [pool] });
  const ids = visits(days).map((v) => v.place!.id);
  assert.ok(ids.includes("t:55"));
  assert.ok(!ids.includes("t:0") && !ids.includes("t:1"));
});

test("llegada tardía y salida temprana no generan visitas imposibles", () => {
  const days = planDays({ brief: brief({ arrival: 22 * 60, departure: 8 * 60 }), pools: [pool] });
  assert.equal(days[0].items.filter((i) => i.kind === "visita").length, 0);
  assert.equal(days[2].items.filter((i) => i.kind === "visita").length, 0);
  assert.ok(days[1].items.length > 2);
});

test("varias ciudades: cada día en su ciudad y traslado al cambiar", () => {
  const b: City = { ...city, id: 2, name: "Otra", lat: 41, lon: -1 };
  const poolB = pool.map((p, i) => ({ ...p, id: `b:${i}`, lat: p.lat + 1, lon: p.lon + 2 }));
  const days = planDays({ brief: brief({ stops: [{ city, nights: 2 }, { city: b, nights: 2 }] }), pools: [pool, poolB] });
  assert.deepEqual(days.map((d) => d.stop), [0, 0, 1, 1, 1]);
  assert.equal(days[2].items[0].kind, "traslado");
  for (const d of days) {
    assert.deepEqual(conflicts(d), []);
    for (const i of d.items) if (i.place) assert.ok(i.place.id.startsWith(d.stop ? "b:" : "t:"));
  }
});

test("dos semanas y pocos candidatos: no inventa ni falla", () => {
  const days = planDays({ brief: brief({ stops: [{ city, nights: 14 }] }), pools: [pool.slice(0, 9)] });
  assert.equal(days.length, 15);
  assert.ok(visits(days).length <= 9);
  assert.equal(planDays({ brief: brief(), pools: [[]] }).length, 3);
});

test("intereses: priorizan sus categorías", () => {
  const share = (i: TripBrief["interests"]) => select(pool, 10, { interests: i, avoid: [] }).filter((p) => p.category === "museo").length;
  assert.ok(share(["museos"]) > share(["naturaleza"]));
});

test("cluster respeta cupos y order acorta el recorrido", () => {
  const g = cluster(pool.slice(0, 12), [4, 5, 3]);
  assert.deepEqual(g.map((x) => x.length), [4, 5, 3]);
  const leg = estimateLeg(), line = [0, 4, 1, 3, 2].map((k) => place(k, 40 + k * 0.003, -3));
  assert.deepEqual(order(line, { lat: 39.999, lon: -3 }, leg).map((p) => p.id), ["t:0", "t:1", "t:2", "t:3", "t:4"]);
});

test("reordenar recalcula horas, conserva los fijos y detecta conflictos", () => {
  const b = brief(), days = planDays({ brief: b, pools: [pool] });
  const trip = { brief: b, days, pool } as unknown as Trip;
  const d = trip.days[1];
  d.items[2] = { ...d.items[2], fixed: true, start: 575 };
  const r = retimeDay(trip, 1, estimateLeg());
  assert.equal(r.items[2].start, 575);
  assert.ok(conflicts(r).some((c) => c.itemId === r.items[2].id));
});

test("horario cerrado se señala; sin dato queda sin verificar", () => {
  const days = planDays({ brief: brief(), pools: [pool], open: (p) => (p.category === "museo" ? false : null) });
  for (const v of visits(days)) assert.equal(v.hoursStatus, v.place!.category === "museo" ? "cerrado" : "sin-verificar");
});

test("plan de lluvia propone interiores sin aplicar cambios", () => {
  const b = brief(), days = planDays({ brief: b, pools: [pool] });
  const trip = { brief: b, days, pool } as unknown as Trip, before = JSON.stringify(days);
  const swaps = rainPlan(trip, 1);
  assert.ok(swaps.every((s) => ["museo", "templo"].includes(s.to.category)));
  assert.equal(JSON.stringify(trip.days), before);
});

test("compact cambia un lugar aislado por otro cercano y respeta los obligatorios", () => {
  const mk = (id: string, lat: number, fame: number): Place => ({ id, name: id, category: "monumento", lat, lon: 0, fame, source: { provider: "test", status: "verificado" } });
  const a = mk("a", 0, 50), b = mk("b", 0.005, 50), lejos = mk("lejos", 0.09, 50), cerca = mk("cerca", 0.009, 40);
  const iconos = [1, 2, 3, 4, 5].map((i) => mk(`icono${i}`, 5 + i, 100));
  const ids = (must: Place[], x = lejos) => compact([[a, b, x]], [a, b, x, cerca, ...iconos], { interests: [], avoid: [], must })[0].map((p) => p.id);
  assert.deepEqual(ids([]), ["a", "b", "cerca"]);
  assert.deepEqual(ids([lejos]), ["a", "b", "lejos"]);
});

test("un icono mundial entra aunque no encaje con el interés elegido", () => {
  const icono: Place = { ...place(0), id: "icono", category: "teatro", fame: 140, lat: 40.05 };
  const otros = Array.from({ length: 10 }, (_, i) => ({ ...place(i + 1), category: "museo" as Category, fame: 20 }));
  assert.ok(select([...otros, icono], 3, { interests: ["museos"], avoid: [] }).some((p) => p.id === "icono"));
});

test("compact nunca cambia uno de los cinco lugares más notorios, aunque esté aislado", () => {
  const mk = (id: string, lat: number, fame: number): Place => ({ id, name: id, category: "monumento", lat, lon: 0, fame, source: { provider: "test", status: "verificado" } });
  const a = mk("a", 0, 50), b = mk("b", 0.005, 50), estatua = mk("estatua", 0.09, 151), cerca = mk("cerca", 0.009, 149);
  assert.deepEqual(compact([[a, b, estatua]], [a, b, estatua, cerca], { interests: [], avoid: [], must: [] })[0].map((p) => p.id), ["a", "b", "estatua"]);
});
