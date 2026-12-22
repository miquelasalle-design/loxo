"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import type * as GeoJSON from "geojson";
import * as ml from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { haversine } from "@/lib/geo";
import { LANDMARKS, modelOf, type Landmark } from "@/lib/landmarks";
import { locale } from "@/lib/maplocale";
import { mapStyle } from "@/lib/mapstyle";
import { useDark } from "@/lib/theme";
import type { LatLon, Place } from "@/lib/types";

ml.setWorkerUrl("/maplibre-gl-worker.mjs");

export interface MapStop extends LatLon { id: string; label: string; title: string; kind?: "home" | "me" | "dot" | "end" }
/** Tramo dibujado. Sin color propio usa el acento; a pie va punteado. */
export interface MapPath { coords: [number, number][]; color?: string; walk?: boolean }
export interface Pad { left?: number; right?: number; top?: number; bottom?: number }

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const models = new Map<string, Promise<GeoJSON.FeatureCollection>>();
const model = (id: string) => { if (!models.has(id)) models.set(id, fetch(`/models/${id}.json`).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).catch(() => { models.delete(id); return EMPTY; })); return models.get(id)!; };
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
/** Color documentado del volumen; si no consta, piedra clara neutra. */
const TINT = (): ml.ExpressionSpecification => ["coalesce", ["get", "c"], document.documentElement.dataset.theme === "oscuro" ? "#8b8f96" : "#cfc9bd"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const BED = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 15h18M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3"/></svg>';

export default function MapView({ satellite = false, d3 = false, terrain = false, network = false, stops = [], pois = [], paths, active, landmark, onSelect, onPoi, onLandmark, onClick, onMap, center, zoom = 12, fitKey, onMove, pad, tilt = 52 }: {
  satellite?: boolean; d3?: boolean; terrain?: boolean; /** Red de metro y tren. */ network?: boolean; stops?: MapStop[]; pois?: Place[]; paths?: MapPath[]; active?: string; landmark?: string;
  onSelect?: (id: string) => void; onPoi?: (id: string) => void; onLandmark?: (l: Landmark) => void; onClick?: (p: LatLon) => void; onMap?: (m: ml.Map) => void; center: LatLon; zoom?: number;
  /** Al cambiar, el mapa encuadra paradas y ruta. */ fitKey?: string; onMove?: (c: LatLon, zoom: number) => void; /** Zona tapada por paneles. */ pad?: Pad; tilt?: number;
}) {
  const dark = useDark(), look = `${satellite}${dark}`;
  const el = useRef<HTMLDivElement>(null), ref = useRef<ml.Map>(null);
  // Qué estilo ha terminado de cargar: mientras no sea el pedido, nada toca las capas.
  const [loaded, setLoaded] = useState<{ look: string; n: number }>(), want = useRef(look), ready = loaded?.look === look ? loaded.n : 0;
  const [fail, setFail] = useState("");
  const cb = useRef({ onSelect, onPoi, onLandmark, onClick, onMove, pad });
  useEffect(() => { cb.current = { onSelect, onPoi, onLandmark, onClick, onMove, pad }; });
  const box = () => ({ top: 60, right: 60, bottom: 60, left: 60, ...cb.current.pad });
  /** Desplaza el centro para que lo elegido no quede bajo un panel. */
  const off = (): [number, number] => { const p = cb.current.pad ?? {}; return [((p.left ?? 0) - (p.right ?? 0)) / 2, ((p.top ?? 0) - (p.bottom ?? 0)) / 2]; };

  useEffect(() => {
    let map: ml.Map;
    try {
      map = new ml.Map({ container: el.current!, style: mapStyle(dark, satellite), center: [center.lon, center.lat], zoom, pitch: d3 || terrain ? tilt : 0, bearing: d3 || terrain ? -16 : 0, attributionControl: { compact: true }, maxPitch: 75, locale });
    } catch { setFail("Este dispositivo no puede mostrar el mapa."); return; }
    ref.current = map;
    onMap?.(map);
    // El crédito empieza plegado: se abre con su botón.
    map.once("load", () => el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    map.on("style.load", () => setLoaded((x) => ({ look: want.current, n: (x?.n ?? 0) + 1 })));
    const at = (p: ml.Point, ids: string[]) => { const l = ids.filter((i) => map.getLayer(i)); return l.length ? map.queryRenderedFeatures([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]], { layers: l })[0] : undefined; };
    map.on("click", (e) => {
      const hit = cb.current.onPoi && at(e.point, ["poi", "poi-cluster"]);
      if (hit) {
        if (hit.properties.cluster) map.easeTo({ center: (hit.geometry as GeoJSON.Point).coordinates as [number, number], zoom: map.getZoom() + 2 });
        else cb.current.onPoi?.(hit.properties.id as string);
        return;
      }
      const mon = cb.current.onLandmark && at(e.point, ["lm"]), l = mon && LANDMARKS.find((x) => x.id === mon.properties.id);
      if (l) return cb.current.onLandmark!(l);
      cb.current.onClick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    map.on("mousemove", (e) => { map.getCanvas().style.cursor = (cb.current.onPoi && at(e.point, ["poi", "poi-cluster"])) || (cb.current.onLandmark && at(e.point, ["lm"])) ? "pointer" : ""; });
    // De cerca, el propio monumento en 3D sustituye a su foto.
    const close = () => el.current?.toggleAttribute("data-close", map.getZoom() >= 14);
    close(); map.on("zoom", close);
    map.on("moveend", () => { const c = map.getCenter(); cb.current.onMove?.({ lat: c.lat, lon: c.lng }, map.getZoom()); });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); map.remove(); ref.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (first.current) { first.current = false; return; } want.current = look; ref.current?.setStyle(mapStyle(dark, satellite), { diff: false }); }, [look]);

  // Capas propias: se reconstruyen tras cada cambio de estilo.
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready || map.getSource("route")) return;
    const accent = css("--accent"), surface = css("--surface"), ink = css("--ink"), round = { "line-cap": "round", "line-join": "round" } as const;
    map.addSource("route", { type: "geojson", data: EMPTY });
    map.addLayer({ id: "route-case", type: "line", source: "route", filter: ["!", ["get", "walk"]], layout: round, paint: { "line-color": surface, "line-width": 9 } }, "building-3d");
    map.addLayer({ id: "route", type: "line", source: "route", filter: ["!", ["get", "walk"]], layout: round, paint: { "line-color": ["coalesce", ["get", "color"], accent], "line-width": 5 } }, "building-3d");
    map.addLayer({ id: "route-walk", type: "line", source: "route", filter: ["get", "walk"], layout: round, paint: { "line-color": accent, "line-width": 4.5, "line-dasharray": [0.1, 1.9] } }, "building-3d");
    map.addSource("lm", { type: "geojson", data: EMPTY, attribution: 'Modelos 3D: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    map.addLayer({ id: "lm", type: "fill-extrusion", source: "lm", minzoom: 13, paint: { "fill-extrusion-color": TINT(), "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "b"], "fill-extrusion-opacity": 0.98 } });
    map.addSource("lm-name", { type: "geojson", data: { type: "FeatureCollection", features: LANDMARKS.map((l) => ({ type: "Feature", properties: { name: l.name }, geometry: { type: "Point", coordinates: l.center } })) } });
    map.addLayer({ id: "lm-name", type: "symbol", source: "lm-name", minzoom: 14, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-anchor": "top", "text-offset": [0, 1.6], "text-max-width": 9 }, paint: { "text-color": ink, "text-halo-color": surface, "text-halo-width": 1.6 } });
    map.addSource("pois", { type: "geojson", data: EMPTY, cluster: true, clusterRadius: 30, clusterMaxZoom: 14 });
    map.addLayer({ id: "poi-cluster", type: "circle", source: "pois", filter: ["has", "point_count"], paint: { "circle-color": surface, "circle-radius": ["step", ["get", "point_count"], 13, 10, 16, 30, 20], "circle-stroke-width": 1, "circle-stroke-color": "rgba(90,98,110,.35)" } });
    map.addLayer({ id: "poi-n", type: "symbol", source: "pois", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": ink } });
    map.addLayer({ id: "poi", type: "circle", source: "pois", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["case", ["get", "on"], accent, ink], "circle-radius": ["case", ["get", "on"], 10, 5.5], "circle-stroke-width": 2.5, "circle-stroke-color": surface } });
    map.addLayer({ id: "poi-name", type: "symbol", source: "pois", minzoom: 14.8, filter: ["!", ["has", "point_count"]], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 0.9], "text-anchor": "top", "text-max-width": 9 }, paint: { "text-color": ink, "text-halo-color": surface, "text-halo-width": 1.4 } });
  }, [ready]);

  // La ruta se dibuja de un extremo a otro.
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready) return;
    const src = map.getSource("route") as ml.GeoJSONSource | undefined, list = (paths ?? []).filter((p) => p.coords.length > 1), total = list.reduce((s, p) => s + p.coords.length, 0);
    const draw = (n: number) => src?.setData({ type: "FeatureCollection", features: list.flatMap((p) => { const c = p.coords.slice(0, Math.max(0, n)); n -= p.coords.length; return c.length > 1 ? [{ type: "Feature" as const, properties: { color: p.color ?? null, walk: !!p.walk }, geometry: { type: "LineString" as const, coordinates: c } }] : []; }) });
    if (!total || still() || document.hidden) { draw(total); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 650); draw(Math.ceil(total * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    // Si la pestaña se congela a mitad de la animación, el trazado queda completo igualmente.
    const end = setTimeout(() => { cancelAnimationFrame(raf); if (ref.current === map) draw(total); }, 900);
    return () => { cancelAnimationFrame(raf); clearTimeout(end); };
  }, [paths, ready]);

  // Los más notorios llevan foto; el resto, un punto discreto.
  const key = pois.map((p) => p.id).join(), pinned = pois.filter((p) => p.photo).slice(0, 12);
  useEffect(() => {
    const map = ref.current;
    if (!map) return;
    const ms = pinned.map((p) => {
      const b = document.createElement("button");
      b.className = `ppin ${p.id === active ? "on" : ""} ${modelOf(p) ? "solid3d" : ""}`; b.dataset.id = p.id; b.title = p.name; b.setAttribute("aria-label", p.name);
      b.style.backgroundImage = `url("${p.photo!.url.replace(/\/\d+px-/, "/250px-")}")`;
      b.addEventListener("click", (e) => { e.stopPropagation(); cb.current.onPoi?.(p.id); });
      return new ml.Marker({ element: b, opacityWhenCovered: "1" }).setLngLat([p.lon, p.lat]).addTo(map);
    });
    return () => ms.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    const map = ref.current;
    el.current?.querySelectorAll<HTMLElement>(".ppin").forEach((b) => b.classList.toggle("on", b.dataset.id === active));
    if (!map || !ready) return;
    (map.getSource("pois") as ml.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: pois.filter((p) => !pinned.includes(p)).map((p) => ({ type: "Feature", properties: { id: p.id, name: p.name, on: p.id === active }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active, ready]);

  useEffect(() => {
    const map = ref.current;
    if (!map || !ready) return;
    if (terrain) {
      if (!map.getSource("dem")) map.addSource("dem", { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: "Relieve: Terrain Tiles (AWS)" });
      map.setTerrain({ source: "dem", exaggeration: 1.2 });
    } else if (map.getTerrain()) map.setTerrain(null);
    const show = (id: string, v: boolean) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v ? "visible" : "none"); };
    show("building-3d", d3); show("lm", d3); show("lm-name", d3); show("net", network); show("t-station", network);
  }, [terrain, d3, network, ready]);

  // Monumentos: solo se descargan los cercanos y a escala de barrio.
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready || !d3) return;
    let live = true, shown = "";
    const load = async () => {
      if (map.getZoom() < 13) return;
      const c = map.getCenter(), at = { lat: c.lat, lon: c.lng };
      const near = LANDMARKS.map((l) => ({ l, m: haversine(at, { lat: l.center[1], lon: l.center[0] }) })).filter((x) => x.m < 4500).sort((a, b) => a.m - b.m).slice(0, 6).map((x) => x.l), id = near.map((l) => l.id).sort().join();
      if (id === shown || !near.length) return;
      shown = id;
      const all = await Promise.all(near.map((l) => model(l.id)));
      if (!live || !map.getSource("lm")) return;
      const features = all.flatMap((m, i) => m.features.map((f) => ({ ...f, properties: { ...f.properties, id: near[i].id } })));
      (map.getSource("lm") as ml.GeoJSONSource).setData({ type: "FeatureCollection", features });
      // El edificio genérico que ocupa el mismo sitio se oculta para que no se superpongan.
      const spots = new Map<string, number[]>();
      for (const f of features) { const r = (f.geometry as GeoJSON.Polygon).coordinates[0], p = [r.reduce((s, x) => s + x[0], 0) / r.length, r.reduce((s, x) => s + x[1], 0) / r.length]; spots.set(p.map((n) => n.toFixed(4)).join(), p); }
      map.setFilter("building-3d", ["all", ["!=", ["get", "hide_3d"], true], [">", ["distance", { type: "MultiPoint", coordinates: [...spots.values()] }], 0.5]] as unknown as ml.FilterSpecification);
    };
    void load();
    map.on("moveend", load);
    return () => { live = false; map.off("moveend", load); };
  }, [ready, d3]);
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready || !map.getLayer("lm")) return;
    map.setPaintProperty("lm", "fill-extrusion-color", landmark ? ["case", ["==", ["get", "id"], landmark], css("--accent"), TINT()] : TINT());
    const l = LANDMARKS.find((x) => x.id === landmark);
    if (l) map.flyTo({ center: l.center, zoom: l.height > 200 ? 15.4 : 16.4, pitch: 62, bearing: map.getBearing() || -24, offset: off(), duration: still() ? 0 : 1300 });
  }, [landmark, ready]);

  const tilted = d3 || terrain;
  const was = useRef(tilted);
  useEffect(() => { if (was.current === tilted) return; was.current = tilted; ref.current?.easeTo({ pitch: tilted ? tilt : 0, bearing: tilted ? -16 : 0, duration: still() ? 0 : 700 }); }, [tilted, tilt]);

  const stopKey = stops.map((s) => s.id + s.lat + s.lon + s.label).join("|");
  useEffect(() => {
    const map = ref.current;
    if (!map) return;
    const ms = stops.map((s) => {
      const fixed = !!s.kind && s.kind !== "home", b = document.createElement(fixed ? "div" : "button");
      b.className = `stop ${s.kind ?? ""} ${s.id === active ? "on" : ""}`;
      if (s.kind === "home") b.innerHTML = BED; else b.textContent = s.label;
      b.setAttribute("aria-label", s.title); b.title = s.title;
      if (!fixed) b.addEventListener("click", (e) => { e.stopPropagation(); cb.current.onSelect?.(s.id); });
      return new ml.Marker({ element: b, opacityWhenCovered: "1" }).setLngLat([s.lon, s.lat]).addTo(map);
    });
    return () => ms.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopKey, active]);

  useEffect(() => {
    const map = ref.current, pts = [...stops.map((s): [number, number] => [s.lon, s.lat]), ...(paths ?? []).flatMap((p) => p.coords)];
    if (!map || fitKey === undefined || !pts.length) return;
    const b = new ml.LngLatBounds(); pts.forEach((p) => b.extend(p));
    // Con el panel alto del móvil queda una franja estrecha: solo en vista cenital cabe la ruta entera.
    const flat = box().bottom > innerHeight * 0.55;
    map.fitBounds(b, { padding: box(), maxZoom: 15.5, pitch: flat ? 0 : map.getPitch(), bearing: flat ? 0 : map.getBearing(), duration: still() ? 0 : 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, ready > 0]);
  useEffect(() => {
    const map = ref.current, p = stops.find((s) => s.id === active) ?? pois.find((x) => x.id === active);
    if (map && p) map.easeTo({ center: [p.lon, p.lat], offset: off(), zoom: Math.max(map.getZoom(), pois.length ? 14 : 12), duration: still() ? 0 : 650 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) { moved.current = true; return; }
    if (fitKey === undefined) ref.current?.flyTo({ center: [center.lon, center.lat], zoom, offset: off(), duration: still() ? 0 : 1100 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lon]);

  return <div className="map">{fail ? <div className="empty"><p>{fail}</p></div> : <div className="canvas" data-3d={d3} ref={el} role="application" aria-label="Mapa interactivo" />}</div>;
}
