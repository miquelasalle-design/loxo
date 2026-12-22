import { test } from "node:test";
import assert from "node:assert/strict";
import { base, meteo, NotLicensed, SOURCES, type SourceId } from "../lib/server/sources.ts";

const ids = Object.keys(SOURCES) as SourceId[];

test("modo comercial: ninguna fuente pública restringida se usa sin sustituto", () => {
  for (const id of ids) assert.throws(() => base(id, { LOXO_COMMERCIAL: "1" }), NotLicensed);
  assert.throws(() => meteo("api", "/v1/forecast?a=1", { LOXO_COMMERCIAL: "1" }), NotLicensed);
  assert.throws(() => base("transit", { LOXO_COMMERCIAL: "1", MOTIS_URL: "  " }), NotLicensed);
});

test("modo comercial: con sustituto se usa el sustituto", () => {
  assert.equal(base("transit", { LOXO_COMMERCIAL: "1", MOTIS_URL: "https://motis.ejemplo.org/" }), "https://motis.ejemplo.org");
  assert.equal(meteo("archive-api", "/v1/archive?a=1", { LOXO_COMMERCIAL: "1", OPEN_METEO_KEY: "k&1" }), "https://customer-archive-api.open-meteo.com/v1/archive?a=1&apikey=k%261");
});

test("sin modo comercial se usan los servidores públicos", () => {
  for (const id of ids) assert.equal(base(id, {}), SOURCES[id].public);
});
