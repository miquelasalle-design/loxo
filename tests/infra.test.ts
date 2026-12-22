import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import data from "../data/transporte.json" with { type: "json" };
import catalog from "../data/catalog.json" with { type: "json" };

test("servidores: cada zona contiene su ciudad y las etiquetas valen para MOTIS", () => {
  const tags = data.ciudades.flatMap((c) => c.horarios.map((x) => x.tag));
  assert.equal(new Set(tags).size, tags.length);
  assert.ok(tags.every((t) => /^[a-z]+$/.test(t)));
  for (const c of data.ciudades) {
    const d = catalog.destinations.find((x) => x.id === c.id), [w, s, e, n] = c.zona;
    assert.ok(d, c.ciudad);
    assert.ok(d.lon > w && d.lon < e && d.lat > s && d.lat < n, c.ciudad);
    assert.equal(d.cc, c.pais);
    assert.ok(c.horarios.every((x) => x.licencia && x.terminos && ["si", "condiciones", "sin-confirmar"].includes(x.comercial)));
  }
});

test("servidores: los scripts usan saltos de línea de Linux", () => {
  for (const f of ["infra/actualizar.sh", "infra/preparar/preparar.sh"]) assert.ok(!readFileSync(f, "utf8").includes("\r"), f);
});
