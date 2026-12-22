import assert from "node:assert/strict";
import { test } from "node:test";
import { convert, currencyOf, rateDate, type Rates } from "../lib/currency.ts";
import { parseIntent } from "../lib/intents.ts";
import { comparePasses, faresOf, priceOn, referenceFare, rideCost, ridesOf, sortJourneys, type Journey } from "../lib/transport.ts";
import type { Trip } from "../lib/types.ts";

const j = (id: string, minutes: number, transfers: number, walkMin: number, amount?: number, currency = "EUR") => ({ id, minutes, transfers, walkMin, walkM: 0, dep: "", arr: "", legs: [], next: [], live: false, provider: "", ref: "", fare: amount === undefined ? undefined : { amount, currency, kind: "referencia", source: "x" } }) as Journey;
const trip = (city: number, days: [string, (number | undefined)[]][], currency = "EUR") => ({ brief: { stops: [{ city: { id: city } }] }, days: days.map(([date, f]) => ({ date, stop: 0, items: f.map((n, i) => ({ title: String(i), leg: { mode: "transporte", journey: j(String(i), 10, 0, 0, n, currency) } })) })) }) as unknown as Trip;
const rates: Rates = { rates: { EUR: 1, GBP: 0.8, JPY: 160 }, dates: { GBP: "2026-12-21", JPY: "2026-12-18" }, provider: "x", fetchedAt: "" };

test("cambio: cruza monedas por el euro y no inventa las que faltan", () => {
  assert.equal(convert(rates, 8, "GBP", "EUR"), 10);
  assert.equal(convert(rates, 1, "GBP", "JPY"), 200);
  assert.equal(convert(rates, 5, "XXX", "EUR"), undefined);
  assert.equal(convert(undefined, 5, "GBP", "EUR"), undefined);
  assert.equal(rateDate(rates, "GBP", "JPY"), "2026-12-18");
  assert.deepEqual(["GB", "FR", "JP", "cz", undefined].map(currencyOf), ["GBP", "EUR", "JPY", "CZK", undefined]);
});

test("rutas: cada orden usa su criterio y sin precio va al final", () => {
  const l = [j("a", 20, 2, 5), j("b", 30, 0, 12, 2), j("c", 25, 1, 2, 4)], first = (s: Parameters<typeof sortJourneys>[1]) => sortJourneys(l, s)[0].id;
  assert.deepEqual([first("rapido"), first("barato"), first("transbordos"), first("andar")], ["a", "b", "b", "c"]);
  assert.equal(sortJourneys(l, "barato").at(-1)!.id, "a");
});

test("tarifas: solo se aplican al operador que las publica", () => {
  const bcn = faresOf(3128760), m = { mode: "metro" as const, operator: "TMB" };
  assert.equal(referenceFare(bcn, [m, m], "2026-12-22")?.amount, 2.9);
  assert.equal(referenceFare(bcn, [m, { mode: "bus", operator: "TMB" }], "2026-12-22"), undefined);
  assert.equal(referenceFare(bcn, [{ mode: "tren", operator: "Renfe" }], "2026-12-22"), undefined);
  assert.equal(referenceFare(undefined, [m], "2026-12-22"), undefined);
  const paris = faresOf(2988507)!.single!.prices;
  assert.deepEqual([priceOn(paris, "2026-12-31"), priceOn(paris, "2027-01-01")], [2.55, 2.6]);
});

test("coste: separa monedas y cuenta lo que no tiene precio", () => {
  const c = rideCost(ridesOf(trip(1, [["2026-12-22", [2.1, undefined, 2.1]]])));
  assert.deepEqual([c.by.get("EUR"), c.missing, c.count], [4.2, 1, 3]);
});

test("abonos: compara T-casual y T-día con billetes sueltos", () => {
  const c = comparePasses(trip(3128760, [["2026-12-22", [2.9, 2.9, 2.9]], ["2026-12-23", [2.9, 2.9, 2.9]]]), 0)!;
  assert.equal(c.singles, 17.4);
  assert.deepEqual(c.options.map((o) => [o.pass.name, o.cost, o.diff]), [["T-casual", 13, 4.4], ["T-día", 24, -6.6]]);
  assert.equal(comparePasses(trip(3128760, [["2026-12-22", [2.9, undefined]]]), 0), undefined);
});

test("abonos: el tope de Londres se calcula por día", () => {
  const c = comparePasses(trip(2643743, [["2026-12-22", [3, 3, 3, 3]], ["2026-12-23", [3]]], "GBP"), 0)!;
  assert.deepEqual([c.singles, c.options[0].cost], [15, 11.9]);
});

test("abonos: ni la llegada desde el aeropuerto ni lo lejano entran en el tope", () => {
  const t = trip(2643743, [["2026-12-22", [3, 3, 3]]], "GBP"), at = (lat: number, lon: number) => ({ name: "", lat, lon });
  t.days[0].items[0].leg!.journey!.legs = [{ mode: "metro", from: at(51.51, -0.12), to: at(51.47, -0.454) }] as Journey["legs"];
  t.days[0].items[1].access = { from: {} as never, leg: { mode: "transporte", journey: j("aer", 60, 0, 0, 15.5, "GBP") } as never };
  const c = comparePasses(t, 0)!;
  assert.deepEqual([c.rides, c.left, c.singles], [2, 2, 6]);
});

test("preguntas: cambio de moneda", () => {
  assert.deepEqual(parseIntent("¿Cuánto son cinco libras en euros?"), { k: "cambio", amount: 5, from: "GBP", to: "EUR" });
  assert.deepEqual(parseIntent("1.250,50 yenes"), { k: "cambio", amount: 1250.5, from: "JPY", to: undefined });
  assert.deepEqual(parseIntent("cuanto son 300 coronas en euros", "CZK"), { k: "cambio", amount: 300, from: "CZK", to: "EUR" });
  assert.deepEqual(parseIntent("£20"), { k: "cambio", amount: 20, from: "GBP", to: undefined });
  assert.equal(parseIntent("300 coronas"), undefined);
});

test("preguntas: rutas, billetes, abonos y gasto", () => {
  assert.deepEqual(parseIntent("¿Cómo llego al Museo del Prado mañana?"), { k: "ruta", to: "museo del prado", from: undefined, when: "mañana", mode: undefined, sort: "rapido" });
  assert.deepEqual(parseIntent("¿Cuál es la forma más barata de llegar a la Torre Eiffel desde el hotel?"), { k: "ruta", to: "torre eiffel", from: "hotel", when: undefined, mode: undefined, sort: "barato" });
  const r = (s: string) => { const i = parseIntent(s); return i?.k === "ruta" ? [i.to, i.sort, i.mode] : i?.k; };
  assert.deepEqual(r("Ruta sin transbordos a Montmartre"), ["montmartre", "transbordos", undefined]);
  assert.deepEqual(r("¿Puedo ir andando al Louvre?"), ["louvre", "rapido", "pie"]);
  assert.deepEqual(r("cómo ir a Belém en metro"), ["belem", "rapido", "transporte"]);
  assert.deepEqual(["¿Cuánto cuesta el metro?", "¿Qué abono me conviene?", "¿Cuánto gastaré mañana en transporte?", "¿Qué hay cerca?"].map(r), ["billete", "abono", "gasto", "cerca"]);
});

test("preguntas: lo que pide cambios o no se entiende pasa al copiloto", () => {
  for (const s of ["No quiero caminar tanto", "Añade un museo y dime cómo llegar a él", "Quiero ir a la playa y luego cenar bien, organiza el día", "Hola", "dos museos"]) assert.equal(parseIntent(s), undefined, s);
});
