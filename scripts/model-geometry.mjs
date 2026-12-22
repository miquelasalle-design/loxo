// Convierte un volumen de OpenStreetMap en prismas apilados. Las cubiertas (cúpula, pirámide, dos aguas…)
// se aproximan con capas que se estrechan hacia arriba, según la forma y altura documentadas.
export const meters = (a, b) => { const k = Math.cos((a[1] * Math.PI) / 180); return Math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110540); };
export const centroid = (ring) => { const p = ring.slice(0, -1); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };

const closed = (g) => g.length > 3 && g[0].lon === g.at(-1).lon && g[0].lat === g.at(-1).lat;
const pts = (g) => g.map((p) => [+p.lon.toFixed(7), +p.lat.toFixed(7)]);
/** Une los tramos sueltos de una relación en anillos cerrados. */
function join(ways) {
  const left = ways.map(pts), out = [], eq = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (left.length) {
    let r = left.shift();
    for (let hit = true; hit && !eq(r[0], r.at(-1));) {
      hit = false;
      for (let i = 0; i < left.length; i++) {
        const w = left[i];
        if (eq(r.at(-1), w[0])) r = [...r, ...w.slice(1)]; else if (eq(r.at(-1), w.at(-1))) r = [...r, ...[...w].reverse().slice(1)]; else continue;
        left.splice(i, 1); hit = true; break;
      }
    }
    if (r.length > 3 && eq(r[0], r.at(-1))) out.push(r);
  }
  return out;
}
/** Lista de polígonos; cada uno es [exterior, ...huecos]. */
export function ringsOf(e) {
  if (e.type === "way") return e.geometry && closed(e.geometry) ? [[pts(e.geometry)]] : [];
  const m = (role) => join((e.members ?? []).filter((x) => x.type === "way" && x.geometry && (x.role || "outer") === role).map((x) => x.geometry));
  const outer = m("outer"), inner = m("inner");
  return outer.map((o, i) => (i === 0 ? [o, ...inner] : [o]));
}

const num = (v) => { const m = /^\s*(-?[\d.]+)\s*(ft|')?/.exec(v ?? ""); return m ? +m[1] * (m[2] ? 0.3048 : 1) : undefined; };
/** Escala un anillo hacia su centro; `along` conserva el eje largo (cubiertas a dos aguas). */
function shrink(ring, k, along) {
  const c = centroid(ring), kx = Math.cos((c[1] * Math.PI) / 180);
  if (!along) return ring.map(([x, y]) => [+(c[0] + (x - c[0]) * k).toFixed(7), +(c[1] + (y - c[1]) * k).toFixed(7)]);
  const [ux, uy] = along;
  return ring.map(([x, y]) => {
    const dx = (x - c[0]) * kx, dy = y - c[1], a = dx * ux + dy * uy, b = (-dx * uy + dy * ux) * k;
    return [+(c[0] + (a * ux - b * uy) / kx).toFixed(7), +(c[1] + a * uy + b * ux).toFixed(7)];
  });
}
/** Dirección del lado más largo. */
function axis(ring) {
  const k = Math.cos((ring[0][1] * Math.PI) / 180); let best = [1, 0], l = 0;
  for (let i = 1; i < ring.length; i++) { const x = (ring[i][0] - ring[i - 1][0]) * k, y = ring[i][1] - ring[i - 1][1], d = Math.hypot(x, y); if (d > l) { l = d; best = [x / d, y / d]; } }
  return best;
}
const POINT = { pyramidal: (t) => 1 - t, cone: (t) => 1 - t, dome: (t) => Math.sqrt(1 - t * t), round: (t) => Math.sqrt(1 - t * t), onion: (t) => (t < 0.35 ? 1 + 0.18 * Math.sin((t / 0.35) * Math.PI) : Math.pow(1 - (t - 0.35) / 0.65, 1.5)), hipped: (t) => 1 - 0.85 * t };
const LONG = { gabled: (t) => 1 - t, gambrel: (t) => 1 - t * t, mansard: (t) => 1 - 0.4 * t, saltbox: (t) => 1 - t };

export function slices(e) {
  const t = e.tags, levels = num(t["building:levels"]), minLevel = num(t["building:min_level"]);
  const h = num(t.height) ?? (levels ? levels * 3.2 : undefined), b = num(t.min_height) ?? (minLevel ? minLevel * 3.2 : 0);
  if (!h || h <= b) return [];
  const shape = t["roof:shape"], f = POINT[shape] ?? LONG[shape], rh = f ? Math.min(h - b, num(t["roof:height"]) ?? (num(t["roof:levels"]) ?? 0) * 3.2 ?? 0) || Math.min(h - b, 3) : 0;
  const color = t["building:colour"] ?? null, roof = t["roof:colour"] ?? color;
  return ringsOf(e).flatMap((poly) => {
    const feat = (rings, lo, hi, c) => ({ type: "Feature", properties: { b: +lo.toFixed(2), h: +hi.toFixed(2), ...(c ? { c } : {}) }, geometry: { type: "Polygon", coordinates: rings } });
    const out = h - rh > b + 0.05 ? [feat(poly, b, h - rh, color)] : [];
    if (!f) return out;
    const n = Math.max(4, Math.min(14, Math.round(rh / 1.2))), dir = LONG[shape] ? axis(poly[0]) : undefined;
    for (let i = 0; i < n; i++) {
      const k = Math.max(0.03, f((i + 0.5) / n));
      out.push(feat(k > 0.98 ? poly : [shrink(poly[0], k, dir)], h - rh + (rh * i) / n, h - rh + (rh * (i + 1)) / n, roof));
    }
    return out;
  });
}
