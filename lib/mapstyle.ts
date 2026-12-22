/** Estilo cartográfico propio sobre las teselas vectoriales de OpenFreeMap (esquema OpenMapTiles). */
import type { ExpressionSpecification as E, FilterSpecification as F, LayerSpecification as L, StyleSpecification } from "maplibre-gl";

const LIGHT = { land: "#f3f4f6", green: "#e3eae3", water: "#cfd9e3", road: "#ffffff", major: "#ffffff", edge: "#dde0e5", path: "#dcdfe4", rail: "#c6cad1", flat: "#e6e8ec", b3: "#e4e7ec", b3hi: "#cfd4dc", text: "#4a505a", soft: "#868d98", halo: "#ffffff", border: "#b4bac4", transit: "#7d8694" };
const DARK: typeof LIGHT = { land: "#17191c", green: "#1b211e", water: "#0e1318", road: "#2a2d32", major: "#363a40", edge: "#1a1c1f", path: "#26292d", rail: "#383c42", flat: "#202327", b3: "#2b2f34", b3hi: "#41474f", text: "#c3c8d0", soft: "#878e99", halo: "#141619", border: "#4a5059", transit: "#8b94a2" };

const z = (...s: number[]): E => ["interpolate", ["exponential", 1.5], ["zoom"], ...s] as unknown as E;
const name: E = ["coalesce", ["get", "name:es"], ["get", "name:latin"], ["get", "name"]];
const cls = (...c: string[]): F => ["in", ["get", "class"], ["literal", c]] as unknown as F;
const all = (...f: unknown[]): F => ["all", ...f] as unknown as F;

export function mapStyle(dark: boolean, satellite: boolean): StyleSpecification {
  const c = satellite ? { ...DARK, text: "#ffffff", soft: "#ffffff", halo: "#0d0f12", b3: "#e9ecf1", b3hi: "#ffffff" } : dark ? DARK : LIGHT;
  const road = (id: string, f: F, minzoom: number, w: number[], color: string): L[] => [
    { id: id + "-edge", type: "line", source: "omt", "source-layer": "transportation", minzoom: Math.max(minzoom, 12), filter: f, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.edge, "line-width": z(...w.map((n, i) => (i % 2 ? n + 1.6 : n))) } },
    { id, type: "line", source: "omt", "source-layer": "transportation", minzoom, filter: f, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": z(...w) } },
  ];
  const label = (id: string, layer: string, o: { f?: F; min?: number; max?: number; size: E | number; color?: string; bold?: boolean; layout?: object }): L => ({
    id, type: "symbol", source: "omt", "source-layer": layer, ...(o.f ? { filter: o.f } : {}), minzoom: o.min ?? 0, maxzoom: o.max ?? 24,
    layout: { "text-field": name, "text-font": [o.bold ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": o.size, "text-max-width": 8, "text-padding": 6, ...o.layout },
    paint: { "text-color": o.color ?? c.text, "text-halo-color": c.halo, "text-halo-width": 1.3 },
  } as L);
  const brunnel = (b: string, yes: boolean) => [yes ? "==" : "!=", ["coalesce", ["get", "brunnel"], ""], b];
  const rails = cls("rail", "transit");

  const base: L[] = satellite ? [{ id: "sat", type: "raster", source: "sat" }] : [
    { id: "land", type: "background", paint: { "background-color": c.land } },
    { id: "green", type: "fill", source: "omt", "source-layer": "landcover", filter: cls("wood", "grass", "wetland"), paint: { "fill-color": c.green, "fill-opacity": 0.8 } },
    { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": c.green, "fill-opacity": 0.7 } },
    { id: "pitch", type: "fill", source: "omt", "source-layer": "landuse", minzoom: 13, filter: cls("cemetery", "stadium", "pitch", "zoo"), paint: { "fill-color": c.green, "fill-opacity": 0.7 } },
    { id: "water", type: "fill", source: "omt", "source-layer": "water", filter: brunnel("tunnel", false) as unknown as F, paint: { "fill-color": c.water } },
    { id: "stream", type: "line", source: "omt", "source-layer": "waterway", minzoom: 11, paint: { "line-color": c.water, "line-width": z(11, 0.6, 18, 5) } },
    { id: "flat", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": c.flat, "fill-opacity": z(14, 0, 15, 1) } },
    { id: "runway", type: "line", source: "omt", "source-layer": "aeroway", minzoom: 10, filter: cls("runway", "taxiway"), paint: { "line-color": c.path, "line-width": z(10, 0.8, 16, 26) } },
    { id: "walk", type: "line", source: "omt", "source-layer": "transportation", minzoom: 15, filter: all(cls("path", "track"), brunnel("tunnel", false)), paint: { "line-color": c.path, "line-width": z(15, 0.8, 19, 4) } },
    ...road("minor", all(cls("minor", "service"), brunnel("tunnel", false)), 13, [13, 0.6, 16, 5, 19, 20], c.road),
    ...road("mid", all(cls("secondary", "tertiary"), brunnel("tunnel", false)), 11, [11, 0.7, 14, 3, 16, 9, 19, 28], c.road),
    ...road("main", all(cls("primary", "trunk", "motorway"), brunnel("tunnel", false)), 6, [6, 0.6, 11, 1.6, 14, 5, 16, 13, 19, 34], c.major),
    { id: "rail", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12, filter: all(rails, brunnel("tunnel", false)), paint: { "line-color": c.rail, "line-width": z(12, 0.7, 17, 2) } },
  ];
  return {
    version: 8, projection: { type: "globe" }, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    light: { anchor: "viewport", intensity: dark ? 0.25 : 0.32, position: [1.3, 210, 35] },
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      // Capa de 2016: la única con licencia CC BY 4.0. Las posteriores exigen licencia comercial de EOX.
      ...(satellite ? { sat: { type: "raster" as const, tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"], tileSize: 256, maxzoom: 14, attribution: '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)' } } : {}),
    },
    layers: [
      ...base,
      { id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: all(["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]), paint: { "line-color": c.border, "line-width": z(2, 0.5, 8, 1.4) } },
      // Red ferroviaria y de metro, también bajo tierra: se enciende desde «Capas».
      { id: "net", type: "line", source: "omt", "source-layer": "transportation", minzoom: 9, filter: rails, layout: { visibility: "none", "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.transit, "line-width": z(9, 1, 13, 2, 17, 5), "line-opacity": 0.85 } },
      { id: "building-3d", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 14, filter: ["!=", ["get", "hide_3d"], true] as unknown as F, layout: { visibility: "none" }, paint: {
        "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 5], 0, c.b3, 160, c.b3hi], "fill-extrusion-opacity": satellite ? 0.42 : dark ? 0.9 : 0.86, "fill-extrusion-vertical-gradient": true,
        "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.8, ["coalesce", ["get", "render_height"], 5]], "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.8, ["coalesce", ["get", "render_min_height"], 0]] } },
      label("t-water", "water_name", { size: 12, color: c.soft, min: 3 }),
      label("t-road", "transportation_name", { size: z(13, 10, 18, 13), color: c.soft, min: 14, layout: { "symbol-placement": "line", "symbol-spacing": 420 } }),
      label("t-hood", "place", { f: cls("suburb", "quarter", "neighbourhood"), size: z(11, 10.5, 16, 14), color: c.soft, min: 11.5, max: 16.5 }),
      label("t-station", "poi", { f: cls("railway"), size: z(13, 10, 17, 13), color: c.transit, bold: true, min: 13, layout: { visibility: "none" } }),
      label("t-town", "place", { f: cls("town", "village"), size: z(8, 10.5, 14, 15), min: 8, max: 15 }),
      label("t-city", "place", { f: cls("city"), size: z(4, 11, 12, 22), min: 4, max: 13.5, bold: true }),
      label("t-country", "place", { f: cls("country"), size: z(1, 9.5, 6, 17), max: 8, color: c.soft }),
    ],
  };
}
