"use client";
import { ChevronRight, Plane } from "lucide-react";
import { useState } from "react";
import { Directions, Lines, MODE_ICON } from "@/components/Directions";
import { Finder, Loading, Modal, toast } from "@/components/ui";
import { isAirport, money, useApi } from "@/lib/client";
import { fmtDistance, fmtDuration, haversine } from "@/lib/geo";
import { undoTrip } from "@/lib/store";
import { baseOf, setAccess, setLeg } from "@/lib/tripops";
import type { LatLon, Leg, Place, Trip, TripItem } from "@/lib/types";

const NAME = { pie: "a pie", bici: "en bici", coche: "en coche o taxi", transporte: "" };
const undo = (id: string) => ({ label: "Deshacer", run: () => undoTrip(id) });

/** Desplazamiento entre dos paradas. Al tocarlo se comparan las formas de llegar. */
export function LegRow({ leg, onClick, label }: { leg: Leg; onClick: () => void; label: string }) {
  const I = MODE_ICON[leg.mode], j = leg.journey;
  return (
    <button className="leg num" onClick={onClick} aria-label={`${label}: ${fmtDuration(leg.minutes)} ${NAME[leg.mode]}. Cambiar`}>
      {j ? <Lines j={j} compact /> : <I size={16} strokeWidth={1.8} />}<span className="nb">{fmtDuration(leg.minutes)}{j ? "" : `, ${fmtDistance(leg.meters)}`}{leg.status === "estimado" && " (estimado)"}</span>{j?.fare && <span className="nb">{money(j.fare.amount, j.fare.currency)}</span>}<ChevronRight size={16} className="go no-print" />
    </button>
  );
}

export function LegModal({ trip, day, from, it, onClose }: { trip: Trip; day: number; from: LatLon; it: TripItem; onClose: () => void }) {
  const d = trip.days[day], to = it.place!;
  return (
    <Modal title={`Hasta ${it.title}`} onClose={onClose}>
      <Directions from={from} to={to} date={d.date} minutes={it.start - (it.leg?.minutes ?? 20) - 5} tz={trip.brief.stops[d.stop].city.tz} current={it.leg}
        action={{ label: "Usar esta ruta", run: (leg) => { setLeg(trip.id, day, from, to, leg); toast("Ruta guardada en el día", undo(trip.id)); onClose(); } }} />
      {it.leg?.chosen && <button className="btn plain block" onClick={() => { setLeg(trip.id, day, from, to); toast("Vuelve a elegirla Loxo", undo(trip.id)); onClose(); }}>Volver a la automática</button>}
    </Modal>
  );
}

/** Del aeropuerto o la estación al alojamiento, a partir de la hora de llegada. */
export function AccessModal({ trip, day, it, onClose }: { trip: Trip; day: number; it: TripItem; onClose: () => void }) {
  const d = trip.days[day], stop = trip.brief.stops[d.stop], base = baseOf(trip, d), [picked, setFrom] = useState<Place | undefined>(it.access?.from), [term, setTerm] = useState(0);
  const gates = useApi<Place[]>("terminals", picked && isAirport(picked) ? { lat: picked.lat, lon: picked.lon } : null), from = picked && (gates.data?.[term] ?? picked);
  const air = useApi<Place[]>("airports", picked ? null : { lat: stop.city.lat, lon: stop.city.lon });
  return (
    <Modal title={from ? `Desde ${from.name}` : "¿A dónde llegas?"} onClose={onClose}>
      {!from ? <div className="stack" style={{ minHeight: 280, alignContent: "start" }}>
        <Finder kind="place" near={stop.city} label="Aeropuerto o estación" placeholder="Estación, puerto o aeropuerto" onPick={({ place }) => place && setFrom(place)} />
        {air.loading ? <Loading text="Buscando aeropuertos" rows={2} /> : <div className="group" style={{ background: "var(--fill)" }}>{(air.data ?? []).map((p) => <button key={p.id} onClick={() => setFrom(p)}><span className="row"><Plane size={18} strokeWidth={1.8} />{p.name}</span><span className="v small num">{fmtDistance(haversine(p, stop.city))}</span></button>)}</div>}
      </div> : <><p className="small muted" style={{ marginBottom: 12 }}>Hasta {stop.lodging?.name ?? `el centro de ${stop.city.name}`}. <button className="link" onClick={() => { setFrom(undefined); setTerm(0); }}>Cambiar</button></p>
        {gates.data && gates.data.length > 1 && <select className="input" style={{ marginBottom: 14 }} aria-label="Terminal" value={term} onChange={(e) => setTerm(+e.target.value)}>{gates.data.map((g, i) => <option key={g.id} value={i}>{g.name}</option>)}</select>}
        {gates.loading ? <Loading text="Buscando las estaciones del aeropuerto" rows={3} /> : <Directions key={from.id} from={from} to={base} date={d.date} minutes={it.start + it.duration} tz={stop.city.tz} current={it.access?.leg} action={{ label: "Guardar en el itinerario", run: (leg) => { setAccess(trip.id, day, it.id, { from, leg }); toast("Trayecto guardado", undo(trip.id)); onClose(); } }} />}
        {it.access && <button className="btn plain block" onClick={() => { setAccess(trip.id, day, it.id, undefined); onClose(); }}>Quitar trayecto</button>}</>}
    </Modal>
  );
}
