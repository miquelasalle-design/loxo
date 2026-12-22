"use client";
import { BookOpen, CalendarPlus, Download, Image as ImageIcon, Link2, Luggage, MoreHorizontal, Printer, Ticket, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { Copilot } from "@/components/Copilot";
import { Bookings } from "@/components/trip/Bookings";
import { Budget } from "@/components/trip/Budget";
import { Journal } from "@/components/trip/Journal";
import { Plan } from "@/components/trip/Plan";
import { Prep } from "@/components/trip/Prep";
import { Today } from "@/components/trip/Today";
import { Empty, Loading, toast } from "@/components/ui";
import { download, toICS } from "@/lib/client";
import { diffDays, fmtDate, nowIn } from "@/lib/geo";
import { postcard, publicTrip, share, shareLink } from "@/lib/share";
import { canUndo, undoTrip, updateTrip, useTrip } from "@/lib/store";

const VIEWS = { plan: "Plan", hoy: "Hoy", gastos: "Gastos", reservas: "Reservas", equipaje: "Equipaje", diario: "Diario" } as const;
type View = keyof typeof VIEWS;

export default function Page({ params }: { params: Promise<{ id: string }> }) { return <Suspense><TripPage id={use(params).id} /></Suspense>; }

function TripPage({ id }: { id: string }) {
  const { ready, trip } = useTrip(id), sp = useSearchParams(), router = useRouter();
  const view: View = Object.hasOwn(VIEWS, sp.get("ver") ?? "") ? (sp.get("ver") as View) : "plan";
  const [day, setDay] = useState(0), [warn, setWarn] = useState<string[]>([]), [menu, setMenu] = useState(false);
  useEffect(() => { try { setWarn(JSON.parse(sessionStorage.getItem(`avisos:${id}`) ?? "[]")); } catch { /* aviso opcional */ } }, [id]);
  // Un viaje recién creado se abre sin pasar por la red: se pide su página para que quede disponible sin conexión.
  useEffect(() => { void navigator.serviceWorker?.ready.then(() => fetch(`/viaje/${id}`)).catch(() => {}); }, [id]);
  if (!ready) return <div className="wrap page"><Loading text="Abriendo tu viaje" /></div>;
  if (!trip) return <div className="wrap page"><Empty title="Este viaje no está aquí" text="Vive en el navegador donde se creó."><Link className="btn primary" href="/viajes">Mis viajes</Link></Empty></div>;

  const b = trip.brief, last = trip.days[trip.days.length - 1].date, today = nowIn(b.stops[0].city.tz).date, left = diffDays(today, b.start), d = (x: string) => fmtDate(x, { day: "numeric", month: "short" });
  const go = (t: View) => { setMenu(false); router.replace(`/viaje/${id}?ver=${t}`, { scroll: false }); };
  const act = (f: () => void | Promise<void>) => async () => { setMenu(false); try { await f(); } catch { toast("No se ha podido completar"); } };
  const tabs: View[] = ["plan", "hoy", "gastos", ...(["reservas", "equipaje", "diario"].includes(view) ? [view] : [])];
  const head = (
    <>
      <h1 className="sr">{trip.title}</h1>
      <div className="row" style={{ alignItems: "start", gap: 4 }}>
        <div className="grow"><input className="trip-title" aria-label="Nombre del viaje" value={trip.title} maxLength={80} onChange={(e) => updateTrip(id, (t) => ({ ...t, title: e.target.value }), true)} />
          <p className="muted num small">{d(b.start)} – {d(last)}{left > 0 ? ` · ${left === 1 ? "mañana" : `en ${left} días`}` : today <= last ? " · en curso" : ""}</p></div>
        <button className="icon-btn no-print" aria-label="Deshacer último cambio" title="Deshacer" disabled={!canUndo(id)} onClick={() => { undoTrip(id); toast("Cambio deshecho"); }}><Undo2 size={19} strokeWidth={1.8} /></button>
        <div className="no-print" style={{ position: "relative" }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }} onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
          <button className="icon-btn" aria-label="Más opciones" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={21} /></button>
          {menu && <div className="menu">
            <button onClick={() => go("reservas")}><Ticket size={18} strokeWidth={1.8} /> Reservas</button><button onClick={() => go("equipaje")}><Luggage size={18} strokeWidth={1.8} /> Equipaje</button><button onClick={() => go("diario")}><BookOpen size={18} strokeWidth={1.8} /> Diario</button>
            <hr style={{ border: 0, height: 1, background: "var(--line)", margin: "5px 12px" }} />
            <button onClick={act(async () => { if (await share(trip.title, await shareLink(trip)) === "copiado") toast("Enlace copiado, sin reservas, gastos ni diario"); })}><Link2 size={18} strokeWidth={1.8} /> Compartir enlace</button>
            <button onClick={act(async () => { toast("Creando imagen"); const img = await postcard(trip), a = document.createElement("a"); a.href = URL.createObjectURL(img); a.download = `${trip.title}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("Imagen descargada"); })}><ImageIcon size={18} strokeWidth={1.8} /> Crear imagen</button>
            <button onClick={act(() => download(`${trip.title}.ics`, "text/calendar", toICS(trip)))}><CalendarPlus size={18} strokeWidth={1.8} /> Llevar al calendario</button>
            <button onClick={act(() => download(`${trip.title}.loxo.json`, "application/json", JSON.stringify({ app: "loxo", version: 1, trips: [publicTrip(trip)] })))}><Download size={18} strokeWidth={1.8} /> Descargar copia</button>
            <button onClick={act(() => { setTimeout(() => print(), 50); })}><Printer size={18} strokeWidth={1.8} /> Imprimir</button></div>}
        </div>
      </div>
      <div className="segs" role="tablist" aria-label="Secciones del viaje" style={{ marginTop: 16 }}>{tabs.map((k) => <button key={k} role="tab" aria-selected={k === view} onClick={() => go(k)}>{VIEWS[k]}</button>)}</div>
      {view === "plan" && warn.map((w) => <div key={w} className="note warn row between no-print" style={{ marginTop: 14 }}><span>{w}</span><button className="link small" onClick={() => { setWarn([]); sessionStorage.removeItem(`avisos:${id}`); }}>Entendido</button></div>)}
    </>
  );
  return (
    <>
      {view === "plan" ? <Plan trip={trip} head={head} day={Math.min(day, trip.days.length - 1)} setDay={setDay} /> :
        <div className="trip wide"><div className="main">{head}<div style={{ marginTop: 28 }}>{view === "hoy" ? <Today trip={trip} /> : view === "reservas" ? <Bookings trip={trip} /> : view === "gastos" ? <Budget trip={trip} /> : view === "equipaje" ? <Prep trip={trip} /> : <Journal trip={trip} />}</div></div></div>}
      <Copilot trip={trip} day={Math.min(day, trip.days.length - 1)} />
    </>
  );
}
