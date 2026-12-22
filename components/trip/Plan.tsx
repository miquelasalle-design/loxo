"use client";
import { ArrowDown, ArrowUp, Copy, Flag, GripVertical, Lock, LockOpen, NotebookPen, Plane, Plus, Replace, Trash2, TrainFront, TriangleAlert, Umbrella, Utensils } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openPlace, PlaceRow } from "@/components/PlaceCard";
import { Finder, Loading, Modal, Photo, SkyIcon, toast } from "@/components/ui";
import { CATEGORY, sky, useApi } from "@/lib/client";
import { fmtDate, fmtDistance, fmtDuration, fmtTime, haversine, parseTime } from "@/lib/geo";
import { alternatives, conflicts, rainPlan } from "@/lib/planner";
import type { Forecast } from "@/lib/server/providers";
import { undoTrip, updateTrip } from "@/lib/store";
import { addPlace, baseOf, editDays, loadLegs, moveItem, patchItem, removeItem, replacePlace, retimed, type Segment } from "@/lib/tripops";
import type { ClimateMonth, LatLon, Place, Trip, TripItem } from "@/lib/types";
import { AccessModal, LegModal, LegRow } from "./Legs";

const MapView = dynamic(() => import("@/components/Map"), { ssr: false });
const undo = (id: string) => ({ label: "Deshacer", run: () => undoTrip(id) });
const EDGE = ["llegada", "salida", "traslado"];

export function Plan({ trip, head, day, setDay }: { trip: Trip; head: ReactNode; day: number; setDay: (n: number) => void }) {
  const d = trip.days[day], stop = trip.brief.stops[d.stop], base = baseOf(trip, d);
  const [active, setActive] = useState<string>(), [open, setOpen] = useState<string>(), [adding, setAdding] = useState(false), [swap, setSwap] = useState<TripItem>(), [rain, setRain] = useState(false), [leg, setLegOpen] = useState<{ it: TripItem; from: LatLon }>(), [access, setAccess] = useState<TripItem>();
  const [paths, setPaths] = useState<{ day: number; l: Segment[] }>();
  const wx = useApi<Forecast>("forecast", { lat: stop.city.lat, lon: stop.city.lon });
  const today = wx.data?.days.find((x) => x.date === d.date), noForecast = !!wx.data && !today;
  const clim = useApi<{ months: ClimateMonth[]; source: string }>("climate", noForecast ? { lat: stop.city.lat, lon: stop.city.lon } : null);
  const month = clim.data?.months[+d.date.slice(5, 7) - 1];
  const bad = useMemo(() => conflicts(d), [d]);

  // Rutas reales de la jornada: dibujan el mapa y sustituyen a las estimaciones.
  const spots = d.items.map((i) => i.place?.id ?? "").join("|") + base.lat, key = spots + d.items.map((i) => (i.leg?.journey?.id ?? i.leg?.mode ?? "") + (i.access?.leg.journey?.id ?? "")).join("|");
  useEffect(() => {
    let live = true;
    loadLegs(trip, day).then((r) => {
      if (!live) return;
      setPaths({ day, l: r.paths });
      if (r.changed) updateTrip(trip.id, (t) => retimed(t, day), true);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, day, trip.id]);

  const placed = d.items.filter((i) => i.place), numbers = new Map(placed.map((i, n) => [i.id, String(n + 1)])), arrive = d.items.find((i) => i.access)?.access?.from;
  const stops = [...(arrive ? [{ id: "arrive", label: "", title: arrive.name, kind: "dot" as const, lat: arrive.lat, lon: arrive.lon }] : []), { id: "base", label: "", title: stop.lodging?.name ?? `Centro de ${stop.city.name}`, kind: "home" as const, lat: base.lat, lon: base.lon }, ...placed.map((i) => ({ id: i.id, label: numbers.get(i.id)!, title: i.title, lat: i.place!.lat, lon: i.place!.lon }))];
  const select = (id: string) => { setActive(id); document.getElementById(`it-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };

  /* Arrastre con puntero: funciona igual con ratón y con el dedo. */
  const list = useRef<HTMLOListElement>(null), [drag, setDrag] = useState<{ id: string; over: number }>();
  const at = (y: number) => { const li = [...list.current!.children] as HTMLElement[]; const i = li.findIndex((e) => { const r = e.getBoundingClientRect(); return y < r.top + r.height / 2; }); return i < 0 ? li.length : i; };
  const drop = () => {
    if (!drag) return;
    const from = d.items.findIndex((i) => i.id === drag.id), to = drag.over > from ? drag.over - 1 : drag.over;
    setDrag(undefined);
    if (to !== from) reorder(drag.id, to);
  };
  const reorder = (id: string, to: number) => {
    const min = ["llegada", "traslado"].includes(d.items[0]?.kind) ? 1 : 0, max = d.items.length - 1 - (d.items.at(-1)?.kind === "salida" ? 1 : 0);
    moveItem(trip.id, day, id, day, Math.max(min, Math.min(max, to)));
    toast("Horas recalculadas", undo(trip.id));
  };

  return (
    <div className="trip">
      <div className="main">{head}
        <div className="days" role="tablist" aria-label="Días">{trip.days.map((x, i) => <button key={x.date} role="tab" aria-selected={i === day} className="day num" onClick={() => { setDay(i); setOpen(undefined); setActive(undefined); }}><span>{fmtDate(x.date, { weekday: "short" })}</span><b>{+x.date.slice(8)}</b></button>)}</div>
        <div className="row between" style={{ margin: "18px 0 6px" }}>
          <h2 style={{ fontSize: "1.2rem" }}>{fmtDate(d.date, { weekday: "long", day: "numeric", month: "long" })}{trip.brief.stops.length > 1 && <span className="muted" style={{ fontWeight: 400 }}>, {stop.city.name}</span>}</h2>
          {today ? <span className="row small num" style={{ gap: 7 }} title={`${sky(today.code).text}. Previsión`}><SkyIcon code={today.code} size={20} /> {today.hi}° <span className="muted">{today.lo}°</span></span> : month ? <span className="small muted num" title="Clima histórico: aún no hay previsión">Suele hacer {month.hi}°</span> : null}
        </div>
        {today && today.rain >= 55 && <button className="note row between no-print" style={{ width: "100%", marginTop: 8 }} onClick={() => setRain(true)}><span className="row"><Umbrella size={18} strokeWidth={1.8} /> {today.rain}% de lluvia</span><span className="link">Plan B</span></button>}

        <ol className="line" ref={list}>{d.items.map((it, i) => {
          const c = bad.filter((x) => x.itemId === it.id), from = d.items.slice(0, i).reverse().find((x) => x.place)?.place ?? base, edge = EDGE.includes(it.kind), expanded = open === it.id;
          const sub = [it.place && CATEGORY[it.place.category], it.duration > 0 && fmtDuration(it.duration), it.fixed && it.place && "hora fijada"].filter(Boolean).join(" · ");
          return (
            <li key={it.id} id={`it-${it.id}`} className={`${drag?.id === it.id ? "drag" : ""} ${drag && drag.over === i ? "drop" : ""}`}>
              {it.leg && it.place ? <LegRow leg={it.leg} label={`Hasta ${it.title}`} onClick={() => setLegOpen({ it, from })} /> : i > 0 && <div style={{ height: 10 }} />}
              <div className={`item ${it.done ? "done" : ""} ${it.place || expanded ? "" : "soft"}`}><span className="time num">{fmtTime(it.start)}</span>
                <div className="body" data-on={active === it.id}>
                  <div className="top"><button aria-expanded={expanded} onClick={() => { setOpen(expanded ? undefined : it.id); if (it.place) setActive(it.id); }}>
                    {it.place?.photo ? <Photo photo={it.place.photo} sizes={250} alt="" /> : <span className="glyph"><KindIcon it={it} /></span>}
                    <span style={{ minWidth: 0 }}><h3 className="clamp2">{it.title}</h3>{sub && <span className="small muted">{sub}</span>}{c.map((x) => <span key={x.text} className="tag bad" style={{ display: "flex" }}><TriangleAlert size={13} /> {x.text}</span>)}</span></button>
                    {!edge && <button className="icon-btn grip no-print" style={{ width: 32 }} aria-label={`Arrastrar ${it.title}. También puedes usar Subir y Bajar al abrirlo`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: it.id, over: i }); }} onPointerMove={(e) => { if (drag) { setDrag({ ...drag, over: at(e.clientY) }); if (e.clientY > innerHeight - 90) scrollBy(0, 12); else if (e.clientY < 120) scrollBy(0, -12); } }} onPointerUp={drop} onPointerCancel={() => setDrag(undefined)}><GripVertical size={18} /></button>}</div>
                  {it.kind === "comida" && !it.place && !expanded && <button className="link small no-print" style={{ marginLeft: 57, paddingBottom: 6 }} onClick={() => setSwap(it)}>Elegir dónde comer</button>}
                  {expanded && <ItemEditor trip={trip} day={day} it={it} index={i} near={from} onReorder={reorder} onSwap={() => setSwap(it)} onClose={() => setOpen(undefined)} />}
                </div>
              </div>
              {it.kind === "llegada" && (it.access ? <LegRow leg={it.access.leg} label={`Desde ${it.access.from.name} al alojamiento`} onClick={() => setAccess(it)} /> : <button className="leg no-print" onClick={() => setAccess(it)}><Plane size={16} strokeWidth={1.8} /> Cómo llegar {stop.lodging ? "al alojamiento" : "al centro"}</button>)}
            </li>);
        })}</ol>
        {!d.items.some((i) => i.kind === "visita") && <p className="muted" style={{ margin: "18px 0 0 60px" }}>Día libre.</p>}
        <button className="btn no-print" style={{ margin: "18px 0 0 60px" }} onClick={() => setAdding(true)}><Plus size={18} /> Añadir</button>
      </div>
      <div className="side"><MapView center={base} zoom={13} stops={stops} paths={paths?.day === day ? paths.l : undefined} active={active} onSelect={select} fitKey={spots + day + (arrive?.id ?? "")} pad={{ top: 90, bottom: 70 }} /></div>
      {adding && <AddModal trip={trip} day={day} base={base} onClose={() => setAdding(false)} />}
      {swap && <SwapModal trip={trip} day={day} it={swap} base={base} onClose={() => setSwap(undefined)} />}
      {rain && <RainModal trip={trip} day={day} onClose={() => setRain(false)} />}
      {leg && <LegModal trip={trip} day={day} from={leg.from} it={leg.it} onClose={() => setLegOpen(undefined)} />}
      {access && <AccessModal trip={trip} day={day} it={access} onClose={() => setAccess(undefined)} />}
    </div>
  );
}

function KindIcon({ it }: { it: TripItem }) {
  const I = { llegada: Plane, salida: Flag, traslado: TrainFront, comida: Utensils, visita: Flag, reserva: Flag, nota: NotebookPen }[it.kind];
  return <I size={18} strokeWidth={1.8} aria-hidden="true" />;
}

function ItemEditor({ trip, day, it, index, near, onReorder, onSwap, onClose }: { trip: Trip; day: number; it: TripItem; index: number; near: LatLon; onReorder: (id: string, to: number) => void; onSwap: () => void; onClose: () => void }) {
  const edge = EDGE.includes(it.kind), p = it.place;
  const Act = ({ icon: I, t, run, danger }: { icon: typeof Copy; t: string; run: () => void; danger?: boolean }) => <button className={`icon-btn ${danger ? "btn danger" : ""}`} style={danger ? { background: "none", padding: 0, minHeight: 0 } : undefined} title={t} aria-label={t} onClick={run}><I size={18} strokeWidth={1.8} /></button>;
  return (
    <div className="more">
      {p?.description && <p className="small">{p.description[0].toUpperCase() + p.description.slice(1)}</p>}
      {it.kind === "visita" && <span className={`tag ${it.hoursStatus === "abierto" ? "ok" : it.hoursStatus === "cerrado" ? "bad" : ""}`}>{it.hoursStatus === "abierto" ? "Abierto a esa hora, según OpenStreetMap" : it.hoursStatus === "cerrado" ? "Cerrado a esa hora, según OpenStreetMap" : "Horario sin verificar"}</span>}
      <div className="grid2" style={{ gridTemplateColumns: "1fr 1fr" }}><label className="field"><span>Hora</span><input className="input" type="time" value={fmtTime(it.start)} onChange={(e) => e.target.value && patchItem(trip.id, day, it.id, { start: parseTime(e.target.value), fixed: true })} /></label>
        <label className="field"><span>Duración</span><select className="input" value={it.duration} onChange={(e) => patchItem(trip.id, day, it.id, { duration: +e.target.value })}>{[...new Set([0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360, it.duration])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{fmtDuration(m)}</option>)}</select></label></div>
      {!edge && <label className="field"><span>Día</span><select className="input" value={day} onChange={(e) => { moveItem(trip.id, day, it.id, +e.target.value); toast(`Movido al ${fmtDate(trip.days[+e.target.value].date)}`, undo(trip.id)); }}>{trip.days.map((x, i) => <option key={x.date} value={i}>{fmtDate(x.date)}</option>)}</select></label>}
      <input className="input" aria-label="Notas" placeholder="Notas" defaultValue={it.notes ?? ""} onBlur={(e) => e.target.value !== (it.notes ?? "") && patchItem(trip.id, day, it.id, { notes: e.target.value || undefined })} />
      <div className="row between"><div className="row" style={{ gap: 0 }}>
        {!edge && <><Act icon={ArrowUp} t="Subir" run={() => onReorder(it.id, index - 1)} /><Act icon={ArrowDown} t="Bajar" run={() => onReorder(it.id, index + 1)} /><Act icon={it.fixed ? LockOpen : Lock} t={it.fixed ? "Liberar hora" : "Fijar hora"} run={() => patchItem(trip.id, day, it.id, { fixed: it.fixed ? undefined : true })} /><Act icon={Replace} t="Sustituir" run={onSwap} />
          <Act icon={Copy} t="Duplicar" run={() => editDays(trip.id, [day], (d) => ({ ...d, items: d.items.flatMap((x) => (x.id === it.id ? [x, { ...x, id: crypto.randomUUID().slice(0, 8), fixed: undefined, done: undefined }] : [x])) }))} /></>}
        <Act icon={Trash2} danger t="Quitar" run={() => { removeItem(trip.id, day, it.id); onClose(); toast(`${it.title} quitado`, undo(trip.id)); }} /></div>
        {p && <button className="btn sm" onClick={() => openPlace(p, near)}>Ver ficha</button>}</div>
    </div>
  );
}

function AddModal({ trip, day, base, onClose }: { trip: Trip; day: number; base: LatLon; onClose: () => void }) {
  const last = trip.days[day].items.filter((i) => i.place).at(-1)?.place ?? base;
  const add = (p: Place) => { addPlace(trip.id, day, p); toast(`${p.name} añadido`, undo(trip.id)); onClose(); };
  const free = () => { editDays(trip.id, [day], (d) => { const i = d.items.at(-1)?.kind === "salida" ? d.items.length - 1 : d.items.length; return { ...d, items: [...d.items.slice(0, i), { id: crypto.randomUUID().slice(0, 8), kind: "nota", title: "Tiempo libre", start: 0, duration: 90 }, ...d.items.slice(i)] }; }); onClose(); };
  return <Modal title="Añadir al día" onClose={onClose}><div className="stack"><Finder kind="place" near={base} autoFocus label="Buscar un lugar" placeholder="Museo, restaurante, calle" onPick={({ place }) => place && add(place)} /><button className="chip" style={{ justifySelf: "start" }} onClick={free}>Tiempo libre</button><div>{alternatives(trip, last, undefined, 8).map((p) => <PlaceRow key={p.id} p={p} near={last} onClick={() => add(p)} end={<Plus size={19} color="var(--accent)" aria-hidden="true" />} />)}</div></div></Modal>;
}

function SwapModal({ trip, day, it, base, onClose }: { trip: Trip; day: number; it: TripItem; base: LatLon; onClose: () => void }) {
  const items = trip.days[day].items, near = it.place ?? items.slice(0, items.findIndex((i) => i.id === it.id)).filter((i) => i.place).at(-1)?.place ?? base;
  const food = it.kind === "comida", [kind, setKind] = useState("restaurante");
  const q = useApi<Place[]>("pois", food ? { lat: near.lat, lon: near.lon, kind, r: 700 } : null);
  const list = food ? (q.data ?? []).slice(0, 25) : alternatives(trip, near, it.place?.category, 10);
  const pick = (p: Place) => { replacePlace(trip.id, day, it.id, p); toast(`Cambiado por ${p.name}`, undo(trip.id)); onClose(); };
  return (
    <Modal title={food ? "¿Dónde comemos?" : "Sustituir por"} onClose={onClose}><div className="stack">
      {food && <div className="chips">{([["restaurante", "Restaurantes"], ["cafe", "Cafés"], ["mercado", "Mercados"], ["bar", "Bares"]] as const).map(([k, t]) => <button key={k} className="chip" aria-pressed={k === kind} onClick={() => setKind(k)}>{t}</button>)}</div>}
      {q.loading ? <Loading text="Buscando cerca" /> : list.length ? <div>{list.map((p) => <PlaceRow key={p.id} p={p} near={near} onClick={() => pick(p)} />)}</div> : <p className="note">{q.error ?? "Nada documentado cerca."}</p>}
    </div></Modal>
  );
}

function RainModal({ trip, day, onClose }: { trip: Trip; day: number; onClose: () => void }) {
  const [options] = useState(() => rainPlan(trip, day)), [on, setOn] = useState(options.map((o) => o.itemId));
  return (
    <Modal title="Plan B a cubierto" onClose={onClose}>{options.length ? <div className="stack">
      {options.map((o) => <label key={o.itemId} className="check"><input type="checkbox" checked={on.includes(o.itemId)} onChange={() => setOn((x) => (x.includes(o.itemId) ? x.filter((y) => y !== o.itemId) : [...x, o.itemId]))} /><span style={{ color: "inherit" }}><b style={{ fontWeight: 580 }}>{o.to.name}</b><br /><span className="muted small">En vez de {o.from.name}, a {fmtDistance(haversine(o.from, o.to))}</span></span></label>)}
      <button className="btn primary" disabled={!on.length} onClick={() => { const m = new Map(options.filter((o) => on.includes(o.itemId)).map((o) => [o.itemId, o.to])); editDays(trip.id, [day], (d) => ({ ...d, items: d.items.map((i) => { const p = m.get(i.id); return p ? { ...i, title: p.name, place: p } : i; }) })); toast("Plan B aplicado", undo(trip.id)); onClose(); }}>Aplicar</button></div> : <p className="note">El día ya transcurre a cubierto, o no hay alternativas cerca.</p>}</Modal>
  );
}
