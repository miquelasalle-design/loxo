"use client";
import { Bookmark, Box, ChevronDown, Map as MapIcon, Navigation, Plus, Share } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { CATEGORY } from "@/lib/client";
import { fmtDate, fmtDistance, haversine } from "@/lib/geo";
import { handoff } from "@/lib/handoff";
import { modelOf } from "@/lib/landmarks";
import { share } from "@/lib/share";
import { toggleSaved, undoTrip, useStore, type Saved } from "@/lib/store";
import { addPlace } from "@/lib/tripops";
import type { LatLon, Place, Trip } from "@/lib/types";
import { Credit, Modal, Photo, Source, toast } from "./ui";

const FOOD = ["restaurante", "cafe", "bar", "panaderia"];
export const savedPlace = (p: Place): Saved => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, collection: FOOD.includes(p.category) ? "Para comer" : "Quiero visitar", photo: p.photo, place: p, subtitle: CATEGORY[p.category] });
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Ficha compacta de un lugar. Lo secundario queda plegado. */
export function PlaceCard({ p, near, onRoute, onMap, on3d }: { p: Place; near?: LatLon; onRoute?: () => void; onMap?: () => void; on3d?: () => void }) {
  const { saved } = useStore(), router = useRouter(), [more, setMore] = useState(false), [adding, setAdding] = useState(false);
  const on = saved.some((s) => s.id === p.id), url = `/mapa?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`, food = FOOD.includes(p.category) || p.category === "hotel";
  const go = (route: boolean) => { handoff.place = p; handoff.route = route; router.push(url); };
  const save = () => { toggleSaved(savedPlace(p)); toast(on ? "Quitado de guardados" : "Guardado", { label: "Deshacer", run: () => toggleSaved(savedPlace(p)) }); };
  return (
    <div className="stack" style={{ gap: 16 }}>
      {p.photo && <Photo photo={p.photo} alt={p.name} sizes={960} eager><div className="card-h" /></Photo>}
      <div>
        <p className="muted small">{[cap(p.cuisine ?? CATEGORY[p.category]), near && `a ${fmtDistance(haversine(near, p))}`].filter(Boolean).join(" · ")}</p>
        {p.description && <p className="clamp2" style={{ marginTop: 4 }}>{cap(p.description)}</p>}
      </div>
      <div className="acts">
        <button className="main" aria-label="Cómo llegar" onClick={onRoute ?? (() => go(true))}><Navigation size={20} strokeWidth={1.8} />Llegar</button>
        <button onClick={() => setAdding(true)}><Plus size={20} strokeWidth={1.8} />Al viaje</button>
        <button aria-pressed={on} onClick={save}><Bookmark size={20} strokeWidth={1.8} />{on ? "Guardado" : "Guardar"}</button>
        {on3d ? <button aria-label="Ver en 3D" onClick={on3d}><Box size={20} strokeWidth={1.8} />En 3D</button> : !onRoute ? <button onClick={onMap ?? (() => go(false))}><MapIcon size={20} strokeWidth={1.8} />Mapa</button> : null}
        <button onClick={async () => { const r = await share(p.name, location.origin + url).catch(() => null); if (r === "copiado") toast("Enlace copiado"); else if (!r) toast("No se ha podido copiar el enlace"); }}><Share size={20} strokeWidth={1.8} />Compartir</button>
      </div>
      <button className="row between small" style={{ fontWeight: 560, minHeight: 36 }} aria-expanded={more} onClick={() => setMore(!more)}>Más información <ChevronDown size={18} style={{ rotate: more ? "180deg" : "0deg", transition: "rotate .25s var(--ease)" }} /></button>
      {more && <div className="stack small" style={{ gap: 10 }}>
        {p.address && <Info k="Dirección">{p.address}</Info>}
        <Info k="Horario">{p.hours ? <span className="num">{p.hours}</span> : "No disponible"}</Info>
        {food && <Info k="Precio y valoración">No disponibles: OpenStreetMap no los publica</Info>}
        {modelOf(p) && <Info k="Modelo 3D">Simplificado, a partir de OpenStreetMap</Info>}
        {(p.website || p.wiki) && <Info k="Enlaces"><span className="row">{p.website && <a className="link" href={p.website} target="_blank" rel="noreferrer">Web oficial{food ? " y reservas" : ""}</a>}{p.wiki && <a className="link" href={p.wiki} target="_blank" rel="noreferrer">Wikipedia</a>}</span></Info>}
        <Source source={p.source} /><Credit photo={p.photo} />
      </div>}
      {adding && <AddToTrip p={p} onClose={() => setAdding(false)} />}
    </div>
  );
}
const Info = ({ k, children }: { k: string; children: React.ReactNode }) => <div><span className="muted">{k}</span><div>{children}</div></div>;

/** Elegir viaje y día. Propone primero el viaje que pasa por la zona. */
export function PickDay({ at, onPick }: { at: LatLon; onPick: (t: Trip, day: number) => void }) {
  const { trips } = useStore(), dist = (t: Trip) => Math.min(...t.brief.stops.map((s) => haversine(s.city, at)));
  const list = trips.filter((t) => dist(t) < 80000).sort((a, b) => dist(a) - dist(b) || a.brief.start.localeCompare(b.brief.start)), [id, setId] = useState(list[0]?.id), t = list.find((x) => x.id === id);
  if (!t) return <div className="stack"><p>No tienes ningún viaje por esta zona.</p><Link className="btn primary" href="/nuevo">Crear viaje</Link></div>;
  return (
    <div className="stack">
      {list.length > 1 && <div className="chips">{list.map((x) => <button key={x.id} className="chip" aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.title}</button>)}</div>}
      <div className="group" style={{ background: "var(--fill)" }}>{t.days.map((d, i) => <button key={d.date} onClick={() => onPick(t, i)}><span>{cap(fmtDate(d.date, { weekday: "long", day: "numeric", month: "long" }))}</span><span className="v small">{d.items.filter((x) => x.place).length || "Libre"}</span></button>)}</div>
    </div>
  );
}
function AddToTrip({ p, onClose }: { p: Place; onClose: () => void }) {
  return <Modal title="¿Qué día?" onClose={onClose}><PickDay at={p} onPick={(t, day) => { addPlace(t.id, day, p); toast(`Añadido a ${t.title}`, { label: "Deshacer", run: () => undoTrip(t.id) }); onClose(); }} /></Modal>;
}

/* Ficha que se abre sobre cualquier pantalla */
let current: { p: Place; near?: LatLon; path: string } | null = null;
const subs = new Set<() => void>(), put = (v: typeof current) => { current = v; subs.forEach((f) => f()); };
export const openPlace = (p: Place, near?: LatLon) => put({ p, near, path: location.pathname });
export function PlaceSheet() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => null), path = usePathname();
  // Al ir al mapa desde la ficha, la ficha se queda atrás.
  return s && s.path === path ? <Modal key={s.p.id} title={s.p.name} onClose={() => put(null)}><PlaceCard p={s.p} near={s.near} /></Modal> : null;
}

/** Fila de lista con foto o icono. */
export function PlaceRow({ p, near, on, onClick, end }: { p: Place; near?: LatLon; on?: boolean; onClick?: () => void; end?: React.ReactNode }) {
  return (
    <div className="place" data-on={on}>
      <button className="row grow" style={{ gap: 14 }} onClick={onClick ?? (() => openPlace(p, near))}>
        {p.photo && <Photo photo={p.photo} sizes={250} alt="" />}
        <span className="grow"><h3 className="clip">{p.name}</h3><span className="small muted clip" style={{ display: "block" }}>{[cap(p.cuisine ?? CATEGORY[p.category]), near && fmtDistance(haversine(near, p))].filter(Boolean).join(" · ")}</span></span>
      </button>{end}
    </div>
  );
}
