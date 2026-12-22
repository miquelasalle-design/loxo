"use client";
import { MoreHorizontal, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Empty, Loading, Modal, Photo, toast } from "@/components/ui";
import { diffDays, fmtDate, nowIn } from "@/lib/geo";
import { deleteTrip, importTrips, useStore } from "@/lib/store";
import type { Trip } from "@/lib/types";

const end = (t: Trip) => t.days[t.days.length - 1].date;
const range = (t: Trip) => `${fmtDate(t.brief.start, { day: "numeric", month: "short" })} – ${fmtDate(end(t), { day: "numeric", month: "short", year: "numeric" })}`;

export default function Trips() {
  const { trips, ready } = useStore(), [del, setDel] = useState<Trip>(), [menu, setMenu] = useState("");
  const load = async (f?: File) => { if (!f) return; try { const n = importTrips(await f.text()); toast(`${n} ${n === 1 ? "viaje añadido" : "viajes añadidos"}`); } catch (e) { toast(e instanceof SyntaxError ? "El archivo está dañado." : (e as Error).message); } };
  const today = (t: Trip) => nowIn(t.brief.stops[0].city.tz).date;
  const ahead = trips.filter((t) => end(t) >= today(t)).sort((a, b) => a.brief.start.localeCompare(b.brief.start)), past = trips.filter((t) => end(t) < today(t)).sort((a, b) => b.brief.start.localeCompare(a.brief.start));
  const [first, ...rest] = ahead;
  const Menu = ({ t }: { t: Trip }) => <div style={{ position: "relative" }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(""); }}><button className="icon-btn" aria-label={`Opciones de ${t.title}`} aria-expanded={menu === t.id} onClick={() => setMenu(menu === t.id ? "" : t.id)}><MoreHorizontal size={20} /></button>{menu === t.id && <div className="menu"><button style={{ color: "var(--bad)" }} onClick={() => { setMenu(""); setDel(t); }}><Trash2 size={18} /> Eliminar viaje</button></div>}</div>;
  const Row = ({ t }: { t: Trip }) => <div className="place"><Link href={`/viaje/${t.id}`} className="row grow" style={{ gap: 14 }}><Photo photo={t.cover} sizes={250} alt="" /><span className="grow"><h3 className="clip">{t.title}</h3><span className="small muted num">{range(t)}</span></span></Link><Menu t={t} /></div>;
  const input = <input type="file" accept=".json,application/json" className="sr" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />;
  return (
    <div className="wrap page" style={{ maxWidth: 1060 }}>
      <div className="head"><h1>Viajes</h1>{trips.length > 0 && <div className="row" style={{ gap: 6 }}><label className="icon-btn" title="Abrir una copia" style={{ cursor: "pointer" }}><Upload size={19} strokeWidth={1.8} /><span className="sr">Abrir una copia</span>{input}</label><Link className="btn primary" href="/nuevo"><Plus size={18} /> Crear</Link></div>}</div>
      {!ready ? <Loading text="Cargando" /> : !trips.length ? <Empty title="Ningún viaje todavía"><Link className="btn primary" href="/nuevo">Crear viaje</Link><label className="link small" style={{ cursor: "pointer", color: "var(--accent-text)" }}>Abrir una copia{input}</label></Empty> : <>
        {first && (() => { const n = diffDays(today(first), first.brief.start); return <div style={{ position: "relative" }}><Link href={`/viaje/${first.id}`} className="next"><Photo photo={first.cover} sizes={960} alt={first.title} /><div><h2 style={{ fontSize: "clamp(1.6rem,3vw,2.3rem)" }}>{first.title}</h2><p className="num">{n > 0 ? <><b className="big">{n}</b> <span className="muted">{n === 1 ? "día" : "días"}</span></> : <b className="big" style={{ fontSize: "2rem" }}>En curso</b>}</p><p className="small muted num">{range(first)}</p></div></Link><div className="next-menu"><Menu t={first} /></div></div>; })()}
        <div style={{ height: 14 }} />
        {rest.map((t) => <Row key={t.id} t={t} />)}
        {past.length > 0 && <section className="section" style={{ marginTop: first ? 40 : 0 }}><h2 style={{ marginBottom: 8 }}>Anteriores</h2>{past.map((t) => <Row key={t.id} t={t} />)}</section>}</>}
      {del && <Modal title={`¿Eliminar «${del.title}»?`} onClose={() => setDel(undefined)}><p>Se borran también sus reservas, gastos y fotos. No se puede deshacer.</p><div className="row" style={{ justifyContent: "end", marginTop: 20 }}><button className="btn" onClick={() => setDel(undefined)}>Conservar</button><button className="btn danger" onClick={() => { void deleteTrip(del.id); setDel(undefined); toast("Viaje eliminado"); }}>Eliminar viaje</button></div></Modal>}
    </div>
  );
}
