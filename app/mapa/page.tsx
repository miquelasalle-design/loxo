"use client";
import { ArrowUpDown, Layers, List, LocateFixed, Minus, Plus, Search as SearchIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { Directions } from "@/components/Directions";
import type { MapStop } from "@/components/Map";
import { Panel } from "@/components/Panel";
import { PickDay, PlaceCard, PlaceRow } from "@/components/PlaceCard";
import { openSearch } from "@/components/Search";
import { Failed, Finder, Loading, Modal, toast } from "@/components/ui";
import { api, mainTerminal, useApi, useDebounced } from "@/lib/client";
import { haversine, nowIn } from "@/lib/geo";
import { handoff } from "@/lib/handoff";
import { modelOf, type Landmark } from "@/lib/landmarks";
import type { Forecast } from "@/lib/server/providers";
import { undoTrip, useStore } from "@/lib/store";
import { addWithRoute, currentTrip, loadLegs, type Segment } from "@/lib/tripops";
import type { LatLon, Leg, Place } from "@/lib/types";

const MapView = dynamic(() => import("@/components/Map"), { ssr: false });
const CATS = [["sights", "Qué ver"], ["restaurante", "Comer"], ["cafe", "Cafés"], ["hotel", "Hoteles"], ["ocio", "Actividades"], ["tienda", "Tiendas"], ["transporte", "Estaciones"]] as const;
/** Celdas de unos 4 km: mover un poco el mapa no dispara consultas nuevas. */
const cell = (x: number) => (Math.round(x / 0.04) * 0.04).toFixed(2);
interface End extends LatLon { name: string }

export default function Page() { return <Suspense><Explorer /></Suspense>; }

function Explorer() {
  const sp = useSearchParams(), { trips, saved, ready } = useStore();
  const q0 = { lat: Number(sp.get("lat")), lon: Number(sp.get("lon")) }, given = !!(q0.lat || q0.lon);
  const { now: live, next: ahead } = useMemo(() => currentTrip(trips), [trips]);
  const [center, setCenter] = useState<LatLon>(given ? q0 : { lat: 51.5045, lon: -0.1005 }), [view, setView] = useState(center), [zoom, setZoom] = useState(given ? 15 : 14.2);
  const [cat, setCat] = useState("sights"), [sat, setSat] = useState(false), [d3, setD3] = useState(true), [terrain, setTerrain] = useState(false), [net, setNet] = useState(false), [layers, setLayers] = useState(false), [list, setList] = useState(false);
  const [sel, setSel] = useState<Place>(), [mon, setMon] = useState<string>(), [me, setMe] = useState<LatLon>(), [locating, setLocating] = useState(false);
  const [route, setRoute] = useState<{ from?: End; to?: End; place?: Place }>(), [paths, setPaths] = useState<Segment[]>(), [picking, setPicking] = useState<"from" | "to">(), [saving, setSaving] = useState<Leg>();
  const [wide, setWide] = useState(true);
  useEffect(() => { const q = matchMedia("(min-width: 761px)"), f = () => setWide(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  const map = useRef<MlMap>(null), started = useRef(false);

  // Dispositivos modestos: arranca en plano. El 3D sigue a un toque.
  useEffect(() => { if ((navigator.hardwareConcurrency ?? 8) < 4) setD3(false); }, []);
  // Sin destino pedido, el mapa se abre en el viaje en curso o en el próximo.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    if (!given && ahead) { const s = ahead.brief.stops[0], p = s.lodging ?? s.city; setCenter(p); setView(p); }
    if (live) setCat("viaje");
  }, [ready, given, ahead, live]);
  useEffect(() => {
    const lat = Number(sp.get("lat")), lon = Number(sp.get("lon"));
    if (!lat && !lon) return;
    setCenter({ lat, lon }); setView({ lat, lon });
    const p = handoff.place, r = handoff.route;
    handoff.place = undefined; handoff.route = undefined;
    if (p) { setSel(p); setMon(undefined); if (r) begin(p); else setRoute(undefined); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const locate = useCallback((then?: (p: LatLon) => void) => {
    if (!navigator.geolocation) return toast("Este navegador no ofrece ubicación");
    setLocating(true);
    navigator.geolocation.getCurrentPosition((g) => { const p = { lat: g.coords.latitude, lon: g.coords.longitude }; setMe(p); setLocating(false); if (then) then(p); else { setCenter(p); setView(p); } },
      (e) => { setLocating(false); toast(e.code === 1 ? "Sin permiso de ubicación. Puedes buscar la zona." : "No se ha podido obtener tu ubicación."); }, { timeout: 12000, maximumAge: 60000 });
  }, []);
  useEffect(() => { if (sp.get("aqui")) locate(); }, [sp, locate]);

  /* Lugares de la capa activa */
  const at = useDebounced(view, 500), far = zoom < 11, trip = cat === "viaje" ? live ?? ahead : undefined;
  const res = useApi<Place[]>(cat === "sights" || cat === "ocio" ? "sights" : "pois", far || trip || cat === "guardados" || cat === "" || cat === "viaje" ? null : cat === "sights" || cat === "ocio" ? { lat: cell(at.lat), lon: cell(at.lon) } : { lat: at.lat.toFixed(2), lon: at.lon.toFixed(2), kind: cat, r: 1800 });
  const [kept, setKept] = useState<{ cat: string; l: Place[] }>({ cat: "", l: [] });
  useEffect(() => { if (res.data) setKept({ cat, l: res.data }); }, [res.data, cat]);
  const shown = useMemo(() => {
    const l = cat === "guardados" ? saved.flatMap((s) => (s.place ? [s.place] : [])) : kept.cat === cat && !far ? kept.l : [];
    return cat === "sights" ? l.slice(0, 26) : cat === "ocio" ? l.filter((p) => ["ocio", "teatro", "parque", "playa", "mercado", "museo"].includes(p.category)).slice(0, 30) : l.slice(0, 60);
  }, [cat, kept, saved, far]);
  const pois = useMemo(() => (route || trip ? [] : sel && !shown.some((p) => p.id === sel.id) ? [sel, ...shown] : shown), [route, trip, shown, sel]);

  /* Viaje en el mapa: solo la jornada que toca */
  const today = trip && nowIn(trip.brief.stops[0].city.tz).date, di = trip ? Math.max(0, trip.days.findIndex((d) => d.date === today)) : 0, day = trip?.days[di];
  const [dayPaths, setDayPaths] = useState<Segment[]>();
  useEffect(() => { let ok = true; if (trip) loadLegs(trip, di).then((r) => ok && setDayPaths(r.paths)); else setDayPaths(undefined); return () => { ok = false; }; }, [trip?.id, di]); // eslint-disable-line react-hooks/exhaustive-deps
  let n = 0;
  const lodging = trip?.brief.stops[day!.stop].lodging;
  const stops: MapStop[] = [
    ...(me ? [{ id: "me", label: "", title: "Tu ubicación", kind: "me" as const, lat: me.lat, lon: me.lon }] : []),
    ...(route ? [route.from && { id: "a", label: "", title: route.from.name, kind: "dot" as const, lat: route.from.lat, lon: route.from.lon }, route.to && { id: "b", label: "", title: route.to.name, kind: "end" as const, lat: route.to.lat, lon: route.to.lon }].filter((x) => !!x) : []),
    ...(day && !route ? [...(lodging ? [{ id: "base", label: "", title: lodging.name, kind: "home" as const, lat: lodging.lat, lon: lodging.lon }] : []), ...day.items.flatMap((i) => (i.place ? [{ id: i.place.id, label: String(++n), title: i.title, lat: i.place.lat, lon: i.place.lon }] : []))] : []),
  ];

  /* Rutas */
  const around = (p: LatLon) => trips.flatMap((t) => t.brief.stops).find((s) => s.lodging && haversine(s.city, p) < 60000)?.lodging;
  function begin(p: Place) { const l = around(p); setRoute({ from: me && haversine(me, p) < 200000 ? { ...me, name: "Mi ubicación" } : l, to: p, place: p }); setPaths(undefined); setMon(undefined); }
  const wx = useApi<Forecast>("forecast", route?.to ? { lat: route.to.lat.toFixed(1), lon: route.to.lon.toFixed(1) } : null);
  const click = (p: LatLon) => {
    if (picking) { setRoute((r) => ({ ...r, [picking]: { ...p, name: "Punto del mapa" }, ...(picking === "to" ? { place: undefined } : {}) })); setPicking(undefined); return; }
    setLayers(false);
    if (!route) { setSel(undefined); setMon(undefined); }
  };
  const pickMonument = async (l: Landmark) => {
    setMon(l.id); setList(false);
    const known = kept.l.find((p) => p.id === `wd:${l.id}`), near = known ? [known] : await api<Place[]>("sights", { lat: cell(l.center[1]), lon: cell(l.center[0]) }).catch(() => []);
    setSel(near.find((p) => p.id === `wd:${l.id}`) ?? { id: `wd:${l.id}`, name: l.name, category: "monumento", lat: l.center[1], lon: l.center[0], source: { provider: "OpenStreetMap", status: "verificado", ref: `https://www.wikidata.org/wiki/${l.id}` } });
  };
  const back = () => { setRoute(undefined); setPaths(undefined); setPicking(undefined); };
  const open = (p?: Place) => { setSel(p); setMon(undefined); setList(false); };
  const panel = !!(sel || route || list);
  const pad = wide ? { left: panel ? 440 : 60, top: 130, right: 90, bottom: 50 } : { left: 40, right: route ? 80 : 40, top: route ? 60 : 130, bottom: panel ? innerHeight * (route?.from && route.to ? 0.6 : 0.48) : 60 };
  const Toggle = ({ on, set, t }: { on: boolean; set: (b: boolean) => void; t: string }) => <button className="opt" role="switch" aria-checked={on} onClick={() => set(!on)}>{t}<span className="switch" aria-checked={on} aria-hidden="true" /></button>;

  return (
    <div className="full withtab">
      <h1 className="sr">Mapa</h1>
      <MapView satellite={sat} d3={d3} terrain={terrain} network={net} center={center} zoom={given ? 15 : 14.2} onMap={(m) => { map.current = m; }} pad={pad} pois={pois} active={route ? undefined : sel?.id} landmark={mon} stops={stops} paths={route ? paths : dayPaths}
        fitKey={route?.from && route.to ? `${route.from.lat}${route.to.lat}${paths?.length ?? 0}` : trip ? `t${trip.id}${dayPaths?.length ?? 0}` : undefined}
        onPoi={(id) => open(pois.find((p) => p.id === id))} onSelect={(id) => open(day?.items.find((i) => i.place?.id === id)?.place)} onLandmark={picking ? undefined : pickMonument} onClick={click} onMove={(c, z) => { setView(c); setZoom(z); }} />

      <div className="map-top">
        {!route && <><button className="map-search glass" onClick={openSearch}><SearchIcon size={19} strokeWidth={1.8} /> Buscar</button>
          <div className="map-cats" role="group" aria-label="Qué mostrar">
            {ahead && <button className="chip" aria-pressed={cat === "viaje"} onClick={() => { setCat(cat === "viaje" ? "sights" : "viaje"); open(); }}>{live ? "Mi día" : "Mi viaje"}</button>}
            {CATS.map(([k, t]) => <button key={k} className="chip" aria-pressed={cat === k} onClick={() => { setCat(cat === k ? "" : k); open(); }}>{t}</button>)}
            {saved.some((s) => s.place) && <button className="chip" aria-pressed={cat === "guardados"} onClick={() => { setCat("guardados"); open(); }}>Guardados</button>}
          </div></>}
      </div>
      <div className="map-side">
        <div style={{ position: "relative" }}><div className="glass pair"><button className="round" aria-label="Capas" aria-expanded={layers} onClick={() => setLayers(!layers)}><Layers size={20} strokeWidth={1.8} /></button><button className="round" aria-pressed={d3} aria-label="Vista 3D" onClick={() => setD3(!d3)}><b style={{ fontSize: ".86rem" }}>3D</b></button></div>
          {layers && <div className="layers glass" role="group" aria-label="Capas"><div className="bases"><button aria-pressed={!sat} onClick={() => setSat(false)}>Mapa</button><button aria-pressed={sat} onClick={() => setSat(true)}>Satélite</button></div>
            <Toggle on={net} set={setNet} t="Metro y tren" /><Toggle on={d3} set={setD3} t="Edificios 3D" /><Toggle on={terrain} set={setTerrain} t="Relieve" /></div>}</div>
        {wide && <div className="glass pair"><button className="round" aria-label="Acercar" onClick={() => map.current?.zoomIn()}><Plus size={19} strokeWidth={1.8} /></button><button className="round" aria-label="Alejar" onClick={() => map.current?.zoomOut()}><Minus size={19} strokeWidth={1.8} /></button></div>}
        <button className="round glass" aria-label="Mi ubicación" disabled={locating} onClick={() => locate()}><LocateFixed size={20} strokeWidth={1.8} /></button>
        {!route && !trip && <button className="round glass" aria-label="Ver lista" aria-pressed={list} onClick={() => { setList(!list); setSel(undefined); setMon(undefined); }}><List size={20} strokeWidth={1.8} /></button>}
      </div>

      {picking && <div className="offline" role="status" style={{ top: "auto", bottom: 30, position: "absolute" }}>Toca {picking === "from" ? "el punto de salida" : "el destino"} en el mapa</div>}
      {route && !picking ? <Panel key={route.from && route.to ? "ruta" : "origen"} title="Cómo llegar" onClose={back} open={route.from && route.to ? 62 : 48} auto={!route.from || !route.to}>
        <div className="stack">
          <Ends route={route} onSwap={() => { setPaths(undefined); setRoute({ from: route.to, to: route.from }); }} set={(k, e) => { setPaths(undefined); setRoute({ ...route, [k]: e, ...(k === "to" ? { place: undefined } : {}) }); }} />
          {(!route.from || !route.to) && <div className="chips"><button className="chip" disabled={locating} onClick={() => locate((p) => setRoute((r) => ({ ...r, [r?.from ? "to" : "from"]: { ...p, name: "Mi ubicación" } })))}>Mi ubicación</button>{route.to && around(route.to) && <button className="chip" onClick={() => setRoute({ ...route, from: around(route.to!) })}>Alojamiento</button>}<button className="chip" onClick={() => setPicking(route.from ? "to" : "from")}>Punto del mapa</button></div>}
          {route.from && route.to && (wx.data ? <Directions key={`${route.from.lat}${route.from.lon}${route.to.lat}${route.to.lon}`} from={route.from} to={route.to} tz={wx.data.tz} onPaths={setPaths} action={route.place ? { label: "Añadir al viaje", run: setSaving } : undefined} /> : wx.error ? <Failed error={wx.error} retry={wx.retry} /> : <Loading text="Preparando" rows={2} />)}
        </div>
      </Panel> : sel && !picking ? <Panel key={sel.id} title={sel.name} onClose={() => { setSel(undefined); setMon(undefined); }} auto>
        <PlaceCard p={sel} near={me} onRoute={() => begin(sel)} on3d={modelOf(sel) && mon !== modelOf(sel)!.id ? () => { setD3(true); setMon(modelOf(sel)!.id); } : undefined} />
      </Panel> : list && <Panel title={CATS.find((c) => c[0] === cat)?.[1] ?? "Lugares"} onClose={() => setList(false)}>
        {far ? <p className="note">Acércate a una ciudad.</p> : res.error && !shown.length ? <Failed error={res.error} retry={res.retry} /> : res.loading && !shown.length ? <Loading text="Buscando" /> : shown.length ? shown.map((p) => <PlaceRow key={p.id} p={p} near={at} onClick={() => open(p)} />) : <p className="note">Nada documentado por aquí.</p>}
      </Panel>}
      {!panel && !far && res.loading && !shown.length && <div className="offline" style={{ position: "absolute", top: "auto", bottom: 24 }} role="status">Buscando lugares</div>}
      {saving && route?.from && route.place && <Modal title="¿Qué día?" onClose={() => setSaving(undefined)}><PickDay at={route.place} onPick={(t, i) => { const kept = addWithRoute(t.id, i, route.from!, route.place!, saving); setSaving(undefined); toast(kept ? `Añadido a ${t.title} con su ruta` : `Añadido a ${t.title}. La ruta se calcula desde la parada anterior`, { label: "Deshacer", run: () => undoTrip(t.id) }); }} /></Modal>}
    </div>
  );
}

function Ends({ route, set, onSwap }: { route: { from?: End; to?: End }; set: (k: "from" | "to", e?: End) => void; onSwap: () => void }) {
  const near = route.to ?? route.from;
  return (
    <div className="ends">{(["from", "to"] as const).map((k) => <div className="end" key={k}><i /><Finder key={route[k]?.name ?? "vacio"} bare kind="place" near={near} initial={route[k]?.name ?? ""} label={k === "from" ? "Origen" : "Destino"} placeholder={k === "from" ? "¿Desde dónde?" : "¿A dónde?"} onPick={({ place }) => { if (place) void mainTerminal(place).then((p) => set(k, p as Place)); }} /></div>)}
      <button className="icon-btn swap" aria-label="Invertir origen y destino" onClick={onSwap}><ArrowUpDown size={18} /></button></div>
  );
}
