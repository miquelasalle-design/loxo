"use client";
import { Check, Clock, Navigation } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Photo, SkyIcon, toast } from "@/components/ui";
import { useApi } from "@/lib/client";
import { diffDays, fmtDate, fmtDuration, fmtTime, nowIn } from "@/lib/geo";
import { handoff } from "@/lib/handoff";
import type { Forecast } from "@/lib/server/providers";
import { undoTrip, updateTrip } from "@/lib/store";
import { delayFrom } from "@/lib/tripops";
import type { Trip } from "@/lib/types";

export function Today({ trip }: { trip: Trip }) {
  const [, tick] = useState(0), router = useRouter();
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const first = nowIn(trip.brief.stops[0].city.tz).date;
  let i = trip.days.findIndex((d) => d.date === first);
  if (i >= 0) { const local = nowIn(trip.brief.stops[trip.days[i].stop].city.tz).date; i = trip.days.findIndex((d) => d.date === local); }
  const preview = i < 0, idx = preview ? 0 : i, d = trip.days[idx], city = trip.brief.stops[d.stop].city, now = nowIn(city.tz);
  const wx = useApi<Forecast>("forecast", { lat: city.lat, lon: city.lon });
  const next = d.items.find((x) => !x.done && x.kind !== "llegada"), p = next?.place;
  const late = !preview && next && !next.fixed ? now.minutes - (next.start - (next.leg?.minutes ?? 0)) : 0;
  const books = trip.bookings.filter((b) => b.date === d.date && b.status !== "cancelada").sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const mark = (id: string) => updateTrip(trip.id, (t) => ({ ...t, days: t.days.map((x, j) => (j !== idx ? x : { ...x, items: x.items.map((it) => (it.id === id ? { ...it, done: !it.done } : it)) })) }));
  const left = diffDays(first, trip.brief.start);
  return (
    <div className="stack" style={{ gap: 22 }}>
      {preview && <p className="muted">{left > 0 ? `${left === 1 ? "Falta 1 día" : `Faltan ${left} días`}. Así será el primero.` : "Viaje terminado. Este fue el primer día."}</p>}
      <div className="row between"><div><b className="big num">{fmtTime(now.minutes)}</b><p className="muted">{city.name}, {fmtDate(d.date, { weekday: "long", day: "numeric", month: "long" })}</p></div>
        {wx.data && <div className="row num" style={{ fontSize: "1.5rem", fontWeight: 580 }}><SkyIcon code={wx.data.now.code} size={32} /> {Math.round(wx.data.now.temp)}°</div>}</div>
      {next ? <section style={{ borderRadius: "var(--r-4)", overflow: "hidden", background: "var(--surface)" }}>
        {p?.photo && <Photo photo={p.photo} sizes={960} alt={next.title}><div style={{ height: 260 }} /><div className="over"><span className="small num">{fmtTime(next.start)}</span><h2>{next.title}</h2></div></Photo>}
        <div className="stack" style={{ padding: 18 }}>
          {!p?.photo && <div><span className="small muted num">{fmtTime(next.start)}</span><h2>{next.title}</h2></div>}
          {next.leg && <p className="muted num">{fmtDuration(next.leg.minutes)} {{ pie: "a pie", coche: "en coche", bici: "en bici", transporte: "en transporte público" }[next.leg.mode]}</p>}
          {next.notes && <p className="small">{next.notes}</p>}
          <div className="row wrap-x">{p && <button className="btn primary" onClick={() => { handoff.place = p; handoff.route = true; router.push(`/mapa?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`); }}><Navigation size={18} strokeWidth={1.8} /> Cómo llegar</button>}<button className="btn" onClick={() => mark(next.id)}><Check size={18} /> Hecho</button>
            {late > 10 && <button className="btn" onClick={() => { delayFrom(trip.id, idx, now.minutes); toast("Resto del día desplazado", { label: "Deshacer", run: () => undoTrip(trip.id) }); }}><Clock size={18} /> Voy tarde</button>}</div>
        </div></section> : <p className="note">Día completado.</p>}
      <div>{d.items.map((it) => <label key={it.id} className="check"><input type="checkbox" checked={!!it.done} onChange={() => mark(it.id)} /><span className="grow row"><span className="num muted" style={{ width: 46 }}>{fmtTime(it.start)}</span>{it.title}</span></label>)}</div>
      {books.length > 0 && <section><h2 style={{ fontSize: "1.2rem", marginBottom: 8 }}>Reservas de hoy</h2>{books.map((b) => <p key={b.id} className="row between"><span>{b.title}</span><span className="muted num">{b.time}</span></p>)}</section>}
      <Link className="btn" style={{ justifySelf: "start" }} href="/mapa?aqui=1">Cerca de mí</Link>
    </div>
  );
}
