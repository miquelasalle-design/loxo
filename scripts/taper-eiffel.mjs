// OpenStreetMap documenta la Torre Eiffel como cajas entre plantas: las medidas de cada planta son correctas,
// pero falta el estrechamiento. Aquí se interpola entre esas secciones. Es una simplificación, y así se indica en la app.
// Uso: node scripts/taper-eiffel.mjs   (después de build-models.mjs)
import { readFile, writeFile } from "node:fs/promises";
import { centroid } from "./model-geometry.mjs";

const file = "public/models/Q243.json", m = JSON.parse(await readFile(file, "utf8"));
const f = m.features, near = (a, b) => Math.abs(a - b) < 0.2, color = "#706550";
const floor = f.find((x) => near(x.properties.b, 57.63) && near(x.properties.h, 60.63)), c = centroid(floor.geometry.coordinates[0]);
const kx = 111320 * Math.cos((c[1] * Math.PI) / 180), ky = 110540, xy = ([x, y]) => [(x - c[0]) * kx, (y - c[1]) * ky];
// Orientación: lado más largo de la primera planta.
const r = floor.geometry.coordinates[0].map(xy); let best = [1, 0], len = 0;
for (let i = 1; i < r.length; i++) { const x = r[i][0] - r[i - 1][0], y = r[i][1] - r[i - 1][1], d = Math.hypot(x, y); if (d > len) { len = d; best = [x / d, y / d]; } }
const [ux, uy] = best, side = (x) => { const p = x.geometry.coordinates[0].map(xy).map(([a, b]) => a * ux + b * uy); return Math.max(...p) - Math.min(...p); };
const feet = f.filter((x) => x.properties.b === 0 && x.properties.h === 4), reach = Math.max(...feet.flatMap((x) => x.geometry.coordinates[0].map(xy).map(([a, b]) => Math.abs(a * ux + b * uy))));
const cap = f.find((x) => near(x.properties.b, 276.13)).geometry.coordinates[0].map(xy), top = (Math.max(...cap.map((p) => p[0])) - Math.min(...cap.map((p) => p[0]))) / Math.SQRT2, second = f.find((x) => near(x.properties.b, 115.7) && near(x.properties.h, 120));
// Medio ancho exterior y grosor de cada pata, por altura.
const W = [[0, reach], [57.63, (side(floor) / 2) * 0.93], [115.73, (side(second) / 2) * 0.9], [276.13, (top / 2) * 0.6]], T = [[0, side(feet[0])], [57.63, 15], [115.73, 10.5], [276.13, 10.5]];
const lerp = (l, z) => { const i = Math.max(1, l.findIndex(([y]) => y >= z)), [a, p] = l[i - 1], [b, q] = l[i]; return p * (q / p) ** ((z - a) / (b - a)); };
const square = (cx, cy, h) => [[-h, -h], [h, -h], [h, h], [-h, h], [-h, -h]].map(([a, b]) => { const x = cx + a, y = cy + b; return [+(c[0] + (x * ux - y * uy) / kx).toFixed(7), +(c[1] + (x * uy + y * ux) / ky).toFixed(7)]; });
const feat = (ring, b, h) => ({ type: "Feature", properties: { b: +b.toFixed(2), h: +h.toFixed(2), c: color }, geometry: { type: "Polygon", coordinates: [ring] } });
const out = [];
for (let z = 4; z < 276; ) {
  const n = Math.min(276.13, z + (z < 120 ? 3.5 : 7)), w = lerp(W, (z + n) / 2), t = lerp(T, (z + n) / 2);
  if (w <= t) out.push(feat(square(0, 0, w), z, n));
  else for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) out.push(feat(square(sx * (w - t / 2), sy * (w - t / 2), t / 2), z, n));
  z = n;
}
const keep = f.filter((x) => { const { b, h } = x.properties; return (b === 0 && h === 4) || near(h, 60.63) || (near(b, 115.7) && near(h, 120)) || b >= 276; });
m.features = [...keep, ...out]; m.simplified = true;
await writeFile(file, JSON.stringify(m));
console.log("anchos", W.map(([z, w]) => `${z}: ${(w * 2).toFixed(1)}`).join(" | "), "prismas", m.features.length);
