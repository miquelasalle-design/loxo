"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PlaceRow } from "@/components/PlaceCard";
import { Empty, Loading, toast } from "@/components/ui";
import { fmtDate, fmtTime } from "@/lib/geo";
import { readShared } from "@/lib/share";
import { saveTrip } from "@/lib/store";
import type { Trip } from "@/lib/types";

const MapView = dynamic(() => import("@/components/Map"), { ssr: false });

/** Viaje recibido por enlace. Los datos vienen en la propia dirección y no salen del navegador. */
export default function Shared() {
  const [t, setT] = useState<Trip | null>(), [day, setDay] = useState(0), router = useRouter();
  useEffect(() => { const f = () => readShared(location.hash).then(setT, () => setT(null)); void f(); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  if (t === undefined) return <div className="wrap page"><Loading text="Abriendo el viaje" /></div>;
  if (!t) return <div className="wrap page"><Empty title="El enlace está incompleto" text="Pide que te lo envíen otra vez."><Link className="btn primary" href="/">Ir al inicio</Link></Empty></div>;
  const d = t.days[Math.min(day, t.days.length - 1)], city = t.brief.stops[d.stop].city, items = d.items.filter((i) => i.place);
  const keep = () => { const id = crypto.randomUUID(), now = new Date().toISOString(); saveTrip({ ...t, id, createdAt: now, updatedAt: now }); toast("Guardado en tus viajes"); router.push(`/viaje/${id}`); };
  return (
    <div className="trip">
      <div className="main">
        <h1 style={{ fontSize: "1.9rem" }}>{t.title}</h1><p className="muted num small">{fmtDate(t.brief.start, { day: "numeric", month: "short" })} – {fmtDate(t.days[t.days.length - 1].date, { day: "numeric", month: "short", year: "numeric" })}</p>
        <button className="btn primary" style={{ marginTop: 16 }} onClick={keep}>Guardar en mis viajes</button>
        <div className="days" role="tablist" aria-label="Días">{t.days.map((x, i) => <button key={x.date} role="tab" aria-selected={i === day} className="day num" onClick={() => setDay(i)}><span>{fmtDate(x.date, { weekday: "short" })}</span><b>{+x.date.slice(8)}</b></button>)}</div>
        <div style={{ marginTop: 14 }}>{items.length ? items.map((i) => <div key={i.id} className="row"><span className="num small muted" style={{ width: 42 }}>{fmtTime(i.start)}</span><div className="grow"><PlaceRow p={i.place!} /></div></div>) : <p className="muted">Día libre.</p>}</div>
      </div>
      <div className="side"><MapView center={city} zoom={12} fitKey={String(day)} stops={items.map((i, n) => ({ id: i.id, label: String(n + 1), title: i.title, lat: i.place!.lat, lon: i.place!.lon }))} pad={{ top: 90, bottom: 70 }} /></div>
    </div>
  );
}
