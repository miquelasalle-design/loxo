"use client";
import { Bike, BusFront, CableCar, CarFront, ChevronRight, Footprints, Radio, Ship, TrainFront, TrainFrontTunnel, TramFront } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { money, useApi } from "@/lib/client";
import { fmtDate, fmtDistance, fmtDuration, fmtTime, haversine, nowIn, parseTime } from "@/lib/geo";
import type { Route } from "@/lib/server/providers";
import { FARES, sortJourneys, SORTS, type Fare, type JLeg, type Journey, type Routes, type Sort, type TMode } from "@/lib/transport";
import { journeyLeg, journeyPaths, type Segment } from "@/lib/tripops";
import type { LatLon, Leg } from "@/lib/types";
import { Price } from "./Price";
import { Failed, Spinner } from "./ui";

const ICON: Record<TMode, typeof BusFront> = { pie: Footprints, metro: TrainFrontTunnel, tranvia: TramFront, bus: BusFront, tren: TrainFront, ferry: Ship, funicular: CableCar };
const NAME: Record<TMode, string> = { pie: "A pie", metro: "Metro", tranvia: "Tranvía", bus: "Bus", tren: "Tren", ferry: "Ferri", funicular: "Funicular" };
export const MODE_ICON = { pie: Footprints, bici: Bike, coche: CarFront, transporte: TrainFrontTunnel };

/** Texto legible sobre el color oficial de la línea. */
const onColor = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#15171b" : "#ffffff"; };
export function Lines({ j, compact }: { j: Journey; compact?: boolean }) {
  const rides = j.legs.filter((l) => l.mode !== "pie");
  return <span className="lines">{rides.map((l, i) => { const I = ICON[l.mode]; return <Fragment key={i}>{i > 0 && !compact && <ChevronRight size={13} />}<span className="line-chip" title={NAME[l.mode]} style={l.color ? { background: l.color, color: onColor(l.color) } : undefined}>{(!compact || !l.line) && <I size={13} style={{ color: "inherit" }} />}{l.line ?? NAME[l.mode]}</span></Fragment>; })}</span>;
}

export const FareTag = ({ fare }: { fare?: Fare }) => (fare ? <Price amount={fare.amount} currency={fare.currency} /> : <span className="muted">Precio no disponible</span>);

/** `a` y `b`: nombres del origen y del destino, más claros que la dirección que devuelve el operador. */
export function Steps({ j, a, b }: { j: Journey; a?: string; b?: string }) {
  const end = j.legs[j.legs.length - 1];
  return (
    <div className="small">
      <ol className="steps-t">{j.legs.map((l, i) => <Step key={i} l={l} name={i === 0 && l.mode === "pie" ? a : undefined} />)}<li><span className="num muted">{end.arr}</span><span className="bul" style={{ "--c": "var(--accent)" } as React.CSSProperties} /><b style={{ fontWeight: 580 }}>{(end.mode === "pie" && b) || end.to.name}</b></li></ol>
      <div className="stack" style={{ gap: 5 }}>
        <p><FareTag fare={j.fare} />{j.fare?.name && <span className="muted"> · {j.fare.name}, adulto</span>}</p>
        {j.fare && <p className="tiny muted">{j.fare.kind === "tarifa" ? `Tarifa publicada por ${j.fare.source} para este trayecto.` : <>Billete oficial de <a className="link" href={j.fare.url} target="_blank" rel="noreferrer">{j.fare.source}</a>, consultado el {fmtDate(FARES.checked, { day: "numeric", month: "long", year: "numeric" })}.</>}</p>}
        {j.next.length > 0 && <p className="tiny muted num">Siguientes salidas: {j.next.join(", ")}</p>}
        <p className="tiny muted">{j.live ? <span className="tag ok"><Radio size={12} /> Tiempo real</span> : "Horario programado"} · <a className="link" href={j.ref} target="_blank" rel="noreferrer">{j.provider}</a></p>
      </div>
    </div>
  );
}
function Step({ l, name }: { l: JLeg; name?: string }) {
  const [open, setOpen] = useState(false), n = l.stops?.length ?? 0;
  return (
    <li className={l.mode === "pie" ? "walk" : ""} style={{ "--c": l.mode === "pie" ? undefined : l.color ?? "var(--ink-2)" } as React.CSSProperties}>
      <span className="num muted">{l.dep}</span><span className="bul" />
      <div><b style={{ fontWeight: 580 }}>{name ?? l.from.name}</b>
        {l.mode === "pie" ? <p className="muted">Camina {l.minutes} min{l.meters ? `, ${fmtDistance(l.meters)}` : ""}</p> : <>
          <p>{NAME[l.mode]} <b>{l.line}</b>{l.headsign && ` hacia ${l.headsign}`}</p>
          <p className="muted">{n ? <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{n + 1} paradas</button> : "1 parada"} · {l.minutes} min</p>
          {open && <p className="muted tiny">{l.stops!.join(" · ")}</p>}
          <p className="muted">Baja en {l.to.name}</p></>}
      </div>
    </li>
  );
}

const TABS = [["transporte", "Transporte"], ["pie", "A pie"], ["bici", "Bici"], ["coche", "Coche"]] as const;
type M = (typeof TABS)[number][0];
/** Compara formas de llegar. No conoce el mapa ni el viaje: avisa de lo elegido. */
export function Directions({ from, to, date: d0, minutes: m0, tz, onPaths, action, current, first, order }: {
  from: LatLon; to: LatLon; date?: string; minutes?: number; tz: string; onPaths?: (p?: Segment[]) => void; action?: { label: string; run: (leg: Leg) => void }; current?: Leg; first?: M; order?: Sort;
}) {
  const far = haversine(from, to), now = nowIn(tz), [mode, setMode] = useState<M>(first ?? current?.mode ?? (far > 1400 ? "transporte" : "pie")), [sort, setSort] = useState<Sort>(order ?? "rapido"), [open, setOpen] = useState<string>();
  const [date, setDate] = useState(d0 ?? now.date), [min, setMin] = useState(Math.round(m0 ?? now.minutes));
  const pt = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, pts = `${pt(from)};${pt(to)}`, near = far < 400000;
  const pie = useApi<Route>("route", near ? { mode: "foot", pts } : null), bici = useApi<Route>("route", near ? { mode: "bike", pts } : null), coche = useApi<Route>("route", near ? { mode: "car", pts } : null);
  const t = useApi<Routes>("transit", far < 200000 && far > 250 ? { from: pt(from), to: pt(to), date, min, tz } : null);
  const list = useMemo(() => sortJourneys(t.data?.journeys ?? [], sort), [t.data, sort]), sel = list.find((j) => j.id === open) ?? list[0];
  const q = mode === "transporte" ? undefined : { pie, bici, coche }[mode];
  useEffect(() => { onPaths?.(mode === "transporte" ? sel && journeyPaths(sel) : q?.data && [{ coords: q.data.line, walk: mode === "pie" }]); }, [mode, sel, q?.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = (m: M) => (m === "transporte" ? (t.data ? sortJourneys(t.data.journeys, "rapido")[0]?.minutes : undefined) : { pie, bici, coche }[m].data?.minutes);
  const wait = (m: M) => (m === "transporte" ? t : { pie, bici, coche }[m]).loading;
  const leg = (): Leg | undefined => (mode === "transporte" ? sel && journeyLeg(sel) : q?.data && { meters: Math.round(q.data.meters), minutes: Math.max(1, Math.round(q.data.minutes + (mode === "coche" ? 5 : 0))), mode, status: "calculado" });
  const chosen = leg();
  return (
    <div className="stack">
      <div className="modes" role="tablist" aria-label="Forma de llegar">{TABS.map(([k, n]) => { const I = MODE_ICON[k], b = best(k); return <button key={k} role="tab" aria-selected={mode === k} aria-label={n} onClick={() => setMode(k)}><I size={20} strokeWidth={1.8} /><span className="num">{wait(k) ? "…" : b === undefined ? "—" : fmtDuration(b)}</span></button>; })}</div>
      {mode === "transporte" ? <>
        <div className="row between small"><span className="row" style={{ gap: 4 }}><input type="date" className="bare num pick" onClick={(e) => e.currentTarget.showPicker?.()} style={{ width: 92 }} aria-label="Fecha" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /><input type="time" className="bare num pick" onClick={(e) => e.currentTarget.showPicker?.()} style={{ width: 52 }} aria-label="Hora de salida" value={fmtTime(min)} onChange={(e) => e.target.value && setMin(parseTime(e.target.value))} /></span>
          <select className="bare pick sort" aria-label="Ordenar rutas" value={sort} onChange={(e) => { setSort(e.target.value as Sort); setOpen(undefined); }}>{Object.entries(SORTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
        {t.data?.ref && <p className="tiny muted">Los horarios de esa fecha aún no están publicados. Ves los del {fmtDate(t.data.ref, { weekday: "long", day: "numeric", month: "long" })}.</p>}
        {t.loading ? <p className="row muted small" role="status" style={{ minHeight: 90 }}><Spinner /> Buscando rutas</p> : t.error ? <Failed error={t.error} retry={t.retry} /> : !list.length ? <p className="note">{far <= 250 ? "Está al lado: mejor a pie." : "No hay horarios publicados para este trayecto."}</p> :
          <div>{list.map((j) => <div key={j.id} className="jr-item">
            <button className="jr" aria-expanded={sel?.id === j.id} onClick={() => setOpen(j.id)}><Lines j={j} /><b className="num" style={{ textAlign: "right", fontWeight: 620 }}>{fmtDuration(j.minutes)}</b>
              <span className="small muted num">{j.dep} – {j.arr} · {j.walkMin} min a pie</span><span className="small num" style={{ textAlign: "right" }}><FareShort j={j} /></span></button>
            {sel?.id === j.id && <Steps j={j} a={(from as { name?: string }).name} b={(to as { name?: string }).name} />}</div>)}</div>}
      </> : q!.loading ? <p className="row muted small" role="status" style={{ minHeight: 90 }}><Spinner /> Calculando</p> : q!.data ? <div>
        <p><b className="big num" style={{ fontSize: "2.2rem" }}>{fmtDuration(q!.data.minutes)}</b></p><p className="muted num">{fmtDistance(q!.data.meters)}{mode === "coche" ? ", sin contar el tráfico" : ""}</p>
        {mode === "coche" && <p className="small muted" style={{ marginTop: 8 }}>Precio de taxi no disponible.</p>}
        <p className="tiny muted" style={{ marginTop: 10 }}>Ruta de OSRM sobre OpenStreetMap.</p></div> : <p className="note">{q!.error ? "El servicio de rutas no responde." : "No hay ruta para este trayecto."}</p>}
      {action && <div className="foot"><button className="btn primary block" disabled={!chosen} onClick={() => chosen && action.run(chosen)}>{action.label}</button></div>}
    </div>
  );
}
const FareShort = ({ j }: { j: Journey }) => (j.fare ? <span>{money(j.fare.amount, j.fare.currency)}</span> : <span className="muted">Sin precio</span>);
