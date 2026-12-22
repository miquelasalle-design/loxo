"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as ml from "maplibre-gl";
import { useEffect, useRef } from "react";
import { locale } from "@/lib/maplocale";
import type { CatalogDestination } from "@/lib/types";

ml.setWorkerUrl("/maplibre-gl-worker.mjs");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const paint = () => (document.documentElement.dataset.theme === "oscuro" ? { land: "#3d424a", sea: "#202327", line: "#5d646e" } : { land: "#ffffff", sea: "#d6dce4", line: "#c0c8d2" });

/** Esfera satinada con los destinos en foto. */
export default function Globe({ items, active, onActive }: { items: CatalogDestination[]; active: number; onActive: (i: number) => void }) {
  const el = useRef<HTMLDivElement>(null), ball = useRef<HTMLDivElement>(null), ref = useRef<ml.Map>(null), pins = useRef<HTMLElement[]>([]), cb = useRef(onActive), radius = useRef(300);
  useEffect(() => { cb.current = onActive; });
  /** Radio de la esfera para que, vista en perspectiva desde 1,5 veces la altura del lienzo, mida lo pedido. */
  const real = () => { const r = radius.current, d = 1.5 * (el.current?.clientHeight || 800); return (r * r) / d + Math.sqrt((r ** 4) / d ** 2 + r * r); };
  /** Zoom que da a la esfera un radio en píxeles: en proyección de globo depende de la latitud del centro. */
  const zoomFor = (lat: number) => Math.log2((real() * 2 * Math.PI * Math.cos((lat * Math.PI) / 180)) / 512);
  // Un poco al sur del destino: así la ficha inferior no tapa su foto.
  const south = (lat: number) => Math.max(-55, lat - 16);
  useEffect(() => {
    const size = () => {
      const w = el.current!.clientWidth, h = el.current!.clientHeight, top = w < 760 ? 212 : 268;
      radius.current = w < 760 ? Math.min(w * 0.66, (h - top) * 0.62) : Math.min(w * 0.42, (h - top) * 0.82);
      const cy = top + radius.current;
      Object.assign(ball.current!.style, { width: `${radius.current * 2}px`, height: `${radius.current * 2}px`, top: `${top}px` });
      return { top: Math.max(0, 2 * cy - h), bottom: Math.max(0, h - 2 * cy), left: 0, right: 0 };
    };
    let map: ml.Map;
    const c = paint(), pad = size(), lat = south(items[active].lat);
    try {
      map = new ml.Map({
        container: el.current!, center: [items[active].lon, lat], zoom: zoomFor(lat), minZoom: -2, attributionControl: { compact: true }, scrollZoom: false, doubleClickZoom: false, dragRotate: false, locale,
        style: {
          version: 8, projection: { type: "globe" }, sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
          layers: [
            { id: "land", type: "background", paint: { "background-color": c.land } },
            { id: "sea", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": c.sea } },
            { id: "bord", type: "line", source: "omt", "source-layer": "boundary", filter: ["==", ["get", "admin_level"], 2], paint: { "line-color": c.line, "line-width": 0.6 } },
          ],
        },
      });
    } catch { return; } // Sin WebGL queda la esfera y la ficha de foto.
    ref.current = map;
    map.jumpTo({ padding: pad });
    map.touchZoomRotate.disable();
    map.once("load", () => el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    pins.current = items.map((d, i) => {
      const b = document.createElement("button");
      b.className = `pin ${i === active ? "on" : ""}`; b.title = d.name; b.setAttribute("aria-label", d.name);
      b.style.backgroundImage = `url("${d.photo.url.replace(/\/\d+px-/, "/250px-")}")`;
      b.addEventListener("click", () => cb.current(i));
      new ml.Marker({ element: b, opacityWhenCovered: "0" }).setLngLat([d.lon, d.lat]).addTo(map);
      return b;
    });
    const theme = new MutationObserver(() => { const p = paint(); if (map.getLayer("land")) { map.setPaintProperty("land", "background-color", p.land); map.setPaintProperty("sea", "fill-color", p.sea); map.setPaintProperty("bord", "line-color", p.line); } });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(() => { if (!el.current) return; const p = size(); map.resize(); map.jumpTo({ zoom: zoomFor(map.getCenter().lat), padding: p }); });
    ro.observe(el.current!);
    return () => { theme.disconnect(); ro.disconnect(); map.remove(); ref.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const map = ref.current, d = items[active];
    pins.current.forEach((p, i) => p.classList.toggle("on", i === active));
    if (map && d) map.easeTo({ center: [d.lon, south(d.lat)], zoom: zoomFor(south(d.lat)), duration: still() ? 0 : 1600 });
  }, [active, items]);
  return <><div className="ball" ref={ball} aria-hidden="true" /><div ref={el} style={{ position: "absolute", inset: 0 }} role="application" aria-label="Globo con destinos" /></>;
}
