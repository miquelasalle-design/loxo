import { test } from "node:test";
import assert from "node:assert/strict";
import { openCheck } from "../lib/hours.ts";
import type { Place } from "../lib/types.ts";

const p = (hours?: string): Place => ({ id: "x", name: "x", category: "museo", lat: 38.7, lon: -9.1, hours, source: { provider: "t", status: "verificado" } });
const open = openCheck("PT");

test("horarios: lunes cerrado, resto abierto, cierre a mitad de visita", () => {
  const h = p("Tu-Su 10:00-18:00");
  assert.equal(open(h, "2027-05-10", 660, 720), false); // lunes
  assert.equal(open(h, "2027-05-11", 660, 720), true);
  assert.equal(open(h, "2027-05-11", 1050, 1110), false);
});
test("horarios: sin dato o ilegible no se afirma nada", () => {
  assert.equal(open(p(), "2027-05-11", 660, 720), null);
  assert.equal(open(p("consultar en taquilla ???"), "2027-05-11", 660, 720), null);
});
test("horarios: festivo nacional", () => {
  assert.equal(open(p("Mo-Su 10:00-18:00; PH off"), "2027-04-25", 660, 720), false);
});
